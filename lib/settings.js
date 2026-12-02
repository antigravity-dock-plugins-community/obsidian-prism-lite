'use strict';

const fs = require('node:fs');
const path = require('node:path');

const VALID_THEME_MODES = new Set(['auto', 'dark', 'light']);
const VALID_PALETTES = new Set(['obsidian', 'warm', 'host']);
const VALID_LIGHT_PRESETS = new Set(['crystal', 'alabaster']);
const VALID_ACCENTS = new Set(['follow', 'cobalt', 'iris', 'amber', 'mono']);
const VALID_CORNERS = new Set(['sharp', 'balanced', 'soft']);
const VALID_CODE_FONTS = new Set(['default', 'jetbrains', 'cascadia', 'sfmono']);
const VALID_AMBIENT = new Set([0, 35, 70, 100]);
const VALID_HOME_LAYOUTS = new Set(['studio', 'off']);
const VALID_MOTION_LEVELS = new Set(['off', 'subtle', 'standard', 'ultra']);
const VALID_RIPPLE_FPS = new Set([60, 120, 0]);
const VALID_HOME_RIPPLE_STYLES = new Set(['glyph', 'vortex']);
const VALID_VORTEX_DENSITIES = new Set(['sparse', 'normal', 'official']);
const VALID_VORTEX_RUSHES = new Set(['soft', 'normal', 'strong']);
const VALID_VORTEX_RIPPLES = new Set(['off', 'gentle', 'normal', 'strong']);
const VALID_LANGUAGES = new Set(['zh-CN', 'zh-TW', 'en']);

const DEFAULT_SETTINGS = Object.freeze({
  themeMode: 'auto',
  palette: 'obsidian',
  lightPreset: 'crystal',
  accentTone: 'follow',
  cornerStyle: 'balanced',
  codeFont: 'default',
  codeLigatures: false,
  ambientIntensity: 100,
  homeLayout: 'studio',
  composerRestyle: true,
  sidebarRestyle: true,
  sidebarCompact: false,
  sidebarNavFold: false,
  sidebarSwitcher: true,
  motionLevel: 'standard',
  rippleFps: 60,
  pauseMotionInBackground: false,
  geminiRipple: true,
  homeRippleStyle: 'glyph',
  vortexDensity: 'normal',
  vortexRush: 'normal',
  vortexRipple: 'normal',
  edgeAura: true,
  smoothCaret: true,
  effortSlider: true,
  codeBlockFold: true,
  repoPickerEnhance: true,
  sidecarThemeSync: true,
  language: 'zh-CN',
});

function pickEnum(val, validSet, fallback) {
  const s = String(val ?? '').trim();
  return validSet.has(s) ? s : fallback;
}

function pickBool(val, fallback) {
  if (typeof val === 'boolean') return val;
  if (val === 'on' || val === 'true' || val === 1 || val === '1') return true;
  if (val === 'off' || val === 'false' || val === 0 || val === '0') return false;
  return fallback;
}

function pickFps(val, fallback) {
  if (val === undefined || val === null || val === '' || typeof val === 'boolean') return fallback;
  if (typeof val === 'string' && /^(?:unlimited|max|uncapped|native)$/i.test(val.trim())) return 0;
  const n = Number(val);
  return VALID_RIPPLE_FPS.has(n) ? n : fallback;
}

function pickAmbient(val, fallback) {
  const n = Number(val);
  if (Number.isFinite(n)) {
    if (n <= 1 && n > 0) {
      const scaled = Math.round(n * 100);
      if (VALID_AMBIENT.has(scaled)) return scaled;
    }
    if (VALID_AMBIENT.has(n)) return n;
    // Snap to nearest valid step
    let best = fallback;
    let minDiff = Infinity;
    for (const candidate of VALID_AMBIENT) {
      const d = Math.abs(candidate - n);
      if (d < minDiff) {
        minDiff = d;
        best = candidate;
      }
    }
    return best;
  }
  return fallback;
}

function normalizeSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SETTINGS };
  }
  return {
    themeMode: pickEnum(raw.themeMode, VALID_THEME_MODES, DEFAULT_SETTINGS.themeMode),
    palette: pickEnum(raw.palette, VALID_PALETTES, DEFAULT_SETTINGS.palette),
    lightPreset: pickEnum(raw.lightPreset, VALID_LIGHT_PRESETS, DEFAULT_SETTINGS.lightPreset),
    accentTone: pickEnum(raw.accentTone, VALID_ACCENTS, DEFAULT_SETTINGS.accentTone),
    cornerStyle: pickEnum(raw.cornerStyle, VALID_CORNERS, DEFAULT_SETTINGS.cornerStyle),
    codeFont: pickEnum(raw.codeFont, VALID_CODE_FONTS, DEFAULT_SETTINGS.codeFont),
    codeLigatures: pickBool(raw.codeLigatures, DEFAULT_SETTINGS.codeLigatures),
    ambientIntensity: pickAmbient(raw.ambientIntensity, DEFAULT_SETTINGS.ambientIntensity),
    homeLayout: pickEnum(raw.homeLayout, VALID_HOME_LAYOUTS, DEFAULT_SETTINGS.homeLayout),
    composerRestyle: pickBool(raw.composerRestyle, DEFAULT_SETTINGS.composerRestyle),
    sidebarRestyle: pickBool(raw.sidebarRestyle, DEFAULT_SETTINGS.sidebarRestyle),
    sidebarCompact: pickBool(raw.sidebarCompact, DEFAULT_SETTINGS.sidebarCompact),
    sidebarNavFold: pickBool(raw.sidebarNavFold, DEFAULT_SETTINGS.sidebarNavFold),
    sidebarSwitcher: pickBool(raw.sidebarSwitcher, DEFAULT_SETTINGS.sidebarSwitcher),
    motionLevel: pickEnum(raw.motionLevel, VALID_MOTION_LEVELS, DEFAULT_SETTINGS.motionLevel),
    rippleFps: pickFps(raw.rippleFps, DEFAULT_SETTINGS.rippleFps),
    pauseMotionInBackground: pickBool(raw.pauseMotionInBackground, DEFAULT_SETTINGS.pauseMotionInBackground),
    geminiRipple: pickBool(raw.geminiRipple, DEFAULT_SETTINGS.geminiRipple),
    homeRippleStyle: pickEnum(raw.homeRippleStyle, VALID_HOME_RIPPLE_STYLES, DEFAULT_SETTINGS.homeRippleStyle),
    vortexDensity: pickEnum(raw.vortexDensity, VALID_VORTEX_DENSITIES, DEFAULT_SETTINGS.vortexDensity),
    vortexRush: pickEnum(raw.vortexRush, VALID_VORTEX_RUSHES, DEFAULT_SETTINGS.vortexRush),
    vortexRipple: pickEnum(raw.vortexRipple, VALID_VORTEX_RIPPLES, DEFAULT_SETTINGS.vortexRipple),
    edgeAura: pickBool(raw.edgeAura, DEFAULT_SETTINGS.edgeAura),
    smoothCaret: pickBool(raw.smoothCaret, DEFAULT_SETTINGS.smoothCaret),
    effortSlider: pickBool(raw.effortSlider, DEFAULT_SETTINGS.effortSlider),
    codeBlockFold: pickBool(raw.codeBlockFold, DEFAULT_SETTINGS.codeBlockFold),
    repoPickerEnhance: pickBool(raw.repoPickerEnhance, DEFAULT_SETTINGS.repoPickerEnhance),
    sidecarThemeSync: pickBool(raw.sidecarThemeSync, DEFAULT_SETTINGS.sidecarThemeSync),
    language: pickEnum(raw.language, VALID_LANGUAGES, DEFAULT_SETTINGS.language),
  };
}

function loadSettings(settingsPath = path.join(__dirname, '..', 'settings.json')) {
  try {
    if (!fs.existsSync(settingsPath)) return { ...DEFAULT_SETTINGS };
    const content = fs.readFileSync(settingsPath, 'utf8').replace(/^\uFEFF/, '');
    return normalizeSettings(JSON.parse(content));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

module.exports = {
  DEFAULT_SETTINGS,
  normalizeSettings,
  loadSettings,
};
