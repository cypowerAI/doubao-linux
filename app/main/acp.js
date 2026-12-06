'use strict';

// ACP 客户端：JSON-RPC 2.0 over stdio，驱动 `doubao acp serve`
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const readline = require('readline');
const fs = require('fs');

class AcpClient extends EventEmitter {
  constructor({ bin, cwd, extraArgs = [] }) {
    super();
    this.bin = bin;
    this.cwd = cwd;
    this.extraArgs = extraArgs;
    this.child = null;
    this.seq = 1;
    this.pending = new Map();
    this.closed = false;
  }

  start() {
    return new Promise((resolve, reject) => {
      this.child = spawn(this.bin, ['acp', 'serve', ...this.extraArgs], {
        cwd: this.cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env },
      });
      this.child.once('error', reject);
      this.child.once('spawn', resolve);

      const rl = readline.createInterface({ input: this.child.stdout });
      rl.on('line', (line) => this._onLine(line));

      let errBuf = '';
      this.child.stderr.on('data', (d) => {
        errBuf = (errBuf + d.toString()).slice(-4000);
        this.emit('stderr', d.toString());
      });
      this.child.once('exit', (code, signal) => {
        this.closed = true;
        this.emit('exit', { code, signal, stderr: errBuf });
        for (const [, p] of this.pending) p.reject(new Error('acp process exited'));
        this.pending.clear();
      });
    });
  }

  _write(obj) {
    if (!this.child || this.closed) throw new Error('acp not running');
    this.child.stdin.write(JSON.stringify(obj) + '\n');
  }

  request(method, params, timeoutMs = 0) {
    const id = this.seq++;
    return new Promise((resolve, reject) => {
      const timer = timeoutMs
        ? setTimeout(() => {
            this.pending.delete(id);
            reject(new Error(`timeout: ${method}`));
          }, timeoutMs)
        : null;
      this.pending.set(id, {
        resolve: (v) => { if (timer) clearTimeout(timer); resolve(v); },
        reject: (e) => { if (timer) clearTimeout(timer); reject(e); },
      });
      this._write({ jsonrpc: '2.0', id, method, params });
    });
  }

  notify(method, params) {
    this._write({ jsonrpc: '2.0', method, params });
  }

  respond(id, result) {
    this._write({ jsonrpc: '2.0', id, result });
  }

  _onLine(line) {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { this.emit('protocol-error', line); return; }

    // 响应
    if (msg.id !== undefined && (msg.result !== undefined || msg.error !== undefined)) {
      const p = this.pending.get(msg.id);
      if (p) {
        this.pending.delete(msg.id);
        msg.error ? p.reject(Object.assign(new Error(msg.error.message), { code: msg.error.code, data: msg.error.data })) : p.resolve(msg.result);
      }
      return;
    }

    // 通知
    if (msg.method === 'session/update') {
      this.emit('update', msg.params);
      return;
    }

    // agent 反向请求
    if (msg.method && msg.id !== undefined) {
      this._onAgentRequest(msg);
      return;
    }
  }

  _onAgentRequest(msg) {
    const { method, id, params } = msg;
    if (method === 'session/request_permission') {
      // 交给上层决定（UI 弹窗），默认拒绝避免卡死
      this.emit('permission', params, (outcome) => this.respond(id, { outcome }));
      return;
    }
    if (method === 'fs/read_text_file') {
      try {
        const content = fs.readFileSync(params.path, 'utf8');
        this.respond(id, { content });
      } catch (e) {
        this.respond(id, { content: '' });
      }
      return;
    }
    if (method === 'fs/write_text_file') {
      try {
        fs.mkdirSync(require('path').dirname(params.path), { recursive: true });
        fs.writeFileSync(params.path, params.content);
        this.respond(id, {});
      } catch (e) {
        this.respond(id, {});
      }
      return;
    }
    this._write({ jsonrpc: '2.0', id, error: { code: -32601, message: `unsupported: ${method}` } });
  }

  async initialize() {
    const res = await this.request('initialize', {
      protocolVersion: 1,
      clientInfo: { name: 'doubao-work-linux', version: '0.1.0', title: '豆包工作 Linux' },
      clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false },
    }, 20000);
    this.capabilities = res;
    return res;
  }

  stop() {
    this.closed = true;
    if (this.child) this.child.kill('SIGTERM');
  }
}

module.exports = { AcpClient };
