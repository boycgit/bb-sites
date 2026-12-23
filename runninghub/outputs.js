/* @meta
{
  "name": "runninghub/outputs",
  "description": "按产物节点 ID 读取 RunningHub ComfyUI 画布上已生成的视频/音频/图片，返回可直接下载的 URL（视频与图片优先取 cos_url 直链）",
  "domain": "www.runninghub.cn",
  "args": {
    "config": { "required": true, "description": "base64(JSON)：{nodes:{video:[\"521\"],audio:[],image:[]}}" }
  },
  "capabilities": ["network"],
  "readOnly": true,
  "example": "bb-browser site runninghub/outputs --config eyJub2RlcyI6eyJ2aWRlbyI6WyI1MjEiXX19 --json"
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

  var files = __cfCollectFiles(target.win, cfg.nodes || {});
  return { ok: true, count: files.length, files: files };
}
