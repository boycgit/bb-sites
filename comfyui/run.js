/* @meta
{
  "name": "comfyui/run",
  "description": "按节点 ID 写入本地 ComfyUI 画布 widget 值，然后点击「运行」（原生只有一个运行按钮，不区分档位）",
  "domain": "127.0.0.1",
  "args": {
    "config": { "required": true, "description": "base64(JSON)：{widgets:{节点ID:{字段:值}}, run?:true|false, append?:true}" }
  },
  "capabilities": ["write"],
  "readOnly": false,
  "example": "bb-browser site comfyui/run --config eyJ3aWRnZXRzIjp7IjIzOCI6eyJ2YWx1ZSI6Iua1i+ivlSJ9fX0= --json"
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
      hint: "先用 bb-browser open 打开工作流页面，并等待画布加载完成",
    };
  }

  var app = target.win.app;
  var result = __cfApplyWidgets(app, cfg.widgets || {}, cfg.append === true);
  if (result.missing.length) {
    return {
      error: "存在不存在的节点或字段",
      hint: JSON.stringify(result.missing).slice(0, 600),
      applied: result.applied,
      missing: result.missing,
    };
  }

  if (cfg.run === false) {
    return { ok: true, run: false, applied: result.applied };
  }

  var buttons = Array.prototype.slice.call(document.querySelectorAll("button")).filter(function (b) {
    return b.getClientRects().length > 0;
  });
  var textOf = function (b) {
    return (b.textContent || "").replace(/\s+/g, " ").trim();
  };
  // 优先主按钮「运行/ Run」，其次菜单里的「Queue Prompt」
  var button =
    buttons.find(function (b) { return /^(运行|Run)$/i.test(textOf(b)); }) ||
    buttons.find(function (b) { return /^Queue Prompt$/i.test(textOf(b)); });

  if (!button) {
    return {
      error: "未找到运行按钮",
      hint: "确认当前页面是本地 ComfyUI 工作流页，且已加载完毕",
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
