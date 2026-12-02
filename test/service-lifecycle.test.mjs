import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { CdpController, getJson } = require('../lib/cdp.js');
const { readSidebarPreference, writeSidebarPreference } = require('../lib/service.js');

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = path.resolve(TEST_DIR, '..');
const INDEX_PATH = path.join(PLUGIN_DIR, 'index.js');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close((err) => (err ? reject(err) : resolve(addr.port)));
    });
    srv.on('error', reject);
  });
}

function runCli(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [INDEX_PATH, ...args], {
      cwd: PLUGIN_DIR,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}

test('daemon starts, responds to /health <1.2s, stays single-instance, and stops cleanly via --stop', async () => {
  const port = await getFreePort();
  const stateFile = path.join(TEST_DIR, `.tmp-service-${port}.json`);
  const cdp = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/json/version') {
      res.end(JSON.stringify({ webSocketDebuggerUrl: `ws://127.0.0.1:${cdp.address().port}/devtools/browser/test` }));
    } else if (req.url === '/json/list') {
      res.end('[]');
    } else {
      res.writeHead(404).end('{}');
    }
  });
  await new Promise((resolve, reject) => {
    cdp.once('error', reject);
    cdp.listen(0, '127.0.0.1', resolve);
  });
  const env = {
    AGY_PRISM_LITE_PORT: String(port),
    AGY_PRISM_LITE_STATE_FILE: stateFile,
    AGY_PRISM_LITE_CDP_PORT: String(cdp.address().port),
  };

  const daemon = spawn(process.execPath, [INDEX_PATH, '--daemon'], {
    cwd: PLUGIN_DIR,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderr = '';
  let stdout = '';
  daemon.stderr.on('data', (chunk) => { stderr += chunk; });
  daemon.stdout.on('data', (chunk) => { stdout += chunk; });
  let healthMs = Infinity;
  try {
    let health = null;
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const start = performance.now();
      health = await getJson(port, '/health', 800);
      healthMs = performance.now() - start;
      if (health?.cdpPort === cdp.address().port) break;
      await new Promise((r) => setTimeout(r, 80));
    }

    assert.ok(health, 'daemon should expose /health');
    assert.equal(health.service, 'obsidian-prism-lite');
    assert.equal(health.version, '1.6.5');
    assert.equal(health.ok, true);
    assert.equal(health.cdpPort, cdp.address().port);
    assert.ok(healthMs < 1200);

    // Second instance must exit cleanly (idempotent singleton)
    const dup = await runCli(['--daemon'], env);
    assert.equal(dup.code, 0);
    assert.match(dup.stdout, /already running/i);

    // --status returns valid JSON
    const statusRes = await runCli(['--status'], env);
    assert.equal(statusRes.code, 0);
    assert.equal(JSON.parse(statusRes.stdout).service, 'obsidian-prism-lite');

    // --stop gracefully shuts down within 5s
    const stopRes = await runCli(['--stop'], env);
    assert.equal(stopRes.code, 0);

    const exitCode = await new Promise((resolve) => {
      if (daemon.exitCode !== null) return resolve(daemon.exitCode);
      const t = setTimeout(() => resolve(-1), 4000);
      daemon.once('exit', (c) => { clearTimeout(t); resolve(c); });
    });
    assert.equal(exitCode, 0);
    assert.match(stdout, /Listening.*Stopped/s);
    assert.equal(stderr, '');
    assert.equal(fs.existsSync(stateFile), false, 'state file should be cleaned up on --stop');
  } finally {
    if (daemon.exitCode === null) {
      daemon.kill('SIGKILL');
    }
    try { fs.unlinkSync(stateFile); } catch {}
    cdp.close();
    cdp.closeAllConnections();
  }
});

