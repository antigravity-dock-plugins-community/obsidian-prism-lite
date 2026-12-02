// Obsidian Prism Lite — Pure-CSS 3-State 0fps Window Edge Aura Controller
// Zero WebGL2 / Zero <canvas> / Zero JS animation frames.
// Shows brief subtle edge glow for decision-pending, error, or long-running completion (>15s),
// settling immediately to static 0fps.

(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const AURA_CLS = 'ag-lite-edge-aura';
  const LONG_TASK_THRESHOLD_MS = 15000;

  function resolveEdgeAuraState(info, nowMs = Date.now(), prev = {}) {
    if (!info || typeof info !== 'object') return { state: 'off', runStartAt: 0, doneUntil: 0 };
    if (info.hasError) {
      return { state: 'error', runStartAt: 0, doneUntil: 0 };
    }
    if (info.awaitingDecision) {
      return { state: 'decision', runStartAt: 0, doneUntil: 0 };
    }
    if (info.isRunning) {
      const start = prev.runStartAt > 0 ? prev.runStartAt : nowMs;
      return { state: 'off', runStartAt: start, doneUntil: 0 };
    }
    if (prev.runStartAt > 0 && nowMs - prev.runStartAt >= LONG_TASK_THRESHOLD_MS) {
      return { state: 'done', runStartAt: 0, doneUntil: nowMs + 1800 };
    }
    if (prev.doneUntil > nowMs) {
      return { state: 'done', runStartAt: 0, doneUntil: prev.doneUntil };
    }
    return { state: 'off', runStartAt: 0, doneUntil: 0 };
  }

  function createEdgeAuraBridge({
    isDestroyed = () => false,
    isEnabled = () => true,
    getAmbientIntensity = () => 1,
    setAttrIfChanged = (el, k, v) => el?.setAttribute?.(k, String(v)),
  } = {}) {
    let auraEl = null;
    let stateMem = { state: 'off', runStartAt: 0, doneUntil: 0 };
    let clearDoneTimer = 0;

    function ensureEl() {
      if (typeof document === 'undefined' || !document.body) return null;
      if (auraEl && auraEl.isConnected) return auraEl;
      const el = document.createElement('div');
      el.className = AURA_CLS;
      el.setAttribute('aria-hidden', 'true');
      el.setAttribute('translate', 'no');
      el.setAttribute('data-ag-lite-owned', '1');
      el.setAttribute('data-state', 'off');
      document.body.appendChild(el);
      auraEl = el;
      return auraEl;
    }

    function applyState() {
      if (isDestroyed() || !isEnabled() || Number(getAmbientIntensity?.() ?? 1) <= 0) {
        destroy();
        return;
      }
      if (stateMem.state === 'off') {
        if (auraEl) setAttrIfChanged(auraEl, 'data-state', 'off');
        return;
      }
      const el = ensureEl();
      if (el) setAttrIfChanged(el, 'data-state', stateMem.state);
    }

    function advancePhase(convInfo) {
      if (isDestroyed() || !isEnabled() || Number(getAmbientIntensity?.() ?? 1) <= 0) {
        stateMem = { state: 'off', runStartAt: 0, doneUntil: 0 };
        applyState();
        return 'off';
      }
      const next = resolveEdgeAuraState(convInfo, Date.now(), stateMem);
      stateMem = next;
      if (clearDoneTimer) {
        clearTimeout(clearDoneTimer);
        clearDoneTimer = 0;
      }
      if (next.state === 'done' && next.doneUntil > Date.now()) {
        clearDoneTimer = setTimeout(() => {
          clearDoneTimer = 0;
          stateMem = { state: 'off', runStartAt: 0, doneUntil: 0 };
          applyState();
        }, Math.max(50, next.doneUntil - Date.now()));
      }
      applyState();
      return next.state;
    }

    function sync() {
      applyState();
    }

    function refreshTheme() {
      // Handled via CSS variables
    }

    function destroy() {
      if (clearDoneTimer) {
        clearTimeout(clearDoneTimer);
        clearDoneTimer = 0;
      }
      if (auraEl) {
        try { auraEl.remove(); } catch {}
        auraEl = null;
      }
      stateMem = { state: 'off', runStartAt: 0, doneUntil: 0 };
    }

    return {
      sync,
      refreshTheme,
      advancePhase,
      destroy,
      getState: () => stateMem.state,
    };
  }

  const api = { resolveEdgeAuraState, createEdgeAuraBridge };
  if (typeof module === 'object' && module.exports) module.exports = api;
  G.__agPrismLiteEdgeAura = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
