/**
 * 本地 ComfyUI 网页版工作流辅助函数。
 * 会被 bb-sites 自动拼接到同目录每个 adapter 之前，供 comfyui/* 共享。
 */

function __cfSleep(ms) {
  return new Promise(function (r) {
    setTimeout(r, ms);
  });
}

/**
 * 找到承载 LiteGraph 的画布：优先顶层 window.app，其次同源 iframe（支持穿透 shadowRoot）。
 */
function __cfFindApp() {
  if (window.app && window.app.graph) {
    return { iframe: null, win: window, doc: document };
  }
  function walk(root) {
    var frames = root.querySelectorAll ? root.querySelectorAll("iframe") : [];
    for (var i = 0; i < frames.length; i++) {
      try {
        var w = frames[i].contentWindow;
        if (w && w.app && w.app.graph) {
          return { iframe: frames[i], win: w, doc: frames[i].contentDocument };
        }
      } catch (e) {
        /* 跨域 iframe 跳过 */
      }
    }
    var all = root.querySelectorAll ? root.querySelectorAll("*") : [];
    for (var j = 0; j < all.length; j++) {
      if (all[j].shadowRoot) {
        var hit = walk(all[j].shadowRoot);
        if (hit) return hit;
      }
    }
    return null;
  }
  return walk(document);
}

