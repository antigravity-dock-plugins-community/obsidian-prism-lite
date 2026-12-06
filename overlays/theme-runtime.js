// Obsidian Prism Lite — Lightweight Runtime Coordinator
// Coordinates CSS theme injection, root attributes, sidecar theme sync, coalesced DOM observer,
// and optional on-demand feature controllers.

(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const STYLE_ID = 'ag-prism-lite-style';
  const SIDECAR_VARS = [
    '--sidebar', '--sidebar-muted', '--sidebar-secondary', '--sidebar-foreground', '--sidebar-border',
    '--background', '--foreground', '--card', '--card-foreground', '--popover', '--popover-foreground',
    '--primary', '--primary-foreground', '--secondary', '--secondary-foreground',
    '--muted', '--muted-foreground', '--accent', '--accent-foreground',
    '--border', '--input', '--ring', '--destructive', '--link',
  ];

  function resolveThemeIsDark(settings) {
    const mode = settings?.themeMode || 'auto';
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    if (typeof document !== 'undefined') {
      const cls = String(document.body?.className || '');
      if (/\b(?:theme-light|light-theme|light)\b/.test(cls)) return false;
      if (/\b(?:theme-dark|dark-theme|dark)\b/.test(cls)) return true;
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        return !window.matchMedia('(prefers-color-scheme: light)').matches;
      } catch {}
    }
    return true;
  }

  function resolveAmbientAttr(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return '0';
    if (n <= 35) return '0.35';
    if (n <= 70) return '0.7';
    return '1';
  }

  function rgbToHex(cssColor) {
    const raw = String(cssColor || '').trim();
    if (!raw || /^transparent$/i.test(raw)) return null;
    if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toUpperCase();
    const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(raw);
    if (!m) return null;
    if (m[4] !== undefined) {
      const alpha = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      if (!Number.isFinite(alpha) || alpha <= 0.05) return null;
    }
    const toHex = (n) => Math.max(0, Math.min(255, Number(n) || 0)).toString(16).padStart(2, '0');
    return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`.toUpperCase();
  }

  function mount(cssText, settings, version = '1.6.7', sidebarPreference = null) {
    if (typeof document === 'undefined') return null;

    // Clean any previous mount first
    try { G.__obsidian_prism_lite_dispose?.(); } catch {}

    let destroyed = false;
    let mutDepth = 0;
    let syncScheduled = false;
    let rafId = 0;
    let slowSyncTimer = 0;
    let pendingSlowCode = false;
    let pendingFullCode = false;
    let pendingSlowSidecar = false;
    let lastRunning = null;
    const dirtyPres = new Set();
    const newStreamBlocks = new Set();
    const RESPONSE_SELECTOR = '[data-testid="planner-response-text"], [data-testid="agent-response"]';
    const STREAM_BLOCK_SELECTOR = 'p, pre, ul, ol, blockquote, table';
    const RESPONSE_CONTROLS = '[data-testid="changed-files-card"], [data-testid="changed-files-card-header"], [data-testid="thinking-collapsible-trigger"], [data-testid="error-message"], [data-ag-error="true"], [data-testid="interaction-takeover-card"], .agy-takeover-frame';
    let lastSidecarSig = '';
    let lastTitleOverlaySig = '';
    let rootBaseAttrsApplied = false;
    let lastAppliedDark = null;
    let lastAppliedBlur = null;
    let backgroundMotionPaused = false;
    let titleBarFoundOnce = false;
    let cachedConvSeat = null;
    let cachedHomeSeat = null;
    const iframeSigMap = new WeakMap();
    const pendingDirty = {
      sidebar: true,
      sidebarLayout: true,
      home: true,
      model: true,
      overlay: true,
      conv: true,
      code: true,
      composer: true,
      sidecar: true,
    };

    const runGuardedMut = (fn) => {
      mutDepth += 1;
      try { return fn(); } finally { mutDepth -= 1; }
    };

    const setAttrIfChanged = (el, k, v) => {
      if (!el || typeof el.getAttribute !== 'function') return;
      const str = String(v);
      if (el.getAttribute(k) !== str) {
        runGuardedMut(() => el.setAttribute(k, str));
      }
    };

    const removeAttrIfPresent = (el, k) => {
      if (!el || typeof el.hasAttribute !== 'function') return;
      if (el.hasAttribute(k)) {
        runGuardedMut(() => el.removeAttribute(k));
      }
    };

    // 1. Inject pruned stylesheet (and reattach if removed externally while active)
    let styleEl = null;
    const ensureStyleEl = () => {
      if (destroyed) return;
      const container = document.head || document.documentElement;
      if (!container) return;
      const existing = document.getElementById(STYLE_ID);
      if (existing) styleEl = existing;
      if (!styleEl || styleEl.isConnected === false) {
        if (!styleEl) {
          styleEl = document.createElement('style');
          styleEl.id = STYLE_ID;
        }
        styleEl.setAttribute('data-ag-lite-owned', '1');
        if (typeof container.appendChild === 'function') {
          runGuardedMut(() => { container.appendChild(styleEl); });
        }
      } else if (styleEl.getAttribute?.('data-ag-lite-owned') !== '1') {
        setAttrIfChanged(styleEl, 'data-ag-lite-owned', '1');
      }
      if (styleEl.textContent !== cssText) {
        runGuardedMut(() => { styleEl.textContent = cssText; });
      }
    };
    ensureStyleEl();

    // 2. Apply root HTML attributes (cached to avoid redundant DOM/style work on hot ticks)
    const applyRootAttributes = (forceBase = false) => {
      const html = document.documentElement;
      if (!html) return false;
      const isDark = resolveThemeIsDark(settings);
      const hidden = Boolean(document.hidden || (typeof document.hasFocus === 'function' && !document.hasFocus()));
      const missingStyleAttr = html.getAttribute('data-ag-lite-cs-style') !== '1';

      if (!rootBaseAttrsApplied || forceBase || missingStyleAttr) {
        rootBaseAttrsApplied = true;
        const lang = String(settings.language || 'zh-CN');
        const isCjk = /^zh/i.test(lang);
        setAttrIfChanged(html, 'data-ag-lite-cs-style', '1');
        setAttrIfChanged(html, 'data-ag-lite-cs-palette', settings.palette || 'obsidian');
        setAttrIfChanged(html, 'data-ag-lite-cs-light-preset', settings.lightPreset || 'crystal');
        setAttrIfChanged(html, 'data-ag-lite-cs-accent', settings.accentTone || 'follow');
        setAttrIfChanged(html, 'data-ag-lite-cs-corners', settings.cornerStyle || 'balanced');
        setAttrIfChanged(html, 'data-ag-lite-cs-code-font', settings.codeFont || 'default');
        setAttrIfChanged(html, 'data-ag-lite-cs-ligatures', settings.codeLigatures ? '1' : '0');
        setAttrIfChanged(html, 'data-ag-lite-cs-ambient', resolveAmbientAttr(settings.ambientIntensity));
        setAttrIfChanged(html, 'data-ag-lite-cs-home', settings.homeLayout || 'studio');
        setAttrIfChanged(html, 'data-ag-lite-cs-composer', settings.composerRestyle ? 'on' : 'off');
        setAttrIfChanged(html, 'data-ag-lite-cs-sidebar', settings.sidebarRestyle ? 'on' : 'off');
        setAttrIfChanged(html, 'data-ag-lite-cs-sidebar-compact', settings.sidebarCompact ? 'on' : 'off');
        setAttrIfChanged(html, 'data-ag-lite-cs-sb-fold', settings.sidebarNavFold ? 'on' : 'off');
        setAttrIfChanged(html, 'data-ag-lite-cs-motion', settings.motionLevel || 'standard');
        setAttrIfChanged(html, 'data-ag-lite-cs-smooth-caret', settings.smoothCaret ? 'on' : 'off');
        setAttrIfChanged(html, 'data-ag-lite-cs-effort-slider', settings.effortSlider ? 'on' : 'off');
        setAttrIfChanged(html, 'data-ag-lite-cs-lang', lang);
        setAttrIfChanged(html, 'data-ag-lite-cs-cjk', isCjk ? '1' : '0');
      }

      if (lastAppliedDark !== isDark || forceBase || missingStyleAttr) {
        lastAppliedDark = isDark;
        setAttrIfChanged(html, 'data-ag-lite-cs-theme', isDark ? 'dark' : 'light');
      }
      if (lastAppliedBlur !== hidden || forceBase || missingStyleAttr) {
        lastAppliedBlur = hidden;
        setAttrIfChanged(html, 'data-ag-lite-cs-win-blur', hidden ? '1' : '0');
      }
      return isDark;
    };

    const syncComposerCleanup = () => {
      // Remove stray surface-composer-card from empty attachment bar above composer
      document.querySelectorAll('[data-testid="agent-input-box"] .hidden-if-empty.surface-composer-card').forEach((el) => {
        runGuardedMut(() => el.classList.remove('surface-composer-card'));
      });
    };

    const syncSeatContainers = () => {
      // Mark home / conversation seat containers cleanly without redundant queries when already connected
      if (!cachedConvSeat || cachedConvSeat.isConnected === false) {
        cachedConvSeat = document.querySelector('[data-testid="conversation-view"]');
      }
      if (cachedConvSeat && cachedConvSeat.getAttribute('data-ag-lite-cs-conv-seat') !== '1') {
        setAttrIfChanged(cachedConvSeat, 'data-ag-lite-cs-conv-seat', '1');
      }
      if (!cachedHomeSeat || cachedHomeSeat.isConnected === false) {
        const homeGreeting = document.querySelector('[data-testid="home-greeting"]');
        if (homeGreeting) {
          const homeSeat = homeGreeting.closest('.agy-home') || homeGreeting.parentElement;
          if (homeSeat) {
            cachedHomeSeat = homeSeat;
            if (!homeSeat.classList.contains('agy-home')) {
              runGuardedMut(() => homeSeat.classList.add('agy-home'));
            }
          }
        }
      }
    };

    const syncTitleBarOverlay = (isDark) => {
      const setter = typeof window !== 'undefined' ? window.electronNative?.setTitleBarOverlay : null;
      if (typeof setter !== 'function' || typeof getComputedStyle !== 'function') {
        titleBarFoundOnce = true;
        return;
      }
      const bar = document.querySelector('[data-testid="title-menu-bar"]');
      if (bar) titleBarFoundOnce = true;
      let barBg = null;
      for (let el = bar; el && el !== document.documentElement; el = el.parentElement) {
        barBg = rgbToHex(getComputedStyle(el).backgroundColor);
        if (barBg) break;
      }
      const rootCs = document.documentElement ? getComputedStyle(document.documentElement) : null;
      const rootColor = rootCs
        ? (
            rgbToHex(rootCs.getPropertyValue('--background')) ||
            rgbToHex(rootCs.getPropertyValue('--shell')) ||
            rgbToHex(rootCs.getPropertyValue('--sidebar'))
          )
        : null;
      const color = barBg || rootColor || (isDark ? '#0B0B0E' : '#F4F7FB');
      const symbolColor = isDark ? '#E4E6EC' : '#1E1C18';
      const sig = `${color}|${symbolColor}`;
      if (sig === lastTitleOverlaySig) return;
      lastTitleOverlaySig = sig;
      try {
        setter({ color, symbolColor });
      } catch {}
    };

    // 3. Sidecar plugin://* 24-var theme bridge (zero idle overhead)
    let lastSidecarVars = null;
    let lastSidecarDark = null;
    const syncSidecarIframes = (force = false) => {
      if (!settings.sidecarThemeSync || destroyed) return;
      const html = document.documentElement;
      if (!html || typeof getComputedStyle !== 'function') return;
      const iframes = Array.from(
        document.querySelectorAll('iframe[data-testid="sidecar-iframe"], [data-testid="sidecar-iframe-slot"] iframe')
      );
      if (iframes.length === 0) return;
      const isDark = resolveThemeIsDark(settings);
      if (!force && lastSidecarSig && lastSidecarDark === isDark && iframes.every((f) => iframeSigMap.get(f) === lastSidecarSig)) return;

      let vars = lastSidecarVars;
      let sig = lastSidecarSig;
      const themeType = isDark ? 'dark' : 'light';
      const themeLabel = isDark
        ? `prism-${settings.palette || 'obsidian'}`
        : `prism-${settings.lightPreset || 'crystal'}`;
      if (force || !vars || !sig || lastSidecarDark !== isDark) {
        const cs = getComputedStyle(html);
        vars = {};
        const sigParts = [];
        for (let i = 0; i < SIDECAR_VARS.length; i++) {
          const key = SIDECAR_VARS[i];
          const val = String(cs.getPropertyValue(key) || '').trim();
          if (val) {
            vars[key] = val;
            sigParts.push(`${key}:${val}`);
          }
        }
        if (!vars['--accent'] && vars['--primary']) {
          vars['--accent'] = vars['--primary'];
          sigParts.push(`--accent:${vars['--accent']}`);
        }
        sig = `${themeType}|${themeLabel}|${sigParts.join(';')}`;
        lastSidecarVars = vars;
        lastSidecarSig = sig;
        lastSidecarDark = isDark;
      }

      for (const iframe of iframes) {
        if (!force && iframeSigMap.get(iframe) === sig) continue;
        const src = String(iframe.getAttribute('src') || iframe.src || '').trim().toLowerCase();
        const origin = src.startsWith('plugin://') || src.startsWith('vscode-webview://')
          ? '*'
          : /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?/i.test(src)
          ? new URL(src).origin
          : null;
        if (!origin) continue;
        try {
          iframe.contentWindow?.postMessage(
            { type: 'theme-change', payload: { theme: themeLabel, themeType, cssVariables: { ...vars } } },
            origin
          );
          iframeSigMap.set(iframe, sig);
        } catch {}
      }
    };

    // 4. Initialize enabled sub-controllers
    const isDarkTheme = () => resolveThemeIsDark(settings);
    const motionReduced = () => settings.motionLevel === 'off';
    const targetFps = () => {
      const raw = settings.rippleFps;
      if (raw === undefined || raw === null || raw === '' || typeof raw === 'boolean') return 60;
      const n = Number(raw);
      return n === 0 ? 0 : (n === 120 ? 120 : 60);
    };
    const ambientFloat = () => Math.max(0, Math.min(1, Number(settings.ambientIntensity ?? 100) / 100));
    const readAgentActivity = () => ({
      isRunning: Boolean(document.querySelector('[data-testid="input-cancel-button"]')),
      hasError: Boolean((settings.edgeAura || settings.geminiRipple) &&
        document.querySelector('[data-testid="error-message"], [data-ag-error="true"]')),
      awaitingDecision: Boolean((settings.edgeAura || settings.geminiRipple) &&
        document.querySelector('[data-testid="interaction-takeover-card"], .agy-takeover-frame')),
    });

    const geminiRippleCtl = G.__agPrismLiteGeminiRipple?.createGeminiRippleController
      ? G.__agPrismLiteGeminiRipple.createGeminiRippleController({
          rippleCore: G.__agPrismLiteRippleCore,
          homeRippleHost: G.__agPrismLiteHomeRippleHost,
          antigravityVortex: G.__agPrismLiteAntigravityVortex,
          isDestroyed: () => destroyed,
          isAllowed: () => Boolean(settings.geminiRipple),
          isHomeAllowed: () => settings.homeLayout !== 'off',
          isDarkTheme,
          motionReduced,
          getTargetFps: targetFps,
          getAmbientIntensity: ambientFloat,
          getAccentTone: () => settings.accentTone || 'follow',
          getHomeRippleStyle: () => settings.homeRippleStyle || 'glyph',
          getVortexConfig: () => ({
            density: settings.vortexDensity || 'normal',
            rush: settings.vortexRush || 'normal',
            ripple: settings.vortexRipple || 'normal',
          }),
          setAttrIfChanged,
        })
      : null;

    const choreoCtl = G.__agPrismLiteChoreo?.createChoreoEffectsController
      ? G.__agPrismLiteChoreo.createChoreoEffectsController({
          isDestroyed: () => destroyed,
          isMotionEnabled: () => settings.motionLevel !== 'off',
          runGuardedMut,
        })
      : null;

    const edgeAuraCtl = G.__agPrismLiteEdgeAura?.createEdgeAuraBridge
      ? G.__agPrismLiteEdgeAura.createEdgeAuraBridge({
          isDestroyed: () => destroyed,
          isEnabled: () => Boolean(settings.edgeAura),
          getAmbientIntensity: ambientFloat,
          setAttrIfChanged,
        })
      : null;

    const smoothCaretCtl = settings.smoothCaret && G.__agPrismLiteSmoothCaret?.createSmoothCaretController
      ? G.__agPrismLiteSmoothCaret.createSmoothCaretController({
          isDestroyed: () => destroyed,
          isEnabled: () => Boolean(settings.smoothCaret),
          setAttrIfChanged,
          runGuardedMut,
        })
      : null;

    const modelGlyphCtl = settings.effortSlider && G.__agPrismLiteModelGlyphCrystal?.createModelGlyphCrystalController
      ? G.__agPrismLiteModelGlyphCrystal.createModelGlyphCrystalController({
          animatedIcons: G.__agPrismLiteAnimatedIcons,
          crystalPrismCore: null,
          isDestroyed: () => destroyed,
          isComposerRestyleEnabled: () => Boolean(settings.composerRestyle),
          isZh: () => /^zh/i.test(String(settings.language || 'zh-CN')),
          isDarkTheme,
          motionReduced,
          getMinFrameGapMs: () => { const fps = targetFps(); return fps === 0 ? 0 : (fps === 120 ? 7.5 : 16); },
          canMountRealCanvas: (el) => Boolean(el && el.isConnected),
          getLastPointerPos: () => ({ x: -9999, y: -9999 }),
          setAttrIfChanged,
          getCfg: () => ({ effortSliderModule: settings.effortSlider ? 'on' : 'off' }),
        })
      : null;

    const effortBridge = settings.effortSlider && G.__agPrismLiteEffortBridge?.createEffortBridge
      ? G.__agPrismLiteEffortBridge.createEffortBridge({
          motionLevel: settings.motionLevel,
          onPanelSync: () => {
            const trigger = document.querySelector('[data-testid="model-selector-trigger"]');
            const info = trigger ? modelGlyphCtl?.syncModelGlyphOnButton?.(trigger) : null;
            modelGlyphCtl?.syncModelSelectorPanel?.(info);
          },
        })
      : null;

    const codeFoldCtl = settings.codeBlockFold && G.__agPrismLiteCodeFold?.createCodeBlockFoldController
      ? G.__agPrismLiteCodeFold.createCodeBlockFoldController({
          getLanguage: () => settings.language || 'zh-CN',
          isEnabled: () => Boolean(settings.codeBlockFold),
          runGuardedMut,
        })
      : null;

    const repoPickerCtl = settings.repoPickerEnhance !== false && G.__agPrismLiteRepoPicker?.createRepoPickerController
      ? G.__agPrismLiteRepoPicker.createRepoPickerController({
          isEnabled: () => settings.repoPickerEnhance !== false,
          runGuardedMut,
        })
      : null;

    const sidebarSwitcherCtl = settings.sidebarSwitcher && G.__agPrismLiteSidebarSwitcher?.createSidebarSwitcherController
      ? G.__agPrismLiteSidebarSwitcher.createSidebarSwitcherController({
          getLanguage: () => settings.language || 'zh-CN',
          isEnabled: () => Boolean(settings.sidebarSwitcher),
          sidebarPreference,
          savePreference: (value) => G.__agPrismLiteRememberSidebarTab?.(JSON.stringify(value)),
          runGuardedMut,
        })
      : null;

    // 5. Dirty-flag coalesced sync pipeline (upstream-style region isolation)
    const scheduleSlowSync = (syncCode, syncSidecar, fullCodeSync) => {
      pendingSlowCode ||= syncCode;
      pendingFullCode ||= fullCodeSync;
      pendingSlowSidecar ||= syncSidecar;
      if (slowSyncTimer || (!pendingSlowCode && !pendingSlowSidecar)) return;
      slowSyncTimer = setTimeout(() => {
        slowSyncTimer = 0;
        if (destroyed) return;
        const doCode = pendingSlowCode;
        const doSidecar = pendingSlowSidecar;
        const pres = pendingFullCode ? null : Array.from(dirtyPres);
        dirtyPres.clear();
        pendingSlowCode = false;
        pendingFullCode = false;
        pendingSlowSidecar = false;
        if (doSidecar) syncSidecarIframes(false);
        if (doCode) codeFoldCtl?.sync?.(pres);
      }, 80);
    };

    const takeDirty = () => {
      const snap = { ...pendingDirty };
      pendingDirty.sidebar = false;
      pendingDirty.sidebarLayout = false;
      pendingDirty.home = false;
      pendingDirty.model = false;
      pendingDirty.overlay = false;
      pendingDirty.conv = false;
      pendingDirty.code = false;
      pendingDirty.composer = false;
      pendingDirty.sidecar = false;
      return snap;
    };

    const runSync = (forcedDirty = null) => {
      syncScheduled = false;
      rafId = 0;
      if (destroyed) return;

      const dirty = takeDirty();
      const d = forcedDirty || dirty;
      // Phase 1: Batch all layout measurements before any Prism DOM mutations
      const shouldSyncCaret = Boolean(
        d.composer &&
        smoothCaretCtl &&
        (smoothCaretCtl.hasVisibleCaret?.() || document.activeElement?.isContentEditable)
      );
      const caretSnap = shouldSyncCaret && typeof smoothCaretCtl.measureSnapshot === 'function'
        ? smoothCaretCtl.measureSnapshot(false, false)
        : null;
      const choreoDirty = {
        route: d.home || d.conv,
        conv: d.conv,
        sidebar: d.sidebar,
        model: d.model,
        composer: d.composer,
      };
      const wantChoreo = Boolean(choreoCtl && (d.home || d.conv || d.sidebar || d.model || d.composer));
      const choreoPlan = wantChoreo && typeof choreoCtl.measure === 'function'
        ? choreoCtl.measure(choreoDirty)
        : null;

      // Phase 2: DOM mutations after reads (prevents self-inflicted forced reflows)
      ensureStyleEl();
      const prevDark = lastAppliedDark;
      const isDark = applyRootAttributes(Boolean(forcedDirty));
      if (forcedDirty) syncBackgroundMotion();
      if (prevDark !== isDark) lastSidecarVars = null;
      if (!titleBarFoundOnce || prevDark !== isDark) {
        syncTitleBarOverlay(isDark);
      }

      if (d.composer) {
        syncComposerCleanup();
      }
      if (d.home || d.conv) {
        syncSeatContainers();
      }
      if (d.sidebarLayout || d.home || d.conv) {
        const split = document.querySelector('[data-testid="sidebar-split"]');
        if (split) {
          if (split.querySelector('[data-sheet-inset]')) {
            setAttrIfChanged(split, 'data-ag-lite-cs-sheet-inset', '1');
          } else {
            removeAttrIfPresent(split, 'data-ag-lite-cs-sheet-inset');
          }
        }
      }
      if (d.sidebarLayout) {
        sidebarSwitcherCtl?.sync?.();
      }
      if (d.overlay || d.composer || d.sidebarLayout) {
        repoPickerCtl?.sync?.(document);
      }
      if (d.model || d.composer) {
        effortBridge?.sync?.();
        if (modelGlyphCtl) {
          const triggerBtn = document.querySelector('[data-testid="model-selector-trigger"]');
          if (triggerBtn) modelGlyphCtl.syncModelGlyphOnButton?.(triggerBtn);
        }
      }
      if (shouldSyncCaret) {
        if (typeof smoothCaretCtl.applyMutations === 'function') {
          smoothCaretCtl.applyMutations(caretSnap, false);
        } else {
          smoothCaretCtl.sync?.(false, false, false);
        }
      }
      if (wantChoreo) {
        if (typeof choreoCtl.apply === 'function') {
          choreoCtl.apply(choreoPlan, choreoDirty);
        } else {
          choreoCtl.sync?.(choreoDirty);
        }
      }
      if (newStreamBlocks.size) {
        if (!d.conv) choreoCtl?.syncStreamingNodes?.(newStreamBlocks);
        newStreamBlocks.clear();
      }
      let runEnded = false;
      if (d.conv || d.composer || d.home) {
        const activity = readAgentActivity();
        runEnded = lastRunning === true && !activity.isRunning;
        lastRunning = activity.isRunning;
        geminiRippleCtl?.sync(activity);
        if (edgeAuraCtl) {
          edgeAuraCtl.advancePhase?.(activity);
          edgeAuraCtl.sync?.();
        }
      }
      scheduleSlowSync(Boolean(codeFoldCtl && (d.code || runEnded)), Boolean(settings.sidecarThemeSync && d.sidecar),
        Boolean(codeFoldCtl && (forcedDirty || pendingFullCode)));
    };

    const scheduleSync = () => {
      if (destroyed || syncScheduled) return;
      syncScheduled = true;
      if (typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(() => runSync(null));
      } else {
        setTimeout(() => runSync(null), 16);
      }
    };

    const isOwnOrIgnoredNode = (node) => {
      if (!node || node.nodeType !== 1) return true;
      if (node.getAttribute?.('data-ag-lite-owned') === '1') return true;
      if (node.hasAttribute?.('data-hover-card-popup')) return true;
      const cls = String(node.className || '');
      if (
        cls.includes('ag-lite-ripple-host') ||
        cls.includes('ag-lite-sidebar-glide-pill') ||
        cls.includes('ag-cs-fiber-ring')
      ) {
        return true;
      }
      if (node.closest?.('[data-ag-lite-owned="1"], [data-hover-card-popup]')) return true;
      return false;
    };

    const recordCodeChanges = (node, includeDescendants = false) => {
      if (!codeFoldCtl || pendingFullCode) return false;
      const containingPre = node.closest?.('pre');
      if (containingPre) {
        dirtyPres.add(containingPre);
      } else {
        if (!includeDescendants || !node.firstElementChild) return false;
        const descendants = node.querySelectorAll('pre');
        if (descendants.length === 0) return false;
        for (const pre of descendants) dirtyPres.add(pre);
      }
      pendingDirty.code = true;
      return true;
    };

    const markDirtyFromElement = (el, inSidebar, inConv, inComp) => {
      const tid = el.getAttribute?.('data-testid') || '';
      const cls = String(el.className || '');
      if (!pendingDirty.sidebarLayout && (
        tid === 'sidebar-split' ||
        tid === 'plugins-section' ||
        tid === 'conversation-row-sidebar' ||
        tid === 'section-header' ||
        inSidebar ||
        (!inConv && !inComp && el.querySelector?.('[data-testid="conversation-row-sidebar"], [data-testid="section-header"], [data-testid="plugins-section"]'))
      )) {
        pendingDirty.sidebar = pendingDirty.sidebarLayout = true;
      }
      if (!pendingDirty.home && (
        cls.includes('agy-home') ||
        tid === 'home-greeting' ||
        (!inSidebar && !inConv && el.querySelector?.('.agy-home, [data-testid="home-greeting"]'))
      )) {
        pendingDirty.home = true;
        pendingDirty.conv = true;
      }
      if (
        tid === 'conversation-view' ||
        tid === 'changed-files-card' ||
        tid === 'changed-files-card-header' ||
        tid === 'thinking-collapsible-trigger' ||
        tid === 'planner-response-text' ||
        tid === 'agent-response' ||
        inConv ||
        (!pendingDirty.conv && !inSidebar && !inComp && el.querySelector?.('[data-testid="conversation-view"], [data-testid="changed-files-card-header"], [data-testid="planner-response-text"]'))
      ) {
        pendingDirty.conv = true;
        if (codeFoldCtl && (tid === 'conversation-view' || (!inConv && el.querySelector?.('[data-testid="conversation-view"]')))) {
          pendingFullCode = pendingDirty.code = true;
        } else if (inConv) {
          recordCodeChanges(el, true);
        }
      }
      if (!pendingDirty.model && (
        tid === 'model-selector-panel' ||
        tid === 'model-selector-trigger' ||
        (!inConv && !inSidebar && el.querySelector?.('[data-testid="model-selector-panel"], [data-testid="model-selector-trigger"]'))
      )) {
        pendingDirty.model = true;
      }
      if (!pendingDirty.overlay && (
        cls.includes('agy-overlay') ||
        el.getAttribute?.('role') === 'menu' ||
        el.getAttribute?.('role') === 'listbox' ||
        el.hasAttribute?.('data-radix-popper-content-wrapper') ||
        el.hasAttribute?.('data-side') ||
        (!inConv && !inSidebar && el.querySelector?.('.agy-overlay, [role="menu"], [role="listbox"]'))
      )) {
        pendingDirty.overlay = true;
      }
      if (
        tid === 'agent-input-box' ||
        tid === 'input-cancel-button' ||
        tid === 'error-message' ||
        tid === 'interaction-takeover-card' ||
        cls.includes('surface-composer-card') ||
        inComp
      ) {
        pendingDirty.composer = true;
        if (
          tid === 'agent-input-box' ||
          tid === 'input-cancel-button' ||
          tid === 'error-message' ||
          tid === 'interaction-takeover-card'
        ) {
          pendingDirty.conv = true;
          pendingDirty.home = true;
        }
      } else if (!pendingDirty.composer && !inSidebar && el.querySelector?.('[data-testid="agent-input-box"], [data-testid="input-cancel-button"], [data-testid="interaction-takeover-card"]')) {
        pendingDirty.composer = true;
        pendingDirty.conv = true;
        pendingDirty.home = true;
      }
      if (!pendingDirty.sidecar && (
        el.tagName === 'IFRAME' ||
        tid === 'sidecar-iframe' ||
        tid === 'sidecar-iframe-slot' ||
        (!inConv && !inSidebar && !inComp && el.querySelector?.('iframe[data-testid="sidecar-iframe"], [data-testid="sidecar-iframe-slot"] iframe'))
      )) {
        pendingDirty.sidecar = true;
      }
    };

    // Listeners & Region-Filtered MutationObserver
    let observer = null;
    let observerHomeGreeting = null;
    let bodyClassObserver = null;
    let htmlAttrObserver = null;
    if (typeof MutationObserver === 'function' && document.documentElement) {
      htmlAttrObserver = new MutationObserver(() => {
        if (destroyed || mutDepth > 0) return;
        if (document.documentElement.getAttribute('data-ag-lite-cs-style') !== '1') {
          ensureStyleEl();
          applyRootAttributes(true);
        }
      });
      try {
        htmlAttrObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-ag-lite-cs-style', 'data-ag-lite-cs-theme', 'data-ag-lite-cs-palette'],
        });
      } catch {}
    }
    if (typeof MutationObserver === 'function' && document.body) {
      observer = new MutationObserver((mutations) => {
        if (destroyed || mutDepth > 0) return;
        let touched = false;
        const regionCache = new Map();
        const getRegions = (tgt) => {
          let rec = regionCache.get(tgt);
          if (rec) return rec;
          const inEditor = Boolean(tgt.isContentEditable || tgt.closest?.('[data-testid="agent-input-box"] [contenteditable="true"]'));
          if (inEditor) {
            rec = { inEditor: true, inResp: false, inSidebar: false, inConv: false, inComp: true };
          } else {
            const inResp = tgt.closest?.(RESPONSE_SELECTOR);
            if (inResp) {
              rec = { inEditor: false, inResp: true, inSidebar: false, inConv: true, inComp: false };
            } else {
              const inSidebar = Boolean(tgt.closest?.('[data-testid="sidebar-split"], aside'));
              const inConv = !inSidebar && Boolean(tgt.closest?.('[data-testid="conversation-view"]'));
              const inComp = !inSidebar && !inConv && Boolean(tgt.closest?.('[data-testid="agent-input-box"]'));
              rec = { inEditor: false, inResp: false, inSidebar, inConv, inComp };
            }
          }
          regionCache.set(tgt, rec);
          return rec;
        };

        const allDirtySet = () =>
          pendingDirty.sidebarLayout &&
          pendingDirty.home &&
          pendingDirty.model &&
          pendingDirty.overlay &&
          pendingDirty.conv &&
          (!codeFoldCtl || pendingFullCode) &&
          pendingDirty.composer &&
          pendingDirty.sidecar;

        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          const tgt = m.target;
          if (!tgt || tgt.nodeType !== 1) continue;
          if (m.type === 'attributes') {
            const tgtTid = tgt.getAttribute?.('data-testid') || '';
            if (tgtTid !== 'conversation-row-sidebar' && tgtTid !== 'conversation-view') continue;
            if (isOwnOrIgnoredNode(tgt)) continue;
            if (tgtTid === 'conversation-row-sidebar') {
              pendingDirty.sidebar = true;
              touched = true;
            } else if (tgtTid === 'conversation-view') {
              pendingDirty.conv = true;
              if (codeFoldCtl && m.attributeName === 'data-cascade-id') pendingFullCode = pendingDirty.code = true;
              touched = true;
            }
            continue;
          }

          if (allDirtySet()) break;
          if (isOwnOrIgnoredNode(tgt)) continue;

          const hasAdded = Boolean(m.addedNodes && m.addedNodes.length > 0);
          const hasRemoved = Boolean(m.removedNodes && m.removedNodes.length > 0);
          if (!hasAdded && !hasRemoved) continue;

          const regions = getRegions(tgt);
          if (regions.inEditor) {
            // Pure typing / Lexical text-node mutations inside [contenteditable="true"] are handled directly by input/selection listeners
            continue;
          }

          if (regions.inSidebar && sidebarSwitcherCtl?.observesRowsAt(tgt)) {
            // Row classification is handled by the scoped observer during the same native commit.
            pendingDirty.sidebar = touched = true;
            continue;
          }

          if (regions.inConv && recordCodeChanges(tgt)) touched = true;
          if (regions.inResp) {
            if (tgt.matches?.(RESPONSE_CONTROLS)) pendingDirty.conv = touched = true;
            const recordResponseNodes = (nodes, added) => {
              for (const node of nodes) {
                if (node.nodeType !== 1 || isOwnOrIgnoredNode(node)) continue;
                if (added && choreoCtl && tgt === regions.inResp && node.matches?.(STREAM_BLOCK_SELECTOR)) {
                  newStreamBlocks.add(node);
                  touched = true;
                }
                if (recordCodeChanges(node, true)) touched = true;
                if (node.matches?.(RESPONSE_CONTROLS) ||
                    node.previousElementSibling?.matches('[data-testid="thinking-collapsible-trigger"][aria-expanded="true"]') ||
                    tgt.firstElementChild?.matches?.('[data-testid="thinking-collapsible-trigger"], [data-testid="changed-files-card-header"]') ||
                    (node.firstElementChild && node.querySelector?.(RESPONSE_CONTROLS))) {
                  pendingDirty.conv = touched = true;
                }
              }
            };
            if (hasAdded) recordResponseNodes(m.addedNodes, true);
            if (hasRemoved) recordResponseNodes(m.removedNodes, false);
            continue;
          }

          const checkList = (nodes) => {
            if (!nodes) return;
            for (let k = 0; k < nodes.length; k++) {
              const n = nodes[k];
              if (n.nodeType !== 1 || isOwnOrIgnoredNode(n)) continue;
              touched = true;
              markDirtyFromElement(n, regions.inSidebar, regions.inConv, regions.inComp);
              if (allDirtySet()) return;
            }
          };
          if (hasAdded) checkList(m.addedNodes);
          if (hasRemoved && !allDirtySet()) checkList(m.removedNodes);
        }
        if (touched && pendingDirty.home && geminiRippleCtl) {
          const greeting = document.querySelector('[data-testid="home-greeting"]');
          if (greeting !== observerHomeGreeting) {
            // Attach retained canvases during a native route commit, ahead of the frame batch.
            observerHomeGreeting = greeting;
            syncSeatContainers();
            geminiRippleCtl.sync(readAgentActivity());
          }
        }
        if (touched) scheduleSync();
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-selected', 'aria-selected', 'data-cascade-id'],
      });

      bodyClassObserver = new MutationObserver(() => {
        if (destroyed || mutDepth > 0) return;
        const isDark = applyRootAttributes(false);
        syncTitleBarOverlay(isDark);
        syncSidecarIframes(false);
        geminiRippleCtl?.refreshTheme?.();
      });
      bodyClassObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['class'],
      });
    }

    const syncBackgroundMotion = () => {
      const paused = Boolean(settings.pauseMotionInBackground && lastAppliedBlur);
      if (backgroundMotionPaused === paused) return;
      backgroundMotionPaused = paused;
      if (paused) setAttrIfChanged(document.documentElement, 'data-ag-lite-cs-motion-paused', '1');
      else removeAttrIfPresent(document.documentElement, 'data-ag-lite-cs-motion-paused');
      geminiRippleCtl?.setMotionPaused?.(paused);
      choreoCtl?.setMotionPaused?.(paused);
      modelGlyphCtl?.setMotionPaused?.(paused);
      if (effortBridge) window.dispatchEvent(new Event('ag-prism-lite-motion-change'));
    };

    const onFocusOrVis = (event) => {
      if (destroyed) return;
      applyRootAttributes();
      syncBackgroundMotion();
      if (event.type === 'visibilitychange') geminiRippleCtl?.sync(readAgentActivity());
      if (!document.hidden) scheduleSync();
    };
    document.addEventListener('visibilitychange', onFocusOrVis);
    window.addEventListener('focus', onFocusOrVis);
    window.addEventListener('blur', onFocusOrVis);

    const onCaretFocusIn = (e) => {
      if (destroyed || !smoothCaretCtl) return;
      if (e.target?.closest?.('[data-testid="agent-input-box"] [contenteditable="true"]')) {
        smoothCaretCtl.queue(false, false, false, false);
      }
    };
    const onCaretFocusOut = () => {
      if (destroyed || !smoothCaretCtl) return;
      smoothCaretCtl.queue(false, true, false, false);
    };
    const onCaretSelection = () => {
      if (destroyed || !smoothCaretCtl) return;
      const active = document.activeElement;
      if (
        smoothCaretCtl.hasVisibleCaret?.() ||
        active?.closest?.('[data-testid="agent-input-box"] [contenteditable="true"]')
      ) {
        smoothCaretCtl.queue(false, false, false, false);
      }
    };
    const onCaretInput = (e) => {
      if (destroyed || !smoothCaretCtl) return;
      if (e.target?.closest?.('[data-testid="agent-input-box"] [contenteditable="true"]')) {
        smoothCaretCtl.queue(true, false, false, false);
      }
    };
    document.addEventListener('focusin', onCaretFocusIn, true);
    document.addEventListener('focusout', onCaretFocusOut, true);
    document.addEventListener('selectionchange', onCaretSelection);
    document.addEventListener('input', onCaretInput, true);
    document.addEventListener('keydown', onCaretInput, true);

    let mediaQuery = null;
    const onMediaChange = () => {
      if (destroyed || settings.themeMode !== 'auto') return;
      const isDark = applyRootAttributes(false);
      syncTitleBarOverlay(isDark);
      syncSidecarIframes(true);
      geminiRippleCtl?.refreshTheme?.();
      edgeAuraCtl?.refreshTheme?.();
    };
    if (typeof window.matchMedia === 'function') {
      try {
        mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
        mediaQuery.addEventListener?.('change', onMediaChange);
      } catch {}
    }

    runSync({
      sidebar: true,
      sidebarLayout: true,
      home: true,
      model: true,
      overlay: true,
      conv: true,
      code: true,
      composer: true,
      sidecar: true,
    });

    // 6. Clean disposal hook
    const dispose = () => {
      if (destroyed) return;
      destroyed = true;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (slowSyncTimer) { clearTimeout(slowSyncTimer); slowSyncTimer = 0; }
      try { observer?.disconnect(); } catch {}
      try { bodyClassObserver?.disconnect(); } catch {}
      try { htmlAttrObserver?.disconnect(); } catch {}
      document.removeEventListener('visibilitychange', onFocusOrVis);
      window.removeEventListener('focus', onFocusOrVis);
      window.removeEventListener('blur', onFocusOrVis);
      document.removeEventListener('focusin', onCaretFocusIn, true);
      document.removeEventListener('focusout', onCaretFocusOut, true);
      document.removeEventListener('selectionchange', onCaretSelection);
      document.removeEventListener('input', onCaretInput, true);
      document.removeEventListener('keydown', onCaretInput, true);
      try { mediaQuery?.removeEventListener?.('change', onMediaChange); } catch {}

      try { geminiRippleCtl?.destroy?.(); } catch {}
      try { choreoCtl?.destroy?.(); } catch {}
      try { edgeAuraCtl?.destroy?.(); } catch {}
      try { smoothCaretCtl?.teardown?.(); } catch {}
      try { modelGlyphCtl?.teardownCrystalMount?.(); } catch {}
      try { effortBridge?.destroy?.(); } catch {}
      try { codeFoldCtl?.destroy?.(); } catch {}
      try { repoPickerCtl?.destroy?.(); } catch {}
      try { sidebarSwitcherCtl?.destroy?.(); } catch {}

      document.querySelectorAll('[data-testid="agent-input-box"] .hidden-if-empty.surface-composer-card').forEach((el) => {
        el.classList.remove('surface-composer-card');
      });

      document.getElementById(STYLE_ID)?.remove();
      document.querySelectorAll('[data-ag-lite-owned="1"]').forEach((n) => n.remove());

      const html = document.documentElement;
      if (html) {
        [
          'data-ag-lite-cs-style', 'data-ag-lite-cs-theme', 'data-ag-lite-cs-palette', 'data-ag-lite-cs-light-preset',
          'data-ag-lite-cs-accent', 'data-ag-lite-cs-corners', 'data-ag-lite-cs-code-font', 'data-ag-lite-cs-ligatures',
          'data-ag-lite-cs-ambient', 'data-ag-lite-cs-home', 'data-ag-lite-cs-composer', 'data-ag-lite-cs-sidebar',
          'data-ag-lite-cs-sidebar-compact', 'data-ag-lite-cs-sb-fold', 'data-ag-lite-cs-motion',
          'data-ag-lite-cs-smooth-caret', 'data-ag-lite-cs-effort-slider', 'data-ag-lite-cs-lang',
          'data-ag-lite-cs-cjk', 'data-ag-lite-cs-win-blur', 'data-ag-lite-cs-motion-paused',
        ].forEach((attr) => removeAttrIfPresent(html, attr));
      }

      document.querySelectorAll('[data-ag-lite-cs-sheet-inset="1"]').forEach((el) => {
        el.removeAttribute('data-ag-lite-cs-sheet-inset');
      });

      const setter = typeof window !== 'undefined' ? window.electronNative?.setTitleBarOverlay : null;
      if (typeof setter === 'function') {
        const nativeDark = resolveThemeIsDark({ themeMode: 'auto' });
        try {
          setter({
            color: nativeDark ? '#18181B' : '#FFFFFF',
            symbolColor: nativeDark ? '#E4E4E7' : '#18181B',
          });
        } catch {}
      }
      if (G.__obsidian_prism_lite_dispose === dispose) {
        delete G.__obsidian_prism_lite_dispose;
      }
      if (G.__agPrismLiteState) delete G.__agPrismLiteState;
    };

    G.__obsidian_prism_lite_dispose = dispose;
    G.__agPrismLiteState = { version, settings, lastSidecarSig };
    return dispose;
  }

  G.__obsidianPrismLiteMount = mount;
  if (typeof module === 'object' && module.exports) {
    module.exports = { mount, resolveThemeIsDark, resolveAmbientAttr, rgbToHex };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
