'use strict';

const { app, BrowserWindow, ipcMain, shell, dialog, Tray, Menu, Notification, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, execFile } = require('child_process');
const { AcpClient } = require('./acp');

const SMOKE = process.argv.includes('--smoke');
const SHOTS = process.argv.includes('--shots');
const TRAYTEST = process.argv.includes('--tray-test');
const CWD = process.env.DOUBAO_WORKDIR || os.homedir();
try { fs.mkdirSync(CWD, { recursive: true }); } catch { /* ignore */ }

let win = null;
let tray = null;
let isQuitting = false;
let acp = null;
let sessionId = null;
let permSeq = 1;
const pendingPerms = new Map();

function resolveBin() {
  const candidates = [
    process.env.DOUBAO_BIN,
    '/opt/doubao-cli/current/doubao',
    '/opt/doubao-cli/2.39.2/doubao',
  ].filter(Boolean);
  for (const c of candidates) {
    try { fs.accessSync(c, fs.constants.X_OK); return c; } catch { /* next */ }
  }
  return null;
}

function runCli(args, timeout = 20000) {
  const bin = resolveBin();
  return new Promise((resolve) => {
    if (!bin) return resolve({ ok: false, error: 'doubao 未找到' });
    execFile(bin, args, { timeout, cwd: CWD }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? err.code : 0, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function iconPath(name) {
  return path.join(__dirname, '..', 'assets', name);
}

// 应用图标以 assets/icon.ico 为准：Windows 原生支持，Linux 上退回同源导出的 png
let cachedAppIcon = null;
function appIcon() {
  if (cachedAppIcon) return cachedAppIcon;
  for (const name of ['icon.ico', 'icon.png']) {
    const p = iconPath(name);
    if (!fs.existsSync(p)) continue;
    const img = nativeImage.createFromPath(p);
    if (!img.isEmpty()) {
      console.log('ICON_LOADED', name, JSON.stringify(img.getSize()));
      cachedAppIcon = img;
      return img;
    }
    console.log('ICON_EMPTY', name);
  }
  cachedAppIcon = nativeImage.createEmpty();
  return cachedAppIcon;
}

function trayImage() {
  const img = nativeImage.createFromPath(iconPath('tray.png'));
  return img.isEmpty() ? nativeImage.createEmpty() : img;
}

function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function notify(title, body) {
  try {
    if (!Notification.isSupported()) {
      // 没有通知守护进程时退化为任务栏闪烁，至少提示得到
      if (win && !win.isDestroyed()) { win.flashFrame(true); setTimeout(() => { try { win.flashFrame(false); } catch { /* ignore */ } }, 2500); }
      console.log('NOTIFY_UNSUPPORTED');
      return false;
    }
    const n = new Notification({ title, body, icon: trayImage(), silent: false });
    n.on('click', showWindow);
    n.show();
    console.log('NOTIFY', title);
    return true;
  } catch (e) {
    console.log('NOTIFY_ERROR', e.message);
    return false;
  }
}

function createTray() {
  try {
    tray = new Tray(trayImage());
    tray.setToolTip('豆包工作');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开豆包工作', click: showWindow },
      { label: '新建工作任务', click: () => { showWindow(); send('ui:new-task'); } },
      { type: 'separator' },
      { label: `版本 ${app.getVersion()}`, enabled: false },
      { label: '退出', click: () => { isQuitting = true; app.quit(); } },
    ]));
    tray.on('click', showWindow);
    console.log('TRAY_READY');
  } catch (e) {
    console.log('TRAY_ERROR', e.message);
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#f5f6f7',
    title: '豆包工作',
    icon: appIcon(),
    show: !SMOKE && !SHOTS,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  if (process.argv.includes('--dev')) win.webContents.openDevTools({ mode: 'detach' });

  win.on('close', (e) => {
    if (isQuitting || SHOTS || (SMOKE && !TRAYTEST)) return;
    e.preventDefault();
    win.hide();
    if (!global.__trayHintShown) {
      global.__trayHintShown = true;
      notify('豆包工作还在后台', '窗口已收进托盘，任务会继续跑。要退出请用托盘菜单。');
    }
  });
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

let acpReady = null;

async function ensureAcp() {
  if (acpReady) return acpReady;
  acpReady = (async () => {
    const bin = resolveBin();
    if (!bin) throw new Error('未找到 doubao 可执行文件，请设置 DOUBAO_BIN 或安装 doubao-cli 包');
    const client = new AcpClient({ bin, cwd: CWD });
    client.on('update', (params) => send('acp:update', params));
    client.on('stderr', (text) => send('acp:log', text.trim()));
    client.on('exit', (info) => send('acp:exit', info));
    client.on('permission', (params, respond) => {
      const id = permSeq++;
      pendingPerms.set(id, respond);
      send('acp:permission', { id, ...params });
      notify('需要你的确认', (params.toolCall && params.toolCall.title) || '有一个工具调用在等授权');
    });
    await client.start();
    await client.initialize();
    acp = client;
    send('acp:ready', client.capabilities);
    return client;
  })();
  try {
    return await acpReady;
  } catch (e) {
    acpReady = null;
    throw e;
  }
}

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    bin: resolveBin(),
    cwd: CWD,
    platform: process.platform,
    shots: SHOTS,
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  }));

  ipcMain.handle('acp:ensure', async () => {
    const c = await ensureAcp();
    return c.capabilities;
  });

  ipcMain.handle('acp:listSessions', async () => {
    const c = await ensureAcp();
    const res = await c.request('session/list', { cwd: CWD }, 20000);
    return res;
  });

  ipcMain.handle('acp:newSession', async (_e, opts = {}) => {
    const c = await ensureAcp();
    const res = await c.request('session/new', { cwd: CWD, mcpServers: [] }, 30000);
    sessionId = res.sessionId;
    return res;
  });

  ipcMain.handle('acp:loadSession', async (_e, id) => {
    const c = await ensureAcp();
    const res = await c.request('session/load', { sessionId: id, cwd: CWD, mcpServers: [] }, 60000);
    sessionId = id;
    return res;
  });

  ipcMain.handle('acp:prompt', async (_e, { text }) => {
    const c = await ensureAcp();
    if (!sessionId) throw new Error('没有活动会话');
    send('acp:prompt-start', { sessionId, text });
    const res = await c.request('session/prompt', {
      sessionId,
      prompt: [{ type: 'text', text }],
    }, 600000);
    send('acp:prompt-end', res);
    const brief = String(text || '').replace(/\s+/g, ' ').slice(0, 40);
    notify(res && res.stopReason === 'cancelled' ? '任务已中断' : '任务完成', brief || '回到窗口查看结果');
    return res;
  });

  ipcMain.handle('acp:cancel', async () => {
    const c = await ensureAcp();
    if (sessionId) c.notify('session/cancel', { sessionId });
    return true;
  });

  ipcMain.handle('acp:setConfig', async (_e, { configId, value }) => {
    const c = await ensureAcp();
    return c.request('session/set_config_option', { sessionId, configId, value }, 20000);
  });

  ipcMain.handle('acp:setMode', async (_e, { modeId }) => {
    const c = await ensureAcp();
    return c.request('session/set_mode', { sessionId, modeId }, 20000);
  });

  ipcMain.handle('acp:permissionResult', (_e, { id, optionId, allow }) => {
    const respond = pendingPerms.get(id);
    if (!respond) return false;
    pendingPerms.delete(id);
    respond(allow ? { outcome: 'selected', optionId } : { outcome: 'cancelled' });
    return true;
  });

  // 产物读写：只做预览与另存，不提供任意写入口
  ipcMain.handle('artifact:read', async (_e, filePath) => {
    try {
      const st = fs.statSync(filePath);
      if (!st.isFile()) return { ok: false, error: '不是文件' };
      const ext = path.extname(filePath).toLowerCase();
      const base = path.basename(filePath);
      if (st.size > 8 * 1024 * 1024) return { ok: false, error: '文件超过 8 MB，建议用默认应用打开', name: base, size: st.size, mtime: st.mtimeMs };
      if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp'].includes(ext)) {
        const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : ext === '.gif' ? 'image/gif' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        return { ok: true, kind: 'image', name: base, size: st.size, mtime: st.mtimeMs, dataUrl: `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}` };
      }
      const text = fs.readFileSync(filePath, 'utf8');
      return { ok: true, kind: 'text', name: base, size: st.size, mtime: st.mtimeMs, text: text.slice(0, 300000), truncated: text.length > 300000 };
    } catch (e) {
      return { ok: false, error: e.code === 'ENOENT' ? '文件不存在或已被移动' : e.message };
    }
  });

  ipcMain.handle('artifact:open', async (_e, filePath) => {
    const err = await shell.openPath(filePath);
    return { ok: !err, error: err };
  });

  ipcMain.handle('artifact:save', async (_e, filePath) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.basename(filePath) });
    if (r.canceled || !r.filePath) return { ok: false };
    fs.copyFileSync(filePath, r.filePath);
    return { ok: true, path: r.filePath };
  });

  ipcMain.handle('shell:openExternal', (_e, url) => {
    if (!/^https?:\/\/|^mailto:/i.test(String(url || ''))) return false;
    shell.openExternal(url);
    return true;
  });

  ipcMain.handle('cli:authStatus', () => runCli(['auth', 'status'], 15000));

  // 登录：起一个 login 进程，把二维码图片读成 dataURL 交给界面；进程保持到登录结束
  ipcMain.handle('cli:loginStart', async () => {
    const bin = resolveBin();
    if (!bin) return { ok: false, error: 'doubao 未找到' };
    if (global.__loginProc) return { ok: false, error: '登录流程已在进行' };
    const proc = spawn(bin, ['login', '--qr=png'], { cwd: CWD, stdio: ['ignore', 'pipe', 'pipe'] });
    global.__loginProc = proc;
    return await new Promise((resolve) => {
      let buf = '';
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      proc.stdout.on('data', (d) => {
        buf += d.toString();
        const m = buf.match(/QR_IMAGE=(\S+)/);
        if (m && fs.existsSync(m[1])) {
          const copy = path.join(os.tmpdir(), `doubao-login-${Date.now()}.png`);
          fs.copyFileSync(m[1], copy);
          const dataUrl = 'data:image/png;base64,' + fs.readFileSync(copy).toString('base64');
          finish({ ok: true, dataUrl });
        }
      });
      proc.on('exit', (code) => {
        global.__loginProc = null;
        finish({ ok: false, error: code === 0 ? '登录流程结束' : `登录失败（exit ${code}）`, code });
      });
      setTimeout(() => finish({ ok: false, error: '二维码生成超时' }), 20000);
    });
  });
}

