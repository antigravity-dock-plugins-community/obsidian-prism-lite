// Obsidian Prism — Home Interactive ASCII Matrix & Silk Skimmer Ripple Host (home-ripple-host.js)
// Manages WebGPU-first / WebGL2 / 2D glyph ripple field & horizon glow via OffscreenCanvas + Blob Worker
// (with automatic main-thread GPU/2D fallback), skimmer physics, a 60 FPS render loop, and renderer reuse across homepage visits.

(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const parseAmbientScale = (raw) =>
    G.__agPrismLiteRippleCore?.parseAmbientScale
      ? G.__agPrismLiteRippleCore.parseAmbientScale(raw)
      : raw === null || raw === undefined || raw === ''
      ? 1
      : Math.max(0, Math.min(1, Number(raw) > 1 ? Number(raw) / 100 : Number.isFinite(Number(raw)) ? Number(raw) : 1));

  function createHomeRippleController({
    rippleCore,
    isDestroyed,
    isAllowed,
    isDarkTheme,
    motionReduced,
    getTargetFps = () => 60,
    getAmbientIntensity,
    getAccentTone,
    setAttrIfChanged,
    onPointerPressMascot,
  }) {
    let rippleMount = null;
    let motionPaused = false;
    const animationClock = rippleCore.createAnimationClock();
    const resolveHomeFps = () => {
      const raw = typeof getTargetFps === 'function' ? getTargetFps() : 60;
      if (raw === undefined || raw === null || raw === '' || typeof raw === 'boolean') return 60;
      const n = Number(raw);
      return n === 0 ? 0 : (n === 120 ? 120 : 60);
    };

    function canCreateWorker() {
      return rippleCore && G.__agRippleForceMainThread !== true && G.__agRippleForce2D !== true &&
        typeof Worker === 'function' && typeof Blob === 'function' &&
        typeof OffscreenCanvas === 'function' && typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function' && typeof rippleCore.createRippleWorkerSource === 'function';
    }

    function createWorker() {
      if (!canCreateWorker()) return null;
      let url;
      try {
        url = URL.createObjectURL(new Blob([rippleCore.createRippleWorkerSource()], { type: 'application/javascript' }));
        return { worker: new Worker(url), url };
      } catch {
        if (url) revokeWorkerUrl({ url });
        return null;
      }
    }

    function revokeWorkerUrl(record) {
      if (!record?.url) return;
      try { URL.revokeObjectURL(record.url); } catch {}
      record.url = null;
    }

    function getRootHtml() {
      return typeof document !== 'undefined' ? document.documentElement : null;
    }

    function resolveAmbientScale() {
      if (typeof getAmbientIntensity === 'function') {
        return parseAmbientScale(getAmbientIntensity());
      }
      return parseAmbientScale(getRootHtml()?.getAttribute?.('data-ag-lite-cs-ambient'));
    }

    function resolveSpectrumMode(dark) {
      const html = getRootHtml();
      const rawTone =
        (typeof getAccentTone === 'function' ? getAccentTone() : null) ||
        html?.getAttribute?.('data-ag-lite-cs-accent') ||
        'follow';
      if (rawTone === 'mono' || rawTone === 'cobalt' || rawTone === 'iris' || rawTone === 'amber') {
        return rawTone;
      }
      const pal = html?.getAttribute?.('data-ag-lite-cs-palette') || 'obsidian';
      if (pal === 'warm' || pal === 'claude') return 'warm';
      if (!dark && pal === 'obsidian' && html?.getAttribute?.('data-ag-lite-cs-light-preset') === 'alabaster') return 'warm';
      return 'default';
    }

    function sampleRippleThemeTokens(canvas) {
      const cs = typeof getComputedStyle === 'function' && canvas ? getComputedStyle(canvas) : null;
      const dark = isDarkTheme();
      const spec = resolveSpectrumMode(dark);
      const defaultWaveLight =
        spec === 'mono'
          ? [51, 65, 85]
          : spec === 'iris'
          ? [124, 58, 237]
          : spec === 'amber'
          ? [217, 119, 6]
          : spec === 'warm'
          ? [194, 89, 52]
          : [37, 99, 235];
      const ink =
        (cs && rippleCore.parseCssColorToRgb(cs.getPropertyValue('--ag-cs-ripple-ink'))) ||
        (dark ? [146, 148, 156] : [104, 114, 134]);
      const wave =
        (cs && rippleCore.parseCssColorToRgb(cs.getPropertyValue('--ag-cs-ripple-wave'))) ||
        (dark ? [214, 218, 228] : defaultWaveLight);
      const fontFamily = (cs && cs.getPropertyValue('--font-mono').trim()) || 'ui-monospace, Consolas, monospace';
      return { ink, wave, dark, fontFamily };
    }

    function buildRipplePalette(tokens, auraState, now, ambientScale = 1, spectrumMode = 'default') {
      const t = tokens || {
        ink: isDarkTheme() ? [146, 148, 156] : [104, 114, 134],
        wave: isDarkTheme() ? [214, 218, 228] : [37, 99, 235],
        dark: isDarkTheme(),
        fontFamily: 'ui-monospace, Consolas, monospace',
      };
      const amb = Math.max(0, Math.min(1, Number.isFinite(ambientScale) ? ambientScale : 1));
      const auraAllowed = Boolean(auraState && auraState.active && !motionReduced() && amb > 0.001);
      const aura = auraAllowed
        ? { x: auraState.x, y: auraState.y, radius: 230, strength: amb, active: true }
        : { x: 0, y: 0, radius: 230, strength: 0, active: false };
      return {
        ink: t.ink,
        wave: t.wave,
        dark: t.dark,
        fontFamily: t.fontFamily,
        prismStrength: amb * (spectrumMode === 'mono' ? 0.45 : 1),
        ambientIntensity: amb,
        spectrum: spectrumMode,
        nebula: amb <= 0.001 ? false : undefined,
        aura,
        auraPhase: (now || 0) * 0.0006,
      };
    }

    function unbindRoot(m) {
      if (!m?.root) return;
      m.root.removeEventListener('pointerdown', m.onPress);
      m.onMove && m.root.removeEventListener('pointermove', m.onMove);
      m.onLeave && m.root.removeEventListener('pointerleave', m.onLeave);
      m.root.removeAttribute('data-ag-lite-glow-seat');
      m.root = null;
    }

    function parkRipple() {
      if (!rippleMount?.root) return;
      const m = rippleMount;
      m.ro?.disconnect();
      unbindRoot(m);
      m.park();
    }

    function unmountRipple() {
      if (!rippleMount) return;
      const m = rippleMount;
      rippleMount = null;
      m.ro?.disconnect();
      m.cancelPending?.();
      unbindRoot(m);
      m.unsubscribeGpuLoss?.();
      m.disposeWorker?.();
      m.field.dispose();
      m.glow?.dispose?.();
      m.host.remove();
    }

    function createCanvasPair() {
      const glowCanvas = document.createElement('canvas');
      glowCanvas.className = 'ag-lite-brand-glow';
      glowCanvas.setAttribute('data-testid', 'onboarding-brand-glow');
      glowCanvas.setAttribute('aria-hidden', 'true');
      const canvas = document.createElement('canvas');
      canvas.className = 'ag-lite-ripple-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      return { glowCanvas, canvas };
    }

    function syncRipple(home, conversation = false, running = false) {
      if (!rippleCore || typeof document === 'undefined') return;
      if (!isAllowed()) {
        unmountRipple();
        return;
      }
      home ||= document.querySelector('.agy-home');
      if (!home) {
        parkRipple();
        return;
      }
      if (!rippleMount) {
        createMount(home, conversation, running);
      } else if (rippleMount.root !== home || rippleMount.conversation !== conversation || !rippleMount.host.isConnected) {
        rippleMount.ro?.disconnect();
        rippleMount.cancelPending();
        unbindRoot(rippleMount);
        rippleMount.attach(home, conversation, running);
      } else {
        rippleMount.updateActivity(running);
      }
    }

    function createMount(home, conversation, running) {
      const host = document.createElement('div');
      host.className = 'ag-lite-ripple-host';
      host.setAttribute('aria-hidden', 'true');
      host.setAttribute('translate', 'no');
      host.setAttribute('data-no-translate', 'true');
      host.setAttribute('data-antigravity-zh-skip', '1');
      host.setAttribute('data-ag-localization-skip', 'true');
      host.setAttribute('data-ag-lite-owned', '1');
      let { glowCanvas, canvas } = createCanvasPair();
      host.appendChild(glowCanvas);
      host.appendChild(canvas);

      const auraState = { x: 0, y: 0, active: false };
      let lastSkimX = null;
      let lastSkimY = null;
      let lastSkimAt = 0;
      let skimCarryDist = 0;
      let cachedThemeTokens = null;
      let cachedCanvasRect = null;
      let cachedCanvasRectAt = 0;
      const emptyGlow = { mode: 'none', resize() {}, draw() {}, dispose() {} };
      const emptyField = { mode: 'none', dispose() {}, invalidate() {}, setCalmZones() {}, draw() {}, needsDraw: () => false, busy: () => false };

      const state = {
        root: null,
        conversation,
        host,
        glowCanvas,
        canvas,
        worker: null,
        useWorker: false,
        width: -1,
        height: -1,
        dpr: 0,
        aura: { reach: 0.47, strength: 1.0 },
        tideSwellAt: 0,
        waves: { height: new Float32Array(0), active: () => false, disturb() {}, skimmer() {}, advance() {} },
        glow: emptyGlow,
        field: emptyField,
        ro: null,
        onPress: null,
        onMove: null,
        onLeave: null,
        wake: null,
        refreshTheme: null,
        disposeWorker: null,
        cancelPending: null,
      };
      let layoutFrame = null;
      let resizeTimer = null;
      let pointerFrame = null;
      let pointerSample = null;
      let fieldCols = 0;
      let fieldRows = 0;
      let laidOutForConversation = null;
      let suspended = false;
      let active = false;
      const conversationHorizon = rippleCore.createConversationHorizon();
      let previous = null;
      let priming = false;
      let themeDirty = false;
      let needsCalmZones = false;
      let glowPresented = false;
      let fieldPresented = false;
      let presented = false;
      const isCurrent = () => !isDestroyed() && rippleMount === state;
      const loop = rippleCore.createHomeFrameLoop(
        (frame) => requestAnimationFrame(frame),
        (id) => cancelAnimationFrame(id),
        drawFrame,
      );
      let workerRecord = null;
      let workerFailed = false;
      let skipWebGPU = false;

      function disposeWorker() {
        if (state.worker) {
          try { state.worker.postMessage({ type: 'dispose' }); } catch {}
          try { state.worker.terminate(); } catch {}
          state.worker = null;
        }
        state.useWorker = false;
        revokeWorkerUrl(workerRecord);
        workerRecord = null;
      }
      state.disposeWorker = disposeWorker;

      function readCalmZonesBatched() {
        const curHome = state.root;
        if (!curHome || state.conversation) return [];
        const greet = curHome.querySelector('[data-testid="home-greeting"]');
        const c = canvas.getBoundingClientRect();
        cachedCanvasRect = c;
        cachedCanvasRectAt = performance.now();
        if (!greet) return [];
        const g = greet.getBoundingClientRect();
        if (!c.width || !g.width) return [];
        return [{ x: g.left - c.left - 28, y: g.top - c.top - 14, w: g.width + 56, h: g.height + 28 }];
      }

      function mountMainThreadRenderers() {
        state.glow = rippleCore.mountBrandHorizonGlow
          ? rippleCore.mountBrandHorizonGlow(glowCanvas, {
              keepDrawingWhenHidden: true,
              skipWebGPU,
              onRendererReady,
            })
          : emptyGlow;
      }

      function fallbackToMainThread() {
        if (workerFailed) return;
        workerFailed = true;
        resetRenderers();
      }

      function resetRenderers() {
        const prevStage = canvas.getAttribute('data-ag-lite-ripple-stage');
        const prevW = canvas.style.width;
        const prevH = canvas.style.height;
        state.cancelPending();
        disposeWorker();
        state.glow.dispose();
        state.field.dispose();
        state.glow = emptyGlow;
        state.field = emptyField;
        fieldCols = fieldRows = 0;

        // A canvas cannot switch graphics APIs once its context has been created.
        const fresh = createCanvasPair();
        if (prevStage) fresh.canvas.setAttribute('data-ag-lite-ripple-stage', prevStage);
        if (prevW) fresh.canvas.style.width = prevW;
        if (prevH) fresh.canvas.style.height = prevH;
        try {
          if (glowCanvas.parentElement === host) host.replaceChild(fresh.glowCanvas, glowCanvas);
          if (canvas.parentElement === host) host.replaceChild(fresh.canvas, canvas);
        } catch {
          host.appendChild(fresh.glowCanvas);
          host.appendChild(fresh.canvas);
        }
        glowCanvas = fresh.glowCanvas;
        canvas = fresh.canvas;
        state.glowCanvas = glowCanvas;
        state.canvas = canvas;
        cachedCanvasRect = null;
        state.width = -1;
        state.height = -1;
        glowPresented = fieldPresented = presented = false;
        host.removeAttribute('data-ag-lite-ripple-presented');
        if (state.root) {
          queueLayout();
        } else if (priming) {
          // Retry the fallback when a visible surface attaches.
          priming = false;
          host.remove();
        }
      }

      state.unsubscribeGpuLoss = rippleCore.onWebGPUDeviceLost?.(() => {
        if (!isCurrent() || state.useWorker || (state.glow.mode !== 'webgpu' && state.field.mode !== 'webgpu')) return;
        skipWebGPU = workerFailed = true;
        if (state.glow.mode === 'webgpu') host.setAttribute('data-ag-lite-ripple-recovering', '1');
        resetRenderers();
      });

      function revealFrame(glow, field) {
        if (!isCurrent()) return;
        if (glow) host.removeAttribute('data-ag-lite-ripple-recovering');
        if (presented) return;
        glowPresented ||= Boolean(glow);
        fieldPresented ||= Boolean(field);
        if ((glowPresented || fieldPresented) &&
            (glowPresented || state.glow.mode === 'none') &&
            (state.conversation || fieldPresented || state.field.mode === 'none')) {
          presented = true;
          setAttrIfChanged(host, 'data-ag-lite-ripple-presented', '1');
          if (priming) {
            priming = false;
            state.worker?.postMessage({ type: 'park' });
            host.remove();
          }
        }
      }

      function onRendererReady() {
        revealFrame(false, false);
        wake();
      }

      function tryInitWorker(w, h, dpr, cols, rows, nextPw, nextPh, calmZones) {
        if (workerFailed || state.worker || typeof canvas.transferControlToOffscreen !== 'function' ||
            typeof glowCanvas.transferControlToOffscreen !== 'function') return false;
        workerRecord = createWorker();
        if (!workerRecord) return false;
        const wkr = workerRecord.worker;

        let offGlow = null;
        let offRipple = null;
        try {
          offGlow = glowCanvas.transferControlToOffscreen();
          offRipple = canvas.transferControlToOffscreen();
        } catch {
          try { wkr.terminate(); } catch {}
          revokeWorkerUrl(workerRecord);
          workerRecord = null;
          return false;
        }

        state.worker = wkr;
        state.useWorker = true;
        state.field = {
          mode: 'worker',
          dispose() {},
          invalidate() {},
          setCalmZones(z) { state.worker?.postMessage({ type: 'calmZones', calmZones: z }); },
          draw() {},
          needsDraw: () => false,
          busy: () => false,
          triggerLiftoffBurst(nx, ny) {
            state.worker?.postMessage({ type: 'liftoffBurst', normX: nx, normY: ny });
            return true;
          },
          triggerTideSwell() {
            state.worker?.postMessage({ type: 'tideSwell' });
            return true;
          },
        };
        state.glow = {
          mode: 'worker',
          resize() {},
          invalidate() {},
          clear() {},
          releaseBackingStore() {},
          draw() {},
          dispose() {},
        };

        wkr.onmessage = (ev) => {
          const msg = ev && ev.data;
          if (!msg || isDestroyed() || state.worker !== wkr) return;
          if (msg.type === 'ready') {
            revokeWorkerUrl(workerRecord);
            state.field.mode = msg.fieldMode || 'webgpu';
            state.glow.mode = msg.glowMode || 'webgpu';
            revealFrame(false, false);
          } else if (msg.type === 'frame-ready') {
            if (msg.glowMode) state.glow.mode = msg.glowMode;
            if (msg.fieldMode) state.field.mode = msg.fieldMode;
            revealFrame(msg.glow, msg.field);
          } else if (msg.type === 'renderer-recovering') {
            if (msg.glow) host.setAttribute('data-ag-lite-ripple-recovering', '1');
          } else if (msg.type === 'gpu-recovery-failed') {
            skipWebGPU = true;
            resetRenderers();
          } else if (msg.type === 'init-error') {
            fallbackToMainThread();
          }
        };
        wkr.onerror = () => {
          if (isCurrent() && state.worker === wkr) {
            fallbackToMainThread();
          }
        };

        const tokens = cachedThemeTokens || sampleRippleThemeTokens(canvas);
        cachedThemeTokens = tokens;
        const amb = resolveAmbientScale();
        const specMode = resolveSpectrumMode(tokens.dark);
        wkr.postMessage(
          {
            type: 'init',
            glowCanvas: offGlow,
            rippleCanvas: offRipple,
            width: w,
            height: h,
            dpr,
            pw: nextPw,
            ph: nextPh,
            cols,
            rows,
            glowDpr: 0.6,
            tokens,
            spectrumMode: specMode,
            ambientScale: amb,
            calmZones,
            still: motionReduced(),
            conversation: state.conversation,
            running: active,
            suspended,
            motionPaused,
            homeFps: resolveHomeFps(),
            skipWebGPU,
          },
          [offGlow, offRipple]
        );
        return true;
      }

      function layout() {
        const viewport = state.root;
        if (!viewport) return;
        const w = viewport.clientWidth;
        const h = Math.round(viewport.clientHeight * (state.conversation ? 0.32 : 1));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (w <= 0 || h <= 0) return;
        if (w === state.width && h === state.height && dpr === state.dpr && laidOutForConversation === state.conversation) {
          if (needsCalmZones) state.field.setCalmZones?.(readCalmZonesBatched());
          needsCalmZones = false;
          return;
        }
        needsCalmZones = false;
        const cols = state.conversation ? 0 : Math.ceil(w / rippleCore.RIPPLE.cellWidth);
        const rows = state.conversation ? 0 : Math.ceil(h / rippleCore.RIPPLE.cellHeight);
        const calmZones = readCalmZonesBatched();
        cachedThemeTokens ||= sampleRippleThemeTokens(canvas);
        state.width = w;
        state.height = h;
        state.dpr = dpr;
        laidOutForConversation = state.conversation;
        const pw = Math.round(cols * rippleCore.RIPPLE.cellWidth * dpr);
        const ph = Math.round(rows * rippleCore.RIPPLE.cellHeight * dpr);
        if (!state.conversation) {
          canvas.style.width = `${cols * rippleCore.RIPPLE.cellWidth}px`;
          canvas.style.height = `${rows * rippleCore.RIPPLE.cellHeight}px`;
        }
        cachedCanvasRect = null;

        if (!state.worker && !workerFailed && tryInitWorker(w, h, dpr, cols, rows, pw, ph, calmZones)) {
          return;
        }
        if (state.useWorker && state.worker) {
          state.worker.postMessage({
            type: 'resize',
            width: w,
            height: h,
            dpr,
            pw,
            ph,
            cols,
            rows,
            glowDpr: 0.6,
            tokens: cachedThemeTokens,
            spectrumMode: resolveSpectrumMode(cachedThemeTokens.dark),
            ambientScale: resolveAmbientScale(),
            calmZones,
            still: motionReduced(),
          });
          return;
        }

        if (state.glow.mode === 'none' && rippleCore.mountBrandHorizonGlow) {
          mountMainThreadRenderers();
        }
        state.glow.resize(w, h, 0.6);
        if (state.conversation) return;
        if (canvas.width !== pw) canvas.width = pw;
        if (canvas.height !== ph) canvas.height = ph;
        if (cols === fieldCols && rows === fieldRows) {
          state.field.setCalmZones?.(calmZones);
          state.field.invalidate?.();
            return;
        }
        fieldCols = cols;
        fieldRows = rows;
        state.field.dispose();
        state.waves = rippleCore.createWaveField(cols, rows);
        state.field = rippleCore.createGlyphField(canvas, cols, rows, state.waves, {
          calmZones,
          keepDrawingWhenHidden: true,
          skipWebGPU,
          onRendererReady,
        });
      }

      function queueLayout() {
        if (layoutFrame !== null || !isCurrent() || !state.root || (motionPaused && presented)) return;
        const run = () => {
          layoutFrame = null;
          if (!isCurrent()) return;
          layout();
          wake();
        };
        if (typeof requestAnimationFrame === 'function') layoutFrame = requestAnimationFrame(run);
        else run();
      }

      function cancelPointerMove() {
        if (pointerFrame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(pointerFrame);
        pointerFrame = null;
        pointerSample = null;
      }

      state.cancelPending = () => {
        loop.stop();
        cancelPointerMove();
        if (layoutFrame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(layoutFrame);
        if (resizeTimer !== null) clearTimeout(resizeTimer);
        layoutFrame = resizeTimer = null;
      };

      function canDraw(renderer) {
        return renderer.mode !== 'none' && renderer.mode !== 'webgpu-pending';
      }

      function wake() {
        if (!state.useWorker && !suspended && (!motionPaused || !presented) && state.root && isCurrent() &&
            (canDraw(state.glow) || (!state.conversation && canDraw(state.field)))) loop.start();
      }

      function drawFrame(time) {
        if (!isCurrent() || !state.root || state.useWorker || suspended || (motionPaused && presented)) return false;
        const now = animationClock.now(time);
        const still = motionReduced();
        if (state.conversation) {
          if (!canDraw(state.glow)) return false;
          cachedThemeTokens ||= sampleRippleThemeTokens(canvas);
          const dark = cachedThemeTokens.dark;
          revealFrame(conversationHorizon.draw(state.glow, now, dark, resolveAmbientScale(), resolveSpectrumMode(dark), still), false);
          return !motionPaused && !still && state.glow.mode !== '2d' && conversationHorizon.isActive();
        }
        if (!canDraw(state.glow) && !canDraw(state.field)) return false;
        if (!motionPaused) {
          if (previous !== null && !still) state.waves.advance(Math.min(0.05, Math.max(0, (now - previous) / 1000)));
          previous = now;
        }

        const tideElapsed = state.tideSwellAt > 0 ? now - state.tideSwellAt : -1;
        const inTideSwell = !still && tideElapsed >= 0 && tideElapsed < 480;
        if (state.tideSwellAt > 0 && !inTideSwell) {
          state.tideSwellAt = 0;
          state.aura.reach = 0.47;
          state.aura.strength = 1;
        } else if (inTideSwell) {
          const p = Math.max(0, Math.min(1, tideElapsed / 480));
          const ease = 1 - Math.pow(1 - p, 2.2);
          state.aura.reach = 0.2 + (0.47 - 0.2) * ease;
          state.aura.strength = 0.32 + (1 - 0.32) * ease;
        }

        const ambientScale = resolveAmbientScale();
        cachedThemeTokens ||= sampleRippleThemeTokens(canvas);
        const spectrumMode = resolveSpectrumMode(cachedThemeTokens.dark);
        const pal = buildRipplePalette(cachedThemeTokens, auraState, now, ambientScale, spectrumMode);
        const glowDrew = (!motionPaused || !glowPresented) && canDraw(state.glow) && state.glow.draw(now, {
          dark: pal.dark,
          still,
          strength: inTideSwell ? state.aura.strength : 1,
          reach: state.aura.reach,
          ambientIntensity: ambientScale,
          spectrum: spectrumMode,
        });
        const fieldDrew = (!motionPaused || !fieldPresented) && canDraw(state.field) && state.field.draw(now, pal, still);
        revealFrame(glowDrew, fieldDrew);

        return !motionPaused && (!still || (!glowPresented && canDraw(state.glow)) || (!fieldPresented && canDraw(state.field)));
      }

      state.wake = wake;
      state.setMotionPaused = () => {
        if (motionPaused) state.cancelPending();
        previous = null;
        lastSkimX = lastSkimY = null;
        skimCarryDist = 0;
        state.worker?.postMessage({ type: 'motion', paused: motionPaused });
        queueLayout();
        wake();
      };

      const invNonGl = () => {
        if (state.field?.mode !== 'webgl2' && state.field?.mode !== 'webgpu') {
          state.field?.invalidate?.();
        }
      };

      function processMove(ev) {
        if (motionPaused || motionReduced()) return;
        const nowRect = performance.now();
        if (!cachedCanvasRect || nowRect - cachedCanvasRectAt > 1500) {
          cachedCanvasRect = canvas.getBoundingClientRect();
          cachedCanvasRectAt = nowRect;
        }
        const rect = cachedCanvasRect;
        const x = ev.clientX - rect.left;
        const y = ev.clientY - rect.top;
        if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
          lastSkimX = lastSkimY = null;
          skimCarryDist = 0;
          if (state.useWorker && state.worker) {
            state.worker.postMessage({ type: 'pointerLeave' });
            return;
          }
          if (auraState.active) {
            auraState.active = false;
            invNonGl();
            wake();
          }
          return;
        }
        const now = performance.now();
        const ambientNow = resolveAmbientScale();
        if (state.useWorker && state.worker) {
          state.worker.postMessage({ type: 'pointerMove', x, y, ambientScale: ambientNow });
          return;
        }
        if (lastSkimX !== null && lastSkimY !== null) {
          const stepDist = Math.hypot(x - lastSkimX, y - lastSkimY);
          const dtSec = Math.max(0.004, (now - lastSkimAt) / 1000);
          const pxPerSec = stepDist / dtSec;
          if (pxPerSec >= 220) {
            skimCarryDist += stepDist;
            if (skimCarryDist >= 42) {
              skimCarryDist = Math.min(20, skimCarryDist - 42);
              const speedNorm = Math.max(0.05, Math.min(1, (pxPerSec - 220) / 1800));
              const col = Math.floor(x / rippleCore.RIPPLE.cellWidth);
              const row = Math.floor(y / rippleCore.RIPPLE.cellHeight);
              state.waves.skimmer?.(col, row, speedNorm);
            }
          } else {
            skimCarryDist *= 0.85;
          }
        }
        lastSkimX = x;
        lastSkimY = y;
        lastSkimAt = now;
        if (ambientNow > 0.001) {
          auraState.x = x;
          auraState.y = y;
          auraState.active = true;
          invNonGl();
          wake();
        } else if (state.waves.active()) {
          state.field.invalidate();
          wake();
        }
      }

      state.onMove = (ev) => {
        if (motionPaused || motionReduced() || !isCurrent()) return;
        if (pointerFrame === null) {
          processMove(ev);
          if (typeof requestAnimationFrame === 'function') {
            pointerFrame = requestAnimationFrame(() => {
              pointerFrame = null;
              const sample = pointerSample;
              pointerSample = null;
              if (sample && isCurrent() && !motionPaused && !motionReduced()) processMove(sample);
            });
          }
          return;
        }
        pointerSample = ev;
      };

      state.onLeave = () => {
        cancelPointerMove();
        lastSkimX = lastSkimY = null;
        skimCarryDist = 0;
        if (state.useWorker && state.worker) {
          state.worker.postMessage({ type: 'pointerLeave' });
          return;
        }
        if (auraState.active) {
          auraState.active = false;
          invNonGl();
          wake();
        }
      };

      state.onPress = (ev) => {
        if (ev.button !== 0 || motionPaused || motionReduced() || resolveAmbientScale() <= 0.001) return;
        const rect = canvas.getBoundingClientRect();
        cachedCanvasRect = rect;
        cachedCanvasRectAt = performance.now();
        const col = Math.floor((ev.clientX - rect.left) / rippleCore.RIPPLE.cellWidth);
        const row = Math.floor((ev.clientY - rect.top) / rippleCore.RIPPLE.cellHeight);
        if (state.useWorker && state.worker) {
          state.worker.postMessage({ type: 'pointerDown', col, row });
          onPointerPressMascot?.(ev.clientX);
          return;
        }
        state.waves.disturb(col, row);
        state.field.invalidate();
        wake();
        onPointerPressMascot?.(ev.clientX);
      };

      if (typeof ResizeObserver === 'function') {
        state.ro = new ResizeObserver(() => {
          cachedCanvasRect = null;
          if (!presented) {
            queueLayout();
          } else {
            // CSS stretches the last frame while the split pane is moving.
            if (resizeTimer !== null) clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
              resizeTimer = null;
              queueLayout();
            }, 75);
          }
        });
      }
      function concealForPrime() {
        host.setAttribute('data-ag-lite-ripple-priming', '1');
        document.body.appendChild(host);
      }

      state.park = () => {
        state.cancelPending();
        auraState.active = false;
        cachedCanvasRect = null;
        lastSkimX = lastSkimY = null;
        skimCarryDist = 0;
        previous = null;
        if (state.worker && !presented) {
          // Let an in-flight first render finish once, out of view.
          priming = true;
          concealForPrime();
          state.worker.postMessage({ type: 'finishPrime' });
        } else {
          state.worker?.postMessage({ type: 'park' });
          host.remove();
        }
      };
      function setActivity(nextRunning) {
        active = state.conversation && Boolean(nextRunning);
        suspended = state.conversation && Boolean(document.hidden);
        conversationHorizon.setRunning(active && (!suspended || motionPaused) && !motionReduced(), animationClock.now());
      }

      state.updateActivity = (nextRunning) => {
        const nextActive = state.conversation && Boolean(nextRunning);
        const nextSuspended = state.conversation && Boolean(document.hidden);
        if (active === nextActive && suspended === nextSuspended) return;
        setActivity(nextRunning);
        state.worker?.postMessage({ type: 'surface', conversation: state.conversation, running: active, suspended });
        if (suspended) {
          loop.stop();
          state.glow.pause?.();
        } else {
          wake();
        }
      };

      state.attach = (nextHome, nextConversation = false, nextRunning = false) => {
        priming = false;
        state.root = nextHome;
        state.conversation = nextConversation;
        setActivity(nextRunning);
        const homeFps = resolveHomeFps();
        loop.setFps(nextConversation ? 30 : homeFps);
        previous = null;
        auraState.active = false;
        lastSkimX = lastSkimY = null;
        skimCarryDist = 0;
        cachedCanvasRect = null;
        host.removeAttribute('data-ag-lite-ripple-priming');
        if (nextConversation) {
          host.setAttribute('data-ag-lite-ripple-surface', 'conversation');
          nextHome.setAttribute('data-ag-lite-glow-seat', '1');
        } else {
          host.removeAttribute('data-ag-lite-ripple-surface');
          nextHome.addEventListener('pointerdown', state.onPress, { passive: true });
          nextHome.addEventListener('pointermove', state.onMove, { passive: true });
          nextHome.addEventListener('pointerleave', state.onLeave, { passive: true });
        }
        nextHome.insertBefore(host, nextHome.firstChild);
        state.ro?.observe(nextHome);
        needsCalmZones = !nextConversation;
        if (themeDirty) state.refreshTheme();
        state.worker?.postMessage({ type: 'resume', conversation: nextConversation, running: active, suspended, homeFps });
        queueLayout();
      };
      state.refreshTheme = () => {
        if (!state.root) {
          themeDirty = true;
          return;
        }
        themeDirty = false;
        cachedThemeTokens = sampleRippleThemeTokens(canvas);
        if (state.useWorker && state.worker) {
          state.worker.postMessage({
            type: 'theme',
            tokens: cachedThemeTokens,
            spectrumMode: resolveSpectrumMode(cachedThemeTokens.dark),
            ambientScale: resolveAmbientScale(),
          });
          return;
        }
        state.field.invalidate();
        state.glow?.invalidate?.();
        wake();
      };
      rippleMount = state;
      state.attach(home, conversation, running);
    }

    function refreshTheme() { rippleMount?.refreshTheme?.(); }

    function setMotionPaused(paused) {
      if (motionPaused === paused) return;
      motionPaused = paused;
      animationClock.setPaused(paused);
      rippleMount?.setMotionPaused();
    }

    function triggerLiftoffBurst(composerRect) {
      if (!rippleMount?.root || rippleMount.conversation || typeof rippleMount.field?.triggerLiftoffBurst !== 'function') return;
      let normX = 0.5;
      let normY = 0.62;
      const cvRect = rippleMount.canvas?.getBoundingClientRect?.();
      if (composerRect && cvRect && cvRect.width > 0 && cvRect.height > 0) {
        normX = Math.max(0.05, Math.min(0.95, (composerRect.left + composerRect.width * 0.5 - cvRect.left) / cvRect.width));
        normY = Math.max(0.05, Math.min(0.95, (composerRect.top + composerRect.height * 0.5 - cvRect.top) / cvRect.height));
      }
      try {
        rippleMount.field.triggerLiftoffBurst(normX, normY);
        if (!rippleMount.useWorker) {
          rippleMount.field.invalidate?.();
          rippleMount.wake?.();
        }
      } catch {}
    }

    function triggerTideSwell() {
      if (!rippleMount?.root || rippleMount.conversation) return;
      rippleMount.tideSwellAt = animationClock.now();
      rippleMount.aura.reach = 0.2;
      rippleMount.aura.strength = 0.32;
      try {
        rippleMount.field?.triggerTideSwell?.();
        if (!rippleMount.useWorker) {
          rippleMount.field?.invalidate?.();
          rippleMount.wake?.();
        }
      } catch {}
    }

    return {
      sync: syncRipple,
      park: parkRipple,
      unmount: unmountRipple,
      destroy: unmountRipple,
      refreshTheme,
      setMotionPaused,
      triggerLiftoffBurst,
      triggerTideSwell,
      getMount: () => rippleMount,
    };
  }

  const api = { createHomeRippleController };
  if (typeof module === 'object' && module.exports) module.exports = api;
  G.__agPrismLiteHomeRippleHost = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
