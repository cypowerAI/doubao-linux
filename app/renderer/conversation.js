'use strict';

/* 对话视图：与 ACP 后端唯一对接的一层。渲染块（思考 / 工具 / 正文）按事件增量更新。
   正文走本地 Markdown 渲染，产物按工具调用里回报的路径归集到右侧抽屉。 */

const Conv = (() => {
  const api = window.doubao;
  const esc = Views.esc;

  const state = {
    blocks: [],
    assistantEl: null,
    busy: false,
    autoAllow: false,
    config: null,
    commands: [],
    title: '新工作任务',
    artifacts: new Map(), // path -> { path, name, kind, at, from }
    drawerOpen: false,
    previewPath: null,
  };

  const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp'];
  const fmtSize = (n) => {
    if (!n && n !== 0) return '';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
  };
  const fmtTime = (ms) => {
    if (!ms) return '';
    const d = new Date(ms);
    const p = (x) => String(x).padStart(2, '0');
    return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const extOf = (p) => {
    const m = String(p || '').match(/(\.[a-z0-9]+)$/i);
    return m ? m[1].toLowerCase() : '';
  };
  const fileIcon = (p) => {
    const e = extOf(p);
    if (IMAGE_EXT.includes(e)) return 'img';
    if (['.md', '.txt'].includes(e)) return 'doc';
    if (['.json', '.js', '.ts', '.py', '.sh', '.c', '.cpp', '.go', '.rs', '.java', '.yml', '.yaml', '.toml', '.css', '.html'].includes(e)) return 'code';
    return 'file';
  };

  /* ---------- 结构 ---------- */

  function shell(title) {
    return {
      head: `<button class="icon-btn" id="convBack" title="返回工作台">${icon('chevron', 16).replace('M9.5 5.5L16 12l-6.5 6.5', 'M14.5 5.5L8 12l6.5 6.5')}</button>
        <span class="main-title" id="convTitle">${esc(title)}</span>
        <span class="pill" id="statusText">就绪</span>
        <div class="main-actions">
          <button class="pill gap act" id="artifactPill">产物 0</button>
          <button class="btn ghost sm" id="exportBtn">${icon('download', 14)} 导出</button>
          <button class="icon-btn" id="convMore">${icon('more', 16)}</button>
        </div>`,
      body: `<div class="conv">
        <div class="conv-scroll" id="convScroll">
          <div class="conv-inner" id="messages"></div>
        </div>
        <div class="composer">
          <div class="compose-top">
            <div class="seg"><button class="active">工作模式</button><button data-soon="对话模式">对话</button></div>
          </div>
          <textarea id="convInput" rows="2" placeholder="继续交代任务，Enter 发送，Shift+Enter 换行"></textarea>
          <div class="composer-bar">
            <button class="tool-btn" id="convAttach">${icon('paperclip', 16)} 附件</button>
            <button class="tool-btn" id="convSlash">${icon('slash', 16)} 技能</button>
            <div class="compose-right">
              <span class="hint" id="cwdHint"></span>
              <select class="mini-select" id="modelSelect" title="模型"></select>
              <select class="mini-select" id="permSelect" title="权限模式">
                <option value="ask_always">每次确认</option>
                <option value="ask_risky">风险时确认</option>
                <option value="always_allow">全部允许</option>
              </select>
              <button class="icon-btn" id="convStop" title="停止" hidden>${icon('stop', 16)}</button>
              <button class="send-btn" id="convSend" title="发送">${icon('send', 17)}</button>
            </div>
          </div>
        </div>
        <aside class="drawer" id="artifacts" hidden>
          <div class="drawer-head">
            <button class="icon-btn" id="artBack" title="返回列表" hidden>${icon('chevron', 16).replace('M9.5 5.5L16 12l-6.5 6.5', 'M14.5 5.5L8 12l6.5 6.5')}</button>
            <span class="drawer-title" id="artTitle">产物</span>
            <span class="pill" id="artCount">0</span>
            <button class="icon-btn" id="artClose" title="收起">${icon('close', 14)}</button>
          </div>
          <div class="drawer-body" id="artBody"></div>
        </aside>
      </div>`,
    };
  }

  function emptyState() {
    return `<div class="empty" id="emptyState">
      <span class="ico">${icon('sparkle', 20)}</span>
      <h2>新工作任务</h2>
      <p>说清目标就行。它会在当前工作目录里读文件、跑命令、写产物，每一步都看得见。</p>
    </div>`;
  }

  /* ---------- 渲染 ---------- */

  function renderEmpty() {
    const host = document.querySelector('#messages');
    if (host) host.innerHTML = emptyState();
  }

  function scrollBottom() {
    const box = document.querySelector('#convScroll');
    if (box) box.scrollTop = box.scrollHeight;
  }

  function addUser(text) {
    const host = document.querySelector('#messages');
    if (!host) return;
    document.querySelector('#emptyState')?.remove();
    const el = document.createElement('div');
    el.className = 'msg user';
    const b = document.createElement('div');
    b.className = 'bubble';
    b.textContent = text;
    el.appendChild(b);
    host.appendChild(el);
    scrollBottom();
  }

  function ensureAssistant() {
    if (state.assistantEl && document.contains(state.assistantEl)) return state.assistantEl;
    const host = document.querySelector('#messages');
    if (!host) return null;
    const el = document.createElement('div');
    el.className = 'msg assistant';
    el.innerHTML = `<div class="who">${icon('sparkle', 12)} 豆包</div><div class="blocks"></div>`;
    host.appendChild(el);
    state.assistantEl = el;
    return el;
  }

  function pushBlock(block) {
    const last = state.blocks[state.blocks.length - 1];
    if ((block.type === 'text' || block.type === 'thought') && last && last.type === block.type) {
      last.text += block.text;
      renderBlocks();
      return;
    }
    state.blocks.push(block);
    renderBlocks();
  }

  function renderBlocks() {
    const el = ensureAssistant();
    if (!el) return;
    const host = el.querySelector('.blocks');
    host.innerHTML = state.blocks.map((b) => {
      if (b.type === 'thought') {
        return `<details class="thinking" ${b.open ? 'open' : ''}>
          <summary>思考过程</summary><div class="think-body">${MD.render(b.text)}</div></details>`;
      }
      if (b.type === 'text') return `<div class="text md">${MD.render(b.text)}</div>`;
      if (b.type === 'tool') {
        const st = b.status || 'pending';
        const cls = st === 'completed' ? 'done' : (st === 'failed' ? 'fail' : '');
        const label = { pending: '待执行', in_progress: '执行中', completed: '已完成', failed: '失败' }[st] || st;
        const path = (b.locations && b.locations[0]) || '';
        return `<div class="tool">
          <div class="tool-head">
            <span class="tool-kind">${esc(b.kind || 'tool')}</span>
            <span>${esc(b.title || '')}</span>
            <span class="tool-status ${cls}">${label}</span>
          </div>
          ${path ? `<div class="tool-path"${st === 'completed' ? ` data-art="${esc(path)}"` : ''}>${esc(path)}</div>` : ''}
        </div>`;
      }
      return '';
    }).join('');
    collectArtifacts();
    scrollBottom();
  }

  /* ---------- 产物归集 ---------- */

  function addArtifact(p, from) {
    if (!p) return;
    const cur = state.artifacts.get(p);
    if (cur) {
      cur.at = Date.now();
      if (from) cur.from = from;
      return;
    }
    const parts = String(p).split('/');
    state.artifacts.set(p, {
      path: p,
      name: parts[parts.length - 1] || p,
      kind: fileIcon(p),
      from: from || '',
      at: Date.now(),
    });
  }

  function collectArtifacts() {
    let n = 0;
    for (const b of state.blocks) {
      if (b.type !== 'tool' || b.status !== 'completed') continue;
      for (const p of (b.locations || [])) { addArtifact(p, b.title); n += 1; }
    }
    updatePill();
    if (state.drawerOpen) renderDrawer();
  }

  function updatePill() {
    const pill = document.querySelector('#artifactPill');
    const cnt = document.querySelector('#artCount');
    const n = state.artifacts.size;
    if (pill) pill.textContent = `产物 ${n}`;
    if (cnt) cnt.textContent = String(n);
  }

  function seedArtifacts(list) {
    state.artifacts = new Map();
    (list || []).forEach((it) => addArtifact(it.path || it, it.from || ''));
    updatePill();
  }

  /* ---------- 抽屉 ---------- */

  function openDrawer(previewPath) {
    const box = document.querySelector('#artifacts');
    if (!box) return;
    state.drawerOpen = true;
    state.previewPath = previewPath || null;
    box.hidden = false;
    renderDrawer();
  }

  function closeDrawer() {
    const box = document.querySelector('#artifacts');
    state.drawerOpen = false;
    state.previewPath = null;
    if (box) box.hidden = true;
  }

  function renderDrawer() {
    const body = document.querySelector('#artBody');
    const back = document.querySelector('#artBack');
    const title = document.querySelector('#artTitle');
    if (!body) return;
    updatePill();
    if (state.previewPath) {
      if (back) back.hidden = false;
      if (title) title.textContent = '预览';
      renderPreview(body, state.previewPath);
      return;
    }
    if (back) back.hidden = true;
    if (title) title.textContent = '产物';
    const items = Array.from(state.artifacts.values()).reverse();
    if (!items.length) {
      body.innerHTML = `<div class="drawer-empty">${icon('file', 22)}<p>这一轮还没有产物。<br />工具写完文件后会自动出现在这里。</p></div>`;
      return;
    }
    body.innerHTML = `<div class="art-list">${items.map((it) => `
      <button class="art-item" data-art="${esc(it.path)}">
        <span class="art-icon ${it.kind}">${icon('file', 14)}</span>
        <span class="art-main"><span class="art-name">${esc(it.name)}</span><span class="art-path">${esc(it.path)}</span></span>
        <span class="art-go">${icon('chevron', 12)}</span>
      </button>`).join('')}</div>`;
  }

  async function renderPreview(body, p) {
    body.innerHTML = `<div class="art-loading">读取中…</div>`;
    const r = await api.artifacts.read(p);
    const name = (r && r.name) || String(p).split('/').pop();
    const isMd = extOf(p) === '.md';
    const meta = r.ok ? `${fmtSize(r.size)}${r.mtime ? ' · ' + fmtTime(r.mtime) : ''}` : '';

    let content = '';
    if (!r.ok) {
      content = `<div class="art-fail">${esc(r.error || '读不出来')}<div class="art-path full">${esc(p)}</div></div>`;
    } else if (r.kind === 'image') {
      content = `<div class="art-img"><img src="${r.dataUrl}" alt="${esc(name)}" /></div>`;
    } else if (isMd) {
      content = `<div class="md art-md" data-src-mode="0"><div class="art-md-render">${MD.render(r.text || '')}</div><pre class="art-pre" hidden>${esc(r.text || '')}</pre></div>`;
    } else {
      content = `<pre class="art-pre">${esc((r.text || '').slice(0, 40000))}</pre>`;
    }

    body.innerHTML = `
      <div class="art-preview">
        <div class="art-pv-head">
          <div class="art-pv-name">${esc(name)}</div>
          <div class="art-pv-meta">${esc(meta)}</div>
        </div>
        ${isMd && r.ok ? `<div class="art-pv-tools"><button class="btn ghost sm" id="artToggle">看源码</button></div>` : ''}
        <div class="art-pv-body">${content}</div>
        <div class="art-pv-foot">
          <button class="btn ghost sm" id="artOpen">${icon('folder', 14)} 用系统应用打开</button>
          <button class="btn ghost sm" id="artSave">${icon('download', 14)} 另存为</button>
          <button class="btn ghost sm" id="artCopy">${icon('copy', 14)} 复制路径</button>
        </div>
      </div>`;

    const toggle = body.querySelector('#artToggle');
    if (toggle) {
      toggle.onclick = () => {
        const wrap = body.querySelector('.art-md');
        const src = wrap.querySelector('.art-pre');
        const rendered = wrap.querySelector('.art-md-render');
        const toSrc = src.hidden;
        src.hidden = !toSrc;
        rendered.hidden = toSrc;
        toggle.textContent = toSrc ? '看渲染' : '看源码';
      };
    }
    body.querySelector('#artOpen').onclick = async () => {
      const res = await api.artifacts.open(p);
      if (!res.ok) toast(res.error || '打不开这个文件');
    };
    body.querySelector('#artSave').onclick = async () => {
      const res = await api.artifacts.save(p);
      if (res.ok) toast('已另存到 ' + res.path);
    };
    body.querySelector('#artCopy').onclick = async () => {
      await navigator.clipboard.writeText(p);
      toast('路径已复制');
    };
  }

  function setStatus(text, isErr) {
    const el = document.querySelector('#statusText');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'pill' + (isErr ? ' err' : '');
  }

  /* ---------- ACP 事件 ---------- */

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
          locations: (u.locations || []).map((l) => l.path),
          rawOutput: '',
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

  /* ---------- 会话 ---------- */

  async function newSession() {
    await api.acp.ensure();
    const res = await api.acp.newSession();
    App.state.sessionId = res.sessionId;
    App.state.config = res.configOptions || [];
    state.title = '新工作任务';
    clearBlocks();
    applyConfig(res.configOptions || []);
    setStatus('新会话');
    App.refreshSessions();
    return res;
  }

  function clearBlocks() {
    state.blocks = [];
    state.assistantEl = null;
    state.artifacts = new Map();
    state.previewPath = null;
    const host = document.querySelector('#messages');
    if (host) host.innerHTML = emptyState();
    updatePill();
    if (state.drawerOpen) renderDrawer();
  }

  async function openSession(id) {
    await api.acp.ensure();
    App.state.view = 'conv';
    App.state.sessionId = id;
    Views.renderPanel('home');
    const meta = (App.state.sessions || []).find((s) => s.sessionId === id) || {};
    const s = shell(meta.title || '会话');
    App.paint(s);
    clearBlocks();
    bind();
    try {
      const res = await api.acp.loadSession(id);
      App.state.config = res.configOptions || [];
      applyConfig(res.configOptions || []);
      setStatus('已载入历史');
    } catch (e) {
      setStatus('载入失败：' + e.message, true);
    }
  }

  function applyConfig(options) {
    const modelSel = document.querySelector('#modelSelect');
    const permSel = document.querySelector('#permSelect');
    const model = (options || []).find((o) => o.id === 'model');
    if (model && modelSel) {
      modelSel.innerHTML = (model.options || [])
        .map((o) => `<option value="${esc(o.value)}"${o.value === model.currentValue ? ' selected' : ''}>${esc(o.name)}</option>`)
        .join('');
      modelSel.onchange = () => api.acp.setConfig('model', modelSel.value).catch((e) => setStatus(e.message, true));
    }
    if (modelSel && !modelSel.options.length) modelSel.innerHTML = '<option>Auto</option>';
    const perm = (options || []).find((o) => o.id === '_permissions');
    if (perm && permSel) {
      permSel.value = perm.currentValue;
      permSel.onchange = () => api.acp.setConfig('_permissions', permSel.value).catch((e) => setStatus(e.message, true));
    }
  }

  /* ---------- 发送 ---------- */

  async function start(text, title) {
    App.state.view = 'conv';
    const s = shell(title || '新工作任务');
    App.paint(s);
    clearBlocks();
    bind();
    try {
      await newSession();
      await send(text);
    } catch (e) {
      setStatus('出错：' + e.message, true);
    }
  }

  async function send(text) {
    text = (text || '').trim();
    if (!text || state.busy) return null;
    if (!App.state.sessionId) await newSession();

    document.querySelector('#emptyState')?.remove();
    addUser(text);
    state.blocks = [];
    state.assistantEl = null;
    state.busy = true;
    const sendBtn = document.querySelector('#convSend');
    const stopBtn = document.querySelector('#convStop');
    if (sendBtn) sendBtn.disabled = true;
    if (stopBtn) stopBtn.hidden = false;
    setStatus('生成中…');

    try {
      const res = await api.acp.prompt(text);
      const cancelled = res && res.stopReason === 'cancelled';
      setStatus(cancelled ? '已中断' : '完成');
      App.state.lastStopReason = res && res.stopReason;
      App.refreshSessions();
      return res;
    } catch (e) {
      setStatus('出错：' + e.message, true);
      return { stopReason: 'error', error: e.message };
    } finally {
      state.busy = false;
      if (sendBtn) sendBtn.disabled = false;
      if (stopBtn) stopBtn.hidden = true;
    }
  }

  /* ---------- 权限 ---------- */

  function showPermission(payload) {
    const modal = document.querySelector('#permModal');
    const tc = payload.toolCall || {};
    document.querySelector('#permTitle').textContent = `需要确认：${tc.title || '工具调用'}`;
    document.querySelector('#permDesc').textContent = `类型 ${tc.kind || 'unknown'} · 会话 ${String(payload.sessionId || '').slice(0, 8)}`;
    document.querySelector('#permDetail').textContent = JSON.stringify(tc.rawInput || {}, null, 2);

    const options = payload.options || [];
    const allow = options.find((o) => o.kind === 'allow_once') || options[0];
    const deny = options.find((o) => o.kind === 'reject_once');

    const finish = (opt, ok) => {
      modal.hidden = true;
      if (ok && opt) api.acp.permissionResult(payload.id, opt.optionId, true);
      else api.acp.permissionResult(payload.id, deny ? deny.optionId : null, false);
    };
    document.querySelector('#permAllow').onclick = () => finish(allow, true);
    document.querySelector('#permDeny').onclick = () => finish(deny, false);

    if (state.autoAllow) { finish(allow, true); return; }
    modal.hidden = false;
  }

  /* ---------- 绑定 ---------- */

  function bind() {
    const input = document.querySelector('#convInput');
    const sendBtn = document.querySelector('#convSend');
    const stopBtn = document.querySelector('#convStop');
    if (!input) return;

    const fire = () => {
      const t = input.value;
      input.value = '';
      send(t);
    };
    sendBtn.onclick = fire;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); fire(); }
    });
    stopBtn.onclick = async () => {
      await api.acp.cancel();
      setStatus('已请求中断');
    };
    document.querySelector('#convBack').onclick = () => App.go('home');
    document.querySelector('#convAttach').onclick = () => toast('附件选择器：接 dialog.showOpenDialog');
    document.querySelector('#convSlash').onclick = () => toast(`可用命令 ${state.commands.length || 0} 个，面板 P1`);
    document.querySelector('#exportBtn').onclick = () => toast('导出当前会话为 Markdown');
    document.querySelector('#convMore').onclick = () => toast('重命名 / 归档 / 删除：接 CLI 会话命令');
    document.querySelectorAll('[data-soon]').forEach((b) => b.addEventListener('click', () => toast(`${b.dataset.soon}：切换后走同一会话通道`)));
    if (App.state.info) document.querySelector('#cwdHint').textContent = App.state.info.cwd;

    // 产物抽屉
    const pill = document.querySelector('#artifactPill');
    if (pill) pill.onclick = () => (state.drawerOpen ? closeDrawer() : openDrawer());
    const closeBtn = document.querySelector('#artClose');
    if (closeBtn) closeBtn.onclick = closeDrawer;
    const back = document.querySelector('#artBack');
    if (back) back.onclick = () => { state.previewPath = null; renderDrawer(); };
    const body = document.querySelector('#artBody');
    if (body) {
      body.addEventListener('click', (e) => {
        const item = e.target.closest('[data-art]');
        if (item && body.contains(item)) openDrawerPreview(item.dataset.art);
      });
    }

    // 正文里的外链与行内文件路径
    const messages = document.querySelector('#messages');
    if (messages) {
      messages.addEventListener('click', (e) => {
        const link = e.target.closest('.md-link');
        if (link && link.dataset.href) { e.preventDefault(); api.openExternal(link.dataset.href); return; }
        const copyBtn = e.target.closest('.md-copy');
        if (copyBtn) {
          const code = copyBtn.closest('.md-codeblock')?.querySelector('code');
          if (code) navigator.clipboard.writeText(code.textContent).then(() => toast('代码已复制'));
          return;
        }
        const art = e.target.closest('[data-art]');
        if (art && art.dataset.art && art.classList.contains('tool-path')) {
          openDrawer(art.dataset.art);
        }
      });
    }

    updatePill();
  }

  function openDrawerPreview(p) {
    state.previewPath = p;
    if (!state.drawerOpen) state.drawerOpen = true;
    const box = document.querySelector('#artifacts');
    if (box) box.hidden = false;
    renderDrawer();
  }

  function mount() {
    const s = shell(state.title);
    App.paint(s);
    clearBlocks();
    bind();
  }

  return {
    mount, start, send, openSession, handleUpdate, showPermission, setStatus,
    openDrawer, closeDrawer, openDrawerPreview, seedArtifacts, state,
    get blocks() { return state.blocks; },
    get artifacts() { return Array.from(state.artifacts.values()); },
  };
})();
