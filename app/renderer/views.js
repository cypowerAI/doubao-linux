'use strict';

/* 四个模块的画面结构：工作台 / 同事·自动任务 / 技能·插件 / 资料库，外加设置页。
   数据来自 MOCK，交互只做视图层闭环；接真实通道时替换数据源，不改结构。 */

const Views = (() => {
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const panelHead = (title, action) => `
    <div class="panel-title"><h2>${esc(title)}</h2>${action || ''}</div>`;

  const searchBox = (placeholder) => `
    <label class="search">${icon('search', 16)}<input type="search" placeholder="${esc(placeholder)}" /></label>`;

  /* ---------------- 工作台 ---------------- */

  function homePanel() {
    const groups = groupSessions(App.state.sessions);
    const rows = groups.map(([label, items]) => `
      <div class="group-label">${esc(label)}</div>
      ${items.map((s) => `
        <button class="session-item${s.sessionId === App.state.sessionId ? ' active' : ''}" data-session="${esc(s.sessionId)}">
          <span class="session-title">${esc(s.title || '未命名任务')}</span>
          <span class="session-meta">${esc((s.cwd || '').split('/').pop() || '')}</span>
        </button>`).join('')}`).join('');

    return {
      head: panelHead('工作台', `<button class="icon-btn" id="newTaskBtn" title="新建任务">${icon('plus', 18)}</button>`),
      body: `${searchBox('搜索会话')}
        ${rows || `<div class="empty" style="padding:40px 10px"><p>还没有会话记录。<br/>在右边写下第一件事。</p></div>`}
        <div class="panel-hint">会话与 CLI 共用同一份数据。</div>`,
      title: '工作台',
    };
  }

  function homeMain() {
    const scenes = MOCK.scenes.map((s, i) => `
      <button class="scene" data-scene="${i}">
        <span class="ico">${icon(s.icon, 16)}</span>
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.desc)}</p>
      </button>`).join('');

    const recent = MOCK.recent.map((r) => `
      <div class="list-row">
        ${icon('clock', 16)}
        <div class="row-main">
          <div class="row-title">${esc(r.title)}</div>
          <div class="row-sub">${esc(r.meta)}</div>
        </div>
        <span class="pill ok">已完成</span>
      </div>`).join('');

    return {
      head: `<span class="main-title">工作台</span>
        <span class="pill brand">${icon('sparkle', 12)} ACP 已连接</span>
        <div class="main-actions">
          <button class="btn ghost" id="homeHistoryBtn">${icon('clock', 15)} 历史</button>
        </div>`,
      body: `
      <div class="home">
        <div class="hero">
          <div>
            <h1>今天要干掉哪件事？</h1>
            <p>写清楚目标，剩下的交给它：读文件、跑命令、出产物。</p>
          </div>
        </div>

        <div class="compose">
          <div class="compose-top">
            <div class="seg" id="modeSeg">
              <button class="active" data-mode="work">工作模式</button>
              <button data-mode="chat">对话</button>
            </div>
          </div>
          <textarea id="homeInput" rows="3" placeholder="描述你要完成的任务，例如：把 docs 里的需求文档整理成一份汇报提纲"></textarea>
          <div class="compose-bar">
            <button class="tool-btn" id="attachBtn" title="添加附件">${icon('paperclip', 16)} 附件</button>
            <button class="tool-btn" id="atBtn" title="召唤同事">${icon('at', 16)} 同事</button>
            <button class="tool-btn" id="slashBtn" title="调用技能">${icon('slash', 16)} 技能</button>
            <div class="compose-right">
              <select class="mini-select" id="homeModel" title="模型"></select>
              <select class="mini-select" id="homePerm" title="权限">
                <option>每次确认</option><option>风险时确认</option><option>全部允许</option>
              </select>
              <button class="send-btn" id="homeSend" title="开始">${icon('send', 17)}</button>
            </div>
          </div>
        </div>

        <div class="scene-grid">${scenes}</div>

        <div class="section-head"><h2>最近任务</h2><button class="btn text sm" id="allTasksBtn">全部</button></div>
        ${recent}
      </div>`,
    };
  }

  function bindHome(root) {
    const input = root.querySelector('#homeInput');
    root.querySelectorAll('[data-scene]').forEach((el) => {
      el.addEventListener('click', () => {
        const s = MOCK.scenes[Number(el.dataset.scene)];
        input.value = s.prompt;
        input.focus();
      });
    });
    root.querySelectorAll('#modeSeg button').forEach((b) => {
      b.addEventListener('click', () => {
        root.querySelectorAll('#modeSeg button').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
      });
    });
    if (!input) return;
    const send = () => {
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      App.startFromHome(text);
    };
    root.querySelector('#homeSend')?.addEventListener('click', send);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    });
    ['attachBtn', 'atBtn', 'slashBtn'].forEach((id) => root.querySelector('#' + id)?.addEventListener('click', () => {
      toast({ attachBtn: '附件选择器：走 Electron dialog，P0 接通', atBtn: '@ 同事：伙伴列表 P1', slashBtn: '/ 技能：技能面板 P1' }[id]);
    }));
    root.querySelector('#homeHistoryBtn')?.addEventListener('click', () => App.go('history'));
    root.querySelector('#newTaskBtn')?.addEventListener('click', () => App.go('home'));
    root.querySelectorAll('[data-session]').forEach((el) => el.addEventListener('click', () => App.openSession(el.dataset.session)));
    root.querySelector('#allTasksBtn')?.addEventListener('click', () => App.go('history'));
  }

  /* ---------------- 同事 / 自动任务 ---------------- */

  function teamPanel() {
    const sub = App.state.teamTab;
    const head = panelHead('同事',
      `<div class="seg" id="teamSeg">
         <button class="${sub === 'partners' ? 'active' : ''}" data-tab="partners">伙伴</button>
         <button class="${sub === 'tasks' ? 'active' : ''}" data-tab="tasks">自动任务</button>
       </div>`);
    let body;
    if (sub === 'partners') {
      const g = App.state.partnerGroup;
      const count = (n) => partnerList(n).length;
      body = MOCK.partnerGroups.map((n) => `
        <button class="session-item${n === g ? ' active' : ''}" data-group="${esc(n)}">
          <span class="session-title">${esc(n)}</span>
          <span class="session-meta">${count(n)} 位</span>
        </button>`).join('') + `
        <div class="panel-hint">伙伴是预设了人设、技能与工作上下文的角色，召唤后直接开工。</div>`;
    } else {
      body = ['全部', '运行中', '已暂停'].map((n) => {
        const c = n === '全部' ? MOCK.autoTasks.length : MOCK.autoTasks.filter((t) => (n === '运行中' ? t.state === 'running' : t.state === 'paused')).length;
        return `<button class="session-item${n === App.state.taskFilter ? ' active' : ''}" data-filter="${esc(n)}">
          <span class="session-title">${esc(n)}</span>
          <span class="session-meta">${c} 个</span>
        </button>`;
      }).join('') + `
        <div class="panel-hint">自动任务按时间在后台跑，结果回到会话与通知。</div>`;
    }
    return { head, body, title: '同事' };
  }

  function teamMain() {
    if (App.state.teamTab === 'tasks') return taskMain();
    if (App.state.partnerId) return partnerDetail();

    const g = App.state.partnerGroup;
    const list = partnerList(g);
    const cards = list.map((p) => `
      <button class="partner-card" data-partner="${p.id}">
        <div class="p-avatar" style="background:linear-gradient(145deg,hsl(${p.hue} 72% 62%),hsl(${p.hue} 68% 48%))">${esc(p.name.slice(0, 1))}</div>
        <h3>${esc(p.name)}</h3>
        <p>${esc(p.tagline)}</p>
        <div class="tags">${p.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
        <div class="partner-foot">
          <span class="pill">${p.skills} 个技能</span>
          <span class="btn sm primary">召唤</span>
        </div>
      </button>`).join('');

    return {
      head: `<span class="main-title">同事<span class="sub">${list.length} 位伙伴</span></span>
        <div class="main-actions">
          <span class="pill gap">自定义伙伴 · P1</span>
          <button class="btn ghost" id="newPartnerBtn">${icon('plus', 15)} 新建</button>
        </div>`,
      body: `<div class="view-pad">
        <div class="bar">
          <span class="row-sub">${esc(g === '全部' ? '全部伙伴' : g)} · 按分类筛选</span>
          <div class="spacer"></div>
          <label class="search" style="width:220px">${icon('search', 16)}<input type="search" placeholder="搜索伙伴" /></label>
        </div>
        <div class="partner-grid">${cards}</div>
        <div class="gap-note">${icon('shield', 15)}<span><b>能力现状：</b>伙伴列表与召唤走本地配置；自定义伙伴、小队编排需先打通 Web 接口（需求文档 5.8 GUI-05）。</span></div>
      </div>`,
    };
  }

  const RECOMMENDED = ['writer', 'analyst', 'researcher', 'pm'];
  function partnerList(group) {
    if (group === '全部') return MOCK.partners;
    if (group === '推荐') return MOCK.partners.filter((p) => RECOMMENDED.includes(p.id));
    return MOCK.partners.filter((p) => p.group === group);
  }

  function partnerDetail() {
    const p = MOCK.partners.find((x) => x.id === App.state.partnerId) || MOCK.partners[0];
    return {
      head: `<button class="icon-btn" id="backToPartners" title="返回">${icon('chevron', 16).replace('M9.5 5.5L16 12l-6.5 6.5', 'M14.5 5.5L8 12l6.5 6.5')}</button>
        <span class="main-title">${esc(p.name)}</span>
        <div class="main-actions"><span class="pill gap">编辑 · P1</span></div>`,
      body: `<div class="detail-pane">
        <div class="detail-head">
          <div class="p-avatar" style="width:60px;height:60px;border-radius:16px;font-size:22px;background:linear-gradient(145deg,hsl(${p.hue} 72% 62%),hsl(${p.hue} 68% 48%))">${esc(p.name.slice(0, 1))}</div>
          <div>
            <h1>${esc(p.name)}</h1>
            <p>${esc(p.tagline)}。默认带 ${p.skills} 个技能、2 个工作上下文，召唤后可直接派活。</p>
            <div class="tags" style="margin-top:10px">${p.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
          </div>
          <div style="margin-left:auto;display:flex;gap:8px">
            <button class="btn ghost" id="detailEdit">编辑</button>
            <button class="btn primary" id="summonBtn">召唤开工</button>
          </div>
        </div>

        <div class="detail-block">
          <h4>人设与指令</h4>
          <div class="row-sub">先看结论再给依据；不确定的地方标注来源；不替我做决定。</div>
        </div>
        <div class="detail-block">
          <h4>挂载技能</h4>
          <div class="bar">${MOCK.skills.slice(0, 4).map((s) => `<span class="chip">${esc(s.cmd)} ${esc(s.name)}</span>`).join('')}</div>
        </div>
        <div class="detail-block">
          <h4>工作上下文</h4>
          <div class="row-sub">~/work/doubao-linux · 近 30 天会话 12 条 · 资料库「项目资料」</div>
        </div>
        <div class="gap-note">${icon('shield', 15)}<span><b>记忆与知识：</b>需要服务端伙伴配置接口，当前仅展示结构。</span></div>
      </div>`,
    };
  }

  function taskMain() {
    const f = App.state.taskFilter;
    const rows = MOCK.autoTasks.filter((t) => f === '全部' || (f === '运行中' ? t.state === 'running' : t.state === 'paused'));
    return {
      head: `<span class="main-title">自动任务<span class="sub">${rows.length} 个</span></span>
        <div class="main-actions">
          <span class="pill gap">后台调度 · P1</span>
          <button class="btn primary" id="newTaskBtn2">${icon('plus', 15)} 新建任务</button>
        </div>`,
      body: `<div class="view-pad">
        <div class="bar">
          <span class="row-sub">按时间自动跑，结果回到会话；失败会重试并通知。</span>
        </div>
        <div class="task-list">
          <div class="task-row head"><span>任务</span><span>频率</span><span>下次执行</span><span>状态</span></div>
          ${rows.map((t) => `
            <div class="task-row">
              <div>
                <div class="task-name">${esc(t.name)}</div>
                <div class="task-sub">${esc(t.last)}</div>
              </div>
              <div class="file-meta">${esc(t.schedule)}</div>
              <div class="file-meta">${esc(t.next)}</div>
              <div class="bar" style="justify-content:flex-end">
                <button class="switch${t.state === 'running' ? ' on' : ''}" data-task="${t.id}" title="启停"></button>
              </div>
            </div>`).join('')}
        </div>
        <div class="gap-note">${icon('clock', 15)}<span><b>能力现状：</b>调度器需要常驻进程与 cron 解析，CLI 无对应通道（GUI-09），先定画面与字段。</span></div>
      </div>`,
    };
  }

  function bindTeam(root) {
    root.querySelectorAll('#teamSeg button').forEach((b) => b.addEventListener('click', () => {
      App.state.teamTab = b.dataset.tab;
      App.state.partnerId = null;
      App.render();
    }));
    root.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => {
      App.state.partnerGroup = b.dataset.group;
      App.render();
    }));
    root.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => {
      App.state.taskFilter = b.dataset.filter;
      App.render();
    }));
    root.querySelectorAll('[data-partner]').forEach((b) => b.addEventListener('click', () => {
      App.state.partnerId = b.dataset.partner;
      App.render();
    }));
    root.querySelector('#backToPartners')?.addEventListener('click', () => { App.state.partnerId = null; App.render(); });
    root.querySelector('#summonBtn')?.addEventListener('click', () => toast('召唤后进入工作台，预填该伙伴的人设与技能'));
    root.querySelector('#detailEdit')?.addEventListener('click', () => toast('自定义伙伴编辑：P1'));
    root.querySelector('#newPartnerBtn')?.addEventListener('click', () => toast('新建伙伴：需要服务端接口'));
    root.querySelector('#newTaskBtn2')?.addEventListener('click', () => App.openTaskModal());
    root.querySelectorAll('[data-task]').forEach((el) => el.addEventListener('click', () => {
      el.classList.toggle('on');
      const t = MOCK.autoTasks.find((x) => x.id === el.dataset.task);
      if (t) t.state = el.classList.contains('on') ? 'running' : 'paused';
      toast(el.classList.contains('on') ? '已启用（视图态演示）' : '已暂停（视图态演示）');
    }));
  }

  /* ---------------- 技能 / 插件 ---------------- */

  function extPanel() {
    const sub = App.state.extTab;
    const head = panelHead('技能与插件',
      `<div class="seg" id="extSeg">
        <button class="${sub === 'skills' ? 'active' : ''}" data-tab="skills">技能</button>
        <button class="${sub === 'plugins' ? 'active' : ''}" data-tab="plugins">插件</button>
      </div>`);
    const body = sub === 'skills'
      ? MOCK.skillGroups.map((n) => {
          const c = n === '全部' ? MOCK.skills.length : MOCK.skills.filter((x) => x.source === n).length;
          return `<button class="session-item${n === App.state.skillGroup ? ' active' : ''}" data-sgroup="${esc(n)}">
            <span class="session-title">${esc(n)}</span>
            <span class="session-meta">${c} 个</span>
          </button>`;
        }).join('') + `
         <div class="panel-hint">技能在对话里用 / 调用；安装包内置官方技能，企业技能需登录后同步。</div>`
      : `<div class="panel-hint">插件把外部系统接给豆包：MCP 连接器、内置能力、企业自建。</div>`;
    return { head, body, title: '技能与插件' };
  }

  function extMain() {
    if (App.state.extTab === 'plugins') return pluginMain();
    const g = App.state.skillGroup;
    const list = MOCK.skills.filter((s) => g === '全部' || s.source === g);
    return {
      head: `<span class="main-title">技能<span class="sub">${list.length} 个可用</span></span>
        <div class="main-actions"><label class="search" style="width:220px">${icon('search', 16)}<input type="search" placeholder="搜索技能" /></label></div>`,
      body: `<div class="view-pad">
        <div class="bar"><span class="row-sub">${esc(g === '全部' ? '全部技能' : g)} · 共 ${list.length} 个</span></div>
        <div class="skill-grid">
          ${list.map((s) => `
            <div class="skill-card">
              <div class="skill-top">
                <span class="skill-ico">${icon('sparkle', 17)}</span>
                <div style="flex:1;min-width:0">
                  <div class="skill-name">${esc(s.name)}</div>
                  <div class="skill-cmd">${esc(s.cmd)}</div>
                </div>
                <button class="switch${s.on ? ' on' : ''}" data-skill="${s.id}"></button>
              </div>
              <div class="skill-desc">${esc(s.desc)}</div>
              <div class="skill-foot">
                <span class="pill ${s.source === '官方' ? 'brand' : ''}">${esc(s.source)}</span>
                <span class="row-sub">${s.on ? '已启用' : '已停用'}</span>
              </div>
            </div>`).join('')}
        </div>
        <div class="gap-note">${icon('shield', 15)}<span><b>能力现状：</b>技能清单可读本地目录；安装、企业技能同步需要市场接口（GUI-06）。</span></div>
      </div>`,
    };
  }

  function pluginMain() {
    const statePill = { connected: ['ok', '已连接'], auth: ['warn', '待授权'], off: ['', '未启用'] };
    return {
      head: `<span class="main-title">插件<span class="sub">${MOCK.plugins.length} 个</span></span>
        <div class="main-actions"><button class="btn primary" id="addMcpBtn">${icon('plus', 15)} 添加 MCP 连接器</button></div>`,
      body: `<div class="view-pad">
        <div class="bar"><span class="row-sub">连接后工具会出现在权限确认里，按工具类型授权。</span></div>
        <div class="plugin-list">
          ${MOCK.plugins.map((p) => {
            const [cls, label] = statePill[p.state];
            return `<div class="plugin-row">
              <span class="skill-ico">${icon(p.kind === 'MCP' ? 'plug' : 'cpu', 17)}</span>
              <div class="plugin-main">
                <h4>${esc(p.name)} <span class="tag">${esc(p.kind)}</span></h4>
                <p>${esc(p.desc)} · 授权范围：${esc(p.scope)}</p>
              </div>
              <span class="pill ${cls}">${label}</span>
              <button class="btn ghost sm" data-plugin="${p.id}">${p.state === 'connected' ? '管理' : '连接'}</button>
            </div>`;
          }).join('')}
        </div>
        <div class="gap-note">${icon('shield', 15)}<span><b>能力现状：</b>MCP 配置需写入 CLI 的 settings；连接测试、凭据托管在 P1 打通（GUI-07）。</span></div>
      </div>`,
    };
  }

  function bindExt(root) {
    root.querySelectorAll('#extSeg button').forEach((b) => b.addEventListener('click', () => {
      App.state.extTab = b.dataset.tab;
      App.render();
    }));
    root.querySelectorAll('[data-sgroup]').forEach((b) => b.addEventListener('click', () => {
      App.state.skillGroup = b.dataset.sgroup;
      App.render();
    }));
    root.querySelectorAll('[data-skill]').forEach((el) => el.addEventListener('click', () => {
      el.classList.toggle('on');
      const s = MOCK.skills.find((x) => x.id === el.dataset.skill);
      if (s) s.on = el.classList.contains('on');
      toast('技能开关为视图演示，持久化待接配置层');
    }));
    root.querySelectorAll('[data-plugin]').forEach((b) => b.addEventListener('click', () => toast('插件管理：P1，需要 MCP 配置读写')));
    root.querySelector('#addMcpBtn')?.addEventListener('click', () => App.openMcpModal());
  }

  /* ---------------- 资料库 ---------------- */

  function drivePanel() {
    const cur = App.state.driveFolder;
    const rows = MOCK.libraryTree.map((n) => `
      <button class="session-item${n.id === cur ? ' active' : ''}" data-folder="${n.id}">
        <span class="session-title" style="display:flex;align-items:center;gap:8px">${icon(n.icon, 16)}${esc(n.name)}</span>
        <span class="session-meta">${n.count} 项</span>
      </button>`).join('');
    return {
      head: panelHead('资料库', `<button class="icon-btn" id="uploadBtn" title="上传">${icon('upload', 17)}</button>`),
      body: `${rows}
        <div class="group-label">本地</div>
        <button class="session-item" data-folder="local">
          <span class="session-title" style="display:flex;align-items:center;gap:8px">${icon('folder', 16)}已授权目录</span>
          <span class="session-meta">2 个</span>
        </button>
        <div class="panel-hint">云盘与企业知识需登录后按权限过滤。</div>`,
      title: '资料库',
    };
  }

  function driveMain() {
    const folder = App.state.driveFolder;
    const name = (MOCK.libraryTree.find((x) => x.id === folder) || { name: '本地目录' }).name;
    const files = MOCK.libraryFiles[folder] || [];
    const sel = App.state.fileName || (files[0] && files[0].name);
    const ico = { doc: 'fileText', sheet: 'fileSheet', image: 'fileImage', pdf: 'filePdf', video: 'fileVideo', ppt: 'filePpt', folder: 'folder', default: 'fileText' };

    const rows = files.map((f) => `
      <div class="file-row${f.name === sel ? ' active' : ''}" data-file="${esc(f.name)}" style="${f.name === sel ? 'background:var(--c-surface-2)' : ''}">
        <div class="file-name"><span class="file-ico ${f.type}">${icon(ico[f.type] || ico.default, 16)}</span><span>${esc(f.name)}</span></div>
        <div class="file-meta">${esc(f.size)}</div>
        <div class="file-meta">${esc(f.at)}</div>
        <button class="icon-btn" title="更多">${icon('more', 16)}</button>
      </div>`).join('');

    const cur = files.find((f) => f.name === sel) || files[0] || {};

    return {
      head: `<span class="main-title">资料库</span>
        <div class="main-actions">
          <span class="pill gap">企业知识 · P1</span>
          <button class="btn ghost" id="newFolderBtn">${icon('plus', 15)} 新建文件夹</button>
          <button class="btn primary" id="uploadBtn2">${icon('upload', 15)} 上传</button>
        </div>`,
      body: `<div class="drive">
        <div class="drive-main">
          <div class="crumb">资料库 ${icon('chevron', 12)} <b>${esc(name)}</b></div>
          <div class="drive-bar">
            <label class="search" style="width:260px">${icon('search', 16)}<input type="search" placeholder="搜索文件名" /></label>
            <div class="spacer"></div>
            <button class="btn ghost sm">${icon('refresh', 14)} 刷新</button>
          </div>
          <div class="file-table">
            <div class="file-row head"><span style="padding-left:42px">名称</span><span>大小</span><span>修改时间</span><span></span></div>
            ${rows || `<div class="empty"><p>这个目录还是空的。</p></div>`}
          </div>
          <div class="gap-note" style="margin:0 28px 24px">${icon('shield', 15)}<span><b>能力现状：</b>上传与目录管理走本地文件通道可先做；云盘、企业知识依赖 Web 接口与飞书权限（GUI-08）。</span></div>
        </div>
        <aside class="preview">
          <h3>${esc(cur.name || '未选择文件')}</h3>
          <div class="thumb">${cur.name ? '预览区 · PDF/Office/图片/视频' : '选择左侧文件查看'}</div>
          <div class="kv"><span>类型</span><b>${esc((cur.name || '').split('.').pop() || '—')}</b></div>
          <div class="kv"><span>大小</span><b>${esc(cur.size || '—')}</b></div>
          <div class="kv"><span>修改</span><b>${esc(cur.at || '—')}</b></div>
          <div style="display:flex;gap:8px;margin-top:6px">
            <button class="btn ghost sm" style="flex:1">引用到任务</button>
            <button class="btn ghost sm" style="flex:1">打开</button>
          </div>
        </aside>
      </div>`,
    };
  }

  function bindDrive(root) {
    root.querySelectorAll('[data-folder]').forEach((b) => b.addEventListener('click', () => {
      App.state.driveFolder = b.dataset.folder;
      App.state.fileName = null;
      App.render();
    }));
    root.querySelectorAll('[data-file]').forEach((b) => b.addEventListener('click', () => {
      App.state.fileName = b.dataset.file;
      App.render();
    }));
    root.querySelector('#uploadBtn')?.addEventListener('click', () => toast('上传：接 Electron dialog.showOpenDialog'));
    root.querySelector('#uploadBtn2')?.addEventListener('click', () => toast('上传：接 Electron dialog.showOpenDialog'));
    root.querySelector('#newFolderBtn')?.addEventListener('click', () => toast('新建文件夹：视图演示'));
  }

  /* ---------------- 设置 ---------------- */

  function settingsPanel() {
    const items = ['通用', '外观', '模型与推理', '存储与代理', '快捷键', '关于'];
    return {
      head: panelHead('设置', ''),
      body: items.map((n) => `<button class="session-item${n === App.state.settingsTab ? ' active' : ''}" data-stab="${esc(n)}">
        <span class="session-title">${esc(n)}</span></button>`).join('') +
        `<div class="panel-hint">客户端与 CLI 版本解耦，可分别升级。</div>`,
      title: '设置',
    };
  }

  function settingsMain() {
    return {
      head: `<span class="main-title">设置<span class="sub">${esc(App.state.settingsTab)}</span></span>`,
      body: `<div class="settings">
        <div class="set-group">
          <h3>通用</h3>
          <div class="set-row"><div class="label"><b>开机自启</b><span>登录后静默启动到托盘</span></div><button class="switch on" data-set="autostart"></button></div>
          <div class="set-row"><div class="label"><b>关闭行为</b><span>关闭窗口后是否退出</span></div>
            <select><option>最小化到托盘</option><option>直接退出</option></select></div>
          <div class="set-row"><div class="label"><b>语言</b><span>界面语言</span></div>
            <select><option>简体中文</option><option>English</option></select></div>
        </div>
        <div class="set-group">
          <h3>外观</h3>
          <div class="set-row"><div class="label"><b>主题</b><span>跟随系统或固定</span></div>
            <select><option>跟随系统</option><option>浅色</option><option>深色</option></select></div>
        </div>
        <div class="set-group">
          <h3>模型与推理</h3>
          <div class="set-row"><div class="label"><b>默认模型</b><span>新会话的初始模型</span></div>
            <select id="setModel"><option>Auto</option></select></div>
          <div class="set-row"><div class="label"><b>推理强度</b><span>Auto / low / medium / high</span></div>
            <select><option>Auto</option><option>low</option><option>medium</option><option>high</option></select></div>
          <div class="set-row"><div class="label"><b>默认权限</b><span>与 CLI 语义一致</span></div>
            <select><option>每次确认</option><option>风险时确认</option><option>全部允许</option></select></div>
        </div>
        <div class="set-group">
          <h3>存储与代理</h3>
          <div class="set-row"><div class="label"><b>工作目录</b><span>新会话默认 cwd</span></div>
            <input type="text" value="~/Doubao/chats" /></div>
          <div class="set-row"><div class="label"><b>代理</b><span>HTTP(S) 代理，留空走系统</span></div>
            <input type="text" placeholder="http://127.0.0.1:7890" /></div>
        </div>
        <div class="set-group">
          <h3>关于</h3>
          <div class="set-row"><div class="label"><b>豆包工作（Linux）</b><span>客户端 0.1.0 · CLI 2.39.2 · Electron 38.8.6</span></div>
            <button class="btn ghost sm">检查更新</button></div>
          <div class="set-row"><div class="label"><b>诊断</b><span>登录态、网络、密钥环、日志打包</span></div>
            <button class="btn ghost sm">导出日志</button></div>
        </div>
      </div>`,
    };
  }

  function bindSettings(root) {
    root.querySelectorAll('[data-stab]').forEach((b) => b.addEventListener('click', () => {
      App.state.settingsTab = b.dataset.stab;
      App.render();
    }));
    root.querySelectorAll('[data-set]').forEach((el) => el.addEventListener('click', () => el.classList.toggle('on')));
  }

  /* ---------------- 会话历史 ---------------- */

  function historyMain() {
    const groups = groupSessions(App.state.sessions);
    const rows = groups.map(([label, items]) => `
      <div class="group-label" style="padding-left:12px">${esc(label)}</div>
      ${items.map((s) => `
        <div class="list-row" data-session="${esc(s.sessionId)}" style="cursor:pointer">
          ${icon('fileText', 16)}
          <div class="row-main">
            <div class="row-title">${esc(s.title || '未命名任务')}</div>
            <div class="row-sub">${esc(s.cwd || '')} · ${esc((s.updatedAt || '').replace('T', ' ').slice(0, 16))}</div>
          </div>
          <button class="icon-btn" data-rename="${esc(s.sessionId)}" title="重命名">${icon('edit', 15)}</button>
          <button class="icon-btn" data-del="${esc(s.sessionId)}" title="删除">${icon('trash', 15)}</button>
        </div>`).join('')}`).join('');

    return {
      head: `<span class="main-title">会话历史<span class="sub">${App.state.sessions.length} 条 · 与 CLI 共用</span></span>
        <div class="main-actions"><label class="search" style="width:240px">${icon('search', 16)}<input type="search" placeholder="搜索标题或目录" /></label></div>`,
      body: `<div class="view-pad" style="max-width:860px">
        ${rows || `<div class="empty"><p>还没有会话。回工作台写第一件事。</p></div>`}
        <div class="gap-note">${icon('shield', 15)}<span><b>能力现状：</b>会话来自 <code>session/list</code>，可直接打开续聊；重命名、删除走 CLI 的会话命令，待接。</span></div>
      </div>`,
    };
  }

  function bindHistory(root) {
    root.querySelectorAll('[data-session]').forEach((el) => el.addEventListener('click', (e) => {
      if (e.target.closest('[data-rename]') || e.target.closest('[data-del]')) return;
      App.openSession(el.dataset.session);
    }));
    root.querySelectorAll('[data-rename]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      toast('重命名：接 doubao rename');
    }));
    root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      toast('删除：接 doubao delete');
    }));
  }

  /* ---------------- 会话分组 ---------------- */

  function groupSessions(list) {
    const today = [], earlier = [];
    const now = new Date();
    for (const s of list || []) {
      const t = s.updatedAt ? new Date(s.updatedAt) : null;
      if (t && now - t < 86400000) today.push(s);
      else earlier.push(s);
    }
    const out = [];
    if (today.length) out.push(['今天', today]);
    if (earlier.length) out.push(['更早', earlier]);
    return out;
  }

  /* ---------------- 对外 ---------------- */

  const SPEC = {
    home: { panel: homePanel, main: homeMain, bind: bindHome },
    history: { panel: homePanel, main: historyMain, bind: bindHistory },
    team: { panel: teamPanel, main: teamMain, bind: bindTeam },
    ext: { panel: extPanel, main: extMain, bind: bindExt },
    drive: { panel: drivePanel, main: driveMain, bind: bindDrive },
    settings: { panel: settingsPanel, main: settingsMain, bind: bindSettings },
  };

  function renderPanel(view) {
    const spec = SPEC[view] || SPEC.home;
    const p = spec.panel();
    document.querySelector('#panelHead').innerHTML = p.head;
    document.querySelector('#panelBody').innerHTML = p.body;
    if (spec.bind) spec.bind(document.querySelector('.panel'));
  }

  function render(view) {
    const spec = SPEC[view] || SPEC.home;
    const p = spec.panel();
    document.querySelector('#panelHead').innerHTML = p.head;
    document.querySelector('#panelBody').innerHTML = p.body;
    const m = spec.main();
    document.querySelector('#mainHead').innerHTML = m.head;
    const body = document.querySelector('#mainBody');
    body.innerHTML = m.body;
    if (spec.bind) spec.bind(document.querySelector('.shell'));
  }

  return { render, renderPanel, groupSessions, esc };
})();
