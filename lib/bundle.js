'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { waitForWorkbench } = require('./workbench-ready');
const { normalizeSettings, loadSettings } = require('./settings');

const OVERLAYS_DIR = path.join(__dirname, '..', 'overlays');

function readOverlay(filename) {
  return fs.readFileSync(path.join(OVERLAYS_DIR, filename), 'utf8').replace(/^\uFEFF/, '');
}

/**
 * Assemble an on-demand browser injection script from `settings`.
 * Combines the shared offscreen horizon glow, home glyphs and compositor-only CSS choreography.
 */
function buildInjectionBundle(overrideSettings = null, { version = '1.6.6', sidebarPreference = null } = {}) {
  const settings = overrideSettings && typeof overrideSettings === 'object'
    ? normalizeSettings(overrideSettings)
    : loadSettings();

  const cssText = readOverlay('prism-theme.css');
  const chunks = [
    '(() => {\n"use strict";',
    'function mountPrism() {',
    'try { window.__obsidian_prism_lite_dispose?.(); } catch {}',
  ];

  if (settings.geminiRipple) {
    chunks.push(readOverlay('ripple-core.js'));
    chunks.push(readOverlay('home-ripple-host.js'));
    if (settings.homeRippleStyle === 'vortex') {
      chunks.push(readOverlay('antigravity-vortex.js'));
    }
    chunks.push(readOverlay('gemini-ripple.js'));
  }

  if (settings.motionLevel !== 'off') {
    chunks.push(readOverlay('choreo-effects.js'));
  }

  if (settings.edgeAura) {
    chunks.push(readOverlay('edge-aura.js'));
  }

  if (settings.smoothCaret) {
    chunks.push(readOverlay('smooth-caret.js'));
  }

  if (settings.effortSlider) {
    chunks.push(readOverlay('animated-icons.js'));
    chunks.push(readOverlay('model-glyph-crystal.js'));
    chunks.push(readOverlay('effort-slider.js'));
  }

  if (settings.codeBlockFold) {
    chunks.push(readOverlay('codeblock-fold.js'));
  }

  if (settings.repoPickerEnhance) {
    chunks.push(readOverlay('repo-picker.js'));
  }

  if (settings.sidebarSwitcher) {
    chunks.push(readOverlay('sidebar-switcher.js'));
  }

  chunks.push(readOverlay('theme-runtime.js'));
  chunks.push(
    `window.__obsidianPrismLiteMount?.(${JSON.stringify(cssText)}, ${JSON.stringify(settings)}, ${JSON.stringify(version)}, ${JSON.stringify(sidebarPreference)});`
  );
  chunks.push('return Boolean(window.__agPrismLiteState);', '}');
  const fingerprint = createHash('sha256').update(chunks.join('\n')).digest('hex');
  chunks.push(`
const fingerprint = ${JSON.stringify(fingerprint)};
const previous = window.__agPrismLiteBoot;
if (previous?.fingerprint === fingerprint && previous.promise) return previous.promise;
previous?.cancel();
if (window.__agPrismLiteFingerprint === fingerprint && window.__agPrismLiteState &&
    document.getElementById('ag-prism-lite-style')) return true;

const controller = new AbortController();
const boot = { fingerprint, cancel: () => controller.abort() };
window.__agPrismLiteBoot = boot;
boot.promise = (${waitForWorkbench.toString()})({ requireBody: true, signal: controller.signal })
  .then(status => {
    if (status !== 'ready' || controller.signal.aborted) return false;
    if (!mountPrism()) return false;
    window.__agPrismLiteFingerprint = fingerprint;
    return true;
  })
  .finally(() => {
    if (window.__agPrismLiteBoot === boot) delete window.__agPrismLiteBoot;
  });
return boot.promise;
})();`);
  return chunks.join('\n;\n');
}

module.exports = { buildInjectionBundle };
