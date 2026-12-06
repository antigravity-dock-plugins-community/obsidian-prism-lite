import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const OVERLAYS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'overlays');
const {
  createWaveField,
  acquireWebGPUDevice,
  createWebGPUGlyphRenderer,
  createBrandHorizonGPURenderer,
  createRippleWorkerSource,
  createHomeFrameLoop,
  createConversationHorizon,
  createAnimationClock,
  createGlyphField,
  mountBrandHorizonGlow,
} = require('../overlays/ripple-core.js');
const { computeRippleStage, createGeminiRippleController } = require('../overlays/gemini-ripple.js');
const {
  resolveVortexTheme,
  breathingRadius,
  smootherstep,
  samplePoissonPoints,
} = require('../overlays/antigravity-vortex.js');
const { createChoreoEffectsController, detectBrandFromText } = require('../overlays/choreo-effects.js');
const { resolveEdgeAuraState } = require('../overlays/edge-aura.js');
const { MIN_CODE_FOLD_LINES, countLines } = require('../overlays/codeblock-fold.js');
const { locateSidebarSections, createSidebarSwitcherController } = require('../overlays/sidebar-switcher.js');
const { parseOwnerRepo, classifyMenu, createRepoPickerController } = require('../overlays/repo-picker.js');
const { mount: mountThemeRuntime, resolveThemeIsDark, resolveAmbientAttr, rgbToHex } = require('../overlays/theme-runtime.js');

test('computeRippleStage only runs on New Conversation page and stays settled for existing conversations', () => {
  // Stage 1: New conversation home page (hasHomeGreeting = true)
  assert.equal(
    computeRippleStage({
      hasHomeGreeting: true,
      completedAgentReplies: 0,
      isRunning: false,
      isThinking: false,
    }),
    'idle'
  );

  // Stage 2: First prompt submitted from home page (thinking / running)
  assert.equal(
    computeRippleStage({
      hasHomeGreeting: true,
      completedAgentReplies: 0,
      isRunning: true,
      isThinking: true,
    }),
    'thinking'
  );

  // Stage 3: Existing conversation opened (no home greeting, even while loading 0 replies) -> always settled (no flash!)
  assert.equal(
    computeRippleStage({
      hasHomeGreeting: false,
      completedAgentReplies: 0,
      isRunning: false,
      isThinking: false,
    }),
    'settled'
  );

  // Settled once completed reply exists
  assert.equal(
    computeRippleStage({
      hasHomeGreeting: true,
      completedAgentReplies: 1,
      isRunning: false,
      isThinking: false,
    }),
    'settled'
  );
});

test('codeblock-fold countLines matches 48-line threshold cleanly', () => {
  assert.equal(MIN_CODE_FOLD_LINES, 48);
  assert.equal(countLines({ textContent: '' }), 0);
  assert.equal(countLines({ textContent: 'line1\nline2\n' }), 2);
  const lines48 = Array.from({ length: 48 }, (_, i) => `const v${i} = ${i};`).join('\n');
  assert.equal(countLines({ textContent: lines48 }), 48);
});

