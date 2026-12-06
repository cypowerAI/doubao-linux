#!/usr/bin/env node
// ACP 探针 3：在全新进程里 load 一个历史会话，看历史如何回放
const { spawn } = require('child_process');
const fs = require('fs');
const readline = require('readline');
const path = require('path');

const BIN = '/home/user/work/doubao-cli/doubao-cli-2.39.2-linux-x64/doubao';
const CWD = '/home/user/work/doubao-cli/acp-probe/sandbox';
const OUT = '/home/user/work/doubao-cli/acp-probe/out';
const TARGET = process.argv[2];

const raw = fs.createWriteStream(path.join(OUT, 'acp3-raw.jsonl'), { flags: 'w' });
const t0 = Date.now();
let id = 1; const pending = new Map(); let replay = [];
const child = spawn(BIN, ['acp', 'serve'], { cwd: CWD, stdio: ['pipe', 'pipe', 'pipe'] });
child.stderr.on('data', d => process.stderr.write('[stderr] ' + d.toString()));

function send(o) { raw.write(JSON.stringify({ ts: Date.now() - t0, dir: 'out', msg: o }) + '\n'); child.stdin.write(JSON.stringify(o) + '\n'); }
function request(method, params) { const i = id++; return new Promise(r => { pending.set(i, r); send({ jsonrpc: '2.0', id: i, method, params }); }); }

readline.createInterface({ input: child.stdout }).on('line', (line) => {
  if (!line.trim()) return;
  let m; try { m = JSON.parse(line); } catch { return; }
  raw.write(JSON.stringify({ ts: Date.now() - t0, dir: 'in', msg: m }) + '\n');
  if (m.id !== undefined && (m.result || m.error)) { const r = pending.get(m.id); if (r) { pending.delete(m.id); r(m.error ? { __error: m.error } : m.result); } return; }
  if (m.method === 'session/update') {
    const u = m.params.update;
    replay.push(u.sessionUpdate);
    const txt = u.content && u.content.type === 'text' ? u.content.text : '';
    if (u.sessionUpdate === 'agent_message_chunk' || u.sessionUpdate === 'agent_thought_chunk') console.log(`  [${u.sessionUpdate}] ${JSON.stringify(txt).slice(0, 80)}`);
    return;
  }
  if (m.method === 'session/request_permission') {
    const p = (m.params.options || []).find(o => o.kind === 'allow_once') || m.params.options[0];
    send({ jsonrpc: '2.0', id: m.id, result: { outcome: { outcome: 'selected', optionId: p.optionId } } });
    return;
  }
});

(async () => {
  await request('initialize', { protocolVersion: 1, clientInfo: { name: 'doubao-linux-probe3', version: '0.1.0' }, clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false } });
  const t = Date.now();
  const r = await request('session/load', { sessionId: TARGET, cwd: CWD, mcpServers: [] });
  console.log(`session/load ${Date.now() - t}ms ->`, JSON.stringify(r).slice(0, 300));
  console.log('回放事件：', replay.join(', '));
  const p = await request('session/prompt', { sessionId: TARGET, prompt: [{ type: 'text', text: '刚才那个文件里写的是什么？' }] });
  console.log('续聊 stopReason=', p.stopReason);
  child.kill('SIGTERM'); setTimeout(() => process.exit(0), 300);
})();