test('CDP retries a workbench whose URL stays the same and reports attachment only after mounting', async () => {
  const sockets = [];
  class MockSocket {
    constructor() { this.requests = []; sockets.push(this); }
    send(raw) { this.requests.push(JSON.parse(raw)); }
    close() { this.onclose?.(); }
    reply(id, value) {
      this.onmessage({ data: JSON.stringify({ id, result: { result: { value } } }) });
    }
  }
  const controller = new CdpController({ script: 'boot', WebSocketImpl: MockSocket, log() {} });
  const page = { id: 'startup', url: 'https://127.0.0.1:8050/', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/startup' };
  try {
    const pending = controller.connect(page);
    const first = sockets[0];
    first.onopen();
    assert.equal(first.requests[0].params.awaitPromise, true);
    first.reply(1, 'pending');
    assert.equal(await pending, false);
    assert.equal(controller.ignoredTargets.has(page.id), false, 'unhydrated workbench must remain eligible at the same URL');

    const attaching = controller.connect(page);
    const next = sockets[1];
    next.onopen();
    next.reply(1, 'ready');
    assert.deepEqual(next.requests.map(r => r.id), [1, 2]);
    next.reply(2);
    assert.equal(next.requests[2].method, 'Page.addScriptToEvaluateOnNewDocument');
    next.onmessage({ data: JSON.stringify({ id: 3, result: { identifier: 'preload' } }) });
    assert.equal(next.requests[3].params.awaitPromise, true);
    assert.equal(controller.attachedPages, 0);
    next.reply(4, true);
    assert.equal(await attaching, true);
    assert.equal(controller.attachedPages, 1);
  } finally {
    controller.stop();
  }
});

test('sidebar choice survives new CDP ports and only verified main-frame changes are saved', async () => {
  const dir = fs.mkdtempSync(path.join(TEST_DIR, '.tmp-sidebar-pref-'));
  const prior = process.env.AGY_PRISM_LITE_STATE_FILE;
  process.env.AGY_PRISM_LITE_STATE_FILE = path.join(dir, 'lifecycle.json');
  let ws;
  class MockSocket {
    constructor() { ws = this; this.requests = []; }
    send(raw) { this.requests.push(JSON.parse(raw)); }
    close() { this.onclose?.(); }
    emit(value) { this.onmessage({ data: JSON.stringify(value) }); }
    reply(id, value) { this.emit({ id, result: { result: { value } } }); }
  }
  const controller = new CdpController({
    WebSocketImpl: MockSocket,
    script: () => 'sidebar=' + JSON.stringify(readSidebarPreference(2222)),
    onSidebarPreference: (value) => writeSidebarPreference(3333, value),
    now: () => 10000,
    log() {},
  });
  try {
    assert.equal(readSidebarPreference(1001), null);
    writeSidebarPreference(1001, { tab: 'projects', updatedAt: 1 });
    assert.deepEqual(readSidebarPreference(1002), { tab: 'projects', updatedAt: 1 });
    const connected = controller.connect({ id: 'sidebar', url: 'https://127.0.0.1:5501/' });
    ws.onopen();
    ws.reply(1, 'ready');
    ws.reply(2);
    assert.equal(ws.requests.at(-1).method, 'Runtime.addBinding');
    const binding = ws.requests.at(-1).params.name;
    ws.reply(9);
    assert.match(ws.requests.at(-1).params.source, /projects/);
    ws.emit({ id: 3, result: { identifier: 'preload' } });
    ws.reply(4, true);
    assert.equal(await connected, true);

    function emitChoice(context, value) {
      ws.emit({ method: 'Runtime.bindingCalled', params: {
        name: binding, executionContextId: context, payload: JSON.stringify(value),
      }});
      return ws.requests.at(-1);
    }
    const child = emitChoice(9, { tab: 'conversations', updatedAt: 15 });
    assert.equal(child.params.contextId, 9);
    ws.reply(child.id, false);
    assert.equal(readSidebarPreference(1002).tab, 'projects');

    const root = emitChoice(2, { tab: 'conversations', updatedAt: 16 });
    assert.equal(root.params.contextId, 2);
    ws.reply(root.id, true);
    assert.deepEqual(readSidebarPreference(1003), { tab: 'conversations', updatedAt: 16 });
  } finally {
    controller.stop();
    if (prior === undefined) delete process.env.AGY_PRISM_LITE_STATE_FILE;
    else process.env.AGY_PRISM_LITE_STATE_FILE = prior;
    try { fs.unlinkSync(path.join(dir, 'sidebar-tab.json')); } catch {}
    fs.rmdirSync(dir);
  }
});
