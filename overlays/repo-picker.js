// Obsidian Prism Lite — GitHub Repository Picker Enhancer
// Formats long `owner/repo` entries with repo-first two-line layout and widens the repository submenu
// using read-only data attributes + CSS pseudo-elements so React reconciliation stays untouched.

(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const MENU_ATTR = 'data-ag-lite-repo-menu';
  const VIRTUAL_ATTR = 'data-ag-lite-repo-virtual';
  const WRAP_ATTR = 'data-ag-lite-repo-wrap';
  const ROW_ATTR = 'data-ag-lite-repo-row';
  const SLOT_ATTR = 'data-ag-lite-repo-slot';
  const LABEL_ATTR = 'data-ag-lite-repo-label';
  const HIDDEN_CHILD_ATTR = 'data-ag-lite-repo-hidden-child';
  const PILL_BTN_ATTR = 'data-ag-lite-repo-pill-btn';
  const PILL_ATTR = 'data-ag-lite-repo-pill';
  const REPO_ATTR = 'data-ag-lite-repo';
  const ORG_ATTR = 'data-ag-lite-org';
  const TITLE_OWNED_ATTR = 'data-ag-lite-repo-title';

  const OWNER_REPO_RE = /^([a-zA-Z0-9](?:[a-zA-Z0-9._-]*[a-zA-Z0-9])?)\/([a-zA-Z0-9._-]+)$/;
  const REPO_INPUT_RE = /repositor|仓库|倉庫|儲存庫|リポジトリ/i;
  const PARENT_HINT_RE = /github|clone from this computer|新建远程|新建遠端|new remote|无项目|無項目|no project/i;
  const PROJECT_HINT_RE = /project|repo|workspace|仓库|倉庫|项目|項目/i;

  const POPUP_SELECTOR = '.agy-overlay, [role="menu"], [role="listbox"], [data-testid="context-menu-submenu-popup"]';
  const EXCLUDED_POPUP_SELECTOR =
    '[data-testid="model-selector-panel"], [data-ag-lite-cs-model-submenu="1"], [data-mention-menu], ' +
    '[data-testid="slash-command-menu"], [data-testid="permissions-menu"], [role="dialog"]';
  const ITEM_SELECTOR = '[role="menuitem"], [role="option"], .agy-overlay-item, button';
  const ALL_MARK_SELECTOR = [
    `[${MENU_ATTR}]`,
    `[${VIRTUAL_ATTR}]`,
    `[${WRAP_ATTR}]`,
    `[${ROW_ATTR}]`,
    `[${SLOT_ATTR}]`,
    `[${LABEL_ATTR}]`,
    `[${HIDDEN_CHILD_ATTR}]`,
    `[${PILL_BTN_ATTR}]`,
    `[${PILL_ATTR}]`,
    `[${REPO_ATTR}]`,
    `[${ORG_ATTR}]`,
    `[${TITLE_OWNED_ATTR}]`,
  ].join(', ');

  function parseOwnerRepo(rawText) {
    const s = String(rawText || '').trim();
    if (!s || s.length > 256 || s.includes('...') || s.includes('…') || /\s/.test(s)) return null;
    const m = OWNER_REPO_RE.exec(s);
    if (!m) return null;
    const owner = m[1];
    const repo = m[2];
    if (!owner || !repo || repo === '.' || repo === '..' || owner.includes('..') || repo.includes('..')) {
      return null;
    }
    return { owner, repo, full: `${owner}/${repo}` };
  }

  function tagOf(el) {
    return String(el?.tagName || '').toUpperCase();
  }

  function isSkippedNode(el) {
    if (!el) return true;
    const tag = tagOf(el);
    if (tag === 'SVG' || tag === 'PATH' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return true;
    if (el.getAttribute?.('aria-hidden') === 'true') return true;
    if (el.getAttribute?.('data-ag-lite-owned') === '1') return true;
    return false;
  }

  function hasInteractiveOrSvgChild(el) {
    if (!el?.querySelector) return false;
    return Boolean(el.querySelector('svg, input, textarea, button'));
  }

  function findRepoLabelInfo(container) {
    if (!container) return null;
    let leafMatch = null;
    let deepMatch = null;

    const walk = (node) => {
      const children = Array.from(node?.children || []);
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (isSkippedNode(child)) continue;
        const parsed = parseOwnerRepo(child.textContent);
        if (parsed && !hasInteractiveOrSvgChild(child)) {
          if (!child.children || child.children.length === 0) {
            leafMatch = { labelEl: child, parsed };
            return true;
          }
          deepMatch = { labelEl: child, parsed };
        }
        if (walk(child)) return true;
      }
      return false;
    };

    walk(container);
    return leafMatch || deepMatch;
  }

  function findMenuItems(menu) {
    if (!menu?.querySelectorAll) return [];
    const items = Array.from(menu.querySelectorAll(ITEM_SELECTOR));
    return items.filter((item) => {
      if (item.getAttribute?.('data-ag-lite-owned') === '1') return false;
      if (item.closest?.('input, textarea')) return false;
      if (tagOf(item) === 'BUTTON') {
        // Skip inline clear/search action buttons sitting inside the search bar row
        const parent = item.parentElement;
        if (parent && parent.querySelector?.('input') && !parseOwnerRepo(item.textContent)) return false;
      }
      return true;
    });
  }

  function isExcludedPopup(el) {
    if (!el) return true;
    if (el.matches?.(EXCLUDED_POPUP_SELECTOR)) return true;
    if (el.closest?.(EXCLUDED_POPUP_SELECTOR)) return true;
    return false;
  }

  function classifyMenu(menu) {
    if (!menu || isExcludedPopup(menu)) return null;
    const inputs = Array.from(menu.querySelectorAll?.('input') || []);
    for (let i = 0; i < inputs.length; i++) {
      const inp = inputs[i];
      const hint = `${inp.getAttribute?.('placeholder') || ''} ${inp.getAttribute?.('aria-label') || ''}`;
      if (REPO_INPUT_RE.test(hint)) return 'submenu';
    }

    const items = findMenuItems(menu);
    let repoItemCount = 0;
    let hasParentHint = false;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (findRepoLabelInfo(item)) {
        repoItemCount += 1;
      } else if (PARENT_HINT_RE.test(String(item.textContent || ''))) {
        hasParentHint = true;
      }
    }

    if (inputs.length > 0 && repoItemCount > 0) return 'submenu';
    if (repoItemCount > 0 && hasParentHint) return 'parent';
    return null;
  }

  function isVirtualizedMenu(menu, items) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const row = item.closest?.('[data-index]') || (item.hasAttribute?.('data-index') ? item : null);
      if (row) {
        const pos = row.style?.position || '';
        const tr = row.style?.transform || '';
        if (pos === 'absolute' || /translateY\(/i.test(tr)) return true;
      }
    }
    const indexed = menu.querySelector?.('[data-index][style*="translateY"], [data-index][style*="position: absolute"]');
    return Boolean(indexed);
  }

  function createRepoPickerController({
    isEnabled = () => true,
    runGuardedMut = (fn) => fn(),
  } = {}) {
    const knownRepos = new Set();
    const observedMenus = new Map();
    const pendingMenus = new Set();
    let menuRafId = 0;
    let destroyed = false;

    const setAttrIfChanged = (el, key, value) => {
      if (!el?.setAttribute || el.getAttribute?.(key) === value) return;
      runGuardedMut(() => el.setAttribute(key, value));
    };

    const removeAttrIfPresent = (el, key) => {
      if (!el?.removeAttribute || !el.hasAttribute?.(key)) return;
      runGuardedMut(() => el.removeAttribute(key));
    };

    const setOwnedTitle = (el, titleText) => {
      if (!el?.setAttribute) return;
      const existing = el.getAttribute?.('title');
      const owned = el.getAttribute?.(TITLE_OWNED_ATTR) === '1';
      if (!existing || owned) {
        if (existing !== titleText) {
          runGuardedMut(() => {
            el.setAttribute('title', titleText);
            el.setAttribute(TITLE_OWNED_ATTR, '1');
          });
        } else if (!owned) {
          setAttrIfChanged(el, TITLE_OWNED_ATTR, '1');
        }
      }
    };

    const clearOwnedTitle = (el) => {
      if (!el?.removeAttribute) return;
      if (el.getAttribute?.(TITLE_OWNED_ATTR) === '1') {
        runGuardedMut(() => {
          el.removeAttribute('title');
          el.removeAttribute(TITLE_OWNED_ATTR);
        });
      }
    };

    const clearRowMarks = (row) => {
      if (!row) return;
      removeAttrIfPresent(row, ROW_ATTR);
      clearOwnedTitle(row);
      row.querySelectorAll?.(`[${SLOT_ATTR}], [${LABEL_ATTR}], [${HIDDEN_CHILD_ATTR}], [${REPO_ATTR}], [${ORG_ATTR}]`).forEach((node) => {
        removeAttrIfPresent(node, SLOT_ATTR);
        removeAttrIfPresent(node, LABEL_ATTR);
        removeAttrIfPresent(node, HIDDEN_CHILD_ATTR);
        removeAttrIfPresent(node, REPO_ATTR);
        removeAttrIfPresent(node, ORG_ATTR);
      });
    };

    const clearMenuMarks = (menu) => {
      if (!menu) return;
      removeAttrIfPresent(menu, MENU_ATTR);
      removeAttrIfPresent(menu, VIRTUAL_ATTR);
      clearOwnedTitle(menu);
      menu.querySelectorAll?.(ALL_MARK_SELECTOR).forEach((node) => {
        removeAttrIfPresent(node, WRAP_ATTR);
        removeAttrIfPresent(node, ROW_ATTR);
        removeAttrIfPresent(node, SLOT_ATTR);
        removeAttrIfPresent(node, LABEL_ATTR);
        removeAttrIfPresent(node, HIDDEN_CHILD_ATTR);
        removeAttrIfPresent(node, REPO_ATTR);
        removeAttrIfPresent(node, ORG_ATTR);
        clearOwnedTitle(node);
      });
    };

    const rememberRepo = (full) => {
      if (knownRepos.size >= 500 && !knownRepos.has(full)) {
        const first = knownRepos.values().next().value;
        if (first) knownRepos.delete(first);
      }
      knownRepos.add(full);
    };

    const disconnectMenuObserver = (menu) => {
      const obs = observedMenus.get(menu);
      if (obs) {
        try { obs.disconnect(); } catch {}
        observedMenus.delete(menu);
      }
      pendingMenus.delete(menu);
    };

    const scheduleMenuSync = (menu) => {
      if (destroyed || !menu || !isEnabled()) return;
      pendingMenus.add(menu);
      if (menuRafId) return;
      const flush = () => {
        menuRafId = 0;
        if (destroyed) return;
        const batch = Array.from(pendingMenus);
        pendingMenus.clear();
        for (let i = 0; i < batch.length; i++) {
          const target = batch[i];
          if (target.isConnected !== false) syncMenu(target);
          else disconnectMenuObserver(target);
        }
        syncComposerPills(typeof document !== 'undefined' ? document : null);
      };
      if (typeof requestAnimationFrame === 'function') {
        menuRafId = requestAnimationFrame(flush);
      } else {
        menuRafId = setTimeout(flush, 16);
      }
    };

    const ensureMenuObserver = (menu) => {
      if (observedMenus.has(menu) || typeof MutationObserver !== 'function') return;
      const obs = new MutationObserver((mutations) => {
        if (destroyed || !isEnabled()) return;
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (m.type === 'attributes' && String(m.attributeName || '').startsWith('data-ag-lite-repo')) continue;
          scheduleMenuSync(menu);
          return;
        }
      });
      try {
        obs.observe(menu, { childList: true, subtree: true, characterData: true });
        observedMenus.set(menu, obs);
      } catch {}
    };

    const syncMenu = (rawMenu) => {
      if (!rawMenu || destroyed) return;
      const rootMenu = rawMenu.closest?.('.agy-overlay') || rawMenu;
      const kind = classifyMenu(rootMenu);
      if (!kind) {
        if (rootMenu.hasAttribute?.(MENU_ATTR)) {
          clearMenuMarks(rootMenu);
        }
        disconnectMenuObserver(rootMenu);
        return;
      }

      setAttrIfChanged(rootMenu, MENU_ATTR, kind);
      const items = findMenuItems(rootMenu);
      if (isVirtualizedMenu(rootMenu, items)) {
        setAttrIfChanged(rootMenu, VIRTUAL_ATTR, '1');
      } else {
        removeAttrIfPresent(rootMenu, VIRTUAL_ATTR);
      }

      const activeLabels = new Set();
      for (let i = 0; i < items.length; i++) {
        const row = items[i];
        const info = findRepoLabelInfo(row);
        if (!info) {
          if (row.hasAttribute?.(ROW_ATTR)) clearRowMarks(row);
          continue;
        }
        const { labelEl, parsed } = info;
        rememberRepo(parsed.full);
        activeLabels.add(labelEl);

        setAttrIfChanged(row, ROW_ATTR, '1');
        setOwnedTitle(row, parsed.full);

        for (let p = row.parentElement; p && p !== rootMenu; p = p.parentElement) {
          setAttrIfChanged(p, WRAP_ATTR, '1');
        }
        for (let p = labelEl.parentElement; p && p !== row; p = p.parentElement) {
          setAttrIfChanged(p, SLOT_ATTR, '1');
        }

        setAttrIfChanged(labelEl, LABEL_ATTR, '1');
        setAttrIfChanged(labelEl, REPO_ATTR, parsed.repo);
        setAttrIfChanged(labelEl, ORG_ATTR, parsed.owner);

        const kids = Array.from(labelEl.children || []);
        for (let k = 0; k < kids.length; k++) {
          const kid = kids[k];
          if (!isSkippedNode(kid)) setAttrIfChanged(kid, HIDDEN_CHILD_ATTR, '1');
        }
      }

      // Clean up any stale label elements inside rows that re-rendered without repo info
      rootMenu.querySelectorAll?.(`[${LABEL_ATTR}]`).forEach((el) => {
        if (!activeLabels.has(el)) {
          removeAttrIfPresent(el, LABEL_ATTR);
          removeAttrIfPresent(el, REPO_ATTR);
          removeAttrIfPresent(el, ORG_ATTR);
        }
      });

      ensureMenuObserver(rootMenu);
    };

    const syncComposerPills = (doc) => {
      if (!doc?.querySelectorAll) return;
      const buttons = Array.from(doc.querySelectorAll('[data-testid="agent-input-box"] button'));
      for (let i = 0; i < buttons.length; i++) {
        const btn = buttons[i];
        if (btn.closest?.('.surface-composer-card, [data-mention-menu], [role="menu"], [role="listbox"], [data-testid="slash-command-menu"]')) {
          continue;
        }
        if (btn.getAttribute?.('data-testid') === 'model-selector-trigger' ||
            btn.getAttribute?.('data-testid') === 'permissions-selector-trigger') {
          continue;
        }
        const info = findRepoLabelInfo(btn);
        if (!info) {
          if (btn.hasAttribute?.(PILL_BTN_ATTR)) {
            removeAttrIfPresent(btn, PILL_BTN_ATTR);
            clearOwnedTitle(btn);
            btn.querySelectorAll?.(`[${PILL_ATTR}]`).forEach((el) => {
              removeAttrIfPresent(el, PILL_ATTR);
              removeAttrIfPresent(el, REPO_ATTR);
              removeAttrIfPresent(el, ORG_ATTR);
              removeAttrIfPresent(el, HIDDEN_CHILD_ATTR);
            });
          }
          continue;
        }

        const { labelEl, parsed } = info;
        setOwnedTitle(btn, parsed.full);
        const attrHint = `${btn.getAttribute?.('aria-label') || ''} ${btn.getAttribute?.('data-testid') || ''}`;
        const isConfirmedProjectPill = knownRepos.has(parsed.full) || PROJECT_HINT_RE.test(attrHint);
        if (isConfirmedProjectPill) {
          setAttrIfChanged(btn, PILL_BTN_ATTR, '1');
          setAttrIfChanged(labelEl, PILL_ATTR, '1');
          setAttrIfChanged(labelEl, REPO_ATTR, parsed.repo);
          setAttrIfChanged(labelEl, ORG_ATTR, parsed.owner);
          const kids = Array.from(labelEl.children || []);
          for (let k = 0; k < kids.length; k++) {
            const kid = kids[k];
            if (!isSkippedNode(kid)) setAttrIfChanged(kid, HIDDEN_CHILD_ATTR, '1');
          }
        }
      }
    };

    const syncSidebarHeaders = (doc) => {
      if (!doc?.querySelectorAll) return;
      const headers = Array.from(doc.querySelectorAll('[data-testid="project-header"]'));
      for (let i = 0; i < headers.length; i++) {
        const hdr = headers[i];
        const info = findRepoLabelInfo(hdr);
        if (info) {
          rememberRepo(info.parsed.full);
          setOwnedTitle(hdr, info.parsed.full);
        } else {
          const direct = parseOwnerRepo(hdr.textContent);
          if (direct) {
            rememberRepo(direct.full);
            setOwnedTitle(hdr, direct.full);
          }
        }
      }
    };

    const sync = (docArg = null) => {
      if (destroyed) return;
      if (!isEnabled()) {
        destroy();
        return;
      }
      const doc = docArg || (typeof document !== 'undefined' ? document : null);
      if (!doc) return;

      for (const menu of Array.from(observedMenus.keys())) {
        if (menu.isConnected === false) disconnectMenuObserver(menu);
      }

      const seenRoots = new Set();
      const popups = Array.from(doc.querySelectorAll?.(POPUP_SELECTOR) || []);
      for (let i = 0; i < popups.length; i++) {
        const rootMenu = popups[i].closest?.('.agy-overlay') || popups[i];
        if (seenRoots.has(rootMenu)) continue;
        seenRoots.add(rootMenu);
        syncMenu(rootMenu);
      }

      syncSidebarHeaders(doc);
      syncComposerPills(doc);
    };

    const destroy = () => {
      if (destroyed) return;
      destroyed = true;
      if (menuRafId) {
        if (typeof cancelAnimationFrame === 'function') {
          try { cancelAnimationFrame(menuRafId); } catch {}
        }
        try { clearTimeout(menuRafId); } catch {}
        menuRafId = 0;
      }
      pendingMenus.clear();
      for (const menu of Array.from(observedMenus.keys())) {
        disconnectMenuObserver(menu);
      }
      knownRepos.clear();

      if (typeof document !== 'undefined' && document.querySelectorAll) {
        document.querySelectorAll(ALL_MARK_SELECTOR).forEach((el) => {
          [
            MENU_ATTR, VIRTUAL_ATTR, WRAP_ATTR, ROW_ATTR, SLOT_ATTR,
            LABEL_ATTR, HIDDEN_CHILD_ATTR, PILL_BTN_ATTR, PILL_ATTR, REPO_ATTR, ORG_ATTR,
          ].forEach((attr) => removeAttrIfPresent(el, attr));
          clearOwnedTitle(el);
        });
      }
    };

    return {
      sync,
      syncMenu,
      destroy,
    };
  }

  G.__agPrismLiteRepoPicker = {
    createRepoPickerController,
    parseOwnerRepo,
    classifyMenu,
    findRepoLabelInfo,
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = G.__agPrismLiteRepoPicker;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
