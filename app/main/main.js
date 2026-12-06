'use strict';

const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, execFile } = require('child_process');
const { AcpClient } = require('./acp');

const SMOKE = process.argv.includes('--smoke');
const SHOTS = process.argv.includes('--shots');
const CWD = process.env.DOUBAO_WORKDIR || os.homedir();
try { fs.mkdirSync(CWD, { recursive: true }); } catch { /* ignore */ }

let win = null;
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

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#f5f6f7',
    title: '豆包工作',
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

async function runShots() {
  const outDir = process.env.DOUBAO_SMOKE_OUT || path.join(process.cwd(), 'out');
  const dir = path.join(outDir, 'shots');
  fs.mkdirSync(dir, { recursive: true });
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

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  if (SMOKE) {
    win.webContents.once('did-finish-load', () => setTimeout(runSmoke, 800));
  }
  if (SHOTS) {
    win.webContents.once('did-finish-load', () => setTimeout(runShots, 900));
  }
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => {
  if (acp) acp.stop();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => { if (acp) acp.stop(); });
