/* @meta
{
  "name": "comfyui/outputs",
  "description": "按产物节点 ID 读取本地 ComfyUI 已生成的视频/音频/图片，返回可直接下载的 /view URL（前端缓存为空时回退 /history）",
  "domain": "127.0.0.1",
  "args": {
    "config": { "required": true, "description": "base64(JSON)：{nodes:{video:[\"148\"],audio:[],image:[]}}" }
  },
  "capabilities": ["network"],
  "readOnly": true,
  "example": "bb-browser site comfyui/outputs --config eyJub2RlcyI6eyJ2aWRlbyI6WyIxNDgiXX19 --json"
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

  var win = target.win;
  var nodes = cfg.nodes || {};

  var files = __cfCollectFiles(win, nodes);
  if (!files.length) {
    try {
      files = await __cfHistoryFiles(win, nodes);
    } catch (e) {
      files = [];
    }
  }
  return { ok: true, count: files.length, files: files };
}
