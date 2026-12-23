/**
 * RunningHub / ComfyUI 网页版工作流辅助函数。
 * 会被 bb-sites 自动拼接到同目录每个 adapter 之前，供 runninghub/* 共享。
 */

function __cfSleep(ms) {
  return new Promise(function (r) {
    setTimeout(r, ms);
  });
}

/**
 * 找到承载 LiteGraph 的画布：优先顶层 window.app，其次同源 iframe（支持穿透 shadowRoot）。
 * 返回 { iframe, win, doc }，找不到返回 null。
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

/**
 * 按 { nodeId: { field: value } } 写入节点 widget。
 * 只改 widget.value 并重绘，触发序列化即可被排队时读取。
 * append=true 时把字符串追加到现有值后面（用于分段传输长提示词）。
 */
function __cfApplyWidgets(app, widgets, append) {
  var applied = [];
  var missing = [];
  Object.keys(widgets || {}).forEach(function (nodeId) {
    var node = app.graph.getNodeById(Number(nodeId));
    if (!node) {
      node = (app.graph._nodes || []).find(function (n) {
        return String(n.id) === String(nodeId);
      });
    }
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
    if (node.setDirtyCanvas) node.setDirtyCanvas(true, true);
  });
  return { applied: applied, missing: missing };
}

/** 拼接 /view 地址（附带 RunningHub 的鉴权查询参数） */
function __cfViewUrl(win, info) {
  var path =
    "/view?filename=" + encodeURIComponent(info.filename || "") +
    "&subfolder=" + encodeURIComponent(info.subfolder || "") +
    "&type=" + encodeURIComponent(info.type || "output");
  var u = null;
  try {
    u = win.api && win.api.apiURL ? win.api.apiURL(path) : null;
  } catch (e) {
    u = null;
  }
  if (!u) u = path;
  return (/^https?:/i.test(u) ? "" : location.origin) + u;
}

/**
 * 按 { video:[nodeId...], audio:[...], image:[...] } 收集产物。
 * 视频优先取 videopreview.params.cos_url（直链），其余走 /view。
 */
function __cfCollectFiles(win, nodes) {
  var app = win.app;
  var out = [];

  function findNode(nodeId) {
    var node = app.graph.getNodeById(Number(nodeId));
    if (!node) {
      node = (app.graph._nodes || []).find(function (n) {
        return String(n.id) === String(nodeId);
      });
    }
    return node || null;
  }

  Object.keys(nodes || {}).forEach(function (kind) {
    var ids = nodes[kind] || [];
    ids.forEach(function (nodeId) {
      var node = findNode(nodeId);
      if (!node) return;

      var pv = (node.widgets || []).find(function (x) {
        return x.name === "videopreview";
      });
      var params = pv && pv.value && pv.value.params;
      if (params && params.filename) {
        var m = params.metadata || {};
        out.push({
          nodeId: String(nodeId),
          kind: "video",
          filename: params.filename,
          subfolder: params.subfolder || "",
          type: params.type || "output",
          url: params.cos_url || __cfViewUrl(win, params),
          width: m.width || null,
          height: m.height || null,
          frameCount: m.frame_count || null,
          duration: m.duration || null,
        });
      }

      [
        { key: "images", kind: "image" },
        { key: "gifs", kind: "video" },
        { key: "videos", kind: "video" },
        { key: "audios", kind: "audio" },
      ].forEach(function (entry) {
        var arr = node[entry.key] || [];
        for (var i = 0; i < arr.length; i++) {
          var f = arr[i];
          if (!f || !f.filename) continue;
          out.push({
            nodeId: String(nodeId),
            kind: entry.kind,
            filename: f.filename,
            subfolder: f.subfolder || "",
            type: f.type || "output",
            url: f.cos_url || __cfViewUrl(win, f),
          });
        }
      });

      // 部分保存节点把结果挂在单值字段上
      if (node.audio && node.audio.filename) {
        out.push({
          nodeId: String(nodeId),
          kind: "audio",
          filename: node.audio.filename,
          subfolder: node.audio.subfolder || "",
          type: node.audio.type || "output",
          url: __cfViewUrl(win, node.audio),
        });
      }
    });
  });

  return out;
}
