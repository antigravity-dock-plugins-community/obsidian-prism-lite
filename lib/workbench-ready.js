'use strict';

// Serialized into the main renderer by both the CDP probe and the preload.
function waitForWorkbench({ requireBody = false, signal, timeoutMs = 4200 } = {}) {
  function status() {
    if (signal?.aborted) return 'pending';
    if (window !== window.top) return 'unsupported';

    const { protocol, hostname, pathname } = location;
    const host = hostname.toLowerCase();
    const route = pathname.toLowerCase();
    const nativeWorkbench = (route.endsWith('/workbench.html') || route.endsWith('/workbench-jetski-agent.html')) && (
      (protocol === 'vscode-file:' && host === 'vscode-app') ||
      (protocol === 'file:' && (!host || host === 'localhost'))
    );
    const loopback = (protocol === 'http:' || protocol === 'https:') && (host === '127.0.0.1' || host === 'localhost');
    if (!nativeWorkbench && !loopback) return 'unsupported';
    if (requireBody && !document.body) return 'pending';

    if (nativeWorkbench || route.startsWith('/c/') ||
        document.querySelector('[data-testid="agent-input-box"],[data-testid="model-selector-trigger"],[data-testid="conversation-view"],[data-testid="home-greeting"],[data-main-content-header="true"],.agy-shell')) {
      return 'ready';
    }
    return 'pending';
  }

  const initial = status();
  if (initial !== 'pending' || signal?.aborted) return Promise.resolve(initial);

  return new Promise((resolve) => {
    const observer = new MutationObserver(check);
    const timer = setTimeout(() => finish(status()), timeoutMs);
    function finish(value) {
      observer.disconnect();
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      resolve(value);
    }
    function cancel() { finish('pending'); }
    function check() {
      const value = status();
      if (value !== 'pending') finish(value);
    }
    signal?.addEventListener('abort', cancel, { once: true });
    observer.observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'data-testid', 'data-main-content-header'],
    });
    check();
  });
}

module.exports = { waitForWorkbench };
