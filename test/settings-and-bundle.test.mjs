import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { DEFAULT_SETTINGS, normalizeSettings } = require('../lib/settings.js');
const { buildInjectionBundle } = require('../lib/bundle.js');

test('normalizeSettings enforces valid defaults and snaps ambientIntensity', () => {
  const clean = normalizeSettings(null);
  assert.deepEqual(clean, DEFAULT_SETTINGS);

  const custom = normalizeSettings({
    themeMode: 'light',
    palette: 'warm',
    lightPreset: 'alabaster',
    accentTone: 'iris',
    cornerStyle: 'soft',
    codeFont: 'jetbrains',
    codeLigatures: 'on',
    ambientIntensity: 0.7,
    sidebarSwitcher: 'off',
    motionLevel: 'invalid_tier',
    rippleFps: '120',
    pauseMotionInBackground: 'on',
    geminiRipple: false,
    homeRippleStyle: 'vortex',
    vortexDensity: 'official',
    vortexRush: 'strong',
    vortexRipple: 'gentle',
    effortSlider: 'on',
    codeBlockFold: 'on',
    repoPickerEnhance: 'off',
  });

  assert.equal(custom.themeMode, 'light');
  assert.equal(custom.palette, 'warm');
  assert.equal(custom.lightPreset, 'alabaster');
  assert.equal(custom.accentTone, 'iris');
  assert.equal(custom.cornerStyle, 'soft');
  assert.equal(custom.codeFont, 'jetbrains');
  assert.equal(custom.codeLigatures, true);
  assert.equal(custom.ambientIntensity, 70);
  assert.equal(custom.sidebarSwitcher, false);
  assert.equal(custom.motionLevel, DEFAULT_SETTINGS.motionLevel);
  assert.equal(clean.rippleFps, 60);
  assert.equal(custom.rippleFps, 120);
  assert.equal(normalizeSettings({ rippleFps: 0 }).rippleFps, 0);
  assert.equal(normalizeSettings({ rippleFps: '0' }).rippleFps, 0);
  assert.equal(normalizeSettings({ rippleFps: 'unlimited' }).rippleFps, 0);
  assert.equal(normalizeSettings({ rippleFps: null }).rippleFps, 60);
  assert.equal(normalizeSettings({ rippleFps: '' }).rippleFps, 60);
  assert.equal(normalizeSettings({ rippleFps: false }).rippleFps, 60);
  assert.equal(normalizeSettings({ rippleFps: 90 }).rippleFps, 60);
  assert.equal(clean.pauseMotionInBackground, false);
  assert.equal(custom.pauseMotionInBackground, true);
  assert.equal(custom.geminiRipple, false);
  assert.equal(clean.homeRippleStyle, 'glyph');
  assert.equal(custom.homeRippleStyle, 'vortex');
  assert.equal(normalizeSettings({ homeRippleStyle: 'invalid' }).homeRippleStyle, 'glyph');
  assert.equal(clean.vortexDensity, 'normal');
  assert.equal(custom.vortexDensity, 'official');
  assert.equal(normalizeSettings({ vortexDensity: 'unknown' }).vortexDensity, 'normal');
  assert.equal(clean.vortexRush, 'normal');
  assert.equal(custom.vortexRush, 'strong');
  assert.equal(normalizeSettings({ vortexRush: 'unknown' }).vortexRush, 'normal');
  assert.equal(clean.vortexRipple, 'normal');
  assert.equal(custom.vortexRipple, 'gentle');
  assert.equal(normalizeSettings({ vortexRipple: 'unknown' }).vortexRipple, 'normal');
  assert.equal(clean.repoPickerEnhance, true);
  assert.equal(custom.repoPickerEnhance, false);
});

