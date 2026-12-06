'use strict';

/* 占位数据：仅用于把画面结构、信息密度和交互层级定下来。
   接真实通道后整块替换（伙伴 / 技能 / 插件 / 资料库在 CLI 侧暂无通道，见需求文档 5.8）。 */
const MOCK = {
  scenes: [
    { icon: 'sparkle', title: '写一份周报', desc: '汇总本周进展，按项目分条', prompt: '帮我写一份本周工作周报，按项目分条列出进展、风险和下周计划。' },
    { icon: 'fileText', title: '整理会议纪要', desc: '录音或记录转结构化结论', prompt: '把这段会议记录整理成纪要：结论、待办、责任人、时间点。' },
    { icon: 'fileSheet', title: '分析一张表', desc: '清洗、透视、找异常', prompt: '分析这份表格的数据，找出异常值并给出结论。' },
    { icon: 'cpu', title: '做个原型页', desc: '一句话生成可点的页面', prompt: '帮我做一个产品原型的 HTML 页面，包含列表和详情。' },
  ],

  recent: [
    { title: '解析 doubao-cli 的启动参数', meta: '工作模式 · 12 分钟前', state: 'done' },
    { title: '把周报里的数据做成图表', meta: '工作模式 · 今天 10:24', state: 'done' },
    { title: '整理 ACP 事件模型', meta: '对话 · 昨天', state: 'done' },
  ],

  partnerGroups: ['全部', '推荐', '内容创作', '研发', '办公', '研究'],

  partners: [
    { id: 'writer', name: '写作搭档', group: '内容创作', tagline: '把草稿改到能发出去', tags: ['文案', '润色', '结构'], skills: 6, hue: 214 },
    { id: 'analyst', name: '数据分析师', group: '研发', tagline: '清洗、透视、找异常', tags: ['表格', 'SQL', '图表'], skills: 4, hue: 158 },
    { id: 'secretary', name: '会议秘书', group: '办公', tagline: '录音进来，纪要和待办出去', tags: ['纪要', '待办'], skills: 3, hue: 32 },
    { id: 'reviewer', name: '代码评审', group: '研发', tagline: '只看 diff，不给面子', tags: ['Review', '风险'], skills: 5, hue: 268 },
    { id: 'researcher', name: '调研员', group: '研究', tagline: '多源检索并标好出处', tags: ['检索', '综述'], skills: 7, hue: 190 },
    { id: 'translator', name: '翻译官', group: '办公', tagline: '术语一致，语气不跑偏', tags: ['中英', '术语表'], skills: 2, hue: 340 },
    { id: 'pm', name: '产品经理', group: '办公', tagline: '把想法拆成可验收的需求', tags: ['PRD', '优先级'], skills: 5, hue: 246 },
    { id: 'interviewer', name: '面试官', group: '办公', tagline: '按岗位画像出题追问', tags: ['面试', '评估'], skills: 3, hue: 96 },
  ],

  demoSessions: [
    { sessionId: 'demo-1', title: '把 ACP 事件接进界面', cwd: '/home/user/work/doubao-linux', updatedAt: new Date().toISOString() },
    { sessionId: 'demo-2', title: '解析 doubao-cli 的启动参数', cwd: '/home/user/work/doubao-cli', updatedAt: new Date().toISOString() },
    { sessionId: 'demo-3', title: '整理需求文档第 5 节', cwd: '/home/user/work/doubao-linux', updatedAt: new Date(Date.now() - 86400000 * 2).toISOString() },
  ],

  autoTasks: [
    { id: 't1', name: '每日行业简报', schedule: '工作日 08:00', next: '明天 08:00', state: 'running', last: '成功 · 今天 08:00' },
    { id: 't2', name: '项目周报汇总', schedule: '每周五 18:00', next: '周五 18:00', state: 'running', last: '成功 · 上周五' },
    { id: 't3', name: '竞品价格监控', schedule: '每 2 小时', next: '14:00', state: 'paused', last: '暂停于 12-04' },
    { id: 't4', name: '会议纪要归档', schedule: '每天 20:00', next: '今天 20:00', state: 'running', last: '失败 · 昨天 20:00' },
  ],

  skillGroups: ['全部', '官方', '企业', '自定义'],

  skills: [
    { id: 's1', name: '深度研究', cmd: '/research', desc: '多轮检索并给出带出处的综述', source: '官方', on: true },
    { id: 's2', name: '文档总结', cmd: '/summarize', desc: '长文压缩成结论与要点', source: '官方', on: true },
    { id: 's3', name: '表格分析', cmd: '/sheet', desc: '读取表格、清洗、出图', source: '官方', on: true },
    { id: 's4', name: '网页生成', cmd: '/web', desc: '一句话生成可预览的 HTML', source: '官方', on: true },
    { id: 's5', name: 'PPT 生成', cmd: '/slides', desc: '按大纲出演示文稿', source: '企业', on: false },
    { id: 's6', name: '合同审查', cmd: '/contract', desc: '条款风险点与修改建议', source: '企业', on: false },
    { id: 's7', name: '会议纪要', cmd: '/minutes', desc: '转写稿整理成结论与待办', source: '自定义', on: true },
    { id: 's8', name: '竞品跟踪', cmd: '/competitor', desc: '按关键词定期抓取变化', source: '自定义', on: false },
  ],

  plugins: [
    { id: 'p1', name: '飞书', kind: 'MCP', desc: '云文档、多维表格、消息', state: 'connected', scope: '读 + 写' },
    { id: 'p2', name: '本地文件', kind: '内置', desc: '目录授权、读写、搜索', state: 'connected', scope: '按目录' },
    { id: 'p3', name: '浏览器', kind: '内置', desc: '打开网页、抓取正文', state: 'connected', scope: '只读' },
    { id: 'p4', name: 'GitHub', kind: 'MCP', desc: '仓库、Issue、PR', state: 'auth', scope: '待授权' },
    { id: 'p5', name: '高德地图', kind: 'MCP', desc: '地点、路线、周边', state: 'off', scope: '未启用' },
    { id: 'p6', name: 'MySQL', kind: 'MCP', desc: '只读查询业务库', state: 'off', scope: '未启用' },
  ],

  libraryTree: [
    { id: 'mine', name: '我的云盘', icon: 'folder', count: 12 },
    { id: 'team', name: '企业知识库', icon: 'folderOpen', count: 86 },
    { id: 'shared', name: '共享给我', icon: 'users', count: 4 },
  ],

  libraryFiles: {
    mine: [
      { name: '项目周报-1206.docx', type: 'doc', size: '38 KB', at: '今天 09:12' },
      { name: '用户调研结果.xlsx', type: 'sheet', size: '1.2 MB', at: '昨天 18:40' },
      { name: '架构草图.png', type: 'image', size: '860 KB', at: '昨天 15:02' },
      { name: '需求评审记录.pdf', type: 'pdf', size: '2.4 MB', at: '12-04' },
      { name: '产品演示.mp4', type: 'video', size: '48 MB', at: '12-02' },
      { name: '发布会大纲.pptx', type: 'ppt', size: '6.1 MB', at: '11-28' },
    ],
    team: [
      { name: '研发规范 v3', type: 'doc', size: '—', at: '12-05' },
      { name: '接口清单', type: 'sheet', size: '—', at: '12-03' },
      { name: '品牌素材库', type: 'folder', size: '128 项', at: '11-30' },
    ],
    local: [
      { name: 'doubao-linux', type: 'folder', size: '6 项', at: '今天 17:20' },
      { name: 'ACP协议验证报告.md', type: 'doc', size: '18 KB', at: '今天 15:04' },
    ],
    shared: [
      { name: '竞品分析-十一月.pdf', type: 'pdf', size: '3.8 MB', at: '12-05' },
      { name: '季度目标对齐.docx', type: 'doc', size: '52 KB', at: '12-01' },
    ],
  },
};