/* 截图用的演示产物：真文件，抽屉预览走真实的读盘与渲染链路 */
function prepareDemoFiles() {
  const dir = '/tmp/doubao-demo';
  fs.mkdirSync(path.join(dir, 'notes'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'acp-events.md'), [
    '# ACP 事件模型',
    '',
    '按 `session/update` 的类型分三组，界面上各自有不同的落点。',
    '',
    '## 1. 消息流',
    '',
    '- `agent_message_chunk`：正文，直接追加',
    '- `agent_thought_chunk`：思考，折进 details',
    '',
    '## 2. 工具调用',
    '',
    '| 事件 | 合并键 | 状态机 |',
    '| --- | --- | --- |',
    '| `tool_call` | `toolCallId` | pending |',
    '| `tool_call_update` | `toolCallId` | in_progress → completed |',
    '',
    '```js',
    "const card = blocks.find((b) => b.id === u.toolCallId);",
    'if (card && u.status) card.status = u.status;',
    '```',
    '',
    '## 3. 命令与权限',
    '',
    '- `available_commands_update` 填「/」面板',
    '- 权限是 Agent 反向请求，阻塞在 `session/request_permission`',
    '',
    '> 中断走 `session/cancel`，回包 `stopReason: cancelled`。',
    '',
    '细节见 [协议验证报告](https://github.com/cypowerAI/doubao-linux)。',
  ].join('\n'), 'utf8');
  fs.writeFileSync(path.join(dir, 'ACP协议验证报告.md'), '# ACP 协议验证报告\n\n13 节，含 5 类事件、权限往返、中断与回放实测。\n', 'utf8');
  try { fs.copyFileSync(iconPath('icon.png'), path.join(dir, 'cover.png')); } catch { /* ignore */ }
}