/** base64 → UTF-8 JSON（避免命令行里传中文引号） */
function __cfDecode(raw) {
  var bin = atob(String(raw || ""));
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** 取节点（兼容数字/字符串 id） */
function __cfFindNode(app, nodeId) {
  var node = app.graph.getNodeById(Number(nodeId));
  if (!node) {
    node = (app.graph._nodes || []).find(function (n) {
      return String(n.id) === String(nodeId);
    });
  }
  return node || null;
}

/**
 * 按 { nodeId: { field: value } } 写入节点 widget。
 * append=true 时把字符串追加到现有值后面（用于分段传输长提示词）。
 */
function __cfApplyWidgets(app, widgets, append) {
  var applied = [];
  var missing = [];
  Object.keys(widgets || {}).forEach(function (nodeId) {
    var node = __cfFindNode(app, nodeId);
    if (!node) {
      missing.push({ nodeId: String(nodeId), reason: "node missing" });
      return;
    }
    var fields = widgets[nodeId] || {};
    Object.keys(fields).forEach(function (field) {
      var w = (node.widgets || []).find(function (x) {
        return x.name === field;
      });
      if (!w) {
        missing.push({ nodeId: String(nodeId), field: field, reason: "widget missing" });
        return;
      }
      if (append) {
        w.value = String(w.value == null ? "" : w.value) + String(fields[field]);
      } else {
        w.value = fields[field];
      }
      applied.push({ nodeId: String(nodeId), field: field });
    });
    if (node.onWidgetChanged && node.widgets) {
      node.widgets.forEach(function (w) {
        try {
          node.onWidgetChanged(w.name, w.value);
        } catch (e) {
          /* 部分节点无回调 */
        }
      });
    }
    if (node.setDirtyCanvas) node.setDirtyCanvas(true, true);
  });
  return { applied: applied, missing: missing };
}

/** 兼容不同版本 ComfyUI 的 api 对象（window.api / app.api / comfyAPI.api.api） */
function __cfApi(win) {
  if (win.api && typeof win.api.apiURL === "function") return win.api;
  if (win.app && win.app.api && typeof win.app.api.apiURL === "function") return win.app.api;
  var c = win.comfyAPI;
  if (c && c.api && c.api.api && typeof c.api.api.apiURL === "function") return c.api.api;
  return null;
}

/** 把相对路径补成绝对地址（优先 api.apiURL，失败则加 /api 前缀） */
function __cfApiUrl(win, path) {
  var api = __cfApi(win);
  var u = null;
  try {
    u = api ? api.apiURL(path) : null;
  } catch (e) {
    u = null;
  }
  if (!u) u = (/^\/api\//.test(path) ? path : "/api" + path);
  return (/^https?:/i.test(u) ? "" : location.origin) + u;
}

/** 拼接本地 /view 地址 */
function __cfViewUrl(win, info) {
  var path =
    "/view?filename=" + encodeURIComponent(info.filename || "") +
    "&subfolder=" + encodeURIComponent(info.subfolder || "") +
    "&type=" + encodeURIComponent(info.type || "output");
  return __cfApiUrl(win, path);
}

/** 把 ComfyUI 的 file 描述对象标准化（本地优先 /view，cos_url 作为备选直链） */
function __cfFileEntry(win, nodeId, kind, f) {
  if (!f || !f.filename) return null;
  return {
    nodeId: String(nodeId),
    kind: kind,
    filename: f.filename,
    subfolder: f.subfolder || "",
    type: f.type || "output",
    url: __cfViewUrl(win, f),
    directUrl: f.cos_url || null,
    format: f.format || null,
  };
}

/**
 * 按 { video:[nodeId...], audio:[...], image:[...] } 收集产物。
 * 依次读取：ComfyUI 的 app.nodeOutputs、节点自身 images/videos/audios、videopreview widget。
 */
function __cfCollectFiles(win, nodes) {
  var app = win.app;
  var out = [];

  Object.keys(nodes || {}).forEach(function (kind) {
    var ids = nodes[kind] || [];
    ids.forEach(function (nodeId) {
      var node = __cfFindNode(app, nodeId);

      // 1) ComfyUI 执行结果缓存（最可靠）
      var cached = app.nodeOutputs && app.nodeOutputs[String(nodeId)];
      if (cached) {
        Object.keys(cached).forEach(function (key) {
          var arr = cached[key];
          if (!Array.isArray(arr)) return;
          var k = key === "audio" || key === "audios" ? "audio" : key === "images" ? "image" : "video";
          arr.forEach(function (f) {
            var e = __cfFileEntry(win, nodeId, k, f);
            if (e) out.push(e);
          });
        });
      }

      if (!node) return;

      // 2) 节点自身的产物字段
      [
        { key: "images", kind: "image" },
        { key: "gifs", kind: "video" },
        { key: "videos", kind: "video" },
        { key: "audios", kind: "audio" },
      ].forEach(function (entry) {
        var arr = node[entry.key] || [];
        for (var i = 0; i < arr.length; i++) {
          var e = __cfFileEntry(win, nodeId, entry.kind, arr[i]);
          if (e) out.push(e);
        }
      });

      // 3) 预览 widget
      var pv = (node.widgets || []).find(function (x) {
        return x.name === "videopreview";
      });
      var params = pv && pv.value && pv.value.params;
      if (params && params.filename) {
        var m = params.metadata || {};
        var item = __cfFileEntry(win, nodeId, "video", params);
        if (item) {
          item.width = m.width || null;
          item.height = m.height || null;
          item.frameCount = m.frame_count || null;
          item.duration = m.duration || null;
          out.push(item);
        }
      }

      if (node.audio && node.audio.filename) {
        var a = __cfFileEntry(win, nodeId, "audio", node.audio);
        if (a) out.push(a);
      }
    });
  });

  // 去重（同一 filename + nodeId + kind）
  var seen = {};
  return out.filter(function (f) {
    var k = f.nodeId + "|" + f.kind + "|" + f.filename;
    if (seen[k]) return false;
    seen[k] = 1;
    return true;
  });
}

/**
 * 从 /history 读取最近一次执行结果（前端 nodeOutputs 为空时的兜底）。
 */
async function __cfHistoryFiles(win, nodes) {
  var url = __cfApiUrl(win, "/history?max_items=20");
  var res = await win.fetch(url);
  if (!res.ok) return [];
  var data = await res.json();
  var keys = Object.keys(data || {});
  if (!keys.length) return [];

  var wanted = {};
  Object.keys(nodes || {}).forEach(function (kind) {
    (nodes[kind] || []).forEach(function (id) {
      wanted[String(id)] = kind;
    });
  });

  var out = [];
  // 对象键顺序即插入顺序，取最后一条
  var last = data[keys[keys.length - 1]];
  var outputs = (last && last.outputs) || {};
  Object.keys(outputs).forEach(function (nodeId) {
    if (!wanted[nodeId]) return;
    var item = outputs[nodeId] || {};
    Object.keys(item).forEach(function (key) {
      var arr = item[key];
      if (!Array.isArray(arr)) return;
      var k = key === "audio" || key === "audios" ? "audio" : key === "images" ? "image" : "video";
      arr.forEach(function (f) {
        var e = __cfFileEntry(win, nodeId, k, f);
        if (e) out.push(e);
      });
    });
  });
  return out;
}
