// Obsidian Prism Lite — Model Effort Slider (adapted from RMvdesi/obsidian-prism & LLYSH-HANNARI, GPL-3.0 / MIT)
(function (g) {
  if (g) g.__agPrismLiteEffortSliderNoAutoBoot = true;
})(typeof globalThis !== 'undefined' ? globalThis : window);

"use strict";
/**
* Antigravity Codex 风格推理等级滑条 (antigravity-codex-effort-slider)
*
* 设计目标与核心约束：
* 1. 深度适配 Google Antigravity 原生架构（基于 @exa/agent-ui-toolkit 与 React Fiber 状态树），
*    而非盲目照搬 DeepSeek Harness 的 DOM 假设。
* 2. 在原生模型菜单 ([data-testid="model-selector-panel"]) 底部（模型列表与 View Usage 之间）
*    挂载专属「推理等级」滑条行；屏蔽模型行冗余的右侧悬停档位子菜单，保留模型行右侧档位文字并随档位着色。
* 3. 在菜单内点击上方模型行切换模型时不自动关闭菜单，下方滑条即时联动该模型的可用档位
*    （单档位模型如 GPT-OSS 120B 自动置灰锁定）。
* 4. 拖动滑条过程中，圆钮连续跟随指针；一旦滑过档位边界（无需等松手），立即通过 React Fiber
*    调用官方 setModelConfigByLabelForConversation 切换真实档位，菜单保持常开。
* 5. 针对 Antigravity 的三档模型 (Low / Medium / High) 采用 0 -> 0.5 -> 1.0 满配能量映射：
*    - Low (0%)    : 纯蓝 (#4d93f8) 轨道 + 0 能量 + 0 星尘 + 蓝色文字
*    - Medium (50%): 蓝紫过渡 (#9333ea) + 0.5 能量 + 11 颗星尘 (1x 闪烁速度) + 蓝紫文字
*    - High (100%) : 深紫星云 (#4c1d95) + 流光扫掠 + 22 颗星尘全开 (2x 速度) + 紫色边框光晕 + 亮紫文字
*/
(function (root, factory) {
try {
var exportsObj = factory(root);
if (typeof module === "object" && module && typeof module.exports === "object") {
module.exports = exportsObj;
}
if (root && typeof root === "object") {
root.__agPrismLiteEffortSlider = exportsObj;
}
} catch (err) {
// Factory error handled silently
}
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, function (globalRoot) {
// ── 常量与默认几何参数 ──────────────────────────────────────────────────────
var STYLE_ELEMENT_ID = "ag-lite-effort-slider-styles";
var TRACK_HEIGHT = 28;
var KNOB_SIZE = 28;
var KNOB_RADIUS = KNOB_SIZE / 2;
var BASE_SPEEDUP = 4;
// Antigravity 默认三档模型 (Low / Medium / High) 无 Off 档，因此能量起点为 0、中点为 0.5；
// 若遇到首档为 Off 的四档模型 (Off / Low / High / Max)，energyStopsFor 会自动返回 { start: 1/3, end: 2/3 }。
var ENERGY_START = 0;
var ENERGY_END = 0.5;
var MIN_HEIGHT_SLOTS = 2;
// Antigravity 官方推理档位枚举与展示名映射（对应 main.js 中的 DXb / EXb / GXb）
var AG_EFFORT_ORDER = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
var AG_EFFORT_LABELS = {
off: "Off",
minimal: "Minimal",
low: "Low",
medium: "Medium",
high: "High",
xhigh: "Extra",
max: "Max"
};
var AG_MODEL_LABEL_RE = /^(.*?)\s*\((off|minimal|low|medium|high|xhigh|extra|max)(?:\s+thinking)?\)\s*$/i;
var _EFF_ALIAS = Object.create(null);
"xhigh:xhigh|extra|extra high|超高|极高|極高|特高|很高;high:high|高;medium:medium|med|中|中等;low:low|低;minimal:minimal|极低|極低|最小|最低|极简|極簡;max:max|最高|最大|极限|極限;off:off|关闭|關閉|关|關|不推理|无|無|none|disabled;auto:auto|自动|自動;thinking:thinking|深度思考|思考中|思考;fixed:fixed|固定".split(";").forEach(function (g) {
var p = g.split(":"), k = p[0], vs = p[1].split("|");
for (var i = 0; i < vs.length; i += 1) _EFF_ALIAS[vs[i]] = k;
});
function _normEffTxt(raw) {
var s = String(raw || "").trim().replace(/^[(\uff08]+|[)\uff09]+$/g, "").trim().replace(/\s+thinking$/i, "").toLowerCase();
return _EFF_ALIAS[s] || _EFF_ALIAS[s.replace(/(.+?)(?:思考|推理|强度|強度)$/, "$1")] || "";
}
function _sameEffTxt(a, b) {
if (a === b) return true;
var ka = _normEffTxt(a), kb = _normEffTxt(b);
return Boolean(ka && kb && ka === kb);
}
// Claude 专属主题常量（6×60 点阵、1.6s 从右至左扫掠、Capsule 胶囊滑块）
var CLAUDE_CELL = 28 / 6; // ≈ 4.67px
var CLAUDE_ROWS = 6;
var CLAUDE_SWEEP_MS = 1600;
var CLAUDE_REUSE_MS = 8000;
var CLAUDE_KNOB_W = 24;
var CLAUDE_KNOB_H = 30;
var CLAUDE_KNOB_R = 7;
function isClaudeModel(name) {
if (!name || typeof name !== "string") return false;
return /claude/i.test(name);
}
// ── 连续物理运动参数 ────────────────────────────────────────────────────────
// full: 完整星云阻尼变速动画；fast: 快速 ~70ms 跟手吸附（默认）；quick: 0 动画直接跳格
var _F = Object.freeze;
var MOTION = _F({ maxSpeed: 3.2, accel: 28, decel: 18, snapEps: 0.0015, velEps: 0.01 });
var MOTION_REDUCED = _F({ maxSpeed: 1e6, accel: 1e9, decel: 1e9, snapEps: 1e-4, velEps: 1e6 });
var MOTION_FAST = _F({ maxSpeed: 5.2, accel: 64, decel: 44, snapEps: 0.0015, velEps: 0.015 });
var _REL_PRJ = 0.09, _PS_EMA = 0.45, _PS_STL = 0.05, _PS_TAU = 0.035;
var SETTINGS_KEY = "ag.codexEffortSlider.settings.v1";
var LEGACY_SETTINGS_KEY = "dsh.codexEffortSlider.settings.v1";
var SETTINGS_EVENT = "ag:codex-effort-slider:settings";
var SETTINGS_VERSION = 1;
var SETTINGS_SCHEMA = _F([
_F({ key: "motion", label: "动画效果", defaultValue: "fast", options: _F([
_F({ value: "fast", label: "快速动画", hint: "拨过 1/3 即切档 · ~70ms 快速吸附" }),
_F({ value: "quick", label: "简洁动画", hint: "无过渡 · 直接跳档" }),
_F({ value: "full", label: "完整动画", hint: "匀变速追赶 + 星尘渐亮" })
]) }),
_F({ key: "ticks", label: "已到达档位的刻度点", defaultValue: "highlight", options: _F([
_F({ value: "highlight", label: "亮白显示", hint: "默认 · 已滑过档位高亮" }),
_F({ value: "dim", label: "与未到达同色", hint: "所有刻度点保持柔和半透明" }),
_F({ value: "hidden", label: "隐藏", hint: "不显示任何刻度点" })
]) })
]);
function schemaDefaults() {
var out = { v: SETTINGS_VERSION };
for (var i = 0; i < SETTINGS_SCHEMA.length; i += 1) {
var item = SETTINGS_SCHEMA[i];
out[item.key] = item.defaultValue;
}
return out;
}
function normalizeSettings(raw) {
var base = schemaDefaults();
if (!raw || typeof raw !== "object") return base;
for (var i = 0; i < SETTINGS_SCHEMA.length; i += 1) {
var item = SETTINGS_SCHEMA[i];
var candidate = raw[item.key];
var matched = false;
for (var j = 0; j < item.options.length; j += 1) {
if (item.options[j].value === candidate) {
matched = true;
break;
}
}
if (matched) base[item.key] = candidate;
}
if (!raw.motion && raw.reducedMotion === true) {
base.motion = "quick";
}
return base;
}
function _win(w) { return w || (typeof window !== "undefined" ? window : globalRoot); }
function resolveStorage(win) {
try { var w = _win(win); return w && w.localStorage || null; } catch (e) { return null; }
}
var _cfgCache = null, _cfgStorage = null;
function _invCfg() { _cfgCache = null; _cfgStorage = null; }
function readSettings(win) {
var s = resolveStorage(win);
if (!s) return schemaDefaults();
if (_cfgCache && _cfgStorage === s) return _cfgCache;
try {
var t = s.getItem(SETTINGS_KEY) || s.getItem(LEGACY_SETTINGS_KEY);
_cfgCache = t ? normalizeSettings(JSON.parse(t)) : schemaDefaults();
_cfgStorage = s;
return _cfgCache;
} catch (e) { return schemaDefaults(); }
}
function writeSettings(patch, win) {
var w = _win(win), next = normalizeSettings(Object.assign({}, readSettings(w), patch || {}));
var s = resolveStorage(w);
if (s) { try { s.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch (e) {} }
_cfgCache = s ? next : null;
_cfgStorage = s;
try { if (w && w.dispatchEvent && w.CustomEvent) w.dispatchEvent(new w.CustomEvent(SETTINGS_EVENT, { detail: next })); } catch (e) {}
return next;
}
function resetSettings(win) { return writeSettings(schemaDefaults(), win); }
function onSettingsChange(fn, win) {
var w = _win(win);
if (!w || typeof w.addEventListener !== "function") return function () {};
var hC = function (ev) { _invCfg(); fn(ev && ev.detail ? normalizeSettings(ev.detail) : readSettings(w)); };
var hS = function (ev) { if (ev && (ev.key === SETTINGS_KEY || ev.key === LEGACY_SETTINGS_KEY)) { _invCfg(); fn(readSettings(w)); } };
w.addEventListener(SETTINGS_EVENT, hC); w.addEventListener("storage", hS);
return function () { w.removeEventListener(SETTINGS_EVENT, hC); w.removeEventListener("storage", hS); };
}
function prefersReducedMotion(win) {
var w = _win(win);
try { return Boolean(w && w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
}
function getPrismRootAttr(doc, win, attr) {
try {
var d = doc || (win && win.document) || (typeof document !== "undefined" ? document : null);
if (d && d.documentElement && typeof d.documentElement.getAttribute === "function") {
return d.documentElement.getAttribute(attr) || "";
}
} catch (err) {}
return "";
}
function isPrismMotionOff(doc, win) {
return getPrismRootAttr(doc, win, "data-ag-lite-cs-motion") === "off" || prefersReducedMotion(win);
}
function resolvePrismAccentTone(doc, win) {
var ac = getPrismRootAttr(doc, win, "data-ag-lite-cs-accent");
return ac === "mono" || ac === "amber" || ac === "iris" || ac === "cobalt" ? ac : "follow";
}
function motionMode(win, explicitSettings, doc) {
if (isPrismMotionOff(doc, win)) return "quick";
var s = explicitSettings ? normalizeSettings(explicitSettings) : readSettings(win);
return s.motion || "fast";
}
function motionParamsForMode(mode) {
if (mode === "quick") return MOTION_REDUCED;
if (mode === "full") return MOTION;
return MOTION_FAST;
}
// ── 诊断环形缓冲区 ──────────────────────────────────────────────────────────
var _tr = [];
function tracePush(type, detail) {
var e = Object.assign({ t: Date.now(), type: String(type || "event") }, detail && typeof detail === "object" ? detail : null);
_tr.push(e);
if (_tr.length > 200) _tr.splice(0, _tr.length - 200);
}
function dumpTrace(win) {
var w = _win(win);
return { plugin: "antigravity-codex-effort-slider@1.6.7", time: new Date().toISOString(), ua: w && w.navigator ? w.navigator.userAgent : "node", settings: readSettings(w), events: _tr.slice() };
}
function clamp01(v) { var n = Number(v); return !Number.isFinite(n) || n <= 0 ? 0 : n >= 1 ? 1 : n; }
function clampAbs(v, l) { var m = Math.max(0, Number(l) || 0), n = Number(v) || 0; return n > m ? m : n < -m ? -m : n; }
function pctFromIndex(i, c) { var n = Number(c) || 0; return n <= 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round(Number(i) || 0))) / (n - 1); }
function indexFromPct(p, c) { var n = Number(c) || 0; return n <= 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round(clamp01(p) * (n - 1)))); }
/**
* 迟滞棘轮分档器（Hysteresis Detent）：
* - 向新档位方向推进过 1/3 格宽即刻触发跳档，保证「拖过边界立即切档」的轻快手感；
* - 往回退则需要退过 2/3 格宽（留出 [1/3, 2/3] 迟滞带），防止手指停在边界附近时左右抖动。
*/
function detentTargetIndex(currentIndex, ptrPct, count) {
var n = Number(count) || 0;
if (n <= 1) return 0;
var p = clamp01(ptrPct);
if (typeof currentIndex !== "number" || currentIndex < 0 || currentIndex >= n) {
return indexFromPct(p, n);
}
var step = 1 / (n - 1);
var forwardThreshold = 1 / 3;
var idx = currentIndex;
var curCenter = idx * step;
if (p >= curCenter) {
while (idx < n - 1 && p >= (idx + forwardThreshold) * step - 1e-9) {
idx += 1;
}
} else {
while (idx > 0 && p <= (idx - forwardThreshold) * step + 1e-9) {
idx -= 1;
}
}
return idx;
}
function knobOffsetOf(pct, radiusPx) {
var p = clamp01(pct);
var r = typeof radiusPx === "number" && Number.isFinite(radiusPx) ? radiusPx : KNOB_RADIUS;
return "calc(" + r + "px + (100% - " + (r * 2) + "px) * " + p + ")";
}
function motionSettled(state, params) {
if (!state) return true;
var cfg = params || MOTION;
var dist = Math.abs((Number(state.target) || 0) - (Number(state.x) || 0));
var vel = Math.abs(Number(state.v) || 0);
return dist <= cfg.snapEps && vel <= cfg.velEps;
}
/**
* 连续物理步进器：基于刹车距离 v^2 / (2 * decel) 平滑追赶 target，无过冲回弹
*/
function motionStep(state, dtSeconds, params) {
if (!state) return;
var cfg = params || MOTION;
var dt = Number(dtSeconds);
if (!Number.isFinite(dt) || dt <= 0) return;
if (dt > 0.05) dt = 0.05;
var target = clamp01(state.target);
var x = clamp01(state.x);
var v = Number(state.v) || 0;
var diff = target - x;
var dist = Math.abs(diff);
if (dist <= cfg.snapEps && Math.abs(v) <= cfg.velEps) {
state.x = target;
state.v = 0;
state.a = 0;
return;
}
var dir = diff >= 0 ? 1 : -1;
var movingTowards = v * dir >= 0;
var stopDist = (v * v) / (2 * cfg.decel);
var a = 0;
if (!movingTowards) {
a = dir * cfg.accel;
} else if (stopDist >= dist) {
a = -dir * cfg.decel;
} else {
a = dir * cfg.accel;
}
var nextV = clampAbs(v + a * dt, cfg.maxSpeed);
var nextX = x + nextV * dt;
// 防止单步跨越目标造成振荡
if ((target - x) * (target - nextX) <= 0 && Math.abs(nextV) <= cfg.maxSpeed) {
state.x = target;
state.v = 0;
state.a = 0;
return;
}
if (nextX <= 0) {
state.x = 0;
state.v = Math.max(0, nextV);
state.a = a;
return;
}
if (nextX >= 1) {
state.x = 1;
state.v = Math.min(0, nextV);
state.a = a;
return;
}
state.x = nextX;
state.v = nextV;
state.a = a;
}
function decayPointerSpeed(rawSpeed, idleSeconds) {
var v = Number(rawSpeed) || 0;
var idle = Number(idleSeconds) || 0;
if (idle <= _PS_STL) return v;
var decay = Math.exp(-(idle - _PS_STL) / _PS_TAU);
var out = v * decay;
return Math.abs(out) < 1e-4 ? 0 : out;
}
function releaseIndexFor(ptrPct, rawSpeed, idleSeconds, count) {
var v = decayPointerSpeed(rawSpeed, idleSeconds);
var projected = clamp01((Number(ptrPct) || 0) + v * _REL_PRJ);
return indexFromPct(projected, count);
}
// ── 22 颗黄金分割确定性星尘与色彩引擎（对齐 dsh-codex-effort-slider 右向左横穿星空） ──
var PARTICLE_COUNT = 22;
var _SF_MEAN = 1.5;
var _SF_SPR = 0.08;
var STARFIELD_MIN = 0.5;
var GOLDEN_RATIO = 0.6180339887498949;
var MAX_SPEED_FACTOR = 2;
var _RM_SLOW = 2.6;
/** 确定性伪随机 [0,1)：不用 Math.random，每次渲染完全一致且可离线断言 */
function starHash01(index, salt) {
var value = ((index + 1) * (salt || 1) * 2654435761) % 4294967296;
return ((value >>> 8) % 1000) / 1000;
}
/**
* 22 颗星尘粒子（形态 = 3px 圆点；运动 = 从右向左连续横穿已填充轨道，不消失、不上下飘动）：
* - 相位：黄金比低差异序列（任意前缀均匀铺开）
* - 高度：与相位排名解耦的确定性哈希排列，且相位相邻两星高度至少差 MIN_HEIGHT_SLOTS 槽
*/
var PARTICLES = (function () {
var count = PARTICLE_COUNT, out = [], byPhase = [], i;
for (i = 0; i < count; i += 1) {
var b = STARFIELD_MIN + (1 - STARFIELD_MIN) * starHash01(i, 61);
out.push({ id: i, y: 0, phase: ((i + 1) * GOLDEN_RATIO) % 1, threshold: i / count, brightness: Math.round(b * 1000) / 1000 });
byPhase.push(i);
}
byPhase.sort(function (a, b) { return out[a].phase - out[b].phase; });
var slots = [10, 21, 1, 8, 19, 6, 17, 4, 15, 2, 13, 20, 0, 11, 18, 9, 16, 7, 14, 5, 12, 3];
for (var r = 0; r < count; r += 1) out[byPhase[r]].y = Math.round((8 + (slots[r] / (count - 1)) * 84) * 100) / 100;
for (i = 0; i < count; i += 1) _F(out[i]);
return _F(out);
})();
function isOffLevel(text) {
if (text === null || text === undefined) return false;
if (typeof text === "object") return isOffLevel(text.id || text.name || text.effort || text.label || "");
return /^(?:off|none|disabled|0|关闭|关|不推理|无)$/.test(String(text).trim().toLowerCase());
}
/* ── Claude Ultracode 像素点阵抖动引擎 ──────────────────────────────── */
function hash01(a, b, c) {
var h = (a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 1274126177;
h = (h ^ (h >>> 13)) * 1274126177;
h = h ^ (h >>> 16);
return ((h >>> 0) % 100000) / 100000;
}
function ditherAlphaAt(x, w, col, row) {
var t = clamp01(x / Math.max(1, w));
var ramp = 0.92 + 0.08 * t;
var jitter = 0.25 + 0.75 * hash01(col, row, 7);
return clamp01(ramp * jitter);
}
function fillRoundRect(ctx, x, y, w, h, r) {
ctx.beginPath();
ctx.moveTo(x + r, y);
ctx.lineTo(x + w - r, y);
ctx.quadraticCurveTo(x + w, y, x + w, y + r);
ctx.lineTo(x + w, y + h - r);
ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
ctx.lineTo(x + r, y + h);
ctx.quadraticCurveTo(x, y + h, x, y + h - r);
ctx.lineTo(x, y + r);
ctx.quadraticCurveTo(x, y, x + r, y);
ctx.closePath();
ctx.fill();
}
function valueNoise(col, row, timeSec, speed, seed) {
var tt = timeSec * speed + hash01(col, row, seed) * 17;
var step = Math.floor(tt);
var f = tt - step;
var e = f * f * (3 - 2 * f);
var a = hash01(col, row, (step % 997) + seed * 11);
var b = hash01(col, row, ((step + 1) % 997) + seed * 11);
return a + (b - a) * e;
}
var mergeCache = null;
var mergeCacheKey = "";
function getMergeMap(cols, rows) {
var key = cols + "x" + rows;
if (mergeCache && mergeCacheKey === key) return mergeCache;
var map = new Uint8Array(cols * rows);
for (var r = 0; r < rows; r += 1) {
for (var c = 0; c < cols; c += 1) {
var i = r * cols + c;
if (map[i]) continue;
var h = hash01(c, r, 91);
if (h < 0.02 && c + 1 < cols && r + 1 < rows && !map[i + 1] && !map[i + cols] && !map[i + cols + 1]) {
map[i] = 1; map[i + 1] = 2; map[i + cols] = 2; map[i + cols + 1] = 2;
} else if (h < 0.06 && c + 1 < cols && !map[i + 1]) {
map[i] = 3; map[i + 1] = 2;
} else if (h < 0.08 && r + 1 < rows && !map[i + cols]) {
map[i] = 4; map[i + cols] = 2;
}
}
}
mergeCache = map;
mergeCacheKey = key;
return map;
}
function surfaceIsDark(win, doc) {
try {
var d = doc || (typeof document !== "undefined" ? document : null);
var w = win || (typeof window !== "undefined" ? window : globalRoot);
if (!d || !d.body || !w) return true;
var pt = d.documentElement && d.documentElement.getAttribute ? d.documentElement.getAttribute("data-ag-lite-cs-theme") : "";
if (pt === "dark") return true;
if (pt === "light") return false;
if (d.documentElement && d.documentElement.classList.contains("dark")) return true;
if (d.body && d.body.classList.contains("dark")) return true;
var bg = (w.getComputedStyle && w.getComputedStyle(d.body).backgroundColor) || "";
var parts = bg.match(/[\d.]+/g);
if (!parts || parts.length < 3) return true;
if (parts.length > 3 && Number(parts[3]) < 0.5) return true;
var luminance = (0.2126 * Number(parts[0]) + 0.7152 * Number(parts[1]) + 0.0722 * Number(parts[2])) / 255;
return luminance < 0.5;
} catch (err) {
return true;
}
}
/**
* Claude 点阵绘制。intensity ∈ [0,1] 连续控制特效强度（中档约 0.35，最高档 1）：
* - 底晕 wash 透明度按 intensity 缩放；
* - 像素密度：按每格固定哈希做确定性稀疏剔除，intensity 越低保留越少（不会随帧闪烁）；
* - 像素亮度：整体 alpha 乘以 (0.45 + 0.55 * intensity)。
* intensity = 1 时三项系数均为 1，输出与旧版完全一致。
*/
var _ditherWashCache = typeof WeakMap === "function" ? new WeakMap() : null;
function paintDither(ctx, w, h, dark, progress, timeSec, intensity) {
if (!ctx) return;
var _mx = Math.max, _mn = Math.min, _rd = Math.round, _fl = Math.floor, _pw = Math.pow, _PI2 = Math.PI * 2;
var strength = typeof intensity === "number" ? clamp01(intensity) : 1;
ctx.clearRect(0, 0, w, h);
if (strength <= 0 || w <= 0) return;
var keepRatio = strength >= 1 ? 1 : 0.25 + 0.75 * strength, alphaMul = 0.45 + 0.55 * strength;
var wash = null, wKey = progress >= 1 ? w + "|" + (dark ? 1 : 0) : "";
if (wKey && _ditherWashCache) {
var _wc = _ditherWashCache.get(ctx);
if (_wc && _wc.k === wKey) wash = _wc.g;
}
if (!wash) {
var k = 1 - progress, s1 = _mx(0, _mn(1, k - 0.08)), s2 = _mx(s1, _mn(1, k + 0.18));
wash = ctx.createLinearGradient(0, 0, w, 0);
var stops = dark
? [[0, "rgba(112,78,162,0)"], [s1, "rgba(112,78,162,0)"], [s2, "rgba(118,84,169,0.3)"], [1, "rgba(116,84,170,0.75)"]]
: [[0, "rgba(142,118,192,0)"], [s1, "rgba(142,118,192,0)"], [s2, "rgba(142,118,192,0.45)"], [1, "rgba(142,118,192,1)"]];
for (var si = 0; si < 4; si += 1) wash.addColorStop(stops[si][0], stops[si][1]);
if (wKey && _ditherWashCache) _ditherWashCache.set(ctx, { k: wKey, g: wash });
}
ctx.globalAlpha = strength;
ctx.fillStyle = wash;
ctx.fillRect(0, 0, w, h);
var purple = dark ? "rgb(208,192,246)" : "rgb(150,130,205)";
var cell = h / 6 > 0 ? h / 6 : CLAUDE_CELL, cols = Math.ceil(w / cell), rows = 6;
for (var col = 0; col < cols; col += 1) {
var x = col * cell, t = clamp01(x / _mx(1, w)), fade = clamp01((t - 0.02) / 0.48);
for (var row = 0; row < rows; row += 1) {
if (keepRatio < 1 && hash01(col, row, 101) > keepRatio) continue;
var base = ditherAlphaAt(x, w, col, row) * alphaMul;
if (base < 0.05) continue;
var front = 1 - progress, edgeJit = (hash01(col, row, 31) - 0.5) * 0.05;
if (t < front + edgeJit) continue;
var appear = (0.35 + 0.65 * clamp01((t - front - edgeJit) / 0.04)) * (dark ? 1 : alphaMul);
var rowWaves = 3 + _fl(hash01(0, row, 47) * 5), rowSpeed = 5 + 10 * hash01(0, row, 43), rowPhase = hash01(0, row, 53) * _PI2;
var rowWaves2 = 2 + _fl(hash01(0, row, 61) * 4), rowSpeed2 = rowSpeed * (rowWaves2 / rowWaves), rowPhase2 = hash01(0, row, 71) * _PI2;
var u1 = ((t * rowWaves * _PI2 + timeSec * rowSpeed + rowPhase) / _PI2) % 1;
if (u1 < 0) u1 += 1;
var u2 = ((t * rowWaves2 * _PI2 + timeSec * rowSpeed2 + rowPhase2) / _PI2) % 1;
if (u2 < 0) u2 += 1;
var p1 = _pw(1 - u1, 2.6 + 3.4 * hash01(col, row, 17)), p2 = _pw(1 - u2, 3.4);
var pulse = _mx(p1, p2 * (0.55 + 0.45 * hash01(col, row, 19))) * 0.85;
var wAmt = clamp01(pulse * (0.35 + 0.65 * t)) * (0.55 + 0.45 * hash01(col, row, 71));
if (progress < 0.999) wAmt = _mx(wAmt, clamp01(1 - (t - front) / 0.16) * (0.55 + 0.45 * hash01(col, row, 73)));
if (!dark) {
var lt = clamp01((t - 0.05) / 0.2);
if (lt <= 0) continue;
var lmap = getMergeMap(cols, rows), mv = lmap[row * cols + col];
if (mv === 2 || hash01(col, row, 95) < 0.03) continue;
var y2 = row * cell, off = (hash01(col, row, 93) - 0.42) * (22 + 66 * t);
if (off > 0) off *= 1.1;
var lr = _mx(124, _mn(240, _rd(187 - 32 * t + off + 12 * pulse)));
var lg = _mx(100, _mn(232, _rd(184 - 46 * t + (off < 0 ? off : off * 1.05) + 12 * pulse)));
var lb = _mx(180, _mn(252, _rd(206 + 4 * t + (off < 0 ? off : off * 0.65) + 8 * pulse)));
var lw = cell * (mv === 3 || mv === 1 ? 2 : 1) * 0.88, lh = cell * (mv === 4 || mv === 1 ? 2 : 1) * 0.88;
var flicker = valueNoise(col, row, timeSec, 0.9, 83), density = clamp01((t - 0.12) / 0.35);
var presence = density > 0.9 ? 1 : clamp01((0.2 + 0.8 * density - flicker) / 0.2);
if (presence <= 0.01) continue;
var lAlpha = clamp01(lt * appear * presence * (0.7 + 0.3 * (1 - flicker)) * (0.85 + 0.15 * hash01(col, row, 29)));
ctx.globalAlpha = lAlpha;
ctx.fillStyle = "rgb(" + lr + "," + lg + "," + lb + ")";
fillRoundRect(ctx, x + 0.5, y2 + 0.5, lw, lh, 1);
if (wAmt > 0.03) {
ctx.globalAlpha = _mn(1, (lAlpha / alphaMul) * (0.12 + 0.88 * wAmt));
ctx.fillStyle = "rgb(247,243,255)";
var ins = lw * 0.14;
fillRoundRect(ctx, x + 0.5 + ins, y2 + 0.5 + ins, lw - ins * 2, lh - ins * 2, 0.7);
}
continue;
}
var flick = valueNoise(col, row, timeSec, 1.5, 5), gap = 0.6 + 0.4 * clamp01((flick - (1 - fade) * 0.5) / 0.3);
var vis = clamp01((t - 0.2) / 0.18), baseAlpha = 0.04 + 0.96 * vis + 0.06 * clamp01((flick - 0.5) / 0.5) * (1 - vis);
var gridAlpha = clamp01(base * baseAlpha * gap * appear * 1.15 * (0.9 + 0.1 * hash01(col, row, 29)));
if (gridAlpha < 0.008) continue;
var y = row * cell, size = cell * 0.72;
ctx.globalAlpha = _mn(1, gridAlpha * 0.55);
ctx.fillStyle = purple;
fillRoundRect(ctx, x + 0.5, y + 0.5, size, size, 1.1);
if (wAmt > 0.03) {
ctx.globalAlpha = _mn(1, (gridAlpha / alphaMul) * (0.1 + 0.72 * wAmt));
ctx.fillStyle = "rgb(220, 204, 255)";
fillRoundRect(ctx, x + 0.5, y + 0.5, size, size, 0.7);
}
}
}
ctx.globalAlpha = 1;
}
/* ── Claude 点阵 WebGPU-first + WebGL2 + OffscreenCanvas Blob Worker 渲染管线 ── */
var CLAUDE_SHADERS = {
  sweepMs: CLAUDE_SWEEP_MS,
  wgsl: [
    "struct Uniforms { resW: f32, resH: f32, fillW: f32, dark: f32, progress: f32, timeSec: f32, intensity: f32, dpr: f32 };",
    "@group(0) @binding(0) var<uniform> u: Uniforms;",
    "@vertex fn vs(@builtin(vertex_index) vid: u32) -> @builtin(position) vec4f {",
    "  var pos = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));",
    "  return vec4f(pos[vid], 0.0, 1.0);",
    "}",
    "fn hash01(a: i32, b: i32, c: i32) -> f32 {",
    "  var h: u32 = u32(a) * 374761393u + u32(b) * 668265263u + u32(c) * 1274126177u;",
    "  h = (h ^ (h >> 13u)) * 1274126177u;",
    "  h = h ^ (h >> 16u);",
    "  return f32(h % 100000u) / 100000.0;",
    "}",
    "fn valueNoise(col: i32, row: i32, timeSec: f32, speed: f32, seed: i32) -> f32 {",
    "  let tt = timeSec * speed + hash01(col, row, seed) * 17.0;",
    "  let stepF = floor(tt);",
    "  let stepI = i32(stepF);",
    "  let f = tt - stepF;",
    "  let e = f * f * (3.0 - 2.0 * f);",
    "  let a = hash01(col, row, (stepI % 997) + seed * 11);",
    "  let b = hash01(col, row, ((stepI + 1) % 997) + seed * 11);",
    "  return a + (b - a) * e;",
    "}",
    "fn sdRoundBox(p: vec2f, b: vec2f, r: f32) -> f32 {",
    "  let q = abs(p) - b + vec2f(r, r);",
    "  return length(max(q, vec2f(0.0, 0.0))) + min(max(q.x, q.y), 0.0) - r;",
    "}",
    "fn lightRawSpan(c: i32, r: i32) -> vec2i {",
    "  if (c < 0 || r < 0 || r >= 6) { return vec2i(0, 0); }",
    "  let h = hash01(c, r, 91);",
    "  if (h < 0.02 && r + 1 < 6) { return vec2i(2, 2); }",
    "  if (h < 0.06) { return vec2i(2, 1); }",
    "  if (h < 0.08 && r + 1 < 6) { return vec2i(1, 2); }",
    "  return vec2i(1, 1);",
    "}",
    "fn lightCellSpan(c: i32, r: i32) -> vec2i {",
    "  if (c < 0 || r < 0 || r >= 6) { return vec2i(0, 0); }",
    "  if (lightRawSpan(c - 1, r).x == 2) { return vec2i(0, 0); }",
    "  if (lightRawSpan(c, r - 1).y == 2) { return vec2i(0, 0); }",
    "  let diag = lightRawSpan(c - 1, r - 1);",
    "  if (diag.x == 2 && diag.y == 2) { return vec2i(0, 0); }",
    "  var sp = lightRawSpan(c, r);",
    "  if (sp.x == 2 && r > 0 && lightRawSpan(c + 1, r - 1).y == 2) { sp.x = 1; }",
    "  return sp;",
    "}",
    "@fragment fn fs(@builtin(position) fragPos: vec4f) -> @location(0) vec4f {",
    "  let dpr = max(0.5, u.dpr);",
    "  let px = fragPos.x / dpr;",
    "  let py = fragPos.y / dpr;",
    "  let strength = clamp(u.intensity, 0.0, 1.0);",
    "  if (strength <= 0.001 || u.fillW <= 0.5 || px > u.fillW) { return vec4f(0.0); }",
    "  let tFill = clamp(px / max(1.0, u.fillW), 0.0, 1.0);",
    "  let k = 1.0 - u.progress;",
    "  let s1 = clamp(k - 0.08, 0.0, 1.0);",
    "  let s2 = max(s1, clamp(k + 0.18, 0.0, 1.0));",
    "  var wash = vec4f(0.0);",
    "  if (u.dark > 0.5) {",
    "    let c0 = vec4f(112.0/255.0, 78.0/255.0, 162.0/255.0, 0.0);",
    "    let c1 = vec4f(118.0/255.0, 84.0/255.0, 169.0/255.0, 0.30);",
    "    let c2 = vec4f(116.0/255.0, 84.0/255.0, 170.0/255.0, 0.75);",
    "    if (tFill <= s1) { wash = c0; }",
    "    else if (tFill <= s2) { wash = mix(c0, c1, (tFill - s1) / max(1e-4, s2 - s1)); }",
    "    else { wash = mix(c1, c2, (tFill - s2) / max(1e-4, 1.0 - s2)); }",
    "  } else {",
    "    let c0 = vec4f(142.0/255.0, 118.0/255.0, 192.0/255.0, 0.0);",
    "    let c1 = vec4f(142.0/255.0, 118.0/255.0, 192.0/255.0, 0.45);",
    "    let c2 = vec4f(142.0/255.0, 118.0/255.0, 192.0/255.0, 1.00);",
    "    if (tFill <= s1) { wash = c0; }",
    "    else if (tFill <= s2) { wash = mix(c0, c1, (tFill - s1) / max(1e-4, s2 - s1)); }",
    "    else { wash = mix(c1, c2, (tFill - s2) / max(1e-4, 1.0 - s2)); }",
    "  }",
    "  var outA = wash.a * strength;",
    "  var outRgb = wash.rgb * outA;",
    "  let cell = select(28.0 / 6.0, u.resH / 6.0, u.resH > 0.0);",
    "  let curCol = i32(floor(px / cell));",
    "  let curRow = clamp(i32(floor(py / cell)), 0, 5);",
    "  let PI2 = 6.28318530718;",
    "  let keepRatio = select(0.25 + 0.75 * strength, 1.0, strength >= 1.0);",
    "  let alphaMul = 0.45 + 0.55 * strength;",
    "  var evalCol = curCol;",
    "  var evalRow = curRow;",
    "  var span = vec2i(1, 1);",
    "  var valid = true;",
    "  if (u.dark <= 0.5) {",
    "    valid = false;",
    "    for (var dr = 0; dr <= 1; dr = dr + 1) {",
    "      for (var dc = 0; dc <= 1; dc = dc + 1) {",
    "        let cc = curCol - dc;",
    "        let rr = curRow - dr;",
    "        let sp = lightCellSpan(cc, rr);",
    "        if (sp.x > dc && sp.y > dr) { evalCol = cc; evalRow = rr; span = sp; valid = true; }",
    "      }",
    "    }",
    "  }",
    "  if (valid) {",
    "    let xCell = f32(evalCol) * cell;",
    "    let t = clamp(xCell / max(1.0, u.fillW), 0.0, 1.0);",
    "    let fade = clamp((t - 0.02) / 0.48, 0.0, 1.0);",
    "    let keepOk = keepRatio >= 1.0 || hash01(evalCol, evalRow, 101) <= keepRatio;",
    "    let base = clamp((0.92 + 0.08 * t) * (0.25 + 0.75 * hash01(evalCol, evalRow, 7)), 0.0, 1.0) * alphaMul;",
    "    let front = 1.0 - u.progress;",
    "    let edgeJit = (hash01(evalCol, evalRow, 31) - 0.5) * 0.05;",
    "    if (keepOk && base >= 0.05 && t >= front + edgeJit) {",
    "      let appear = (0.35 + 0.65 * clamp((t - front - edgeJit) / 0.04, 0.0, 1.0)) * select(alphaMul, 1.0, u.dark > 0.5);",
    "      let rowWaves = 3.0 + floor(hash01(0, evalRow, 47) * 5.0);",
    "      let rowSpeed = 5.0 + 10.0 * hash01(0, evalRow, 43);",
    "      let rowPhase = hash01(0, evalRow, 53) * PI2;",
    "      let rowWaves2 = 2.0 + floor(hash01(0, evalRow, 61) * 4.0);",
    "      let rowSpeed2 = rowSpeed * (rowWaves2 / rowWaves);",
    "      let rowPhase2 = hash01(0, evalRow, 71) * PI2;",
    "      let u1 = fract((t * rowWaves * PI2 + u.timeSec * rowSpeed + rowPhase) / PI2);",
    "      let u2 = fract((t * rowWaves2 * PI2 + u.timeSec * rowSpeed2 + rowPhase2) / PI2);",
    "      let p1 = pow(max(1e-4, 1.0 - u1), 2.6 + 3.4 * hash01(evalCol, evalRow, 17));",
    "      let p2 = pow(max(1e-4, 1.0 - u2), 3.4);",
    "      let pulse = max(p1, p2 * (0.55 + 0.45 * hash01(evalCol, evalRow, 19))) * 0.85;",
    "      var wAmt = clamp(pulse * (0.35 + 0.65 * t), 0.0, 1.0) * (0.55 + 0.45 * hash01(evalCol, evalRow, 71));",
    "      if (u.progress < 0.999) { wAmt = max(wAmt, clamp(1.0 - (t - front) / 0.16, 0.0, 1.0) * (0.55 + 0.45 * hash01(evalCol, evalRow, 73))); }",
    "      if (u.dark > 0.5) {",
    "        let flick = valueNoise(evalCol, evalRow, u.timeSec, 1.5, 5);",
    "        let gap = 0.6 + 0.4 * clamp((flick - (1.0 - fade) * 0.5) / 0.3, 0.0, 1.0);",
    "        let vis = clamp((t - 0.2) / 0.18, 0.0, 1.0);",
    "        let baseAlpha = 0.04 + 0.96 * vis + 0.06 * clamp((flick - 0.5) / 0.5, 0.0, 1.0) * (1.0 - vis);",
    "        let gridAlpha = clamp(base * baseAlpha * gap * appear * 1.15 * (0.9 + 0.1 * hash01(evalCol, evalRow, 29)), 0.0, 1.0);",
    "        if (gridAlpha >= 0.008) {",
    "          let size = cell * 0.72;",
    "          let cx = xCell + 0.5 + size * 0.5;",
    "          let cy = f32(evalRow) * cell + 0.5 + size * 0.5;",
    "          let cov = clamp(0.5 - sdRoundBox(vec2f(px - cx, py - cy), vec2f(size * 0.5), 1.1) * dpr, 0.0, 1.0);",
    "          if (cov > 0.0) {",
    "            let dotA = min(1.0, gridAlpha * 0.55) * cov;",
    "            let dotRgb = vec3f(208.0/255.0, 192.0/255.0, 246.0/255.0);",
    "            outRgb = dotRgb * dotA + outRgb * (1.0 - dotA);",
    "            outA = dotA + outA * (1.0 - dotA);",
    "            if (wAmt > 0.03) {",
    "              let covIn = clamp(0.5 - sdRoundBox(vec2f(px - cx, py - cy), vec2f(size * 0.5), 0.7) * dpr, 0.0, 1.0);",
    "              let fA = min(1.0, (gridAlpha / alphaMul) * (0.1 + 0.72 * wAmt)) * covIn;",
    "              let fRgb = vec3f(220.0/255.0, 204.0/255.0, 1.0);",
    "              outRgb = fRgb * fA + outRgb * (1.0 - fA);",
    "              outA = fA + outA * (1.0 - fA);",
    "            }",
    "          }",
    "        }",
    "      } else {",
    "        let lt = clamp((t - 0.05) / 0.2, 0.0, 1.0);",
    "        if (lt > 0.0 && hash01(evalCol, evalRow, 95) >= 0.03) {",
    "          let flicker = valueNoise(evalCol, evalRow, u.timeSec, 0.9, 83);",
    "          let density = clamp((t - 0.12) / 0.35, 0.0, 1.0);",
    "          let presence = select(clamp((0.2 + 0.8 * density - flicker) / 0.2, 0.0, 1.0), 1.0, density > 0.9);",
    "          if (presence > 0.01) {",
    "            let lAlpha = clamp(lt * appear * presence * (0.7 + 0.3 * (1.0 - flicker)) * (0.85 + 0.15 * hash01(evalCol, evalRow, 29)), 0.0, 1.0);",
    "            let lw = cell * f32(span.x) * 0.88;",
    "            let lh = cell * f32(span.y) * 0.88;",
    "            let cx = xCell + 0.5 + lw * 0.5;",
    "            let cy = f32(evalRow) * cell + 0.5 + lh * 0.5;",
    "            let cov = clamp(0.5 - sdRoundBox(vec2f(px - cx, py - cy), vec2f(lw * 0.5, lh * 0.5), 1.0) * dpr, 0.0, 1.0);",
    "            if (cov > 0.0) {",
    "              var off = (hash01(evalCol, evalRow, 93) - 0.42) * (22.0 + 66.0 * t);",
    "              if (off > 0.0) { off = off * 1.1; }",
    "              let offG = select(off * 1.05, off, off < 0.0);",
    "              let offB = select(off * 0.65, off, off < 0.0);",
    "              let lr = clamp(round(187.0 - 32.0 * t + off + 12.0 * pulse), 124.0, 240.0) / 255.0;",
    "              let lg = clamp(round(184.0 - 46.0 * t + offG + 12.0 * pulse), 100.0, 232.0) / 255.0;",
    "              let lb = clamp(round(206.0 + 4.0 * t + offB + 8.0 * pulse), 180.0, 252.0) / 255.0;",
    "              let dotA = lAlpha * cov;",
    "              outRgb = vec3f(lr, lg, lb) * dotA + outRgb * (1.0 - dotA);",
    "              outA = dotA + outA * (1.0 - dotA);",
    "              if (wAmt > 0.03) {",
    "                let ins = lw * 0.14;",
    "                let iw = max(0.5, lw - ins * 2.0);",
    "                let ih = max(0.5, lh - ins * 2.0);",
    "                let covIn = clamp(0.5 - sdRoundBox(vec2f(px - cx, py - cy), vec2f(iw * 0.5, ih * 0.5), 0.7) * dpr, 0.0, 1.0);",
    "                let fA = min(1.0, (lAlpha / alphaMul) * (0.12 + 0.88 * wAmt)) * covIn;",
    "                let fRgb = vec3f(247.0/255.0, 243.0/255.0, 1.0);",
    "                outRgb = fRgb * fA + outRgb * (1.0 - fA);",
    "                outA = fA + outA * (1.0 - fA);",
    "              }",
    "            }",
    "          }",
    "        }",
    "      }",
    "    }",
    "  }",
    "  return vec4f(outRgb, outA);",
    "}"
  ].join("\n"),
  glslVs: [
    "#version 300 es",
    "void main() {",
    "  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);",
    "  gl_Position = vec4(p, 0.0, 1.0);",
    "}"
  ].join("\n"),
  glslFs: [
    "#version 300 es",
    "precision highp float;",
    "precision highp int;",
    "uniform vec4 u_p0;", // resW, resH, fillW, dark
    "uniform vec4 u_p1;", // progress, timeSec, intensity, dpr
    "out vec4 fragColor;",
    "float hash01(int a, int b, int c) {",
    "  uint h = uint(a) * 374761393u + uint(b) * 668265263u + uint(c) * 1274126177u;",
    "  h = (h ^ (h >> 13u)) * 1274126177u;",
    "  h = h ^ (h >> 16u);",
    "  return float(h % 100000u) / 100000.0;",
    "}",
    "float valueNoise(int col, int row, float timeSec, float speed, int seed) {",
    "  float tt = timeSec * speed + hash01(col, row, seed) * 17.0;",
    "  float stepF = floor(tt);",
    "  int stepI = int(stepF);",
    "  float f = tt - stepF;",
    "  float e = f * f * (3.0 - 2.0 * f);",
    "  float a = hash01(col, row, (stepI % 997) + seed * 11);",
    "  float b = hash01(col, row, ((stepI + 1) % 997) + seed * 11);",
    "  return a + (b - a) * e;",
    "}",
    "float sdRoundBox(vec2 p, vec2 b, float r) {",
    "  vec2 q = abs(p) - b + vec2(r);",
    "  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;",
    "}",
    "ivec2 lightRawSpan(int c, int r) {",
    "  if (c < 0 || r < 0 || r >= 6) return ivec2(0);",
    "  float h = hash01(c, r, 91);",
    "  if (h < 0.02 && r + 1 < 6) return ivec2(2, 2);",
    "  if (h < 0.06) return ivec2(2, 1);",
    "  if (h < 0.08 && r + 1 < 6) return ivec2(1, 2);",
    "  return ivec2(1, 1);",
    "}",
    "ivec2 lightCellSpan(int c, int r) {",
    "  if (c < 0 || r < 0 || r >= 6) return ivec2(0);",
    "  if (lightRawSpan(c - 1, r).x == 2) return ivec2(0);",
    "  if (lightRawSpan(c, r - 1).y == 2) return ivec2(0);",
    "  ivec2 diag = lightRawSpan(c - 1, r - 1);",
    "  if (diag.x == 2 && diag.y == 2) return ivec2(0);",
    "  ivec2 sp = lightRawSpan(c, r);",
    "  if (sp.x == 2 && r > 0 && lightRawSpan(c + 1, r - 1).y == 2) sp.x = 1;",
    "  return sp;",
    "}",
    "void main() {",
    "  float resH = u_p0.y, fillW = u_p0.z, dark = u_p0.w;",
    "  float progress = u_p1.x, timeSec = u_p1.y, intensity = u_p1.z, dpr = max(0.5, u_p1.w);",
    "  float px = gl_FragCoord.x / dpr;",
    "  float py = resH - (gl_FragCoord.y / dpr);",
    "  float strength = clamp(intensity, 0.0, 1.0);",
    "  if (strength <= 0.001 || fillW <= 0.5 || px > fillW) { fragColor = vec4(0.0); return; }",
    "  float tFill = clamp(px / max(1.0, fillW), 0.0, 1.0);",
    "  float k = 1.0 - progress;",
    "  float s1 = clamp(k - 0.08, 0.0, 1.0);",
    "  float s2 = max(s1, clamp(k + 0.18, 0.0, 1.0));",
    "  vec4 wash;",
    "  if (dark > 0.5) {",
    "    vec4 c0 = vec4(112.0/255.0, 78.0/255.0, 162.0/255.0, 0.0);",
    "    vec4 c1 = vec4(118.0/255.0, 84.0/255.0, 169.0/255.0, 0.30);",
    "    vec4 c2 = vec4(116.0/255.0, 84.0/255.0, 170.0/255.0, 0.75);",
    "    wash = tFill <= s1 ? c0 : (tFill <= s2 ? mix(c0, c1, (tFill - s1) / max(1e-4, s2 - s1)) : mix(c1, c2, (tFill - s2) / max(1e-4, 1.0 - s2)));",
    "  } else {",
    "    vec4 c0 = vec4(142.0/255.0, 118.0/255.0, 192.0/255.0, 0.0);",
    "    vec4 c1 = vec4(142.0/255.0, 118.0/255.0, 192.0/255.0, 0.45);",
    "    vec4 c2 = vec4(142.0/255.0, 118.0/255.0, 192.0/255.0, 1.00);",
    "    wash = tFill <= s1 ? c0 : (tFill <= s2 ? mix(c0, c1, (tFill - s1) / max(1e-4, s2 - s1)) : mix(c1, c2, (tFill - s2) / max(1e-4, 1.0 - s2)));",
    "  }",
    "  float outA = wash.a * strength;",
    "  vec3 outRgb = wash.rgb * outA;",
    "  float cell = resH > 0.0 ? resH / 6.0 : 28.0 / 6.0;",
    "  int curCol = int(floor(px / cell));",
    "  int curRow = clamp(int(floor(py / cell)), 0, 5);",
    "  float PI2 = 6.28318530718;",
    "  float keepRatio = strength >= 1.0 ? 1.0 : 0.25 + 0.75 * strength;",
    "  float alphaMul = 0.45 + 0.55 * strength;",
    "  int evalCol = curCol, evalRow = curRow;",
    "  ivec2 sp = ivec2(1, 1);",
    "  bool valid = true;",
    "  if (dark <= 0.5) {",
    "    valid = false;",
    "    for (int dr = 0; dr <= 1; dr++) {",
    "      for (int dc = 0; dc <= 1; dc++) {",
    "        ivec2 cand = lightCellSpan(curCol - dc, curRow - dr);",
    "        if (cand.x > dc && cand.y > dr) { evalCol = curCol - dc; evalRow = curRow - dr; sp = cand; valid = true; }",
    "      }",
    "    }",
    "  }",
    "  if (valid) {",
    "    float xCell = float(evalCol) * cell;",
    "    float t = clamp(xCell / max(1.0, fillW), 0.0, 1.0);",
    "    float fade = clamp((t - 0.02) / 0.48, 0.0, 1.0);",
    "    bool keepOk = keepRatio >= 1.0 || hash01(evalCol, evalRow, 101) <= keepRatio;",
    "    float base = clamp((0.92 + 0.08 * t) * (0.25 + 0.75 * hash01(evalCol, evalRow, 7)), 0.0, 1.0) * alphaMul;",
    "    float front = 1.0 - progress;",
    "    float edgeJit = (hash01(evalCol, evalRow, 31) - 0.5) * 0.05;",
    "    if (keepOk && base >= 0.05 && t >= front + edgeJit) {",
    "      float appear = (0.35 + 0.65 * clamp((t - front - edgeJit) / 0.04, 0.0, 1.0)) * (dark > 0.5 ? 1.0 : alphaMul);",
    "      float rowWaves = 3.0 + floor(hash01(0, evalRow, 47) * 5.0);",
    "      float rowSpeed = 5.0 + 10.0 * hash01(0, evalRow, 43);",
    "      float rowPhase = hash01(0, evalRow, 53) * PI2;",
    "      float rowWaves2 = 2.0 + floor(hash01(0, evalRow, 61) * 4.0);",
    "      float rowSpeed2 = rowSpeed * (rowWaves2 / rowWaves);",
    "      float rowPhase2 = hash01(0, evalRow, 71) * PI2;",
    "      float u1 = fract((t * rowWaves * PI2 + timeSec * rowSpeed + rowPhase) / PI2);",
    "      float u2 = fract((t * rowWaves2 * PI2 + timeSec * rowSpeed2 + rowPhase2) / PI2);",
    "      float p1 = pow(max(1e-4, 1.0 - u1), 2.6 + 3.4 * hash01(evalCol, evalRow, 17));",
    "      float p2 = pow(max(1e-4, 1.0 - u2), 3.4);",
    "      float pulse = max(p1, p2 * (0.55 + 0.45 * hash01(evalCol, evalRow, 19))) * 0.85;",
    "      float wAmt = clamp(pulse * (0.35 + 0.65 * t), 0.0, 1.0) * (0.55 + 0.45 * hash01(evalCol, evalRow, 71));",
    "      if (progress < 0.999) wAmt = max(wAmt, clamp(1.0 - (t - front) / 0.16, 0.0, 1.0) * (0.55 + 0.45 * hash01(evalCol, evalRow, 73)));",
    "      if (dark > 0.5) {",
    "        float flick = valueNoise(evalCol, evalRow, timeSec, 1.5, 5);",
    "        float gap = 0.6 + 0.4 * clamp((flick - (1.0 - fade) * 0.5) / 0.3, 0.0, 1.0);",
    "        float vis = clamp((t - 0.2) / 0.18, 0.0, 1.0);",
    "        float baseAlpha = 0.04 + 0.96 * vis + 0.06 * clamp((flick - 0.5) / 0.5, 0.0, 1.0) * (1.0 - vis);",
    "        float gridAlpha = clamp(base * baseAlpha * gap * appear * 1.15 * (0.9 + 0.1 * hash01(evalCol, evalRow, 29)), 0.0, 1.0);",
    "        if (gridAlpha >= 0.008) {",
    "          float size = cell * 0.72;",
    "          float cx = xCell + 0.5 + size * 0.5;",
    "          float cy = float(evalRow) * cell + 0.5 + size * 0.5;",
    "          float cov = clamp(0.5 - sdRoundBox(vec2(px - cx, py - cy), vec2(size * 0.5), 1.1) * dpr, 0.0, 1.0);",
    "          if (cov > 0.0) {",
    "            float dotA = min(1.0, gridAlpha * 0.55) * cov;",
    "            vec3 dotRgb = vec3(208.0/255.0, 192.0/255.0, 246.0/255.0);",
    "            outRgb = dotRgb * dotA + outRgb * (1.0 - dotA);",
    "            outA = dotA + outA * (1.0 - dotA);",
    "            if (wAmt > 0.03) {",
    "              float covIn = clamp(0.5 - sdRoundBox(vec2(px - cx, py - cy), vec2(size * 0.5), 0.7) * dpr, 0.0, 1.0);",
    "              float fA = min(1.0, (gridAlpha / alphaMul) * (0.1 + 0.72 * wAmt)) * covIn;",
    "              vec3 fRgb = vec3(220.0/255.0, 204.0/255.0, 1.0);",
    "              outRgb = fRgb * fA + outRgb * (1.0 - fA);",
    "              outA = fA + outA * (1.0 - fA);",
    "            }",
    "          }",
    "        }",
    "      } else {",
    "        float lt = clamp((t - 0.05) / 0.2, 0.0, 1.0);",
    "        if (lt > 0.0 && hash01(evalCol, evalRow, 95) >= 0.03) {",
    "          float flicker = valueNoise(evalCol, evalRow, timeSec, 0.9, 83);",
    "          float density = clamp((t - 0.12) / 0.35, 0.0, 1.0);",
    "          float presence = density > 0.9 ? 1.0 : clamp((0.2 + 0.8 * density - flicker) / 0.2, 0.0, 1.0);",
    "          if (presence > 0.01) {",
    "            float lAlpha = clamp(lt * appear * presence * (0.7 + 0.3 * (1.0 - flicker)) * (0.85 + 0.15 * hash01(evalCol, evalRow, 29)), 0.0, 1.0);",
    "            float lw = cell * float(sp.x) * 0.88;",
    "            float lh = cell * float(sp.y) * 0.88;",
    "            float cx = xCell + 0.5 + lw * 0.5;",
    "            float cy = float(evalRow) * cell + 0.5 + lh * 0.5;",
    "            float cov = clamp(0.5 - sdRoundBox(vec2(px - cx, py - cy), vec2(lw * 0.5, lh * 0.5), 1.0) * dpr, 0.0, 1.0);",
    "            if (cov > 0.0) {",
    "              float off = (hash01(evalCol, evalRow, 93) - 0.42) * (22.0 + 66.0 * t);",
    "              if (off > 0.0) off *= 1.1;",
    "              float offG = off < 0.0 ? off : off * 1.05;",
    "              float offB = off < 0.0 ? off : off * 0.65;",
    "              float lr = clamp(floor(187.0 - 32.0 * t + off + 12.0 * pulse + 0.5), 124.0, 240.0) / 255.0;",
    "              float lg = clamp(floor(184.0 - 46.0 * t + offG + 12.0 * pulse + 0.5), 100.0, 232.0) / 255.0;",
    "              float lb = clamp(floor(206.0 + 4.0 * t + offB + 8.0 * pulse + 0.5), 180.0, 252.0) / 255.0;",
    "              float dotA = lAlpha * cov;",
    "              outRgb = vec3(lr, lg, lb) * dotA + outRgb * (1.0 - dotA);",
    "              outA = dotA + outA * (1.0 - dotA);",
    "              if (wAmt > 0.03) {",
    "                float ins = lw * 0.14;",
    "                float iw = max(0.5, lw - ins * 2.0);",
    "                float ih = max(0.5, lh - ins * 2.0);",
    "                float covIn = clamp(0.5 - sdRoundBox(vec2(px - cx, py - cy), vec2(iw * 0.5, ih * 0.5), 0.7) * dpr, 0.0, 1.0);",
    "                float fA = min(1.0, (lAlpha / alphaMul) * (0.12 + 0.88 * wAmt)) * covIn;",
    "                vec3 fRgb = vec3(247.0/255.0, 243.0/255.0, 1.0);",
    "                outRgb = fRgb * fA + outRgb * (1.0 - fA);",
    "                outA = fA + outA * (1.0 - fA);",
    "              }",
    "            }",
    "          }",
    "        }",
    "      }",
    "    }",
    "  }",
    "  fragColor = vec4(outRgb, outA);",
    "}"
  ].join("\n")
};
function claudePipelineBootstrap(shaders) {
  var _scope = typeof self !== "undefined" ? self : (typeof globalThis !== "undefined" ? globalThis : {});
  function createPipeline(canvas, nav, paint2dFn) {
    var destroyed = false;
    var backend = "none";
    var resW = 280, resH = 28, dpr = 1;
    var gpuCtx = null, gpuDevice = null, gpuPipe = null, gpuBind = null, gpuUni = null, gpuData = new Float32Array(8);
    var gl = null, glProg = null, glVao = null, glU0 = null, glU1 = null, glKpc = null, glLose = null;
    var ctx2d = null;
    function syncSize(w, h, r) {
      resW = Math.max(1, Number(w) || 280);
      resH = Math.max(1, Number(h) || 28);
      dpr = Math.max(1, Math.min(2, Number(r) || 1));
      var pw = Math.max(1, Math.round(resW * dpr));
      var ph = Math.max(1, Math.round(resH * dpr));
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
    }
    async function tryWebGpu() {
      var gpu = nav && nav.gpu;
      if (!gpu || typeof gpu.requestAdapter !== "function" || typeof canvas.getContext !== "function") return false;
      var adapter = null;
      try { adapter = await gpu.requestAdapter({ powerPreference: "high-performance" }); } catch (e) {}
      if (!adapter) { try { adapter = await gpu.requestAdapter(); } catch (e) {} }
      if (!adapter || destroyed) return false;
      var device = null;
      try { device = await adapter.requestDevice(); } catch (e) {}
      if (!device || destroyed) {
        if (device && typeof device.destroy === "function") { try { device.destroy(); } catch (e) {} }
        return false;
      }
      var ctx = null;
      try { ctx = canvas.getContext("webgpu"); } catch (e) {}
      if (!ctx || typeof ctx.configure !== "function") {
        try { device.destroy(); } catch (e) {}
        return false;
      }
      try {
        var fmt = typeof gpu.getPreferredCanvasFormat === "function" ? gpu.getPreferredCanvasFormat() : "bgra8unorm";
        ctx.configure({ device: device, format: fmt, alphaMode: "premultiplied" });
        var mod = device.createShaderModule({ code: shaders.wgsl });
        var uniBuf = device.createBuffer({
          size: 32,
          usage: (typeof GPUBufferUsage !== "undefined" ? (GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST) : 0x48)
        });
        var pipe = device.createRenderPipeline({
          layout: "auto",
          vertex: { module: mod, entryPoint: "vs" },
          fragment: {
            module: mod,
            entryPoint: "fs",
            targets: [{ format: fmt }]
          },
          primitive: { topology: "triangle-list" }
        });
        var bind = device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: { buffer: uniBuf } }]
        });
        if (destroyed) {
          try { ctx.unconfigure(); } catch (e) {}
          try { uniBuf.destroy(); } catch (e) {}
          try { device.destroy(); } catch (e) {}
          return false;
        }
        gpuCtx = ctx; gpuDevice = device; gpuPipe = pipe; gpuBind = bind; gpuUni = uniBuf;
        backend = "webgpu";
        if (device.lost && typeof device.lost.then === "function") {
          device.lost.then(function () {
            if (destroyed || backend !== "webgpu") return;
            gpuCtx = gpuDevice = gpuPipe = gpuBind = gpuUni = null;
            backend = "none";
            if (!tryWebGl2()) try2d();
          });
        }
        return true;
      } catch (err) {
        try { if (ctx && ctx.unconfigure) ctx.unconfigure(); } catch (e) {}
        try { device.destroy(); } catch (e) {}
        return false;
      }
    }
    function tryWebGl2() {
      if (destroyed || typeof canvas.getContext !== "function") return false;
      var c = null;
      try {
        c = canvas.getContext("webgl2", {
          alpha: true, antialias: false, depth: false, stencil: false,
          premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "high-performance"
        });
      } catch (e) {}
      if (!c) return false;
      try {
        var vs = c.createShader(c.VERTEX_SHADER);
        c.shaderSource(vs, shaders.glslVs);
        c.compileShader(vs);
        var fs = c.createShader(c.FRAGMENT_SHADER);
        c.shaderSource(fs, shaders.glslFs);
        c.compileShader(fs);
        var prog = c.createProgram();
        c.attachShader(prog, vs);
        c.attachShader(prog, fs);
        c.linkProgram(prog);
        var kpc = c.getExtension("KHR_parallel_shader_compile");
        if (!kpc) {
          if (!c.getProgramParameter(prog, c.LINK_STATUS)) {
            c.deleteProgram(prog); c.deleteShader(vs); c.deleteShader(fs);
            return false;
          }
        }
        c.deleteShader(vs);
        c.deleteShader(fs);
        var vao = c.createVertexArray();
        gl = c; glProg = prog; glVao = vao; glKpc = kpc;
        glU0 = c.getUniformLocation(prog, "u_p0");
        glU1 = c.getUniformLocation(prog, "u_p1");
        glLose = c.getExtension("WEBGL_lose_context");
        backend = "webgl2";
        return true;
      } catch (e) {
        return false;
      }
    }
    function try2d() {
      if (destroyed || typeof canvas.getContext !== "function") return false;
      try { ctx2d = canvas.getContext("2d"); } catch (e) {}
      if (!ctx2d) return false;
      backend = "2d";
      return true;
    }
    async function init(w, h, r) {
      syncSize(w, h, r);
      if (await tryWebGpu()) return backend;
      if (tryWebGl2()) return backend;
      if (try2d()) return backend;
      return "none";
    }
    function render(fillW, dark, progress, timeSec, intensity) {
      if (destroyed || backend === "none") return;
      var logW = canvas.width / dpr;
      var logH = canvas.height / dpr;
      if (backend === "webgpu" && gpuCtx && gpuDevice) {
        try {
          gpuData[0] = logW; gpuData[1] = logH; gpuData[2] = fillW; gpuData[3] = dark ? 1 : 0;
          gpuData[4] = progress; gpuData[5] = timeSec; gpuData[6] = intensity; gpuData[7] = dpr;
          gpuDevice.queue.writeBuffer(gpuUni, 0, gpuData);
          var tex = gpuCtx.getCurrentTexture();
          var enc = gpuDevice.createCommandEncoder();
          var pass = enc.beginRenderPass({
            colorAttachments: [{
              view: tex.createView(),
              clearValue: { r: 0, g: 0, b: 0, a: 0 },
              loadOp: "clear",
              storeOp: "store"
            }]
          });
          pass.setPipeline(gpuPipe);
          pass.setBindGroup(0, gpuBind);
          pass.draw(3);
          pass.end();
          gpuDevice.queue.submit([enc.finish()]);
        } catch (e) {}
        return;
      }
      if (backend === "webgl2" && gl && glProg) {
        if (glKpc && !gl.getProgramParameter(glProg, glKpc.COMPLETION_STATUS_KHR)) return;
        if (!glKpc || gl.getProgramParameter(glProg, gl.LINK_STATUS)) {
          gl.viewport(0, 0, canvas.width, canvas.height);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.useProgram(glProg);
          gl.uniform4f(glU0, logW, logH, fillW, dark ? 1 : 0);
          gl.uniform4f(glU1, progress, timeSec, intensity, dpr);
          gl.bindVertexArray(glVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        return;
      }
      if (backend === "2d" && ctx2d && typeof paint2dFn === "function") {
        ctx2d.save();
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        paint2dFn(ctx2d, Math.max(1, Math.round(fillW)), logH, dark, progress, timeSec, intensity);
        ctx2d.restore();
      }
    }
    function clear() {
      if (destroyed) return;
      if (backend === "webgpu" && gpuCtx && gpuDevice) {
        try {
          var tex = gpuCtx.getCurrentTexture();
          var enc = gpuDevice.createCommandEncoder();
          var pass = enc.beginRenderPass({
            colorAttachments: [{
              view: tex.createView(),
              clearValue: { r: 0, g: 0, b: 0, a: 0 },
              loadOp: "clear",
              storeOp: "store"
            }]
          });
          pass.end();
          gpuDevice.queue.submit([enc.finish()]);
        } catch (e) {}
      } else if (backend === "webgl2" && gl) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      } else if (backend === "2d" && ctx2d) {
        ctx2d.setTransform(1, 0, 0, 1, 0, 0);
        ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      if (gpuCtx) { try { gpuCtx.unconfigure(); } catch (e) {} gpuCtx = null; }
      if (gpuUni) { try { gpuUni.destroy(); } catch (e) {} gpuUni = null; }
      if (gpuDevice) { try { gpuDevice.destroy(); } catch (e) {} gpuDevice = null; }
      gpuPipe = gpuBind = null;
      if (gl) {
        try { if (glVao) gl.deleteVertexArray(glVao); } catch (e) {}
        try { if (glProg) gl.deleteProgram(glProg); } catch (e) {}
        try { if (glLose) glLose.loseContext(); } catch (e) {}
        gl = glProg = glVao = glU0 = glU1 = glKpc = glLose = null;
      }
      ctx2d = null;
      backend = "none";
    }
    return {
      init: init,
      resize: syncSize,
      render: render,
      clear: clear,
      destroy: destroy,
      getBackend: function () { return backend; }
    };
  }
  _scope.__createClaudeGpuPipeline = createPipeline;
  return createPipeline;
}
// Frame callbacks return 0 during a sweep, a delay for ambient motion, or null to sleep.
function createClaudeFrameLoop(draw, target, clock) {
  var frame = null, timer = null;
  var delay = (target.setTimeout || setTimeout).bind(target);
  var cancelDelay = (target.clearTimeout || clearTimeout).bind(target);
  var hasRaf = typeof target.requestAnimationFrame === "function";
  function tick(ts) {
    frame = timer = null;
    var next = draw(ts);
    if (next === 0) wake();
    else if (next > 0) timer = delay(function () { tick(clock()); }, next);
  }
  function wake() {
    if (frame !== null) return;
    if (timer !== null) {
      cancelDelay(timer);
      timer = null;
    }
    frame = hasRaf ? target.requestAnimationFrame(tick) : delay(function () { tick(clock()); }, 16);
  }
  function sleep() {
    if (frame !== null) {
      if (hasRaf) target.cancelAnimationFrame?.(frame);
      else cancelDelay(frame);
    }
    if (timer !== null) cancelDelay(timer);
    frame = timer = null;
  }
  return { wake: wake, sleep: sleep };
}
function claudeWorkerMain() {
  var pipe = null;
  var active = false;
  var parked = false;
  var pausedAt = null;
  var destroyed = false;
  var st = { fillW: 14, dark: true, intensity: 0, speed: 0, animStart: 0, sweepMs: 1600 };
  var flowTime = 0, lastTs = 0;
  var clock = () => performance.now();
  var loop = createClaudeFrameLoop(step, self, clock);

  function hash2d(a, b, c) {
    var h = (a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 1274126177;
    h = (h ^ (h >>> 13)) * 1274126177;
    h = h ^ (h >>> 16);
    return ((h >>> 0) % 100000) / 100000;
  }
  function paint2dFallback(ctx, w, h, dark, progress, timeSec, intensity) {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (intensity <= 0 || w <= 0) return;
    var cell = h / 6 > 0 ? h / 6 : 28 / 6, cols = Math.ceil(w / cell);
    ctx.fillStyle = dark ? "rgba(116,84,170,0.45)" : "rgba(142,118,192,0.5)";
    ctx.globalAlpha = intensity;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = dark ? "rgb(208,192,246)" : "rgb(150,130,205)";
    for (var col = 0; col < cols; col += 1) {
      var t = Math.min(1, (col * cell) / Math.max(1, w));
      if (t < 1 - progress) continue;
      for (var row = 0; row < 6; row += 1) {
        var a = hash2d(col, row, 7) * intensity;
        if (a < 0.15) continue;
        ctx.globalAlpha = a * 0.65;
        ctx.fillRect(col * cell + 0.5, row * cell + 0.5, cell * 0.72, cell * 0.72);
      }
    }
    ctx.globalAlpha = 1;
  }
  function step(now) {
    if (destroyed || pausedAt !== null || !active || !pipe || st.intensity <= 0) return null;
    var backend = pipe.getBackend();
    if (backend === "none") return null;
    var elapsed = Math.max(0, now - st.animStart);
    var progress = backend === "2d" ? 1 : Math.min(1, elapsed / Math.max(1, st.sweepMs));
    var dt = lastTs > 0 ? Math.min(0.1, Math.max(0, (now - lastTs) / 1000)) : 0;
    lastTs = now;
    flowTime += dt * st.speed;
    pipe.render(st.fillW, st.dark, progress, flowTime, st.intensity);
    return backend === "2d" ? null : progress < 1 ? 0 : 1000 / 30;
  }
  function wake() {
    if (!destroyed && pausedAt === null && active && pipe && pipe.getBackend() !== "none") loop.wake();
  }
  self.onmessage = function (ev) {
    var msg = ev && ev.data;
    if (!msg || destroyed) return;
    if (msg.type === "init") {
      st.sweepMs = msg.sweepMs || 1600;
      pipe = self.__createClaudeGpuPipeline(msg.canvas, self.navigator, paint2dFallback);
      pipe.init(msg.width, msg.height, msg.dpr).then(function (backend) {
        if (destroyed) { if (pipe) pipe.destroy(); return; }
        self.postMessage({ type: "ready", backend: backend });
        if (active && st.intensity > 0) wake();
      });
    } else if (msg.type === "resize") {
      if (pipe) {
        pipe.resize(msg.width, msg.height, msg.dpr);
        wake();
      }
    } else if (msg.type === "state") {
      st.fillW = msg.fillW;
      st.dark = msg.dark;
      st.intensity = msg.intensity;
      st.speed = msg.speed;
      if (msg.resetSweep) {
        st.animStart = pausedAt ?? clock();
        lastTs = 0;
      }
      var wasActive = active;
      active = Boolean(msg.active && msg.intensity > 0);
      if (active) {
        if (parked) {
          parked = false;
          var backend = pipe.getBackend();
          if (backend !== "webgpu" && backend !== "webgl2") {
            self.postMessage({ type: "ready", backend: backend });
          }
        }
        if (!wasActive) lastTs = 0;
        wake();
      } else {
        loop.sleep();
        if (wasActive && pipe && pausedAt === null) pipe.clear();
      }
    } else if (msg.type === "motion") {
      if (msg.paused && pausedAt === null) {
        pausedAt = clock();
        lastTs = 0;
        loop.sleep();
      } else if (!msg.paused && pausedAt !== null) {
        st.animStart += clock() - pausedAt;
        pausedAt = null;
        wake();
      }
    } else if (msg.type === "park") {
      var wasDrawing = active;
      active = false;
      parked = true;
      lastTs = 0;
      loop.sleep();
      if (wasDrawing && pipe && pausedAt === null) pipe.clear();
    } else if (msg.type === "destroy") {
      destroyed = true;
      active = false;
      loop.sleep();
      if (pipe) { pipe.destroy(); pipe = null; }
      try { self.close(); } catch (e) {}
    }
  };
}
/**
* 根据档位列表自动推导能量起点与中点：
* - 若首档为 Off（如 4 档 Off / Low / High / Max），则第 1 档 (Low) 为纯蓝无星尘起点：
*   start = 1 / (count - 1), end = (start + 1) / 2
* - 若首档不是 Off（如 Antigravity 的 3 档 Low / Medium / High），则第 0 档 (Low) 为纯蓝起点：
*   start = 0, end = 0.5
*/
function energyStopsFor(levels) {
var list = Array.isArray(levels) ? levels : [];
var n = list.length;
if (n <= 1) return { start: 0, end: 0.5, hasOffFirst: false };
var first = list[0];
var firstLabel = first && typeof first === "object" ? (first.effort || first.label || first.id || "") : String(first || "");
var hasOffFirst = isOffLevel(firstLabel);
var start = hasOffFirst ? 1 / (n - 1) : 0;
var end = (start + 1) / 2;
return { start: start, end: end, hasOffFirst: hasOffFirst };
}
function energyForPct(pct, startOverride) {
var p = clamp01(pct);
var start = typeof startOverride === "number" && Number.isFinite(startOverride) ? clamp01(startOverride) : ENERGY_START;
if (p <= start || start >= 1) return 0;
return clamp01((p - start) / (1 - start));
}
/**
* 位置 → 粒子横穿速率倍数：
* Medium (energy=0.5) 对应 1×（约 3.0s 横穿），High/Max (energy=1.0) 对应 2×（约 1.5s 横穿），左端下限 0.35×
*/
function speedFor(pct, startOverride) {
var e = energyForPct(pct, startOverride);
return Math.min(MAX_SPEED_FACTOR, Math.max(0.35, 2 * e));
}
/**
* Claude 点阵特效强度（随位置连续变化，与 Codex 能量曲线同源）：
* energy=0 (Low) → 0 无特效；energy=0.5 (Medium) → ≈0.35 少量点阵；energy=1 (High) → 1 全量。
* 采用 e^1.5 曲线：低端起势柔和，靠近 High 时加速饱和。
*/
function claudeIntensityFor(pct, startOverride) {
var e = energyForPct(pct, startOverride);
if (e <= 0) return 0;
return Math.round(Math.pow(e, 1.5) * 1000) / 1000;
}
/**
* Claude 点阵流动速度倍率（以 High = 1 为基准）：Medium = 0.5（慢一倍），下限 0.175。
* 直接复用 Codex 的 speedFor（Medium 1× / High 2×）再除以 2 归一化。
*/
function claudeSpeedFor(pct, startOverride) {
return speedFor(pct, startOverride) / MAX_SPEED_FACTOR;
}
/** 位置 → 可见粒子数量（随能量从 0 渐增至 22 颗） */
function particleCountFor(pct, startOverride) {
return Math.round(energyForPct(pct, startOverride) * PARTICLES.length);
}
function starCountFor(pct, startOverride) {
return particleCountFor(pct, startOverride);
}
/**
* 第 index 颗粒子的亮度/大小系数（落在 [STARFIELD_MIN, 1]，越亮越大）：
* - 单参数调用 starBrightnessFor(indexOrStar)：返回该星固有亮度 [0.5, 1]
* - 双参数调用 starBrightnessFor(starOrIndex, energy)：当 energy 尚未达到该星出现序号时返回 0，已出现则返回固有亮度
*/
function starBrightnessFor(starOrIndex, energy) {
var idx = typeof starOrIndex === "number"
? starOrIndex
: (starOrIndex && typeof starOrIndex.id === "number" ? starOrIndex.id : 0);
var baseB = STARFIELD_MIN + (1 - STARFIELD_MIN) * starHash01(idx, 61);
if (energy === undefined) {
return Math.round(baseB * 1000) / 1000;
}
var e = clamp01(energy);
var visibleCount = Math.round(e * PARTICLES.length);
if (e <= 0 || idx >= visibleCount) return 0;
return Math.round(baseB * 1000) / 1000;
}
/**
* 第 index 颗粒子从右向左横穿轨道的时长（秒）：
* 最高档约 1.5s、中档约 3.0s、低端约 8.6s，各星之间仅差 ±8% 防止追尾成团
*/
function starDurationFor(starOrIndex, speedFactor) {
var idx = typeof starOrIndex === "number"
? starOrIndex
: (starOrIndex && typeof starOrIndex.id === "number" ? starOrIndex.id : 0);
var speed = Math.min(
MAX_SPEED_FACTOR,
Math.max(0.35, typeof speedFactor === "number" && Number.isFinite(speedFactor) ? speedFactor : MAX_SPEED_FACTOR)
);
var spread = 1 - _SF_SPR + 2 * _SF_SPR * starHash01(idx, 29);
return (_SF_MEAN * MAX_SPEED_FACTOR) / speed * spread;
}
/**
* 第 index 颗粒子的负相位延迟（秒）：
* 按黄金比低差异序列铺开，只与粒子序号与当前周期有关，与当前可见颗数无关
*/
function starDelayFor(starOrIndex, duration) {
var idx = typeof starOrIndex === "number"
? starOrIndex
: (starOrIndex && typeof starOrIndex.id === "number" ? starOrIndex.id : 0);
var particle = PARTICLES[idx];
var phase = particle && typeof particle.phase === "number" ? particle.phase : 0;
var dur = typeof duration === "number" && duration > 0 ? duration : starDurationFor(idx, MAX_SPEED_FACTOR);
var jitter = starHash01(idx, 53) * 0.03;
return -((phase + jitter) % 1) * dur;
}
/**
* 星星层总不透明度：独立于星云层，保证中档 (energy=0.5) 也有 0.8 的清晰度，最高档为 1.0
*/
function starLayerOpacityFor(energyOrPct, startOverride) {
var e = typeof startOverride === "number" ? energyForPct(energyOrPct, startOverride) : clamp01(energyOrPct);
if (e <= 0) return 0;
return Math.round((0.6 + 0.4 * e) * 1000) / 1000;
}
function parseHexRgb(hex) {
var clean = String(hex || "").replace(/^#/, "");
var num = parseInt(clean, 16);
return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}
function mixHex(hexA, hexB, t) {
var ratio = clamp01(t);
var a = parseHexRgb(hexA);
var b = parseHexRgb(hexB);
var r = Math.round(a[0] + (b[0] - a[0]) * ratio);
var g = Math.round(a[1] + (b[1] - a[1]) * ratio);
var bl = Math.round(a[2] + (b[2] - a[2]) * ratio);
return (
"#" +
((1 << 24) | (r << 16) | (g << 8) | bl)
.toString(16)
.slice(1)
);
}
/**
* 填充区末端主色：
* - pct <= start          : #4d93f8 (Codex 纯蓝)
* - start < pct <= end    : #4d93f8 -> #9333ea (蓝紫过渡)
* - end < pct <= 1        : #9333ea -> #4c1d95 (深紫星云)
*/
var TONE_PAL = {
mono: ["#71717a", "#a1a1aa", "#d4d4d8", ""],
amber: ["#b45309", "#d97706", "#f59e0b", "#f59e0b"],
iris: ["#6d28d9", "#8b5cf6", "#a855f7", "#a78bfa"],
cobalt: ["#1d4ed8", "#2563eb", "#0284c7", "#38bdf8"]
};
function fillColorFor(pct, startOverride, endOverride, isClaude, accentOverride) {
var p = clamp01(pct);
var start = typeof startOverride === "number" && Number.isFinite(startOverride) ? startOverride : ENERGY_START;
var end = typeof endOverride === "number" && Number.isFinite(endOverride) ? endOverride : ENERGY_END;
var tone = accentOverride || resolvePrismAccentTone(null, null);
var tp = tone === "mono" || (!isClaude && TONE_PAL[tone]) ? TONE_PAL[tone] : isClaude ? ["#71717a", "#a78bfa", "#704ea2"] : ["#4d93f8", "#9333ea", "#4c1d95"];
if (p <= start + 1e-6) return tp[0];
if (p <= end + 1e-6) return mixHex(tp[0], tp[1], (p - start) / Math.max(1e-6, end - start));
return mixHex(tp[1], tp[2], (p - end) / Math.max(1e-6, 1 - end));
}
/**
* 填充区线性渐变背景：
* 让轨道左侧始终保留蓝色起点，随滑块向右推进依次展开蓝紫过渡与深紫星云
*/
function fillBackgroundFor(pct, startOverride, endOverride, isClaude, accentOverride) {
var p = clamp01(pct);
var start = typeof startOverride === "number" && Number.isFinite(startOverride) ? startOverride : ENERGY_START;
var end = typeof endOverride === "number" && Number.isFinite(endOverride) ? endOverride : ENERGY_END;
var tone = accentOverride || resolvePrismAccentTone(null, null);
if (tone === "mono") {
return p <= 0.05
? "rgba(161, 161, 170, 0.22)"
: "linear-gradient(90deg, rgba(113, 113, 122, 0.45) 0%, " + fillColorFor(p, start, end, false, "mono") + " 100%)";
}
if (isClaude) {
if (p <= 0.05) return "rgba(142, 118, 192, 0.15)";
return "linear-gradient(90deg, rgba(142, 118, 192, 0.25) 0%, " + fillColorFor(p, start, end, true, "follow") + " 100%)";
}
if (TONE_PAL[tone]) {
return "linear-gradient(90deg, " + TONE_PAL[tone][0] + " 0%, " + fillColorFor(p, start, end, false, tone) + " 100%)";
}
if (p <= start + 1e-6) return "#4d93f8";
var endColor = fillColorFor(p, start, end, false, "follow");
if (p <= end + 1e-6) {
var stopBlue = start > 0 ? Math.round((start / p) * 100) : 0;
if (stopBlue <= 0) {
return "linear-gradient(90deg, #4d93f8 0%, " + endColor + " 100%)";
}
return "linear-gradient(90deg, #4d93f8 0%, #4d93f8 " + stopBlue + "%, " + endColor + " 100%)";
}
var stopStart = start > 0 ? Math.round((start / p) * 100) : 0;
var stopMid = Math.round((end / p) * 100);
if (stopStart <= 0) {
return "linear-gradient(90deg, #4d93f8 0%, #9333ea " + stopMid + "%, " + endColor + " 100%)";
}
return (
"linear-gradient(90deg, #4d93f8 0%, #4d93f8 " +
stopStart +
"%, #9333ea " +
stopMid +
"%, " +
endColor +
" 100%)"
);
}
/**
* 档位文字着色：
* - 单档位锁定模型或 Off 档位保持官方默认灰（返回 ""）
* - Codex 风格：首档蓝 #4d93f8、中档蓝紫 #6c78f7、高档亮紫 #8b5cf6
* - Claude 风格：首档暖灰/柔紫 #94a3b8、中档紫罗兰 #a78bfa、高档亮淡紫 #c4b5fd
*/
function valueColorFor(label, index, count, isMax, hasOffFirst, isClaude, accentOverride) {
if (isOffLevel(label)) return "";
var n = Number(count) || 0;
if (n <= 1) return "";
var tone = accentOverride || resolvePrismAccentTone(null, null);
if (tone === "mono") return "";
var tp = !isClaude && TONE_PAL[tone];
var lo = isClaude ? "#94a3b8" : tp ? tp[1] : "#4d93f8";
var hi = isClaude ? "#c4b5fd" : tp ? tp[3] : "#8b5cf6";
if (isMax || index === n - 1) return hi;
var idx = typeof index === "number" && index >= 0 ? index : 0;
var first = hasOffFirst ? 1 : 0;
if (!tp && idx <= first) return lo;
if (isClaude && n === 3 && idx === 1) return "#a78bfa";
return mixHex(lo, hi, clamp01((idx - first) / Math.max(1, n - 1 - first)));
}
var FILL_RADIUS_CSS = KNOB_RADIUS + "px 0 0 " + KNOB_RADIUS + "px";
// ── 样式表注入（GPU 合成层动画 + 星尘横穿 + 星云扫光 + Antigravity 面板适配） ──
var SLIDER_CSS = "@keyframes ces-sweep{0%{transform:translate3d(100%,0,0)}100%{transform:translate3d(-100%,0,0)}}@keyframes ces-star-sweep{0%{transform:translate3d(var(--ces-fill,14px),0,0);opacity:0}6%{opacity:1}94%{opacity:1}100%{transform:translate3d(0,0,0);opacity:0}}.ces-inline{width:100%;box-sizing:border-box;padding-top:6px;user-select:none!important;-webkit-user-select:none!important}.ces-root,.ces-root:focus,.ces-root:focus-visible,.ces-root:focus-within{position:relative;width:100%;box-sizing:border-box;outline:none!important;outline-width:0!important;box-shadow:none!important;user-select:none!important;-webkit-user-select:none!important;-webkit-tap-highlight-color:transparent!important}.ces-track{position:relative;width:100%;height:28px;border-radius:999px;background:rgba(128,128,145,.18);box-shadow:inset 0 1px 2px rgba(0,0,0,.24),inset 0 0 0 1px rgba(255,255,255,.06);cursor:pointer;touch-action:none;box-sizing:border-box;transition:opacity .15s ease,box-shadow .2s ease}.ces-track-clip{position:absolute;inset:0;border-radius:999px;overflow:hidden;pointer-events:none}.ces-inline[data-energy='1'] .ces-track,.ces-root[data-energy='1'] .ces-track{box-shadow:0 0 12px rgba(168,85,247,.5),inset 0 1px 2px rgba(0,0,0,.24)}.ces-inline[data-energy='0'] .ces-star,.ces-inline[data-energy='0'] .ces-energy__sweep,.ces-root[data-energy='0'] .ces-star,.ces-root[data-energy='0'] .ces-energy__sweep,.ces-star:not([data-ag-lite-ces-star-live]),html[data-ag-lite-cs-win-blur='1'] :is(.ces-star,.ces-energy__sweep){animation-play-state:paused}.ces-track.is-locked{opacity:.45;cursor:not-allowed;filter:saturate(.25)}.ces-fill-clip{position:absolute;inset:0;overflow:hidden;transform:translate3d(calc(var(--ces-fill,14px) - 100%),0,0);pointer-events:none;will-change:transform}.ces-fill{position:absolute;inset:0;background:var(--ces-fill-bg,#4d93f8);transform:translate3d(calc(100% - var(--ces-fill,14px)),0,0);pointer-events:none;will-change:transform}.ces-energy{position:absolute;top:0;left:0;width:100%;height:100%;overflow:hidden;pointer-events:none;opacity:var(--ces-energy,0);background:linear-gradient(90deg,#3b1178 0%,#6d28d9 30%,#9333ea 62%,#c084fc 100%);transform-origin:left center;transform:scaleX(var(--ces-fill-scale,.05)) translateZ(0);will-change:transform,opacity}.ces-energy__sweep{position:absolute;inset:0;background:linear-gradient(100deg,transparent 18%,rgba(255,255,255,.3) 50%,transparent 82%);transform:translate3d(100%,0,0);animation:ces-sweep 2.4s linear infinite;pointer-events:none;will-change:transform}.ces-stars-clip{position:absolute;inset:0;overflow:hidden;pointer-events:none;transform:translate3d(calc(var(--ces-fill,14px) - 100%),0,0);will-change:transform}.ces-stars{position:absolute;inset:0;opacity:var(--ces-star-opacity,0);pointer-events:none;transform:translate3d(calc(100% - var(--ces-fill,14px)),0,0);will-change:transform,opacity}.ces-star{position:absolute;left:0;width:100%;height:3px;margin-top:-1.5px;pointer-events:none;will-change:transform,opacity;animation-name:ces-star-sweep;animation-timing-function:linear;animation-iteration-count:infinite}.ces-star__dot{position:absolute;left:0;top:0;width:3px;height:3px;margin-left:-1.5px;border-radius:50%;background:#f5f3ff;box-shadow:0 0 5px rgba(216,180,254,.95);opacity:var(--ces-b,1);transform:scale(var(--ces-b,1))}.ces-ticks{position:absolute;inset:0;pointer-events:none}.ces-tick{position:absolute;top:50%;width:3px;height:3px;margin:-1.5px 0 0 -1.5px;border-radius:50%;background:rgba(255,255,255,.28);pointer-events:none;transition:background-color .12s ease}.ces-tick.is-on{background:rgba(255,255,255,.65)}.ces-tick.is-dim{background:rgba(255,255,255,.28)}.ces-knob-rail{position:absolute;top:0;bottom:0;left:14px;right:14px;pointer-events:none;transform:translate3d(calc(var(--ces-pct,0) * 100%),0,0);will-change:transform}.ces-knob{position:absolute;top:50%;left:0;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.34),0 0 0 .5px rgba(0,0,0,.06);pointer-events:none}.ces-root[data-theme='claude'] .ces-stars,.ces-root[data-theme='claude'] .ces-stars-clip,.ces-root[data-theme='claude'] .ces-energy,.ces-inline[data-theme='claude'] .ces-stars,.ces-inline[data-theme='claude'] .ces-stars-clip,.ces-inline[data-theme='claude'] .ces-energy{display:none!important}.ces-root[data-theme='claude'] .ces-track,.ces-inline[data-theme='claude'] .ces-track{height:28px;border-radius:999px;background:rgba(128,128,145,.16);box-shadow:inset 0 1px 2px rgba(0,0,0,.22),inset 0 0 0 1px rgba(255,255,255,.08)}.ces-root[data-theme='claude'][data-energy='1'] .ces-track,.ces-inline[data-theme='claude'][data-energy='1'] .ces-track{box-shadow:0 0 16px rgba(167,139,250,.45),inset 0 1px 2px rgba(0,0,0,.22)}.ces-root[data-theme='claude'] .ces-knob,.ces-inline[data-theme='claude'] .ces-knob{width:24px;height:30px;margin:-15px 0 0 -12px;border-radius:7px;background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.4),0 0 0 .5px rgba(0,0,0,.12);display:flex;align-items:center;justify-content:center}.ces-knob-notch{display:none;width:2px;height:10px;border-radius:999px;background:rgba(0,0,0,.28)}.ces-root[data-theme='claude'] .ces-knob-notch,.ces-inline[data-theme='claude'] .ces-knob-notch{display:block}.ces-claude-sheen{display:none;position:absolute;inset:0;pointer-events:none;background:linear-gradient(105deg,transparent 18%,rgba(233,218,255,.28) 46%,transparent 74%);animation:ces-sweep 3.4s linear infinite}.ces-root[data-ag-lite-ces-claude-active]:not([data-ag-lite-ces-claude-gpu]) .ces-claude-sheen{display:block}html[data-ag-lite-cs-win-blur='1'] .ces-claude-sheen{animation-play-state:paused}.ces-claude-canvas{position:absolute;left:0;top:0;width:100%;height:100%;border-radius:999px;display:none;pointer-events:none}.ces-root[data-theme='claude'][data-energy='1'] .ces-claude-canvas,.ces-inline[data-theme='claude'][data-energy='1'] .ces-claude-canvas{display:block}@keyframes ces-claude-rise{0%{transform:translate3d(0,85%,0) scale(.96);opacity:0}55%{opacity:1}80%{transform:translate3d(0,-6%,0) scale(1.01)}100%{transform:translate3d(0,0,0) scale(1);opacity:1}}.ces-ag-effort-value.is-claude-changing,.ces-ag-effort-value.ces-text-rise{animation:ces-claude-rise .3s cubic-bezier(.2,.85,.25,1)}[data-testid='model-selector-panel'].ces-ag-panel-enhanced{max-height:26rem!important}.ces-ag-section,.ces-ag-section:focus,.ces-ag-section:focus-visible,.ces-ag-section *{outline:none!important;outline-width:0!important;user-select:none!important;-webkit-user-select:none!important;-webkit-tap-highlight-color:transparent!important}.ces-ag-section{display:flex;flex-direction:column;flex-shrink:0;width:100%;box-sizing:border-box}.ces-ag-effort-row{display:flex;flex-direction:column;width:100%;box-sizing:border-box;padding:6px 8px 8px;border-radius:6px;transition:box-shadow .2s ease,background-color .2s ease}.ces-ag-effort-row:hover{background-color:rgba(128,128,145,.08)}.ces-ag-effort-row[data-ag-lite-ces-max='true'],[data-ag-lite-ces-effort-row='true'][data-ag-lite-ces-max='true']{box-shadow:inset 0 0 0 1px rgba(139,92,246,.42),0 0 14px -4px rgba(139,92,246,.45)!important;background-color:rgba(139,92,246,.06)}.ces-ag-effort-head{display:flex;align-items:center;justify-content:space-between;width:100%;font-size:12px;line-height:16px}.ces-ag-effort-title{display:inline-flex;align-items:center;gap:6px;color:inherit;font-weight:500;opacity:.9}.ces-ag-effort-value{position:relative;z-index:1;display:inline-block;font-size:12px;font-weight:600;transition:color .15s ease}.ces-ag-effort-value::before{content:'';position:absolute;inset:-4px -8px;border-radius:999px;background:radial-gradient(ellipse at center,rgba(255,255,255,.78) 0%,var(--ces-glow-color,rgba(192,132,252,.7)) 42%,rgba(192,132,252,0) 76%);filter:blur(5px);transform:scale(.85) translateZ(0);pointer-events:none;opacity:0;z-index:-1;will-change:transform,opacity}.ces-ag-effort-value::after{content:'';position:absolute;top:50%;left:50%;width:52px;height:26px;border-radius:999px;transform:translate3d(-50%,-50%,0) scale(.6);background:radial-gradient(ellipse at center,var(--ces-glow-color,rgba(168,85,247,.85)) 0%,var(--ces-glow-color,rgba(168,85,247,.45)) 45%,rgba(168,85,247,0) 75%);filter:blur(9px);pointer-events:none;opacity:0;z-index:-1;will-change:transform,opacity}@keyframes ces-glow-flash{0%{opacity:.95;transform:translate3d(-50%,-50%,0) scale(.65)}25%{opacity:1;transform:translate3d(-50%,-50%,0) scale(1.15)}100%{opacity:0;transform:translate3d(-50%,-50%,0) scale(1.5)}}@keyframes ces-text-bloom{0%{opacity:.85;transform:scale(.9)}30%{opacity:1;transform:scale(1.12)}100%{opacity:0;transform:scale(1.25)}}.ces-ag-effort-value.is-glowing::before{animation:ces-text-bloom .4s cubic-bezier(.16,1,.3,1) forwards}.ces-ag-effort-value.is-glowing::after{animation:ces-glow-flash .4s cubic-bezier(.16,1,.3,1) forwards}@media (prefers-reduced-motion:reduce){.ces-panel-shaking,.ces-ag-effort-value.is-glowing::before,.ces-ag-effort-value.is-glowing::after,.ces-ag-effort-value.ces-text-rise,.ces-ag-effort-value.is-claude-changing{animation:none!important}}[data-ag-lite-ces-hide-effort-sub='1']{display:none!important;visibility:hidden!important;pointer-events:none!important;opacity:0!important}[data-ag-lite-ces-eff-row='1']>span.shrink-0:last-child{display:none!important}[data-ag-lite-ces-eff-row='1']>.group-hover\\:hidden{display:flex!important}[role='menuitem'][data-ag-lite-ces-model-selected='true']{background-color:rgba(128,128,145,.14)}.ces-set{position:fixed;z-index:2147483646;width:268px;padding:12px;border-radius:10px;background:rgba(24,24,28,.98);color:#f4f4f6;border:1px solid rgba(255,255,255,.12);box-shadow:0 12px 32px rgba(0,0,0,.55);font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:12px;box-sizing:border-box;user-select:none}.ces-set-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,.08);font-weight:600;font-size:12.5px}.ces-set-ver{font-size:11px;font-weight:400;opacity:.55}.ces-set-group{margin-bottom:10px}.ces-set-label{margin-bottom:5px;font-size:11px;opacity:.72}.ces-set-opts{display:flex;gap:4px}.ces-set-opt{flex:1;padding:5px 6px;border-radius:6px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:#d4d4d8;font-size:11.5px;cursor:pointer;text-align:center;transition:background-color .12s ease,border-color .12s ease,color .12s ease}.ces-set-opt:hover{background:rgba(255,255,255,.1);color:#fff}.ces-set-opt.is-on{background:rgba(139,92,246,.28);border-color:rgba(139,92,246,.75);color:#fff;font-weight:600}.ces-set-actions{display:flex;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.08)}.ces-set-btn{flex:1;padding:5px 8px;border-radius:6px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#e4e4e7;font-size:11px;cursor:pointer}.ces-set-btn:hover{background:rgba(255,255,255,.14)}[data-testid='model-selector-panel'] .ces-ag-section[data-effort-slot='true']{grid-template-rows:auto auto}[data-testid='model-selector-panel'] .ces-ag-section[data-effort-slot='true']>[role='separator']{grid-row:1;grid-column:1}[data-testid='model-selector-panel'] .ces-ag-section[data-effort-slot='true']>:is(.ces-ag-effort-row,[data-testid='ag-lite-orchestrator-effort-bar']){grid-row:2!important;grid-column:1!important}[data-ag-lite-cs-orch-l3='1']{display:none!important;visibility:hidden!important;pointer-events:none!important;opacity:0!important}[data-ag-lite-ces-orch-row='1']>svg:last-child:not(:first-child):not(.lucide-check),[data-ag-lite-ces-orch-row='1']>[data-ag-lite-ces-orch-tail='1']{display:none!important}[data-ag-lite-ces-orch-row='1'][data-ag-lite-ces-model-selected='true']{background-color:rgba(128,128,145,.14)}";
function installStyles(doc) {
var d = doc || (typeof document !== "undefined" ? document : null);
if (!d || !d.head) return null;
var existing = d.getElementById(STYLE_ELEMENT_ID);
if (existing) {
if (existing.textContent !== SLIDER_CSS) {
existing.textContent = SLIDER_CSS;
}
return existing;
}
var style = d.createElement("style");
style.id = STYLE_ELEMENT_ID;
if (typeof style.setAttribute === "function") style.setAttribute("data-ag-lite-owned", "1");
style.textContent = SLIDER_CSS;
d.head.appendChild(style);
return style;
}
// ── 右键设置面板 ────────────────────────────────────────────────────────────
var SET_TITLE_I18N = { "zh-CN": "推理等级滑条设置", "zh-TW": "推理等級滑桿設定", yue: "推理等級滑桿設定", en: "Effort Slider", ja: "推論スライダー設定" };
function openSettingsPanel(options) {
var opts = options || {};
var doc = opts.document || (typeof document !== "undefined" ? document : null);
var win = opts.window || (doc && doc.defaultView) || (typeof window !== "undefined" ? window : globalRoot);
if (!doc || !doc.body) return function () {};
installStyles(doc);
var langKey = getPrismRootAttr(doc, win, "data-ag-lite-cs-lang") || "zh-CN";
var prev = doc.querySelector(".ces-set");
if (prev && prev.parentNode) prev.parentNode.removeChild(prev);
var panel = doc.createElement("div");
panel.className = "ces-set";
panel.setAttribute("role", "dialog");
panel.setAttribute("aria-label", SET_TITLE_I18N[langKey] || SET_TITLE_I18N["zh-CN"]);
var x = typeof opts.x === "number" ? opts.x : 120;
var y = typeof opts.y === "number" ? opts.y : 120;
var vw = (win && win.innerWidth) || 800;
var vh = (win && win.innerHeight) || 600;
var clampedLeft = Math.max(8, Math.min(vw - 276, x));
var clampedTop = Math.max(8, Math.min(vh - 230, y));
panel.style.left = clampedLeft + "px";
panel.style.top = clampedTop + "px";
var head = doc.createElement("div");
head.className = "ces-set-head";
var titleSpan = doc.createElement("span");
titleSpan.textContent = "推理等级滑条";
var verSpan = doc.createElement("span");
verSpan.className = "ces-set-ver";
verSpan.textContent = "v1.6.7";
head.appendChild(titleSpan);
head.appendChild(verSpan);
panel.appendChild(head);
var optButtons = [];
function refreshActiveButtons() {
var cur = readSettings(win);
for (var i = 0; i < optButtons.length; i += 1) {
var item = optButtons[i];
var isOn = cur[item.key] === item.value;
if (item.btn.classList) {
if (isOn) item.btn.classList.add("is-on");
else item.btn.classList.remove("is-on");
} else {
item.btn.className = isOn ? "ces-set-opt is-on" : "ces-set-opt";
}
item.btn.setAttribute("aria-pressed", isOn ? "true" : "false");
}
}
for (var sIdx = 0; sIdx < SETTINGS_SCHEMA.length; sIdx += 1) {
(function (schemaItem) {
var group = doc.createElement("div");
group.className = "ces-set-group";
var label = doc.createElement("div");
label.className = "ces-set-label";
label.textContent = schemaItem.label;
group.appendChild(label);
var row = doc.createElement("div");
row.className = "ces-set-opts";
for (var oIdx = 0; oIdx < schemaItem.options.length; oIdx += 1) {
(function (optionItem) {
var btn = doc.createElement("button");
btn.type = "button";
btn.className = "ces-set-opt";
btn.textContent = optionItem.label;
if (optionItem.hint) btn.title = optionItem.hint;
btn.addEventListener("click", function (ev) {
ev.stopPropagation();
var patch = {};
patch[schemaItem.key] = optionItem.value;
writeSettings(patch, win);
refreshActiveButtons();
});
optButtons.push({ key: schemaItem.key, value: optionItem.value, btn: btn });
row.appendChild(btn);
})(schemaItem.options[oIdx]);
}
group.appendChild(row);
panel.appendChild(group);
})(SETTINGS_SCHEMA[sIdx]);
}
var actions = doc.createElement("div");
actions.className = "ces-set-actions";
function _mkBtn(txt, fn) {
var b = doc.createElement("button");
b.type = "button"; b.className = "ces-set-btn"; b.textContent = txt;
b.addEventListener("click", function (ev) { ev.stopPropagation(); fn(b); });
actions.appendChild(b);
return b;
}
_mkBtn("复制诊断", function (b) {
try { win && win.navigator && win.navigator.clipboard && win.navigator.clipboard.writeText && win.navigator.clipboard.writeText(JSON.stringify(dumpTrace(win), null, 2)); } catch (e) {}
b.textContent = "已复制";
});
_mkBtn("恢复默认", function () { resetSettings(win); refreshActiveButtons(); });
var closeBtn = _mkBtn("关闭", function () { closePanel(); });
panel.appendChild(actions);
refreshActiveButtons();
var offSettings = onSettingsChange(function () { refreshActiveButtons(); }, win);
function closePanel() {
offSettings();
doc.removeEventListener("pointerdown", onDocPointerDown, true);
doc.removeEventListener("keydown", onDocKeyDown, true);
if (panel.parentNode) panel.parentNode.removeChild(panel);
}
function onDocPointerDown(ev) {
if (!panel.contains(ev.target)) {
closePanel();
}
}
function onDocKeyDown(ev) {
if (ev && ev.key === "Escape") {
ev.stopPropagation();
closePanel();
}
}
doc.addEventListener("pointerdown", onDocPointerDown, true);
doc.addEventListener("keydown", onDocKeyDown, true);
doc.body.appendChild(panel);
return closePanel;
}
function installSettingsUi(options) {
var opts = options || {};
var doc = opts.document || (typeof document !== "undefined" ? document : null);
var win = opts.window || (doc && doc.defaultView) || (typeof window !== "undefined" ? window : globalRoot);
if (!doc) return { stop: function () {} };
var activeClose = null;
var longPressTimer = null;
var pressStartPos = null;
function isInsideSlider(target) {
if (!target || typeof target.closest !== "function") return null;
return target.closest(".ces-inline, .ces-root, .ces-ag-effort-row");
}
function clearLongPress() {
if (longPressTimer !== null) {
clearTimeout(longPressTimer);
longPressTimer = null;
}
pressStartPos = null;
}
function _open(x, y) {
if (activeClose) activeClose();
activeClose = openSettingsPanel({ document: doc, window: win, x: x || 120, y: y || 120 });
}
function onContextMenu(ev) {
if (!isInsideSlider(ev.target)) return;
ev.preventDefault(); ev.stopPropagation();
_open(ev.clientX, ev.clientY);
}
function onKeyDown(ev) {
var host = isInsideSlider(ev.target);
if (!host) return;
if (ev.key === "ContextMenu" || (ev.key === "F10" && ev.shiftKey)) {
ev.preventDefault(); ev.stopPropagation();
var rect = host.getBoundingClientRect ? host.getBoundingClientRect() : { left: 120, bottom: 120 };
_open(rect.left, rect.bottom + 4);
}
}
function onPointerDown(ev) {
if (!isInsideSlider(ev.target) || ev.button === 2) return;
clearLongPress();
pressStartPos = { x: ev.clientX || 0, y: ev.clientY || 0 };
longPressTimer = setTimeout(function () { longPressTimer = null; _open(pressStartPos && pressStartPos.x, pressStartPos && pressStartPos.y); }, 500);
}
function onPointerMove(ev) {
if (!pressStartPos || longPressTimer === null) return;
var dx = (ev.clientX || 0) - pressStartPos.x, dy = (ev.clientY || 0) - pressStartPos.y;
if (dx * dx + dy * dy > 36) clearLongPress();
}
var evs = [["contextmenu", onContextMenu], ["keydown", onKeyDown], ["pointerdown", onPointerDown], ["pointermove", onPointerMove], ["pointerup", clearLongPress], ["pointercancel", clearLongPress]];
evs.forEach(function (e) { doc.addEventListener(e[0], e[1], true); });
return {
stop: function () {
clearLongPress();
if (activeClose) { activeClose(); activeClose = null; }
evs.forEach(function (e) { doc.removeEventListener(e[0], e[1], true); });
}
};
}
// ── DOM 与 Antigravity React Fiber 解析辅助函数 ─────────────────────────────
var INFERENCE_LABELS = ["推理等级", "Reasoning effort", "Reasoning Effort", "Thinking effort", "推理强度"];
function parseModelLabel(label) {
if (!label || typeof label !== "string") return null;
var match = AG_MODEL_LABEL_RE.exec(label.trim());
if (!match) return null;
var base = match[1].trim();
var effort = match[2].toLowerCase();
// 兼容展示名 "(Extra)" 与内部枚举 "(xhigh)"，统一归并到 xhigh 槽位进行排序与着色
if (effort === "extra") effort = "xhigh";
return {
base: base,
effort: effort,
effortLabel: AG_EFFORT_LABELS[effort] || match[2]
};
}
function _isSubTrigger(el) {
return el && typeof el.closest === "function" && Boolean(el.closest('[data-testid="subagent-tab-conversation"]'));
}
function _isElemQuickVisible(el) {
if (!el || el.isConnected === false) return false;
if (typeof el.closest === "function" && el.closest('[hidden],[aria-hidden="true"],[data-ag-lite-sb-hidden="1"],[data-row-hidden="true"]')) return false;
if (el.style && (el.style.display === "none" || el.style.visibility === "hidden")) return false;
return true;
}
function findAntigravityTrigger(doc) {
var d = doc || (typeof document !== "undefined" ? document : null);
if (!d) return null;
if (typeof d.querySelectorAll === "function") {
var list = d.querySelectorAll('[data-testid="model-selector-trigger"],button[aria-label^="Select model"]'), fb = null;
for (var i = 0; i < list.length; i += 1) {
var el = list[i];
if (!el || _isSubTrigger(el)) continue;
if (!_isElemQuickVisible(el)) { if (!fb) fb = el; continue; }
return el;
}
if (fb) return fb;
}
if (typeof d.querySelector === "function") {
var q = d.querySelector('[data-testid="model-selector-trigger"]') || d.querySelector('button[aria-label^="Select model"]');
if (q && !_isSubTrigger(q)) return q;
}
return null;
}
function findAntigravityPanel(doc) {
var d = doc || (typeof document !== "undefined" ? document : null);
if (!d || typeof d.querySelector !== "function") return null;
return d.querySelector('[data-testid="model-selector-panel"]');
}
function findInferenceRow(doc) {
var d = doc || (typeof document !== "undefined" ? document : null);
if (!d || typeof d.querySelectorAll !== "function") return null;
var explicit = d.querySelector('[data-ag-lite-ces-effort-row="true"]');
if (explicit) return explicit;
var menus = d.querySelectorAll('[role="menu"], .surface-menu, [data-testid="model-selector-panel"]');
for (var mIdx = 0; mIdx < menus.length; mIdx += 1) {
var menu = menus[mIdx];
var items = menu.querySelectorAll('[role="menuitem"], .ces-ag-effort-row, div, button');
for (var i = 0; i < items.length; i += 1) {
var el = items[i];
var txt = (el.textContent || "").trim();
for (var k = 0; k < INFERENCE_LABELS.length; k += 1) {
var kw = INFERENCE_LABELS[k];
if (txt === kw || txt.indexOf(kw) === 0) {
return el.closest('[role="menuitem"]') || el;
}
}
}
}
return null;
}
function findValueElement(row) {
if (!row || typeof row.querySelector !== "function") return null;
var ex = row.querySelector('[data-ag-lite-ces-part="value"], .ces-ag-effort-value');
if (ex) return ex;
var ch = row.querySelectorAll("span, div"), cand = null;
for (var i = 0; i < ch.length; i += 1) {
var c = ch[i], t = (c.textContent || "").trim();
if (!t || (c.closest && c.closest(".ces-inline")) || (c.children && c.children.length)) continue;
if (INFERENCE_LABELS.indexOf(t) < 0) cand = c;
}
return cand;
}
function findEffortTrigger(doc) {
var d = doc || (typeof document !== "undefined" ? document : null);
if (!d || typeof d.querySelectorAll !== "function") return null;
var ag = findAntigravityTrigger(d);
if (ag) return ag.querySelector("span.opacity-70, [data-ag-lite-ces-part='trigger-effort']") || ag;
var cs = d.querySelectorAll(".surface-composer, .surface-composer-card, form, body");
for (var i = 0; i < cs.length; i += 1) {
var bs = cs[i].querySelectorAll('button[aria-haspopup="menu"]');
for (var j = 0; j < bs.length; j += 1) if ((bs[j].textContent || "").indexOf(" · ") >= 0) return bs[j];
}
return null;
}
function syncTriggerColor(doc, label, index, count, isMax, hasOffFirst, isClaude, trigger) {
var d = doc || (typeof document !== "undefined" ? document : null);
if (!d) return;
var ag = trigger === undefined ? findAntigravityTrigger(d) : trigger;
var cf = typeof isClaude === "boolean" ? isClaude : isClaudeModel(ag ? ag.textContent : "");
var col = valueColorFor(label, index, count, isMax, hasOffFirst, cf, resolvePrismAccentTone(d, null));
if (ag) {
var sp = ag.querySelector("span.opacity-70, [data-ag-lite-ces-part='trigger-effort']");
if (sp) {
if (sp.getAttribute("data-ag-lite-ces-part") !== "trigger-effort") sp.setAttribute("data-ag-lite-ces-part", "trigger-effort");
if (sp.style.color !== (col || "")) sp.style.color = col || "";
if (sp.style.opacity !== (col ? "1" : "")) sp.style.opacity = col ? "1" : "";
if (sp.style.fontWeight !== (col ? "600" : "")) sp.style.fontWeight = col ? "600" : "";
}
return;
}
var tr = findEffortTrigger(d);
if (!tr) return;
var sps = tr.querySelectorAll("span");
(sps.length ? sps[sps.length - 1] : tr).style.color = col || "";
}
function findSeatEffort(win) {
var map = (win || (typeof window !== "undefined" ? window : globalRoot));
map = map && map.__dshSeats;
if (!map || typeof map.forEach !== "function") return null;
var found = null;
map.forEach(function (s) { if (!found && s && Array.isArray(s.effortLevels)) found = s; });
return found;
}
function getReactFiber(el) {
if (!el || typeof el !== "object") return null;
var raw = null, ks = Object.keys(el);
for (var i = 0; i < ks.length; i += 1) if (ks[i].indexOf("__reactFiber$") === 0 || ks[i].indexOf("__reactInternalInstance$") === 0) { raw = el[ks[i]]; break; }
if (!raw) return null;
if (raw.alternate) {
var root = raw, g = 0;
while (root.return && g < 80) { root = root.return; g += 1; }
if (root && root.stateNode && root.stateNode.current && root.stateNode.current !== root) return raw.alternate;
}
return raw;
}
function _slug(s) {
return String(s || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function _isOrch(m) {
if (!m) return false;
if (typeof m === "string") return /\borchestrator\b|编排/i.test(m);
return /\borchestrator\b|编排/i.test(String(m.label || "")) || /orchestrator/i.test(String(m.modelId || ""));
}
function buildEffortIndexFromOptions(list) {
var out = new Map();
if (!Array.isArray(list)) return out;
for (var i = 0; i < list.length; i += 1) {
var o = list[i];
if (!o || o.isCustom || typeof o.label !== "string" || _isOrch(o)) continue;
var p = parseModelLabel(o.label);
if (!p) continue;
var m = out.get(p.base);
if (!m) { m = new Map(); out.set(p.base, m); }
if (!m.has(p.effort)) m.set(p.effort, o);
}
return out;
}
function normalizeEffortIndex(raw, opts) {
var out = buildEffortIndexFromOptions(opts);
if (!(raw instanceof Map)) return out;
raw.forEach(function (inn, rk) {
if (!(inn instanceof Map) || !inn.size) return;
var db = "";
inn.forEach(function (o) {
if (db || !o || typeof o.label !== "string") return;
var p = parseModelLabel(o.label);
if (p && p.base) db = p.base;
});
var k = db || String(rk || "");
if (!k) return;
var mg = out.get(k) || new Map();
inn.forEach(function (o, ek) {
var nk = String(ek || "").toLowerCase();
if (nk === "extra") nk = "xhigh";
if (nk && o && !mg.has(nk)) mg.set(nk, o);
});
if (mg.size) out.set(k, mg);
});
return out;
}
function _luEff(idx, base) {
if (!base || !(idx instanceof Map)) return null;
var d = idx.get(base);
if (d instanceof Map && d.size) return d;
var w = _slug(base), hit = w ? idx.get(w) : null;
if (!(hit instanceof Map && hit.size) && w) { hit = null; idx.forEach(function (v, k) { if (!hit && v instanceof Map && v.size && _slug(k) === w) hit = v; }); }
return hit;
}
function _resOrch(ctx, ovr) {
var pk = ctx && (ctx.orchPick || ctx.orchestratorPick), ps = ctx && (ctx.orchPlanners || ctx.orchestratorPlanners);
if (!pk || typeof pk.select !== "function" || !Array.isArray(ps) || !ps.length) return null;
var f = function (r) {
if (!r) return null;
if (typeof r === "object" && typeof r.label === "string") return r;
for (var i = 0; i < ps.length; i += 1) if (ps[i] && (ps[i].value === r || ps[i].modelId === r || ps[i].label === r)) return ps[i];
return null;
};
var def = f(ctx.orchDef || ctx.orchestratorDefaultPlanner) || ps[0] || null;
var act = f(ovr) || f(pk.model) || def;
var oi = ctx.orchIdx || ctx.orchestratorPlannerIndex;
return act ? { opt: act, def: def, idx: oi instanceof Map && oi.size ? oi : ctx.effortIndex } : null;
}
/**
* 从 Antigravity 的 DOM 节点向上遍历 React Fiber 树，提取：
* - OXb.Provider: effortIndex, modelOptions, selectedModel, groups
* - $Xb         : 未包装 setIsOpen(false) 的 setSelectedModel, open, setIsOpen
* - cYb         : conversationId
* - eKa.Provider: setModelConfigByLabelForConversation（直接切档不关菜单、不抢焦点）
*/
function _rdAgFiber(el) {
var startFiber = getReactFiber(el);
if (!startFiber) return null;
var selectorCtx = null;
var innerPopoverProps = null;
var outerPopoverProps = null;
var conversationId = undefined;
var hasConversationSelector = false;
var globalModelCtx = null;
var cur = startFiber;
for (var step = 0; cur && step < 500; step += 1, cur = cur.return) {
var props = cur.memoizedProps;
if (!props || typeof props !== "object") continue;
// 1. OXb.Provider / WJc.Provider (ModelSelectorProvider)
if (!selectorCtx && props.value && typeof props.value === "object") {
var val = props.value;
if (val.effortIndex instanceof Map && Array.isArray(val.modelOptions)) {
selectorCtx = val;
}
}
// 2. $Xb / hKc / XJc (ModelSelectorPopover 及其各层包装)
if (
typeof props.setIsOpen === "function" &&
typeof props.setSelectedModel === "function" &&
Array.isArray(props.modelOptions)
) {
if (!innerPopoverProps) innerPopoverProps = props;
outerPopoverProps = props;
}
// 3. cYb / kKc (ConversationModelSelector)
if (!hasConversationSelector && ("conversationId" in props) && ("placement" in props)) {
hasConversationSelector = true;
conversationId = props.conversationId;
}
// 4. eKa.Provider (Global Model Context，在 Antigravity Web 中通常位于 ~170 层 Fiber 高度)
if (
!globalModelCtx &&
props.value &&
typeof props.value === "object" &&
typeof props.value.setModelConfigByLabelForConversation === "function"
) {
globalModelCtx = props.value;
}
if (selectorCtx && outerPopoverProps && hasConversationSelector && globalModelCtx) {
break;
}
}
if (!selectorCtx && !innerPopoverProps && !outerPopoverProps && !globalModelCtx) return null;
var modelOptions =
(outerPopoverProps && outerPopoverProps.modelOptions) ||
(innerPopoverProps && innerPopoverProps.modelOptions) ||
(selectorCtx && selectorCtx.modelOptions) ||
(globalModelCtx && globalModelCtx.visibleModelConfigs) ||
[];
var selectedModel =
(outerPopoverProps && outerPopoverProps.selectedModel) ||
(innerPopoverProps && innerPopoverProps.selectedModel) ||
(selectorCtx && selectorCtx.selectedModel) ||
(globalModelCtx &&
(hasConversationSelector && typeof globalModelCtx.getModelConfigForConversation === "function"
? globalModelCtx.getModelConfigForConversation(conversationId)
: globalModelCtx.currentModelConfig)) ||
null;
var _fn = function (o, k) { return o && typeof o[k] === "function" ? o[k] : null; };
var sc = selectorCtx, op = outerPopoverProps, ip = innerPopoverProps, gm = globalModelCtx;
var orchPlanners = sc && Array.isArray(sc.orchestratorPlanners) ? sc.orchestratorPlanners : [];
return {
effortIndex: normalizeEffortIndex(sc && sc.effortIndex, modelOptions),
modelOptions: modelOptions,
selectedModel: selectedModel,
orchPlanners: orchPlanners,
orchIdx: normalizeEffortIndex(sc && sc.orchestratorPlannerIndex, orchPlanners),
orchDef: (sc && sc.orchestratorDefaultPlanner) || null,
orchPick: sc && sc.orchestratorPick && typeof sc.orchestratorPick === "object" ? sc.orchestratorPick : null,
groups: (sc && sc.groups) || [],
conversationId: conversationId,
hasConversationSelector: hasConversationSelector,
setModelConfigByLabelForConversation: _fn(gm, "setModelConfigByLabelForConversation"),
setCurrentModelConfigByLabel: _fn(gm, "setCurrentModelConfigByLabel"),
unwrappedSetSelectedModel: _fn(op, "setSelectedModel") || _fn(ip, "setSelectedModel") || _fn(sc, "setSelectedModel"),
setIsOpen: _fn(op, "setIsOpen") || _fn(ip, "setIsOpen") || _fn(sc, "setIsOpen"),
isOpen: Boolean((op && op.open) || (ip && ip.open))
};
}
function resolveModelEffortProfile(ctx, targetModelOrBase, _effMap, planOvr) {
if (!ctx) return null;
var selected = ctx.selectedModel, modelObj = null, baseName = "", activeEffort = "";
if (typeof targetModelOrBase === "string" && targetModelOrBase) baseName = targetModelOrBase;
else if (targetModelOrBase && typeof targetModelOrBase === "object") modelObj = targetModelOrBase;
else modelObj = selected;
var isOrch = _isOrch(modelObj || baseName), idx = ctx.effortIndex, orchTune = false;
if (isOrch) {
var pi = _resOrch(ctx, planOvr);
if (pi && pi.opt) { modelObj = pi.opt; idx = pi.idx || ctx.effortIndex; orchTune = true; }
}
if (modelObj && typeof modelObj.label === "string") {
var parsed = parseModelLabel(modelObj.label);
if (parsed) { baseName = parsed.base; activeEffort = parsed.effort; }
else baseName = modelObj.label;
}
var byEffort = _luEff(idx, baseName);
if (byEffort && byEffort.size >= 2) {
var sortedKeys = [];
for (var i = 0; i < AG_EFFORT_ORDER.length; i += 1) {
var key = AG_EFFORT_ORDER[i];
if (byEffort.has(key)) sortedKeys.push(key);
}
if (!activeEffort) {
if (_effMap && _effMap.has(baseName)) {
var remembered = _effMap.get(baseName);
if (byEffort.has(remembered)) activeEffort = remembered;
}
if (!activeEffort) {
var selParsed = selected && parseModelLabel(selected.label);
if (selParsed && selParsed.base === baseName && byEffort.has(selParsed.effort)) activeEffort = selParsed.effort;
else if (byEffort.has("medium")) activeEffort = "medium";
else activeEffort = sortedKeys[0] || "";
}
}
var levels = sortedKeys.map(function (k) { return { effort: k, label: AG_EFFORT_LABELS[k] || k, modelOption: byEffort.get(k) }; });
var currentIndex = Math.max(0, sortedKeys.indexOf(activeEffort));
var isClaude = isClaudeModel(baseName);
return {
baseName: baseName, isOrchestrator: isOrch, orchestratorTunable: orchTune,
isClaude: isClaude, theme: isClaude ? "claude" : "codex", locked: false, levels: levels,
currentIndex: currentIndex, currentEffort: sortedKeys[currentIndex] || activeEffort,
currentLabel: AG_EFFORT_LABELS[sortedKeys[currentIndex]] || activeEffort,
modelOption: byEffort.get(sortedKeys[currentIndex]) || modelObj
};
}
var sP = modelObj && parseModelLabel(modelObj.label), sE = sP ? sP.effort : "medium";
var sL = sP ? sP.effortLabel : (getPrismRootAttr(null, null, "data-ag-lite-cs-lang") === "en" ? "Fixed" : "固定");
var sC = isClaudeModel(baseName || (modelObj && modelObj.label));
return {
baseName: baseName || (modelObj && modelObj.label) || "", isOrchestrator: isOrch, orchestratorTunable: false,
isClaude: sC, theme: sC ? "claude" : "codex", locked: true,
levels: [{ effort: sE, label: sL, modelOption: modelObj }],
currentIndex: 0, currentEffort: sE, currentLabel: sL, modelOption: modelObj
};
}
function _commitAgOpt(ctx, targetOption, isOrchPlan) {
if (!ctx || !targetOption || !targetOption.label) return false;
try {
var pk = ctx.orchPick || ctx.orchestratorPick;
if (isOrchPlan && pk && typeof pk.select === "function") {
var def = ctx.orchDef || ctx.orchestratorDefaultPlanner;
pk.select(def && def.value === targetOption.value ? 0 : targetOption.value);
if (typeof ctx.setIsOpen === "function") { try { ctx.setIsOpen(true); } catch (e) {} }
return true;
}
// 优先调用 eKa.Provider 的 setModelConfigByLabelForConversation：
// 直接更新当前会话与全局默认模型，不触发 $Xb 的 setIsOpen(false) 关菜单，也不触发编辑器抢焦点
if (typeof ctx.setModelConfigByLabelForConversation === "function") {
ctx.setModelConfigByLabelForConversation(targetOption.label, ctx.conversationId, true);
return true;
}
if (typeof ctx.unwrappedSetSelectedModel === "function") {
var d = typeof document !== "undefined" ? document : null, ed = d && d.querySelector ? d.querySelector('[contenteditable="true"]') : null;
var prevFocus = d && d.activeElement, onFocus = function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); if (ed && typeof ed.blur === "function") { try { ed.blur(); } catch (e) {} } };
if (ed && typeof ed.addEventListener === "function") ed.addEventListener("focus", onFocus, true);
try {
ctx.unwrappedSetSelectedModel(targetOption);
if (ed && d && d.activeElement === ed && typeof ed.blur === "function") {
try { ed.blur(); } catch (e) {}
if (prevFocus && prevFocus !== ed && typeof prevFocus.focus === "function") { try { prevFocus.focus(); } catch (e) {} }
}
} finally {
if (ed && typeof ed.removeEventListener === "function") ed.removeEventListener("focus", onFocus, true);
}
if (typeof ctx.setIsOpen === "function") { try { ctx.setIsOpen(true); } catch (e) {} }
return true;
}
if (typeof ctx.setCurrentModelConfigByLabel === "function") {
ctx.setCurrentModelConfigByLabel(targetOption.label);
return true;
}
} catch (err) {
tracePush("ag-commit-error", { message: String(err && err.message ? err.message : err) });
}
return false;
}
// ── 核心滑条挂载器（零外部框架依赖，纯 DOM + 连续物理帧循环） ─────────────────
function extractEffortKey(item) {
if (item === null || item === undefined) return "";
if (typeof item === "string") return item;
if (typeof item === "object") {
return String(item.effort || item.id || item.value || item.key || item.label || "");
}
return String(item);
}
function _extEffLbl(item, effortKey, seat) {
if (item && typeof item === "object" && typeof item.label === "string" && item.label) {
return item.label;
}
if (seat && typeof seat.formatEffortLabel === "function") {
try {
var formatted = seat.formatEffortLabel(effortKey);
if (formatted) return String(formatted);
} catch (err) {
// 忽略格式化异常
}
}
var lower = String(effortKey || "").toLowerCase();
if (AG_EFFORT_LABELS[lower]) return AG_EFFORT_LABELS[lower];
return String(effortKey || "");
}
var EFFORT_TITLE_I18N = {
"zh-CN": "推理等级",
"zh-TW": "推理等級",
"yue": "推理等級",
"en": "Reasoning Effort",
"ja": "推論レベル"
};
function resolveEffortTitle(doc, win) {
var lang = getPrismRootAttr(doc, win, "data-ag-lite-cs-lang") || "zh-CN";
try {
var loc = (win && win.__agPrismLiteLocales) || (globalRoot && globalRoot.__agPrismLiteLocales);
var ui = loc && typeof loc.getUiStrings === "function" ? loc.getUiStrings(lang) : null;
if (ui && ui.effortTitle) return String(ui.effortTitle);
} catch (e) {}
return EFFORT_TITLE_I18N[lang] || EFFORT_TITLE_I18N["zh-CN"];
}
function _clrSibs(r) {
var gs = r && typeof r.querySelectorAll === "function" ? r.querySelectorAll('[data-testid="model-selector-effort-group"]') : null;
if (gs) for (var g = 0; g < gs.length; g += 1) if (gs[g] && gs[g].nextElementSibling) delete gs[g].nextElementSibling.__cesLastText;
}
function _clrAgDom(doc) {
if (!doc || typeof doc.querySelectorAll !== "function") return;
var spans = doc.querySelectorAll('[data-ag-lite-ces-part="trigger-effort"], [data-testid="model-selector-trigger"] span[style]');
for (var i = 0; i < spans.length; i += 1) {
var sp = spans[i];
if (sp.style) { sp.style.color = ""; sp.style.opacity = ""; sp.style.fontWeight = ""; }
if (typeof sp.removeAttribute === "function") sp.removeAttribute("data-ag-lite-ces-part");
delete sp.__cesLastText;
}
var tr = findAntigravityTrigger(doc), te = tr && tr.querySelector && tr.querySelector("span.opacity-70, [data-ag-lite-ces-part='trigger-effort']");
if (te) delete te.__cesLastText;
_clrSibs(doc);
var vs = doc.querySelectorAll('[data-ag-lite-ces-part="value"], .ces-ag-effort-value');
for (var v = 0; v < vs.length; v += 1) delete vs[v].__cesLastLabel;
var panels = doc.querySelectorAll(".ces-ag-panel-enhanced");
for (var p = 0; p < panels.length; p += 1) {
if (panels[p].classList) panels[p].classList.remove("ces-ag-panel-enhanced");
}
var attrs = ["data-ag-lite-ces-model-selected", "data-ag-lite-ces-eff-row", "data-ag-lite-ces-orch-tail", "data-ag-lite-ces-hide-effort-sub", "data-ag-lite-cs-model-submenu", "data-ag-lite-cs-orch-l2", "data-ag-lite-cs-orch-l3", "data-ag-lite-ces-orch-row", "data-ag-lite-ces-orch-b", "data-ag-lite-ces-orch-tunable"];
for (var a = 0; a < attrs.length; a += 1) {
var nodes = doc.querySelectorAll("[" + attrs[a] + "]");
for (var m = 0; m < nodes.length; m += 1) nodes[m].removeAttribute(attrs[a]);
}
if (doc.documentElement && typeof doc.documentElement.removeAttribute === "function") {
doc.documentElement.removeAttribute("data-ag-lite-ces-slider-ready");
}
}
function createClaudeWorkerCache() {
  var parked = null;
  var expiry = null;

  function take() {
    if (expiry !== null) clearTimeout(expiry);
    expiry = null;
    var record = parked;
    parked = null;
    if (record) record.worker.onerror = null;
    return record;
  }

  function destroy() {
    var record = take();
    if (!record) return;
    try { record.worker.postMessage({ type: "destroy" }); } catch (e) {}
    try { record.worker.terminate(); } catch (e) {}
  }

  function park(record) {
    destroy();
    try { record.worker.postMessage({ type: "park" }); } catch (e) { return false; }
    record.canvas.remove();
    record.worker.onmessage = null;
    record.worker.onerror = destroy;
    parked = record;
    expiry = setTimeout(destroy, CLAUDE_REUSE_MS);
    return true;
  }

  return { take: take, park: park, destroy: destroy };
}

function mountCodexEffortSlider(options) {
var opts = options || {};
var container = opts.container;
var seat = opts.seat;
var doc = opts.document || (container && container.ownerDocument) || (typeof document !== "undefined" ? document : null);
var win = opts.window || (doc && doc.defaultView) || (typeof window !== "undefined" ? window : globalRoot);
if (!container || !doc) {
return { unmount: function () {}, refresh: function () {} };
}
installStyles(doc);
// 清空宿主容器并构建 DOM 树（对齐 dsh-codex-effort-slider 四层结构：fill / energy+sweep / stars+dot / knob）
container.innerHTML = "";
function _ce(tag, cls, part, parent) {
var el = doc.createElement(tag);
if (cls) el.className = cls;
if (part) el.setAttribute("data-ag-lite-ces-part", part);
if (parent) parent.appendChild(el);
return el;
}
var rootEl = _ce("div", "ces-root");
rootEl.setAttribute("role", "slider");
rootEl.setAttribute("aria-label", resolveEffortTitle(doc, win));
var trackEl = _ce("div", "ces-track", "track", rootEl);
var trackClipEl = _ce("div", "ces-track-clip", null, trackEl);
var fillClipEl = _ce("div", "ces-fill-clip", null, trackClipEl);
var fillEl = _ce("div", "ces-fill", "fill", fillClipEl);
_ce("div", "ces-claude-sheen", null, fillEl);
var energyEl = _ce("div", "ces-energy", "energy", trackClipEl);
_ce("div", "ces-energy__sweep", "sweep", energyEl);
var starsClipEl = _ce("div", "ces-stars-clip", null, trackClipEl);
var starsEl = _ce("div", "ces-stars", "stars", starsClipEl);
var starNodes = [];
function ensureStars() {
  if (starNodes.length) return;
  for (var sIdx = 0; sIdx < PARTICLES.length; sIdx += 1) {
  var p = PARTICLES[sIdx];
  var starEl = _ce("span", "ces-star", "star", starsEl);
  starEl.style.top = p.y + "%";
  starEl.style.opacity = "0";
  var dotEl = _ce("span", "ces-star__dot", "particle", starEl);
  var bStr = p.brightness.toFixed(3);
  dotEl.setAttribute("data-brightness", bStr);
  dotEl.style.setProperty("--ces-b", bStr);
  starNodes.push({ el: starEl, dot: dotEl, meta: p });
  }
}
var claudeCanvasEl = _ce("canvas", "ces-claude-canvas", "claude-canvas", trackClipEl);
claudeCanvasEl.width = 280;
claudeCanvasEl.height = 28;
var ticksEl = _ce("div", "ces-ticks", "ticks", trackEl);
var knobRailEl = _ce("div", "ces-knob-rail", null, trackEl);
var knobEl = _ce("div", "ces-knob", "knob", knobRailEl);
_ce("div", "ces-knob-notch", null, knobEl);
container.appendChild(rootEl);
// ── 内部状态机 ──────────────────────────────────────────────────────────
var destroyed = false;
var readMotionPaused = () => doc.documentElement?.getAttribute?.("data-ag-lite-cs-motion-paused") === "1";
var motionPaused = readMotionPaused();
var rafId = null;
var lastFrameMs = 0;
var trackGlide = null;
var claudeAnimStart = 0;
// 点阵流动相位（秒）：按「帧间隔 × 当前速度倍率」累加，而不是 elapsed × 倍率，
// 这样拖动中速度连续变化时波纹不会因倍率突变而跳帧/倒退
var claudeFlowTime = 0;
var claudeLastTs = 0;
// 当前位置对应的强度与速度（由 applyVisualPct 每次刷新，RAF 循环读取）
var claudeIntensity = 0;
var claudeSpeed = 0;
var dragging = false;
var buttonDown = false;
var downClientX = 0;
var didDragMove = false;
var _frameSnap = null;
var draftPct = null;
var draftIndex = null;
var snapIndex = null;
var detentIndex = -1;
var _lastCmtIdx = -1;
var lastPtrPct = null;
var lastPtrMs = 0;
var ptrSpeed = 0;
var motionState = null;
var tickNodes = [];
var _lastTicks = -1;
var _lastEng = -1;
var _lastSlow = -1;
var _lastVisStars = -1;
var _lastStarSpeed = -1;
var _lastClaudeTheme = null;
var _lastVisualChangeKey = "";
var _lastTriggerColorKey = "";
var pointerMoveFrame = null;
var pendingClientX;
function nowMs() {
if (win && win.performance && typeof win.performance.now === "function") {
return win.performance.now();
}
return Date.now();
}
function readSeatSnapshot() {
var rawLevels = (seat && Array.isArray(seat.effortLevels) ? seat.effortLevels : []).slice();
var levels = rawLevels.map(function (item) {
var key = extractEffortKey(item);
return {
raw: item,
effort: key,
label: _extEffLbl(item, key, seat)
};
});
var count = levels.length;
var curEffort = extractEffortKey(seat && seat.currentEffort);
var officialIndex = 0;
for (var i = 0; i < count; i += 1) {
if (String(levels[i].effort).toLowerCase() === String(curEffort).toLowerCase()) {
officialIndex = i;
break;
}
}
var locked = Boolean((seat && seat.locked) || count <= 1);
var stops = energyStopsFor(levels);
var baseName = (seat && seat.baseName) || (seat && seat.modelName) || "";
var isClaude = Boolean((seat && seat.isClaude) || isClaudeModel(baseName));
var theme = (seat && seat.theme) || (isClaude ? "claude" : "codex");
return {
baseName: baseName,
isClaude: isClaude,
theme: theme,
levels: levels,
count: count,
officialIndex: officialIndex,
locked: locked,
energyStart: stops.start,
energyEnd: stops.end,
hasOffFirst: stops.hasOffFirst
};
}
function currentShownIndex(snap) {
if (dragging && draftIndex !== null) return draftIndex;
if (snapIndex !== null) return snapIndex;
return snap.officialIndex;
}
function ensureMotion(snap) {
if (!motionState) {
var initPct = pctFromIndex(currentShownIndex(snap), snap.count);
motionState = {
x: initPct,
v: 0,
a: 0,
target: initPct
};
}
return motionState;
}
function _sa(el, k, v) { if (el && typeof el.setAttribute === "function" && el.getAttribute(k) !== v) el.setAttribute(k, v); }
function _rowEl() {
return opts.row || (container.closest && container.closest('.ces-ag-effort-row,[data-ag-lite-ces-effort-row="true"],[role="menuitem"]'));
}
function _restartAnimClasses(el, classes, timerKey, rafKey, delayMs) {
if (!el || !el.classList) return;
if (el[timerKey]) {
clearTimeout(el[timerKey]);
el[timerKey] = null;
}
if (el[rafKey] && win && typeof win.cancelAnimationFrame === "function") {
win.cancelAnimationFrame(el[rafKey]);
el[rafKey] = null;
}
for (var i = 0; i < classes.length; i += 1) el.classList.remove(classes[i]);
var applyCls = function () {
el[rafKey] = null;
if (destroyed || !el || !el.classList) return;
for (var j = 0; j < classes.length; j += 1) el.classList.add(classes[j]);
el[timerKey] = setTimeout(function () {
if (el && el.classList) {
for (var k = 0; k < classes.length; k += 1) el.classList.remove(classes[k]);
}
el[timerKey] = null;
}, delayMs);
};
if (win && typeof win.requestAnimationFrame === "function") {
el[rafKey] = win.requestAnimationFrame(applyCls);
} else {
applyCls();
}
}
function _syncHeadTrig(snap, showIdx) {
var count = snap.count;
var safeIdx = Math.max(0, Math.min(Math.max(0, count - 1), showIdx));
var levelItem = snap.levels[safeIdx];
var label = levelItem ? levelItem.label : "";
var isMax = !snap.locked && count > 1 && safeIdx === count - 1 && !isOffLevel(label);
var rowEl = _rowEl();
if (rowEl) {
_sa(rowEl, "data-ag-lite-ces-effort-row", "true");
if (isMax) _sa(rowEl, "data-ag-lite-ces-max", "true");
else if (rowEl.hasAttribute("data-ag-lite-ces-max")) rowEl.removeAttribute("data-ag-lite-ces-max");
}
var valEl = opts.valueElement || (rowEl && findValueElement(rowEl));
if (valEl) {
var hadLastLabel = typeof valEl.__cesLastLabel === "string";
var curVal = valEl.textContent || "";
var logicalChanged = Boolean(label) && valEl.__cesLastLabel !== label;
var ka = _normEffTxt(curVal), kb = _normEffTxt(label);
var staleTier = Boolean(label && ka && kb && ka !== kb);
if (logicalChanged || (label && !curVal.trim()) || staleTier) {
valEl.__cesLastLabel = label;
if (!_sameEffTxt(curVal, label)) {
valEl.textContent = label;
}
// 无论是 Claude 还是 Codex (Argon / Flash)，文字切换时统一触发合成层向上翻转动效（无同步回流）
if (hadLastLabel && logicalChanged && !isPrismMotionOff(doc, win) && !prefersReducedMotion(win)) {
_restartAnimClasses(valEl, ["ces-text-rise", "is-claude-changing"], "__cesRiseTimer", "__cesRiseRaf", 340);
}
}
var vColor = snap.locked ? "" : valueColorFor(label, safeIdx, count, isMax, snap.hasOffFirst, snap.isClaude, resolvePrismAccentTone(doc, win)) || "";
if (valEl.style && valEl.style.color !== vColor) {
valEl.style.color = vColor;
}
}
var colorKey = [label, safeIdx, count, isMax, snap.hasOffFirst, snap.isClaude, resolvePrismAccentTone(doc, win)].join("|");
if (colorKey !== _lastTriggerColorKey) {
  _lastTriggerColorKey = colorKey;
  syncTriggerColor(doc, label, safeIdx, count, isMax, snap.hasOffFirst, snap.isClaude);
}
if (typeof opts.onVisualChange === "function") {
var nextVisKey = safeIdx + "|" + count + "|" + label + "|" + isMax + "|" + snap.locked + "|" + snap.baseName;
if (nextVisKey !== _lastVisualChangeKey) {
_lastVisualChangeKey = nextVisKey;
try {
opts.onVisualChange({
index: safeIdx,
count: count,
label: label,
effort: levelItem ? levelItem.effort : "",
isMax: isMax,
locked: snap.locked
});
} catch (err) {
// 忽略外部视觉回调错误
}
}
}
}
function renderTicks(snap, effectivePct) {
var settings = readSettings(win);
var tickMode = settings.ticks || "highlight";
var count = snap.count;
if (tickMode === "hidden" || count <= 1) {
if (ticksEl.style.display !== "none") {
ticksEl.style.display = "none";
}
return;
}
if (ticksEl.style.display !== "") {
ticksEl.style.display = "";
}
if (_lastTicks !== count) {
ticksEl.innerHTML = "";
tickNodes = [];
for (var i = 0; i < count; i += 1) {
var tick = doc.createElement("span");
tick.className = "ces-tick";
tick.setAttribute("data-ag-lite-ces-part", "tick");
var tickPct = pctFromIndex(i, count);
tick.style.left = knobOffsetOf(tickPct, KNOB_RADIUS);
ticksEl.appendChild(tick);
tickNodes.push({ el: tick, pct: tickPct });
}
_lastTicks = count;
}
for (var j = 0; j < tickNodes.length; j += 1) {
var node = tickNodes[j];
var reached = effectivePct + 1e-4 >= node.pct;
var nextTickClass = tickMode === "dim" ? "ces-tick is-dim" : reached ? "ces-tick is-on" : "ces-tick";
if (node.el.className !== nextTickClass) {
node.el.className = nextTickClass;
}
}
}
var cachedTrackRect = null;
var cachedTrackRectAt = 0;
var cachedSurfaceDark = true;
var cachedSurfaceDarkAt = 0;
var trackW = 292;
var trackH = TRACK_HEIGHT;
var trackDpr = Math.max(1, Math.min(2, (win && win.devicePixelRatio) || 1));
var _lastCssFill = "";
var _lastCssPct = "";
var _lastCssScale = "";
var _lastCssBg = "";
function _measureTrackBox(force) {
  var now = nowMs();
  if (force || !cachedTrackRect || now - cachedTrackRectAt > 250) {
    cachedTrackRect = trackEl.getBoundingClientRect ? trackEl.getBoundingClientRect() : null;
    cachedTrackRectAt = now;
    if (cachedTrackRect && cachedTrackRect.width > 0) {
      trackW = cachedTrackRect.width;
    }
    if (cachedTrackRect && cachedTrackRect.height > 0) {
      trackH = Math.round(cachedTrackRect.height);
    }
  }
  return cachedTrackRect;
}
function _isBgWin() {
  if (!doc) return false;
  if (doc.hidden) return true;
  if (typeof doc.hasFocus === "function") return !doc.hasFocus();
  return doc.documentElement?.getAttribute?.("data-ag-lite-cs-win-blur") === "1";
}
// ── Claude 点阵 GPU + OffscreenCanvas Blob Worker 控制器 ──
var claudeRenderer = (function () {
  var mode = "uninit"; // "uninit" | "worker" | "main" | "dead"
  var worker = null;
  var backendMode = "none";
  var blobUrl = "";
  var transferred = false;
  var mainPipe = null;
  var mainReady = false;
  var clActive = false;
  var clFillW = 14;
  var clDark = true;
  var lastSentActive = false;
  var lastSentFillW = -1;
  var lastSentDark = null;
  var lastSentInt = -1;
  var lastSentSpd = -1;
  var mainPausedAt = motionPaused ? nowMs() : null;
  var resizePending = false;
  function revokeUrl() {
    if (blobUrl && win && win.URL && typeof win.URL.revokeObjectURL === "function") {
      try { win.URL.revokeObjectURL(blobUrl); } catch (e) {}
    }
    blobUrl = "";
  }
  var mainLoop = createClaudeFrameLoop(stepMain, win || globalRoot, nowMs);
  function stepMain(now) {
    if (destroyed || motionPaused || mode !== "main" || !clActive || !mainPipe || !mainReady || rootEl.isConnected === false) return null;
    var backend = mainPipe.getBackend();
    if (backend === "none") return null;
    var elapsed = Math.max(0, now - claudeAnimStart);
    var progress = backend === "2d" ? 1 : Math.min(1, elapsed / CLAUDE_SWEEP_MS);
    var frameDt = claudeLastTs > 0 ? Math.min(0.1, Math.max(0, (now - claudeLastTs) / 1000)) : 0;
    claudeLastTs = now;
    claudeFlowTime += frameDt * claudeSpeed;
    mainPipe.render(clFillW, clDark, progress, claudeFlowTime, claudeIntensity);
    return backend === "2d" ? null : progress < 1 ? 0 : 1000 / 24;
  }
  function startMainRaf() {
    if (!destroyed && !motionPaused && mode === "main" && clActive && mainReady) mainLoop.wake();
  }
  function setBackend(backend) {
    backendMode = backend;
    if (backend === "webgpu" || backend === "webgl2") _sa(rootEl, "data-ag-lite-ces-claude-gpu", "1");
    else if (rootEl.hasAttribute("data-ag-lite-ces-claude-gpu")) rootEl.removeAttribute("data-ag-lite-ces-claude-gpu");
  }
  function swapCanvasIfTransferred() {
    if (!transferred) return;
    transferred = false;
    var fresh = doc.createElement("canvas");
    fresh.className = "ces-claude-canvas";
    fresh.setAttribute("data-ag-lite-ces-part", "claude-canvas");
    fresh.width = Math.max(1, Math.round(trackW * trackDpr));
    fresh.height = Math.max(1, Math.round(trackH * trackDpr));
    fresh.style.display = claudeCanvasEl.style.display;
    if (claudeCanvasEl.parentNode) {
      claudeCanvasEl.parentNode.replaceChild(fresh, claudeCanvasEl);
    }
    claudeCanvasEl = fresh;
  }
  function bootMainThread() {
    if (destroyed || mode === "dead" || mode === "main") return;
    if (worker) {
      try { worker.terminate(); } catch (e) {}
      worker = null;
    }
    revokeUrl();
    swapCanvasIfTransferred();
    mode = "main";
    setBackend("pending");
    var factory = claudePipelineBootstrap(CLAUDE_SHADERS);
    mainPipe = factory(claudeCanvasEl, win && win.navigator, paintDither);
    mainPipe.init(trackW, trackH, trackDpr).then(function (backend) {
      if (destroyed || mode !== "main") {
        if (mainPipe) mainPipe.destroy();
        return;
      }
      mainReady = backend !== "none";
      setBackend(backend);
      startMainRaf();
    });
  }
  function bindWorker() {
    worker.onmessage = function (ev) {
      var d = ev && ev.data;
      if (d && d.type === "ready") {
        revokeUrl();
        setBackend(d.backend);
        if (d.backend === "none") bootMainThread();
      }
    };
    worker.onerror = function () {
      if (!destroyed && mode === "worker") bootMainThread();
    };
  }

  function ensureInit() {
    if (destroyed || mode !== "uninit") return;
    var cached = opts.claudeCache?.take();
    if (cached) {
      cached.canvas.style.display = claudeCanvasEl.style.display;
      claudeCanvasEl.parentNode.replaceChild(cached.canvas, claudeCanvasEl);
      claudeCanvasEl = cached.canvas;
      worker = cached.worker;
      transferred = true;
      mode = "worker";
      bindWorker();
      setBackend(cached.backend);
      setMotionPaused(false);
      if (cached.width !== trackW || cached.height !== trackH || cached.dpr !== trackDpr) {
        syncResize(trackW, trackH, trackDpr);
      }
      return;
    }
    var canOffscreen = Boolean(
      win &&
      typeof win.Worker === "function" &&
      typeof win.Blob === "function" &&
      win.URL && typeof win.URL.createObjectURL === "function" &&
      typeof claudeCanvasEl.transferControlToOffscreen === "function"
    );
    if (canOffscreen) {
      try {
        var src = '"use strict";\nvar CLAUDE_SHADERS = ' + JSON.stringify(CLAUDE_SHADERS) + ";\n(" + claudePipelineBootstrap.toString() + ")(CLAUDE_SHADERS);\n" + createClaudeFrameLoop.toString() + "\n(" + claudeWorkerMain.toString() + ")();";
        var blob = new win.Blob([src], { type: "application/javascript" });
        blobUrl = win.URL.createObjectURL(blob);
        worker = new win.Worker(blobUrl);
        bindWorker();
        var offscreen = claudeCanvasEl.transferControlToOffscreen();
        transferred = true;
        mode = "worker";
        worker.postMessage({
          type: "init",
          canvas: offscreen,
          width: trackW,
          height: trackH,
          dpr: trackDpr,
          sweepMs: CLAUDE_SWEEP_MS
        }, [offscreen]);
        return;
      } catch (err) {
        if (worker) { try { worker.terminate(); } catch (e) {} worker = null; }
        revokeUrl();
      }
    }
    bootMainThread();
  }
  function syncState(active, fillW, dark, intensity, speed, resetSweep) {
    var wasActive = clActive;
    clActive = Boolean(active && intensity > 0 && (motionPaused || !_isBgWin()));
    var changed = resetSweep ||
      clActive !== lastSentActive ||
      Math.abs(fillW - lastSentFillW) >= 0.25 ||
      dark !== lastSentDark ||
      Math.abs(intensity - lastSentInt) >= 0.005 ||
      Math.abs(speed - lastSentSpd) >= 0.005;
    clFillW = fillW;
    clDark = dark;
    if (clActive && !motionPaused && mode === "uninit") {
      ensureInit();
      changed = resetSweep = true;
    }
    if (!changed) return;
    lastSentActive = clActive;
    lastSentFillW = fillW;
    lastSentDark = dark;
    lastSentInt = intensity;
    lastSentSpd = speed;
    if (mode === "worker" && worker) {
      try {
        worker.postMessage({
          type: "state",
          active: clActive,
          fillW: fillW,
          dark: dark,
          intensity: intensity,
          speed: speed,
          resetSweep: Boolean(resetSweep)
        });
      } catch (err) {
        bootMainThread();
      }
      return;
    }
    if (mode === "main") {
      if (clActive) {
        if (resetSweep) claudeAnimStart = mainPausedAt ?? nowMs();
        if (resetSweep || !wasActive) claudeLastTs = 0;
        startMainRaf();
      } else if (wasActive) {
        mainLoop.sleep();
        if (mainPipe && mainReady && !motionPaused) mainPipe.clear();
      }
    }
  }
  function syncResize(w, h, r) {
    if (motionPaused) { resizePending = true; return; }
    if (mode === "worker" && worker) {
      try { worker.postMessage({ type: "resize", width: w, height: h, dpr: r }); } catch (e) {}
    } else if (mode === "main" && mainPipe) {
      mainPipe.resize(w, h, r);
      startMainRaf();
    }
  }
  function setMotionPaused(paused) {
    if (!paused && resizePending) {
      resizePending = false;
      syncResize(trackW, trackH, trackDpr);
    }
    if (paused) {
      mainPausedAt = nowMs();
      claudeLastTs = 0;
      mainLoop.sleep();
    } else {
      if (mainPausedAt !== null) claudeAnimStart += nowMs() - mainPausedAt;
      mainPausedAt = null;
      startMainRaf();
    }
    if (mode === "worker" && worker) {
      try { worker.postMessage({ type: "motion", paused: paused }); } catch (err) { bootMainThread(); }
    }
  }
  function destroy() {
    var canReuse = mode === "worker" && (backendMode === "webgpu" || backendMode === "webgl2");
    mode = "dead";
    clActive = false;
    mainLoop.sleep();
    if (worker && canReuse && opts.claudeCache?.park({
      worker: worker, canvas: claudeCanvasEl, backend: backendMode,
      width: trackW, height: trackH, dpr: trackDpr
    })) {
      worker = null;
    }
    if (worker) {
      try { worker.postMessage({ type: "destroy" }); } catch (e) {}
      try { worker.terminate(); } catch (e) {}
      worker = null;
    }
    revokeUrl();
    if (mainPipe) {
      mainPipe.destroy();
      mainPipe = null;
    }
    mainReady = false;
  }
  return {
    syncState: syncState,
    syncResize: syncResize,
    setMotionPaused: setMotionPaused,
    destroy: destroy
  };
})();
function _stopClRaf() {
  claudeRenderer.syncState(false, KNOB_RADIUS, cachedSurfaceDark, 0, claudeSpeed, false);
}
var trackResizeObs = null;
if (win && typeof win.ResizeObserver === "function") {
  try {
    trackResizeObs = new win.ResizeObserver(function (entries) {
      if (destroyed) return;
      for (var i = 0; i < entries.length; i += 1) {
        var cr = entries[i] && entries[i].contentRect;
        if (cr && cr.width > 0) {
          var nw = cr.width;
          var nh = cr.height > 0 ? Math.round(cr.height) : trackH;
          var nd = Math.max(1, Math.min(2, (win && win.devicePixelRatio) || 1));
          if (Math.abs(nw - trackW) > 0.25 || nh !== trackH || nd !== trackDpr) {
            trackW = nw;
            trackH = nh;
            trackDpr = nd;
            cachedTrackRect = null;
            cachedTrackRectAt = 0;
            claudeRenderer.syncResize(trackW, trackH, trackDpr);
            var curP = motionState ? clamp01(motionState.x) : 0;
            var fPx = KNOB_RADIUS + (trackW - KNOB_RADIUS * 2) * curP;
            claudeRenderer.syncState(claudeIntensity > 0, fPx, cachedSurfaceDark, claudeIntensity, claudeSpeed, false);
            applyTrackPosition(trackGlide ? trackGlide.to : curP);
          }
        }
      }
    });
    trackResizeObs.observe(trackEl);
  } catch (e) { trackResizeObs = null; }
}
var onVisChange = function () {
  if (destroyed) return;
  var paused = readMotionPaused();
  if (motionPaused !== paused) {
    motionPaused = paused;
    claudeRenderer.setMotionPaused(paused);
  }
  if (motionPaused) return;
  if (_isBgWin()) {
    _stopClRaf();
  } else if (claudeIntensity > 0) {
    var curP = motionState ? clamp01(motionState.x) : 0;
    var fPx = KNOB_RADIUS + (trackW - KNOB_RADIUS * 2) * curP;
    claudeRenderer.syncState(true, fPx, cachedSurfaceDark, claudeIntensity, claudeSpeed, false);
  }
};
if (doc && typeof doc.addEventListener === "function") {
  doc.addEventListener("visibilitychange", onVisChange);
}
win?.addEventListener?.("blur", onVisChange);
win?.addEventListener?.("focus", onVisChange);
win?.addEventListener?.("ag-prism-lite-motion-change", onVisChange);
function syncSliderSemantics(snap, showIdx) {
var count = snap.count;
var safeIdx = Math.max(0, Math.min(Math.max(0, count - 1), showIdx));
var levelItem = snap.levels[safeIdx];
var label = levelItem ? levelItem.label : "";
var theme = snap.theme || "codex";
_sa(rootEl, "data-theme", theme);
_sa(trackEl, "data-theme", theme);
_sa(container, "data-theme", theme);
// 设为 -1，防止 Radix/Base UI FocusScope 在重新打开菜单时将焦点自动抢到推理条上导致框选
_sa(rootEl, "tabindex", "-1");
_sa(rootEl, "aria-valuemin", "0");
_sa(rootEl, "aria-valuemax", String(Math.max(0, count - 1)));
_sa(rootEl, "aria-valuenow", String(safeIdx));
_sa(rootEl, "aria-valuetext", label);
_sa(rootEl, "aria-disabled", snap.locked ? "true" : "false");
if (snap.locked) {
if (!trackEl.classList.contains("is-locked")) trackEl.classList.add("is-locked");
} else if (trackEl.classList.contains("is-locked")) {
trackEl.classList.remove("is-locked");
}
_syncHeadTrig(snap, safeIdx);
}
function fillWidthFor(p) {
return KNOB_RADIUS + (trackW - KNOB_RADIUS * 2) * p;
}
function fillScaleFor(p) {
return Math.max(0.001, Math.min(1, fillWidthFor(p) / Math.max(1, trackW)));
}
function applyTrackPosition(p) {
var offsetCss = knobOffsetOf(p, KNOB_RADIUS);
var pctStr = p.toFixed(5);
var scaleStr = fillScaleFor(p).toFixed(5);
if (_lastCssFill !== offsetCss) {
  _lastCssFill = offsetCss;
  trackEl.style.setProperty("--ces-fill", offsetCss);
}
if (_lastCssPct !== pctStr) {
  _lastCssPct = pctStr;
  trackEl.style.setProperty("--ces-pct", pctStr);
}
if (_lastCssScale !== scaleStr) {
  _lastCssScale = scaleStr;
  trackEl.style.setProperty("--ces-fill-scale", scaleStr);
}
}
function syncTrackEffects(snap, p) {
var count = snap.count;
var curTone = resolvePrismAccentTone(doc, win);
var motOff = isPrismMotionOff(doc, win);
var fillKey = snap.energyStart + "|" + snap.energyEnd + "|" + snap.isClaude + "|" + curTone;
if (_lastCssBg !== fillKey) {
  _lastCssBg = fillKey;
  fillEl.style.background = fillBackgroundFor(1, snap.energyStart, snap.energyEnd, snap.isClaude, curTone);
}
var fillPx = fillWidthFor(p);
claudeIntensity = !motOff && curTone !== "mono" && snap.isClaude && !snap.locked && count > 1 ? claudeIntensityFor(p, snap.energyStart) : 0;
claudeSpeed = claudeSpeedFor(p, snap.energyStart);
if (claudeIntensity > 0) {
  var isSweepStart = !rootEl.hasAttribute("data-ag-lite-ces-claude-active");
  _sa(rootEl, "data-ag-lite-ces-claude-active", "1");
  if (isSweepStart) {
    // 仅「无特效 → 有特效」时重置入场扫掠；之后拖动只调强度/速度，不重播
    claudeCanvasEl.style.display = "block";
    claudeAnimStart = nowMs();
    claudeLastTs = 0;
  }
  var nowDarkTs = nowMs();
  if (nowDarkTs - cachedSurfaceDarkAt > 300 || cachedSurfaceDarkAt === 0) {
    cachedSurfaceDark = surfaceIsDark(win, doc);
    cachedSurfaceDarkAt = nowDarkTs;
  }
  claudeRenderer.syncState(true, fillPx, cachedSurfaceDark, claudeIntensity, claudeSpeed, isSweepStart);
} else {
  if (rootEl.hasAttribute("data-ag-lite-ces-claude-active")) rootEl.removeAttribute("data-ag-lite-ces-claude-active");
  if (claudeCanvasEl.style.display !== "none") {
    claudeCanvasEl.style.display = "none";
  }
  _stopClRaf();
}
var energy = snap.locked || motOff ? 0 : energyForPct(p, snap.energyStart);
var slowdown = motionMode(win, null, doc) === "quick" ? _RM_SLOW : 1;
var engChanged = _lastEng < 0 || (energy === 0 && _lastEng !== 0) || (energy > 0 && _lastEng === 0) || Math.abs(energy - _lastEng) >= 0.015;
if (engChanged || slowdown !== _lastSlow || _lastClaudeTheme !== snap.isClaude) {
_lastClaudeTheme = snap.isClaude;
_lastEng = energy;
_lastSlow = slowdown;
var energyOn = energy > 0 ? "1" : "0";
var energyStr = String(Math.round(energy * 1000) / 1000);
_sa(rootEl, "data-energy", energyOn);
rootEl.style.setProperty("--ces-energy", energyStr);
_sa(container, "data-energy", energyOn);
if (container && container.style) container.style.setProperty("--ces-energy", energyStr);
var starLayerOpacity = starLayerOpacityFor(energy);
trackEl.style.setProperty("--ces-star-opacity", String(starLayerOpacity));
starsEl.style.opacity = String(starLayerOpacity);
var visibleCount = snap.isClaude ? 0 : Math.round(energy * PARTICLES.length);
if (visibleCount > 0) ensureStars();
var speedFactor = speedFor(p, snap.energyStart);
var visChanged = visibleCount !== _lastVisStars;
var speedChanged = _lastStarSpeed < 0 || Math.abs(speedFactor - _lastStarSpeed) >= 0.25 || slowdown !== _lastSlow;
if (visChanged) {
starsEl.setAttribute("data-count", String(visibleCount));
}
if (visChanged || speedChanged) {
var prevVis = _lastVisStars < 0 ? 0 : _lastVisStars;
_lastVisStars = visibleCount;
_lastStarSpeed = speedFactor;
for (var i = 0; i < starNodes.length; i += 1) {
var sNode = starNodes[i];
var wantShow = i < visibleCount;
if (visChanged) {
  sNode.el.style.opacity = wantShow ? "" : "0";
  if (wantShow) _sa(sNode.el, "data-ag-lite-ces-star-live", "1");
  else if (sNode.el.hasAttribute("data-ag-lite-ces-star-live")) sNode.el.removeAttribute("data-ag-lite-ces-star-live");
}
if (wantShow && (speedChanged || i >= prevVis)) {
var dur = starDurationFor(i, speedFactor) * slowdown;
var delay = starDelayFor(i, dur);
sNode.el.style.animationDuration = dur.toFixed(3) + "s";
sNode.el.style.animationDelay = delay.toFixed(3) + "s";
}
}
}
}
renderTicks(snap, p);
}
function applyVisualPct(snap, effectivePct, showIdx) {
var p = clamp01(effectivePct);
applyTrackPosition(p);
syncTrackEffects(snap, p);
syncSliderSemantics(snap, showIdx);
}

function trackGlidePosition(glide) {
var progress = glide.animations[0].effect.getComputedTiming().progress ?? 0;
return glide.from + (glide.to - glide.from) * progress;
}

function cancelTrackGlide() {
var glide = trackGlide;
if (!glide) return;
trackGlide = null;
motionState.x = trackGlidePosition(glide);
applyTrackPosition(motionState.x);
for (var animation of glide.animations) animation.cancel();
}

function keepTrackGlide(snap, index) {
if (!trackGlide || snap.locked || trackGlide.to !== pctFromIndex(index, snap.count)) return false;
trackGlide.snap = snap;
snapIndex = index;
syncSliderSemantics(snap, index);
return true;
}

function beginTrackGlide(snap, index, mode) {
var from = motionState.x;
var to = pctFromIndex(index, snap.count);
if (mode === "quick" || Math.abs(to - from) <= 0.001 || typeof knobRailEl.animate !== "function" ||
    typeof win?.requestAnimationFrame !== "function") return false;
var animationOptions = {
  duration: mode === "full" ? 150 + 190 * Math.abs(to - from) : 120 + 155 * Math.abs(to - from),
  easing: "cubic-bezier(0.25, 0, 0.28, 1)",
  fill: "both"
};
var clipTransform = (p) => "translate3d(calc(" + knobOffsetOf(p, KNOB_RADIUS) + " - 100%),0,0)";
var inverseTransform = (p) => "translate3d(calc(100% - " + knobOffsetOf(p, KNOB_RADIUS) + "),0,0)";
var layers = [
  [knobRailEl, (p) => "translate3d(" + (p * 100) + "%,0,0)"],
  [fillClipEl, clipTransform],
  [fillEl, inverseTransform],
  [starsClipEl, clipTransform],
  [starsEl, inverseTransform],
  [energyEl, (p) => "scaleX(" + fillScaleFor(p) + ") translateZ(0)"]
];
var animations = [];
try {
  for (var [element, transform] of layers) {
    animations.push(element.animate([{ transform: transform(from) }, { transform: transform(to) }], animationOptions));
  }
} catch (err) {
  for (var animation of animations) animation.cancel();
  return false;
}
stopFrames();
motionState.target = to;
motionState.v = motionState.a = 0;
trackGlide = { from: from, to: to, snap: snap, animations: animations, lastEffectsAt: -Infinity };
// Set the final styles once. The browser interpolates the transforms on the animated layers.
applyTrackPosition(to);
syncSliderSemantics(snap, index);
startFrames();
return true;
}
function stopFrames() {
if (rafId !== null && win && typeof win.cancelAnimationFrame === "function") {
win.cancelAnimationFrame(rafId);
}
rafId = null;
lastFrameMs = 0;
_frameSnap = null;
}
function stepFrame(ts) {
rafId = null;
if (destroyed) return;
if (trackGlide) {
  var glide = trackGlide;
  if (glide.animations[0].playState === "finished") {
    trackGlide = null;
    motionState.x = glide.to;
    if (!dragging) snapIndex = null;
    for (var animation of glide.animations) animation.cancel();
    syncTrackEffects(glide.snap, glide.to);
    return;
  }
  if (ts - glide.lastEffectsAt >= 1000 / 60 - 0.4) {
    motionState.x = trackGlidePosition(glide);
    syncTrackEffects(glide.snap, motionState.x);
    glide.lastEffectsAt = ts;
  }
  startFrames();
  return;
}
var snap = _frameSnap || (_frameSnap = readSeatSnapshot());
var m = ensureMotion(snap);
var mode = motionMode(win, null, doc);
var params = motionParamsForMode(mode);
var now = typeof ts === "number" && ts > 0 ? ts : nowMs();
var dt = lastFrameMs > 0 ? Math.min(0.033, Math.max(0, (now - lastFrameMs) / 1000)) : 1 / 60;
lastFrameMs = now;
var substeps = Math.max(1, Math.ceil(dt / (1 / 60)));
for (var i = 0; i < substeps; i += 1) motionStep(m, dt / substeps, params);
if (!motionSettled(m, params)) {
applyVisualPct(snap, m.x, currentShownIndex(snap));
startFrames();
} else {
m.x = clamp01(m.target);
m.v = 0;
m.a = 0;
_frameSnap = null;
if (!dragging) {
snapIndex = null;
}
applyVisualPct(snap, m.x, currentShownIndex(snap));
}
}
function startFrames() {
if (destroyed || rafId !== null) return;
if (trackGlide) {
rafId = win.requestAnimationFrame(stepFrame);
return;
}
if (motionMode(win, null, doc) === "quick") {
var qSnap = _frameSnap || readSeatSnapshot();
var qm = ensureMotion(qSnap);
qm.x = clamp01(qm.target);
qm.v = 0;
qm.a = 0;
_frameSnap = null;
if (!dragging) snapIndex = null;
applyVisualPct(qSnap, qm.x, currentShownIndex(qSnap));
return;
}
if (!_frameSnap) _frameSnap = readSeatSnapshot();
if (win && typeof win.requestAnimationFrame === "function") {
rafId = win.requestAnimationFrame(stepFrame);
} else {
var fSnap = _frameSnap || readSeatSnapshot();
var fm = ensureMotion(fSnap);
fm.x = clamp01(fm.target);
fm.v = 0;
fm.a = 0;
_frameSnap = null;
if (!dragging) snapIndex = null;
applyVisualPct(fSnap, fm.x, currentShownIndex(fSnap));
}
}
function clearMaxEffects() {
var valEl = opts.valueElement || findValueElement(_rowEl());
if (valEl) {
if (valEl.__cesGlowRaf && win && typeof win.cancelAnimationFrame === "function") {
win.cancelAnimationFrame(valEl.__cesGlowRaf);
valEl.__cesGlowRaf = null;
}
if (valEl.__cesGlowTimer) {
clearTimeout(valEl.__cesGlowTimer);
valEl.__cesGlowTimer = null;
}
if (valEl.classList && valEl.classList.contains("is-glowing")) {
valEl.classList.remove("is-glowing");
}
}
}
function triggerMaxEffects(isClaude) {
if (prefersReducedMotion(win)) return;
// "High" 文字到达最高档时的预模糊静态光斑合成层爆散 (约 0.4s 淡淡消失，零同步回流)
var valEl = opts.valueElement || findValueElement(_rowEl());
if (valEl && valEl.classList) {
var glowColor = isClaude ? "rgba(196, 181, 253, 0.9)" : "rgba(168, 85, 247, 0.9)";
if (valEl.style && typeof valEl.style.setProperty === "function") {
valEl.style.setProperty("--ces-glow-color", glowColor);
}
_restartAnimClasses(valEl, ["is-glowing"], "__cesGlowTimer", "__cesGlowRaf", 450);
}
}
/**
* 立即把目标档位写回宿主（Antigravity React Fiber 或 Seat）：
* 拖过档位边界时同步触发，无需等待 pointerup 松手。
*/
function commitAtIndex(targetIndex, reason) {
var snap = readSeatSnapshot();
if (snap.locked || snap.count <= 1) return;
var clampedIdx = Math.max(0, Math.min(snap.count - 1, targetIndex));
var item = snap.levels[clampedIdx];
if (!item) return;
var isNowMax = clampedIdx === snap.count - 1 && !isOffLevel(item.label);
var wasMax = _lastCmtIdx === snap.count - 1;
_lastCmtIdx = clampedIdx;
tracePush("commit", {
reason: reason || "drag",
index: clampedIdx,
effort: item.effort,
label: item.label
});
if (isNowMax && !wasMax) {
triggerMaxEffects(snap.isClaude);
} else if (!isNowMax && wasMax) {
clearMaxEffects();
}
if (seat && typeof seat.selectEffort === "function") {
try {
seat.selectEffort(item.raw !== undefined ? item.raw : item.effort, clampedIdx);
} catch (err) {
tracePush("commit-error", { message: String(err && err.message ? err.message : err) });
}
}
if (typeof opts.onCommit === "function") {
try {
opts.onCommit(item, clampedIdx, reason || "drag");
} catch (err) {
// 忽略外部回调异常
}
}
}
function pctAtClientX(clientX) {
var rect = _measureTrackBox(false);
if (!rect || !(rect.width > 0)) return null;
var usable = Math.max(1, rect.width - KNOB_RADIUS * 2);
var raw = (clientX - rect.left - KNOB_RADIUS) / usable;
return clamp01(raw);
}
function moveToClientX(clientX, isInitialDown) {
var snap = readSeatSnapshot();
if (snap.locked || snap.count <= 0) return;
var ptrPct = pctAtClientX(clientX);
if (ptrPct === null) ptrPct = pctFromIndex(snap.officialIndex, snap.count);
var now = nowMs();
if (lastPtrPct !== null && lastPtrMs > 0) {
var dt = (now - lastPtrMs) / 1000;
if (dt > 1e-4 && dt < 0.25) {
var instSpeed = (ptrPct - lastPtrPct) / dt;
ptrSpeed = ptrSpeed * (1 - _PS_EMA) + instSpeed * _PS_EMA;
}
} else {
ptrSpeed = 0;
}
lastPtrPct = ptrPct;
lastPtrMs = now;
var mode = motionMode(win);
var nowIndex;
var targetPct;
if (mode === "fast") {
if (isInitialDown || detentIndex < 0 || detentIndex >= snap.count) {
// 按下时若点击位置跨格，直接按最近格响应；随后的拖动按 1/3 边界迟滞棘轮触发
nowIndex = isInitialDown
? indexFromPct(ptrPct, snap.count)
: detentTargetIndex(snap.officialIndex, ptrPct, snap.count);
} else {
nowIndex = detentTargetIndex(detentIndex, ptrPct, snap.count);
}
// 仅当指针已进入 nowIndex 自身的稳定死区时才把棘轮锚点推进到 nowIndex，
// 否则保持在过渡区来源侧相邻格，防止在 [1/3, 2/3] 区间连续微移或松手时来回翻转
if (detentTargetIndex(nowIndex, ptrPct, snap.count) === nowIndex) {
detentIndex = nowIndex;
} else if (ptrPct < pctFromIndex(nowIndex, snap.count)) {
detentIndex = Math.max(0, nowIndex - 1);
} else {
detentIndex = Math.min(snap.count - 1, nowIndex + 1);
}
targetPct = ptrPct;
} else {
nowIndex = indexFromPct(ptrPct, snap.count);
targetPct = ptrPct;
}
draftPct = ptrPct;
draftIndex = nowIndex;
var m = ensureMotion(snap);
if (isInitialDown && !didDragMove) {
  var clickIdx = indexFromPct(ptrPct, snap.count);
  var clickPct = pctFromIndex(clickIdx, snap.count);
  draftIndex = clickIdx;
  snapIndex = clickIdx;
  if (mode !== "quick" && keepTrackGlide(snap, clickIdx)) return;
  cancelTrackGlide();
  if (beginTrackGlide(snap, clickIdx, mode)) return;
  m.target = clickPct;
  _frameSnap = snap;
  if (mode === "quick") {
    m.x = clickPct;
    m.v = 0;
    m.a = 0;
    stopFrames();
    applyVisualPct(snap, m.x, clickIdx);
  } else {
    applyVisualPct(snap, m.x, clickIdx);
    startFrames();
  }
  return;
}
cancelTrackGlide();
m.target = targetPct;
// ★ R1：拖动过程中仅做视觉即时跟手与档位文字/能量预览，不在途中连续触发宿主 MODEL_CHANGED 脉冲 ★
m.x = targetPct;
m.v = 0;
m.a = 0;
stopFrames();
applyVisualPct(snap, m.x, nowIndex);
}
function endDrag(clientX) {
if (!dragging) return;
if (pointerMoveFrame !== null) {
  if (typeof win?.cancelAnimationFrame === "function") win.cancelAnimationFrame(pointerMoveFrame);
  flushPointerMove();
}
var snap = readSeatSnapshot();
var ptrPct = draftPct !== null ? draftPct : pctFromIndex(snap.officialIndex, snap.count);
if (typeof clientX === "number") {
var p = pctAtClientX(clientX);
if (p !== null) ptrPct = p;
}
var mode = motionMode(win);
var finalIndex;
if (!didDragMove) {
finalIndex = indexFromPct(ptrPct, snap.count);
} else if (mode === "fast") {
var baseDetent = detentIndex >= 0 && detentIndex < snap.count ? detentIndex : snap.officialIndex;
finalIndex = detentTargetIndex(baseDetent, ptrPct, snap.count);
} else if (mode === "quick") {
finalIndex = indexFromPct(ptrPct, snap.count);
} else {
var idleS = lastPtrMs > 0 ? Math.max(0, (nowMs() - lastPtrMs) / 1000) : 1;
finalIndex = releaseIndexFor(ptrPct, ptrSpeed, idleS, snap.count);
}
var wasDrag = didDragMove;
dragging = false;
buttonDown = false;
didDragMove = false;
draftPct = null;
draftIndex = null;
detentIndex = -1;
lastPtrPct = null;
ptrSpeed = 0;
snapIndex = finalIndex;
// 仅在松手或单次点击且最终档位相对 officialIndex 真正改变时提交 1 次
if (finalIndex !== snap.officialIndex) {
commitAtIndex(finalIndex, "release");
}
var latestSnap = readSeatSnapshot();
var m = ensureMotion(latestSnap);
if (!wasDrag && mode !== "quick" && keepTrackGlide(latestSnap, finalIndex)) return;
cancelTrackGlide();
if (!wasDrag && beginTrackGlide(latestSnap, finalIndex, mode)) return;
m.target = pctFromIndex(finalIndex, latestSnap.count);
_frameSnap = latestSnap;
if (mode === "quick") {
m.x = m.target;
m.v = 0;
m.a = 0;
snapIndex = null;
stopFrames();
applyVisualPct(latestSnap, m.x, finalIndex);
} else {
if (wasDrag) {
  m.x = ptrPct;
  m.v = 0;
  m.a = 0;
}
applyVisualPct(latestSnap, m.x, finalIndex);
if (!motionSettled(m, motionParamsForMode(mode))) startFrames();
}
}
function swallowEvent(ev) {
if (!ev) return;
if (typeof ev.stopPropagation === "function") ev.stopPropagation();
}
function onPointerDown(ev) {
if (ev && typeof ev.button === "number" && ev.button !== 0) return;
var snap = readSeatSnapshot();
if (snap.locked || snap.count <= 1) return;
swallowEvent(ev);
if (typeof ev.preventDefault === "function") ev.preventDefault();
dragging = true;
buttonDown = true;
downClientX = ev && typeof ev.clientX === "number" ? ev.clientX : 0;
didDragMove = false;
// 起手时对齐当前官方档位，若起手点就在当前档位则不重复触发无意义的写入；若点在其他档位则立即切过去
_lastCmtIdx = snap.officialIndex;
detentIndex = snap.officialIndex;
snapIndex = null;
lastPtrPct = null;
_measureTrackBox(true);
try {
if (trackEl.setPointerCapture && ev.pointerId !== undefined) {
trackEl.setPointerCapture(ev.pointerId);
}
} catch (err) {
// 忽略不支持 pointerCapture 的环境
}
moveToClientX(ev.clientX, true);
}
function onPointerMove(ev) {
if (!dragging) return;
if (ev && ev.buttons === 0 && !buttonDown) return;
if (!didDragMove && ev && typeof ev.clientX === "number" && Math.abs(ev.clientX - downClientX) <= 4) {
return;
}
didDragMove = true;
swallowEvent(ev);
pendingClientX = ev.clientX;
if (pointerMoveFrame !== null) return;
if (typeof win?.requestAnimationFrame === "function") pointerMoveFrame = win.requestAnimationFrame(flushPointerMove);
else flushPointerMove();
}
function flushPointerMove() {
pointerMoveFrame = null;
if (dragging && !destroyed && Number.isFinite(pendingClientX)) moveToClientX(pendingClientX, false);
}
function onPointerUp(ev) {
if (!dragging) return;
swallowEvent(ev);
buttonDown = false;
try {
if (trackEl.releasePointerCapture && ev && ev.pointerId !== undefined) {
trackEl.releasePointerCapture(ev.pointerId);
}
} catch (err) {
// 忽略释放失败
}
endDrag(ev && typeof ev.clientX === "number" ? ev.clientX : undefined);
}
function onPointerCancel(ev) {
if (!dragging) return;
swallowEvent(ev);
buttonDown = false;
endDrag(undefined);
}
function onKeyDown(ev) {
var snap = readSeatSnapshot();
if (snap.locked || snap.count <= 1) return;
var key = ev && ev.key;
var curIdx = currentShownIndex(snap);
var nextIdx = null;
if (key === "ArrowLeft" || key === "ArrowDown") {
nextIdx = Math.max(0, curIdx - 1);
} else if (key === "ArrowRight" || key === "ArrowUp") {
nextIdx = Math.min(snap.count - 1, curIdx + 1);
} else if (key === "Home") {
nextIdx = 0;
} else if (key === "End") {
nextIdx = snap.count - 1;
} else {
return;
}
swallowEvent(ev);
if (typeof ev.preventDefault === "function") ev.preventDefault();
snapIndex = nextIdx;
cancelTrackGlide();
commitAtIndex(nextIdx, "key");
var m = ensureMotion(snap);
m.target = pctFromIndex(nextIdx, snap.count);
if (motionMode(win) === "quick") {
m.x = m.target;
m.v = 0;
m.a = 0;
snapIndex = null;
stopFrames();
applyVisualPct(readSeatSnapshot(), m.x, nextIdx);
} else {
applyVisualPct(readSeatSnapshot(), m.x, nextIdx);
startFrames();
}
}
// 阻断 click / mouseup 冒泡到外层 MenuItem，防止拖动松手时意外关闭官方菜单
function onBlockMenuClose(ev) {
swallowEvent(ev);
}
var _trkEvs = [["pointerdown", onPointerDown], ["pointermove", onPointerMove], ["pointerup", onPointerUp], ["pointercancel", onPointerCancel], ["lostpointercapture", onPointerCancel], ["click", onBlockMenuClose], ["mouseup", onBlockMenuClose]];
for (var _ei = 0; _ei < _trkEvs.length; _ei += 1) trackEl.addEventListener(_trkEvs[_ei][0], _trkEvs[_ei][1]);
rootEl.addEventListener("keydown", onKeyDown);
function syncFromExternal() {
if (destroyed || dragging) return;
var snap = readSeatSnapshot();
var m = ensureMotion(snap);
var targetIdx = snap.officialIndex;
var targetPct = pctFromIndex(targetIdx, snap.count);
var mode = motionMode(win, null, doc);
if (mode !== "quick" && keepTrackGlide(snap, targetIdx)) return;
cancelTrackGlide();
m.target = targetPct;
snapIndex = targetIdx;
if (!snap.locked && beginTrackGlide(snap, targetIdx, mode)) return;
if (
snap.locked ||
mode === "quick" ||
motionSettled(m, motionParamsForMode(mode))
) {
m.x = targetPct;
m.v = 0;
m.a = 0;
snapIndex = null;
stopFrames();
applyVisualPct(snap, m.x, targetIdx);
} else {
_frameSnap = snap;
applyVisualPct(snap, m.x, targetIdx);
startFrames();
}
}
var offSeat =
seat && typeof seat.subscribe === "function"
? seat.subscribe(function () {
syncFromExternal();
})
: function () {};
var offSettings = onSettingsChange(function () {
var snap = readSeatSnapshot();
var m = ensureMotion(snap);
if (trackGlide && motionMode(win, null, doc) !== "quick") {
  syncTrackEffects(snap, trackGlidePosition(trackGlide));
} else {
  if (trackGlide) {
    cancelTrackGlide();
    m.x = m.target;
    stopFrames();
  }
  applyVisualPct(snap, m.x, currentShownIndex(snap));
}
}, win);
// 首次同步渲染
var initSnap = readSeatSnapshot();
var initMotion = ensureMotion(initSnap);
initMotion.x = pctFromIndex(initSnap.officialIndex, initSnap.count);
initMotion.target = initMotion.x;
applyVisualPct(initSnap, initMotion.x, initSnap.officialIndex);
return {
unmount: function () {
destroyed = true;
if (pointerMoveFrame !== null) win?.cancelAnimationFrame?.(pointerMoveFrame);
pointerMoveFrame = null;
stopFrames();
cancelTrackGlide();
claudeRenderer.destroy();
if (trackResizeObs) {
try { trackResizeObs.disconnect(); } catch (e) {}
trackResizeObs = null;
}
if (doc && typeof doc.removeEventListener === "function") {
doc.removeEventListener("visibilitychange", onVisChange);
}
win?.removeEventListener?.("blur", onVisChange);
win?.removeEventListener?.("focus", onVisChange);
win?.removeEventListener?.("ag-prism-lite-motion-change", onVisChange);
clearMaxEffects();
var valEl = opts.valueElement || findValueElement(_rowEl());
if (valEl) {
if (valEl.__cesRiseRaf && win && typeof win.cancelAnimationFrame === "function") {
win.cancelAnimationFrame(valEl.__cesRiseRaf);
valEl.__cesRiseRaf = null;
}
if (valEl.__cesRiseTimer) {
clearTimeout(valEl.__cesRiseTimer);
valEl.__cesRiseTimer = null;
}
delete valEl.__cesLastLabel;
}
if (typeof offSeat === "function") offSeat();
if (typeof offSettings === "function") offSettings();
for (var _ri = 0; _ri < _trkEvs.length; _ri += 1) trackEl.removeEventListener(_trkEvs[_ri][0], _trkEvs[_ri][1]);
rootEl.removeEventListener("keydown", onKeyDown);
if (rootEl.parentNode === container) {
container.removeChild(rootEl);
}
},
refresh: function () {
syncFromExternal();
}
};
}
// ── 通用菜单观察器（兼容预置「推理等级」行的 DOM 结构与独立预览页） ────────────
function installMenuObserver(options) {
var opts = options || {};
var doc = opts.document || (typeof document !== "undefined" ? document : null);
var win = opts.window || (doc && doc.defaultView) || (typeof window !== "undefined" ? window : globalRoot);
var onChange = typeof opts.onChange === "function" ? opts.onChange : function () {};
if (!doc || !doc.body) {
return { stop: function () {}, rescan: function () {}, getCurrent: function () { return null; } };
}
var current = null;
var observer = null;
function detach() {
if (!current) return;
var prev = current;
current = null;
try {
if (prev.container && prev.container.parentNode) {
prev.container.parentNode.removeChild(prev.container);
}
if (prev.row && prev.previousStyle) {
prev.row.style.height = prev.previousStyle.height;
prev.row.style.flexWrap = prev.previousStyle.flexWrap;
prev.row.style.paddingTop = prev.previousStyle.paddingTop;
prev.row.style.paddingBottom = prev.previousStyle.paddingBottom;
}
} catch (err) {
// 忽略清理异常
}
onChange(null);
}
function scan() {
// 若页面存在 Antigravity 原生模型面板，交由 installAntigravityObserver 接管
if (findAntigravityPanel(doc) || findAntigravityTrigger(doc)) return;
var row = findInferenceRow(doc);
if (!row) {
if (current) detach();
return;
}
if (current && current.row === row && current.container && row.contains(current.container)) {
return;
}
if (current) detach();
var previousStyle = {
height: row.style.height || "",
flexWrap: row.style.flexWrap || "",
paddingTop: row.style.paddingTop || "",
paddingBottom: row.style.paddingBottom || ""
};
row.setAttribute("data-ag-lite-ces-effort-row", "true");
row.style.height = "auto";
row.style.flexWrap = "wrap";
row.style.paddingTop = "8px";
row.style.paddingBottom = "8px";
var valEl = findValueElement(row);
var host = doc.createElement("div");
host.className = "ces-inline";
host.setAttribute("data-ag-lite-ces-part", "host");
row.appendChild(host);
current = {
row: row,
container: host,
value: valEl ? (valEl.textContent || "").trim() : "",
previousStyle: previousStyle
};
onChange(current);
}
scan();
var MO = opts.MutationObserver || (win && win.MutationObserver) || (typeof MutationObserver === "function" ? MutationObserver : null);
if (typeof MO === "function") {
observer = new MO(function () {
scan();
});
observer.observe(doc.body, { childList: true, subtree: true });
}
return {
stop: function () {
if (observer) {
observer.disconnect();
observer = null;
}
detach();
},
rescan: scan,
getCurrent: function () {
return current;
}
};
}
// ── Antigravity 原生模型选择器深度桥接器 ───────────────────────────────────
function installAntigravityObserver(options) {
var opts = options || {};
var doc = opts.document || (typeof document !== "undefined" ? document : null);
var win = opts.window || (doc && doc.defaultView) || (typeof window !== "undefined" ? window : globalRoot);
if (!doc || !doc.body) {
return { stop: function () {}, rescan: function () {} };
}
installStyles(doc);
// 记录每个基础模型在当前会话最后选定的推理档位（默认跟随 selectedModel 或 medium）
var _effMap = new Map();
var claudeCache = createClaudeWorkerCache();
var activeMount = null;
var activePanel = null;
var activeSection = null;
var activeRow = null;
var activeValueEl = null;
var activeHostEl = null;
var _seatLs = new Set();
var activeBaseOverride = null;
var _actOptOvr = null;
var _orchPlanOvr = null;
var _lastHostLbl = "";
var _boundSubs = new Set();
var _hiddenL3 = new Map();
var _hiddenEffSubs = new Map();
var observer = null;
var _intMut = false;
function _setTxt(el, s) {
var txt = String(s == null ? "" : s);
if (!el || el.textContent === txt) return;
var tNodes = [], cn = el.childNodes;
if (cn && cn.length) {
for (var i = 0; i < cn.length; i += 1) {
if (cn[i] && cn[i].nodeType === 3) tNodes.push(cn[i]);
}
} else if (el.firstChild && el.firstChild.nodeType === 3) {
tNodes.push(el.firstChild);
}
if (tNodes.length === 1) {
tNodes[0].nodeValue = txt;
return;
}
if (tNodes.length >= 2) {
if (txt === "") {
for (var k = 0; k < tNodes.length; k += 1) if (tNodes[k].nodeValue !== "") tNodes[k].nodeValue = "";
return;
}
var last = tNodes.length - 1;
if (txt.charAt(0) === " " && /^\s*$/.test(tNodes[0].nodeValue || "")) {
if (tNodes[0].nodeValue !== " ") tNodes[0].nodeValue = " ";
for (var m = 1; m < last; m += 1) if (tNodes[m].nodeValue !== "") tNodes[m].nodeValue = "";
if (tNodes[last].nodeValue !== txt.slice(1)) tNodes[last].nodeValue = txt.slice(1);
} else {
for (var n = 0; n < last; n += 1) if (tNodes[n].nodeValue !== "") tNodes[n].nodeValue = "";
if (tNodes[last].nodeValue !== txt) tNodes[last].nodeValue = txt;
}
return;
}
if (!txt) {
if ((!cn || !cn.length) && (!el.children || !el.children.length)) el.textContent = "";
return;
}
var d = el.ownerDocument || doc;
if (d && typeof d.createTextNode === "function" && typeof el.appendChild === "function") {
el.appendChild(d.createTextNode(txt));
} else if (!el.children || !el.children.length) {
el.textContent = txt;
}
}
function _setEffTxt(el, s) {
if (!el) return;
var txt = String(s == null ? "" : s), cur = el.textContent || "";
if (!txt.trim()) {
el.__cesLastText = txt;
if (cur !== txt) _setTxt(el, txt);
return;
}
var ka = _normEffTxt(cur), kb = _normEffTxt(txt);
if (cur.trim() && ((ka && kb && ka === kb) || (el.__cesLastText === txt && !(ka && kb && ka !== kb)))) {
el.__cesLastText = txt;
return;
}
el.__cesLastText = txt;
_setTxt(el, txt);
}
var _cachedProf = null;
var _cachedProfAt = 0;
function _invProfCache() { _cachedProf = null; _cachedProfAt = 0; }
function notifySeatListeners(profile) {
_cachedProf = profile || null;
_cachedProfAt = profile ? Date.now() : 0;
_seatLs.forEach(function (fn) {
try {
fn();
} catch (err) {
// 忽略订阅者异常
}
});
}
function _withMut(fn) {
_intMut = true;
try { return fn(); }
finally {
if (observer && typeof observer.takeRecords === "function") { try { observer.takeRecords(); } catch (e) {} }
_intMut = false;
}
}
function _hasValidCtx(c) {
return Boolean(c && ((c.effortIndex && c.effortIndex.size > 0) || (c.orchPlanners && c.orchPlanners.length > 0)));
}
function _setReady() {}
function readLiveContext(panel) {
var panelContext = panel && _rdAgFiber(panel);
if (panelContext) return panelContext;
var trigger = findAntigravityTrigger(doc);
return trigger ? _rdAgFiber(trigger) : null;
}
function getLiveContext() {
return readLiveContext(findAntigravityPanel(doc));
}
function getActiveProfile(ctx) {
if (!ctx) return null;
var target = _actOptOvr || activeBaseOverride || ctx.selectedModel;
return resolveModelEffortProfile(ctx, target, _effMap, _orchPlanOvr);
}
/**
* 立即同步更新：
* 1. 底部 Composer 折叠触发按钮的模型名与档位颜色
* 2. 展开菜单中每一行模型右侧的档位文字与颜色、以及选中态高亮
*/
function syncComposerModel(ctx, profile) {
if (!profile.locked && !profile.isOrchestrator && profile.baseName && profile.currentEffort) {
_effMap.set(profile.baseName, profile.currentEffort);
}
var count = profile.levels.length;
var idx = profile.currentIndex;
var isMax = !profile.locked && count > 1 && idx === count - 1 && !isOffLevel(profile.currentLabel);
// 1. 同步底部折叠按钮 (button[data-testid="model-selector-trigger"])
var triggerBtn = findAntigravityTrigger(doc);
if (triggerBtn) {
if (profile.isOrchestrator && profile.orchestratorTunable) {
var pb = profile.isClaude ? "claude" : "gemini";
if (triggerBtn.getAttribute("data-ag-lite-ces-orch-b") !== pb) triggerBtn.setAttribute("data-ag-lite-ces-orch-b", pb);
} else triggerBtn.removeAttribute("data-ag-lite-ces-orch-b");
}
if (triggerBtn && !profile.isOrchestrator) {
var outerSpan = triggerBtn.querySelector("span.min-w-0");
if (outerSpan) {
var effortSpan = outerSpan.querySelector("span.opacity-70, [data-ag-lite-ces-part='trigger-effort']");
var firstNode = outerSpan.firstChild;
var expBase = "", expEff = "", hasExp = false;
if (!profile.locked && profile.baseName) {
expBase = profile.baseName;
expEff = " " + profile.currentLabel;
hasExp = true;
} else if (profile.locked) {
var lp = profile.modelOption && parseModelLabel(profile.modelOption.label);
expBase = lp ? lp.base : (profile.modelOption && profile.modelOption.label) || profile.baseName || "";
expEff = lp ? " " + lp.effortLabel : "";
hasExp = true;
}
if (hasExp) {
var selMatch = !_actOptOvr && !activeBaseOverride && ctx.selectedModel &&
(((!expBase || (firstNode && firstNode.nodeType === 3 && firstNode.nodeValue.trim() === expBase.trim())) &&
(!effortSpan || _sameEffTxt(effortSpan.textContent, expEff))) ||
String(outerSpan.textContent || "").replace(/\s+/g, " ").trim() === (expBase + expEff).replace(/\s+/g, " ").trim());
if (selMatch) {
if (effortSpan) effortSpan.__cesLastText = expEff;
} else {
if (expBase && firstNode && firstNode.nodeType === 3 && firstNode.nodeValue !== expBase) {
firstNode.nodeValue = expBase;
}
if (effortSpan) _setEffTxt(effortSpan, expEff);
}
}
}
}
var trigLbl = profile.locked ? (profile.modelOption && parseModelLabel(profile.modelOption.label) ? profile.currentLabel : "") : profile.currentLabel;
syncTriggerColor(doc, trigLbl, idx, count, isMax, false, Boolean(profile.isClaude), triggerBtn);
}
function _sa(el, k, v) {
if (el && el.getAttribute(k) !== v) el.setAttribute(k, v);
}
function _mkSel(el, on) {
if (!el) return;
_sa(el, "data-ag-lite-ces-model-selected", on ? "true" : "false");
el.classList.toggle("text-foreground", on);
el.classList.toggle("text-secondary-foreground", !on);
}
function syncPanelMode(panel, profile) {
if (!panel) return;
var tunable = profile.isOrchestrator && profile.orchestratorTunable && !profile.locked;
if (tunable) _sa(panel, "data-ag-lite-ces-orch-tunable", "true");
else panel.removeAttribute("data-ag-lite-ces-orch-tunable");
if (tunable || (!profile.isOrchestrator && panel.getAttribute("data-ag-lite-cs-orch-active") === "1")) {
panel.removeAttribute("data-ag-lite-cs-orch-active");
_sa(activeRow, "data-row-hidden", "false");
_sa(activeRow, "aria-hidden", "false");
var ob = panel.querySelector('[data-testid="ag-lite-orchestrator-effort-bar"]');
_sa(ob, "data-row-hidden", "true");
_sa(ob, "aria-hidden", "true");
}
}
function _syncAgDom(ctx, profile, panel = findAntigravityPanel(doc)) {
_invProfCache();
if (!ctx || !profile) return;
syncComposerModel(ctx, profile);
if (!panel) return;
syncPanelMode(panel, profile);
var orchRows = panel.querySelectorAll('[data-testid="model-selector-orchestrator"]');
for (var oi = 0; oi < orchRows.length; oi += 1) {
var oRow = orchRows[oi], oMenuItem = oRow.closest ? (oRow.closest('[role^="menuitem"]') || oRow) : oRow;
_mkSel(oMenuItem, Boolean(profile.isOrchestrator));
if (oMenuItem !== oRow) _sa(oRow, "data-ag-lite-ces-model-selected", profile.isOrchestrator ? "true" : "false");
}
var groupSpans = panel.querySelectorAll('[data-testid="model-selector-effort-group"]');
for (var i = 0; i < groupSpans.length; i += 1) {
var gSpan = groupSpans[i], base = gSpan.getAttribute("data-model-base") || (gSpan.textContent || "").trim();
var rowProf = resolveModelEffortProfile(ctx, base, _effMap);
if (!rowProf) continue;
var sel = !profile.isOrchestrator && profile.baseName === base;
var gMenuItem = gSpan.closest('[role="menuitem"]');
_mkSel(gMenuItem, sel);
if (gMenuItem) _sa(gMenuItem, "data-ag-lite-ces-eff-row", "1");
var sib = gSpan.nextElementSibling;
if (sib && sib.tagName === "SPAN") {
var dE = sel ? profile.currentLabel : rowProf.currentLabel, dI = sel ? profile.currentIndex : rowProf.currentIndex, dC = rowProf.levels.length;
_setEffTxt(sib, dE);
var rc = valueColorFor(dE, dI, dC, dC > 1 && dI === dC - 1, false) || "";
if (sib.style.color !== rc) sib.style.color = rc;
if (sib.style.opacity !== (rc ? "1" : "")) sib.style.opacity = rc ? "1" : "";
if (sib.style.fontWeight !== (rc ? "600" : "")) sib.style.fontWeight = rc ? "600" : "";
}
}
var singleItems = panel.querySelectorAll('[data-testid="model-selector-item"]');
for (var j = 0; j < singleItems.length; j += 1) {
var sItem = singleItems[j];
var sLabel = sItem.getAttribute("data-model-label") || (sItem.textContent || "").trim();
_mkSel(sItem, !profile.isOrchestrator && ((profile.modelOption && profile.modelOption.label === sLabel) || profile.baseName === sLabel));
}
}
function presentModelChange(ctx, profile, row) {
if (!profile) { schedScan(true); return; }
_withMut(function () {
syncComposerModel(ctx, profile);
syncPanelMode(activePanel, profile);
if (row && activePanel?.contains(row)) {
var previous = activePanel.querySelector('[data-ag-lite-ces-model-selected="true"]');
if (previous && previous !== row) _mkSel(previous, false);
_mkSel(row, true);
}
notifySeatListeners(profile);
});
// Full row decoration and portal discovery can wait until the selection has painted.
schedScan(true);
}
function _curProf() {
  var now = Date.now();
  if (_cachedProf && now - _cachedProfAt < 48) return _cachedProf;
  _cachedProf = getActiveProfile(getLiveContext());
  _cachedProfAt = now;
  return _cachedProf;
}
var agSeatAdapter = {
get effortLevels() { var p = _curProf(); return p ? p.levels : []; },
get currentEffort() { var p = _curProf(); return p ? p.currentEffort : ""; },
get locked() { var p = _curProf(); return p ? p.locked : true; },
get baseName() { var p = _curProf(); return p ? p.baseName : ""; },
get isClaude() { var p = _curProf(); return p ? Boolean(p.isClaude) : false; },
get theme() { var p = _curProf(); return p ? (p.theme || "codex") : "codex"; },
selectEffort: function (levelItem) {
_invProfCache();
var ctx = getLiveContext();
if (!ctx || !levelItem) return;
var targetOpt = levelItem.modelOption || (levelItem.raw && levelItem.raw.modelOption);
if (!targetOpt) return;
var curProf = getActiveProfile(ctx);
if (curProf && curProf.isOrchestrator && curProf.orchestratorTunable) {
_orchPlanOvr = targetOpt;
_commitAgOpt(ctx, targetOpt, true);
_withMut(function () { var np = resolveModelEffortProfile(ctx, _actOptOvr || ctx.selectedModel, _effMap, targetOpt); _syncAgDom(ctx, np); _sySubs(activePanel, ctx, np); notifySeatListeners(); });
return;
}
var parsed = parseModelLabel(targetOpt.label);
if (parsed) {
_effMap.set(parsed.base, parsed.effort);
activeBaseOverride = parsed.base;
}
_actOptOvr = targetOpt;
_lastHostLbl = (ctx.selectedModel && ctx.selectedModel.label) || "";
_orchPlanOvr = null;
_commitAgOpt(ctx, targetOpt);
_withMut(function () {
_syncAgDom(ctx, resolveModelEffortProfile(ctx, targetOpt, _effMap));
});
},
subscribe: function (fn) {
_seatLs.add(fn);
return function () {
_seatLs.delete(fn);
};
}
};
function _stp(ev) { ev.stopPropagation(); if (typeof ev.stopImmediatePropagation === "function") ev.stopImmediatePropagation(); }
function _okOpt(o) { return Boolean(o && !o.disabled && !o.isCustom && o.label); }
function _canCm(c) { return Boolean(c && (typeof c.setModelConfigByLabelForConversation === "function" || typeof c.unwrappedSetSelectedModel === "function" || typeof c.setCurrentModelConfigByLabel === "function")); }
function _hasOrch(c) { return Boolean(c && c.orchPick && typeof c.orchPick.select === "function" && Array.isArray(c.orchPlanners) && c.orchPlanners.length); }
function _fOrch(c) {
if (!c) return null;
if (_okOpt(c.selectedModel) && _isOrch(c.selectedModel)) return c.selectedModel;
var os = Array.isArray(c.modelOptions) ? c.modelOptions : [], f = null, dp = c.orchDef && parseModelLabel(c.orchDef.label), dt = dp ? (_slug(dp.base).split("-").pop() || "") : "";
for (var i = 0; i < os.length; i += 1) {
var o = os[i];
if (!_okOpt(o) || !_isOrch(o)) continue;
if (!f) f = o;
if (dt && _slug(o.label).indexOf(dt) !== -1) return o;
}
return f;
}
function _isDis(t, it) {
if (!t || typeof t.closest !== "function") return true;
if (t.closest('[aria-disabled="true"],[disabled]')) return true;
var d = t.closest("[data-disabled]");
return Boolean((d && d.getAttribute("data-disabled") !== "false") || (it && it.disabled));
}
function modelActionForGesture(resolve) {
  var previous = null;
  return function (event) {
    var type = event.type;
    var time = event.timeStamp;
    var continueGesture = type !== "pointerdown" && type !== "pointerup" && !(type === "click" && event.detail === 0) &&
      previous && previous.target === event.target && type !== previous.type &&
      time >= previous.time && time - previous.time < 250;
    var action = continueGesture ? previous.action : resolve(event.target);
    previous = type === "click" ? null : { target: event.target, type: type, time: time, action: action };
    return action;
  };
}
function _mPlan(it, c) {
if (!it || !_hasOrch(c)) return null;
var g = it.querySelector && it.querySelector('[data-testid="model-selector-effort-group"]');
var raw = (g && (g.getAttribute("data-model-base") || g.textContent)) || it.getAttribute("data-model-label") || it.getAttribute("data-model-base") || it.textContent || "";
var cl = String(raw).replace(/\b(?:new|notice|beta|preview|recommended|default)\b|默认|自动/gi, " ").replace(/\s+/g, " ").trim();
if (_isOrch(cl)) return null;
if (!cl) {
if (!/^(?:default|auto|默认|自动)\b/i.test(String(raw).trim())) return null;
var d = c.orchDef || c.orchPlanners[0];
return _okOpt(d) ? { opt: d, base: (parseModelLabel(d.label) || {}).base || d.label, fam: true } : null;
}
var ps = c.orchPlanners, es = _slug(cl), bp = parseModelLabel(cl), bc = bp ? bp.base : cl.replace(/\s+(?:off|minimal|low|medium|high|xhigh|extra|max)\s*$/i, "").trim(), bs = _slug(bc);
var mb = "", bl = 0, fb = null, i, p, ep;
for (i = 0; i < ps.length; i += 1) {
p = ps[i];
if (!_okOpt(p)) continue;
ep = parseModelLabel(p.label);
var ob = ep ? ep.base : p.label;
if (p.label === cl || _slug(p.label) === es) return { opt: p, base: ob, fam: false };
var os = _slug(ob);
if (os && (os === bs || (os.length > bl && (es === os || es.indexOf(os) !== -1)))) { bl = os === bs ? 999 : os.length; mb = ob; fb = p; }
}
if (!mb) return null;
var by = _luEff(c.orchIdx instanceof Map && c.orchIdx.size ? c.orchIdx : c.effortIndex, mb);
if (by && by.size) {
var ok = function (k) { return k && by.has(k) && _okOpt(by.get(k)); }, cur = getActiveProfile(c), dp2 = c.orchDef && parseModelLabel(c.orchDef.label), ek = "";
if (bp && ok(bp.effort)) ek = bp.effort;
else if (cur && cur.isOrchestrator && ok(cur.currentEffort)) ek = cur.currentEffort;
else if (dp2 && _slug(dp2.base) === _slug(mb) && ok(dp2.effort)) ek = dp2.effort;
else if (ok("medium")) ek = "medium";
for (i = 0; !ek && i < AG_EFFORT_ORDER.length; i += 1) if (ok(AG_EFFORT_ORDER[i])) ek = AG_EFFORT_ORDER[i];
p = ek ? by.get(ek) : fb;
return _okOpt(p) ? { opt: p, base: mb, fam: true } : null;
}
return _okOpt(fb) ? { opt: fb, base: mb, fam: true } : null;
}
var _SUB_BOX = '[role="menu"],[role="listbox"],[data-testid="context-menu-submenu-popup"],.agy-overlay,[data-side]';
var _SUB_IT = '[role^="menuitem"],[role="option"],.agy-overlay-item';
var _L3_RE = /^(?:off|minimal|low|medium|high|xhigh|extra(?:\s*high)?|very\s*high|max)(?:\s+thinking)?$|^(?:关闭|关|极低|最低|最小|低|中|中等|高|超高|极高|特高|最高|最大)(?:思考|推理|强度)?$/i;
function _subIts(m) {
if (!m || !m.querySelectorAll) return [];
var raw = m.querySelectorAll(_SUB_IT);
if (!raw.length) raw = m.querySelectorAll("button,[tabindex]");
var out = [], i, j, el;
for (i = 0; i < raw.length; i += 1) {
el = raw[i];
if (!el || (el.closest && el.closest(".ces-ag-section")) || !String(el.textContent || "").trim()) continue;
for (j = 0; j < out.length; j += 1) if (out[j].contains && out[j].contains(el)) { el = null; break; }
if (el) out.push(el);
}
return out;
}
function _badBox(m) {
return !m || !activePanel || m === activePanel || Boolean(m.contains && m.contains(activePanel)) || Boolean(m.querySelector && m.querySelector('[data-testid="model-selector-panel"],[data-testid="model-selector-orchestrator"],.ces-ag-section'));
}
function _isSub(m, c) {
if (_badBox(m) || !_hasOrch(c)) return false;
var its = _subIts(m), n = 0, i;
for (i = 0; i < its.length; i += 1) if (_mPlan(its[i], c)) n += 1;
return n >= 1 && n * 2 >= its.length;
}
function _isL3(m) {
if (_badBox(m)) return false;
var its = _subIts(m), i;
if (its.length < 2 || its.length > 7) return false;
for (i = 0; i < its.length; i += 1) if (!_L3_RE.test(String(its[i].textContent || "").replace(/[✓✔•·]/g, " ").replace(/\s+/g, " ").trim())) return false;
return true;
}
function _isEffSub(m) {
if (_badBox(m)) return false;
return Boolean(m.querySelector && m.querySelector('[data-testid="model-selector-effort-option"]'));
}
function _wrapOv(m) {
var o = (m.closest && m.closest('.agy-overlay,[data-radix-popper-content-wrapper],[role="presentation"],[data-side]')) || (m.parentElement && m.parentElement !== doc.body ? m.parentElement : null);
if (!o || o === activePanel || (o.contains && o.contains(activePanel)) || (o.querySelector && o.querySelector('[data-testid="model-selector-panel"]'))) return null;
if ((o.getAttribute && o.getAttribute("data-ag-lite-cs-orch-l2") === "1") || (o.querySelector && o.querySelector('[data-ag-lite-cs-orch-l2="1"]'))) return null;
var hasL2 = false;
_boundSubs.forEach(function (b) { if (b && (b === o || (o.contains && o.contains(b)))) hasL2 = true; });
return hasL2 ? null : o;
}
function _ubSub(m) { if (m) { try { if (typeof m.__cesSubUb === "function") m.__cesSubUb(); } catch (e) {} _boundSubs.delete(m); } }
function _clrL3(ov, m) {
try { m && m.removeAttribute("data-ag-lite-cs-orch-l3"); if (ov && ov !== m) ov.removeAttribute("data-ag-lite-cs-orch-l3"); } catch (e) {}
_hiddenL3.delete(m);
}
function _clrEffSub(ov, m) {
try { m && m.removeAttribute("data-ag-lite-ces-hide-effort-sub"); if (ov && ov !== m) ov.removeAttribute("data-ag-lite-ces-hide-effort-sub"); } catch (e) {}
_hiddenEffSubs.delete(m);
}
function _markOrchTail(row) {
if (!row || !row.children || row.children.length <= 1) return;
var tail = row.children[row.children.length - 1];
if (!tail || tail.tagName !== "SPAN") return;
var ch = tail.children;
if (ch && ch.length === 1 && String(ch[0].tagName || "").toLowerCase() === "svg" && !(ch[0].classList && ch[0].classList.contains("lucide-check"))) {
if (tail.getAttribute("data-ag-lite-ces-orch-tail") !== "1") tail.setAttribute("data-ag-lite-ces-orch-tail", "1");
}
}
function _sySubDom(m, c, p) {
if (!m || !c || !p) return;
var its = _subIts(m), i, h, v;
for (i = 0; i < its.length; i += 1) {
h = _mPlan(its[i], c);
if (!h) continue;
if (its[i].getAttribute("data-ag-lite-ces-orch-row") !== "1") its[i].setAttribute("data-ag-lite-ces-orch-row", "1");
_markOrchTail(its[i]);
v = p.isOrchestrator && p.baseName && _slug(p.baseName) === _slug(h.base) ? "true" : "false";
if (its[i].getAttribute("data-ag-lite-ces-model-selected") !== v) its[i].setAttribute("data-ag-lite-ces-model-selected", v);
}
}
function _bdSub(m) {
if (!m || m.__cesSubBd) return;
m.__cesSubBd = true;
var ov = _wrapOv(m);
try {
m.setAttribute("data-ag-lite-cs-model-submenu", "1");
m.setAttribute("data-ag-lite-cs-orch-l2", "1");
if (ov && ov !== m) {
ov.setAttribute("data-ag-lite-cs-model-submenu", "1");
if (ov.getAttribute && ov.getAttribute("data-ag-lite-cs-orch-l3") === "1") ov.removeAttribute("data-ag-lite-cs-orch-l3");
}
} catch (e) {}
function rAct(t) {
if (!t || typeof t.closest !== "function" || t.closest('button[aria-label="Edit Model"],a[href]')) return null;
var it = t.closest(_SUB_IT);
if (!it || !m.contains(it)) it = t.closest("button,[tabindex]");
if (!it || !m.contains(it) || _isDis(t, it)) return null;
var c = readLiveContext(activePanel) || _rdAgFiber(m), h = _mPlan(it, c);
if (!h || !h.opt) return null;
var cur = getActiveProfile(c), need = !cur || !cur.isOrchestrator, oo = need ? _fOrch(c) : (_actOptOvr || c.selectedModel || _fOrch(c));
if (need && (!_canCm(c) || !oo)) return null;
if (!need && cur && cur.baseName && _slug(cur.baseName) === _slug(h.base) && (h.fam || (cur.modelOption && cur.modelOption.value === h.opt.value))) return null;
return { ctx: c, oo: oo, po: h.opt, need: need };
}
var readAction = modelActionForGesture(rAct);
function onUp(ev) { if (readAction(ev)) _stp(ev); }
function onMd(ev) { if (readAction(ev)) { ev.preventDefault(); _stp(ev); } }
function onCk(ev) {
var a = readAction(ev);
if (!a || (a.need && !_commitAgOpt(a.ctx, a.oo, false)) || !_commitAgOpt(a.ctx, a.po, true)) return;
ev.preventDefault(); _stp(ev);
activeBaseOverride = null; _actOptOvr = a.oo; _lastHostLbl = (a.ctx.selectedModel && a.ctx.selectedModel.label) || ""; _orchPlanOvr = a.po;
presentModelChange(a.ctx, resolveModelEffortProfile(a.ctx, a.oo, _effMap, a.po));
}
var evs = [["pointerdown", onUp], ["mousedown", onMd], ["pointerup", onUp], ["mouseup", onUp], ["click", onCk]], i;
for (i = 0; i < evs.length; i += 1) m.addEventListener(evs[i][0], evs[i][1], true);
m.__cesSubUb = function () {
for (var u = 0; u < evs.length; u += 1) m.removeEventListener(evs[u][0], evs[u][1], true);
try {
m.removeAttribute("data-ag-lite-cs-model-submenu"); m.removeAttribute("data-ag-lite-cs-orch-l2");
if (ov && ov !== m) ov.removeAttribute("data-ag-lite-cs-model-submenu");
var rs = m.querySelectorAll ? m.querySelectorAll("[data-ag-lite-ces-orch-row]") : [];
for (var r = 0; r < rs.length; r += 1) { rs[r].removeAttribute("data-ag-lite-ces-orch-row"); rs[r].removeAttribute("data-ag-lite-ces-model-selected"); }
} catch (e) {}
delete m.__cesSubUb; delete m.__cesSubBd;
};
_boundSubs.add(m);
}
function _sySubs(panel, c, p) {
_boundSubs.forEach(function (m) { if (!m || m.isConnected === false || !panel || !_isSub(m, c)) _ubSub(m); });
_hiddenL3.forEach(function (ov, m) { if (!m || m.isConnected === false || !panel || !_isL3(m)) _clrL3(ov, m); });
_hiddenEffSubs.forEach(function (ov, m) { if (!m || m.isConnected === false || !panel || !_isEffSub(m)) _clrEffSub(ov, m); });
if (!panel) return;
var seen = new Set(), cands = [], i, j;
var effortOption = '[data-testid="model-selector-effort-option"]';
var portalNodes = doc.querySelectorAll(_SUB_BOX + "," + _SUB_IT + "," + effortOption);
function addCandidate(box) {
  if (!box || seen.has(box)) return;
  seen.add(box);
  cands.push(box);
}
for (var node of portalNodes) {
  if (node.matches(_SUB_BOX)) addCandidate(node);
}
for (var node of portalNodes) {
  if (node.matches(_SUB_IT) && !_badBox(node.parentElement)) addCandidate(node.parentElement);
}
for (var node of portalNodes) {
  if (node.matches(effortOption)) {
    var box = node.closest('[role="menu"],div[data-side],.agy-overlay');
    if (!_badBox(box)) addCandidate(box);
  }
}
if (_hasOrch(c)) {
var l2 = cands.filter(function (x) { return _isSub(x, c); });
for (i = 0; i < l2.length; i += 1) {
for (j = 0; j < l2.length; j += 1) if (i !== j && l2[i].contains && l2[i].contains(l2[j])) { l2[i] = null; break; }
if (l2[i]) { _bdSub(l2[i]); _sySubDom(l2[i], c, p); }
}
}
for (i = 0; i < cands.length; i += 1) {
var m3 = cands[i], inL2 = false;
if (_boundSubs.has(m3)) continue;
if (_isEffSub(m3)) {
var ovEff = _wrapOv(m3);
try {
if (m3.getAttribute("data-ag-lite-ces-hide-effort-sub") !== "1") m3.setAttribute("data-ag-lite-ces-hide-effort-sub", "1");
if (ovEff && ovEff !== m3 && ovEff.getAttribute("data-ag-lite-ces-hide-effort-sub") !== "1") ovEff.setAttribute("data-ag-lite-ces-hide-effort-sub", "1");
} catch (e) {}
_hiddenEffSubs.set(m3, ovEff);
continue;
}
if (!_isL3(m3)) continue;
_boundSubs.forEach(function (b) { if (b === m3 || (b.contains && b.contains(m3)) || (m3.contains && m3.contains(b))) inL2 = true; });
if (inL2) continue;
var ov3 = _wrapOv(m3);
try {
if (m3.getAttribute("data-ag-lite-cs-orch-l3") !== "1") m3.setAttribute("data-ag-lite-cs-orch-l3", "1");
if (ov3 && ov3 !== m3 && ov3.getAttribute("data-ag-lite-cs-orch-l3") !== "1") ov3.setAttribute("data-ag-lite-cs-orch-l3", "1");
} catch (e) {}
_hiddenL3.set(m3, ov3);
}
}
function _bindPnl(panel) {
if (!panel || panel.__cesAgBound) return;
panel.__cesAgBound = true;
function resolveKeepOpenAction(target) {
if (!target || typeof target.closest !== "function" || target.closest('.ces-ag-section,.ces-set,button[aria-label="Edit Model"]')) return null;
var menuItem = target.closest('[role^="menuitem"]');
if (_isDis(target, menuItem)) return null;
var oe = target.closest('[data-testid="model-selector-orchestrator"]') || (menuItem && menuItem.querySelector && menuItem.querySelector('[data-testid="model-selector-orchestrator"]'));
if (!oe && menuItem && panel.contains(menuItem) && !menuItem.querySelector('[data-testid="model-selector-effort-group"],[data-testid="model-selector-item"]') && _isOrch(menuItem.textContent)) oe = menuItem;
if (oe && panel.contains(oe)) {
var oc = readLiveContext(panel);
if (!_canCm(oc)) return null;
var oCur = getActiveProfile(oc);
if (oCur && oCur.isOrchestrator) return null;
var oo = _fOrch(oc);
return oo ? { ctx: oc, base: null, targetOption: oo, profile: resolveModelEffortProfile(oc, oo, _effMap), row: menuItem || oe } : null;
}
if (target.closest('[data-testid="model-selector-item"]')) return null;
var gs = menuItem && panel.contains(menuItem) && menuItem.querySelector('[data-testid="model-selector-effort-group"]');
if (!gs) return null;
var base = (gs.getAttribute("data-model-base") || gs.textContent || "").trim(), bp = parseModelLabel(base);
if (bp && bp.base) base = bp.base;
if (!base || _isOrch(base)) return null;
var ctx = readLiveContext(panel);
if (!_canCm(ctx)) return null;
var prof = resolveModelEffortProfile(ctx, base, _effMap), opt = prof && !prof.locked && prof.levels && prof.levels.length >= 2 ? prof.modelOption : null;
if (!_okOpt(opt)) return null;
if (Array.isArray(ctx.modelOptions) && ctx.modelOptions.length && !ctx.modelOptions.some(function (o) { return _okOpt(o) && (o === opt || o.label === opt.label); })) return null;
var cur = getActiveProfile(ctx);
if (cur && !cur.isOrchestrator && cur.baseName === prof.baseName) return null;
return { ctx: ctx, base: prof.baseName || base, targetOption: opt, profile: prof, row: menuItem };
}
var readAction = modelActionForGesture(resolveKeepOpenAction);
function onPointerOrMouseUpCapture(ev) {
if (readAction(ev)) _stp(ev);
}
function onClickCapture(ev) {
var act = readAction(ev);
if (!act || !_commitAgOpt(act.ctx, act.targetOption)) return;
ev.preventDefault();
_stp(ev);
activeBaseOverride = act.base;
_actOptOvr = act.targetOption;
_lastHostLbl = (act.ctx.selectedModel && act.ctx.selectedModel.label) || "";
_orchPlanOvr = null;
presentModelChange(act.ctx, act.profile, act.row);
}
var evPairs = [
["pointerup", onPointerOrMouseUpCapture],
["mouseup", onPointerOrMouseUpCapture],
["click", onClickCapture]
];
for (var ei = 0; ei < evPairs.length; ei++) panel.addEventListener(evPairs[ei][0], evPairs[ei][1], true);
panel.__cesAgUnbindPanel = function () {
for (var ui = 0; ui < evPairs.length; ui++) panel.removeEventListener(evPairs[ui][0], evPairs[ui][1], true);
delete panel.__cesAgUnbindPanel;
delete panel.__cesAgBound;
};
}
function _unmntSec() {
_setReady(false);
_boundSubs.forEach(_ubSub);
_boundSubs.clear();
_hiddenL3.forEach(_clrL3);
_hiddenL3.clear();
_hiddenEffSubs.forEach(_clrEffSub);
_hiddenEffSubs.clear();
if (activePanel) {
try { if (typeof activePanel.__cesAgUnbindPanel === "function") activePanel.__cesAgUnbindPanel(); } catch (e) {}
}
if (doc && doc.activeElement && activeSection && activeSection.contains(doc.activeElement)) {
try { doc.activeElement.blur(); } catch (e) {}
}
if (activeValueEl) delete activeValueEl.__cesLastLabel;
_clrSibs(activePanel);
if (activeMount) { activeMount.unmount(); activeMount = null; }
if (activeSection && activeSection.parentNode) activeSection.parentNode.removeChild(activeSection);
activeSection = activeRow = activeValueEl = activeHostEl = activePanel = activeBaseOverride = _actOptOvr = _orchPlanOvr = null;
}
function _mntSec(panel, ctx) {
panel.classList.add("ces-ag-panel-enhanced");
_bindPnl(panel);
var section = doc.createElement("div");
section.className = "ces-ag-section";
section.setAttribute("data-ag-lite-ces-part", "ag-section");
section.setAttribute("data-ag-lite-owned", "1");
function _skipI18n(el) {
if (!el) return el;
el.setAttribute("translate", "no");
el.setAttribute("data-no-translate", "true");
el.setAttribute("data-antigravity-zh-skip", "1");
el.setAttribute("data-ag-localization-skip", "true");
el.setAttribute("data-ag-no-i18n", "1");
return el;
}
_skipI18n(section);
var _stopProp = function (ev) { if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation(); };
["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(function (evName) { section.addEventListener(evName, _stopProp); });
var sep = doc.createElement("div");
sep.setAttribute("role", "separator");
sep.setAttribute("aria-orientation", "horizontal");
sep.className = "h-px bg-border my-1 -mx-1";
section.appendChild(sep);
var row = _skipI18n(doc.createElement("div"));
row.className = "ces-ag-effort-row text-foreground";
row.setAttribute("data-ag-lite-ces-effort-row", "true");
var head = doc.createElement("div");
head.className = "ces-ag-effort-head";
var title = _skipI18n(doc.createElement("span"));
title.className = "ces-ag-effort-title";
title.textContent = resolveEffortTitle(doc, win);
var valueEl = _skipI18n(doc.createElement("span"));
valueEl.className = "ces-ag-effort-value";
valueEl.setAttribute("data-ag-lite-ces-part", "value");
var initProf = getActiveProfile(ctx);
if (initProf && initProf.currentLabel) {
valueEl.textContent = initProf.currentLabel;
valueEl.__cesLastLabel = initProf.currentLabel;
}
head.appendChild(title);
head.appendChild(valueEl);
row.appendChild(head);
var hostEl = doc.createElement("div");
hostEl.className = "ces-inline";
hostEl.setAttribute("data-ag-lite-ces-part", "host");
row.appendChild(hostEl);
section.appendChild(row);
// 挂载位置：模型列表容器 (panel.firstElementChild) 之后、View Usage 分隔线之前
var modelListWrapper = panel.firstElementChild;
if (modelListWrapper && modelListWrapper.nextSibling) {
panel.insertBefore(section, modelListWrapper.nextSibling);
} else {
panel.appendChild(section);
}
activePanel = panel;
activeSection = section;
activeRow = row;
activeValueEl = valueEl;
activeHostEl = hostEl;
activeMount = mountCodexEffortSlider({
container: hostEl,
panel: panel,
row: row,
valueElement: valueEl,
seat: agSeatAdapter,
document: doc,
window: win,
claudeCache: claudeCache
});
}
function scan() {
if (_intMut || _stopped) return;
var panel = findAntigravityPanel(doc);
_withMut(function () {
var ctx = readLiveContext(panel);
var curLbl = (ctx && ctx.selectedModel && ctx.selectedModel.label) || "";
if (_actOptOvr || activeBaseOverride) {
if (!curLbl || (_actOptOvr && curLbl === _actOptOvr.label) || curLbl !== _lastHostLbl) {
_actOptOvr = null;
activeBaseOverride = null;
}
}
_lastHostLbl = curLbl;
if (_orchPlanOvr) {
var effModel = _actOptOvr || (ctx && ctx.selectedModel);
var lp = ctx && _isOrch(effModel) ? _resOrch(ctx) : null;
if (!ctx || !_isOrch(effModel) || (lp && lp.opt && lp.opt.value === _orchPlanOvr.value)) _orchPlanOvr = null;
}
if (!panel) {
if (activeSection || activePanel) _unmntSec();
else _setReady(false);
if (ctx) _syncAgDom(ctx, getActiveProfile(ctx), null);
return;
}
if (!_hasValidCtx(ctx)) {
if (activeSection || activePanel) _unmntSec();
else _setReady(false);
return;
}
var liveProf = getActiveProfile(ctx);
if (activePanel !== panel || !activeSection || !panel.contains(activeSection)) {
_cachedProf = liveProf;
_cachedProfAt = Date.now();
_unmntSec();
_mntSec(panel, ctx);
} else if (activeSection) {
var nextTitle = resolveEffortTitle(doc, win);
var tSpan = activeSection.querySelector(".ces-ag-effort-title");
_setTxt(tSpan, nextTitle);
}
_setReady(Boolean(activeMount && activeSection));
_syncAgDom(ctx, liveProf, panel);
_sySubs(panel, ctx, liveProf);
notifySeatListeners(liveProf);
});
if (typeof opts.onPanelSync === "function") opts.onPanelSync(panel);
}
var _scanFrame = null;
var _scanTimer = null;
var _scheduledPanel = null;
var _waitForSelectionPaint = false;
var _stopped = false;
function schedScan(afterSelection = false) {
if (_stopped) return;
if (afterSelection && typeof win?.requestAnimationFrame === "function") _waitForSelectionPaint = true;
if (_scanFrame !== null || _scanTimer !== null) return;
_scheduledPanel = findAntigravityPanel(doc);
var run = function () {
  if (_waitForSelectionPaint) {
    _waitForSelectionPaint = false;
    _scanFrame = win.requestAnimationFrame(run);
    return;
  }
  _scanFrame = _scanTimer = null;
  var panel = findAntigravityPanel(doc);
  if (panel && panel !== _scheduledPanel) {
    schedScan();
    return;
  }
  scan();
};
if (typeof win?.requestAnimationFrame === "function") {
  if (_scheduledPanel && _scheduledPanel !== activePanel) {
    // Let the host paint the native popover once before decorating it.
    _scanFrame = win.requestAnimationFrame(function () {
      _scanFrame = win.requestAnimationFrame(run);
    });
  } else {
    _scanFrame = win.requestAnimationFrame(run);
  }
} else {
  _scanTimer = setTimeout(run, 0);
}
}
var _ctrlSel = '[data-testid="model-selector-trigger"],button[aria-label^="Select model"],[data-testid="model-selector-panel"],[role="menu"]';
var _panelSubSel = _ctrlSel + ',[role="listbox"],[data-testid="context-menu-submenu-popup"],.agy-overlay,[data-side]';
var _noiseSel = '[data-testid="autoscroll-viewport"],[data-testid="planner-response-text"],[data-testid="agent-response"],[data-testid="conversation-row-sidebar"],.toast-viewport,[data-testid="sidebar-split"]>div:first-child';
function _nodeTouches(nodeList, sel) {
  if (!nodeList || !nodeList.length) return false;
  for (var ni = 0; ni < nodeList.length; ni += 1) {
    var nd = nodeList[ni];
    if (!nd || nd.nodeType !== 1) continue;
    if (typeof nd.matches === "function" && nd.matches(sel)) return true;
    if (typeof nd.querySelector === "function" && nd.querySelector(sel)) return true;
  }
  return false;
}
var MO = opts.MutationObserver || (win && win.MutationObserver) || (typeof MutationObserver === "function" ? MutationObserver : null);
if (typeof MO === "function") {
observer = new MO(function (recs) {
if (_intMut || _scanFrame !== null || _scanTimer !== null) return;
if (activePanel && activePanel.isConnected === false) {
schedScan();
return;
}
if (Array.isArray(recs) && recs.length) {
if (activeSection && activePanel && activePanel.contains(activeSection)) {
var allInsideSlider = true;
for (var si = 0; si < recs.length; si += 1) {
var sr = recs[si], st = sr && sr.target, sel = st && (st.nodeType === 1 ? st : st.parentElement);
if (!sel || !activeSection.contains(sel)) { allInsideSlider = false; break; }
}
if (allInsideSlider) return;
}
function _allNodesOwned(list) {
  if (!list || !list.length) return true;
  for (var i = 0; i < list.length; i += 1) {
    var nd = list[i];
    if (!nd || nd.nodeType !== 1 || !nd.getAttribute || nd.getAttribute("data-ag-lite-owned") !== "1") return false;
  }
  return true;
}
var rel = false;
var matchSel = activePanel ? _panelSubSel : _ctrlSel;
for (var ri = 0; ri < recs.length; ri += 1) {
var r = recs[ri], t = r && r.target, el = t && (t.nodeType === 1 ? t : t.parentElement);
if (r && r.type === "childList" && _allNodesOwned(r.addedNodes) && _allNodesOwned(r.removedNodes)) continue;
if (el && typeof el.closest === "function" && el.closest('[data-ag-lite-owned="1"]')) continue;
if (!el || typeof el.closest !== "function") {
if (r && r.type === "childList" && (_nodeTouches(r.addedNodes, matchSel) || _nodeTouches(r.removedNodes, matchSel))) {
rel = true;
break;
}
continue;
}
if (el.closest(_noiseSel) && (!activePanel || !activePanel.contains(el))) continue;
if (r.type === "characterData" || r.type === "attributes") {
if (el.closest(matchSel)) { rel = true; break; }
} else if (el.closest(matchSel) || _nodeTouches(r.addedNodes, matchSel) || _nodeTouches(r.removedNodes, matchSel)) {
rel = true;
break;
}
}
if (!rel) return;
}
schedScan();
});
observer.observe(doc.body, {
childList: true,
subtree: true,
characterData: true,
attributes: true,
attributeFilter: ["aria-expanded", "data-state", "hidden", "data-selected"]
});
}
schedScan();
return {
stop: function () {
_stopped = true;
if (_scanFrame !== null) win?.cancelAnimationFrame?.(_scanFrame);
if (_scanTimer !== null) clearTimeout(_scanTimer);
if (observer) {
observer.disconnect();
observer = null;
}
_unmntSec();
claudeCache.destroy();
_clrAgDom(doc);
},
rescan: scan,
_bindPnl: _bindPnl
};
}
// ── 一键安装到当前窗口（同时兼容 Antigravity 原生环境与 Seat 预览环境） ────────
function installCodexEffortSlider(options) {
var opts = options || {};
var doc = opts.document || (typeof document !== "undefined" ? document : null);
var win = opts.window || (doc && doc.defaultView) || (typeof window !== "undefined" ? window : globalRoot);
if (!doc || !doc.body) return null;
if (win && win.__agPrismLiteEffortSliderInstance && typeof win.__agPrismLiteEffortSliderInstance.stop === "function") {
try {
win.__agPrismLiteEffortSliderInstance.stop();
} catch (err) {
// 忽略旧实例卸载错误
}
}
installStyles(doc);
var _onStoInv = function (ev) { if (!ev || ev.key === SETTINGS_KEY || ev.key === LEGACY_SETTINGS_KEY) _invCfg(); };
if (win && typeof win.addEventListener === "function") { win.addEventListener("storage", _onStoInv); win.addEventListener(SETTINGS_EVENT, _invCfg); }
var settingsUi = opts.disableContextMenuSettings ? { stop: function () {} } : installSettingsUi({ document: doc, window: win });
var agObs = installAntigravityObserver({
  document: doc, window: win, MutationObserver: opts.MutationObserver, onPanelSync: opts.onPanelSync
});
var _actGenMnt = null;
var menuObs = opts.skipGenericMenuObserver ? { stop: function () {}, rescan: function () {} } : installMenuObserver({
document: doc,
window: win,
MutationObserver: opts.MutationObserver,
onChange: function (current) {
if (_actGenMnt) {
_actGenMnt.unmount();
_actGenMnt = null;
}
if (!current || !current.container) return;
var seat = opts.seat || findSeatEffort(win);
if (!seat) return;
_actGenMnt = mountCodexEffortSlider({
container: current.container,
row: current.row,
seat: seat,
document: doc,
window: win
});
}
});
var instance = {
stop: function () {
if (_actGenMnt) {
_actGenMnt.unmount();
_actGenMnt = null;
}
menuObs.stop();
agObs.stop();
settingsUi.stop();
if (win && typeof win.removeEventListener === "function") { win.removeEventListener("storage", _onStoInv); win.removeEventListener(SETTINGS_EVENT, _invCfg); }
_invCfg();
if (win && win.__agPrismLiteEffortSliderInstance === instance) {
delete win.__agPrismLiteEffortSliderInstance;
}
},
rescan: function () {
agObs.rescan();
menuObs.rescan();
}
};
if (win) {
win.__agPrismLiteEffortSliderInstance = instance;
}
return instance;
}
// 在浏览器主世界（非 Node 测试环境且非禁用自动启动）下自动挂载
if (
typeof window !== "undefined" &&
typeof document !== "undefined" &&
!window.__agPrismLiteEffortSliderNoAutoBoot && !(globalRoot && globalRoot.__agPrismLiteEffortSliderNoAutoBoot)
) {
var boot = function () {
if (document.body) installCodexEffortSlider({ document: document, window: window });
};
if (document.readyState === "loading") {
document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
boot();
}
}
return {mountCodexEffortSlider,installMenuObserver,installAntigravityObserver,installCodexEffortSlider,findAntigravityTrigger,findAntigravityPanel,resolveModelEffortProfile,normalizeEffortIndex,motionMode,openSettingsPanel,fillColorFor,fillBackgroundFor,valueColorFor,paintDither,surfaceIsDark};
});


(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  function markSkipI18n(el) {
    if (!el || typeof el.setAttribute !== 'function') return el;
    el.setAttribute('translate', 'no');
    el.setAttribute('data-no-translate', 'true');
    el.setAttribute('data-antigravity-zh-skip', '1');
    el.setAttribute('data-ag-localization-skip', 'true');
    return el;
  }

  function createEffortBridge({ motionLevel = 'standard', onPanelSync } = {}) {
    let instance = null;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('ag-effort-slider-motion', motionLevel === 'off' ? 'off' : motionLevel === 'subtle' ? 'subtle' : 'spring');
      }
    } catch {}

    function mount() {
      if (typeof document === 'undefined' || !document.body) return;
      if (instance) return;
      const mod = G.__agPrismLiteEffortSlider;
      if (mod && typeof mod.installCodexEffortSlider === 'function') {
        instance = mod.installCodexEffortSlider({
          document,
          window: typeof window !== 'undefined' ? window : G,
          disableContextMenuSettings: true,
          skipGenericMenuObserver: true,
          onPanelSync,
        });
      }
    }

    function sync() {
      if (!instance) mount();
    }

    function destroy() {
      try { instance?.stop?.(); } catch {}
      instance = null;
    }

    return { sync, destroy };
  }

  G.__agPrismLiteEffortBridge = { createEffortBridge };
})(typeof globalThis !== 'undefined' ? globalThis : window);