async function runShots() {
  const outDir = process.env.DOUBAO_SMOKE_OUT || path.join(process.cwd(), 'out');
  const dir = path.join(outDir, 'shots');
  fs.mkdirSync(dir, { recursive: true });
  try { prepareDemoFiles(); } catch (e) { console.log('DEMO_FILES_ERR', e.message); }
  const seq = [
    ['01-home', "__goto('home')"],
    ['02-team-partners', "__goto('team')"],
    ['03-team-detail', "__demo('partner')"],
    ['04-auto-tasks', "__demo('tasks')"],
    ['05-skills', "__goto('ext')"],
    ['06-plugins', "__demo('plugins')"],
    ['07-library', "__goto('drive')"],
    ['08-history', "__goto('history')"],
    ['09-settings', "__goto('settings')"],
    ['10-conversation', "__demo('conv')"],
    ['11-task-modal', "__goto('home'); __openTask()"],
    ['12-artifacts', "__goto('home'); document.querySelector('#taskModal').hidden = true; __demo('conv'); __drawer()"],
    ['13-artifact-preview', "__demo('conv'); __drawer('/tmp/doubao-demo/acp-events.md')"],
    ['14-artifact-image', "__demo('conv'); __drawer('/tmp/doubao-demo/cover.png')"],
  ];
  const errors = [];
  for (const [name, code] of seq) {
    try {
      const wrapped = `(() => { try { ${code}; return 'ok'; } catch (e) { return 'ERR ' + (e && e.message) + ' @ ' + String(e && e.stack || '').slice(0, 220); } })()`;
      const r = await win.webContents.executeJavaScript(wrapped, true);
      if (typeof r === 'string' && r.startsWith('ERR')) { errors.push(`${name}: ${r}`); console.log('SHOT_ERR', name, r); }
    } catch (e) {
      errors.push(`${name}: ${e.message}`);
      console.log('SHOT_ERR', name, e.message);
      continue;
    }
    await new Promise((r) => setTimeout(r, 420));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(dir, name + '.png'), img.toPNG());
    console.log('SHOT', name);
  }
  fs.writeFileSync(path.join(dir, 'shots.json'), JSON.stringify({ errors }, null, 2));
  if (errors.length) console.log('SHOT_ERRORS', JSON.stringify(errors));
  app.quit();
}

