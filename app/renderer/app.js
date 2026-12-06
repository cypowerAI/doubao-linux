'use strict';

/* 应用外壳：路由、会话列表、登录态、弹层与冒烟/截图入口 */

const App = (() => {
  const api = window.doubao;

  const state = {
    view: 'home',
    sessionId: null,
    sessions: [],
    config: null,
    info: null,
    loggedIn: false,
    lastStopReason: null,
    // 各模块的视图态
    teamTab: 'partners',
    partnerGroup: '全部',
    partnerId: null,
    taskFilter: '全部',
    extTab: 'skills',
    skillGroup: '全部',
    driveFolder: 'mine',
    fileName: null,
    settingsTab: '通用',
  };

  const railMap = { home: 'home', history: 'home', conv: 'home', team: 'team', ext: 'ext', drive: 'drive', settings: 'settings' };

  /* ---------- 渲染骨架 ---------- */

  function paint(spec) {
    document.querySelector('#mainHead').innerHTML = spec.head;
    document.querySelector('#mainBody').innerHTML = spec.body;
  }

  function setRail(view) {
    const target = railMap[view] || view;
    document.querySelectorAll('.rail-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.nav === target);
    });
  }

  function go(view) {
    state.view = view;
    setRail(view);
    if (view === 'conv') {
      Views.renderPanel('home');
      Conv.mount();
    } else {
      Views.render(view);
    }
  }

  function render() {
    if (state.view === 'conv') { Views.renderPanel('home'); return; }
    Views.render(state.view);
    setRail(state.view);
  }

  async function refreshSessions() {
    try {
      const res = await api.acp.listSessions();
      state.sessions = res.sessions || [];
      if (state.view === 'conv') Views.renderPanel('home');
      else Views.render(state.view);
      return state.sessions;
    } catch (e) {
      toast('会话列表拉取失败：' + e.message);
      return [];
    }
  }

  async function openSession(id) {
    try {
      await Conv.openSession(id);
    } catch (e) {
      toast('打开会话失败：' + e.message);
    }
  }

  function startFromHome(text) {
    Conv.start(text, text.slice(0, 24));
  }

  /* ---------- 弹层 ---------- */

  let toastTimer = null;
  function toast(msg) {
    const el = document.querySelector('#toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function openTaskModal() { document.querySelector('#taskModal').hidden = false; }
  function openMcpModal() { document.querySelector('#mcpModal').hidden = false; }

  function bindChrome() {
    document.querySelectorAll('[data-nav]').forEach((b) => {
      b.addEventListener('click', () => go(b.dataset.nav === 'home' ? 'home' : b.dataset.nav));
    });

    document.querySelector('#avatarBtn').addEventListener('click', (e) => {
      const menu = document.querySelector('#accountMenu');
      menu.hidden = !menu.hidden;
      e.stopPropagation();
    });
    document.addEventListener('click', (e) => {
      const menu = document.querySelector('#accountMenu');
      if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true;
    });
    document.querySelectorAll('#accountMenu .pop-item').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelector('#accountMenu').hidden = true;
        if (b.dataset.act === 'logout') toast('退出登录：接 doubao logout');
        else toast('多账号切换：P0 后续');
      });
    });

    // 任务弹层
    document.querySelector('#taskCancel').onclick = () => { document.querySelector('#taskModal').hidden = true; };
    document.querySelector('#taskCreate').onclick = () => {
      document.querySelector('#taskModal').hidden = true;
      toast('任务已创建（视图态演示，调度未接）');
    };
    // MCP 弹层
    document.querySelector('#mcpCancel').onclick = () => { document.querySelector('#mcpModal').hidden = true; };
    document.querySelector('#mcpSave').onclick = () => {
      document.querySelector('#mcpModal').hidden = true;
      toast('连接器已保存（视图态演示）');
    };
    // 登录
    document.querySelector('#loginClose').onclick = () => { document.querySelector('#loginModal').hidden = true; };
    document.querySelector('#loginRetry').onclick = () => { document.querySelector('#qrImg').src = ''; startLogin(); };
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ['#taskModal', '#mcpModal', '#loginModal', '#permModal'].forEach((s) => {
          const el = document.querySelector(s);
          if (el && !el.hidden && s !== '#permModal') el.hidden = true;
        });
      }
    });
  }

  /* ---------- 登录 ---------- */

  async function checkAuth() {
    const res = await api.cli.authStatus();
    const out = (res.stdout || '') + (res.stderr || '');
    state.loggedIn = /登录成功|已登录/.test(out) && !/login_required/.test(out);
    const sub = document.querySelector('.pop-sub');
    if (sub) sub.textContent = state.loggedIn ? '个人版 · 已登录' : '未登录';
    return state.loggedIn;
  }

  async function startLogin() {
    const modal = document.querySelector('#loginModal');
    const img = document.querySelector('#qrImg');
    document.querySelector('#loginMsg').textContent = '正在生成二维码…';
    modal.hidden = false;
    const res = await api.cli.loginStart();
    if (!res.ok) {
      document.querySelector('#loginMsg').textContent = res.error || '二维码生成失败';
      return;
    }
    img.src = res.dataUrl;
    document.querySelector('#loginMsg').textContent = '请用豆包 App 扫码并在手机上确认';
    const timer = setInterval(async () => {
      if (await checkAuth()) {
        clearInterval(timer);
        modal.hidden = true;
        toast('登录成功');
        refreshSessions();
      }
    }, 2500);
  }

  /* ---------- 事件订阅 ---------- */

  api.onUpdate((p) => Conv.handleUpdate(p));
  api.onPermission((p) => Conv.showPermission(p));
  api.onLog((t) => { if (t) console.log('[acp]', t); });
  api.onExit((info) => toast('ACP 进程退出：' + JSON.stringify(info)));
  api.onReady(() => { /* capabilities 已通过 ensure 返回 */ });

  /* ---------- 启动 ---------- */

  async function boot() {
    bindChrome();
    try {
      state.info = await api.info();
    } catch { /* ignore */ }
    go('home');
    if (state.info && state.info.shots) {
      // 截图模式：只渲染界面结构，不起 ACP、不弹登录提示
      state.sessions = MOCK.demoSessions;
      state.loggedIn = true;
      Views.render('home');
      return;
    }
    await checkAuth();
    try {
      await api.acp.ensure();
      await refreshSessions();
    } catch (e) {
      toast('ACP 未就绪：' + e.message);
    }
  }

  /* ---------- 自动化入口（--smoke / --shots 用） ---------- */

  window.__goto = (view) => { go(view); return true; };
  window.__openTask = () => { document.querySelector('#taskModal').hidden = false; return true; };

  window.__demo = (name) => {
    if (name === 'partner') { state.view = 'team'; state.teamTab = 'partners'; state.partnerId = 'writer'; render(); }
    else if (name === 'tasks') { state.view = 'team'; state.teamTab = 'tasks'; state.partnerId = null; render(); }
    else if (name === 'plugins') { state.view = 'ext'; state.extTab = 'plugins'; render(); }
    else if (name === 'settings') { state.view = 'settings'; render(); }
    else if (name === 'conv') { demoConversation(); }
    return true;
  };

  function demoConversation() {
    state.view = 'conv';
    go('conv');
    const host = document.querySelector('#messages');
    if (!host) return;
    Conv.state.blocks = [];
    host.innerHTML = '';
    Conv.state.title = '把 ACP 事件接进界面';
    document.querySelector('#convTitle').textContent = Conv.state.title;

    const push = (el) => host.appendChild(el);
    const user = document.createElement('div');
    user.className = 'msg user';
    user.innerHTML = '<div class="bubble">读一下 docs/ACP协议验证报告.md，把事件模型整理成表格，写进 notes/acp-events.md。</div>';
    push(user);

    const el = document.createElement('div');
    el.className = 'msg assistant';
    el.innerHTML = `<div class="who">${icon('sparkle', 12)} 豆包</div><div class="blocks">
      <details class="thinking" open><summary>思考过程</summary><p>先定位报告里的第 6 节，那里有事件表。读出来之后按 session/update 的类型分组，再写文件。</p></details>
      <div class="tool"><div class="tool-head"><span class="tool-kind">read</span><span>读取 ACP协议验证报告.md</span><span class="tool-status done">已完成</span></div><div class="tool-path">/home/user/work/doubao-linux/docs/ACP协议验证报告.md</div></div>
      <div class="tool"><div class="tool-head"><span class="tool-kind">write</span><span>写入 notes/acp-events.md</span><span class="tool-status done">已完成</span></div><div class="tool-path">/home/user/work/doubao-linux/notes/acp-events.md</div></div>
      <div class="text">已整理完，写到 notes/acp-events.md。表里按 5 类事件分组：

1. agent_message_chunk / agent_thought_chunk —— 共用 messageId，靠类型分流
2. tool_call / tool_call_update —— 按 toolCallId 合并状态
3. available_commands_update —— 「/」命令源

权限是反向请求，不走 session/update；中断用 session/cancel，stopReason 回落为 cancelled。</div>
    </div>`;
    push(el);
    document.querySelector('#statusText').textContent = '完成';
    document.querySelector('#statusText').className = 'pill';
    document.querySelector('#artifactPill').textContent = '产物 1';
  }

  window.__smoke = async () => {
    Conv.state.autoAllow = true;
    const caps = await api.acp.ensure();
    const sessions = await refreshSessions();
    go('home');
    await Conv.start('在当前目录创建 hello-gui.txt，内容写 hello from gui，然后读回内容确认。', '创建并读回 hello-gui.txt');

    const dom = {
      toolCards: document.querySelectorAll('.tool').length,
      toolDone: document.querySelectorAll('.tool-status.done').length,
      thoughts: document.querySelectorAll('.thinking').length,
      textChars: Array.from(document.querySelectorAll('.text')).reduce((n, e) => n + e.textContent.length, 0),
      modelOptions: document.querySelectorAll('#modelSelect option').length,
    };
    return {
      ok: dom.textChars > 0,
      protocolVersion: caps.protocolVersion,
      sessionCount: sessions.length,
      sessionId: state.sessionId,
      stopReason: state.lastStopReason,
      modelOptions: dom.modelOptions,
      toolCards: dom.toolCards,
      toolDone: dom.toolDone,
      thoughts: dom.thoughts,
      textChars: dom.textChars,
      tools: Conv.state.blocks.filter((b) => b.type === 'tool').map((b) => ({ title: b.title, status: b.status })),
    };
  };

  boot();

  return { state, go, render, paint, refreshSessions, openSession, startFromHome, toast, openTaskModal, openMcpModal, checkAuth };
})();

/* 全局转发：视图层用 toast() */
function toast(msg) { App.toast(msg); }


