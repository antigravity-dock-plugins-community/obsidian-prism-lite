'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');

function statePath(port) {
  if (process.env.AGY_PRISM_LITE_STATE_FILE) {
    return process.env.AGY_PRISM_LITE_STATE_FILE;
  }
  return path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'state'),
    'obsidian-prism-lite',
    `service-${port}.json`
  );
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
    fs.renameSync(temp, file);
  } finally {
    try { fs.unlinkSync(temp); } catch {}
  }
}

function writeState(port, token) {
  writeJson(statePath(port), { token, pid: process.pid });
}

function readSidebarPreference(port) {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(path.dirname(statePath(port)), 'sidebar-tab.json'), 'utf8'));
    if (isSidebarPreference(value)) return value;
  } catch {}
  return null;
}

function isSidebarPreference(value) {
  return (value?.tab === 'projects' || value?.tab === 'conversations') &&
    Number.isSafeInteger(value.updatedAt) && value.updatedAt >= 0;
}

function writeSidebarPreference(port, value) {
  if (!isSidebarPreference(value)) return;
  writeJson(path.join(path.dirname(statePath(port)), 'sidebar-tab.json'), { tab: value.tab, updatedAt: value.updatedAt });
}

function removeState(port, token) {
  try {
    const file = statePath(port);
    if (JSON.parse(fs.readFileSync(file, 'utf8')).token === token) {
      fs.unlinkSync(file);
    }
  } catch {}
}

function stopService(port) {
  let token;
  try {
    token = JSON.parse(fs.readFileSync(statePath(port), 'utf8')).token;
  } catch {
    throw new Error('No obsidian-prism-lite service state found.');
  }
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/shutdown',
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
      (res) => {
        res.resume();
        res.on('end', () => (res.statusCode === 200 ? resolve() : reject(new Error(`Stop failed: HTTP ${res.statusCode}`))));
      }
    );
    req.on('error', reject);
    req.setTimeout(3000, () => req.destroy(new Error('Stop request timed out')));
    req.end();
  });
}

module.exports = { statePath, writeState, removeState, stopService, readSidebarPreference, writeSidebarPreference };