async function runTrayTest() {
  await new Promise((r) => setTimeout(r, 600));
  if (win && !win.isVisible()) win.show();
  await new Promise((r) => setTimeout(r, 300));
  const before = {
    tray: !!tray,
    notifySupported: Notification.isSupported(),
    visible: !!win && win.isVisible(),
  };
  if (win) win.close();
  await new Promise((r) => setTimeout(r, 500));
  const after = {
    destroyed: !!win && win.isDestroyed(),
    visible: win && !win.isDestroyed() ? win.isVisible() : null,
  };
  console.log('TRAY_TEST', JSON.stringify({ ...before, ...after, hideOnClose: after.destroyed === false && after.visible === false }));
  isQuitting = true;
  app.quit();
}

async function runSmoke() {
  const outDir = process.env.DOUBAO_SMOKE_OUT || path.join(process.cwd(), 'out');
  fs.mkdirSync(outDir, { recursive: true });
  const t0 = Date.now();
  let summary = {};
  try {
    summary = await win.webContents.executeJavaScript('window.__smoke()', true);
  } catch (e) {
    summary = { error: String(e && e.message || e) };
  }
  await new Promise((r) => setTimeout(r, 600));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, 'smoke.png'), img.toPNG());
  fs.writeFileSync(path.join(outDir, 'smoke.json'), JSON.stringify({ ...summary, ms: Date.now() - t0 }, null, 2));
  console.log('SMOKE_RESULT', JSON.stringify(summary));
  app.quit();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  if (!SHOTS) createTray();
  if (SMOKE) {
    win.webContents.once('did-finish-load', () => setTimeout(runSmoke, 800));
  }
  if (SHOTS) {
    win.webContents.once('did-finish-load', () => setTimeout(runShots, 900));
  }
  if (TRAYTEST) {
    win.webContents.once('did-finish-load', () => setTimeout(runTrayTest, 900));
  }
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => {
  // 有托盘时常驻后台；没有托盘（截图/冒烟/无桌面环境）时正常退出
  if (acp) acp.stop();
  if (!tray && process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => { isQuitting = true; if (acp) acp.stop(); });
