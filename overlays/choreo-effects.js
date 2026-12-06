// Obsidian Prism Lite — Pure Fixed/One-Shot Choreography Effects (choreo-effects.js)
// Implements only zero-idle-cost, compositor-only fixed animations selected by user:
// 1. Changed-files card/header slow rainbow edge sweep settled after conversation switch (data-ag-lite-cs-caustic="1")
// 2. Model-switch composer rainbow ring + glyph pop (data-ag-lite-cs-fiber-camp)
// 3. Sidebar selected conversation glide pill (.ag-lite-sidebar-glide-pill via WAAPI)
// 4. Per-chunk CSS Custom Highlight API feathering while AI streams (with block-in fallback)
// 5. Smooth unfold for thinking / changed-files details (data-ag-lite-cs-unfold="1")

(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  function markSkipI18n(el) {
    if (!el || !el.setAttribute) return el;
    el.setAttribute('translate', 'no');
    el.setAttribute('data-no-translate', 'true');
    el.setAttribute('data-antigravity-zh-skip', '1');
    el.setAttribute('data-ag-localization-skip', 'true');
    el.setAttribute('data-ag-lite-owned', '1');
    return el;
  }

  function detectBrandFromText(text) {
    const s = String(text || '').toLowerCase();
    if (/claude|anthropic/.test(s)) return 'claude';
    if (/gpt|openai|o1|o3|o4|codex/.test(s)) return 'openai';
    if (/orchestrator|antigravity/.test(s)) return 'antigravity';
    return 'gemini';
  }

  function resolveSidebarRowId(row) {
    if (!row) return '';
    return String(
      row.getAttribute?.('data-cascade-id') ||
      row.getAttribute?.('data-id') ||
      row.getAttribute?.('href') ||
      row.textContent ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
  }

  const CAUSTIC_DURATION_MS = 1650;
  const STREAM_FADE_MS = 280;
  const STREAM_FADE_STEP_MS = 56;
  const MAX_FADE_RANGES = 48;
  const HIGHLIGHT_NAMES = [0, 1, 2, 3, 4].map((i) => 'ag-lite-stream-f' + i);
  const RESPONSE_SELECTOR = '[data-testid="planner-response-text"]';
  const STREAM_BLOCK_SELECTOR = 'p, pre, ul, ol, blockquote, table';
  const SKIP_STREAM_TESTIDS = new Set([
    'thinking-collapsible-trigger',
    'tool-group-collapsible',
    'worked-for-collapsible',
    'run-command-step',
    'view-file-step',
    'changed-files-card',
    'system-message-row',
  ]);

  function tagOf(n) {
    return String(n?.tagName || '').toUpperCase();
  }

  function isInSkippedStreamSubtree(node) {
    let cur = node && node.nodeType === 3 ? (node.parentElement || node.parentNode || null) : node;
    while (cur && cur.nodeType === 1) {
      const tag = tagOf(cur);
      if (tag === 'PRE' || tag === 'SCRIPT' || tag === 'STYLE') return true;
      if (cur.getAttribute?.('data-ag-lite-owned') === '1') return true;
      const tid = cur.getAttribute?.('data-testid');
      if (tid === 'planner-response-text') return false;
      if (cur.hasAttribute?.('data-step-list') || cur.hasAttribute?.('data-step-rows')) return true;
      if (tid && SKIP_STREAM_TESTIDS.has(tid)) return true;
      cur = cur.parentElement || null;
    }
    return false;
  }

  function createChoreoEffectsController({
    isDestroyed = () => false,
    isMotionEnabled = () => true,
    runGuardedMut = (fn) => fn(),
  } = {}) {
    const timers = new Set();
    let motionPaused = false;
    const transientTimers = new WeakMap();
    const seenChangedCards = new WeakSet();
    const seenBlocks = new WeakSet();
    const expandedPanels = new WeakSet();
    const seenThinkingTriggers = new WeakMap();
    const seenChangedHeaders = new WeakSet();

    let routeInit = false;
    let wasInHome = false;
    let wasInConv = false;
    let lastConvSignature = '';
    let causticRafId = 0;
    let causticAwaitSettle = false;
    let activeStreamingReply = null;
    const causticTargets = new Set();
    let hlBuckets = null;
    const fadeItems = [];
    let fadeRaf = 0;
    let fadeTimer = 0;
    let nextFadeDueAt = 0;
    let streamTextObserver = null;
    let observedStreamReply = null;
    const textLenMap = new WeakMap();

    let lastModelSig = '';
    let modelInit = false;

    let sbInit = false;
    let lastSbCid = '';
    let lastSbTab = '';
    let lastSbRect = null;
    let lastSbRowRef = null;
    let lastSbListInner = null;
    let activeGlideCleanup = null;
    let glideAnimation = null;
    let glideTimer = 0;
    let glideFailsafeTimer = 0;
    let glideRafId = 0;

    function armTimer(timer) {
      timer.startedAt = performance.now();
      timer.id = setTimeout(() => {
        timers.delete(timer);
        if (!isDestroyed()) timer.clean();
      }, timer.remaining);
    }

    function scheduleClean(clean, remaining, pausable = false) {
      const timer = { clean, remaining, id: null, startedAt: 0, pausable };
      timers.add(timer);
      if (!motionPaused || !pausable) armTimer(timer);
      return timer;
    }

    function cancelTimer(timer) {
      if (!timer) return;
      if (timer.id !== null) clearTimeout(timer.id);
      timers.delete(timer);
    }

    function setMotionPaused(paused) {
      if (motionPaused === paused) return;
      motionPaused = paused;
      if (paused) {
        clearHighlightFade();
        const now = performance.now();
        for (const timer of timers) {
          if (!timer.pausable) continue;
          clearTimeout(timer.id);
          timer.id = null;
          timer.remaining = Math.max(0, timer.remaining - (now - timer.startedAt));
        }
      } else {
        for (const timer of timers) {
          if (timer.pausable) armTimer(timer);
        }
      }
    }

    function applyTransientAttr(el, attr, val, durationMs) {
      const decorative = attr === 'data-ag-lite-cs-caustic' || attr === 'data-ag-lite-cs-fiber-camp';
      if ((motionPaused && decorative) || !el || !el.setAttribute) return;
      let pending = transientTimers.get(el);
      if (!pending) transientTimers.set(el, pending = new Map());
      const prior = pending.get(attr);
      cancelTimer(prior);
      runGuardedMut(() => {
        el.removeAttribute?.(attr);
        el.setAttribute(attr, val);
      });
      pending.set(attr, scheduleClean(() => {
        pending.delete(attr);
        if (attr === 'data-ag-lite-cs-caustic') causticTargets.delete(el);
        if (el.isConnected && el.getAttribute?.(attr) === val) {
          runGuardedMut(() => el.removeAttribute?.(attr));
        }
      }, durationMs, decorative));
    }

    function collectCausticTargets(doc, forceSweep) {
      if (!doc || !isMotionEnabled()) return [];
      const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 1080;
      const headers = doc.querySelectorAll?.('[data-testid="changed-files-card-header"]') || [];
      const targets = [];
      for (let i = 0; i < headers.length; i++) {
        const hdr = headers[i];
        const card = hdr.closest?.('[data-testid="changed-files-card"]') || hdr;
        if (!forceSweep && seenChangedCards.has(card)) continue;
        if (typeof card.getBoundingClientRect === 'function') {
          const r = card.getBoundingClientRect();
          if (r && r.height > 0 && (r.bottom <= 0 || r.top >= vh)) continue;
        }
        seenChangedCards.add(card);
        targets.push(card);
      }
      return targets;
    }

    function cancelPendingCaustic() {
      if (causticRafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(causticRafId);
        causticRafId = 0;
      }
      causticAwaitSettle = false;
    }

    function applyCausticTargets(targets, useRaf) {
      if (motionPaused || !targets || targets.length === 0 || !isMotionEnabled()) return;
      const flush = () => {
        if (isDestroyed() || motionPaused) return;
        for (let i = 0; i < targets.length; i++) {
          const target = targets[i];
          causticTargets.add(target);
          applyTransientAttr(target, 'data-ag-lite-cs-caustic', '1', CAUSTIC_DURATION_MS);
        }
      };
      if (useRaf && typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(flush);
      } else {
        flush();
      }
    }

    function triggerCausticOnChangedFiles(doc, forceSweep) {
      const targets = collectCausticTargets(doc, forceSweep);
      applyCausticTargets(targets, Boolean(forceSweep));
    }

    function scheduleCausticAfterSwitch(doc) {
      if (!doc || !isMotionEnabled()) return;
      cancelPendingCaustic();
      runGuardedMut(() => {
        for (const target of causticTargets) target.removeAttribute('data-ag-lite-cs-caustic');
        causticTargets.clear();
      });
      causticAwaitSettle = true;
      const flushSettled = () => {
        causticRafId = 0;
        causticAwaitSettle = false;
        if (isDestroyed() || !isMotionEnabled()) return;
        if (doc.querySelector?.('.agy-home') || !doc.querySelector?.('[data-testid="conversation-view"]')) return;
        applyCausticTargets(collectCausticTargets(doc, true), false);
      };
      if (typeof requestAnimationFrame === 'function') {
        causticRafId = requestAnimationFrame(() => {
          causticRafId = requestAnimationFrame(flushSettled);
        });
      } else {
        flushSettled();
      }
    }

    function measureRouteAndConv(doc) {
      if (!doc) return null;
      const inHome = Boolean(doc.querySelector?.('.agy-home'));
      const conv = !inHome ? doc.querySelector?.('[data-testid="conversation-view"]') : null;
      const inConv = Boolean(conv);
      const convSig = conv
        ? String(
            conv.getAttribute?.('data-cascade-id') ||
            (typeof location !== 'undefined' && location.pathname) ||
            ''
          )
        : '';

      if (!routeInit) {
        routeInit = true;
        wasInHome = inHome;
        wasInConv = inConv;
        lastConvSignature = convSig;
        const causticTargets = inConv ? collectCausticTargets(doc, false) : [];
        return { deferCaustic: false, cancelCaustic: !inConv, causticTargets };
      }

      const enteredFromHome = wasInHome && !inHome && inConv;
      const switchedConv = !enteredFromHome && inConv && (!wasInConv || (convSig && lastConvSignature && convSig !== lastConvSignature));
      const forceCaustic = enteredFromHome || switchedConv;
      const causticTargets = !forceCaustic && inConv && !causticAwaitSettle ? collectCausticTargets(doc, false) : [];

      wasInHome = inHome;
      wasInConv = inConv;
      if (convSig) lastConvSignature = convSig;

      return { deferCaustic: forceCaustic, cancelCaustic: !inConv, causticTargets };
    }

    function applyRouteAndConv(doc, plan) {
      if (!doc || !plan) return;
      if (plan.cancelCaustic) {
        cancelPendingCaustic();
        return;
      }
      if (plan.deferCaustic) {
        activeStreamingReply = null;
        detachStreamTextObserver();
        clearHighlightFade();
        scheduleCausticAfterSwitch(doc);
        return;
      }
      if (plan.causticTargets.length > 0) {
        applyCausticTargets(plan.causticTargets, false);
      }
    }

    function syncRouteAndConv(doc) {
      const plan = measureRouteAndConv(doc);
      applyRouteAndConv(doc, plan);
    }

    function syncModelPulse(doc) {
      if (!doc || !isMotionEnabled()) return;
      const trigger = doc.querySelector?.('[data-testid="model-selector-trigger"]');
      const card = trigger?.closest?.('[data-testid="agent-input-box"]')?.querySelector?.('.surface-composer-card') ||
                   doc.querySelector?.('[data-testid="agent-input-box"] .surface-composer-card');
      if (!trigger || !card) return;
      const txt = String(trigger.textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt) return;
      if (!modelInit) {
        modelInit = true;
        lastModelSig = txt;
        return;
      }
      if (txt === lastModelSig) return;
      lastModelSig = txt;
      if (motionPaused) return;
      const camp = detectBrandFromText(txt);
      runGuardedMut(() => {
        card.querySelectorAll?.('.ag-cs-fiber-ring')?.forEach?.((n) => n.remove());
        if (typeof doc.createElement === 'function' && typeof card.appendChild === 'function') {
          const ring = markSkipI18n(doc.createElement('div'));
          ring.className = 'ag-cs-fiber-ring';
          ring.setAttribute('aria-hidden', 'true');
          ring.setAttribute('data-ag-lite-cs-fiber-camp', camp);
          card.appendChild(ring);
          scheduleClean(() => {
            try {
              if (ring.isConnected) runGuardedMut(() => ring.remove());
            } catch {}
          }, 470, true);
        } else {
          applyTransientAttr(card, 'data-ag-lite-cs-fiber-camp', camp, 470);
        }
      });
      const glyph = trigger.querySelector?.('.ag-cs-model-glyph');
      if (glyph && glyph.classList) {
        runGuardedMut(() => {
          glyph.classList.remove('ag-lite-glyph-pop');
          glyph.classList.add('ag-lite-glyph-pop');
        });
        scheduleClean(() => {
          if (glyph.isConnected) runGuardedMut(() => glyph.classList.remove('ag-lite-glyph-pop'));
        }, 300, true);
      }
    }

    function measureSidebarGlide(doc) {
      if (!doc || !doc.body || !isMotionEnabled()) return null;
      const sidebar = doc.querySelector?.('[data-testid="sidebar-split"]');
      const rows = (sidebar || doc).querySelectorAll?.(
        '[data-testid="conversation-row-sidebar"]:is([data-selected="true"],[aria-selected="true"])'
      ) || [];
      let selection = null;
      for (const row of rows) {
        if (row.closest?.('[data-ag-lite-sb-hidden="1"]')) continue;
        const scroller = row.closest?.('[data-testid="conversation-list-sidebar"]');
        const listInner = scroller?.firstElementChild || null;
        const curTab = String(listInner?.getAttribute?.('data-ag-lite-tab') || '');
        const curCid = resolveSidebarRowId(row);
        if (sbInit && lastSbListInner === listInner && lastSbTab === curTab &&
            lastSbRowRef === row && curCid === lastSbCid) return null;

        const rect = row.getBoundingClientRect?.();
        if (rect && rect.width > 0 && rect.height > 0) {
          selection = { selRow: row, curCid, curTab, listInner, curRect: rect };
          break;
        }
      }
      if (!selection) return null;
      const { selRow, curCid, curTab, listInner, curRect } = selection;
      const innerRect = listInner && typeof listInner.getBoundingClientRect === 'function'
        ? listInner.getBoundingClientRect()
        : null;
      let prevSnapOverride = null;
      if (
        sbInit &&
        lastSbTab === curTab &&
        innerRect &&
        lastSbRect &&
        lastSbRect.inInner &&
        lastSbRowRef &&
        lastSbRowRef !== selRow &&
        lastSbRowRef.isConnected !== false &&
        !lastSbRowRef.closest?.('[data-ag-lite-sb-hidden="1"]') &&
        typeof lastSbRowRef.getBoundingClientRect === 'function'
      ) {
        const pr = lastSbRowRef.getBoundingClientRect();
        if (pr && pr.width > 0 && pr.height > 0) {
          prevSnapOverride = {
            inInner: true,
            left: pr.left - innerRect.left,
            top: pr.top - innerRect.top,
            width: pr.width,
            height: pr.height,
          };
        }
      }
      const snap = innerRect
        ? {
            inInner: true,
            left: curRect.left - innerRect.left,
            top: curRect.top - innerRect.top,
            width: curRect.width,
            height: curRect.height,
          }
        : {
            inInner: false,
            left: curRect.left,
            top: curRect.top,
            width: curRect.width,
            height: curRect.height,
          };
      return { selRow, curCid, curTab, listInner, snap, prevSnapOverride };
    }

    function applySidebarGlide(doc, measurement) {
      if (!doc || !measurement) return;
      const { selRow, curCid, curTab, listInner, snap, prevSnapOverride } = measurement;

      if (!sbInit || lastSbListInner !== listInner || (lastSbTab && curTab && lastSbTab !== curTab)) {
        activeGlideCleanup?.();
        sbInit = true;
        lastSbCid = curCid;
        lastSbListInner = listInner;
        lastSbTab = curTab;
        lastSbRect = snap;
        lastSbRowRef = selRow;
        return;
      }

      const prevSnap = prevSnapOverride || lastSbRect;
      const sessionChanged = curCid && lastSbCid ? curCid !== lastSbCid : lastSbRowRef !== selRow;
      if (sessionChanged) activeGlideCleanup?.();
      const sameSpace = Boolean(prevSnap && prevSnap.inInner === snap.inInner);
      if (sessionChanged && sameSpace && prevSnap.height > 0 && Math.abs(snap.top - prevSnap.top) > 4) {
        const dy = prevSnap.top - snap.top;
        const sy = Math.max(0.5, Math.min(2, prevSnap.height / Math.max(1, snap.height)));
        const fromTransform = `translate3d(0, ${dy.toFixed(1)}px, 0) scaleY(${sy.toFixed(3)})`;

        const pill = markSkipI18n(doc.createElement('div'));
        pill.className = 'ag-lite-sidebar-glide-pill';
        pill.setAttribute('aria-hidden', 'true');
        if (selRow.getAttribute?.('data-ag-lite-cs-row-running') === '1') {
          pill.setAttribute('data-ag-lite-cs-glide-running', '1');
        }
        pill.style.position = snap.inInner ? 'absolute' : 'fixed';
        pill.style.zIndex = snap.inInner ? '0' : '38';
        pill.style.left = `${snap.left.toFixed(2)}px`;
        pill.style.top = `${snap.top.toFixed(2)}px`;
        pill.style.width = `${snap.width.toFixed(2)}px`;
        pill.style.height = `${snap.height.toFixed(2)}px`;
        pill.style.transform = fromTransform;

        const mountHost = snap.inInner && listInner ? listInner : doc.body;
        runGuardedMut(() => {
          selRow.setAttribute?.('data-ag-lite-cs-glide-target', '1');
          mountHost.appendChild(pill);
        });

        let finished = false;
        const finishGlide = () => {
          if (finished) return;
          finished = true;
          activeGlideCleanup = null;
          glideAnimation?.cancel?.();
          glideAnimation = null;
          if (glideRafId && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(glideRafId);
            glideRafId = 0;
          }
          if (glideTimer) {
            cancelTimer(glideTimer);
            glideTimer = 0;
          }
          if (glideFailsafeTimer) {
            cancelTimer(glideFailsafeTimer);
            glideFailsafeTimer = 0;
          }
          runGuardedMut(() => {
            selRow.removeAttribute?.('data-ag-lite-cs-glide-target');
            pill.remove();
          });
        };
        activeGlideCleanup = finishGlide;

        const startGlideAnim = () => {
          glideRafId = 0;
          if (finished || isDestroyed() || pill.isConnected === false) return;
          pill.style.transform = '';
          if (typeof pill.animate === 'function') {
            try {
              const anim = pill.animate(
                [
                  { transform: fromTransform, opacity: 1 },
                  { transform: 'translate3d(0, 0, 0) scaleY(1)', opacity: 1 },
                ],
                { duration: 190, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
              );
              glideAnimation = anim;
              anim?.finished?.then?.(finishGlide, finishGlide);
              if (anim?.ready && typeof anim.ready.then === 'function') {
                anim.ready.then(() => {
                  if (!finished && !isDestroyed()) {
                    cancelTimer(glideTimer);
                    glideTimer = scheduleClean(finishGlide, 230);
                  }
                }, () => {});
              } else {
                glideTimer = scheduleClean(finishGlide, 230);
              }
            } catch {
              finishGlide();
            }
          } else {
            glideTimer = scheduleClean(finishGlide, 210);
          }
        };

        if (typeof requestAnimationFrame === 'function') {
          glideFailsafeTimer = scheduleClean(finishGlide, 900);
          glideRafId = requestAnimationFrame(startGlideAnim);
        } else {
          startGlideAnim();
          if (!glideTimer && !finished) glideTimer = scheduleClean(finishGlide, 210);
        }
      }

      lastSbCid = curCid;
      lastSbTab = curTab;
      lastSbRect = snap;
      lastSbRowRef = selRow;
    }

    function syncSidebarGlide(doc) {
      const measurement = measureSidebarGlide(doc);
      if (measurement) applySidebarGlide(doc, measurement);
    }

    const docOf = () => (typeof document !== 'undefined' ? document : G.document || null);
    const nowOf = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

    function getHlBuckets() {
      const cssObj = typeof CSS !== 'undefined' ? CSS : G.CSS;
      const HlCtor = typeof Highlight === 'function' ? Highlight : G.Highlight;
      const d = docOf();
      if (!cssObj?.highlights?.set || typeof HlCtor !== 'function' || typeof d?.createRange !== 'function') return null;
      if (!hlBuckets) {
        hlBuckets = HIGHLIGHT_NAMES.map((n) => {
          const h = cssObj.highlights.get?.(n) || new HlCtor();
          cssObj.highlights.set(n, h);
          return h;
        });
      } else {
        for (let i = 0; i < 5; i++) {
          const n = HIGHLIGHT_NAMES[i];
          const cur = cssObj.highlights.get?.(n);
          if (cur && cur !== hlBuckets[i]) hlBuckets[i] = cur;
          else if (!cur) cssObj.highlights.set(n, hlBuckets[i]);
        }
      }
      return hlBuckets;
    }

    function dropBucketItem(it) {
      if (hlBuckets && it.b >= 0 && it.b < 5) {
        try {
          hlBuckets[it.b].delete(it.r);
        } catch {}
      }
      it.b = -1;
    }

    function clearFadeTimer() {
      if (fadeTimer) {
        clearTimeout(fadeTimer);
        fadeTimer = 0;
      }
    }

    function clearHighlightFade() {
      clearFadeTimer();
      if (fadeRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(fadeRaf);
      fadeRaf = 0;
      nextFadeDueAt = 0;
      for (let i = 0; i < fadeItems.length; i++) dropBucketItem(fadeItems[i]);
      fadeItems.length = 0;
    }

    function canStreamHighlightFade() {
      const d = docOf();
      return !isDestroyed() && isMotionEnabled() && !motionPaused && Boolean(d && !d.hidden);
    }

    function scheduleFadeStep(now, useTimer) {
      if (isDestroyed() || fadeItems.length === 0) return;
      if (!canStreamHighlightFade()) {
        clearHighlightFade();
        return;
      }
      if (fadeRaf) return;
      const delay = nextFadeDueAt > 0 ? nextFadeDueAt - now : 0;
      if (useTimer && delay > 18 && typeof setTimeout === 'function') {
        if (fadeTimer) return;
        fadeTimer = setTimeout(() => {
          fadeTimer = 0;
          if (!canStreamHighlightFade() || fadeItems.length === 0) {
            clearHighlightFade();
            return;
          }
          if (!fadeRaf && typeof requestAnimationFrame === 'function') {
            fadeRaf = requestAnimationFrame(stepHighlightFade);
            if (!fadeRaf) clearHighlightFade();
          } else if (!fadeRaf) {
            stepHighlightFade(nowOf());
          }
        }, Math.max(8, Math.round(delay - 6)));
        return;
      }
      clearFadeTimer();
      if (typeof requestAnimationFrame === 'function') {
        fadeRaf = requestAnimationFrame(stepHighlightFade);
        if (!fadeRaf) clearHighlightFade();
      } else {
        fadeTimer = setTimeout(() => {
          fadeTimer = 0;
          stepHighlightFade(nowOf());
        }, STREAM_FADE_STEP_MS);
      }
    }

    function stepHighlightFade(ts) {
      clearFadeTimer();
      fadeRaf = 0;
      if (!canStreamHighlightFade() || fadeItems.length === 0) {
        clearHighlightFade();
        return;
      }
      const now = typeof ts === 'number' && Number.isFinite(ts) ? ts : nowOf();
      if (nextFadeDueAt > 0 && now < nextFadeDueAt - 1) {
        scheduleFadeStep(now, true);
        return;
      }
      const buckets = getHlBuckets();
      if (!buckets) {
        clearHighlightFade();
        return;
      }
      let w = 0;
      let earliestDue = Infinity;
      for (let i = 0; i < fadeItems.length; i++) {
        const it = fadeItems[i];
        const tn = it.n;
        const val = tn ? tn.data ?? tn.nodeValue ?? '' : '';
        const age = Math.max(0, now - it.t);
        if (!tn || tn.isConnected === false || val.length < it.e || age >= STREAM_FADE_MS) {
          dropBucketItem(it);
          continue;
        }
        const nb = Math.min(4, (age / STREAM_FADE_STEP_MS) | 0);
        if (it.b !== nb) {
          dropBucketItem(it);
          try {
            buckets[nb].add(it.r);
            it.b = nb;
          } catch {
            continue;
          }
        }
        const due = it.t + (it.b + 1) * STREAM_FADE_STEP_MS;
        if (due < earliestDue) earliestDue = due;
        fadeItems[w++] = it;
      }
      fadeItems.length = w;
      if (w > 0) {
        nextFadeDueAt = Number.isFinite(earliestDue) ? earliestDue : 0;
        scheduleFadeStep(now, false);
      } else {
        clearHighlightFade();
      }
    }

    function enqueueFadeRange(tn, sOff, eOff, now) {
      if (!tn || eOff <= sOff || !canStreamHighlightFade()) return false;
      const d = docOf();
      const buckets = getHlBuckets();
      if (!d || !buckets) return false;
      const raw = tn.data ?? tn.nodeValue ?? '';
      if (eOff > raw.length || !/\S/.test(raw.slice(sOff, eOff))) return false;

      const prev = fadeItems.length > 0 ? fadeItems[fadeItems.length - 1] : null;
      if (prev && prev.n === tn && prev.e === sOff && now - prev.t <= 64) {
        try {
          prev.r.setEnd(tn, eOff);
          prev.e = eOff;
          return true;
        } catch {}
      }
      if (fadeItems.length >= MAX_FADE_RANGES) {
        const old = fadeItems.shift();
        if (old) dropBucketItem(old);
      }
      try {
        const r = d.createRange();
        r.setStart(tn, sOff);
        r.setEnd(tn, eOff);
        buckets[0].add(r);
        fadeItems.push({ n: tn, s: sOff, e: eOff, r, b: 0, t: now });
        const due = now + STREAM_FADE_STEP_MS;
        const earlier = !nextFadeDueAt || due < nextFadeDueAt;
        if (earlier) nextFadeDueAt = due;
        if (earlier && fadeTimer) clearFadeTimer();
        scheduleFadeStep(now, false);
        return true;
      } catch {
        return false;
      }
    }

    function snapTextLens(node, limit = 128) {
      if (!node || limit <= 0) return 0;
      let count = 0;
      const walk = (cur) => {
        if (!cur || count >= limit || isInSkippedStreamSubtree(cur)) return;
        if (cur.nodeType === 3) {
          const s = cur.data ?? cur.nodeValue ?? '';
          textLenMap.set(cur, s.length);
          count += 1;
          return;
        }
        const kids = cur.childNodes;
        if (!kids) return;
        for (let i = 0; i < kids.length && count < limit; i++) walk(kids[i]);
      };
      walk(node);
      return count;
    }

    function fadeLeafTexts(node, now, max = 6) {
      if (!node || isInSkippedStreamSubtree(node)) return;
      let count = 0;
      const walk = (cur) => {
        if (!cur || count >= max || isInSkippedStreamSubtree(cur)) return;
        if (cur.nodeType === 3) {
          const s = cur.data ?? cur.nodeValue ?? '';
          const prevLen = textLenMap.get(cur);
          textLenMap.set(cur, s.length);
          if (s.length > 0 && prevLen !== s.length) {
            const start = prevLen !== undefined && s.length > prevLen ? prevLen : 0;
            if (enqueueFadeRange(cur, start, s.length, now)) count += 1;
          }
          return;
        }
        const kids = cur.childNodes;
        if (!kids) return;
        for (let i = 0; i < kids.length && count < max; i++) walk(kids[i]);
      };
      walk(node);
    }

    function detachStreamTextObserver() {
      if (streamTextObserver) {
        try { streamTextObserver.disconnect(); } catch {}
        streamTextObserver = null;
      }
      observedStreamReply = null;
    }

    function attachStreamTextObserver(reply) {
      if (!reply || observedStreamReply === reply) return;
      const MO = G.MutationObserver || (typeof MutationObserver === 'function' ? MutationObserver : null);
      if (!MO || !getHlBuckets()) return;
      detachStreamTextObserver();
      observedStreamReply = reply;
      snapTextLens(reply, 4096);
      streamTextObserver = new MO((mutations) => {
        if (!canStreamHighlightFade()) return;
        const now = nowOf();
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (!m || !m.target || isInSkippedStreamSubtree(m.target)) continue;
          if (m.type === 'characterData') {
            const target = m.target;
            if (target.nodeType !== 3) continue;
            const nLen = (target.data ?? target.nodeValue ?? '').length;
            const pLen = textLenMap.get(target);
            textLenMap.set(target, nLen);
            if (pLen !== undefined) {
              if (nLen > pLen) enqueueFadeRange(target, pLen, nLen, now);
            } else if (nLen > 0 && nLen <= 32) {
              enqueueFadeRange(target, 0, nLen, now);
            }
            continue;
          }
          if (m.type === 'childList' && m.addedNodes?.length) {
            for (let j = 0; j < m.addedNodes.length; j++) {
              const added = m.addedNodes[j];
              if (!added || isInSkippedStreamSubtree(added)) continue;
              if (added.nodeType === 3) fadeLeafTexts(added, now, 1);
              else if (added.nodeType === 1) fadeLeafTexts(added, now, 6);
            }
          }
        }
      });
      try {
        streamTextObserver.observe(reply, { childList: true, subtree: true, characterData: true });
      } catch {
        detachStreamTextObserver();
      }
    }

    function animateStreamingBlock(block) {
      if (seenBlocks.has(block)) return;
      seenBlocks.add(block);
      if (!motionPaused) applyTransientAttr(block, 'data-ag-lite-block-in', '1', 240);
    }

    function syncStreamingBlocks(doc) {
      activeStreamingReply = null;
      if (!doc || !isMotionEnabled() || !doc.querySelector?.('[data-testid="input-cancel-button"]')) {
        detachStreamTextObserver();
        return;
      }
      const conv = doc.querySelector?.('[data-testid="conversation-view"]');
      const responses = (conv || doc).querySelectorAll?.(RESPONSE_SELECTOR) || [];
      activeStreamingReply = responses[responses.length - 1] || null;
      if (!activeStreamingReply) {
        detachStreamTextObserver();
        return;
      }
      if (getHlBuckets()) {
        attachStreamTextObserver(activeStreamingReply);
        return;
      }
      detachStreamTextObserver();
      const blocks = activeStreamingReply.querySelectorAll?.(
        ':scope > p, :scope > pre, :scope > ul, :scope > ol, :scope > blockquote, :scope > table'
      ) || [];
      for (const block of blocks) animateStreamingBlock(block);
    }

    function syncStreamingNodes(nodes) {
      if (!activeStreamingReply?.isConnected || !isMotionEnabled()) return;
      if (getHlBuckets()) {
        if (observedStreamReply !== activeStreamingReply) {
          attachStreamTextObserver(activeStreamingReply);
          if (canStreamHighlightFade()) {
            const now = nowOf();
            for (const node of nodes) {
              if (node.parentElement === activeStreamingReply && node.matches?.(STREAM_BLOCK_SELECTOR)) {
                fadeLeafTexts(node, now, 6);
              }
            }
          }
        }
        return;
      }
      for (const node of nodes) {
        if (node.parentElement === activeStreamingReply && node.matches?.(STREAM_BLOCK_SELECTOR)) animateStreamingBlock(node);
      }
    }

    function syncExpands(doc) {
      if (!doc || !isMotionEnabled()) return;
      const thinkingTriggers = doc.querySelectorAll?.('[data-testid="thinking-collapsible-trigger"]') || [];
      for (let i = 0; i < thinkingTriggers.length; i++) {
        const trigger = thinkingTriggers[i];
        const expanded = trigger.getAttribute?.('aria-expanded') === 'true';
        const panel = trigger.nextElementSibling;
        if (!expanded) {
          seenThinkingTriggers.set(trigger, 'false');
          if (panel && panel.tagName === 'DIV') expandedPanels.delete(panel);
          continue;
        }
        const prev = seenThinkingTriggers.get(trigger);
        seenThinkingTriggers.set(trigger, 'true');
        if (!panel || panel.tagName !== 'DIV') continue;
        if (expandedPanels.has(panel)) continue;
        expandedPanels.add(panel);
        // Only unfold when an existing trigger transitions from collapsed ('false') to expanded ('true'),
        // avoiding repeated fade flashes on already-expanded steps during active conversation switches.
        if (prev === 'false') {
          applyTransientAttr(panel, 'data-ag-lite-cs-unfold', '1', 180);
        }
      }
      const changedHeaders = doc.querySelectorAll?.('[data-testid="changed-files-card-header"]') || [];
      for (let i = 0; i < changedHeaders.length; i++) {
        const hdr = changedHeaders[i];
        const wasSeen = seenChangedHeaders.has(hdr);
        seenChangedHeaders.add(hdr);
        const panel = hdr.nextElementSibling;
        if (!panel || panel.tagName !== 'DIV') continue;
        if (expandedPanels.has(panel)) continue;
        expandedPanels.add(panel);
        if (wasSeen) {
          applyTransientAttr(panel, 'data-ag-lite-cs-unfold', '1', 180);
        }
      }
    }

    function measure(dirty = { route: true, sidebar: true, model: true, conv: true }) {
      if (isDestroyed() || !isMotionEnabled() || typeof document === 'undefined') return null;
      return {
        routePlan: (dirty.route || dirty.conv) ? measureRouteAndConv(document) : null,
        sidebarMeasurement: dirty.sidebar ? measureSidebarGlide(document) : null,
      };
    }

    function apply(plan, dirty = { route: true, sidebar: true, model: true, conv: true }) {
      if (isDestroyed() || !isMotionEnabled() || typeof document === 'undefined') return;
      const routePlan = plan ? plan.routePlan : null;
      const sidebarMeasurement = plan ? plan.sidebarMeasurement : null;
      if (dirty.route || dirty.conv) {
        applyRouteAndConv(document, routePlan);
        syncStreamingBlocks(document);
        syncExpands(document);
      }
      if (dirty.model || dirty.composer) {
        syncModelPulse(document);
      }
      if (sidebarMeasurement) {
        applySidebarGlide(document, sidebarMeasurement);
      }
    }

    function sync(dirty = { route: true, sidebar: true, model: true, conv: true }) {
      const plan = measure(dirty);
      if (plan) apply(plan, dirty);
    }

    function destroy() {
      cancelPendingCaustic();
      detachStreamTextObserver();
      clearHighlightFade();
      if (hlBuckets) {
        const cssObj = typeof CSS !== 'undefined' ? CSS : G.CSS;
        if (cssObj?.highlights?.delete) {
          for (const n of HIGHLIGHT_NAMES) {
            try { cssObj.highlights.delete(n); } catch {}
          }
        }
        hlBuckets = null;
      }
      activeGlideCleanup?.();
      if (glideRafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(glideRafId);
        glideRafId = 0;
      }
      glideFailsafeTimer = 0;
      glideTimer = 0;
      lastSbRowRef = null;
      for (const timer of timers) cancelTimer(timer);
      if (typeof document === 'undefined') return;
      document.querySelectorAll?.('.ag-lite-sidebar-glide-pill, .ag-cs-fiber-ring')?.forEach?.((n) => n.remove());
      document.querySelectorAll?.('[data-ag-lite-cs-caustic], [data-ag-lite-cs-fiber-camp], [data-ag-lite-block-in], [data-ag-lite-cs-unfold], [data-ag-lite-cs-glide-target]')?.forEach?.((el) => {
        el.removeAttribute('data-ag-lite-cs-caustic');
        el.removeAttribute('data-ag-lite-cs-fiber-camp');
        el.removeAttribute('data-ag-lite-block-in');
        el.removeAttribute('data-ag-lite-cs-unfold');
        el.removeAttribute('data-ag-lite-cs-glide-target');
      });
    }

    return { measure, apply, sync, syncStreamingNodes, setMotionPaused, destroy, triggerCausticOnChangedFiles, syncRouteAndConv, syncSidebarGlideNow: () => syncSidebarGlide(typeof document !== 'undefined' ? document : null) };
  }

  const api = { createChoreoEffectsController, detectBrandFromText };
  if (typeof module === 'object' && module.exports) module.exports = api;
  G.__agPrismLiteChoreo = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
