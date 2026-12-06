#!/usr/bin/env node
// ACP 探针 2：会话列表 / 恢复 / 模式切换 / 配置项
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const BIN = '/home/user/work/doubao-cli/doubao-cli-2.39.2-linux-x64/doubao';
const CWD = '/home/user/work/doubao-cli/acp-probe/sandbox';
const OUT = '/home/user/work/doubao-cli/acp-probe/out';

const raw = fs.createWriteStream(path.join(OUT, 'acp2-raw.jsonl'), { flags: 'w' });
const t0 = Date.now();
let nextId = 1;
const pending = new Map();

const child = spawn(BIN, ['acp', 'serve'], { cwd: CWD, stdio: ['pipe', 'pipe', 'pipe'] });
child.stderr.on('data', d => process.stderr.write('[stderr] ' + d.toString()));

function send(o) { raw.write(JSON.stringify({ ts: Date.now() - t0, dir: 'out', msg: o }) + '\n'); child.stdin.write(JSON.stringify(o) + '\n'); }
function request(method, params) {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    send({ jsonrpc: '2.0', id, method, params });
  });
}
const rl = readline.createInterface({ input: child.stdout });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let m; try { m = JSON.parse(line); } catch { return; }
  raw.write(JSON.stringify({ ts: Date.now() - t0, dir: 'in', msg: m }) + '\n');
  if (m.id !== undefined && (m.result || m.error)) { const r = pending.get(m.id); if (r) { pending.delete(m.id); r(m.error ? { __error: m.error } : m.result); } return; }
  if (m.method === 'session/request_permission') {
    const p = (m.params.options || []).find(o => o.kind === 'allow_once') || m.params.options[0];
    send({ jsonrpc: '2.0', id: m.id, result: { outcome: { outcome: 'selected', optionId: p.optionId } } });
    return;
  }
  if (m.method && m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'no' } });
});

const show = (label, r) => console.log(`\n### ${label}\n` + JSON.stringify(r, null, 1).slice(0, 900));

(async () => {
  show('initialize', await request('initialize', {
    protocolVersion: 1,
    clientInfo: { name: 'doubao-linux-probe2', version: '0.1.0' },
    clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false },
  }));

  show('session/list', await request('session/list', { cwd: CWD }));

  const s = await request('session/new', { cwd: CWD, mcpServers: [] });
  console.log('\n### session/new ->', s.sessionId, 'mode=', s.modes.currentModeId,
    'configIds=', (s.configOptions || []).map(c => c.id).join(','));

  const p1 = await request('session/prompt', { sessionId: s.sessionId, prompt: [{ type: 'text', text: '只回四个字：探针就绪' }] });
  console.log('prompt1 stopReason=', p1.stopReason);

  show('session/set_mode', await request('session/set_mode', { sessionId: s.sessionId, modeId: 'auto' }));

  show('session/set_config_option', await request('session/set_config_option', { sessionId: s.sessionId, configId: 'model', value: 'person-glm-5-4' }));

  const before = Date.now();
  const load = await request('session/load', { sessionId: s.sessionId, cwd: CWD, mcpServers: [] });
  console.log(`\n### session/load (${Date.now() - before}ms) 回放事件数=${load.__error ? 'ERR ' + JSON.stringify(load.__error) : 'ok'}`);

  show('session/list 之后', await request('session/list', {}));

  child.kill('SIGTERM');
  setTimeout(() => process.exit(0), 300);
})();
