// Obsidian Prism Lite — single renderer for the home glyphs and shared horizon glow.

(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const BACKDROP_CLS = 'ag-lite-gemini-backdrop';

  /**
   * Pure state machine resolver for unit testing and DOM sync.
   * Only active on the New Conversation page (`hasHomeGreeting === true`).
   * Any existing conversation opened directly (without home-greeting) is always 'settled' (0fps, zero flash).
   * @param {{ hasHomeGreeting: boolean, completedAgentReplies: number, isRunning: boolean, isThinking: boolean, hadSettledBefore?: boolean }} snap
   * @returns {'idle'|'thinking'|'settled'}
   */
  function computeRippleStage(snap) {
    if (!snap || typeof snap !== 'object') return 'settled';
    if (!snap.hasHomeGreeting) return 'settled';
    const replies = Math.max(0, Number(snap.completedAgentReplies || 0) || 0);
    if (replies > 0 || snap.hadSettledBefore) return 'settled';
    if (snap.isRunning || snap.isThinking) return 'thinking';
    return 'idle';
  }

  function createGeminiRippleController({
    rippleCore = G.__agPrismLiteRippleCore || null,
    homeRippleHost = G.__agPrismLiteHomeRippleHost || null,
    antigravityVortex = G.__agPrismLiteAntigravityVortex || null,
    isDestroyed = () => false,
    isAllowed = () => true,
    isHomeAllowed = () => true,
    isDarkTheme = () => true,
    motionReduced = () => false,
    getTargetFps = () => 60,
    getAmbientIntensity = () => 1,
    getAccentTone = () => 'follow',
    getHomeRippleStyle = () => 'glyph',
    getVortexConfig = () => ({ density: 'normal', rush: 'normal', ripple: 'normal' }),
    setAttrIfChanged = (el, k, v) => el?.setAttribute?.(k, String(v)),
  } = {}) {
    let backdropEl = null;
    let currentHost = null;
    let currentStage = 'settled';
    let settledHome = null;
    let settledRoute = null;

    const CONVERSATION_SELECTOR = '[data-testid="conversation-view"]';
    const RESPONSE_SELECTOR = '[data-testid="planner-response-text"], [data-testid="agent-response"]';
    const RUNNING_SELECTOR = '[data-testid="input-cancel-button"], [data-testid="status-loading-spinner"]';

    function readConversationSnapshot(activity) {
      if (typeof document === 'undefined') return { stage: 'settled', hostEl: null };
      const homeGreeting = document.querySelector('[data-testid="home-greeting"]');
      if (!homeGreeting) {
        settledHome = settledRoute = null;
        return { stage: 'settled', hostEl: null };
      }
      const home = homeGreeting.closest('.agy-home') || homeGreeting.parentElement;
      // During navigation React can leave the previous conversation mounted next to the new home.
      const conv = homeGreeting.closest(CONVERSATION_SELECTOR) || home?.querySelector?.(CONVERSATION_SELECTOR);
      const route = conv?.getAttribute?.('data-cascade-id') ||
        (typeof location !== 'undefined' ? location.pathname : null);
      const hasReply = conv && Array.from(conv.querySelectorAll(RESPONSE_SELECTOR)).some(
        (reply) => String(reply.textContent || '').trim()
      );
      const runningScope = conv || home;
      const isRunning = activity?.isRunning || Boolean(runningScope?.querySelector?.(RUNNING_SELECTOR) ||
        (!document.querySelector(CONVERSATION_SELECTOR) && document.querySelector(RUNNING_SELECTOR)));
      if (!isRunning && hasReply) {
        settledHome = home;
        settledRoute = route;
      }
      const stage = computeRippleStage({
        hasHomeGreeting: true,
        completedAgentReplies: Number(Boolean(hasReply)),
        isRunning,
        hadSettledBefore: settledHome === home && settledRoute === route,
      });

      return { stage, hostEl: home };
    }

    const hostCtl =
      rippleCore && homeRippleHost?.createHomeRippleController
        ? homeRippleHost.createHomeRippleController({
            rippleCore,
            isDestroyed,
            isAllowed: effectsAllowed,
            isDarkTheme,
            motionReduced,
            getTargetFps,
            getAmbientIntensity,
            getAccentTone,
            setAttrIfChanged,
          })
        : null;

    const vortexCtl =
      antigravityVortex?.createAntigravityVortexController
        ? antigravityVortex.createAntigravityVortexController({
            rippleCore,
            isDestroyed,
            isAllowed: effectsAllowed,
            isDarkTheme,
            motionReduced,
            getTargetFps,
            getAmbientIntensity,
            getAccentTone,
            getVortexConfig,
          })
        : null;

    function useVortexStyle() {
      return Boolean(vortexCtl && getHomeRippleStyle?.() === 'vortex');
    }

    function unmountFallback() {
      if (backdropEl) {
        try { backdropEl.remove(); } catch {}
        backdropEl = null;
      }
      currentHost = null;
    }

    function mountFallbackInto(hostEl, stage) {
      if (typeof document === 'undefined' || !hostEl) return;
      const el = document.createElement('div');
      el.className = BACKDROP_CLS;
      el.setAttribute('aria-hidden', 'true');
      el.setAttribute('translate', 'no');
      el.setAttribute('data-ag-lite-owned', '1');
      el.setAttribute('data-ag-lite-ripple-stage', stage);
      if (typeof hostEl.insertBefore === 'function') {
        hostEl.insertBefore(el, hostEl.firstChild || null);
      } else {
        hostEl.appendChild(el);
      }
      backdropEl = el;
      currentHost = hostEl;
    }

    function effectsAllowed() {
      return !isDestroyed() && isAllowed() && Number(getAmbientIntensity?.() ?? 1) > 0;
    }

    function sync(activity) {
      if (!effectsAllowed()) {
        currentStage = 'settled';
        hostCtl?.unmount?.();
        vortexCtl?.unmount?.();
        unmountFallback();
        return;
      }
      const { stage, hostEl } = readConversationSnapshot(activity);
      const wasThinking = currentStage === 'thinking';
      const showHome = stage !== 'settled' && hostEl && isHomeAllowed();
      currentStage = stage;
      if (showHome && useVortexStyle()) {
        hostCtl?.park?.();
        const mounted = vortexCtl.sync(hostEl);
        if (mounted !== false) {
          unmountFallback();
          const cv = vortexCtl.getMount?.()?.canvas;
          if (cv) setAttrIfChanged(cv, 'data-ag-lite-ripple-stage', stage);
          if (!wasThinking && stage === 'thinking') vortexCtl.triggerTideSwell?.();
          return;
        }
      } else {
        vortexCtl?.park?.();
      }
      if (hostCtl) {
        if (showHome) {
          hostCtl.sync(hostEl);
          const cv = hostCtl.getMount()?.canvas;
          if (cv) setAttrIfChanged(cv, 'data-ag-lite-ripple-stage', stage);
          if (!wasThinking && stage === 'thinking') hostCtl.triggerTideSwell?.();
        } else {
          const view = stage === 'settled' && document.querySelector(CONVERSATION_SELECTOR);
          if (view?.parentElement) {
            hostCtl.sync(view.parentElement, true, Boolean(activity?.isRunning && !activity?.awaitingDecision));
          } else {
            hostCtl.park();
          }
        }
        return;
      }
      if (!showHome) {
        unmountFallback();
        return;
      }
      if (!backdropEl || !backdropEl.isConnected || currentHost !== hostEl) {
        unmountFallback();
        mountFallbackInto(hostEl, stage);
        return;
      }
      setAttrIfChanged(backdropEl, 'data-ag-lite-ripple-stage', stage);
    }

    function refreshTheme() {
      hostCtl?.refreshTheme?.();
      vortexCtl?.refreshTheme?.();
    }

    function triggerLiftoffBurst(composerRect) {
      if (useVortexStyle() && vortexCtl?.getMount?.()?.root) {
        vortexCtl.triggerLiftoffBurst?.(composerRect);
        return;
      }
      hostCtl?.triggerLiftoffBurst?.(composerRect);
    }

    function triggerTideSwell() {
      const snap = readConversationSnapshot();
      if (snap.stage !== 'settled') {
        if (useVortexStyle() && vortexCtl?.getMount?.()?.root) {
          vortexCtl.triggerTideSwell?.();
          return;
        }
        hostCtl?.triggerTideSwell?.();
      }
    }

    function destroy() {
      currentStage = 'settled';
      settledHome = settledRoute = null;
      try {
        if (hostCtl?.destroy) hostCtl.destroy();
        else hostCtl?.unmount?.();
      } catch {}
      try {
        if (vortexCtl?.destroy) vortexCtl.destroy();
        else vortexCtl?.unmount?.();
      } catch {}
      unmountFallback();
    }

    return {
      sync,
      refreshTheme,
      setMotionPaused: (paused) => {
        hostCtl?.setMotionPaused?.(paused);
        vortexCtl?.setMotionPaused?.(paused);
      },
      triggerLiftoffBurst,
      triggerTideSwell,
      destroy,
      getStage: () => currentStage,
      getHostController: () => hostCtl,
      getVortexController: () => vortexCtl,
    };
  }

  const api = { computeRippleStage, createGeminiRippleController };
  if (typeof module === 'object' && module.exports) module.exports = api;
  G.__agPrismLiteGeminiRipple = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
