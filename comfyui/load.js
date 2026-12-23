/* @meta
{
  "name": "comfyui/load",
  "description": "在本地 ComfyUI 页面内按文件名加载 workflows/ 目录下的工作流（fetch /api/userdata + app.loadGraphData）",
  "domain": "127.0.0.1",
  "args": {
    "config": { "required": true, "description": "base64(JSON)：{name:\"工作流名\", timeoutSec?:60}" }
  },
  "capabilities": ["write"],
  "readOnly": false,
  "example": "bb-browser site comfyui/load --config eyJuYW1lIjoiSDMt5riQ6L+b5Lu/55Sf5rWBLWxvY2FsIn0= --json"
}
*/
async function (args) {
  var cfg;
  try {
    cfg = __cfDecode(args.config);
  } catch (e) {
    return { error: "config 不是合法的 base64 JSON", hint: String(e && e.message) };
  }

  var name = String(cfg.name || "").trim();
  if (!name) return { error: "缺少工作流名 name" };
  if (!/\.json$/i.test(name)) name += ".json";

  var target = __cfFindApp();
  if (!target) {
    return {
      error: "未找到 ComfyUI 画布",
      hint: "先用 bb-browser open 打开 http://127.0.0.1:8188/ 并等待画布加载",
    };
  }

  var win = target.win;
  var app = win.app;
  if (typeof app.loadGraphData !== "function") {
    return { error: "当前 ComfyUI 版本不支持 app.loadGraphData" };
  }

  var apiPath = "/userdata/" + encodeURIComponent("workflows/" + name);
  var url = __cfApiUrl(win, apiPath);

  var res;
  try {
    res = await win.fetch(url);
  } catch (e) {
    return { error: "请求工作流文件失败", hint: String(e && e.message), url: url };
  }
  if (!res.ok) {
    return {
      error: "工作流文件不存在或无权限",
      hint: "确认文件名在 ComfyUI 的 workflows/ 目录下（可带 / 子目录）",
      status: res.status,
      url: url,
    };
  }

  var workflow;
  try {
    workflow = await res.json();
  } catch (e) {
    return { error: "工作流文件不是合法 JSON", hint: String(e && e.message) };
  }
  if (!workflow || (!workflow.nodes && !workflow.links)) {
    return { error: "工作流内容缺少 nodes/links 字段", hint: "确认是 ComfyUI 的 UI 工作流（不是 API 格式）" };
  }

  await app.loadGraphData(workflow, true, true, name);

  // 等画布真正装载完
  var timeout = Number(cfg.timeoutSec || 60) * 1000;
  var started = Date.now();
  while (Date.now() - started < timeout) {
    if (app.graph && (app.graph._nodes || []).length > 0) break;
    await __cfSleep(300);
  }

  var nodes = (app.graph && app.graph._nodes) || [];
  return { ok: true, name: name, nodes: nodes.length };
}
