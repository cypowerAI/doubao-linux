#!/usr/bin/env node
// ACP 探针：驱动 doubao acp serve，抓完整事件流
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const BIN = '/home/user/work/doubao-cli/doubao-cli-2.39.2-linux-x64/doubao';
const CWD = '/home/user/work/doubao-cli/acp-probe/sandbox';
const OUT = '/home/user/work/doubao-cli/acp-probe/out';
fs.mkdirSync(CWD, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const raw = fs.createWriteStream(path.join(OUT, 'acp-raw.jsonl'), { flags: 'w' });
const t0 = Date.now();
const events = [];
let nextId = 1;
const pending = new Map();
const stats = { updates: {}, stopReasons: [], permissionRequests: 0, errors: [] };

const child = spawn(BIN, ['acp', 'serve', '--permission-mode', 'default'], {
  cwd: CWD,
  stdio: ['pipe', 'pipe', 'pipe'],
  env: { ...process.env },
});

child.stderr.on('data', (d) => {
  const s = d.toString();
  process.stderr.write('[agent-stderr] ' + s);
  raw.write(JSON.stringify({ ts: Date.now() - t0, dir: 'stderr', text: s }) + '\n');
});

function send(obj) {
  raw.write(JSON.stringify({ ts: Date.now() - t0, dir: 'out', msg: obj }) + '\n');
  child.stdin.write(JSON.stringify(obj) + '\n');
}

function request(method, params) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, method });
    send({ jsonrpc: '2.0', id, method, params });
  });
}

function respond(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

const rl = readline.createInterface({ input: child.stdout });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch (e) { return; }
  raw.write(JSON.stringify({ ts: Date.now() - t0, dir: 'in', msg }) + '\n');

  // 响应
  if (msg.id !== undefined && (msg.result !== undefined || msg.error !== undefined)) {
    const p = pending.get(msg.id);
    if (p) {
      pending.delete(msg.id);
      msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    }
    return;
  }

  // 通知
  if (msg.method === 'session/update') {
    const u = msg.params.update || {};
    const kind = u.sessionUpdate || u.kind || 'unknown';
    stats.updates[kind] = (stats.updates[kind] || 0) + 1;
    events.push({ ts: Date.now() - t0, kind, update: u });
    return;
  }

  // agent → client 请求
  if (msg.method && msg.id !== undefined) {
    if (msg.method === 'session/request_permission') {
      stats.permissionRequests++;
      const opts = msg.params.options || [];
      const pick = opts.find(o => o.kind === 'allow_once') || opts.find(o => o.kind === 'allow_always') || opts[0];
      console.log(`[permission] ${msg.params.toolCall?.title || ''} -> ${pick?.optionId} (${opts.map(o => o.kind).join(',')})`);
      respond(msg.id, { outcome: { outcome: 'selected', optionId: pick?.optionId } });
      return;
    }
    if (msg.method === 'fs/read_text_file') {
      try {
        const content = fs.readFileSync(msg.params.path, 'utf8');
        respond(msg.id, { content });
      } catch (e) { respond(msg.id, { content: '' }); }
      return;
    }
    if (msg.method === 'fs/write_text_file') {
      try { fs.writeFileSync(msg.params.path, msg.params.content); respond(msg.id, {}); }
      catch (e) { respond(msg.id, {}); }
      return;
    }
    send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'not supported: ' + msg.method } });
    return;
  }
});

function preview(text, n = 60) {
  return (text || '').replace(/\s+/g, ' ').slice(0, n);
}

async function collect(label, promptText, { cancelAfter = 0 } = {}) {
  const start = Date.now();
  console.log(`\n===== ${label} =====\n> ${promptText}`);
  const p = request('session/prompt', {
    sessionId: SESSION,
    prompt: [{ type: 'text', text: promptText }],
  });
  if (cancelAfter) {
    setTimeout(() => {
      console.log(`[cancel] 发送 session/cancel`);
      send({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: SESSION } });
    }, cancelAfter);
  }
  const res = await p;
  const dur = Date.now() - start;
  stats.stopReasons.push({ label, stopReason: res.stopReason, ms: dur });
  console.log(`< stopReason=${res.stopReason} ${dur}ms`);
  return res;
}

let SESSION = null;

(async () => {
  const init = await request('initialize', {
    protocolVersion: 1,
    clientInfo: { name: 'doubao-linux-probe', version: '0.1.0', title: 'doubao-linux ACP 探针' },
    clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false },
  });
  console.log('initialize ->', JSON.stringify(init));

  const s = await request('session/new', { cwd: CWD, mcpServers: [] });
  SESSION = s.sessionId || s.session_id;
  console.log('session/new ->', JSON.stringify(s).slice(0, 300));

  await collect('A 工具调用', '在当前目录创建一个文件 hello-acp.txt，内容写 hello from acp，然后读回来告诉我内容。');
  await collect('B 纯文本', '用两句话解释 ACP 协议是做什么的。');
  await collect('C 中断', '写一篇大约 800 字的短文，主题是 Linux 桌面为什么需要好的 AI 客户端。', { cancelAfter: 2500 });

  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({
    stats,
    events: events.map(e => ({ ts: e.ts, kind: e.kind, text: preview(JSON.stringify(e.update), 400) })),
  }, null, 2));

  console.log('\n===== 统计 =====');
  console.log(JSON.stringify(stats, null, 2));
  console.log('文件：', fs.readdirSync(CWD).join(', '));
  child.kill('SIGTERM');
  setTimeout(() => process.exit(0), 300);
})().catch((e) => {
  console.error('FAILED:', e.message);
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ stats, error: e.message }, null, 2));
  child.kill('SIGTERM');
  process.exit(1);
});
