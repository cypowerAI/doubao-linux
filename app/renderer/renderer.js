'use strict';

const $ = (sel) => document.querySelector(sel);
const api = window.doubao;

const state = {
  sessionId: null,
  sessions: [],
  blocks: [],
  assistantEl: null,
  busy: false,
  lastStopReason: null,
  autoAllow: false,
  config: null,
};

/* ---------- 基础渲染 ---------- */

function clearMessages() {
  const box = $('#messages');
  box.innerHTML = '';
  state.blocks = [];
  state.assistantEl = null;
}

function scrollBottom() {
  const box = $('#messages');
  box.scrollTop = box.scrollHeight;
}

function addUser(text) {
  const el = document.createElement('div');
  el.className = 'msg user';
  const b = document.createElement('div');
  b.className = 'bubble';
  b.textContent = text;
  el.appendChild(b);
  $('#messages').appendChild(el);
  scrollBottom();
}

function ensureAssistant() {
  if (state.assistantEl) return state.assistantEl;
  const el = document.createElement('div');
  el.className = 'msg assistant';
  el.innerHTML = '<div class="who">豆包</div><div class="blocks"></div>';
  $('#messages').appendChild(el);
  state.assistantEl = el;
  return el;
}

function pushBlock(block) {
  const last = state.blocks[state.blocks.length - 1];
  if (block.type === 'text' || block.type === 'thought') {
    if (last && last.type === block.type) {
      last.text += block.text;
      renderBlocks();
      return;
    }
  }
  state.blocks.push(block);
  renderBlocks();
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderBlocks() {
  const el = ensureAssistant();
  const host = el.querySelector('.blocks');
  host.innerHTML = state.blocks.map((b) => {
    if (b.type === 'thought') {
      return `<details class="thinking" ${b.open ? 'open' : ''}>
        <summary>思考过程</summary>${esc(b.text)}</details>`;
    }
    if (b.type === 'text') {
      return `<div class="text">${esc(b.text)}</div>`;
    }
    if (b.type === 'tool') {
      const st = b.status || 'pending';
      const cls = st === 'completed' ? 'done' : (st === 'failed' ? 'fail' : '');
      const label = { pending: '待确认', in_progress: '执行中', completed: '已完成', failed: '失败' }[st] || st;
      const path = (b.locations && b.locations[0]) || '';
      return `<div class="tool">
        <div class="tool-head">
          <span class="tool-kind">${esc(b.kind || 'tool')}</span>
          <span>${esc(b.title || '')}</span>
          <span class="tool-status ${cls}">${esc(label)}</span>
        </div>
        ${path ? `<div class="tool-path">${esc(path)}</div>` : ''}
      </div>`;
    }
    return '';
  }).join('');
  scrollBottom();
}

function setStatus(text, isErr) {
  const el = $('#statusText');
  el.textContent = text || '';
  el.classList.toggle('err', !!isErr);
}

/* ---------- ACP ---------- */

function handleUpdate(params) {
  const u = params && params.update;
  if (!u) return;
  switch (u.sessionUpdate) {
    case 'agent_message_chunk':
      pushBlock({ type: 'text', text: (u.content && u.content.text) || '' });
      break;
    case 'agent_thought_chunk':
      pushBlock({ type: 'thought', text: (u.content && u.content.text) || '' });
      break;
    case 'user_message_chunk':
      addUser((u.content && u.content.text) || '');
      break;
    case 'tool_call':
      state.blocks.push({
        type: 'tool',
        id: u.toolCallId,
        title: u.title,
        kind: u.kind,
        status: u.status || 'pending',
        rawOutput: '',
        locations: (u.locations || []).map((l) => l.path),
      });
      renderBlocks();
      break;
    case 'tool_call_update': {
      const b = state.blocks.find((x) => x.type === 'tool' && x.id === u.toolCallId);
      if (b) {
        if (u.status) b.status = u.status;
        if (u.title) b.title = u.title;
        if (u.locations && u.locations.length) b.locations = u.locations.map((l) => l.path);
        if (u.rawOutput !== undefined) b.rawOutput = u.rawOutput;
        renderBlocks();
      }
      break;
    }
    case 'available_commands_update':
      state.commands = u.availableCommands || [];
      break;
    default:
      break;
  }
}

async function ensureAcp() {
  try {
    const caps = await api.acp.ensure();
    setStatus('ACP 已连接');
    return caps;
  } catch (e) {
    setStatus('ACP 连接失败：' + e.message, true);
    throw e;
  }
}

async function refreshSessions() {
  try {
    const res = await api.acp.listSessions();
    state.sessions = res.sessions || [];
    renderSessions();
    return state.sessions;
  } catch (e) {
    setStatus('会话列表失败：' + e.message, true);
    return [];
  }
}

function renderSessions() {
  const ul = $('#sessionList');
  ul.innerHTML = '';
  for (const s of state.sessions) {
    const li = document.createElement('li');
    li.className = 'session-item' + (s.sessionId === state.sessionId ? ' active' : '');
    li.innerHTML = `<span class="session-title">${esc(s.title || '新对话')}</span>
      <span class="session-meta">${esc((s.cwd || '').split('/').pop() || '')}</span>`;
    li.onclick = () => openSession(s.sessionId);
    ul.appendChild(li);
  }
}

async function newSession() {
  await ensureAcp();
  const res = await api.acp.newSession();
  state.sessionId = res.sessionId;
  state.modes = res.modes;
  state.config = res.configOptions || [];
  clearMessages();
  applyConfig(res.configOptions || []);
  $('#convTitle').textContent = '新工作任务';
  setStatus('新会话');
  refreshSessions();
  return res;
}

async function openSession(id) {
  await ensureAcp();
  clearMessages();
  try {
    const res = await api.acp.loadSession(id);
    state.sessionId = id;
    state.config = res.configOptions || [];
    applyConfig(res.configOptions || []);
    $('#convTitle').textContent = (state.sessions.find((s) => s.sessionId === id) || {}).title || '会话';
    setStatus('已载入历史');
    renderSessions();
  } catch (e) {
    setStatus('载入失败：' + e.message, true);
  }
}

function applyConfig(options) {
  const modelSel = $('#modelSelect');
  const permSel = $('#permSelect');
  const model = options.find((o) => o.id === 'model');
  if (model) {
    modelSel.innerHTML = (model.options || [])
      .map((o) => `<option value="${esc(o.value)}"${o.value === model.currentValue ? ' selected' : ''}>${esc(o.name)}</option>`)
      .join('');
    modelSel.onchange = () => api.acp.setConfig('model', modelSel.value).catch((e) => setStatus(e.message, true));
  }
  const perm = options.find((o) => o.id === '_permissions');
  if (perm) {
    permSel.value = perm.currentValue;
    permSel.dataset.configId = '_permissions';
    permSel.onchange = () => api.acp.setConfig('_permissions', permSel.value).catch((e) => setStatus(e.message, true));
  }
}

/* ---------- 发送 ---------- */

async function send(text) {
  text = (text || '').trim();
  if (!text || state.busy) return null;
  if (!state.sessionId) await newSession();

  $('#emptyState')?.remove();
  addUser(text);
  state.blocks = [];
  state.assistantEl = null;
  state.lastStopReason = null;
  state.busy = true;
  $('#sendBtn').disabled = true;
  $('#stopBtn').hidden = false;
  setStatus('生成中…');

  try {
    const res = await api.acp.prompt(text);
    state.lastStopReason = res && res.stopReason;
    setStatus(res && res.stopReason === 'cancelled' ? '已中断' : '完成');
    refreshSessions();
    return res;
  } catch (e) {
    setStatus('出错：' + e.message, true);
    return { stopReason: 'error', error: e.message };
  } finally {
    state.busy = false;
    $('#sendBtn').disabled = false;
    $('#stopBtn').hidden = true;
  }
}

/* ---------- 权限 ---------- */

function showPermission(payload) {
  const modal = $('#permModal');
  const tc = payload.toolCall || {};
  $('#permTitle').textContent = `需要确认：${tc.title || '工具调用'}`;
  $('#permDesc').textContent = `类型 ${tc.kind || 'unknown'}`;
  $('#permDetail').textContent = JSON.stringify(tc.rawInput || {}, null, 2);

  const options = payload.options || [];
  const allow = options.find((o) => o.kind === 'allow_once') || options[0];
  const deny = options.find((o) => o.kind === 'reject_once');

  const finish = (opt, ok) => {
    modal.hidden = true;
    if (ok && opt) api.acp.permissionResult(payload.id, opt.optionId, true);
    else if (!ok && deny) api.acp.permissionResult(payload.id, deny.optionId, false);
    else api.acp.permissionResult(payload.id, null, false);
  };

  $('#permAllow').onclick = () => finish(allow, true);
  $('#permDeny').onclick = () => finish(deny, false);

  if (state.autoAllow) {
    finish(allow, true);
    return;
  }
  modal.hidden = false;
}

/* ---------- 登录 ---------- */

async function checkAuth() {
  const res = await api.cli.authStatus();
  const out = (res.stdout || '') + (res.stderr || '');
  const ok = /登录成功|已登录/.test(out) && !/login_required/.test(out);
  $('#accountDot').classList.toggle('off', !ok);
  $('#accountText').textContent = ok ? '已登录' : '未登录';
  return ok;
}

async function startLogin() {
  const modal = $('#loginModal');
  const img = $('#qrImg');
  $('#loginMsg').textContent = '正在生成二维码…';
  modal.hidden = false;
  const res = await api.cli.loginStart();
  if (!res.ok) {
    $('#loginMsg').textContent = res.error || '二维码生成失败';
    return;
  }
  img.src = res.dataUrl;
  $('#loginMsg').textContent = '请用豆包 App 扫码并在手机上确认';
  const timer = setInterval(async () => {
    const ok = await checkAuth();
    if (ok) {
      clearInterval(timer);
      modal.hidden = true;
      setStatus('登录成功');
    }
  }, 2500);
}

/* ---------- 事件绑定 ---------- */

api.onUpdate(handleUpdate);
api.onPermission(showPermission);
api.onLog((t) => { if (t) console.log('[acp]', t); });
api.onExit((info) => setStatus('ACP 进程退出：' + JSON.stringify(info), true));

$('#sendBtn').onclick = () => {
  const t = $('#input').value;
  $('#input').value = '';
  send(t);
};
$('#stopBtn').onclick = async () => {
  await api.acp.cancel();
  setStatus('已请求中断');
};
$('#input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('#sendBtn').click();
  }
});
$('#refreshSessions').onclick = refreshSessions;
$('#loginBtn').onclick = startLogin;
$('#loginClose').onclick = () => { $('#loginModal').hidden = true; };
$('#loginRetry').onclick = () => { $('#qrImg').src = ''; startLogin(); };

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.disabled) return;
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    if (!state.sessionId) newSession();
  });
});

