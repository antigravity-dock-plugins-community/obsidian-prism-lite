'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { CdpController, getJson } = require('./lib/cdp');
const { writeState, removeState, stopService, readSidebarPreference, writeSidebarPreference } = require('./lib/service');
const { loadSettings } = require('./lib/settings');
const { buildInjectionBundle } = require('./lib/bundle');
const { name, version } = require('./package.json');

const port = Number(process.env.AGY_PRISM_LITE_PORT || 12410);

function injectionScript(overrideSettings = null, sidebarPreference = null) {
  return buildInjectionBundle(overrideSettings, { version, sidebarPreference });
}

function cdpPort() {
  const idx = process.argv.indexOf('--cdp-port');
  const value = process.env.AGY_PRISM_LITE_CDP_PORT || (idx < 0 ? '' : process.argv[idx + 1]);
  if (!value || value === '{CDP_PORT}') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error('Invalid CDP port');
  return n;
}

const log = (message) => console.log(new Date().toISOString(), `[${name}]`, message);

async function main() {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid health port');

  if (process.argv.includes('--stop')) {
    if ((await getJson(port, '/health'))?.service === name) await stopService(port);
    return;
  }

  if (process.argv.includes('--status')) {
    const status = await getJson(port, '/health');
    if (status?.service !== name) throw new Error('Service is not running');
    console.log(JSON.stringify(status));
    return;
  }

  if (typeof WebSocket !== 'function') throw new Error('Node.js 22 or later is required');

  const activeSettings = loadSettings();
  let sidebarPreference = activeSettings.sidebarSwitcher ? readSidebarPreference(port) : null;
  let script = injectionScript(activeSettings, sidebarPreference);

  if (process.argv.includes('--once')) {
    const onceController = new CdpController({
      script,
      requestedPort: cdpPort(),
      log,
    });
    const res = await onceController.injectOnce();
    log(`Injected once: port=${res.port || 'none'}, pages=${res.attachedPages}`);
    return;
  }

  const token = crypto.randomBytes(24).toString('hex');
  let pollTimer;
  let stopping = false;

  const controller = new CdpController({
    script: () => script ??= injectionScript(activeSettings, sidebarPreference),
    requestedPort: cdpPort(),
    log,
    onHostGone: close,
    onSidebarPreference: activeSettings.sidebarSwitcher ? (value) => {
      if (sidebarPreference && (value.updatedAt < sidebarPreference.updatedAt ||
          (value.updatedAt === sidebarPreference.updatedAt && value.tab === sidebarPreference.tab))) return;
      try {
        writeSidebarPreference(port, value);
        sidebarPreference = value;
        script = null;
      } catch (error) {
        log(`Could not save sidebar tab: ${error.message}`);
      }
    } : null,
  });

  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({
        ok: true,
        service: name,
        version,
        cdpPort: controller.port,
        attachedPages: controller.attachedPages,
        palette: activeSettings.palette,
        themeMode: activeSettings.themeMode,
        motionLevel: activeSettings.motionLevel,
      }));
      return;
    }
    if (req.method === 'POST' && req.url === '/api/shutdown') {
      const expectedAuth = `Bearer ${token}`;
      const actualAuth = String(req.headers.authorization || '');
      const valid =
        actualAuth.length === expectedAuth.length &&
        crypto.timingSafeEqual(Buffer.from(actualAuth), Buffer.from(expectedAuth));
      if (!valid) {
        res.writeHead(403).end();
        return;
      }
      res.writeHead(200, { Connection: 'close' });
      res.end(() => void close());
      return;
    }
    res.writeHead(404).end();
  });

  async function close() {
    if (stopping) return;
    stopping = true;
    clearInterval(pollTimer);
    await controller.shutdown();
    removeState(port, token);
    server.close();
    server.closeAllConnections();
    log('Stopped');
  }

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
  } catch (error) {
    if (error.code === 'EADDRINUSE' && (await getJson(port, '/health'))?.service === name) {
      log('Service already running');
      return;
    }
    throw error;
  }

  try {
    writeState(port, token);
    process.once('SIGINT', close);
    process.once('SIGTERM', close);
    pollTimer = setInterval(() => void controller.poll(), 5000);
    void controller.poll();
    log(`Listening on 127.0.0.1:${port} (palette=${activeSettings.palette}, mode=${activeSettings.themeMode}, motion=${activeSettings.motionLevel})`);
  } catch (error) {
    await close();
    throw error;
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[${name}]`, error.message);
    process.exitCode = 1;
  });
}

module.exports = { injectionScript, loadSettings, port };