test('buildInjectionBundle produces syntactically valid JS and strips disabled modules on demand', () => {
  const fullBundle = buildInjectionBundle(DEFAULT_SETTINGS);
  assert.doesNotThrow(() => new Function(fullBundle));
  assert.match(fullBundle, /"1\.6\.5"/);
  assert.match(buildInjectionBundle({ rippleFps: 120 }), /"rippleFps":120/);
  assert.match(buildInjectionBundle({ rippleFps: 0 }), /"rippleFps":0/);
  assert.match(buildInjectionBundle({ pauseMotionInBackground: true }), /"pauseMotionInBackground":true/);
  assert.match(fullBundle, /__agPrismLiteRippleCore/);
  assert.match(fullBundle, /__agPrismLiteHomeRippleHost/);
  assert.doesNotMatch(fullBundle, /function createAntigravityVortexController/);
  assert.match(fullBundle, /__agPrismLiteGeminiRipple/);
  assert.match(fullBundle, /__agPrismLiteChoreo/);
  assert.match(fullBundle, /__agPrismLiteEdgeAura/);
  assert.match(fullBundle, /__agPrismLiteSidebarSwitcher/);
  assert.match(fullBundle, /__agPrismLiteCodeFold/);
  assert.match(fullBundle, /__agPrismLiteRepoPicker/);
  assert.match(fullBundle, /__agPrismLiteEffortSlider/);
  assert.match(fullBundle, /__obsidianPrismLiteMount/);

  // Zero-conflict & light slimming: omitted bloat/unwanted modules must never be present
  assert.doesNotMatch(fullBundle, /mountDualMascotStage/);
  assert.doesNotMatch(fullBundle, /__agPrismThought/);
  assert.doesNotMatch(fullBundle, /__agCrystalPrismCore/);
  assert.doesNotMatch(fullBundle, /__agPrismConvAura/);
  assert.doesNotMatch(fullBundle, /__agMotionEngine/);
  assert.doesNotMatch(fullBundle, /createPrismRimCanvasController/);

  // Namespace isolation from upstream RMvdesi/obsidian-prism REMOVE_EXPRESSION targets
  const upstreamTargets = [
    'data-ag-cs-',
    'data-ces-',
    'ag-cs-ripple-host',
    'ag-cs-code-fold-btn',
    'ag-cs-smooth-caret',
    'ag-codex-effort-slider-styles',
    'orchestrator-effort-bar',
    '__agCsRippleCore',
    '__agPrismHomeRippleHost',
    '__agPrismModelGlyphCrystal',
    '__agPrismSmoothCaret',
    '__agAnimatedIcons',
    'AntigravityCodexEffortSlider',
    'data-ag-owned',
  ];
  for (const token of upstreamTargets) {
    const pattern = new RegExp(`(?<![a-z0-9_-])${token}${token.endsWith('-') ? '' : '(?![a-z0-9_-])'}`);
    assert.equal(pattern.test(fullBundle), false, `bundle must not share upstream identifier: ${token}`);
  }

  const minimalBundle = buildInjectionBundle({
    ...DEFAULT_SETTINGS,
    motionLevel: 'off',
    geminiRipple: false,
    edgeAura: false,
    smoothCaret: false,
    effortSlider: false,
    codeBlockFold: false,
    repoPickerEnhance: false,
    sidebarSwitcher: false,
  });
  assert.doesNotThrow(() => new Function(minimalBundle));
  assert.doesNotMatch(minimalBundle, /function computeRippleStage/);
  assert.doesNotMatch(minimalBundle, /function createGlyphField/);
  assert.doesNotMatch(minimalBundle, /function createChoreoEffectsController/);
  assert.doesNotMatch(minimalBundle, /function installCodexEffortSlider/);
  assert.doesNotMatch(minimalBundle, /function locateSidebarSections/);
  assert.doesNotMatch(minimalBundle, /function resolveCodeCardParts/);
  assert.doesNotMatch(minimalBundle, /function createRepoPickerController/);
  assert.ok(minimalBundle.length < fullBundle.length * 0.65, 'minimal bundle should omit disabled overlays');

  const vortexBundle = buildInjectionBundle({
    ...DEFAULT_SETTINGS,
    homeRippleStyle: 'vortex',
    vortexDensity: 'official',
    vortexRush: 'strong',
    vortexRipple: 'gentle',
  });
  assert.doesNotThrow(() => new Function(vortexBundle));
  assert.match(vortexBundle, /function createAntigravityVortexController/);
  assert.match(vortexBundle, /__agPrismLiteAntigravityVortex/);
  assert.match(vortexBundle, /__agPrismLiteHomeRippleHost/);
  assert.match(vortexBundle, /"homeRippleStyle":"vortex"/);
  for (const token of upstreamTargets) {
    const pattern = new RegExp(`(?<![a-z0-9_-])${token}${token.endsWith('-') ? '' : '(?![a-z0-9_-])'}`);
    assert.equal(pattern.test(vortexBundle), false, `vortex bundle must not share upstream identifier: ${token}`);
  }
});

test('preload waits for the Antigravity shell and body on the same URL without duplicate mounts', async () => {
  let shell = false;
  const observers = new Set();
  const document = {
    body: null,
    querySelector() { return shell ? {} : null; },
    getElementById() { return this.style || null; },
  };
  const context = vm.createContext({
    document,
    location: { protocol: 'https:', hostname: '127.0.0.1', pathname: '/' },
    AbortController,
    setTimeout,
    clearTimeout,
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(target) { assert.equal(target, document); observers.add(this); }
      disconnect() { observers.delete(this); }
    },
  });
  vm.runInContext('window = globalThis; top = globalThis; mounts = 0;', context);
  const bundle = buildInjectionBundle(DEFAULT_SETTINGS).replace(
    /^window\.__obsidianPrismLiteMount\?\.\(.+\);$/m,
    'mounts++; window.__agPrismLiteState = {}; document.style = {};'
  );
  assert.match(bundle, /mounts\+\+;/);

  const first = vm.runInContext(bundle, context);
  const duplicate = vm.runInContext(bundle, context);
  assert.equal(first, duplicate, 'preload and direct evaluation must share the boot');
  assert.equal(context.mounts, 0);
  assert.equal(observers.size, 1);

  document.body = {};
  for (const observer of observers) observer.callback();
  assert.equal(context.mounts, 0, 'body alone does not identify a loopback workbench');
  shell = true;
  for (const observer of observers) observer.callback();
  assert.equal(await first, true);
  assert.equal(observers.size, 0);
  assert.equal(context.mounts, 1);
  assert.equal(vm.runInContext(bundle, context), true);
  assert.equal(context.mounts, 1);

  context.location = { protocol: 'vscode-file:', hostname: 'vscode-app', pathname: '/workbench.html' };
  document.body = null;
  delete document.style;
  const stopped = vm.runInContext(bundle, context);
  context.__agPrismLiteBoot.cancel();
  assert.equal(await stopped, false, 'stop cancels a waiting preload');
  assert.equal(observers.size, 0);

  vm.runInContext('top = {};', context);
  assert.equal(await vm.runInContext(bundle, context), false);
  assert.equal(observers.size, 0, 'subframes must not start the workbench observer');
  assert.equal(context.mounts, 1);
});
