// Obsidian Prism Lite — Code Block Sticky Header & Manual Fold (>= 48 lines)
// Scoped exclusively to conversation view, zero auto-fold, anchored scrollTop on collapse,
// and tagged with translate="no" + data-antigravity-zh-skip="1" for antigravity-hans compatibility.

(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const MIN_CODE_FOLD_LINES = 48;

  const LABELS = {
    'zh-CN': { fold: (n) => `折叠 (${n}行)`, expand: (n) => `展开 (${n}行)` },
    'zh-TW': { fold: (n) => `摺疊 (${n}行)`, expand: (n) => `展開 (${n}行)` },
    en: { fold: (n) => `Fold (${n}L)`, expand: (n) => `Expand (${n}L)` },
  };

  function markSkipI18n(el) {
    if (!el || typeof el.setAttribute !== 'function') return el;
    el.setAttribute('translate', 'no');
    el.setAttribute('data-no-translate', 'true');
    el.setAttribute('data-antigravity-zh-skip', '1');
    el.setAttribute('data-ag-localization-skip', 'true');
    return el;
  }

  function countLines(bodyEl) {
    if (!bodyEl) return 0;
    const lineNodes = bodyEl.querySelectorAll?.('.code-line');
    if (lineNodes && lineNodes.length > 0) return lineNodes.length;
    const raw = String(bodyEl.textContent || '');
    const len = raw.length;
    if (len === 0) return 0;
    const end = raw.charCodeAt(len - 1) === 10 ? len - 1 : len;
    if (end <= 0) return 0;
    let count = 1;
    let pos = 0;
    while ((pos = raw.indexOf('\n', pos)) !== -1 && pos < end) {
      count += 1;
      pos += 1;
    }
    return count;
  }

  function resolveCodeCardParts(pre) {
    if (!pre || !pre.firstElementChild) return null;
    const card = pre.firstElementChild;
    if (String(card.tagName || '').toUpperCase() !== 'DIV') return null;
    const kids = card.children;
    if (!kids || kids.length < 2) return null;
    const header = kids[0];
    const body = kids[1];
    const hdrCls = String(header.className || '');
    const looksLikeHeader =
      hdrCls.includes('border-b') ||
      hdrCls.includes('justify-between') ||
      Boolean(header.querySelector?.('button'));
    if (!looksLikeHeader) return null;
    return { card, header, body };
  }

  function createCodeBlockFoldController({
    getLanguage = () => 'zh-CN',
    isEnabled = () => true,
    runGuardedMut = (fn) => fn(),
  }) {
    let lastConversation = null;
    let streamingPre = null;

    function getLabels() {
      const lang = String(getLanguage?.() || 'zh-CN');
      return LABELS[lang] || LABELS['zh-CN'];
    }

    function toggleFold(card, btn) {
      if (!card || !btn) return;
      const lines = parseInt(btn.getAttribute('data-lines') || '0', 10) || MIN_CODE_FOLD_LINES;
      const isFolded = card.getAttribute('data-ag-lite-cs-code-folded') === '1';
      const labels = getLabels();

      if (!isFolded) {
        const vp = card.closest?.('[data-testid="autoscroll-viewport"]') || null;
        const cardRect = card.getBoundingClientRect?.();
        const vpRect = vp?.getBoundingClientRect?.();
        runGuardedMut(() => {
          card.setAttribute('data-ag-lite-cs-code-folded', '1');
          btn.setAttribute('aria-expanded', 'false');
          btn.textContent = labels.expand(lines);
        });
        if (vp && cardRect && vpRect && cardRect.top < vpRect.top) {
          const delta = Math.round(cardRect.top - vpRect.top - 12);
          vp.scrollTop = Math.max(0, (vp.scrollTop || 0) + delta);
        }
      } else {
        runGuardedMut(() => {
          card.removeAttribute('data-ag-lite-cs-code-folded');
          btn.setAttribute('aria-expanded', 'true');
          btn.textContent = labels.fold(lines);
        });
      }
    }

    function sync(dirtyPres = null) {
      if (typeof document === 'undefined') return;
      if (!isEnabled()) {
        destroy();
        return;
      }
      const conv = document.querySelector('[data-testid="conversation-view"]');
      if (!conv) {
        lastConversation = streamingPre = null;
        return;
      }

      const isRunning = Boolean(document.querySelector('[data-testid="input-cancel-button"]'));
      const fullSync = dirtyPres === null || lastConversation !== conv;
      lastConversation = conv;
      const previousStreamingPre = streamingPre;
      const candidates = fullSync ? conv.querySelectorAll('pre') : new Set(dirtyPres);
      streamingPre = null;
      if (isRunning && (fullSync || candidates.size || previousStreamingPre)) {
        const responses = conv.querySelectorAll('[data-testid="planner-response-text"], [data-testid="agent-response"]');
        const lastResp = responses[responses.length - 1];
        const rPres = lastResp?.querySelectorAll('pre');
        if (rPres?.length) streamingPre = rPres[rPres.length - 1];
      }
      if (!fullSync) {
        if (previousStreamingPre) candidates.add(previousStreamingPre);
        if (streamingPre) candidates.add(streamingPre);
      }

      const labels = getLabels();
      const pres = Array.from(candidates);
      for (let i = 0; i < pres.length; i++) {
        const pre = pres[i];
        if (!fullSync && !conv.contains(pre)) continue;
        const parts = resolveCodeCardParts(pre);
        if (!parts) continue;
        const { card, header, body } = parts;

        runGuardedMut(() => {
          if (header.getAttribute('data-ag-lite-cs-code-sticky') !== '1') {
            header.setAttribute('data-ag-lite-cs-code-sticky', '1');
          }
          if (pre.getAttribute('data-ag-lite-cs-rich-pre') !== '1') {
            pre.setAttribute('data-ag-lite-cs-rich-pre', '1');
          }
        });

        const existingBtn = header.querySelector('.ag-lite-code-fold-btn');
        if (pre === streamingPre) {
          if (existingBtn) {
            runGuardedMut(() => {
              card.removeAttribute('data-ag-lite-cs-code-folded');
              existingBtn.remove();
            });
          }
          continue;
        }

        const lineCount = countLines(body);
        if (lineCount < MIN_CODE_FOLD_LINES) {
          if (existingBtn) {
            runGuardedMut(() => {
              card.removeAttribute('data-ag-lite-cs-code-folded');
              existingBtn.remove();
            });
          }
          continue;
        }

        if (!existingBtn) {
          const btn = markSkipI18n(document.createElement('button'));
          btn.type = 'button';
          btn.className = 'ag-lite-code-fold-btn';
          btn.setAttribute('data-ag-lite-owned', '1');
          btn.setAttribute('data-lines', String(lineCount));
          btn.setAttribute('aria-expanded', 'true');
          btn.textContent = labels.fold(lineCount);
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleFold(card, btn);
          });
          runGuardedMut(() => {
            header.appendChild(btn);
          });
        } else {
          const prevLines = existingBtn.getAttribute('data-lines');
          const folded = card.getAttribute('data-ag-lite-cs-code-folded') === '1';
          const targetLabel = folded ? labels.expand(lineCount) : labels.fold(lineCount);
          if (prevLines !== String(lineCount) || existingBtn.textContent !== targetLabel) {
            runGuardedMut(() => {
              existingBtn.setAttribute('data-lines', String(lineCount));
              existingBtn.textContent = targetLabel;
            });
          }
        }
      }
    }

    function destroy() {
      lastConversation = streamingPre = null;
      if (typeof document === 'undefined') return;
      document.querySelectorAll('.ag-lite-code-fold-btn').forEach((btn) => btn.remove());
      document.querySelectorAll('[data-ag-lite-cs-code-folded]').forEach((el) => el.removeAttribute('data-ag-lite-cs-code-folded'));
      document.querySelectorAll('[data-ag-lite-cs-code-sticky]').forEach((el) => el.removeAttribute('data-ag-lite-cs-code-sticky'));
      document.querySelectorAll('[data-ag-lite-cs-rich-pre]').forEach((el) => el.removeAttribute('data-ag-lite-cs-rich-pre'));
    }

    return { sync, destroy };
  }

  const api = { MIN_CODE_FOLD_LINES, countLines, resolveCodeCardParts, createCodeBlockFoldController };
  if (typeof module === 'object' && module.exports) module.exports = api;
  G.__agPrismLiteCodeFold = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
