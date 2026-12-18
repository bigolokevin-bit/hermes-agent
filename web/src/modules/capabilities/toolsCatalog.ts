// 工具目录的中文分组与短说明。工具名与作用由服务端 /api/tools/toolsets 真实返回；
// 这张表只做「读出来之后怎么排、怎么讲」：分组按用途，英文名作副行，短说明一句中文。
// 表里没有的工具不猜中文名，照实显示服务端返回的英文名，归到「其他」。
export type ToolGroup = "联网" | "浏览" | "文件" | "代码" | "媒体" | "任务" | "知识" | "协作" | "管理";

export const TOOL_GROUPS: ToolGroup[] = [
  "联网",
  "浏览",
  "文件",
  "代码",
  "媒体",
  "任务",
  "知识",
  "协作",
  "管理",
];

export const OTHER_GROUP = "其他";

type Entry = { group: ToolGroup | typeof OTHER_GROUP; name: string; purpose: string };

const ENTRIES: Record<string, Entry> = {
  web_search: { group: "联网", name: "网页搜索", purpose: "按关键词检索网页" },
  web_extract: { group: "联网", name: "网页提取", purpose: "抓取指定网址的正文" },
  browser_exec: { group: "浏览", name: "浏览器执行", purpose: "在浏览器里运行脚本" },
  browser_cdp: { group: "浏览", name: "浏览器控制", purpose: "直接驱动浏览器" },
  browser_dialog: { group: "浏览", name: "浏览器弹窗", purpose: "处理页面上的弹窗" },
  browser_vault: { group: "浏览", name: "网站登录", purpose: "复用已保存的网站登录" },
  computer_use: { group: "浏览", name: "桌面操作", purpose: "操作图形界面" },
  read_file: { group: "文件", name: "读取文件", purpose: "按路径读取文件内容" },
  write_file: { group: "文件", name: "写入文件", purpose: "新建或覆盖文件" },
  patch: { group: "文件", name: "分段修改", purpose: "按片段替换文件内容" },
  search_files: { group: "文件", name: "文件检索", purpose: "按名称或内容查找文件" },
  terminal: { group: "代码", name: "终端", purpose: "执行本机命令" },
  process_manage: { group: "代码", name: "进程管理", purpose: "查看与结束后台进程" },
  execute_code: { group: "代码", name: "运行代码", purpose: "在沙箱里执行脚本" },
  vision_analyze: { group: "媒体", name: "图片理解", purpose: "识别图片里的内容" },
  image_generate: { group: "媒体", name: "图片生成", purpose: "按描述生成图片" },
  text_to_speech: { group: "媒体", name: "语音合成", purpose: "把文字读成语音" },
  todo_list: { group: "任务", name: "待办清单", purpose: "维护任务清单" },
  clarify: { group: "任务", name: "追问澄清", purpose: "动手前先向人确认" },
  cronjob_manage: { group: "任务", name: "定时任务", purpose: "管理定时与周期任务" },
  skills_list: { group: "知识", name: "技能列表", purpose: "列出可用技能" },
  skill_view: { group: "知识", name: "查看技能", purpose: "读取技能说明" },
  skill_manage: { group: "知识", name: "管理技能", purpose: "新建或修改技能" },
  memory: { group: "知识", name: "记忆", purpose: "读写长期记忆" },
  session_search: { group: "知识", name: "会话检索", purpose: "在过去会话里查找" },
  delegate_task: { group: "协作", name: "委派任务", purpose: "把子任务交给子代理" },
  kanban_show: { group: "协作", name: "查看任务卡", purpose: "读一张任务卡的详情" },
  kanban_list: { group: "协作", name: "列出任务卡", purpose: "按条件列出任务卡" },
  kanban_create: { group: "协作", name: "新建任务卡", purpose: "建一张任务卡" },
  kanban_complete: { group: "协作", name: "标记完成", purpose: "把任务卡标记完成" },
  kanban_block: { group: "协作", name: "标记阻塞", purpose: "把任务卡标记阻塞" },
  kanban_unblock: { group: "协作", name: "解除阻塞", purpose: "解除任务卡的阻塞" },
  kanban_request_review: { group: "协作", name: "请求评审", purpose: "请人评审任务卡" },
  kanban_request_changes: { group: "协作", name: "请求修改", purpose: "请人改任务卡" },
  kanban_heartbeat: { group: "协作", name: "任务心跳", purpose: "给任务卡续上报" },
  kanban_comment: { group: "协作", name: "任务评论", purpose: "在任务卡下留言" },
  kanban_link: { group: "协作", name: "关联任务卡", purpose: "把两张卡关联起来" },
  kanban_attach: { group: "协作", name: "添加附件", purpose: "给任务卡挂一个文件" },
  kanban_attach_url: { group: "协作", name: "添加网址附件", purpose: "给任务卡挂一个网址" },
  kanban_attachments: { group: "协作", name: "列出附件", purpose: "读任务卡的附件清单" },
  manage_connections: { group: "管理", name: "连接管理", purpose: "查看与授权外部账号" },
};

export type CatalogEntry = {
  /** 分组，表里没有的工具归「其他」 */
  group: ToolGroup | typeof OTHER_GROUP;
  /** 中文短名；表里没有的工具为 null，界面上照实显示英文名 */
  name: string | null;
  /** 中文短说明；表里没有的工具为 null，界面上照实显示服务端的说明 */
  purpose: string | null;
};

export function catalogEntry(toolName: string | null): CatalogEntry {
  const key = toolName?.trim().toLowerCase() ?? "";
  const hit = ENTRIES[key];
  if (!hit) return { group: OTHER_GROUP, name: null, purpose: null };
  return { group: hit.group, name: hit.name, purpose: hit.purpose };
}

/** 按分组排好，组内保持服务端顺序；「其他」永远排最后。 */
export function groupTools<T extends { key: string; name: string | null }>(
  rows: T[],
): Array<{ group: ToolGroup | typeof OTHER_GROUP; rows: T[] }> {
  const buckets = new Map<string, T[]>();
  for (const row of rows) {
    const group = catalogEntry(row.name ?? row.key).group;
    const list = buckets.get(group);
    if (list) list.push(row);
    else buckets.set(group, [row]);
  }
  const out: Array<{ group: ToolGroup | typeof OTHER_GROUP; rows: T[] }> = [];
  for (const group of TOOL_GROUPS) {
    const list = buckets.get(group);
    if (list) out.push({ group, rows: list });
  }
  const other = buckets.get(OTHER_GROUP);
  if (other) out.push({ group: OTHER_GROUP, rows: other });
  return out;
}