test('sidebar-switcher handles both virtualized flat list and fallback two-section layout', () => {
  function makeEl(tag, attrs = {}) {
    const attrMap = new Map(Object.entries(attrs));
    const children = [];
    const styleProps = new Map();
    const style = {
      transform: '',
      setProperty(k, v) { styleProps.set(k, String(v)); },
      getPropertyValue(k) { return styleProps.get(k) || ''; },
      removeProperty(k) { styleProps.delete(k); },
    };
    const el = {
      tagName: tag.toUpperCase(),
      children,
      style,
      scrollTop: 0,
      get firstElementChild() { return children[0] || null; },
      get firstChild() { return children[0] || null; },
      get isConnected() { return Boolean(el.parentElement); },
      parentElement: null,
      ownerDocument: null,
      className: '',
      value: '',
      textContent: '',
      listeners: {},
      setAttribute(k, v) { attrMap.set(k, String(v)); },
      getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
      hasAttribute(k) { return attrMap.has(k); },
      removeAttribute(k) { attrMap.delete(k); },
      cloneNode(deep) {
        const clone = makeEl(tag, Object.fromEntries(attrMap));
        clone.textContent = el.textContent;
        clone.style.transform = style.transform;
        if (deep) for (const child of children) clone.appendChild(child.cloneNode(true));
        return clone;
      },
      closest(sel) {
        let cur = el;
        const parts = sel.split(',').map((s) => s.trim());
        while (cur) {
          if (matches(cur, parts)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      appendChild(c) {
        c.parentElement = el;
        children.push(c);
        return c;
      },
      insertBefore(n, ref) {
        n.parentElement = el;
        const idx = children.indexOf(ref);
        if (idx >= 0) children.splice(idx, 0, n);
        else children.unshift(n);
        return n;
      },
      remove() {
        if (el.parentElement) {
          const i = el.parentElement.children.indexOf(el);
          if (i >= 0) el.parentElement.children.splice(i, 1);
          el.parentElement = null;
        }
      },
      contains(other) {
        let cur = other;
        while (cur) {
          if (cur === el) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      compareDocumentPosition(other) {
        if (!el.parentElement || el.parentElement !== other.parentElement) return 0;
        const idxA = el.parentElement.children.indexOf(el);
        const idxB = el.parentElement.children.indexOf(other);
        return idxA < idxB ? 4 : 2;
      },
      addEventListener(evt, fn) {
        (el.listeners[evt] ||= []).push(fn);
      },
      removeEventListener(evt, fn) {
        if (!el.listeners[evt]) return;
        el.listeners[evt] = el.listeners[evt].filter((f) => f !== fn);
      },
      querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(',').map((s) => s.trim());
        function walk(node) {
          for (const child of node.children) {
            if (matches(child, parts)) out.push(child);
            walk(child);
          }
        }
        walk(el);
        return out;
      },
      querySelector(sel) {
        return el.querySelectorAll(sel)[0] || null;
      },
    };
    return el;
  }

  function matches(node, selectors) {
    return selectors.some((s) => {
      if (s.startsWith('.')) return node.className.split(/\s+/).includes(s.slice(1));
      const m = /^\[([a-z0-9-]+)(?:="([^"]*)")?\]$/i.exec(s);
      if (m) return m[2] !== undefined ? node.getAttribute(m[1]) === m[2] : node.hasAttribute(m[1]);
      if (s.startsWith('input[type="search"]')) return node.tagName === 'INPUT' && node.getAttribute('type') === 'search';
      return false;
    });
  }

  // Case 1: Virtualized flat list (matching live Antigravity sidebar)
  const vSplit = makeEl('div', { 'data-testid': 'sidebar-split' });
  const vSidebar = makeEl('div');
  const vSearch = makeEl('input', { type: 'search' });
  const vMaskedScroller = makeEl('div');
  const vListSlot = makeEl('div');
  const vOuter = makeEl('div');
  const vScroller = makeEl('div', { 'data-testid': 'conversation-list-sidebar' });
  const vInner = makeEl('div');

  const rowProjHdr = makeEl('div', { 'data-index': '0' });
  const projHdrInner = makeEl('div', { 'data-testid': 'section-header' });
  projHdrInner.textContent = '项目';
  rowProjHdr.appendChild(projHdrInner);

  const rowProjItem = makeEl('div', { 'data-index': '1' });
  rowProjItem.style.transform = 'translateY(23px)';

  const rowConvHdr = makeEl('div', { 'data-index': '2' });
  rowConvHdr.style.transform = 'translateY(498px)';
  const convHdrInner = makeEl('div', { 'data-testid': 'section-header' });
  convHdrInner.textContent = '对话';
  rowConvHdr.appendChild(convHdrInner);

  const rowConvItem = makeEl('div', { 'data-index': '3' });
  rowConvItem.style.transform = 'translateY(522px)';

  vInner.appendChild(rowProjHdr);
  vInner.appendChild(rowProjItem);
  vInner.appendChild(rowConvHdr);
  vInner.appendChild(rowConvItem);
  vScroller.appendChild(vInner);
  vOuter.appendChild(vScroller);
  vListSlot.appendChild(vOuter);
  vMaskedScroller.appendChild(vListSlot);
  vSidebar.appendChild(vSearch);
  vSidebar.appendChild(vMaskedScroller);
  vSplit.appendChild(vSidebar);

  const vDoc = {
    defaultView: {
      getComputedStyle: (el) => ({ overflowY: el === vMaskedScroller || el === vScroller ? 'auto' : 'visible' }),
    },
    createElement: (t) => makeEl(t),
    querySelector: (s) => (s.includes('sidebar-split') ? vSplit : vSplit.querySelector(s)),
    querySelectorAll: (s) => vSplit.querySelectorAll(s),
  };
  for (const n of [vSplit, vSidebar, vSearch, vMaskedScroller, vListSlot, vOuter, vScroller, vInner,
    rowProjHdr, projHdrInner, rowProjItem, rowConvHdr, convHdrInner, rowConvItem]) {
    n.ownerDocument = vDoc;
  }

  const prevDoc = globalThis.document;
  const previousObserver = globalThis.MutationObserver;
  globalThis.document = vDoc;
  try {
    const ctl = createSidebarSwitcherController({ getLanguage: () => 'zh-CN', isEnabled: () => true });
    ctl.sync();

    // Mount before both scrollers, including the host's masked outer scroller.
    const switcher = vSidebar.querySelector('.ag-lite-sb-tabs-wrap');
    assert.ok(switcher, 'switcher should mount outside both scrollers');
    assert.equal(switcher.parentElement, vSidebar);
    assert.deepEqual(vSidebar.children, [vSearch, switcher, vMaskedScroller]);
    assert.equal(vMaskedScroller.querySelector('.ag-lite-sb-tabs-wrap'), null);

    // Sliding thumb pill & initial active state
    const tabsBar = switcher.querySelector('.ag-lite-sb-tabs');
    assert.ok(tabsBar?.querySelector('.ag-lite-sb-thumb'), 'sliding capsule thumb should exist');
    assert.equal(tabsBar.getAttribute('data-active'), 'conversations');

    // Default tab is 'conversations': project rows hidden, conversation rows visible (virtualizer repositions from y=0 without manual offset)
    assert.equal(vInner.getAttribute('data-ag-lite-tab'), 'conversations');
    assert.equal(rowProjHdr.getAttribute('data-ag-lite-sb-hidden'), '1');

    const nativeFilter = makeEl('button', { 'aria-haspopup': 'menu' });
    projHdrInner.appendChild(nativeFilter);
    const originalProjectQuery = rowProjHdr.querySelector;
    rowProjHdr.querySelector = (selector) => selector.includes('[aria-haspopup="menu"]')
      ? projHdrInner.querySelector('[aria-haspopup="menu"]')
      : originalProjectQuery(selector);
    const filterObservers = new Map();
    globalThis.MutationObserver = class {
      constructor(callback) { this.callback = callback; }
      observe(node, options) {
        if (options.attributes) assert.deepEqual(options.attributeFilter, ['style']);
        this.node = node;
        filterObservers.set(node, this.callback);
      }
      disconnect() { filterObservers.delete(this.node); }
    };
    ctl.sync();
    assert.equal(rowProjHdr.getAttribute('data-ag-lite-sb-filter-row'), '1');
    assert.equal(rowProjHdr.getAttribute('data-ag-lite-sb-filter-aligned'), '1');
    assert.equal(rowProjHdr.style.getPropertyValue('--ag-lite-sb-filter-transform'), 'translateY(498px)');
    assert.equal(rowProjHdr.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(nativeFilter.getAttribute('data-ag-lite-sb-filter-trigger'), '1');
    assert.equal(nativeFilter.parentElement, projHdrInner, 'keep the original menu anchor in the host tree');
    assert.equal(rowProjItem.getAttribute('data-ag-lite-sb-hidden'), '1');
    assert.equal(rowConvHdr.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(rowConvItem.getAttribute('data-ag-lite-sb-hidden'), null);

    // Simulate @tanstack/react-virtual moving conversation rows to y=0..30 when project rows collapse
    rowConvHdr.style.transform = 'translateY(0px)';
    rowConvItem.style.transform = 'translateY(30px)';
    filterObservers.get(rowConvHdr)();
    assert.equal(rowProjHdr.style.getPropertyValue('--ag-lite-sb-filter-transform'), 'translateY(0px)');
    rowConvHdr.remove();
    ctl.sync();
    assert.equal(rowProjHdr.getAttribute('data-ag-lite-sb-filter-aligned'), null, 'hide the button when the virtualizer recycles the title');
    assert.equal(filterObservers.has(rowConvHdr), false);
    vInner.insertBefore(rowConvHdr, rowConvItem);
    ctl.sync();
    assert.equal(rowProjHdr.getAttribute('data-ag-lite-sb-filter-aligned'), '1');
    assert.equal(rowConvHdr.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(rowConvItem.getAttribute('data-ag-lite-sb-hidden'), null);

    // Switch to 'projects': project rows visible, conversation rows hidden, thumb moves to 'projects'
    ctl.setTab('projects');
    assert.equal(tabsBar.getAttribute('data-active'), 'projects');
    assert.equal(vInner.getAttribute('data-ag-lite-tab'), 'projects');
    assert.equal(rowProjHdr.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(rowProjHdr.getAttribute('data-ag-lite-sb-filter-aligned'), null);
    assert.equal(rowProjHdr.style.getPropertyValue('--ag-lite-sb-filter-transform'), '');
    assert.equal(filterObservers.has(rowConvHdr), false);
    assert.equal(rowProjItem.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(rowConvHdr.getAttribute('data-ag-lite-sb-hidden'), '1');
    assert.equal(rowConvItem.getAttribute('data-ag-lite-sb-hidden'), '1');

    // Search active -> all rows shown
    vSearch.value = 'agy';
    ctl.sync();
    assert.equal(rowProjItem.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(rowConvItem.getAttribute('data-ag-lite-sb-hidden'), null);

    const realQuery = vDoc.querySelector;
    let discoveries = 0;
    vDoc.querySelector = (selector) => { discoveries += 1; return realQuery(selector); };
    for (let i = 0; i < 60; i++) vScroller.listeners.scroll[0]();
    assert.equal(discoveries, 0, 'scroll should reuse the mounted sidebar');
    vSearch.value = 'more typing';
    vSearch.listeners.input[0]();
    assert.equal(discoveries, 0, 'searching to searching should reuse current visibility');

    ctl.destroy();
    assert.equal(vSidebar.querySelector('.ag-lite-sb-tabs-wrap'), null);
    assert.equal(vSearch.listeners.input.length, 0, 'unmount must remove the search handler');
    assert.equal(nativeFilter.getAttribute('data-ag-lite-sb-filter-trigger'), null);
    globalThis.MutationObserver = previousObserver;

    // The daemon's choice is available even when a new origin has empty browser storage.
    vSearch.value = '';
    const saved = [];
    const restored = createSidebarSwitcherController({
      sidebarPreference: { tab: 'projects', updatedAt: 1000 },
      savePreference: (value) => saved.push(value),
    });
    restored.sync();
    assert.equal(restored.getActiveTab(), 'projects');
    assert.equal(vInner.getAttribute('data-ag-lite-tab'), 'projects');
    restored.setTab('conversations');
    assert.equal(saved.at(-1)?.tab, 'conversations');
    assert.ok(saved.at(-1)?.updatedAt > 1000);
    restored.destroy();

    const observers = new Map();
    globalThis.MutationObserver = class {
      constructor(callback) { this.callback = callback; }
      observe(target) { this.target = target; observers.set(target, this); }
      disconnect() { observers.delete(this.target); }
    };
    vSearch.value = '';
    const liveCtl = createSidebarSwitcherController({});
    try {
      liveCtl.sync();
      liveCtl.setTab('projects');
      rowConvHdr.style.transform = 'translateY(498px)';
      liveCtl.setTab('conversations');
      assert.equal(vInner.style.getPropertyValue('--ag-lite-sb-offset'), '-498px', 'incoming tab should cancel the previous virtual offset before paint');
      rowConvHdr.style.transform = 'translateY(12px)';
      observers.get(rowConvHdr).callback([{ target: rowConvHdr, type: 'attributes' }]);
      assert.equal(vInner.style.getPropertyValue('--ag-lite-sb-offset'), '-12px');
      assert.equal(rowProjHdr.style.getPropertyValue('--ag-lite-sb-filter-transform'), 'translateY(12px)');
      rowConvHdr.style.transform = 'translateY(0px)';
      observers.get(rowConvHdr).callback([{ target: rowConvHdr, type: 'attributes' }]);
      assert.equal(vInner.style.getPropertyValue('--ag-lite-sb-offset'), '');
      assert.equal(observers.has(rowConvHdr), true, 'the shared watcher still positions the filter after alignment settles');
      rowConvItem.setAttribute('data-index', '1');
      observers.get(vInner).callback([{ target: rowConvItem, type: 'attributes' }]);
      assert.equal(rowConvItem.getAttribute('data-ag-lite-sb-hidden'), '1', 'recycled rows should be classified during the native commit');
      assert.equal(vScroller.listeners.scroll.length, 0);
    } finally {
      liveCtl.destroy();
      assert.equal(observers.size, 0);
      globalThis.MutationObserver = previousObserver;
    }

    const previousRaf = globalThis.requestAnimationFrame;
    const previousCancelRaf = globalThis.cancelAnimationFrame;
    const callbacks = new Map();
    let frameId = 0;
    globalThis.requestAnimationFrame = (callback) => { callbacks.set(++frameId, callback); return frameId; };
    globalThis.cancelAnimationFrame = (id) => { callbacks.delete(id); };
    const runFrame = () => {
      const current = [...callbacks.values()];
      callbacks.clear();
      for (const callback of current) callback();
    };
    rowProjHdr.getBoundingClientRect = () => ({ height: 23 });
    rowProjItem.getBoundingClientRect = () => ({ height: 33 });
    rowProjItem.style.transform = 'translateY(0px)';
    rowConvItem.setAttribute('data-index', '3');
    const reverse = createSidebarSwitcherController({});
    try {
      reverse.sync();
      reverse.setTab('projects');
      assert.equal(vInner.getAttribute('data-ag-lite-project-handoff'), 'flow');
      runFrame();
      assert.equal(vInner.getAttribute('data-ag-lite-project-handoff'), 'flow', 'overlapping inline offsets must not clear the handoff');
      rowProjItem.style.transform = 'translateY(23px)';
      runFrame();
      assert.equal(vInner.getAttribute('data-ag-lite-project-handoff'), null);
      reverse.setTab('conversations');
      rowProjItem.style.transform = 'translateY(0px)';
      reverse.setTab('projects');
      assert.equal(vInner.getAttribute('data-ag-lite-project-handoff'), 'cached');
      assert.equal(rowProjItem.style.getPropertyValue('--ag-lite-project-y'), '23px');
      rowProjItem.remove();
      reverse.sync();
      const copy = vInner.querySelector('[data-ag-lite-project-copy="1"]');
      assert.ok(copy, 'a project row missing from the virtual list needs its last rendered content');
      assert.equal(copy.style.transform, 'translateY(23px)');
      assert.equal(copy.getAttribute('data-index'), null);
      assert.equal(copy.getAttribute('inert'), '');
      vInner.insertBefore(rowProjItem, rowConvHdr);
      reverse.sync();
      assert.equal(copy.parentElement, null, 'mounting the native row must remove the copy in the same commit');
      reverse.setTab('conversations');
      assert.equal(callbacks.size, 0);
      assert.equal(vInner.getAttribute('data-ag-lite-project-handoff'), null);
      assert.equal(rowProjItem.style.getPropertyValue('--ag-lite-project-y'), '');
    } finally {
      reverse.destroy();
      globalThis.requestAnimationFrame = previousRaf;
      globalThis.cancelAnimationFrame = previousCancelRaf;
    }
  } finally {
    globalThis.MutationObserver = previousObserver;
    globalThis.document = prevDoc;
  }

  // Case 2: Fallback two-section layout
  const root = makeEl('div', { 'data-testid': 'sidebar-split' });
  const sidebar = makeEl('div');
  const search = makeEl('input', { type: 'search' });
  const projBox = makeEl('div');
  projBox.appendChild(makeEl('div', { 'data-testid': 'project-header' }));
  const convBox = makeEl('div');
  convBox.appendChild(makeEl('div', { 'data-testid': 'conversation-row-sidebar' }));

  sidebar.appendChild(search);
  sidebar.appendChild(projBox);
  sidebar.appendChild(convBox);
  root.appendChild(sidebar);

  const doc = {
    createElement: (t) => makeEl(t),
    querySelector: (s) => (s.includes('sidebar-split') ? root : root.querySelector(s)),
    querySelectorAll: (s) => root.querySelectorAll(s),
  };
  for (const node of [root, sidebar, search, projBox, convBox, ...projBox.children, ...convBox.children]) {
    node.ownerDocument = doc;
  }

  const located = locateSidebarSections(doc);
  assert.ok(located);
  assert.equal(located.mode, 'sections');
  assert.equal(located.projectSection, projBox);
  assert.equal(located.convSection, convBox);

  globalThis.document = doc;
  try {
    const ctl = createSidebarSwitcherController({ getLanguage: () => 'zh-CN', isEnabled: () => true });
    ctl.sync();
    assert.equal(projBox.getAttribute('data-ag-lite-sb-hidden'), '1');
    assert.equal(convBox.getAttribute('data-ag-lite-sb-hidden'), null);
    ctl.setTab('projects');
    assert.equal(projBox.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(convBox.getAttribute('data-ag-lite-sb-hidden'), '1');
    search.value = 'test';
    ctl.sync();
    assert.equal(projBox.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(convBox.getAttribute('data-ag-lite-sb-hidden'), null);
    ctl.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('theme-runtime helpers resolve dark/light and ambient attributes accurately', () => {
  assert.equal(resolveThemeIsDark({ themeMode: 'dark' }), true);
  assert.equal(resolveThemeIsDark({ themeMode: 'light' }), false);
  assert.equal(resolveAmbientAttr(0), '0');
  assert.equal(resolveAmbientAttr(35), '0.35');
  assert.equal(resolveAmbientAttr(70), '0.7');
  assert.equal(resolveAmbientAttr(100), '1');
});

test('pure-CSS gemini-ripple mounts .ag-lite-gemini-backdrop on New Conversation and edge-aura resolves 3 states', async () => {
  const nodes = new Map();
  function mkSimple(tag, attrs = {}, cls = '') {
    const am = new Map(Object.entries(attrs));
    const kids = [];
    const el = {
      tagName: tag.toUpperCase(),
      className: cls,
      style: {},
      children: kids,
      parentElement: null,
      textContent: '',
      get firstChild() { return kids[0] || null; },
      get firstElementChild() { return kids[0] || null; },
      get isConnected() { return Boolean(el.parentElement); },
      setAttribute(k, v) { am.set(k, String(v)); },
      getAttribute(k) { return am.has(k) ? am.get(k) : null; },
      removeAttribute(k) { am.delete(k); },
      appendChild(c) { c.parentElement = el; kids.push(c); return c; },
      insertBefore(c, ref) { c.parentElement = el; const i = kids.indexOf(ref); if (i >= 0) kids.splice(i, 0, c); else kids.unshift(c); return c; },
      remove() { if (el.parentElement) { el.parentElement.children = el.parentElement.children.filter((x) => x !== el); el.parentElement = null; } },
      closest() { return null; },
      querySelectorAll() { return []; },
    };
    return el;
  }

  const rootBody = mkSimple('body');
  rootBody.parentElement = {}; // treat body subtree as connected
  const home = mkSimple('div', {}, 'agy-home');
  const greeting = mkSimple('div', { 'data-testid': 'home-greeting' });
  home.appendChild(greeting);
  rootBody.appendChild(home);
  nodes.set('.agy-home', home);
  nodes.set('[data-testid="home-greeting"]', greeting);

  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: (t) => mkSimple(t),
    querySelector: (sel) => {
      for (const s of sel.split(',').map((x) => x.trim())) {
        if (nodes.has(s)) return nodes.get(s);
      }
      return null;
    },
  };

  try {
    const ctl = createGeminiRippleController({ isAllowed: () => true });
    ctl.sync();
    const backdrop = home.children.find((c) => c.className === 'ag-lite-gemini-backdrop');
    assert.ok(backdrop, 'should mount fallback backdrop inside .agy-home when rippleCore is absent');
    assert.equal(backdrop.getAttribute('data-ag-lite-ripple-stage'), 'idle');

    // Transition to thinking when cancel/spinner is present
    nodes.set('[data-testid="input-cancel-button"]', mkSimple('button', { 'data-testid': 'input-cancel-button' }));
    ctl.sync();
    assert.equal(backdrop.getAttribute('data-ag-lite-ripple-stage'), 'thinking');

    // Unmount immediately when opening existing conversation without home-greeting
    nodes.delete('[data-testid="home-greeting"]');
    nodes.delete('[data-testid="input-cancel-button"]');
    ctl.sync();
    assert.equal(home.children.some((c) => c.className === 'ag-lite-gemini-backdrop'), false);
    ctl.destroy();

    // Pick one surface while consecutive native route owners overlap.
    const surfaces = [];
    let hostParks = 0;
    let hostAllowedAtSync = null;
    const mockHostMod = {
      createHomeRippleController(opts) {
        return {
          sync(...args) { surfaces.push(args); hostAllowedAtSync = opts.isAllowed(); },
          park() { hostParks += 1; },
          getMount: () => null,
        };
      },
    };
    nodes.set('[data-testid="home-greeting"]', greeting);
    const wrappedCtl = createGeminiRippleController({ rippleCore: {}, homeRippleHost: mockHostMod, isAllowed: () => true });
    const oldConversation = mkSimple('div');
    oldConversation.querySelectorAll = () => [{ textContent: 'Earlier conversation' }];
    nodes.set('[data-testid="conversation-view"]', oldConversation);
    wrappedCtl.sync();
    assert.deepEqual(surfaces, [[home]]);
    assert.equal(hostAllowedAtSync, true, 'a departing conversation must not suppress a new greeting');
    nodes.delete('[data-testid="home-greeting"]');
    const seat = mkSimple('div');
    seat.appendChild(oldConversation);
    wrappedCtl.sync({ isRunning: true });
    assert.deepEqual(surfaces.at(-1), [seat, true, true]);
    wrappedCtl.sync({ isRunning: true, awaitingDecision: true });
    assert.deepEqual(surfaces.at(-1), [seat, true, false]);
    nodes.delete('[data-testid="conversation-view"]');
    wrappedCtl.sync();
    assert.equal(hostParks, 1, 'leaving both surfaces must park the renderer');
    wrappedCtl.destroy();
  } finally {
    globalThis.document = prevDoc;
  }

  assert.equal(detectBrandFromText('Claude Opus 5.5'), 'claude');
  assert.equal(detectBrandFromText('Orchestrator Gemini 4'), 'antigravity');
  assert.equal(detectBrandFromText('GPT-OSS 120B'), 'openai');
  assert.equal(detectBrandFromText('Gemini 4 Hydrogen'), 'gemini');

  const cfCard = mkSimple('div', { 'data-testid': 'changed-files-card' });
  const cfHdr = mkSimple('div', { 'data-testid': 'changed-files-card-header' });
  cfCard.appendChild(cfHdr);
  cfHdr.closest = (sel) => (sel.includes('changed-files-card') ? cfCard : null);
  const choreo = createChoreoEffectsController({ isMotionEnabled: () => true });
  choreo.triggerCausticOnChangedFiles(
    { querySelectorAll: (sel) => (sel.includes('changed-files-card-header') ? [cfHdr] : []) },
    true
  );
  assert.equal(cfCard.getAttribute('data-ag-lite-cs-caustic'), '1');
  choreo.destroy();

  // Unified single-pill sidebar selection glide inside virtualizer listInner (no separate stationary duplicate)
  let animKeyframes = null;
  let finishPromise = null;
  const listScroller = mkSimple('div', { 'data-testid': 'conversation-list-sidebar' });
  const listInner = mkSimple('div');
  listInner.getBoundingClientRect = () => ({ left: 8, top: 200, width: 240, height: 300 });
  listScroller.appendChild(listInner);
  const rowA = mkSimple('div', { 'data-testid': 'conversation-row-sidebar', 'data-cascade-id': 'cid-a', 'data-selected': 'true' });
  const rowB = mkSimple('div', { 'data-testid': 'conversation-row-sidebar', 'data-cascade-id': 'cid-b', 'data-selected': 'false' });
  rowA.getBoundingClientRect = () => ({ left: 8, top: 210, width: 240, height: 30 });
  rowB.getBoundingClientRect = () => ({ left: 8, top: 272, width: 240, height: 30 });
  rowA.closest = (sel) => (sel.includes('conversation-list-sidebar') ? listScroller : null);
  rowB.closest = (sel) => (sel.includes('conversation-list-sidebar') ? listScroller : null);
  listInner.appendChild(rowA);
  listInner.appendChild(rowB);

  const glideChoreo = createChoreoEffectsController({ isMotionEnabled: () => true });
  const prevGlideDoc = globalThis.document;
  globalThis.document = {
    body: rootBody,
    createElement: (t) => {
      const n = mkSimple(t);
      n.animate = (kfs) => {
        animKeyframes = kfs;
        finishPromise = Promise.resolve();
        return { finished: finishPromise };
      };
      return n;
    },
    querySelectorAll: (sel) => {
      if (sel.includes('conversation-row-sidebar')) return [rowA, rowB].filter((row) => row.getAttribute('data-selected') === 'true');
      if (sel.includes('ag-lite-sidebar-glide-pill')) return listInner.children.filter((c) => c.className === 'ag-lite-sidebar-glide-pill');
      if (sel.includes('data-ag-lite-cs-glide-target')) return [rowA, rowB].filter((r) => r.getAttribute('data-ag-lite-cs-glide-target') === '1');
      return [];
    },
  };
  try {
    glideChoreo.sync({ sidebar: true, route: false, model: false, conv: false });
    rowA.setAttribute('data-selected', 'false');
    rowB.setAttribute('data-selected', 'true');
    glideChoreo.sync({ sidebar: true, route: false, model: false, conv: false });
    const glidePill = listInner.children.find((c) => c.className === 'ag-lite-sidebar-glide-pill');
    assert.ok(glidePill, 'glide pill should mount inside virtualized listInner');
    assert.equal(glidePill.style.zIndex, '0');
    assert.equal(rowB.getAttribute('data-ag-lite-cs-glide-target'), '1');
    assert.equal(animKeyframes[0].opacity, 1);
    assert.equal(animKeyframes[1].opacity, 1);
    await finishPromise;
    assert.equal(rowB.getAttribute('data-ag-lite-cs-glide-target'), null);
    assert.equal(listInner.children.some((c) => c.className === 'ag-lite-sidebar-glide-pill'), false);
    glideChoreo.destroy();
  } finally {
    globalThis.document = prevGlideDoc;
  }

  assert.equal(resolveEdgeAuraState({ hasError: true, awaitingDecision: false, isRunning: false }, 1000, {}).state, 'error');
  assert.equal(resolveEdgeAuraState({ hasError: false, awaitingDecision: true, isRunning: false }, 1000, {}).state, 'decision');
  assert.equal(resolveEdgeAuraState({ hasError: false, awaitingDecision: false, isRunning: false }, 20000, { runStartAt: 1000 }).state, 'done');
  assert.equal(resolveEdgeAuraState({ hasError: false, awaitingDecision: false, isRunning: false }, 1000, {}).state, 'off');
});

test('v1.3.0 WebGPU/Offscreen ripple-core worker source, compositor CSS rules, and slider invariants', () => {
  assert.equal(typeof acquireWebGPUDevice, 'function');
  assert.equal(typeof createWebGPUGlyphRenderer, 'function');
  assert.equal(typeof createBrandHorizonGPURenderer, 'function');
  assert.equal(typeof createRippleWorkerSource, 'function');

  const workerSrc = createRippleWorkerSource();
  assert.equal(typeof workerSrc, 'string');
  assert.ok(workerSrc.length > 1000, 'worker source should contain bundled ripple core');
  assert.doesNotThrow(() => new Function(workerSrc));

  const noopGlow = mountBrandHorizonGlow(null);
  assert.equal(noopGlow.mode, 'none');
  assert.equal(noopGlow.isSleeping(), true);
  assert.doesNotThrow(() => noopGlow.dispose());

  const emptyField = createGlyphField(null, 0, 0, createWaveField());
  assert.ok(emptyField && typeof emptyField.dispose === 'function');
  assert.doesNotThrow(() => emptyField.dispose());

  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');
  assert.doesNotMatch(cssText, /\bsteps\s*\(/);
  assert.doesNotMatch(cssText, /@property\b/);
  assert.doesNotMatch(cssText, /--_fa\b/);
  assert.doesNotMatch(cssText, /data-ag-scrolling/);
  assert.doesNotMatch(cssText, /backdrop-filter\s*:\s*blur\(/);

  let depth = 0;
  let minDepth = 0;
  for (const ch of cssText) {
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth < minDepth) minDepth = depth;
    }
  }
  assert.equal(depth, 0, 'prism-theme.css braces must balance');
  assert.equal(minDepth, 0, 'prism-theme.css brace depth must never go negative');

  const sliderText = fs.readFileSync(path.join(OVERLAYS_DIR, 'effort-slider.js'), 'utf8');
  assert.doesNotMatch(sliderText, /\boffsetWidth\b/);
  assert.match(sliderText, /1\.6\.7/);
  assert.match(sliderText, /transferControlToOffscreen/);
  assert.match(sliderText, /requestAdapter/);
  assert.match(sliderText, /getContext\(["']webgpu["']\)/);
  assert.match(sliderText, /conversation-row-sidebar/);
});

test('v1.3.1 conversation-switch responsiveness & sidebar glide pill invariants', () => {
  const runtimeText = fs.readFileSync(path.join(OVERLAYS_DIR, 'theme-runtime.js'), 'utf8');
  const choreoText = fs.readFileSync(path.join(OVERLAYS_DIR, 'choreo-effects.js'), 'utf8');
  const caretText = fs.readFileSync(path.join(OVERLAYS_DIR, 'smooth-caret.js'), 'utf8');
  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');

  // MutationObserver must not force synchronous layout via syncSidebarGlideNow
  assert.doesNotMatch(runtimeText, /syncSidebarGlideNow\s*\?\.\s*\(\)/);
  assert.match(runtimeText, /choreoCtl\.measure/);
  assert.match(runtimeText, /choreoCtl\.apply/);
  assert.match(runtimeText, /allDirtySet\s*\(\)/);
  assert.match(runtimeText, /lastSidecarVars/);
  assert.match(runtimeText, /data-ag-lite-cs-sheet-inset/);

  // Choreo skips getBoundingClientRect when selected row did not change, and anchors cleanup to anim.ready
  assert.match(choreoText, /lastSbRowRef/);
  assert.match(choreoText, /anim\.ready/);
  assert.match(choreoText, /measure,\s*apply,\s*sync/);

  // Smooth caret must never call getAnimations() right after mutating DOM attributes
  assert.doesNotMatch(caretText, /getAnimations\s*\(/);

  // CSS avoids expensive :has(), layout-thrashing content-visibility on tool rows, and duplicate body light rules
  assert.doesNotMatch(cssText, /:has\(/);
  assert.doesNotMatch(cssText, /content-visibility\s*:\s*auto/);
  assert.doesNotMatch(cssText, />body:is\(\.theme-light/);
});

test('projects-tab glide pill and changed-files sweep after the first conversation paint', () => {
  const runtimeText = fs.readFileSync(path.join(OVERLAYS_DIR, 'theme-runtime.js'), 'utf8');
  const choreoText = fs.readFileSync(path.join(OVERLAYS_DIR, 'choreo-effects.js'), 'utf8');
  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');
  const switcherText = fs.readFileSync(path.join(OVERLAYS_DIR, 'sidebar-switcher.js'), 'utf8');

  function mkEl(tag, attrs = {}, text = '') {
    const am = new Map(Object.entries(attrs));
    const kids = [];
    const el = {
      tagName: tag.toUpperCase(),
      className: attrs.class || '',
      textContent: text,
      style: {},
      children: kids,
      parentElement: null,
      get firstElementChild() { return kids[0] || null; },
      get isConnected() { return true; },
      classList: {
        contains: (c) => String(el.className || '').split(/\s+/).includes(c),
        add: (...cs) => {
          const cur = new Set(String(el.className || '').split(/\s+/).filter(Boolean));
          for (const c of cs) cur.add(c);
          el.className = Array.from(cur).join(' ');
        },
        remove: (...cs) => {
          const rm = new Set(cs);
          el.className = String(el.className || '').split(/\s+/).filter((x) => x && !rm.has(x)).join(' ');
        },
      },
      hasAttribute: (k) => am.has(k),
      setAttribute(k, v) { am.set(k, String(v)); },
      getAttribute(k) { return am.has(k) ? am.get(k) : null; },
      removeAttribute(k) { am.delete(k); },
      appendChild(c) { c.parentElement = el; kids.push(c); return c; },
      insertBefore(c, ref) { c.parentElement = el; const i = kids.indexOf(ref); if (i >= 0) kids.splice(i, 0, c); else kids.unshift(c); return c; },
      remove() {},
      addEventListener() {},
      closest: () => null,
      querySelector(sel) {
        for (const k of kids) {
          if (sel.includes('section-header') && k.getAttribute('data-testid') === 'section-header') return k;
          if (sel.includes('conversation-list-sidebar') && k.getAttribute('data-testid') === 'conversation-list-sidebar') return k;
          const nested = k.querySelector?.(sel);
          if (nested) return nested;
        }
        return null;
      },
      querySelectorAll: () => [],
    };
    return el;
  }

  // 1. Sidebar switcher must not classify/hide .ag-lite-sidebar-glide-pill on projects tab
  assert.match(switcherText, /ag-lite-sidebar-glide-pill/);
  const { createSidebarSwitcherController } = require(path.join(OVERLAYS_DIR, 'sidebar-switcher.js'));
  const glidePillEl = mkEl('div', { class: 'ag-lite-sidebar-glide-pill', 'aria-hidden': 'true' });
  const projHdr = mkEl('div', { 'data-index': '0' });
  projHdr.appendChild(mkEl('div', { 'data-testid': 'section-header' }, 'Projects'));
  const projRow = mkEl('div', { 'data-index': '1' }, 'proj-conv');
  const convHdr = mkEl('div', { 'data-index': '2' });
  convHdr.appendChild(mkEl('div', { 'data-testid': 'section-header' }, '对话'));
  const convRow = mkEl('div', { 'data-index': '3' }, 'free-conv');
  const listInnerMock = mkEl('div');
  [projHdr, projRow, convHdr, convRow, glidePillEl].forEach((n) => listInnerMock.appendChild(n));
  const listScrollerMock = mkEl('div', { 'data-testid': 'conversation-list-sidebar' });
  listScrollerMock.appendChild(listInnerMock);
  const splitChild = mkEl('div');
  splitChild.appendChild(listScrollerMock);
  const splitRoot = mkEl('div', { 'data-testid': 'sidebar-split' });
  splitRoot.appendChild(splitChild);

  const prevGlobalDoc = globalThis.document;
  globalThis.document = {
    querySelector: (sel) => (sel.includes('sidebar-split') ? splitRoot : null),
    querySelectorAll: () => [],
    createElement: (t) => mkEl(t),
  };
  try {
    for (const node of [listScrollerMock, splitChild, splitRoot]) node.ownerDocument = globalThis.document;
    const sbCtl = createSidebarSwitcherController({ getLanguage: () => 'zh-CN', isEnabled: () => true });
    sbCtl.setTab('projects');
    assert.equal(convRow.getAttribute('data-ag-lite-sb-hidden'), '1');
    assert.equal(projRow.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(glidePillEl.getAttribute('data-ag-lite-sb-hidden'), null, 'glide pill must never be hidden on projects tab');
    assert.equal(glidePillEl.getAttribute('data-ag-lite-group'), null, 'glide pill must never be classified as a conversation row');
    sbCtl.destroy();
  } finally {
    globalThis.document = prevGlobalDoc;
  }

  // 2. Liftoff circular rainbow ring/burst removed on Home -> Conv switch and Home first send
  assert.doesNotMatch(choreoText, /triggerLiftoff|ag-cs-liftoff-veil|data-ag-cs-liftoff-bubble/);
  assert.doesNotMatch(runtimeText, /triggerLiftoffBurst/);
  assert.doesNotMatch(cssText, /ag-cs-liftoff-veil|ag-cs-liftoff-ring|ag-cs-liftoff-bubble/);

  // 3. Changed-files sweep waits for a native paint, with no fixed settle timer.
  assert.match(cssText, /\[data-ag-lite-cs-caustic="1"\]::after\{[^}]*animation:ag-c-sw 1600ms/);
  assert.doesNotMatch(choreoText, /CAUSTIC_SETTLE_DELAY_MS/);

  let inHomeNow = true;
  let curConvId = '';
  const rootBody = mkEl('body');
  const convNode = mkEl('div', { 'data-testid': 'conversation-view', 'data-cascade-id': 'c-1' });
  const reply = mkEl('div');
  const streamingBlock = mkEl('p');
  let streaming = false;
  reply.appendChild(streamingBlock);
  reply.querySelectorAll = () => reply.children;
  convNode.querySelectorAll = (selector) => selector.includes('planner-response-text') ? [reply] : [];
  const cfCard = mkEl('div', { 'data-testid': 'changed-files-card' });
  const cfHdr = mkEl('div', { 'data-testid': 'changed-files-card-header' });
  cfCard.appendChild(cfHdr);
  cfHdr.closest = (sel) => (sel.includes('changed-files-card') ? cfCard : null);
  const deferDoc = {
    body: rootBody,
    querySelector: (sel) => {
      if (sel === '.agy-home') return inHomeNow ? {} : null;
      if (sel === '[data-testid="input-cancel-button"]') return streaming ? {} : null;
      if (sel === '[data-testid="conversation-view"]') {
        if (!inHomeNow && curConvId) {
          convNode.setAttribute('data-cascade-id', curConvId);
          return convNode;
        }
        return null;
      }
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel.includes('changed-files-card-header') && !inHomeNow) return [cfHdr];
      return [];
    },
  };
  let now = 0;
  let nextTimer = 0;
  const timers = new Map();
  const frames = [];
  const context = vm.createContext({
    document: deferDoc,
    performance: { now: () => now },
    setTimeout: (callback, delay) => { timers.set(++nextTimer, { callback, delay }); return nextTimer; },
    clearTimeout: (id) => timers.delete(id),
    requestAnimationFrame: (callback) => frames.push(callback),
  });
  vm.runInContext(choreoText, context);
  const deferChoreo = context.__agPrismLiteChoreo.createChoreoEffectsController();
  try {
    deferChoreo.syncRouteAndConv(deferDoc);
    inHomeNow = false;
    curConvId = 'c-1';
    deferChoreo.syncRouteAndConv(deferDoc);
    assert.equal(cfCard.getAttribute('data-ag-lite-cs-caustic'), null, 'native switch should paint first');
    frames.shift()();
    deferChoreo.syncRouteAndConv(deferDoc);
    assert.equal(cfCard.getAttribute('data-ag-lite-cs-caustic'), null);
    frames.shift()();
    assert.equal(cfCard.getAttribute('data-ag-lite-cs-caustic'), '1');
    streaming = true;
    deferChoreo.sync({ conv: true });
    assert.equal(streamingBlock.getAttribute('data-ag-lite-block-in'), '1');
    now = 400;
    deferChoreo.setMotionPaused(true);
    assert.equal(timers.size, 1);
    const [streamId, streamCleanup] = timers.entries().next().value;
    assert.equal(streamCleanup.delay, 240);
    timers.delete(streamId);
    streamCleanup.callback();
    assert.equal(streamingBlock.getAttribute('data-ag-lite-block-in'), null);
    const receivedWhileBlurred = mkEl('p');
    receivedWhileBlurred.matches = () => true;
    reply.appendChild(receivedWhileBlurred);
    deferChoreo.syncStreamingNodes([receivedWhileBlurred]);
    assert.equal(receivedWhileBlurred.getAttribute('data-ag-lite-block-in'), null);
    assert.equal(timers.size, 0);
    now += 60000;
    assert.equal(cfCard.getAttribute('data-ag-lite-cs-caustic'), '1');
    deferChoreo.setMotionPaused(false);
    const [cleanup] = timers.values();
    assert.equal(cleanup.delay, 1250, 'sweep cleanup keeps the remaining duration');
    cleanup.callback();
    assert.equal(cfCard.getAttribute('data-ag-lite-cs-caustic'), null);
  } finally {
    deferChoreo.destroy();
  }
});

test('effort slider shares compositor glides between direct clicks and model changes', () => {
  const sliderText = fs.readFileSync(path.join(OVERLAYS_DIR, 'effort-slider.js'), 'utf8');
  const glyphText = fs.readFileSync(path.join(OVERLAYS_DIR, 'model-glyph-crystal.js'), 'utf8');
  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');

  // 1. Model selector open path optimizations: zero global :has(), zero checkVisibility(), zero mount resize dispatch, zero root html attr churn
  assert.doesNotMatch(sliderText, /:has\(/, 'SLIDER_CSS must not use expensive :has() selectors');
  assert.doesNotMatch(sliderText, /\.checkVisibility\b/, 'findAntigravityTrigger must avoid synchronous checkVisibility() reflow');
  assert.doesNotMatch(sliderText, /dispatchEvent\([^)]*Event\(["']resize["']\)/, '_mntSec must not dispatch synthetic resize during popup open');
  assert.doesNotMatch(sliderText, /html\[data-(?:ag-lite-)?ces-slider-ready/, 'SLIDER_CSS must not gate rules on html[data-ag-lite-ces-slider-ready]');
  assert.doesNotMatch(sliderText, /if\s*\(!cachedTrackRect\)\s*_measureTrackBox/, 'applyVisualPct must not force synchronous layout via _measureTrackBox on initial mount');
  assert.match(sliderText, /data-ag-lite-ces-eff-row/, 'explicit data-ag-lite-ces-eff-row marker must replace :has()');
  assert.match(sliderText, /data-ag-lite-ces-hide-effort-sub/, 'explicit data-ag-lite-ces-hide-effort-sub marker must replace :has()');
  assert.match(sliderText, /data-ag-lite-ces-orch-tail/, 'explicit data-ag-lite-ces-orch-tail marker must replace :has()');
  assert.match(sliderText, /_lastVisualChangeKey/, 'onVisualChange must be deduplicated across animation frames');
  assert.match(sliderText, /sNode\.el\.style\.opacity\s*=\s*wantShow\s*\?\s*""\s*:\s*"0"/, 'stars visibility toggle must use compositor opacity instead of layout display');
  assert.match(sliderText, /Math\.min\(0\.033,\s*Math\.max\(0,/, 'stepFrame catch-up must remain bounded after a model-commit stall');
  assert.match(sliderText, /translate",\s*"no"/, 'section must be marked translate=no before insertion');

  // 2. Glyph cloning & lazy orchestrator bar + native popup open motion
  assert.match(glyphText, /if\s*\(isOrch\s*&&\s*!bar\)/, 'ag-lite-orchestrator-effort-bar must only be created for Orchestrator models');
  assert.match(glyphText, /cloneCachedSvgElement\(rowCacheKey/, 'syncPanelRowGlyphs should clone cached SVG nodes');
  assert.doesNotMatch(glyphText, /setAttrIfChanged\(h,\s*['"]data-ag-(?:lite-)?cs-model-menu['"]/, 'must not toggle model-menu attr on <html> during popup open');
  assert.doesNotMatch(cssText, /\[data-testid="ag-lite-orchestrator-effort-bar"\][^}]*animation:/, 'ag-lite-orchestrator-effort-bar must not inject separate fade animation on open');
  assert.doesNotMatch(cssText, /button\[data-testid="model-selector-trigger"\][^\n]*:active/, 'model-selector-trigger must keep native press feel without scale squish');
  assert.doesNotMatch(cssText, /\[data-testid="model-selector-trigger"\][^{]*\{[^}]*&:active\s*\{\s*transform\s*:\s*scale/, 'composer model-selector-trigger must not scale-shrink on :active');

  // 3. Behavioral simulation: High (1.0) -> Low (0.0) glide after a 60ms React commit stall
  const sliderApi = require(path.join(OVERLAYS_DIR, 'effort-slider.js'));
  assert.equal(typeof sliderApi.mountCodexEffortSlider, 'function');

  function makeStyle() {
    const props = new Map();
    return {
      _props: props,
      setProperty(k, v) { props.set(k, String(v)); },
      getPropertyValue(k) { return props.get(k) || ''; },
      removeProperty(k) { props.delete(k); },
    };
  }
  function makeMockEl(tag = 'div') {
    const am = new Map();
    const kids = [];
    const el = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      style: makeStyle(),
      children: kids,
      parentElement: null,
      parentNode: null,
      isConnected: true,
      listeners: new Map(),
      classList: {
        contains: (c) => String(el.className || '').split(/\s+/).includes(c),
        add: (...cs) => {
          const s = new Set(String(el.className || '').split(/\s+/).filter(Boolean));
          cs.forEach((c) => s.add(c));
          el.className = Array.from(s).join(' ');
        },
        remove: (...cs) => {
          const rm = new Set(cs);
          el.className = String(el.className || '').split(/\s+/).filter((x) => x && !rm.has(x)).join(' ');
        },
      },
      hasAttribute: (k) => am.has(k),
      setAttribute: (k, v) => am.set(k, String(v)),
      getAttribute: (k) => (am.has(k) ? am.get(k) : null),
      removeAttribute: (k) => am.delete(k),
      appendChild(c) { c.parentElement = el; c.parentNode = el; kids.push(c); return c; },
      removeChild(c) { const i = kids.indexOf(c); if (i >= 0) kids.splice(i, 1); c.parentNode = null; },
      addEventListener(type, listener) { el.listeners.set(type, listener); },
      removeEventListener(type) { el.listeners.delete(type); },
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 240, bottom: 28, width: 240, height: 28 }),
      querySelector(sel) {
        for (const k of kids) {
          if (sel === '.ces-ticks' && k.classList.contains('ces-ticks')) return k;
          const n = k.querySelector?.(sel);
          if (n) return n;
        }
        return null;
      },
      querySelectorAll: () => [],
      closest: () => null,
    };
    return el;
  }

  const rafQueue = new Map();
  const windowListeners = new Map();
  let nextFrame = 0;
  let nowTick = 1000;
  const mockWin = {
    innerWidth: 1200,
    innerHeight: 800,
    performance: { now: () => nowTick },
    requestAnimationFrame(fn) { rafQueue.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame(id) { rafQueue.delete(id); },
    addEventListener(type, listener) { windowListeners.set(type, listener); },
    removeEventListener(type) { windowListeners.delete(type); },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  const mockDoc = {
    documentElement: makeMockEl('html'),
    head: makeMockEl('head'),
    body: makeMockEl('body'),
    hidden: false,
    createElement: (t) => makeMockEl(t),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  };

  let curModel = { baseName: 'Hydrogen', effort: 'high' };
  let seatListener;
  const commits = [];
  const seatState = {
    get effortLevels() {
      return [
        { effort: 'low', label: 'Low' },
        { effort: 'medium', label: 'Medium' },
        { effort: 'high', label: 'High' },
      ];
    },
    get currentEffort() { return curModel.effort; },
    get locked() { return false; },
    get baseName() { return curModel.baseName; },
    selectEffort(item) {
      commits.push(item.effort);
      curModel = { ...curModel, effort: item.effort };
      seatListener?.();
    },
    subscribe(fn) { seatListener = fn; return () => { seatListener = undefined; }; },
  };

  const container = makeMockEl('div');
  const valEl = makeMockEl('span');
  let visCallCount = 0;
  const mounted = sliderApi.mountCodexEffortSlider({
    container,
    valueElement: valEl,
    seat: seatState,
    document: mockDoc,
    window: mockWin,
    onVisualChange: () => { visCallCount += 1; },
  });

  const rootEl = container.children[0];
  const trackEl = rootEl.children[0];
  assert.equal(trackEl.style.getPropertyValue('--ces-pct'), '1.00000', 'initial High position should be 1.0');
  const fill = trackEl.children[0].children[0].children[0];
  const fixedGradient = fill.style.background;
  const stars = trackEl.children[0].children.find((node) => node.className === 'ces-stars-clip').children[0];
  assert.equal(stars.children.filter((node) => node.hasAttribute('data-ag-lite-ces-star-live')).length, 22,
    'high-effort stars animate while the menu is idle');
  assert.doesNotMatch(sliderText, /data-(?:ag-lite-)?ces-moving/, 'little movement must not be required for ambient motion');
  const baseVisCalls = visCallCount;

  // Switch model from High -> Low after a 65ms commit stall
  curModel = { baseName: 'Neon', effort: 'low' };
  mounted.refresh();
  nowTick += 65;

  const pctHistory = [];
  const flushFrame = () => {
    const callbacks = [...rafQueue.values()];
    rafQueue.clear();
    for (const callback of callbacks) callback(nowTick);
  };
  for (let frame = 0; frame < 40 && rafQueue.size > 0; frame += 1) {
    flushFrame();
    pctHistory.push(Number(trackEl.style.getPropertyValue('--ces-pct')));
    nowTick += 16.6;
  }

  assert.ok(pctHistory.length >= 6, `expected >= 6 animated frames from High->Low, got ${pctHistory.length}`);
  assert.ok(pctHistory[0] > 0.7 && pctHistory[0] < 1.0, `first frame after 65ms stall must not teleport (got ${pctHistory[0]})`);
  assert.ok(pctHistory[1] > 0.4 && pctHistory[1] < pctHistory[0], `second frame must continue smooth decrease (got ${pctHistory[1]})`);
  assert.equal(fill.style.background, fixedGradient, 'slider movement must reuse its painted gradient');
  assert.equal(stars.children.some((node) => node.hasAttribute('data-ag-lite-ces-star-live')), false, 'zero-energy particles can sleep');
  assert.ok(visCallCount - baseVisCalls <= 2, `onVisualChange must not fire every frame during glide (fired ${visCallCount - baseVisCalls} extra times)`);

  const [clip, , rail] = trackEl.children;
  const animations = [];
  for (const el of [rail, clip.children[0], fill, clip.children[2], stars, clip.children[1]]) {
    el.animate = (frames, options) => {
      const animation = {
        frames, options, progress: 0, playState: 'running',
        effect: { getComputedTiming: () => ({ progress: animation.progress }) },
        pause() { animation.playState = 'paused'; },
        play() { animation.playState = 'running'; },
        cancel() { animation.playState = 'idle'; },
      };
      animations.push(animation);
      return animation;
    };
  }
  const fire = (type, clientX) => trackEl.listeners.get(type)({ clientX, button: 0, buttons: 1 });
  fire('pointerdown', 232);
  const forward = animations[0];
  assert.equal(animations.length, 6);
  assert.equal(trackEl.style.getPropertyValue('--ces-pct'), '1.00000');
  assert.equal(forward.frames[0].transform, 'translate3d(0%,0,0)');
  assert.ok(forward.options.duration >= 240);
  forward.progress = 0.5;
  flushFrame();
  nowTick += 65;
  fire('pointerup', 232);
  mounted.refresh();
  assert.deepEqual(commits, ['high']);
  assert.equal(animations.length, 6, 'release and host echoes must not restart the animation');
  assert.equal(trackEl.style.getPropertyValue('--ces-pct'), '1.00000');

  fire('pointerdown', 8);
  const reverse = animations[6];
  assert.equal(forward.playState, 'idle');
  assert.equal(reverse.frames[0].transform, 'translate3d(50%,0,0)');
  fire('pointerup', 8);
  assert.deepEqual(commits, ['high', 'low']);
  mockDoc.documentElement.setAttribute('data-ag-lite-cs-motion-paused', '1');
  windowListeners.get('blur')();
  assert.equal(reverse.playState, 'running', 'functional slider updates continue while decorations are paused');
  reverse.playState = 'finished';
  flushFrame();
  assert.equal(trackEl.style.getPropertyValue('--ces-pct'), '0.00000');
  assert.equal(reverse.playState, 'idle');
  mockDoc.documentElement.removeAttribute('data-ag-lite-cs-motion-paused');
  windowListeners.get('focus')();

  fire('pointerdown', 8);
  fire('pointermove', 120);
  flushFrame();
  assert.equal(trackEl.style.getPropertyValue('--ces-pct'), '0.50000', 'drag remains directly attached to the pointer');
  fire('pointerup', 120);
  assert.deepEqual(commits, ['high', 'low', 'medium']);

  curModel = { baseName: 'Orion', effort: 'high' };
  const modelGlideIndex = animations.length;
  mounted.refresh();
  const modelGlide = animations[modelGlideIndex];
  assert.equal(modelGlide.frames[0].transform, 'translate3d(50%,0,0)');
  assert.equal(modelGlide.frames[1].transform, 'translate3d(100%,0,0)');
  assert.ok(modelGlide);
  modelGlide.progress = 0.5;
  curModel = { baseName: 'Vega', effort: 'high' };
  mounted.refresh();
  assert.equal(animations.length, modelGlideIndex + 6, 'another model with the same endpoint keeps the compositor animation');
  assert.equal(modelGlide.playState, 'running');
  curModel = { baseName: 'Orion', effort: 'low' };
  mounted.refresh();
  const retarget = animations.at(-6);
  assert.equal(retarget.frames[0].transform, 'translate3d(75%,0,0)');
  assert.equal(retarget.frames[1].transform, 'translate3d(0%,0,0)');
  assert.equal(modelGlide.playState, 'idle');
  assert.deepEqual(commits, ['high', 'low', 'medium'], 'external model changes do not submit an extra effort selection');
  mounted.unmount();
});

test('model selection reuses one resolution per pointer gesture and refreshes keyboard and new targets', () => {
  const source = fs.readFileSync(path.join(OVERLAYS_DIR, 'effort-slider.js'), 'utf8');
  const helper = source.match(/^function modelActionForGesture\(resolve\) \{[\s\S]*?^\}$/m)?.[0];
  assert.ok(helper);
  const createReader = vm.runInNewContext('(' + helper + ')');
  let resolutions = 0;
  const read = createReader((target) => ({ target, resolution: ++resolutions }));
  const a = {}, b = {};
  const dispatch = (type, target, timeStamp, detail = 1) => read({ type, target, timeStamp, detail });
  const pointer = dispatch('pointerup', a, 100);
  assert.equal(dispatch('mouseup', a, 101), pointer);
  assert.equal(dispatch('click', a, 102), pointer);
  const next = dispatch('pointerdown', a, 120);
  assert.equal(dispatch('mousedown', a, 121), next);
  const release = dispatch('pointerup', a, 140);
  assert.notEqual(release, next, 'the pointer can stay down while model options change');
  assert.equal(dispatch('mouseup', a, 141), release);
  assert.notEqual(dispatch('click', a, 142, 0), release, 'keyboard activation reads fresh state');
  const firstTarget = dispatch('pointerup', a, 160);
  assert.notEqual(dispatch('mouseup', b, 161), firstTarget);
  assert.equal(dispatch('click', b, 162).target, b);
  const old = dispatch('pointerup', a, 170);
  assert.notEqual(dispatch('click', a, 500), old, 'a delayed event must read current options');
});

test('model menu enhancement waits for a paint, coalesces updates, and cancels on stop', () => {
  const { installAntigravityObserver } = require('../overlays/effort-slider.js');
  const frames = new Map();
  let nextFrame = 0;
  let mutations;
  const win = {
    requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame(id) { frames.delete(id); },
  };
  const flushFrame = () => {
    const callbacks = [...frames.values()];
    frames.clear();
    for (const callback of callbacks) callback();
  };
  const body = { nodeType: 1, closest: () => null };
  let panel = null;
  const doc = {
    body,
    getElementById: () => ({}),
    querySelector: (sel) => sel.includes('model-selector-panel') ? panel : null,
    querySelectorAll: () => [],
  };
  const applied = [];
  const ctrl = installAntigravityObserver({
    document: doc, window: win,
    MutationObserver: class {
      constructor(callback) { mutations = callback; }
      observe() {}
      disconnect() {}
    },
    onPanelSync: (target) => applied.push(target),
  });
  flushFrame();
  applied.length = 0;
  panel = { nodeType: 1, matches: (sel) => sel.includes('model-selector-panel') };
  const added = [{ type: 'childList', target: body, addedNodes: [panel] }];
  for (let i = 0; i < 20; i++) mutations(added);
  assert.equal(frames.size, 1);
  flushFrame();
  assert.deepEqual(applied, []);
  flushFrame();
  assert.deepEqual(applied, [panel]);

  mutations(added);
  ctrl.stop();
  flushFrame();
  assert.deepEqual(applied, [panel]);
});

test('Claude keeps its animation and resumes a parked worker without initializing again', async () => {
  const source = fs.readFileSync(path.join(OVERLAYS_DIR, 'effort-slider.js'), 'utf8');
  const pacerSource = source.match(/^function createClaudeFrameLoop\([^)]*\) \{[\s\S]*?^\}/m)?.[0];
  const workerSource = source.match(/^function claudeWorkerMain\(\) \{[\s\S]*?^\}/m)?.[0];
  assert.ok(pacerSource && workerSource);
  let ts = 100;
  let nextPaint;
  let nextTimer;
  let timerDelay;
  const renders = [];
  let cleared = 0;
  let disposed = 0;
  let initialized = 0;
  let backend = 'webgpu';
  const notices = [];
  const self = {
    requestAnimationFrame(callback) { nextPaint = callback; return 1; },
    cancelAnimationFrame() { nextPaint = null; },
    setTimeout(callback, ms) { nextTimer = callback; timerDelay = ms; return 2; },
    clearTimeout() { nextTimer = null; },
    postMessage(message) { notices.push(message.backend); },
    __createClaudeGpuPipeline: () => ({
      init: async () => { initialized++; return 'webgpu'; },
      getBackend: () => backend,
      render: (width, _dark, progress, clock) => renders.push({ width, progress, clock }),
      clear: () => { cleared++; },
      destroy: () => { disposed++; },
    }),
  };
  vm.runInNewContext(pacerSource + '\n' + workerSource + '\nclaudeWorkerMain();', { self, performance: { now: () => ts } });
  const send = (data) => self.onmessage({ data });
  send({ type: 'init', canvas: {}, width: 292, height: 28, dpr: 1, sweepMs: 1600 });
  await Promise.resolve();
  send({ type: 'state', active: true, fillW: 180, dark: true, intensity: 1, speed: 1, resetSweep: true });
  const paint = () => {
    const callback = nextPaint;
    nextPaint = null;
    callback(ts);
  };

  for (let frame = 1; frame <= 231; frame++) {
    ts = 100 + frame * 1000 / 144;
    paint();
  }
  assert.equal(renders.length, 231);
  assert.equal(renders.at(-1).progress, 1);
  assert.equal(nextPaint, null);
  assert.equal(timerDelay, 1000 / 30);
  const before = renders.at(-1).clock;
  for (let i = 0; i < 30; i++) {
    ts += timerDelay;
    nextTimer();
  }
  assert.equal(renders.length, 261);
  assert.ok(renders.at(-1).clock > before + .95, 'ambient phase keeps moving hands-free');

  send({ type: 'state', active: true, fillW: 121, dark: true, intensity: 0.5, speed: 1 });
  assert.equal(nextTimer, null, 'interaction should bypass the ambient timer');
  ts += 1000 / 144;
  paint();
  assert.equal(renders.at(-1).width, 121);
  send({ type: 'state', active: false, intensity: 0 });
  assert.equal(nextTimer, null);
  assert.equal(cleared, 1);
  send({ type: 'state', active: true, fillW: 121, dark: true, intensity: 1, speed: 1 });
  assert.equal(typeof nextPaint, 'function');
  send({ type: 'park' });
  assert.equal(nextPaint, null);
  assert.equal(nextTimer, null);
  assert.equal(cleared, 2);
  assert.equal(disposed, 0);
  send({ type: 'state', active: true, fillW: 205, dark: false, intensity: 1, speed: 1, resetSweep: true });
  ts += 1000 / 144;
  paint();
  assert.equal(renders.at(-1).width, 205);
  assert.ok(renders.at(-1).progress < 0.05);
  assert.equal(initialized, 1);
  const beforePause = renders.at(-1);
  send({ type: 'motion', paused: true });
  assert.equal(nextPaint, null);
  assert.equal(nextTimer, null);
  assert.equal(cleared, 2, 'preserve the visible canvas while paused');
  ts += 60000;
  send({ type: 'state', active: true, fillW: 205, dark: true, intensity: 1, speed: 1 });
  assert.equal(nextPaint, null);
  send({ type: 'motion', paused: false });
  ts += 1000 / 144;
  paint();
  assert.ok(renders.at(-1).progress > beforePause.progress);
  assert.ok(renders.at(-1).progress < 0.05, 'continue the same sweep despite the minute-long pause');
  assert.equal(renders.at(-1).clock, beforePause.clock);
  assert.deepEqual(notices, ['webgpu']);
  send({ type: 'park' });
  backend = 'none';
  send({ type: 'state', active: true, fillW: 205, dark: false, intensity: 1, speed: 1, resetSweep: true });
  assert.equal(nextPaint, null);
  assert.deepEqual(notices, ['webgpu', 'none']);
  send({ type: 'destroy' });
  assert.equal(disposed, 1);
});

test('Claude menu keeps only one parked worker and releases it when the reuse window expires', () => {
  const source = fs.readFileSync(path.join(OVERLAYS_DIR, 'effort-slider.js'), 'utf8');
  const createCache = source.match(/^function createClaudeWorkerCache\(\) \{[\s\S]*?^\}/m)?.[0];
  const timeout = source.match(/^var CLAUDE_REUSE_MS = \d+;/m)?.[0];
  assert.ok(createCache && timeout);
  let expiry;
  const cache = vm.runInNewContext(timeout + '\n' + createCache + '\ncreateClaudeWorkerCache()', {
    setTimeout(callback, delay) { assert.equal(delay, 8000); expiry = callback; return 1; },
    clearTimeout(id) { assert.equal(id, 1); expiry = null; },
  });
  const calls = [];
  const makeRecord = () => ({
    worker: { postMessage(msg) { calls.push(msg.type); }, terminate() { calls.push('terminate'); } },
    canvas: { remove() { calls.push('detach'); } },
  });
  const first = makeRecord();
  assert.equal(cache.park(first), true);
  assert.deepEqual(calls, ['park', 'detach']);
  assert.equal(cache.take(), first);
  assert.equal(expiry, null);
  assert.equal(first.worker.onerror, null);
  assert.equal(cache.park(first), true);
  assert.equal(cache.park(makeRecord()), true);
  expiry();
  assert.equal(cache.take(), null);
  assert.equal(expiry, null);
  assert.deepEqual(calls.slice(4), ['destroy', 'terminate', 'park', 'detach', 'destroy', 'terminate']);
});

test('wave span covers every live height and clears the previously uploaded tail', () => {
  const width = 146;
  const rows = 51;
  const wave = createWaveField(width, rows, () => 0.42);
  const uploaded = new Float32Array(width * rows);
  let previous = { revision: 0, start: 0, end: 0 };
  let partial = false;
  let wasActive = false;
  wave.disturb(6, 6, 1);
  for (let frame = 0; frame < 720; frame++) {
    if (frame < 30) wave.skimmer(6 + frame, 6, 0.7);
    wave.advance(1 / 60);
    const next = {};
    wave.writeRange(next);
    if (next.revision !== previous.revision) {
      const start = previous.end && next.end ? Math.min(previous.start, next.start) : (previous.end ? previous.start : next.start);
      const end = Math.max(previous.end, next.end);
      if (end > start) {
        partial ||= end - start < uploaded.length;
        uploaded.set(wave.height.subarray(start, end), start);
      }
      previous = next;
    }
    assert.ok(uploaded.every((height, index) => height === wave.height[index]));
    if (wasActive && !wave.active()) break;
    wasActive ||= wave.active();
  }
  assert.ok(partial && wasActive);
  assert.equal(wave.active(), false);
  assert.equal(previous.end, 0);
  wave.advance(1 / 15);
  const still = {};
  wave.writeRange(still);
  assert.deepEqual(still, previous);
});

test('sidebar selection already painted requires no repeated geometry reads', () => {
  const previousDoc = globalThis.document;
  let rectReads = 0;
  const row = {
    getAttribute: (key) => ({ 'data-selected': 'true', 'data-cascade-id': 'selected' }[key] ?? null),
    getBoundingClientRect: () => { rectReads++; return { width: 100, height: 24, top: 0, left: 0 }; },
  };
  const sidebar = { querySelectorAll: () => [row] };
  globalThis.document = { body: {}, querySelector: () => sidebar, querySelectorAll: () => [] };
  const ctl = createChoreoEffectsController();
  const flags = { sidebar: true };
  try {
    const initial = ctl.measure(flags);
    assert.ok(initial.sidebarMeasurement);
    ctl.apply(initial, flags);
    for (let i = 0; i < 60; i++) assert.equal(ctl.measure(flags).sidebarMeasurement, null);
    assert.equal(rectReads, 1);
  } finally {
    ctl.destroy();
    globalThis.document = previousDoc;
  }
});

test('streaming code updates skip previous blocks and finalize the current block after generation', () => {
  const { createCodeBlockFoldController } = require('../overlays/codeblock-fold.js');
  function makeNode(tag) {
    const attrs = new Map();
    const children = [];
    return {
      tagName: tag.toUpperCase(),
      className: '',
      isConnected: true,
      children,
      get firstElementChild() { return children[0]; },
      appendChild(child) { children.push(child); },
      setAttribute: (key, val) => attrs.set(key, val),
      getAttribute: (key) => attrs.get(key) ?? null,
      addEventListener() {},
      querySelector: () => null,
    };
  }
  const makePre = () => {
    const pre = makeNode('pre');
    const card = makeNode('div');
    const header = makeNode('div');
    const body = makeNode('div');
    header.className = 'border-b';
    header.querySelector = () => header.firstElementChild;
    let reads = 0;
    body.querySelectorAll = () => { reads++; return { length: 60 }; };
    pre.appendChild(card);
    card.appendChild(header);
    card.appendChild(body);
    return { pre, header, reads: () => reads };
  };
  const { pre: oldPre, reads: oldReads } = makePre();
  const { pre: newPre, reads: newReads, header: newHeader } = makePre();
  let active = true;
  let fullScans = 0;
  const conv = {
    contains: (node) => [oldPre, newPre].includes(node),
    querySelectorAll: (selector) => {
      if (selector === 'pre') {
        fullScans++;
        return [oldPre, newPre];
      }
      return [{ querySelectorAll: () => [newPre] }];
    },
  };
  const prevDoc = globalThis.document;
  const ctrl = createCodeBlockFoldController({});
  globalThis.document = {
    createElement: makeNode,
    querySelector: (selector) => selector.includes('conversation-view') ? conv : active ? {} : null,
    querySelectorAll: () => [],
  };
  try {
    ctrl.sync();
    assert.equal(oldReads(), 1);
    assert.equal(newReads(), 0);
    ctrl.sync([newPre]);
    assert.equal(oldReads(), 1);
    assert.equal(newReads(), 0);
    active = false;
    ctrl.sync([]);
    assert.equal(newReads(), 1);
    assert.equal(newHeader.firstElementChild.getAttribute('data-lines'), '60');
    assert.equal(fullScans, 1);
  } finally {
    ctrl.destroy();
    globalThis.document = prevDoc;
  }
});

test('shared horizon moves the same Worker and canvases and coalesces home pointer samples', () => {
  const styles = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');
  assert.match(styles, /\.agy-home\.animate-fade-in,\.agy-home > \.animate-fade-in\.h-full\)\{animation:none !important;\}/);
  assert.doesNotMatch(styles, /ag-lite-home-reveal|data-ag-cs-ripple-preview/);
  const hostScript = fs.readFileSync(path.join(OVERLAYS_DIR, 'home-ripple-host.js'), 'utf8');
  let geometry = 0;
  let paneWidth = 700;
  let resizeObserver;
  const frames = new Map();
  let counter = 0;
  const messages = [];
  const timers = new Map();
  let terminated = 0;
  let workersCreated = 0;
  let worker;
  const makeNode = (tag) => {
    const attrs = new Map();
    const listeners = new Map();
    return {
      tagName: tag.toUpperCase(),
      style: {},
      isConnected: true,
      listeners,
      setAttribute(key, value) { attrs.set(key, value); },
      getAttribute(key) { return attrs.get(key) ?? null; },
      hasAttribute(key) { return attrs.has(key); },
      removeAttribute(key) { attrs.delete(key); },
      addEventListener(key, callback) { listeners.set(key, callback); },
      removeEventListener(key) { listeners.delete(key); },
      appendChild() {},
      insertBefore(node) { node.isConnected = true; },
      remove() { this.isConnected = false; },
      querySelector: () => null,
      transferControlToOffscreen: () => ({}),
      get clientWidth() { geometry++; return paneWidth; },
      get clientHeight() { geometry++; return 375; },
      getBoundingClientRect: () => ({ top: 0, left: 0, width: 700, height: 375 }),
    };
  };
  const home = makeNode('div');
  const window = Object.assign(makeNode('window'), { devicePixelRatio: 1 });
  const document = Object.assign(makeNode('document'), {
    hidden: false,
    body: makeNode('body'),
    documentElement: makeNode('html'),
    createElement: makeNode,
    querySelector: (selector) => selector === '.agy-home' ? home : null,
  });
  const ctx = vm.createContext({
    window,
    document,
    HTMLCanvasElement: class { transferControlToOffscreen() {} },
    setTimeout(callback, ms) { timers.set(++counter, { callback, ms }); return counter; },
    clearTimeout(id) { timers.delete(id); },
    Worker: class {
      constructor() { worker = this; workersCreated++; }
      postMessage(message) { messages.push(message); }
      terminate() { terminated++; }
    },
    Blob,
    OffscreenCanvas: class {},
    URL: { createObjectURL: () => 'blob:ripple', revokeObjectURL() {} },
    ResizeObserver: class {
      constructor(callback) { resizeObserver = callback; }
      observe() {}
      disconnect() {}
    },
    performance,
    requestAnimationFrame(callback) { frames.set(++counter, callback); return counter; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  vm.runInContext(hostScript, ctx);
  const rippleCore = {
    RIPPLE: { cellWidth: 7, cellHeight: 15 },
    createHomeFrameLoop, createConversationHorizon, createAnimationClock,
    createRippleWorkerSource: () => '',
  };
  const ctrl = ctx.__agPrismLiteHomeRippleHost.createHomeRippleController({
    rippleCore,
    isAllowed: () => true,
    isDestroyed: () => false,
    isDarkTheme: () => true,
    motionReduced: () => false,
    setAttrIfChanged: (node, key, value) => node.setAttribute(key, value),
  });
  const flushFrame = () => {
    const current = [...frames.values()];
    frames.clear();
    for (const callback of current) callback();
  };
  ctrl.sync(home);
  assert.equal(workersCreated, 0);
  flushFrame();
  assert.equal(geometry, 2);
  assert.equal(workersCreated, 1);
  assert.deepEqual(messages.map(message => message.type), ['init']);
  const { host } = ctrl.getMount();
  assert.equal(host.getAttribute('data-ag-lite-ripple-presented'), null);
  worker.onmessage({ data: { type: 'ready', glowMode: 'webgpu-pending', fieldMode: 'webgpu-pending' } });
  assert.equal(host.getAttribute('data-ag-lite-ripple-presented'), null);
  worker.onmessage({ data: { type: 'frame-ready', glow: true, field: false, glowMode: 'webgpu' } });
  assert.equal(host.getAttribute('data-ag-lite-ripple-presented'), null, 'a single layer does not complete the prime');
  worker.onmessage({ data: { type: 'frame-ready', glow: true, field: true, fieldMode: 'webgpu' } });
  assert.equal(host.getAttribute('data-ag-lite-ripple-presented'), '1');
  const glow = ctrl.getMount().glowCanvas;
  for (const width of [720, 740, 760, 780]) {
    paneWidth = width;
    resizeObserver();
    flushFrame();
  }
  assert.equal(messages.filter(message => message.type === 'resize').length, 0, 'keep the existing surface during the drag');
  assert.equal(timers.size, 1);
  const [resizeTimer, resizeTask] = timers.entries().next().value;
  timers.delete(resizeTimer);
  resizeTask.callback();
  flushFrame();
  assert.equal(messages.at(-1).type, 'resize');
  assert.equal(messages.at(-1).width, 780);
  assert.equal(ctrl.getMount().glowCanvas, glow);
  worker.onmessage({ data: { type: 'renderer-recovering', glow: true } });
  assert.equal(host.getAttribute('data-ag-lite-ripple-recovering'), '1');
  worker.onmessage({ data: { type: 'frame-ready', glow: true, field: true, glowMode: 'webgpu' } });
  assert.equal(host.getAttribute('data-ag-lite-ripple-recovering'), null);
  const conversation = makeNode('div');
  ctrl.sync(conversation, true, true);
  assert.equal(ctrl.getMount().glowCanvas, glow);
  assert.equal(host.getAttribute('data-ag-lite-ripple-surface'), 'conversation');
  assert.equal(conversation.listeners.size, 0);
  assert.equal(home.listeners.size, 0);
  assert.equal(messages.at(-1).running, true);
  flushFrame();
  assert.equal(messages.at(-1).height, 120);
  assert.equal(messages.at(-1).cols, 0);
  const calls = messages.length;
  ctrl.sync(conversation, true, true);
  assert.equal(messages.length, calls, 'unchanged Agent updates must not message the Worker');
  ctrl.sync(home);
  assert.equal(conversation.getAttribute('data-ag-lite-glow-seat'), null);
  assert.equal(host.getAttribute('data-ag-lite-ripple-surface'), null);
  assert.equal(ctrl.getMount().glowCanvas, glow);
  assert.equal(workersCreated, 1);
  window.listeners.get('blur')?.();
  document.hidden = true;
  document.listeners.get('visibilitychange')?.();
  assert.equal(messages.filter(msg => msg.type === 'park').length, 0);
  document.hidden = false;
  for (let clientX = 0; clientX < 50; clientX++) home.listeners.get('pointermove')({ clientX, clientY: 50 });
  assert.deepEqual(messages.filter((message) => message.type === 'pointerMove').map((message) => message.x), [0]);
  flushFrame();
  assert.deepEqual(messages.filter((message) => message.type === 'pointerMove').map((message) => message.x), [0, 49]);
  home.listeners.get('pointermove')({ clientX: 60, clientY: 50 });
  assert.deepEqual(messages.filter((message) => message.type === 'pointerMove').map((message) => message.x), [0, 49, 60]);
  flushFrame();
  ctrl.setMotionPaused(true);
  ctrl.setMotionPaused(true);
  assert.deepEqual(messages.filter(msg => msg.type === 'motion').map(msg => msg.paused), [true]);
  home.listeners.get('pointermove')({ clientX: 95, clientY: 50 });
  assert.equal(frames.size, 0);
  assert.equal(host.getAttribute('data-ag-lite-ripple-presented'), '1');
  ctrl.setMotionPaused(false);
  flushFrame();
  assert.deepEqual(messages.filter(msg => msg.type === 'motion').map(msg => msg.paused), [true, false]);
  home.listeners.get('pointermove')({ clientX: 99, clientY: 50 });
  ctrl.park();
  assert.equal(frames.size, 0);
  assert.equal(terminated, 0);
  assert.equal(host.isConnected, false);
  assert.equal(home.listeners.size, 0);
  const newHome = makeNode('div');
  ctrl.sync(newHome);
  assert.equal(ctrl.getMount().host, host);
  assert.equal(host.isConnected, true);
  assert.equal(newHome.listeners.size, 3);
  ctrl.destroy();
  assert.equal(terminated, 1, 'dispose releases the retained Worker');
  assert.equal(workersCreated, 1);
  assert.equal(timers.size, 0);

  ctrl.sync(newHome);
  flushFrame();
  const pending = ctrl.getMount().host;
  ctrl.park();
  assert.equal(messages.at(-1).type, 'finishPrime', 'leaving before first paint must complete that render off-route');
  assert.equal(pending.getAttribute('data-ag-lite-ripple-priming'), '1');
  worker.onmessage({ data: { type: 'frame-ready', glow: true, field: true, glowMode: 'webgpu', fieldMode: 'webgpu' } });
  assert.equal(pending.isConnected, false);
  ctrl.sync(home);
  assert.equal(ctrl.getMount().host, pending);
  assert.equal(workersCreated, 2);
  worker.onmessage({ data: { type: 'gpu-recovery-failed' } });
  flushFrame();
  assert.equal(workersCreated, 3, 'retry with a fresh Worker when the canvas cannot change backend');
  assert.equal(messages.at(-1).type, 'init');
  assert.equal(messages.at(-1).skipWebGPU, true);
  assert.equal(ctrl.getMount().host, pending);
  ctrl.destroy();
});


test('home frame deadlines retain 60 FPS across 60, 120, 144, and 240 Hz without catch-up draws', () => {
  for (const refreshRate of [60, 120, 144, 240]) {
    let callback = null;
    let renders = 0;
    const loop = createHomeFrameLoop(
      (next) => { callback = next; return 1; },
      () => { callback = null; },
      () => { renders++; },
    );
    loop.start();
    for (let i = 0; i < refreshRate * 5; i++) callback(100 + i * 1000 / refreshRate);
    assert.equal(renders, 300);
    callback(6800);
    assert.equal(renders, 301, 'drop missed frames after a stall');
    loop.stop();
    assert.equal(callback, null);
  }
});

test('background motion setting follows window focus and visibility, including an unfocused mount', () => {
  const source = fs.readFileSync(path.join(OVERLAYS_DIR, 'theme-runtime.js'), 'utf8');
  const run = (enabled) => {
    const window = new EventTarget();
    const document = new EventTarget();
    const attributes = new Map();
    const notifications = [];
    let focused = false;
    Object.assign(document, {
      hidden: false,
      hasFocus: () => focused,
      body: {},
      head: { appendChild() {} },
      documentElement: {
        getAttribute: (key) => attributes.get(key),
        hasAttribute: (key) => attributes.has(key),
        setAttribute: (key, value) => attributes.set(key, value),
        removeAttribute: (key) => attributes.delete(key),
      },
      getElementById: () => null,
      createElement: () => ({ setAttribute() {} }),
      querySelector: () => null,
      querySelectorAll: () => [],
    });
    const context = vm.createContext({
      document, window, Event,
      requestAnimationFrame: () => 1,
      cancelAnimationFrame() {},
      __agPrismLiteGeminiRipple: {
        createGeminiRippleController: () => ({ sync() {}, setMotionPaused: (paused) => notifications.push(paused) }),
      },
    });
    vm.runInContext(source, context);
    const dispose = context.__obsidianPrismLiteMount('', { themeMode: 'dark', pauseMotionInBackground: enabled });
    const attr = () => attributes.get('data-ag-lite-cs-motion-paused');
    assert.equal(attr(), enabled ? '1' : undefined);
    window.dispatchEvent(new Event('blur'));
    assert.deepEqual(notifications, enabled ? [true] : []);
    focused = true;
    window.dispatchEvent(new Event('focus'));
    assert.equal(attr(), undefined);
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    assert.equal(attr(), enabled ? '1' : undefined, 'focus must not wake a hidden window');
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    assert.deepEqual(notifications, enabled ? [true, false, true, false] : []);
    focused = false;
    window.dispatchEvent(new Event('blur'));
    dispose();
    assert.equal(attr(), undefined);
  };
  run(true);
  run(false);
});

test('active horizon swells in strength and height before settling to the idle visuals', () => {
  const frames = [];
  const renderer = {
    mode: 'webgpu',
    draw(now, options) { frames.push({ ...options }); return true; },
    pause() {},
  };
  const horizon = createConversationHorizon();
  horizon.setRunning(true, 100);
  horizon.draw(renderer, 700, false, 1, 'default', false);
  horizon.draw(renderer, 1900, false, 1, 'default', false);
  assert.ok(frames[0].strength - frames[1].strength >= 0.19);
  assert.ok(frames[0].reach - frames[1].reach >= 0.13);
  assert.ok(frames[0].reach > 0.85 && frames[1].reach > 0.72);
  assert.ok(frames[0].speed > 2);
  horizon.setRunning(false, 1900);
  horizon.draw(renderer, 2600, false, 1, 'default', false);
  assert.equal(frames[2].strength, 0.35);
  assert.equal(frames[2].reach, 0.49);
  assert.equal(frames[2].speed, 0);
  assert.equal(horizon.isActive(), false);
});

test('one Worker switches from 60 FPS home glyphs to 30 FPS horizon and a frozen idle frame', () => {
  const source = createRippleWorkerSource();
  const layoutStart = source.lastIndexOf('\nlet glowCanvas = null;');
  assert.ok(layoutStart > 0);
  let frame;
  let now = 100;
  let glyphDraws = 0;
  let glowDraws = 0;
  let glowTime;
  let glowMounts = 0;
  let fieldMounts = 0;
  let gpuLoss;
  const frameSignals = [];
  const renderer = (draw) => ({
    mode: 'webgpu',
    resize() {},
    invalidate() {},
    draw(time) { draw(time); return true; },
    dispose() {},
  });
  const self = {
    requestAnimationFrame(callback) { frame = callback; return 1; },
    cancelAnimationFrame() { frame = null; },
    postMessage(message) { frameSignals.push(message.type); },
    close() {},
    core: {
      createHomeFrameLoop,
      createConversationHorizon,
      createAnimationClock: () => createAnimationClock(() => now),
      createWaveField: () => ({ advance() {} }),
      onWebGPUDeviceLost(listener) { gpuLoss = listener; return () => { gpuLoss = null; }; },
      mountBrandHorizonGlow() { glowMounts++; return renderer((time) => { glowDraws++; glowTime = time; }); },
      createGlyphField() { fieldMounts++; return { ...renderer(() => { glyphDraws++; }), mode: 'webgl2' }; },
    },
  };
  vm.runInNewContext('const core = self.core;\n' + source.slice(layoutStart), { self, performance: { now: () => now } });
  self.onmessage({ data: {
    type: 'init', glowCanvas: {}, rippleCanvas: {}, width: 700, height: 375,
    pw: 700, ph: 375, cols: 100, rows: 25, ambientScale: 1,
  } });
  assert.equal(glyphDraws, 1, 'submit the first available frame before requesting a vsync');
  for (let i = 0; i < 598; i++) {
    now = 100 + (i + 2) * 1000 / 120;
    assert.ok(frame, 'home must stay scheduled while idle');
    frame(now);
  }
  assert.equal(glyphDraws, 300);
  assert.equal(glowDraws, 300);
  assert.deepEqual(frameSignals, ['ready', 'frame-ready']);
  self.onmessage({ data: { type: 'park' } });
  assert.equal(frame, null);
  self.onmessage({ data: { type: 'theme' } });
  assert.equal(frame, null, 'messages while parked must not restart the loop');
  self.onmessage({ data: { type: 'resume' } });
  frame(now + 1000);
  assert.equal(glyphDraws, 301);
  assert.equal(glowDraws, 301);

  self.onmessage({ data: { type: 'resume', conversation: true, running: true } });
  assert.equal(frame, null, 'the new surface first updates its dimensions');
  self.onmessage({ data: { type: 'resize', width: 700, height: 120, cols: 0, rows: 0 } });
  const beforeRunning = glowDraws;
  const start = now;
  for (let i = 0; i < 600; i++) {
    now = start + (i + 1) * 1000 / 120;
    assert.ok(frame);
    frame(now);
  }
  assert.equal(glowDraws - beforeRunning, 150);
  assert.equal(glyphDraws, 301, 'the conversation must never draw home glyphs');
  const beforePauseTime = glowTime;
  const beforePauseDraws = glowDraws;
  self.onmessage({ data: { type: 'motion', paused: true } });
  self.onmessage({ data: { type: 'theme' } });
  self.onmessage({ data: { type: 'surface', conversation: true, running: false, suspended: true } });
  self.onmessage({ data: { type: 'surface', conversation: true, running: true, suspended: true } });
  now += 60000;
  assert.equal(frame, null, 'theme and Agent changes cannot wake a paused Worker');
  assert.equal(glowDraws, beforePauseDraws);
  self.onmessage({ data: { type: 'motion', paused: false } });
  assert.equal(frame, null);
  self.onmessage({ data: { type: 'surface', conversation: true, running: true, suspended: false } });
  now += 1000 / 30;
  frame(now);
  assert.ok(glowTime > beforePauseTime && glowTime < beforePauseTime + 75);
  self.onmessage({ data: { type: 'surface', conversation: true, running: false } });
  for (let i = 0; i < 120 && frame; i++) {
    now += 1000 / 120;
    const tick = frame;
    frame = null;
    tick(now);
  }
  assert.equal(frame, null, 'stop scheduling after the glow eases to idle');
  self.onmessage({ data: { type: 'theme' } });
  const tick = frame;
  frame = null;
  tick(now + 100);
  assert.equal(frame, null, 'idle theme changes redraw exactly once');
  const beforeResize = glowDraws;
  self.onmessage({ data: { type: 'resize', width: 620, height: 120, cols: 0, rows: 0 } });
  assert.equal(glowDraws, beforeResize, 'resize is painted on the scheduled frame');
  now += 150;
  const repaint = frame;
  frame = null;
  repaint(now);
  assert.equal(glowDraws, beforeResize + 1);
  assert.equal(frame, null, 'an idle conversation redraws once at the new size');

  gpuLoss();
  assert.equal(glowMounts, 2);
  assert.equal(fieldMounts, 1, 'a live WebGL2 glyph layer survives WebGPU loss');
  assert.deepEqual(frameSignals.slice(-3), ['renderer-recovering', 'ready', 'frame-ready']);
  assert.equal(frame, null, 'idle recovery redraws without restarting the continuous loop');
  self.onmessage({ data: { type: 'surface', conversation: true, running: true } });
  assert.ok(frame, 'another Agent run should wake the same renderer');
  self.onmessage({ data: { type: 'surface', conversation: true, running: true, suspended: true } });
  assert.equal(frame, null, 'the hidden conversation must stop submitting frames');
  gpuLoss();
  assert.equal(frameSignals.at(-1), 'gpu-recovery-failed', 'repeated loss asks the host for a different backend');
  self.onmessage({ data: { type: 'dispose' } });
  assert.equal(frame, null);
  assert.equal(gpuLoss, null);
});

test('home ripple forwards 60/120 FPS target to Worker init/resume and main-thread frame loop', () => {
  const hostScript = fs.readFileSync(path.join(OVERLAYS_DIR, 'home-ripple-host.js'), 'utf8');
  const rippleCore = {
    RIPPLE: { cellWidth: 7, cellHeight: 15 },
    createHomeFrameLoop,
    createConversationHorizon,
    createAnimationClock,
    createRippleWorkerSource: () => '',
  };
  const messages = [];
  const fpsCalls = [];
  const frames = new Map();
  let counter = 0;
  let targetFps = 120;

  const makeNode = (tag = 'div') => {
    const attrs = new Map();
    const listeners = new Map();
    return {
      tagName: tag.toUpperCase(),
      style: {},
      isConnected: true,
      listeners,
      setAttribute(key, value) { attrs.set(key, value); },
      getAttribute(key) { return attrs.get(key) ?? null; },
      hasAttribute(key) { return attrs.has(key); },
      removeAttribute(key) { attrs.delete(key); },
      addEventListener(key, callback) { listeners.set(key, callback); },
      removeEventListener(key) { listeners.delete(key); },
      appendChild() {},
      insertBefore(node) { node.isConnected = true; },
      remove() { this.isConnected = false; },
      querySelector: () => null,
      transferControlToOffscreen: () => ({}),
      get clientWidth() { return 700; },
      get clientHeight() { return 375; },
      getBoundingClientRect: () => ({ top: 0, left: 0, width: 700, height: 375 }),
    };
  };

  const home = makeNode('div');
  const conv = makeNode('div');
  const ctx = vm.createContext({
    window: Object.assign(makeNode('window'), { devicePixelRatio: 1 }),
    document: Object.assign(makeNode('document'), {
      hidden: false,
      body: makeNode('body'),
      documentElement: makeNode('html'),
      createElement: makeNode,
      querySelector: () => null,
    }),
    HTMLCanvasElement: class { transferControlToOffscreen() {} },
    setTimeout,
    clearTimeout,
    Worker: class {
      postMessage(message) { messages.push(message); }
      terminate() {}
    },
    Blob,
    OffscreenCanvas: class {},
    URL: { createObjectURL: () => 'blob:fps', revokeObjectURL() {} },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    performance,
    requestAnimationFrame(cb) { frames.set(++counter, cb); return counter; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  vm.runInContext(hostScript, ctx);
  const trackedLoopCore = {
    ...rippleCore,
    createHomeFrameLoop(req, cancel, draw) {
      const loop = rippleCore.createHomeFrameLoop(req, cancel, draw);
      return {
        start: () => loop.start(),
        stop: () => loop.stop(),
        setFps(fps) { fpsCalls.push(fps); return loop.setFps(fps); },
      };
    },
  };
  const ctrl = ctx.__agPrismLiteHomeRippleHost.createHomeRippleController({
    rippleCore: trackedLoopCore,
    isAllowed: () => true,
    isDestroyed: () => false,
    isDarkTheme: () => true,
    motionReduced: () => false,
    getTargetFps: () => targetFps,
    setAttrIfChanged: (node, key, value) => node.setAttribute(key, value),
  });
  const flush = () => {
    const cbs = [...frames.values()];
    frames.clear();
    for (const cb of cbs) cb();
  };

  ctrl.sync(home);
  assert.equal(fpsCalls.at(-1), 120);
  flush();
  assert.equal(messages.find((m) => m.type === 'init')?.homeFps, 120);
  ctrl.sync(conv, true, true);
  assert.equal(fpsCalls.at(-1), 30);
  targetFps = 60;
  ctrl.sync(home, false, false);
  assert.equal(fpsCalls.at(-1), 60);
  assert.equal(messages.filter((m) => m.type === 'resume').at(-1)?.homeFps, 60);
  ctrl.sync(conv, true, true);
  assert.equal(fpsCalls.at(-1), 30);
  targetFps = 0;
  ctrl.sync(home, false, false);
  assert.equal(fpsCalls.at(-1), 0);
  assert.equal(messages.filter((m) => m.type === 'resume').at(-1)?.homeFps, 0);
  ctrl.destroy();
});

test('createHomeFrameLoop runs uncapped at native refresh rate when fps is 0 and stops cleanly on false', () => {
  let nextId = 0;
  const scheduled = new Map();
  let drawCount = 0;
  let shouldContinue = true;

  const loop = createHomeFrameLoop(
    (cb) => {
      const id = ++nextId;
      scheduled.set(id, cb);
      return id;
    },
    (id) => { scheduled.delete(id); },
    () => {
      drawCount += 1;
      return shouldContinue;
    }
  );

  loop.setFps(0);
  loop.start();
  assert.equal(scheduled.size, 1);

  for (let i = 1; i <= 5; i += 1) {
    const cbs = [...scheduled.values()];
    scheduled.clear();
    for (const cb of cbs) cb(i * 2.7);
  }
  assert.equal(drawCount, 5, 'uncapped mode must draw on every rAF tick without skipping 360Hz intervals');
  assert.equal(scheduled.size, 1);

  shouldContinue = false;
  const lastCbs = [...scheduled.values()];
  scheduled.clear();
  for (const cb of lastCbs) cb(18.9);
  assert.equal(drawCount, 6);
  assert.equal(scheduled.size, 0, 'loop must stop scheduling once draw returns false');
});

test('choreo streaming uses CSS Custom Highlight API when available, skips pre blocks, and clears on pause/destroy', () => {
  const choreoText = fs.readFileSync(path.join(OVERLAYS_DIR, 'choreo-effects.js'), 'utf8');
  let now = 0;
  let nextTimer = 0;
  let nextRaf = 0;
  const timers = new Map();
  const rafs = new Map();
  const observers = [];
  const highlights = new Map();

  class MockHighlight {
    constructor() { this.ranges = new Set(); }
    add(r) { this.ranges.add(r); }
    delete(r) { this.ranges.delete(r); }
    get size() { return this.ranges.size; }
  }

  const mkEl = (tag, attrs = {}) => {
    const map = new Map(Object.entries(attrs));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      childNodes: [],
      parentElement: null,
      isConnected: true,
      getAttribute: (k) => map.get(k) ?? null,
      setAttribute: (k, v) => map.set(k, String(v)),
      hasAttribute: (k) => map.has(k),
      removeAttribute: (k) => map.delete(k),
      matches: () => false,
      closest: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      appendChild(child) {
        child.parentElement = this;
        child.isConnected = true;
        this.childNodes.push(child);
        return child;
      },
    };
    return el;
  };

  const mkText = (text, parent = null) => ({
    nodeType: 3,
    data: text,
    parentElement: parent,
    isConnected: true,
  });

  const conv = mkEl('div', { 'data-testid': 'conversation-view' });
  const reply = mkEl('div', { 'data-testid': 'planner-response-text' });
  const p = mkEl('p');
  const pre = mkEl('pre');
  const codeText = mkText('const x = 1;', pre);
  const proseText = mkText('Hello', p);
  p.appendChild(proseText);
  pre.appendChild(codeText);
  reply.appendChild(p);
  reply.appendChild(pre);
  conv.appendChild(reply);
  const cancelBtn = mkEl('button', { 'data-testid': 'input-cancel-button' });

  const doc = {
    hidden: false,
    body: mkEl('body'),
    createRange() {
      return {
        start: 0,
        end: 0,
        node: null,
        setStart(n, o) { this.node = n; this.start = o; },
        setEnd(n, o) { this.node = n; this.end = o; },
      };
    },
    querySelector(sel) {
      if (sel === '[data-testid="input-cancel-button"]') return cancelBtn;
      if (sel === '[data-testid="conversation-view"]') return conv;
      return null;
    },
    querySelectorAll(sel) {
      if (sel.includes('planner-response-text')) return [reply];
      return [];
    },
  };
  conv.querySelectorAll = doc.querySelectorAll;

  const ctx = vm.createContext({
    document: doc,
    CSS: { highlights },
    Highlight: MockHighlight,
    MutationObserver: class {
      constructor(cb) { this.cb = cb; this.disconnected = false; observers.push(this); }
      observe() {}
      disconnect() { this.disconnected = true; }
    },
    performance: { now: () => now },
    setTimeout(cb, ms) { const id = ++nextTimer; timers.set(id, { cb, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(cb) { const id = ++nextRaf; rafs.set(id, cb); return id; },
    cancelAnimationFrame(id) { rafs.delete(id); },
  });
  vm.runInContext(choreoText, ctx);
  const choreo = ctx.__agPrismLiteChoreo.createChoreoEffectsController();
  const flushRafs = () => {
    const list = [...rafs.values()];
    rafs.clear();
    for (const cb of list) cb(now);
  };

  try {
    choreo.sync({ conv: true });
    assert.equal(p.getAttribute('data-ag-lite-block-in'), null, 'Highlight API mode must not set block fade attr');
    assert.equal(observers.length, 1);

    // CharacterData append on prose text fades via Highlight f0 and coalesces within 64ms
    proseText.data = 'Hello world';
    observers[0].cb([{ type: 'characterData', target: proseText }]);
    assert.equal(highlights.get('ag-lite-stream-f0').size, 1);
    const [firstRange] = highlights.get('ag-lite-stream-f0').ranges;
    assert.equal(firstRange.start, 5);
    assert.equal(firstRange.end, 11);

    now = 30;
    proseText.data = 'Hello world!';
    observers[0].cb([{ type: 'characterData', target: proseText }]);
    assert.equal(highlights.get('ag-lite-stream-f0').size, 1);
    assert.equal(firstRange.end, 12);

    // Code inside <pre> must be ignored
    codeText.data = 'const x = 123;';
    observers[0].cb([{ type: 'characterData', target: codeText }]);
    assert.equal(highlights.get('ag-lite-stream-f0').size, 1);

    // Advance across buckets and finish after 280ms
    now = 60;
    flushRafs();
    assert.equal(highlights.get('ag-lite-stream-f0').size, 0);
    assert.equal(highlights.get('ag-lite-stream-f1').size, 1);

    now = 300;
    for (const [id, t] of [...timers.entries()]) { timers.delete(id); t.cb(); }
    flushRafs();
    for (let b = 0; b < 5; b++) assert.equal(highlights.get(`ag-lite-stream-f${b}`).size, 0);

    // Added paragraph text fades in and clears immediately on pause
    const p2 = mkEl('p');
    const t2 = mkText('Next line', p2);
    p2.appendChild(t2);
    reply.appendChild(p2);
    observers[0].cb([{ type: 'childList', target: reply, addedNodes: [p2] }]);
    assert.equal(highlights.get('ag-lite-stream-f0').size, 1);

    choreo.setMotionPaused(true);
    for (let b = 0; b < 5; b++) assert.equal(highlights.get(`ag-lite-stream-f${b}`).size, 0);

    choreo.destroy();
    assert.equal(observers[0].disconnected, true);
    assert.equal(highlights.size, 0);
  } finally {
    choreo.destroy();
  }
});

test('theme-runtime self-heals root style and stylesheet if stripped externally while active, and stays clean after dispose', () => {
  const source = fs.readFileSync(path.join(OVERLAYS_DIR, 'theme-runtime.js'), 'utf8');
  const window = new EventTarget();
  const document = new EventTarget();
  const htmlAttrs = new Map();
  const observers = [];
  let headChildren = [];

  const htmlEl = {
    getAttribute: (k) => (htmlAttrs.has(k) ? htmlAttrs.get(k) : null),
    hasAttribute: (k) => htmlAttrs.has(k),
    setAttribute: (k, v) => htmlAttrs.set(k, String(v)),
    removeAttribute: (k) => htmlAttrs.delete(k),
  };

  let createdStyle = null;
  const makeStyleEl = () => {
    const attrs = new Map();
    const el = {
      id: '',
      textContent: '',
      get isConnected() { return headChildren.includes(el); },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      remove() { headChildren = headChildren.filter((x) => x !== el); },
    };
    return el;
  };

  Object.assign(document, {
    hidden: false,
    hasFocus: () => true,
    body: { className: 'theme-dark' },
    head: {
      appendChild(el) {
        if (!headChildren.includes(el)) headChildren.push(el);
        return el;
      },
    },
    documentElement: htmlEl,
    getElementById: (id) => headChildren.find((el) => el.id === id) || null,
    createElement: (tag) => {
      if (tag === 'style') {
        createdStyle = makeStyleEl();
        return createdStyle;
      }
      return { setAttribute() {} };
    },
    querySelector: () => null,
    querySelectorAll: () => [],
  });

  class MockObserver {
    constructor(cb) { this.cb = cb; this.target = null; this.disconnected = false; observers.push(this); }
    observe(target) { this.target = target; }
    disconnect() { this.disconnected = true; }
  }

  const context = vm.createContext({
    document,
    window,
    Event,
    MutationObserver: MockObserver,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
  });
  vm.runInContext(source, context);
  const dispose = context.__obsidianPrismLiteMount('html[data-ag-lite-cs-style]{color:red;}', {
    themeMode: 'dark',
    palette: 'obsidian',
    motionLevel: 'standard',
  });

  assert.equal(htmlAttrs.get('data-ag-lite-cs-style'), '1');
  assert.equal(htmlAttrs.get('data-ag-lite-cs-theme'), 'dark');
  assert.ok(document.getElementById('ag-prism-lite-style'));
  assert.equal(createdStyle.getAttribute('data-ag-lite-owned'), '1');

  const htmlObserver = observers.find((o) => o.target === htmlEl);
  assert.ok(htmlObserver, 'should observe html root attributes for external removal');

  // Simulate external cleanup removing root attribute and <style>
  htmlEl.removeAttribute('data-ag-lite-cs-style');
  htmlEl.removeAttribute('data-ag-lite-cs-theme');
  createdStyle.remove();
  assert.equal(document.getElementById('ag-prism-lite-style'), null);

  htmlObserver.cb([]);

  assert.equal(htmlAttrs.get('data-ag-lite-cs-style'), '1');
  assert.equal(htmlAttrs.get('data-ag-lite-cs-theme'), 'dark');
  assert.equal(htmlAttrs.get('data-ag-lite-cs-palette'), 'obsidian');
  assert.ok(document.getElementById('ag-prism-lite-style'), 'stylesheet must be restored');

  // Normal disposal must disconnect observer and leave DOM clean without re-applying
  dispose();
  assert.equal(htmlObserver.disconnected, true);
  assert.equal(htmlAttrs.has('data-ag-lite-cs-style'), false);
  assert.equal(document.getElementById('ag-prism-lite-style'), null);
});

test('native toast-root styling preserves native absolute stacking, overflow bridge, and inner padding', () => {
  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');
  const match = cssText.match(/& :is\(\.agy-toast,\.toast-root\)\{([\s\S]*?)&::before\{([^}]*)\}\}/);
  assert.ok(match, 'prism-theme.css must keep the :is(.agy-toast,.toast-root) surface rule');
  const containerDecls = match[1];
  const beforeDecls = match[2];
  assert.doesNotMatch(containerDecls, /\bposition\s*:/, 'toast root must keep native position:absolute stacking');
  assert.doesNotMatch(containerDecls, /\boverflow\s*:/, 'toast root must not clip ::after hover bridge or content');
  assert.doesNotMatch(containerDecls, /\bpadding-left\s*:/, 'toast root must not squeeze Toast.Content width or break height measurement');
  assert.match(beforeDecls, /top:9px;bottom:9px;/, 'accent bar must stay inset inside rounded corners without overflow:hidden');
});

test('antigravity-vortex helpers and gemini-ripple style routing switch cleanly between home vortex and conversation glow', () => {
  assert.equal(resolveVortexTheme(false, 'follow').colorScheme, 1);
  assert.equal(resolveVortexTheme(false, 'follow').color1, '#2c64ed');
  assert.equal(resolveVortexTheme(true, 'follow').colorScheme, 0);
  assert.equal(resolveVortexTheme(true, 'follow').color1, '#5b8cff');
  assert.equal(resolveVortexTheme(true, 'mono').color1, '#cbd5e1');
  assert.equal(smootherstep(0), 0);
  assert.equal(smootherstep(1), 1);
  assert.ok(Math.abs(breathingRadius(0) - 0.195) < 1e-6);
  const pts = samplePoissonPoints(120, 10, 12, 20);
  assert.ok(pts.length > 20, 'Poisson sampler should populate home point distribution');

  function mkNode(attrs = {}) {
    const am = new Map(Object.entries(attrs));
    return {
      children: [],
      parentElement: null,
      setAttribute(k, v) { am.set(k, String(v)); },
      getAttribute(k) { return am.has(k) ? am.get(k) : null; },
      querySelector: () => null,
      querySelectorAll: () => [],
      closest: () => null,
    };
  }

  const home = mkNode();
  const greeting = mkNode({ 'data-testid': 'home-greeting' });
  greeting.parentElement = home;
  home.children.push(greeting);
  const convSeat = mkNode();
  const convView = mkNode({ 'data-testid': 'conversation-view' });
  convView.querySelectorAll = () => [{ textContent: 'reply ready' }];
  convSeat.children.push(convView);
  convView.parentElement = convSeat;

  let showGreeting = true;
  let showConv = false;
  const prevDoc = globalThis.document;
  globalThis.document = {
    querySelector(sel) {
      if (sel.includes('home-greeting') && showGreeting) return greeting;
      if (sel.includes('conversation-view') && showConv) return convView;
      return null;
    },
  };

  try {
    let style = 'vortex';
    let allowVortexInit = true;
    const calls = [];
    const vortexCanvas = mkNode();
    let vortexRoot = null;
    const mockHostMod = {
      createHomeRippleController() {
        return {
          sync(...args) { calls.push(['host:sync', args.length, Boolean(args[1]), Boolean(args[2])]); },
          park() { calls.push(['host:park']); },
          refreshTheme() { calls.push(['host:theme']); },
          setMotionPaused(p) { calls.push(['host:paused', p]); },
          triggerLiftoffBurst() { calls.push(['host:liftoff']); },
          triggerTideSwell() { calls.push(['host:swell']); },
          unmount() { calls.push(['host:unmount']); },
          destroy() { calls.push(['host:destroy']); },
          getMount: () => null,
        };
      },
    };
    const mockVortexMod = {
      createAntigravityVortexController() {
        return {
          sync(el) {
            if (!allowVortexInit) {
              vortexRoot = null;
              calls.push(['vortex:fail']);
              return false;
            }
            vortexRoot = el;
            calls.push(['vortex:sync']);
            return true;
          },
          park() {
            vortexRoot = null;
            calls.push(['vortex:park']);
          },
          refreshTheme() { calls.push(['vortex:theme']); },
          setMotionPaused(p) { calls.push(['vortex:paused', p]); },
          triggerLiftoffBurst() { calls.push(['vortex:liftoff']); },
          triggerTideSwell() { calls.push(['vortex:swell']); },
          unmount() { vortexRoot = null; calls.push(['vortex:unmount']); },
          destroy() { vortexRoot = null; calls.push(['vortex:destroy']); },
          getMount: () => ({ canvas: vortexCanvas, root: vortexRoot }),
        };
      },
    };

    const ctl = createGeminiRippleController({
      rippleCore: {},
      homeRippleHost: mockHostMod,
      antigravityVortex: mockVortexMod,
      getHomeRippleStyle: () => style,
      isAllowed: () => true,
    });

    // Home page mounts vortex and parks glyph host
    ctl.sync({ isRunning: false });
    assert.deepEqual(calls.slice(-2), [['host:park'], ['vortex:sync']]);
    assert.equal(vortexCanvas.getAttribute('data-ag-lite-ripple-stage'), 'idle');

    // Thinking triggers tide swell on active vortex
    ctl.sync({ isRunning: true });
    assert.equal(vortexCanvas.getAttribute('data-ag-lite-ripple-stage'), 'thinking');
    assert.ok(calls.some((c) => c[0] === 'vortex:swell'));

    // Composer burst routes to active vortex; theme/pause propagate to both
    ctl.triggerLiftoffBurst();
    assert.deepEqual(calls.at(-1), ['vortex:liftoff']);
    ctl.refreshTheme();
    ctl.setMotionPaused(true);
    assert.ok(calls.some((c) => c[0] === 'vortex:theme'));
    assert.ok(calls.some((c) => c[0] === 'vortex:paused' && c[1] === true));

    // Entering an existing conversation parks vortex and keeps shared conversation horizon glow
    showGreeting = false;
    showConv = true;
    calls.length = 0;
    ctl.sync({ isRunning: true });
    assert.deepEqual(calls, [['vortex:park'], ['host:sync', 3, true, true]]);

    // Returning to New Conversation with WebGL2 unavailable falls back cleanly to glyph host
    showGreeting = true;
    showConv = false;
    allowVortexInit = false;
    calls.length = 0;
    ctl.sync({ isRunning: false });
    assert.deepEqual(calls, [['host:park'], ['vortex:fail'], ['host:sync', 1, false, false]]);

    // Switching back to glyph parks vortex explicitly
    style = 'glyph';
    calls.length = 0;
    ctl.sync({ isRunning: false });
    assert.deepEqual(calls, [['vortex:park'], ['host:sync', 1, false, false]]);

    ctl.destroy();
    assert.ok(calls.some((c) => c[0] === 'host:destroy'));
    assert.ok(calls.some((c) => c[0] === 'vortex:destroy'));
  } finally {
    globalThis.document = prevDoc;
  }
});

test('sidebar styling scales with Antigravity root font-size without hardcoded px locks', () => {
  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');

  const sidebarStart = cssText.indexOf('&[data-ag-lite-cs-sidebar="on"]{');
  const compactStart = cssText.indexOf('&[data-ag-lite-cs-sidebar="on"][data-ag-lite-cs-sidebar-compact="on"]{');
  const collapsedStart = cssText.indexOf('&[data-ag-lite-cs-sidebar="on"][data-ag-lite-cs-sidebar-collapsed="1"]');
  assert.ok(sidebarStart >= 0 && compactStart > sidebarStart && collapsedStart > compactStart);

  const normalBlock = cssText
    .slice(sidebarStart, compactStart)
    .replace(/&\s*\[data-testid="app-icon-new-conversation-button"\]\s*svg\{[^}]*\}/, '');
  const compactBlock = cssText
    .slice(compactStart, collapsedStart)
    .replace(/&\s*svg\[data-project-glyph\]\{[^}]*\}/, '');
  const collapsedEnd = cssText.indexOf('\n}', collapsedStart);
  const collapsedBlock = cssText.slice(collapsedStart, collapsedEnd);

  assert.doesNotMatch(normalBlock, /font-size\s*:\s*\d+(?:\.\d+)?px/i, 'normal sidebar rules must not lock font-size in px');
  assert.doesNotMatch(normalBlock, /(?:^|[{;])\s*height\s*:\s*\d+(?:\.\d+)?px/i, 'normal sidebar rows/headers must not lock height in px');

  assert.doesNotMatch(compactBlock, /font-size\s*:\s*\d+(?:\.\d+)?px/i, 'compact sidebar rules must not lock font-size in px');
  assert.doesNotMatch(compactBlock, /line-height\s*:\s*\d+(?:\.\d+)?px/i, 'compact sidebar rules must not lock line-height in px');
  assert.doesNotMatch(compactBlock, /(?:^|[{;])\s*height\s*:\s*\d+(?:\.\d+)?px/i, 'compact sidebar rows/headers must not lock height in px');
  assert.match(compactBlock, /font-size\s*:\s*calc\([^;]*rem\)/i, 'compact sidebar should scale proportionally with rem');

  assert.match(collapsedBlock, /font-size\s*:\s*0\s*!important/i, 'collapsed icon-rail must still hide labels');

  const moreBtnMatch = cssText.match(/& \.ag-cs-sb-more-btn\{[^}]+\}/);
  assert.ok(moreBtnMatch, 'ag-cs-sb-more-btn rule must exist');
  assert.doesNotMatch(moreBtnMatch[0], /font-size\s*:\s*\d+(?:\.\d+)?px/i);
  assert.doesNotMatch(moreBtnMatch[0], /(?:^|[{;])\s*height\s*:\s*\d+(?:\.\d+)?px/i);

  const tabMatch = cssText.match(/\.ag-lite-sb-tab\s*\{([^}]+)\}/);
  assert.ok(tabMatch, 'ag-lite-sb-tab rule must exist');
  assert.match(tabMatch[1], /font-size\s*:\s*calc\([^;]*rem\)/i);
  assert.doesNotMatch(tabMatch[1], /font-size\s*:\s*\d+(?:\.\d+)?px/i);
  assert.doesNotMatch(tabMatch[1], /line-height\s*:\s*\d+(?:\.\d+)?px/i);
  assert.doesNotMatch(tabMatch[1], /(?:^|[{;])\s*height\s*:\s*\d+(?:\.\d+)?px/i);
});

test('sidebar-switcher anchors below native plugins-section (including async mount), never hides plugins, and keeps sticky conversations header aligned on scroll', () => {
  function makeNode(tag, attrs = {}, cls = '') {
    const attrMap = new Map(Object.entries(attrs));
    const children = [];
    const styleProps = new Map();
    const style = {
      transform: '',
      position: '',
      gap: '',
      setProperty(k, v) { styleProps.set(k, String(v)); },
      getPropertyValue(k) { return styleProps.get(k) || ''; },
      removeProperty(k) { styleProps.delete(k); },
    };
    const el = {
      tagName: tag.toUpperCase(),
      className: cls,
      children,
      style,
      scrollTop: 0,
      textContent: '',
      parentElement: null,
      ownerDocument: null,
      listeners: {},
      classList: {
        contains: (c) => String(el.className || '').split(/\s+/).includes(c),
      },
      get firstElementChild() { return children[0] || null; },
      get firstChild() { return children[0] || null; },
      get nextElementSibling() {
        if (!el.parentElement) return null;
        const idx = el.parentElement.children.indexOf(el);
        return idx >= 0 ? el.parentElement.children[idx + 1] || null : null;
      },
      get isConnected() { return Boolean(el.parentElement); },
      setAttribute(k, v) { attrMap.set(k, String(v)); },
      getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
      hasAttribute(k) { return attrMap.has(k); },
      removeAttribute(k) { attrMap.delete(k); },
      appendChild(c) {
        c.remove?.();
        c.parentElement = el;
        children.push(c);
        return c;
      },
      insertBefore(n, ref) {
        n.remove?.();
        n.parentElement = el;
        const idx = children.indexOf(ref);
        if (idx >= 0) children.splice(idx, 0, n);
        else children.unshift(n);
        return n;
      },
      remove() {
        if (el.parentElement) {
          const i = el.parentElement.children.indexOf(el);
          if (i >= 0) el.parentElement.children.splice(i, 1);
          el.parentElement = null;
        }
      },
      contains(other) {
        let cur = other;
        while (cur) {
          if (cur === el) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      addEventListener(evt, fn) { (el.listeners[evt] ||= []).push(fn); },
      removeEventListener(evt, fn) {
        if (!el.listeners[evt]) return;
        el.listeners[evt] = el.listeners[evt].filter((f) => f !== fn);
      },
      getBoundingClientRect() { return { height: el.getAttribute('data-index') === '0' ? 26 : 35 }; },
      querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(',').map((s) => s.trim());
        function matches(node) {
          return parts.some((s) => {
            if (s.startsWith('.')) return node.className.split(/\s+/).includes(s.slice(1));
            if (s.includes('[aria-haspopup="menu"]')) return node.getAttribute('aria-haspopup') === 'menu';
            const m = /^\[([a-z0-9-]+)(?:="([^"]*)")?\]$/i.exec(s);
            if (m) return m[2] !== undefined ? node.getAttribute(m[1]) === m[2] : node.hasAttribute(m[1]);
            return false;
          });
        }
        function walk(node) {
          for (const child of node.children) {
            if (matches(child)) out.push(child);
            walk(child);
          }
        }
        walk(el);
        return out;
      },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
    };
    return el;
  }

  const split = makeNode('div', { 'data-testid': 'sidebar-split' });
  const sidebar = makeNode('div', { role: 'navigation' });
  const navWrap = makeNode('div');
  const navItems = makeNode('div', { 'data-testid': 'sidebar-navigation-items' });
  navWrap.appendChild(navItems);

  const outerFlexScroller = makeNode('div', {}, 'flex-1 min-h-0 overflow-y-auto flex flex-col py-3');
  outerFlexScroller.style.gap = '16px';

  const pluginsSection = makeNode('div', { 'data-testid': 'plugins-section' }, 'flex flex-col gap-0.5 px-2');
  const pluginHdr = makeNode('div', { 'data-testid': 'plugins-section-header' });
  const pluginEntry = makeNode('div', { 'data-testid': 'plugin-sidebar-sortable-item' });
  pluginsSection.appendChild(pluginHdr);
  pluginsSection.appendChild(pluginEntry);

  const listWrapper = makeNode('div', {}, 'w-full relative flex-1 min-h-0 h-full');
  const listRelative = makeNode('div', {}, 'relative h-full w-full');
  const scroller = makeNode('div', { 'data-testid': 'conversation-list-sidebar' });
  const listInner = makeNode('div');

  const rowProjHdr = makeNode('div', { 'data-index': '0' });
  const projSecHdr = makeNode('div', { 'data-testid': 'section-header' });
  projSecHdr.textContent = '项目';
  projSecHdr.appendChild(makeNode('button', { 'aria-haspopup': 'menu' }));
  rowProjHdr.appendChild(projSecHdr);

  const rowProjItem = makeNode('div', { 'data-index': '1' });
  rowProjItem.style.transform = 'translateY(26px)';

  const rowConvHdr = makeNode('div', { 'data-index': '2' });
  rowConvHdr.style.position = 'absolute';
  rowConvHdr.style.transform = 'translateY(26px)';
  const convSecHdr = makeNode('div', { 'data-testid': 'section-header' });
  convSecHdr.textContent = '对话';
  rowConvHdr.appendChild(convSecHdr);

  const rowConvItem = makeNode('div', { 'data-index': '3' });
  rowConvItem.style.transform = 'translateY(52px)';

  listInner.appendChild(rowProjHdr);
  listInner.appendChild(rowProjItem);
  listInner.appendChild(rowConvHdr);
  listInner.appendChild(rowConvItem);
  scroller.appendChild(listInner);
  listRelative.appendChild(scroller);
  listWrapper.appendChild(listRelative);
  outerFlexScroller.appendChild(listWrapper);
  sidebar.appendChild(navWrap);
  sidebar.appendChild(outerFlexScroller);
  split.appendChild(sidebar);

  const doc = {
    defaultView: {
      getComputedStyle: (el) => {
        if (el === outerFlexScroller) return { overflowY: 'auto', display: 'flex', flexDirection: 'column', rowGap: '16px' };
        if (el === scroller) return { overflowY: 'auto', display: 'block', flexDirection: '', rowGap: '0px' };
        return { overflowY: 'visible', display: 'block', flexDirection: '', rowGap: '0px' };
      },
    },
    createElement: (t) => makeNode(t),
    querySelector: (s) => (s.includes('sidebar-split') ? split : split.querySelector(s)),
    querySelectorAll: (s) => split.querySelectorAll(s),
  };
  const assignDoc = (node) => {
    node.ownerDocument = doc;
    for (const c of node.children) assignDoc(c);
  };
  assignDoc(split);
  assignDoc(pluginsSection);

  const prevDoc = globalThis.document;
  const prevObserver = globalThis.MutationObserver;
  const observerRecords = new Map();
  globalThis.MutationObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(target) { this.target = target; observerRecords.set(target, this); }
    disconnect() { observerRecords.delete(this.target); }
  };
  globalThis.document = doc;

  try {
    let curLang = 'en';
    const ctl = createSidebarSwitcherController({ getLanguage: () => curLang, isEnabled: () => true });
    ctl.sync();

    // Case A: No native plugins yet -> mounts inside outerFlexScroller directly before listWrapper
    const switcher = outerFlexScroller.querySelector('.ag-lite-sb-tabs-wrap');
    assert.ok(switcher, 'switcher should mount inside outerFlexScroller');
    assert.equal(switcher.getAttribute('data-ag-lite-sb-in-flex'), '1');
    assert.deepEqual(outerFlexScroller.children, [switcher, listWrapper]);
    assert.equal(switcher.querySelector('[data-tab="projects"]').textContent, 'Projects');
    assert.equal(switcher.querySelector('[data-tab="conversations"]').textContent, 'Chats');

    // Initial startup on conversations tab aligns immediately and marks conv header
    assert.equal(rowConvHdr.getAttribute('data-ag-lite-sb-conv-hdr'), '1');
    assert.equal(listInner.style.getPropertyValue('--ag-lite-sb-offset'), '-26px');
    assert.equal(rowProjHdr.style.getPropertyValue('--ag-lite-sb-filter-pull'), '-26px');

    // Scroll down: host flips rowConvHdr to position:sticky and clears transform -> offset MUST remain -26px!
    rowConvHdr.style.position = 'sticky';
    rowConvHdr.style.transform = '';
    observerRecords.get(rowConvHdr).cb([{ target: rowConvHdr, type: 'attributes' }]);
    assert.equal(listInner.style.getPropertyValue('--ag-lite-sb-offset'), '-26px', 'must not clear offset when conversation header turns sticky on scroll');

    // Scroll back to top: offset remains -26px seamlessly
    rowConvHdr.style.position = 'absolute';
    rowConvHdr.style.transform = 'translateY(26px)';
    observerRecords.get(rowConvHdr).cb([{ target: rowConvHdr, type: 'attributes' }]);
    assert.equal(listInner.style.getPropertyValue('--ag-lite-sb-offset'), '-26px');

    // Case B: Native plugins-section mounts asynchronously later before listWrapper
    outerFlexScroller.insertBefore(pluginsSection, listWrapper);
    // Simulate MutationObserver firing on outerFlexScroller right after React inserts pluginsSection
    observerRecords.get(outerFlexScroller).cb([{ target: outerFlexScroller, type: 'childList', addedNodes: [pluginsSection] }]);
    assert.deepEqual(outerFlexScroller.children, [pluginsSection, switcher, listWrapper], 'plugins-section must always stay above the switcher');

    // Switching between projects and conversations never hides plugins-section
    curLang = 'zh-CN';
    ctl.setTab('projects');
    assert.equal(pluginsSection.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(pluginEntry.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(rowConvHdr.getAttribute('data-ag-lite-sb-conv-hdr'), null);
    assert.equal(switcher.querySelector('[data-tab="projects"]').textContent, '项目');
    assert.equal(switcher.querySelector('[data-tab="conversations"]').textContent, '对话');

    ctl.setTab('conversations');
    assert.equal(pluginsSection.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(pluginEntry.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(rowConvHdr.getAttribute('data-ag-lite-sb-conv-hdr'), '1');

    ctl.destroy();
    assert.equal(observerRecords.size, 0);
  } finally {
    globalThis.MutationObserver = prevObserver;
    globalThis.document = prevDoc;
  }

  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');
  assert.match(cssText, /\[data-ag-lite-tab\]\s*>\s*\[data-ag-lite-sb-conv-hdr="1"\]\s*\{[^}]*position:\s*sticky\s*!important/i);
  assert.match(cssText, /\[data-ag-lite-tab\]\s*>\s*\[data-ag-lite-sb-filter-aligned="1"\]\s*\{[^}]*position:\s*sticky\s*!important/i);
  assert.match(cssText, /\[data-ag-lite-tab\]\s*>\s*\[data-ag-lite-group\]:not\(\[data-ag-lite-sb-conv-hdr="1"\]\)/);
});

test('slash-command / mention popup menu keeps opaque surface and is excluded from composer wrapper transparent reset', () => {
  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');
  const stripStart = cssText.indexOf('/* 3. Native Rounded Composer Outer Ring');
  const stripEnd = cssText.indexOf('html[data-ag-lite-cs-style][data-ag-lite-cs-composer="on"] [data-testid="agent-input-box"] > .surface-composer {');
  assert.ok(stripStart >= 0 && stripEnd > stripStart);
  const stripBlock = cssText.slice(stripStart, stripEnd);
  assert.match(stripBlock, /:not\(\[data-mention-menu\]\)/);
  assert.match(stripBlock, /:not\(\[role="listbox"\]\)/);
  assert.match(stripBlock, /:not\(\[data-testid="slash-command-menu"\]\)/);
  assert.match(cssText, /html\[data-ag-lite-cs-style\]\s*\[data-mention-menu\]\s*\{[^}]*background-color:\s*var\(--card/i);
  assert.match(cssText, /html\[data-ag-lite-cs-style\]\s*\[data-mention-menu\]\s*\{[^}]*z-index:\s*40\s*!important/i);
});

test('rgbToHex ignores transparent colors and syncTitleBarOverlay climbs past transparent title-menu-bar in light mode', () => {
  assert.equal(rgbToHex('rgba(0, 0, 0, 0)'), null);
  assert.equal(rgbToHex('rgb(0 0 0 / 0)'), null);
  assert.equal(rgbToHex('transparent'), null);
  assert.equal(rgbToHex('rgb(244, 247, 251)'), '#F4F7FB');
  assert.equal(rgbToHex('rgba(11, 11, 14, 0.95)'), '#0B0B0E');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevGetCS = globalThis.getComputedStyle;
  const prevMutObs = globalThis.MutationObserver;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  const makeSimple = (tag) => {
    const attrs = new Map();
    const children = [];
    const node = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      style: {},
      children,
      parentElement: null,
      get isConnected() { return true; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      appendChild(c) { c.parentElement = node; children.push(c); return c; },
      remove() {},
      closest() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
    };
    return node;
  };

  const html = makeSimple('html');
  const head = makeSimple('head');
  const body = makeSimple('body');
  body.className = 'theme-light';
  const parentBarWrap = makeSimple('div');
  const bar = makeSimple('div');
  parentBarWrap.appendChild(bar);
  body.appendChild(parentBarWrap);
  html.appendChild(head);
  html.appendChild(body);

  const overlayCalls = [];
  globalThis.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.getComputedStyle = (el) => {
    if (el === bar) return { backgroundColor: 'rgba(0, 0, 0, 0)' };
    if (el === parentBarWrap) return { backgroundColor: 'rgb(244, 247, 251)' };
    if (el === html) {
      return {
        getPropertyValue: (k) => (k === '--background' ? '#F4F7FB' : k === '--sidebar' ? '#E8EEF6' : ''),
      };
    }
    return { backgroundColor: '' };
  };
  globalThis.document = {
    documentElement: html,
    head,
    body,
    hidden: false,
    hasFocus: () => true,
    createElement: (t) => makeSimple(t),
    getElementById: () => null,
    querySelector: (sel) => (sel.includes('title-menu-bar') ? bar : null),
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  globalThis.window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    electronNative: {
      setTitleBarOverlay: (opts) => overlayCalls.push(opts),
    },
  };

  let dispose = null;
  try {
    dispose = mountThemeRuntime('', { themeMode: 'auto', palette: 'obsidian', lightPreset: 'crystal' }, '1.6.7');
    assert.ok(overlayCalls.length >= 1, 'should sync title bar overlay on mount');
    assert.deepEqual(overlayCalls[0], { color: '#F4F7FB', symbolColor: '#1E1C18' });
  } finally {
    try { dispose?.(); } catch {}
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.getComputedStyle = prevGetCS;
    globalThis.MutationObserver = prevMutObs;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});

test('repo-picker parses owner/repo safely, formats submenu/parent menus and project pills without altering React text, and cleans up on destroy', () => {
  assert.deepEqual(parseOwnerRepo('antigravity-dock-plugins-community/obsidian-prism-lite'), {
    owner: 'antigravity-dock-plugins-community',
    repo: 'obsidian-prism-lite',
    full: 'antigravity-dock-plugins-community/obsidian-prism-lite',
  });
  assert.equal(parseOwnerRepo('antigravity-dock-plugins-community/...'), null);
  assert.equal(parseOwnerRepo('src/components/Button.tsx'), null);
  assert.equal(parseOwnerRepo('GitHub 仓库'), null);

  function matchAtom(node, sel) {
    if (!sel) return false;
    if (sel.startsWith('.')) return String(node.className || '').split(/\s+/).includes(sel.slice(1));
    const tagMatch = /^([a-z]+)/i.exec(sel);
    if (tagMatch && node.tagName !== tagMatch[1].toUpperCase()) return false;
    const parts = [];
    const attrRe = /\[([a-z0-9-]+)(?:([*^$~|]?=)"([^"]*)")?\]/gi;
    let m;
    while ((m = attrRe.exec(sel)) !== null) parts.push(m);
    if (!tagMatch && parts.length === 0) return false;
    return parts.every(([, name, op, val]) => {
      if (!op) return node.hasAttribute(name);
      const cur = node.getAttribute(name);
      if (cur === null) return false;
      if (op === '=') return cur === val;
      if (op === '*=') return cur.includes(val);
      return false;
    });
  }

  function matchSimple(node, rawSel) {
    return rawSel.split(',').map((s) => s.trim()).some((sel) => {
      const chain = sel.split(/\s+/).filter(Boolean);
      if (chain.length === 0) return false;
      if (!matchAtom(node, chain[chain.length - 1])) return false;
      let cur = node.parentElement;
      for (let i = chain.length - 2; i >= 0; i--) {
        while (cur && !matchAtom(cur, chain[i])) cur = cur.parentElement;
        if (!cur) return false;
        cur = cur.parentElement;
      }
      return true;
    });
  }

  function makeNode(tag, attrs = {}, text = '') {
    const attrMap = new Map(Object.entries(attrs));
    const children = [];
    const node = {
      tagName: tag.toUpperCase(),
      className: attrs.class || '',
      style: {},
      children,
      parentElement: null,
      _text: text,
      get textContent() {
        return children.length ? children.map((c) => c.textContent).join('') : node._text;
      },
      set textContent(v) {
        node._text = String(v);
      },
      get isConnected() {
        let cur = node;
        while (cur.parentElement) cur = cur.parentElement;
        return cur === rootDocEl;
      },
      setAttribute(k, v) {
        attrMap.set(k, String(v));
        if (k === 'class') node.className = String(v);
      },
      getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
      hasAttribute(k) { return attrMap.has(k); },
      removeAttribute(k) { attrMap.delete(k); },
      appendChild(c) {
        c.parentElement = node;
        children.push(c);
        return c;
      },
      matches(sel) { return matchSimple(node, sel); },
      closest(sel) {
        let cur = node;
        while (cur) {
          if (matchSimple(cur, sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children) {
            if (matchSimple(c, sel)) out.push(c);
            walk(c);
          }
        };
        walk(node);
        return out;
      },
      querySelector(sel) { return node.querySelectorAll(sel)[0] || null; },
    };
    attrMap.delete('class');
    return node;
  }

  const rootDocEl = makeNode('html');
  const body = makeNode('body');
  rootDocEl.appendChild(body);

  // 1. Submenu popup (.agy-overlay > [role="menu"] > wrap > [role="menuitem"])
  const submenuOverlay = makeNode('div', { class: 'agy-overlay' });
  const submenuRole = makeNode('div', { role: 'menu' });
  const searchInput = makeNode('input', { placeholder: 'Search Repositories...' });
  const listWrap = makeNode('div', { class: 'w-56' });

  const row1 = makeNode('div', { role: 'menuitem', class: 'agy-overlay-item' });
  const svg1 = makeNode('svg');
  const slot1 = makeNode('div', { class: 'min-w-0 flex-1' });
  const label1 = makeNode('span', { class: 'truncate' }, 'antigravity-dock-plugins-community/obsidian-prism-lite');
  slot1.appendChild(label1);
  row1.appendChild(svg1);
  row1.appendChild(slot1);

  const row2 = makeNode('div', { role: 'menuitem', class: 'agy-overlay-item' });
  const label2 = makeNode('span');
  const orgPart = makeNode('span', {}, 'antigravity-dock-plugins-community');
  const slashPart = makeNode('span', {}, '/');
  const repoPart = makeNode('span', {}, 'antigravity-hans');
  label2.appendChild(orgPart);
  label2.appendChild(slashPart);
  label2.appendChild(repoPart);
  row2.appendChild(label2);

  listWrap.appendChild(row1);
  listWrap.appendChild(row2);
  submenuRole.appendChild(searchInput);
  submenuRole.appendChild(listWrap);
  submenuOverlay.appendChild(submenuRole);
  body.appendChild(submenuOverlay);

  // 2. Parent workspace menu
  const parentOverlay = makeNode('div', { class: 'agy-overlay' });
  const parentRowCurrent = makeNode('div', { role: 'menuitem', class: 'agy-overlay-item' });
  const parentLabel = makeNode('span', { class: 'truncate' }, 'antigravity-dock-plugins-community/obsidian-prism-lite');
  parentRowCurrent.appendChild(parentLabel);
  const parentRowGithub = makeNode('div', { role: 'menuitem', class: 'agy-overlay-item' }, 'GitHub 仓库');
  parentOverlay.appendChild(parentRowCurrent);
  parentOverlay.appendChild(parentRowGithub);
  body.appendChild(parentOverlay);

  // 3. Excluded model menu must never be touched
  const modelPanel = makeNode('div', { 'data-testid': 'model-selector-panel', class: 'agy-overlay' });
  const modelInput = makeNode('input', { placeholder: 'Search Repositories...' });
  const modelRow = makeNode('div', { role: 'menuitem' });
  modelRow.appendChild(makeNode('span', {}, 'org/should-stay-untouched'));
  modelPanel.appendChild(modelInput);
  modelPanel.appendChild(modelRow);
  body.appendChild(modelPanel);

  // 4. Composer toolbar: project pill vs git branch pill
  const inputBox = makeNode('div', { 'data-testid': 'agent-input-box' });
  const toolbar = makeNode('div');
  const projectBtn = makeNode('button');
  const projectPillLabel = makeNode('span', {}, 'antigravity-dock-plugins-community/obsidian-prism-lite');
  projectBtn.appendChild(projectPillLabel);
  const branchBtn = makeNode('button');
  const branchPillLabel = makeNode('span', {}, 'feat/auth-flow');
  branchBtn.appendChild(branchPillLabel);
  toolbar.appendChild(projectBtn);
  toolbar.appendChild(branchBtn);
  inputBox.appendChild(toolbar);
  body.appendChild(inputBox);

  const prevDoc = globalThis.document;
  const prevMutObs = globalThis.MutationObserver;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  const observerMap = new Map();
  let nextRaf = 1;
  const rafQueue = new Map();

  globalThis.MutationObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(target) { this.target = target; observerMap.set(target, this); }
    disconnect() { observerMap.delete(this.target); }
  };
  globalThis.requestAnimationFrame = (fn) => { const id = nextRaf++; rafQueue.set(id, fn); return id; };
  globalThis.cancelAnimationFrame = (id) => { rafQueue.delete(id); };
  globalThis.document = rootDocEl;

  try {
    assert.equal(classifyMenu(modelPanel), null);
    const ctl = createRepoPickerController({ isEnabled: () => true });
    ctl.sync(rootDocEl);

    // Submenu marked with repo-first attributes without touching native textContent
    assert.equal(submenuOverlay.getAttribute('data-ag-lite-repo-menu'), 'submenu');
    assert.equal(submenuRole.getAttribute('data-ag-lite-repo-wrap'), '1');
    assert.equal(listWrap.getAttribute('data-ag-lite-repo-wrap'), '1');
    assert.equal(row1.getAttribute('data-ag-lite-repo-row'), '1');
    assert.equal(row1.getAttribute('title'), 'antigravity-dock-plugins-community/obsidian-prism-lite');
    assert.equal(slot1.getAttribute('data-ag-lite-repo-slot'), '1');
    assert.equal(label1.getAttribute('data-ag-lite-repo-label'), '1');
    assert.equal(label1.getAttribute('data-ag-lite-repo'), 'obsidian-prism-lite');
    assert.equal(label1.getAttribute('data-ag-lite-org'), 'antigravity-dock-plugins-community');
    assert.equal(label1.textContent, 'antigravity-dock-plugins-community/obsidian-prism-lite');

    // Multi-span repo label hides inner child spans non-destructively
    assert.equal(label2.getAttribute('data-ag-lite-repo'), 'antigravity-hans');
    assert.equal(orgPart.getAttribute('data-ag-lite-repo-hidden-child'), '1');
    assert.equal(repoPart.getAttribute('data-ag-lite-repo-hidden-child'), '1');

    // Parent menu marked as 'parent'
    assert.equal(parentOverlay.getAttribute('data-ag-lite-repo-menu'), 'parent');
    assert.equal(parentLabel.getAttribute('data-ag-lite-repo'), 'obsidian-prism-lite');

    // Model menu untouched
    assert.equal(modelPanel.getAttribute('data-ag-lite-repo-menu'), null);
    assert.equal(modelRow.getAttribute('data-ag-lite-repo-row'), null);

    // Known project pill formatted; unrelated git branch pill only gets tooltip and is not split
    assert.equal(projectBtn.getAttribute('data-ag-lite-repo-pill-btn'), '1');
    assert.equal(projectPillLabel.getAttribute('data-ag-lite-repo-pill'), '1');
    assert.equal(projectPillLabel.getAttribute('data-ag-lite-repo'), 'obsidian-prism-lite');
    assert.equal(branchBtn.getAttribute('data-ag-lite-repo-pill-btn'), null);
    assert.equal(branchPillLabel.getAttribute('data-ag-lite-repo-pill'), null);
    assert.equal(branchBtn.getAttribute('title'), 'feat/auth-flow');

    // Live search filtering clears non-repo empty state and updates matched repo
    label1.textContent = 'No repositories found';
    observerMap.get(submenuOverlay).cb([{ type: 'characterData', target: label1 }]);
    for (const [, fn] of Array.from(rafQueue.entries())) {
      rafQueue.clear();
      fn();
    }
    assert.equal(submenuOverlay.getAttribute('data-ag-lite-repo-menu'), 'submenu', 'search input keeps submenu width even when 0 matches');
    assert.equal(row1.getAttribute('data-ag-lite-repo-row'), null);
    assert.equal(label1.getAttribute('data-ag-lite-repo-label'), null);

    // Destroy cleans all marks and disconnects observers
    ctl.destroy();
    assert.equal(observerMap.size, 0);
    assert.equal(submenuOverlay.getAttribute('data-ag-lite-repo-menu'), null);
    assert.equal(label2.getAttribute('data-ag-lite-repo-label'), null);
    assert.equal(orgPart.getAttribute('data-ag-lite-repo-hidden-child'), null);
    assert.equal(projectBtn.getAttribute('data-ag-lite-repo-pill-btn'), null);
    assert.equal(projectBtn.getAttribute('title'), null);
  } finally {
    globalThis.document = prevDoc;
    globalThis.MutationObserver = prevMutObs;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }

  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');
  assert.match(cssText, /\[data-ag-lite-repo-menu="submenu"\]\s*\{[^}]*width:\s*max-content\s*!important/i);
  assert.match(cssText, /\[data-ag-lite-repo-label="1"\]::before\s*\{[^}]*content:\s*attr\(data-ag-lite-repo\)/i);
  assert.match(cssText, /\[data-ag-lite-repo-label="1"\]::after\s*\{[^}]*content:\s*attr\(data-ag-lite-org\)/i);
});

test('choreo-effects skips agent-response workflow step containers and suppresses unfold flashes on already-expanded panels during conversation switches', () => {
  const choreoText = fs.readFileSync(path.join(OVERLAYS_DIR, 'choreo-effects.js'), 'utf8');
  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');

  // CSS must preserve Tailwind .hidden on worked-for-collapsible when expanded
  assert.match(
    cssText,
    /:is\(\[data-testid="worked-for-collapsible"\],\[data-testid="thinking-collapsible-trigger"\],\[data-testid="tool-group-collapsible"\]\):not\(\.hidden\)/
  );

  const mkEl = (tag, attrs = {}) => {
    const map = new Map(Object.entries(attrs));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      childNodes: [],
      children: [],
      parentElement: null,
      isConnected: true,
      get nextElementSibling() {
        if (!el.parentElement) return null;
        const idx = el.parentElement.children.indexOf(el);
        return idx >= 0 ? el.parentElement.children[idx + 1] || null : null;
      },
      getAttribute: (k) => (map.has(k) ? map.get(k) : null),
      setAttribute: (k, v) => map.set(k, String(v)),
      hasAttribute: (k) => map.has(k),
      removeAttribute: (k) => map.delete(k),
      matches: () => false,
      closest: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      appendChild(child) {
        child.parentElement = el;
        child.isConnected = true;
        el.childNodes.push(child);
        if (child.nodeType === 1) el.children.push(child);
        return child;
      },
    };
    return el;
  };
  const mkText = (data, parent) => ({ nodeType: 3, data, parentElement: parent, isConnected: true });

  const highlights = new Map();
  class MockHighlight {
    constructor() { this.ranges = new Set(); }
    get size() { return this.ranges.size; }
    add(r) { this.ranges.add(r); }
    delete(r) { this.ranges.delete(r); }
    clear() { this.ranges.clear(); }
  }
  const observers = [];
  const conv = mkEl('div', { 'data-testid': 'conversation-view', 'data-cascade-id': 'conv-active-1' });
  const agentResp = mkEl('div', { 'data-testid': 'agent-response' });
  const stepList = mkEl('div', { 'data-step-list': 'true' });
  const stepRows = mkEl('div', { 'data-step-rows': 'true' });
  const thinkingWrap1 = mkEl('div');
  const thinkingTrigPreExpanded = mkEl('button', { 'data-testid': 'thinking-collapsible-trigger', 'aria-expanded': 'true' });
  const thinkingPanelPreExpanded = mkEl('div');
  thinkingPanelPreExpanded.appendChild(mkText('Pre-expanded thought text', thinkingPanelPreExpanded));
  thinkingWrap1.appendChild(thinkingTrigPreExpanded);
  thinkingWrap1.appendChild(thinkingPanelPreExpanded);

  const thinkingWrap2 = mkEl('div');
  const thinkingTrigCollapsed = mkEl('button', { 'data-testid': 'thinking-collapsible-trigger', 'aria-expanded': 'false' });
  thinkingWrap2.appendChild(thinkingTrigCollapsed);

  const cfCard = mkEl('div', { 'data-testid': 'changed-files-card' });
  const cfHdr = mkEl('div', { 'data-testid': 'changed-files-card-header' });
  const cfPanelPreExpanded = mkEl('div');
  cfCard.appendChild(cfHdr);
  cfCard.appendChild(cfPanelPreExpanded);

  stepRows.appendChild(thinkingWrap1);
  stepRows.appendChild(thinkingWrap2);
  stepList.appendChild(stepRows);
  agentResp.appendChild(stepList);
  agentResp.appendChild(cfCard);
  conv.appendChild(agentResp);

  const cancelBtn = mkEl('button', { 'data-testid': 'input-cancel-button' });
  const doc = {
    hidden: false,
    body: mkEl('body'),
    createRange: () => ({ setStart() {}, setEnd() {} }),
    querySelector: (sel) => {
      if (sel === '[data-testid="input-cancel-button"]') return cancelBtn;
      if (sel === '[data-testid="conversation-view"]') return conv;
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel === '[data-testid="planner-response-text"]') return [];
      if (sel === '[data-testid="thinking-collapsible-trigger"]') return [thinkingTrigPreExpanded, thinkingTrigCollapsed];
      if (sel === '[data-testid="changed-files-card-header"]') return [cfHdr];
      return [];
    },
  };
  conv.querySelectorAll = doc.querySelectorAll;

  const ctx = vm.createContext({
    document: doc,
    CSS: { highlights },
    Highlight: MockHighlight,
    MutationObserver: class {
      constructor(cb) { this.cb = cb; observers.push(this); }
      observe(target) { this.target = target; }
      disconnect() {}
    },
    performance: { now: () => 0 },
    setTimeout: () => 1,
    clearTimeout: () => {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  });
  vm.runInContext(choreoText, ctx);
  const choreo = ctx.__agPrismLiteChoreo.createChoreoEffectsController();
  try {
    choreo.sync({ route: true, conv: true });

    // 1. Workflow container [data-testid="agent-response"] must NOT be attached to streamTextObserver
    assert.equal(observers.length, 0, 'must not attach stream text observer to workflow agent-response');

    // 2. Pre-expanded thinking panel & changed-files panel on conversation switch must NOT flash unfold
    assert.equal(thinkingPanelPreExpanded.getAttribute('data-ag-lite-cs-unfold'), null);
    assert.equal(cfPanelPreExpanded.getAttribute('data-ag-lite-cs-unfold'), null);

    // 3. Even if React re-mounts an already-expanded thinking panel during active conversation hydration, it must NOT flash
    const remountedWrap = mkEl('div');
    const remountedTrig = mkEl('button', { 'data-testid': 'thinking-collapsible-trigger', 'aria-expanded': 'true' });
    const remountedPanel = mkEl('div');
    remountedWrap.appendChild(remountedTrig);
    remountedWrap.appendChild(remountedPanel);
    doc.querySelectorAll = (sel) => {
      if (sel === '[data-testid="planner-response-text"]') return [];
      if (sel === '[data-testid="thinking-collapsible-trigger"]') return [remountedTrig, thinkingTrigCollapsed];
      if (sel === '[data-testid="changed-files-card-header"]') return [cfHdr];
      return [];
    };
    choreo.sync({ conv: true });
    assert.equal(remountedPanel.getAttribute('data-ag-lite-cs-unfold'), null);

    // 4. Genuine user expansion (collapsed 'false' -> expanded 'true') DOES trigger smooth unfold
    thinkingTrigCollapsed.setAttribute('aria-expanded', 'true');
    const userOpenedPanel = mkEl('div');
    thinkingWrap2.appendChild(userOpenedPanel);
    choreo.sync({ conv: true });
    assert.equal(userOpenedPanel.getAttribute('data-ag-lite-cs-unfold'), '1');
  } finally {
    choreo.destroy();
  }
});

test('sidebar-switcher adapts tab labels to Antigravity groupBy modes (project/repo/location/status/none) and prevents filter/+ button overlap', () => {
  const cssText = fs.readFileSync(path.join(OVERLAYS_DIR, 'prism-theme.css'), 'utf8');
  assert.match(cssText, /\[data-ag-lite-sb-conv-has-filter="1"\]\s+\[data-testid="section-header"\]\s*>\s*div\s*>\s*div:last-child\s*\{[^}]*margin-right:\s*var\(--ag-lite-sb-filter-gap,\s*24px\)\s*!important/i);
  assert.match(cssText, /\[data-ag-lite-sb-filter-aligned="1"\][^}]*pointer-events:\s*none\s*!important/i);

  function makeNode(tag, attrs = {}, cls = '') {
    const attrMap = new Map(Object.entries(attrs));
    const children = [];
    const styleProps = new Map();
    const style = {
      transform: '',
      position: '',
      setProperty(k, v) { styleProps.set(k, String(v)); },
      getPropertyValue(k) { return styleProps.get(k) || ''; },
      removeProperty(k) { styleProps.delete(k); },
    };
    const el = {
      tagName: tag.toUpperCase(),
      className: cls,
      children,
      style,
      scrollTop: 0,
      textContent: '',
      parentElement: null,
      ownerDocument: null,
      listeners: {},
      classList: { contains: (c) => String(el.className || '').split(/\s+/).includes(c) },
      get firstElementChild() { return children[0] || null; },
      get firstChild() { return children[0] || null; },
      get nextElementSibling() {
        if (!el.parentElement) return null;
        const idx = el.parentElement.children.indexOf(el);
        return idx >= 0 ? el.parentElement.children[idx + 1] || null : null;
      },
      get isConnected() { return Boolean(el.parentElement); },
      setAttribute(k, v) { attrMap.set(k, String(v)); },
      getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
      hasAttribute(k) { return attrMap.has(k); },
      removeAttribute(k) { attrMap.delete(k); },
      appendChild(c) { c.remove?.(); c.parentElement = el; children.push(c); return c; },
      insertBefore(n, ref) { n.remove?.(); n.parentElement = el; const idx = children.indexOf(ref); if (idx >= 0) children.splice(idx, 0, n); else children.unshift(n); return n; },
      remove() {
        if (el.parentElement) {
          const i = el.parentElement.children.indexOf(el);
          if (i >= 0) el.parentElement.children.splice(i, 1);
          el.parentElement = null;
        }
      },
      contains(other) { let c = other; while (c) { if (c === el) return true; c = c.parentElement; } return false; },
      addEventListener(evt, fn) { (el.listeners[evt] ||= []).push(fn); },
      removeEventListener(evt, fn) { if (el.listeners[evt]) el.listeners[evt] = el.listeners[evt].filter((f) => f !== fn); },
      getBoundingClientRect() {
        if (el.getAttribute('data-testid') === 'customize-sidebar-button') return { width: 20, height: 20 };
        return { height: el.getAttribute('data-index') === '0' ? 26 : 35, width: 240 };
      },
      querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(',').map((s) => s.trim());
        function matches(node) {
          return parts.some((s) => {
            if (s.startsWith('.')) return node.className.split(/\s+/).includes(s.slice(1));
            if (s.includes('[aria-haspopup="menu"]')) return node.getAttribute('aria-haspopup') === 'menu';
            const m = /^\[([a-z0-9-]+)(?:="([^"]*)")?\]$/i.exec(s);
            if (m) return m[2] !== undefined ? node.getAttribute(m[1]) === m[2] : node.hasAttribute(m[1]);
            return false;
          });
        }
        function walk(node) {
          for (const child of node.children) {
            if (matches(child)) out.push(child);
            walk(child);
          }
        }
        walk(el);
        return out;
      },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
    };
    return el;
  }

  let curGroupBy = 'repo';
  let curItems = [
    { type: 'section-header', id: 'main-section-header', sectionId: 'main-section-header', title: 'Projects' },
    { type: 'header', id: 'header-repo-1', label: 'haoan33/Osmium' },
    { type: 'row', id: 'c1', cascadeId: 'c1' },
    { type: 'section-header', id: 'section-standalone', sectionId: 'standalone', title: 'Conversations' },
    { type: 'row', id: 'c2', cascadeId: 'c2' },
  ];

  const split = makeNode('div', { 'data-testid': 'sidebar-split' });
  const sidebar = makeNode('div');
  const scroller = makeNode('div', { 'data-testid': 'conversation-list-sidebar' });
  scroller.__reactFiber$test = {
    return: {
      memoizedProps: {
        get subtitleContext() { return { groupBy: curGroupBy }; },
        get items() { return curItems; },
      },
    },
  };
  const listInner = makeNode('div');

  const row0 = makeNode('div', { 'data-index': '0' });
  const hdr0 = makeNode('div', { 'data-testid': 'section-header', 'data-section-id': 'main-section-header', 'data-title': 'Projects' });
  hdr0.textContent = '项目';
  const filterBtn = makeNode('button', { 'data-testid': 'customize-sidebar-button', 'aria-haspopup': 'menu' });
  hdr0.appendChild(filterBtn);
  row0.appendChild(hdr0);

  const row1 = makeNode('div', { 'data-index': '1' });
  row1.appendChild(makeNode('button', { 'data-testid': 'project-header' }));
  const row2 = makeNode('div', { 'data-index': '2' });
  row2.appendChild(makeNode('div', { 'data-testid': 'conversation-row-sidebar' }));
  const row3 = makeNode('div', { 'data-index': '3' });
  row3.style.transform = 'translateY(80px)';
  const hdr3 = makeNode('div', { 'data-testid': 'section-header', 'data-section-id': 'standalone', 'data-title': 'Conversations' });
  hdr3.textContent = '对话';
  row3.appendChild(hdr3);
  const row4 = makeNode('div', { 'data-index': '4' });
  row4.appendChild(makeNode('div', { 'data-testid': 'conversation-row-sidebar' }));

  [row0, row1, row2, row3, row4].forEach((r) => listInner.appendChild(r));
  scroller.appendChild(listInner);
  sidebar.appendChild(scroller);
  split.appendChild(sidebar);

  const doc = {
    defaultView: { getComputedStyle: () => ({ overflowY: 'auto', display: 'block', rowGap: '0px' }) },
    createElement: (t) => makeNode(t),
    querySelector: (s) => (s.includes('sidebar-split') ? split : split.querySelector(s)),
    querySelectorAll: (s) => split.querySelectorAll(s),
  };
  const assignDoc = (n) => { n.ownerDocument = doc; n.children.forEach(assignDoc); };
  assignDoc(split);

  const prevDoc = globalThis.document;
  globalThis.document = doc;
  try {
    const ctl = createSidebarSwitcherController({ getLanguage: () => 'zh-CN', isEnabled: () => true });
    ctl.setTab('conversations');
    ctl.sync();

    const tabsEl = sidebar.querySelector('.ag-lite-sb-tabs');
    assert.equal(tabsEl.getAttribute('data-count'), '2');
    assert.equal(tabsEl.style.getPropertyValue('--ag-lite-sb-count'), '2');
    assert.deepEqual(
      Array.from(sidebar.querySelectorAll('.ag-lite-sb-tab'), (el) => el.textContent),
      ['仓库', '对话'],
    );
    assert.equal(ctl.getGroupBy(), 'repo');
    assert.equal(row3.getAttribute('data-ag-lite-sb-conv-hdr'), '1');
    assert.equal(row3.getAttribute('data-ag-lite-sb-conv-has-filter'), '1');
    assert.equal(row3.style.getPropertyValue('--ag-lite-sb-filter-gap'), '24px');
    assert.equal(row1.getAttribute('data-ag-lite-sb-hidden'), '1');
    assert.equal(row4.getAttribute('data-ag-lite-sb-hidden'), null);

    // Switch to 'location' (环境) with multiple native location groups -> slider turns into native location tabs
    curGroupBy = 'location';
    curItems = [
      { type: 'section-header', id: 'main-section-header', sectionId: 'main-section-header', title: 'Conversations' },
      { type: 'header', id: 'location-local', label: 'This Computer' },
      { type: 'row', id: 'c1', cascadeId: 'c1' },
      { type: 'header', id: 'location-cloud', label: 'Remote' },
      { type: 'row', id: 'c2', cascadeId: 'c2' },
    ];
    hdr0.setAttribute('data-title', 'Conversations');
    hdr0.textContent = '对话';
    row1.textContent = '此电脑';
    hdr3.remove();
    row3.textContent = '远程';
    row3.removeAttribute('data-ag-lite-sb-conv-hdr');
    row3.removeAttribute('data-ag-lite-sb-conv-has-filter');
    ctl.sync();
    assert.equal(tabsEl.getAttribute('data-count'), '2');
    assert.equal(tabsEl.style.getPropertyValue('--ag-lite-sb-count'), '2');
    assert.deepEqual(
      Array.from(sidebar.querySelectorAll('.ag-lite-sb-tab'), (el) => el.textContent),
      ['此电脑', '远程'],
    );
    assert.equal(row0.getAttribute('data-ag-lite-sb-hidden'), null, 'outer section header stays visible in location mode');
    assert.equal(row1.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(row2.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(row3.getAttribute('data-ag-lite-sb-hidden'), '1');
    assert.equal(row4.getAttribute('data-ag-lite-sb-hidden'), '1');

    // Switch to 远程 tab -> hides 此电脑 items and shows 远程 items
    ctl.setTab('location-cloud');
    assert.equal(row0.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(row1.getAttribute('data-ag-lite-sb-hidden'), '1');
    assert.equal(row2.getAttribute('data-ag-lite-sb-hidden'), '1');
    assert.equal(row3.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(row4.getAttribute('data-ag-lite-sb-hidden'), null);

    // Switch to 'status' (状态) with native top-level sections -> slider turns into 进行中 | 空闲
    curGroupBy = 'status';
    curItems = [
      { type: 'section-header', id: 'section-status-in-progress', sectionId: 'status-in-progress', title: 'Running' },
      { type: 'row', id: 'c1', cascadeId: 'c1' },
      { type: 'section-header', id: 'section-status-idle', sectionId: 'status-idle', title: 'Idle' },
      { type: 'row', id: 'c2', cascadeId: 'c2' },
    ];
    hdr0.setAttribute('data-section-id', 'status-in-progress');
    hdr0.setAttribute('data-title', 'Running');
    hdr0.textContent = '进行中';
    row1.remove();
    row2.setAttribute('data-index', '1');
    row3.setAttribute('data-index', '2');
    row4.setAttribute('data-index', '3');
    row3.textContent = '';
    hdr3.setAttribute('data-section-id', 'status-idle');
    hdr3.setAttribute('data-title', 'Idle');
    hdr3.textContent = '空闲';
    row3.appendChild(hdr3);
    ctl.sync();
    assert.deepEqual(
      Array.from(sidebar.querySelectorAll('.ag-lite-sb-tab'), (el) => el.textContent),
      ['进行中', '空闲'],
    );
    ctl.setTab('status-idle');
    assert.equal(row0.getAttribute('data-ag-lite-sb-filter-row'), '1');
    assert.equal(row0.getAttribute('data-ag-lite-sb-filter-aligned'), '1');
    assert.equal(row3.getAttribute('data-ag-lite-sb-conv-hdr'), '1');
    assert.equal(row3.getAttribute('data-ag-lite-sb-conv-has-filter'), '1');
    assert.equal(row2.getAttribute('data-ag-lite-sb-hidden'), '1');
    assert.equal(row4.getAttribute('data-ag-lite-sb-hidden'), null);

    ctl.setTab('status-in-progress');
    assert.equal(row2.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(row3.getAttribute('data-ag-lite-sb-hidden'), '1');
    assert.equal(row4.getAttribute('data-ag-lite-sb-hidden'), '1');

    // Switch to 'none' (无) -> single flat tab and never hides conversation rows
    curGroupBy = 'none';
    curItems = [
      { type: 'section-header', id: 'main-section-header', sectionId: 'main-section-header', title: 'Conversations' },
      { type: 'row', id: 'c1', cascadeId: 'c1' },
      { type: 'row', id: 'c2', cascadeId: 'c2' },
    ];
    row0.setAttribute('data-section-id', 'main-section-header');
    hdr0.setAttribute('data-title', 'Conversations');
    hdr0.textContent = '对话';
    row3.remove();
    ctl.sync();
    assert.equal(tabsEl.getAttribute('data-count'), '1');
    assert.deepEqual(
      Array.from(sidebar.querySelectorAll('.ag-lite-sb-tab'), (el) => el.textContent),
      ['对话'],
    );
    assert.equal(row2.getAttribute('data-ag-lite-sb-hidden'), null);
    assert.equal(row4.getAttribute('data-ag-lite-sb-hidden'), null);

    ctl.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