/* ---------- 启动 ---------- */

async function boot() {
  const info = await api.info();
  $('#cwdHint').textContent = info.cwd;
  if (!info.bin) {
    setStatus('未找到 doubao，可执行文件请设置 DOUBAO_BIN', true);
  }
  await checkAuth();
  try {
    await ensureAcp();
    await refreshSessions();
  } catch (e) {
    /* 状态已提示 */
  }
}

/* ---------- 冒烟测试入口（由主进程在 --smoke 下调用）---------- */

window.__smoke = async () => {
  state.autoAllow = true;
  const caps = await ensureAcp();
  const sessions = await refreshSessions();
  const s = await newSession();
  const res = await send('在当前目录创建 hello-gui.txt，内容写 hello from gui，然后读回内容确认。');
  const dom = {
    toolCards: document.querySelectorAll('.tool').length,
    toolDone: document.querySelectorAll('.tool-status.done').length,
    thoughts: document.querySelectorAll('.thinking').length,
    textChars: Array.from(document.querySelectorAll('.text')).reduce((n, el) => n + el.textContent.length, 0),
    modelOptions: document.querySelectorAll('#modelSelect option').length,
  };
  return {
    ok: !!(res && res.stopReason),
    protocolVersion: caps.protocolVersion,
    sessionCount: sessions.length,
    sessionId: s.sessionId,
    stopReason: res && res.stopReason,
    modelOptions: dom.modelOptions,
    toolCards: dom.toolCards,
    toolDone: dom.toolDone,
    thoughts: dom.thoughts,
    textChars: dom.textChars,
    tools: state.blocks.filter((b) => b.type === 'tool').map((b) => ({
      title: b.title, status: b.status,
      out: b.rawOutput ? JSON.stringify(b.rawOutput).slice(0, 300) : '',
    })),
  };
};

boot();
