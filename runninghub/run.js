/* @meta
{
  "name": "runninghub/run",
  "description": "按节点 ID 写入 RunningHub ComfyUI 画布的 widget 值，然后点击运行（优先 Lite/Plus 48G 大显存，含报错型工作流）",
  "domain": "www.runninghub.cn",
  "args": {
    "config": { "required": true, "description": "base64(JSON)：{widgets:{节点ID:{字段:值}}, run?:true|false}" }
  },
  "capabilities": ["write"],
  "readOnly": false,
  "example": "bb-browser site runninghub/run --config eyJ3aWRnZXRzIjp7IjUyOCI6eyJwcm9tcHQiOiLmtYvor5UifX19 --json"
}
*/
async function (args) {
  var cfg;
  try {
    cfg = __cfDecode(args.config);
  } catch (e) {
    return { error: "config 不是合法的 base64 JSON", hint: String(e && e.message) };
  }

  var target = __cfFindApp();
  if (!target) {
    return {
      error: "未找到 ComfyUI 画布",
      hint: "先用 bb-browser open 打开工作流页面，等 iframe 里的 app.graph 加载完成",
    };
  }

  var result = __cfApplyWidgets(target.win.app, cfg.widgets || {}, cfg.append === true);
  if (result.missing.length) {
    return {
      error: "存在不存在的节点或字段",
      hint: JSON.stringify(result.missing).slice(0, 600),
      applied: result.applied,
      missing: result.missing,
    };
  }

  var wantRun = cfg.run !== false;
  if (!wantRun) {
    return { ok: true, run: false, applied: result.applied };
  }

  var buttons = Array.prototype.slice.call(document.querySelectorAll("button"));

  // 运行按钮的档位标签可能在按钮内部，也可能是紧邻的兄弟节点（如「运行 + Lite/Plus」）
  function pickButton(re) {
    return buttons.find(function (b) {
      var own = b.textContent || "";
      if (!/运行/.test(own)) return false;
      if (re.test(own)) return true;
      var parent = b.parentElement;
      if (!parent) return false;
      var parentText = parent.textContent || "";
      var runCount = (parentText.match(/运行/g) || []).length;
      return runCount === 1 && re.test(parentText);
    });
  }

  var button =
    pickButton(/Lite\/Plus/) ||
    pickButton(/Lite\/Standard/) ||
    buttons.find(function (b) {
      return /运行/.test(b.textContent || "");
    });

  if (!button) {
    return {
      error: "未找到运行按钮",
      hint: "确认当前页面是 RunningHub 工作流页并已登录；若在别的站点请先打开目标工作流",
      applied: result.applied,
    };
  }

  button.click();
  return {
    ok: true,
    run: true,
    applied: result.applied,
    button: String(button.textContent || "").trim().slice(0, 40),
  };
}
