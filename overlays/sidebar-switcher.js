// Obsidian Prism Lite — Lightweight Sidebar Segmented Switcher (Projects | Conversations)
// Mounts before the sidebar's scroll containers so the switch stays above the list,
// classifies rows by data-index relative to the native "对话" section header,
// and lets @tanstack/react-virtual automatically collapse hidden rows to y=0.

(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const STORAGE_KEY = 'ag-prism-lite-sidebar-tab';
  const SWITCHER_CLASS = 'ag-lite-sb-tabs-wrap';
  const HIDDEN_ATTR = 'data-ag-lite-sb-hidden';
  const GROUP_ATTR = 'data-ag-lite-group';
  const TAB_ATTR = 'data-ag-lite-tab';
  const OFFSET_VAR = '--ag-lite-sb-offset';
  const PROJECT_HANDOFF = 'data-ag-lite-project-handoff';
  const PROJECT_OFFSET_VAR = '--ag-lite-project-y';
  const PROJECT_PENDING = 'data-ag-lite-project-pending';
  const PROJECT_COPY = 'data-ag-lite-project-copy';
  const PROJECT_COPY_LIMIT = 8;
  const FILTER_ROW_ATTR = 'data-ag-lite-sb-filter-row';
  const FILTER_TRIGGER_ATTR = 'data-ag-lite-sb-filter-trigger';
  const FILTER_ALIGNED_ATTR = 'data-ag-lite-sb-filter-aligned';
  const FILTER_TRANSFORM_VAR = '--ag-lite-sb-filter-transform';
  const FILTER_PULL_VAR = '--ag-lite-sb-filter-pull';
  const FILTER_GAP_VAR = '--ag-lite-sb-filter-gap';
  const CONV_HDR_ATTR = 'data-ag-lite-sb-conv-hdr';
  const CONV_HAS_FILTER_ATTR = 'data-ag-lite-sb-conv-has-filter';
  const IN_FLEX_ATTR = 'data-ag-lite-sb-in-flex';
  const GROUP_MODES = new Set(['project', 'repo', 'location', 'status', 'none']);

  const TAB_LABELS = {
    'zh-CN': {
      project: '项目',
      repo: '仓库',
      location: '环境',
      status: '状态',
      none: '对话',
      conversations: '对话',
    },
    'zh-TW': {
      project: '專案',
      repo: '倉庫',
      location: '環境',
      status: '狀態',
      none: '對話',
      conversations: '對話',
    },
    en: {
      project: 'Projects',
      repo: 'Repos',
      location: 'Environments',
      status: 'Status',
      none: 'Chats',
      conversations: 'Chats',
    },
  };

  const NATIVE_GROUP_LABELS = {
    'zh-CN': {
      'status-blocked': '等待输入',
      'status-in-progress': '进行中',
      'status-unread': '未读',
      'status-idle': '空闲',
      'location-local': '此电脑',
      'location-cloud': '远程',
      standalone: '对话',
      conversations: '对话',
      'needs input': '等待输入',
      blocked: '已阻止',
      running: '进行中',
      'in progress': '进行中',
      unread: '未读',
      idle: '空闲',
      'this computer': '此电脑',
      remote: '远程',
    },
    'zh-TW': {
      'status-blocked': '等待輸入',
      'status-in-progress': '進行中',
      'status-unread': '未讀',
      'status-idle': '空閒',
      'location-local': '此電腦',
      'location-cloud': '遠端',
      standalone: '對話',
      conversations: '對話',
      'needs input': '等待輸入',
      blocked: '已封鎖',
      running: '進行中',
      'in progress': '進行中',
      unread: '未讀',
      idle: '空閒',
      'this computer': '此電腦',
      remote: '遠端',
    },
    en: {
      'status-blocked': 'Needs Input',
      'status-in-progress': 'In Progress',
      'status-unread': 'Unread',
      'status-idle': 'Idle',
      'location-local': 'This Computer',
      'location-cloud': 'Remote',
      standalone: 'Chats',
      conversations: 'Chats',
    },
  };

  function markSkipI18n(el) {
    if (!el || typeof el.setAttribute !== 'function') return el;
    el.setAttribute('translate', 'no');
    el.setAttribute('data-no-translate', 'true');
    el.setAttribute('data-antigravity-zh-skip', '1');
    el.setAttribute('data-ag-localization-skip', 'true');
    return el;
  }

  function readRowIndex(el) {
    if (!el) return null;
    const raw = el.getAttribute?.('data-index');
    if (raw === null || raw === undefined || raw === '') return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 0 ? n : null;
  }

  function readNativeOffset(row) {
    return Number(/^translateY\((-?[\d.]+)px\)$/.exec(row.style?.transform || '')?.[1]) || 0;
  }

  function isConversationsHeaderText(text) {
    const t = String(text || '').trim().toLowerCase();
    return /^(?:对话|對話|(?:conversations?|chats?)\b)/.test(t);
  }

  function isSpacerOrConvHeader(row) {
    const hdr = row?.querySelector?.('[data-testid="section-header"]');
    if (hdr) {
      const sid = hdr.getAttribute?.('data-section-id') || row?.getAttribute?.('data-sidebar-section-drop-id') || '';
      if (sid === 'standalone' || sid === 'section-standalone') return 'conv-hdr';
      if (
        sid === 'main-section-header' ||
        sid === 'section-pinned' ||
        sid === 'section-coordinator' ||
        sid === 'section-team-agents' ||
        sid.startsWith('status-') ||
        sid.startsWith('section-status-') ||
        sid.startsWith('convgroup:')
      ) {
        return 'proj-hdr';
      }
      return isConversationsHeaderText(hdr.textContent || row.textContent) ? 'conv-hdr' : 'proj-hdr';
    }
    return null;
  }

  function readSidebarReactInfo(listScroller) {
    if (!listScroller || typeof Object.keys !== 'function') return null;
    try {
      const fiberKey = Object.keys(listScroller).find((k) => k.startsWith('__reactFiber'));
      let cur = fiberKey ? listScroller[fiberKey] : null;
      for (let i = 0; i < 10 && cur; i++, cur = cur.return) {
        const props = cur.memoizedProps;
        if (props && (Array.isArray(props.items) || props.subtitleContext?.groupBy)) {
          const rawGroupBy = props.subtitleContext?.groupBy;
          const groupBy = GROUP_MODES.has(rawGroupBy) ? rawGroupBy : null;
          const items = Array.isArray(props.items) ? props.items : null;
          return { groupBy, items };
        }
      }
    } catch {}
    return null;
  }

  function detectGroupBy(sections, reactInfo, allowDomFallback = true) {
    if (reactInfo?.groupBy) return reactInfo.groupBy;
    const explicit = sections?.listInner?.getAttribute?.('data-ag-lite-group-by') ||
      sections?.listInner?.querySelector?.('[data-section-id="main-section-header"]')?.getAttribute?.('data-group-by');
    if (GROUP_MODES.has(explicit)) return explicit;
    if (sections?.listInner?.querySelector?.('[data-section-id^="status-"], [data-sidebar-section-drop-id^="section-status-"]')) {
      return 'status';
    }
    if (allowDomFallback) {
      const doc = sections?.sidebarRoot?.ownerDocument;
      const checkedOption = doc?.querySelector?.(
        '[data-testid^="customize-group-by-option-"][aria-checked="true"], [data-testid^="customize-group-by-option-"][data-checked="true"]'
      );
      const optMode = String(checkedOption?.getAttribute?.('data-testid') || '').replace('customize-group-by-option-', '');
      if (GROUP_MODES.has(optMode)) return optMode;
    }
    return 'project';
  }

  function isDecorationNode(el) {
    if (!el) return false;
    return Boolean(
      el.classList?.contains?.(SWITCHER_CLASS) ||
      el.classList?.contains?.('ag-lite-sidebar-glide-pill') ||
      el.getAttribute?.('data-ag-lite-owned') === '1' ||
      el.getAttribute?.('aria-hidden') === 'true'
    );
  }

  function isSidebarPluginsContainer(el) {
    if (!el) return false;
    if (el.querySelector?.('[data-testid="plugins-section"], [data-testid="plugins-section-header"], [data-testid="plugin-sidebar-sortable-item"]')) {
      return true;
    }
    const view = el.ownerDocument?.defaultView;
    const flexDir = view?.getComputedStyle?.(el)?.flexDirection;
    return flexDir === 'column' || Boolean(el.classList?.contains?.('flex-col'));
  }

  function hasOtherSidebarSection(el, currentChild) {
    if (!el) return false;
    for (const child of Array.from(el.children || [])) {
      if (child === currentChild || isDecorationNode(child)) continue;
      const tid = child.getAttribute?.('data-testid') || '';
      if (
        child.tagName === 'INPUT' ||
        tid === 'plugins-section' ||
        tid === 'sidebar-navigation-items' ||
        child.querySelector?.(
          'input, [data-testid="plugins-section"], [data-testid="sidebar-navigation-items"], [data-testid="project-header"], [data-testid="section-header"], [data-testid="conversation-row-sidebar"], .agy-sidebar-row'
        )
      ) {
        return true;
      }
    }
    return false;
  }

  function isFlexGapParent(mountParent) {
    if (!mountParent) return false;
    const view = mountParent.ownerDocument?.defaultView;
    const cs = view?.getComputedStyle?.(mountParent);
    const rowGap = parseFloat(cs?.rowGap || cs?.gap || mountParent.style?.gap || '0');
    const isFlex = cs?.display === 'flex' || cs?.display === 'inline-flex' || Boolean(mountParent.classList?.contains?.('flex-col'));
    return Boolean(isFlex && Number.isFinite(rowGap) && rowGap >= 12);
  }

  function isDirectlyBefore(parent, node, ref) {
    if (!parent || !node || !ref || node.parentElement !== parent || ref.parentElement !== parent) return false;
    if ('nextElementSibling' in node) return node.nextElementSibling === ref;
    const kids = Array.from(parent.children || []);
    const idx = kids.indexOf(node);
    return idx >= 0 && kids[idx + 1] === ref;
  }

  function locateSwitcherMount(sidebarRoot, mountBefore) {
    // Anchor directly before the list container inside any plugins/flex-column wrapper
    // so native Plugins stays above the switcher even when it mounts asynchronously.
    let cur = mountBefore;
    for (let parent = cur.parentElement; parent && parent !== sidebarRoot; parent = cur.parentElement) {
      if (isSidebarPluginsContainer(parent) || hasOtherSidebarSection(parent, cur)) {
        break;
      }
      cur = parent;
    }
    return { mountBefore: cur, mountParent: cur.parentElement || sidebarRoot };
  }

  /**
   * Locate either the virtualized Antigravity sidebar list (`conversation-list-sidebar`)
   * or a fallback non-virtualized two-section sidebar layout.
   */
  function locateSidebarSections(doc) {
    if (!doc) return null;
    const split = doc.querySelector('[data-testid="sidebar-split"]');
    const sidebarRoot = (split && split.firstElementChild) || doc.querySelector('aside, nav');
    if (!sidebarRoot) return null;

    const searchInput = sidebarRoot.querySelector('input[type="search"], input[placeholder*="Search" i], input[placeholder*="搜索"]');

    // Mode A: Native virtualized flat list inside [data-testid="conversation-list-sidebar"]
    const listScroller = sidebarRoot.querySelector('[data-testid="conversation-list-sidebar"]');
    if (listScroller && listScroller.firstElementChild) {
      const listInner = listScroller.firstElementChild;
      const rows = Array.from(listInner.children || []).filter((el) => !isDecorationNode(el));
      const outerWrapper = listScroller.parentElement || listScroller;
      const mount = locateSwitcherMount(sidebarRoot, outerWrapper === sidebarRoot ? listScroller : outerWrapper);
      return {
        mode: 'virtualized',
        sidebarRoot,
        listScroller,
        listInner,
        rows,
        ...mount,
        searchInput,
      };
    }

    // Mode B: Fallback non-virtualized two-section layout
    const convRows = Array.from(sidebarRoot.querySelectorAll('[data-testid="conversation-row-sidebar"], .agy-sidebar-row'));
    const projectHeaders = Array.from(sidebarRoot.querySelectorAll('[data-testid="project-header"]'));
    let projectSection = null;
    let convSection = null;
    if (projectHeaders.length > 0 && convRows.length > 0) {
      let p = projectHeaders[0];
      while (p && p.parentElement && p.parentElement !== sidebarRoot && !p.parentElement.contains(convRows[0])) {
        p = p.parentElement;
      }
      let c = convRows[0];
      while (c && c.parentElement && c.parentElement !== sidebarRoot && !c.parentElement.contains(projectHeaders[0])) {
        c = c.parentElement;
      }
      if (p && c && p !== c && !p.contains(c) && !c.contains(p)) {
        projectSection = p;
        convSection = c;
      }
    }
    if (!projectSection || !convSection) return null;
    const topTarget = projectSection.compareDocumentPosition(convSection) & 4 ? projectSection : convSection;
    return {
      mode: 'sections',
      sidebarRoot,
      projectSection,
      convSection,
      ...locateSwitcherMount(sidebarRoot, topTarget),
      searchInput,
    };
  }

  /**
   * Find the virtual data-index where standalone Conversations begin.
   */
  function findConversationBoundaryIndex(
    rows,
    cachedIdx,
    indices = rows.map(readRowIndex),
    kinds = rows.map(isSpacerOrConvHeader),
    reactInfo = null,
    groupBy = 'project'
  ) {
    if (reactInfo?.items) {
      const standaloneIdx = reactInfo.items.findIndex(
        (it) => it && it.type === 'section-header' && (it.sectionId === 'standalone' || it.id === 'section-standalone')
      );
      return standaloneIdx > 0 ? standaloneIdx : null;
    }
    let convIdx = null;
    const headers = [];
    for (let i = 0; i < rows.length; i++) {
      const hdrKind = kinds[i];
      const idx = indices[i];
      const effectiveIdx = idx !== null ? idx : i;
      if (hdrKind === 'conv-hdr') {
        convIdx = effectiveIdx;
        break;
      }
      if (hdrKind === 'proj-hdr') {
        headers.push(effectiveIdx);
      }
    }
    if (convIdx !== null) return convIdx;
    if (headers.length >= 2 && (groupBy === 'project' || groupBy === 'repo')) {
      headers.sort((a, b) => a - b);
      return headers[1];
    }
    return Number.isInteger(cachedIdx) && cachedIdx > 0 ? cachedIdx : null;
  }

  function createSidebarSwitcherController({
    getLanguage = () => 'zh-CN',
    isEnabled = () => true,
    sidebarPreference = null,
    savePreference = () => {},
    runGuardedMut = (fn) => fn(),
  }) {
    const validTab = (tab) => tab === 'projects' || tab === 'conversations';
    let local = null;
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      local = validTab(saved) ? { tab: saved, updatedAt: 0 } : JSON.parse(saved);
    } catch {}
    const stored = validTab(sidebarPreference?.tab) && Number.isSafeInteger(sidebarPreference.updatedAt) &&
      sidebarPreference.updatedAt >= 0 ? sidebarPreference : null;
    if (!validTab(local?.tab) || !Number.isSafeInteger(local.updatedAt) || local.updatedAt < 0) local = null;
    const preferred = local && (!stored || local.updatedAt > stored.updatedAt) ? local : stored;
    const activeTabByGroup = Object.create(null);
    let activeTab = preferred?.tab || 'conversations';
    activeTabByGroup.project = activeTab;
    activeTabByGroup.repo = activeTab;
    let lastPreferenceAt = preferred?.updatedAt || 0;
    if (preferred === local && local) rememberTab();

    function rememberTab() {
      if (currentGroupBy === 'project' || currentGroupBy === 'repo') {
        if (!validTab(activeTab)) return;
        lastPreferenceAt = Math.max(Date.now(), lastPreferenceAt + 1);
        const value = { tab: activeTab, updatedAt: lastPreferenceAt };
        try {
          if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
        } catch {}
        try { savePreference(value); } catch {}
      }
    }

    let mountEl = null;
    let mountObserver = null;
    let mountObservedParent = null;
    let convHeaderEl = null;
    let settledConvOffset = 0;
    let cachedConvIdx = null;
    let boundScroller = null;
    let boundSearch = null;
    let currentSections = null;
    let scrollFrame = null;
    let listObserver = null;
    let alignment = null;
    let filterRow = null;
    let filterTrigger = null;
    let filterAnchor = null;
    let filterObserver = null;
    let projectHandoff = null;
    const projectOffsets = new Map();
    const projectCopies = new Map();
    let lastRows = [];
    let lastIndices = [];
    let lastHeaders = [];
    let lastAppliedTab = null;
    let currentGroupBy = 'project';
    let lastAppliedGroupBy = null;
    let currentTabs = [];
    let activeTabObj = null;
    let lastTabsSig = '';

    const isSearching = (input) => Boolean(input && String(input.value || '').trim());
    let wasSearching = false;

    const onSearch = () => {
      const searching = isSearching(boundSearch);
      if (searching === wasSearching) return;
      sync();
    };

    function syncConversationAlignment(sections) {
      if (!sections || sections.mode !== 'virtualized' || isSearching(sections.searchInput)) return;
      if (!activeTabObj || activeTabObj.keepOuterHeader || !(activeTabObj.headerIdx > 0)) return;
      if (!alignment || alignment.list !== sections.listInner || alignment.anchor !== convHeaderEl) {
        alignIncomingTab(sections, activeTabObj.headerIdx);
      } else {
        alignment.update();
      }
    }

    function refreshVirtualRows(recheckHeaders = false) {
      const sections = currentSections;
      if (!sections || sections.mode !== 'virtualized') return;
      sections.rows = Array.from(sections.listInner.children || []).filter((el) => !isDecorationNode(el));
      applyVisibility(sections, !recheckHeaders);
      syncConversationAlignment(sections);
      alignment?.update();
      updateProjectHandoff();
      if (currentTabs.length > 0 || sections.rows.length > 0) {
        ensureMount(sections);
      }
    }

    const onScroll = () => {
      if (!isEnabled() || scrollFrame !== null) return;
      if (typeof requestAnimationFrame === 'function') {
        scrollFrame = requestAnimationFrame(() => {
          scrollFrame = null;
          refreshVirtualRows();
        });
      } else {
        refreshVirtualRows();
      }
    };

    function clearAlignment() {
      settledConvOffset = 0;
      if (!alignment) return;
      alignment.observer?.disconnect();
      alignment.list.style.removeProperty(OFFSET_VAR);
      alignment = null;
    }

    function alignIncomingTab(sections, explicitIndex = null) {
      if (sections?.mode !== 'virtualized' || isSearching(sections.searchInput)) return;
      const list = sections.listInner;
      const index = explicitIndex !== null
        ? explicitIndex
        : (activeTab === 'projects' ? 0 : (activeTabObj && !activeTabObj.keepOuterHeader && activeTabObj.headerIdx > 0 ? activeTabObj.headerIdx : cachedConvIdx));
      const anchor = index === null ? null : sections.rows.find((row) => readRowIndex(row) === index);
      if (!anchor || !list.style?.setProperty) return;
      if (alignment && (alignment.list !== list || alignment.anchor !== anchor)) {
        clearAlignment();
      }
      const isSecondarySticky = Boolean(index > 0 && (!activeTabObj || !activeTabObj.keepOuterHeader));
      let prior = null;
      const update = () => {
        const connected = anchor.parentElement === list && readRowIndex(anchor) === index;
        const stickyAnchor = connected && isSecondarySticky && anchor.style?.position === 'sticky';
        const nativeOffset = connected ? readNativeOffset(anchor) : 0;
        const filterHeight = filterRow?.getBoundingClientRect?.().height || 0;
        if (filterRow && filterHeight > 0) {
          const pull = String(-filterHeight) + 'px';
          if (filterRow.style?.getPropertyValue?.(FILTER_PULL_VAR) !== pull) {
            filterRow.style?.setProperty?.(FILTER_PULL_VAR, pull);
          }
        }
        let effectiveOffset = nativeOffset;
        if (stickyAnchor) {
          if (settledConvOffset <= 0 && filterHeight > 0) settledConvOffset = filterHeight;
          effectiveOffset = settledConvOffset;
        } else if (nativeOffset > 0 && isSecondarySticky) {
          if (filterHeight > 0) {
            if (Math.abs(nativeOffset - filterHeight) <= 2) settledConvOffset = nativeOffset;
          } else if (settledConvOffset === 0 || nativeOffset < settledConvOffset) {
            settledConvOffset = nativeOffset;
          }
        }
        if (!effectiveOffset) {
          clearAlignment();
        } else if (effectiveOffset !== prior) {
          prior = effectiveOffset;
          list.style.setProperty(OFFSET_VAR, String(-effectiveOffset) + 'px');
        }
      };
      const watchedByFilter = filterAnchor === anchor && filterObserver;
      const observer = !watchedByFilter && typeof MutationObserver === 'function' ? new MutationObserver(update) : null;
      alignment = { list, anchor, observer, update };
      update();
      if (alignment && observer) observer.observe(anchor, { attributes: true, attributeFilter: ['style'] });
    }

    function projectRows(sections) {
      return sections.rows.filter((row) =>
        row.getAttribute(GROUP_ATTR) === 'projects' && readRowIndex(row) !== null
      );
    }

    function saveProjectOffsets() {
      if (currentSections?.mode !== 'virtualized' || isSearching(currentSections.searchInput)) return;
      const rows = projectRows(currentSections);
      const offsets = rows.map(readNativeOffset);
      if (offsets.some((offset, i) => i > 0 && offset <= offsets[i - 1])) return;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const index = readRowIndex(row);
        projectOffsets.set(index, offsets[i]);
        if (index >= PROJECT_COPY_LIMIT || !row.cloneNode) continue;
        const copy = markSkipI18n(row.cloneNode(true));
        copy.removeAttribute('data-index');
        copy.removeAttribute('id');
        copy.setAttribute('data-ag-lite-owned', '1');
        copy.setAttribute(PROJECT_COPY, String(index));
        copy.setAttribute('aria-hidden', 'true');
        copy.setAttribute('inert', '');
        for (const node of copy.querySelectorAll('[id]')) node.removeAttribute('id');
        projectCopies.set(index, copy);
      }
    }

    function clearProjectHandoff() {
      const handoff = projectHandoff;
      projectHandoff = null;
      if (!handoff) return;
      if (handoff.frame !== null) cancelAnimationFrame(handoff.frame);
      handoff.list.removeAttribute(PROJECT_HANDOFF);
      for (const row of handoff.positioned) row.style.removeProperty(PROJECT_OFFSET_VAR);
      for (const row of handoff.concealed) row.removeAttribute(PROJECT_PENDING);
      for (const copy of projectCopies.values()) copy.remove();
    }

    function updateProjectHandoff() {
      const handoff = projectHandoff;
      if (!handoff || handoff.list !== currentSections?.listInner) return;
      const rows = projectRows(currentSections);
      const canReuse = projectOffsets.has(0) && rows.every((row) => projectOffsets.has(readRowIndex(row)));
      const mode = canReuse ? 'cached' : 'flow';
      if (handoff.list.getAttribute(PROJECT_HANDOFF) !== mode) handoff.list.setAttribute(PROJECT_HANDOFF, mode);

      let prefix = 0;
      const concealed = new Set();
      for (const row of rows) {
        const index = readRowIndex(row);
        if (canReuse) {
          const offset = String(projectOffsets.get(index)) + 'px';
          if (row.style.getPropertyValue(PROJECT_OFFSET_VAR) !== offset) row.style.setProperty(PROJECT_OFFSET_VAR, offset);
          handoff.positioned.add(row);
        } else if (index === prefix) {
          prefix++;
        } else {
          if (!row.hasAttribute(PROJECT_PENDING)) row.setAttribute(PROJECT_PENDING, '1');
          concealed.add(row);
        }
      }
      for (const row of handoff.concealed) {
        if (!concealed.has(row)) row.removeAttribute(PROJECT_PENDING);
      }
      handoff.concealed = concealed;
      if (projectCopies.size) {
        const nativeIndices = new Set(rows.map(readRowIndex));
        for (const [index, copy] of projectCopies) {
          const needed = canReuse && index < cachedConvIdx && !nativeIndices.has(index);
          if (needed && copy.parentElement !== handoff.list) handoff.list.appendChild(copy);
          else if (!needed && copy.parentElement === handoff.list) copy.remove();
        }
      }
    }

    function beginProjectHandoff(sections) {
      if (sections?.mode !== 'virtualized' || isSearching(sections.searchInput) ||
          cachedConvIdx === null || typeof requestAnimationFrame !== 'function') return;
      const handoff = { list: sections.listInner, frame: null, positioned: new Set(), concealed: new Set() };
      projectHandoff = handoff;
      updateProjectHandoff();
      const deadline = performance.now() + 240;

      const check = () => {
        if (projectHandoff !== handoff) return;
        handoff.frame = null;
        const rows = projectRows(currentSections);
        const offsets = rows.map(readNativeOffset);
        let ordered = rows.length >= Math.min(2, cachedConvIdx) && readRowIndex(rows[0]) === 0;
        for (let i = 1; ordered && i < rows.length; i++) {
          ordered = readRowIndex(rows[i]) === i && offsets[i] > offsets[i - 1];
        }
        if (ordered) {
          // Compare the virtualizer's absolute offsets with a batch of row heights.
          // A monotonic check alone can accept a layout that still overlaps.
          let y = 0;
          const settled = rows.every((row, i) => {
            if (Math.abs(offsets[i] - y) > 1.5) return false;
            y += row.getBoundingClientRect().height;
            return true;
          });
          if (settled) {
            clearProjectHandoff();
            return;
          }
        }
        if (performance.now() >= deadline) clearProjectHandoff();
        else handoff.frame = requestAnimationFrame(check);
      };
      handoff.frame = requestAnimationFrame(check);
    }

    function syncFilterTransform() {
      if (!filterAnchor || !filterRow) return;
      const transform = filterAnchor.style.transform || 'none';
      if (filterRow.style.getPropertyValue(FILTER_TRANSFORM_VAR) !== transform) {
        filterRow.style.setProperty(FILTER_TRANSFORM_VAR, transform);
      }
      if (alignment?.anchor === filterAnchor) alignment.update();
    }

    function setFilterAnchor(anchor) {
      if (filterAnchor === anchor) {
        if (anchor && filterTrigger) {
          const triggerW = filterTrigger.getBoundingClientRect?.().width || 0;
          if (triggerW > 0) {
            const gapVal = String(Math.ceil(triggerW) + 4) + 'px';
            if (anchor.style?.getPropertyValue?.(FILTER_GAP_VAR) !== gapVal) {
              anchor.style?.setProperty?.(FILTER_GAP_VAR, gapVal);
            }
          }
        }
        return;
      }
      filterObserver?.disconnect();
      filterAnchor?.removeAttribute?.(CONV_HAS_FILTER_ATTR);
      filterAnchor?.style?.removeProperty?.(FILTER_GAP_VAR);
      filterAnchor = anchor;
      if (!anchor) {
        filterRow?.removeAttribute?.(FILTER_ALIGNED_ATTR);
        filterRow?.style?.removeProperty?.(FILTER_TRANSFORM_VAR);
        filterRow?.style?.removeProperty?.(FILTER_PULL_VAR);
        convHeaderEl?.removeAttribute?.(CONV_HAS_FILTER_ATTR);
        convHeaderEl?.style?.removeProperty?.(FILTER_GAP_VAR);
        return;
      }
      syncFilterTransform();
      if (filterRow) {
        const fh = filterRow.getBoundingClientRect?.().height || 0;
        if (fh > 0) filterRow.style?.setProperty?.(FILTER_PULL_VAR, String(-fh) + 'px');
        filterRow.setAttribute(FILTER_ALIGNED_ATTR, '1');
        const triggerW = filterTrigger?.getBoundingClientRect?.().width || 0;
        const gapVal = String(triggerW > 0 ? Math.ceil(triggerW) + 4 : 24) + 'px';
        anchor.setAttribute(CONV_HAS_FILTER_ATTR, '1');
        anchor.style?.setProperty?.(FILTER_GAP_VAR, gapVal);
      }
      if (typeof MutationObserver === 'function') {
        filterObserver ||= new MutationObserver(syncFilterTransform);
        filterObserver.observe(anchor, { attributes: true, attributeFilter: ['style'] });
      }
    }

    function setConvHeader(el) {
      if (convHeaderEl === el) return;
      convHeaderEl?.removeAttribute?.(CONV_HDR_ATTR);
      convHeaderEl?.removeAttribute?.(CONV_HAS_FILTER_ATTR);
      convHeaderEl?.style?.removeProperty?.(FILTER_GAP_VAR);
      convHeaderEl = el || null;
      if (convHeaderEl) convHeaderEl.setAttribute(CONV_HDR_ATTR, '1');
    }

    function setSharedFilter(row, trigger) {
      if (row === filterRow && trigger === filterTrigger) return;
      setFilterAnchor(null);
      filterRow?.removeAttribute(FILTER_ROW_ATTR);
      filterTrigger?.removeAttribute(FILTER_TRIGGER_ATTR);
      filterRow = row;
      filterTrigger = trigger;
      if (trigger) {
        row.setAttribute(FILTER_ROW_ATTR, '1');
        trigger.setAttribute(FILTER_TRIGGER_ATTR, '1');
      }
    }

    function resolveNativeGroupLabel(id, rawTitle, row, langCode) {
      const nativeMap = NATIVE_GROUP_LABELS[langCode] || NATIVE_GROUP_LABELS['zh-CN'];
      if (row) {
        const hdrSpan = row.querySelector?.('[data-testid="section-header"] h2 span.truncate, [data-testid="section-header"] h2 span');
        const hdrText = String(hdrSpan?.textContent || '').trim();
        if (hdrText) return hdrText;
        const projSpan = row.querySelector?.('[data-testid="project-header"] span.truncate, [data-testid="project-header"] span');
        const projText = String(projSpan?.textContent || '').trim();
        if (projText) return projText;
        const rawHdr = row.querySelector?.('[data-testid="section-header"]');
        if (rawHdr && !rawHdr.firstElementChild) {
          const plain = String(rawHdr.textContent || '').trim();
          if (plain) return plain;
        }
      }
      const key = String(id || '').toLowerCase();
      if (nativeMap[key]) return nativeMap[key];
      const titleKey = String(rawTitle || '').trim().toLowerCase();
      if (nativeMap[titleKey]) return nativeMap[titleKey];
      return String(rawTitle || id || '').trim() || id;
    }

    function buildTabsForGroupBy(groupBy, reactInfo, rows, indices, headers, boundaryIdx, langCode) {
      const lang = TAB_LABELS[langCode] || TAB_LABELS['zh-CN'];
      const rowByIndex = new Map();
      for (let i = 0; i < rows.length; i++) {
        if (indices[i] !== null) rowByIndex.set(indices[i], rows[i]);
      }

      if (groupBy === 'project' || groupBy === 'repo') {
        const groupLabel = lang[groupBy] || lang.project;
        if (boundaryIdx !== null && boundaryIdx > 0) {
          return [
            { id: 'projects', label: groupLabel, startIdx: 0, endIdx: boundaryIdx - 1, headerIdx: 0, keepOuterHeader: false },
            { id: 'conversations', label: lang.conversations, startIdx: boundaryIdx, endIdx: Infinity, headerIdx: boundaryIdx, keepOuterHeader: false },
          ];
        }
        return [
          { id: 'projects', label: groupLabel, startIdx: 0, endIdx: Infinity, headerIdx: 0, keepOuterHeader: false },
        ];
      }

      if (groupBy === 'none') {
        return [
          { id: 'conversations', label: lang.none, startIdx: 0, endIdx: Infinity, headerIdx: 0, keepOuterHeader: false },
        ];
      }

      if (reactInfo?.items) {
        const items = reactInfo.items;
        if (groupBy === 'status') {
          const statusSections = [];
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (!it || it.type !== 'section-header') continue;
            const sid = String(it.sectionId || it.id || '');
            if (sid.startsWith('section-status-') || sid.startsWith('status-') || sid === 'section-standalone' || sid === 'standalone') {
              statusSections.push({ idx: i, item: it });
            }
          }
          if (statusSections.length > 0) {
            return statusSections.map((entry, k) => {
              const rawId = String(entry.item.sectionId || entry.item.id || '');
              const normId = rawId === 'section-standalone' || rawId === 'standalone'
                ? 'conversations'
                : rawId.replace(/^section-/, '');
              const startIdx = k === 0 ? 0 : entry.idx;
              const endIdx = k + 1 < statusSections.length ? statusSections[k + 1].idx - 1 : Infinity;
              const rawTitle = typeof entry.item.title === 'string' ? entry.item.title : (entry.item.dataTitle || entry.item.label || normId);
              return {
                id: normId,
                label: resolveNativeGroupLabel(normId, rawTitle, rowByIndex.get(entry.idx), langCode),
                startIdx,
                endIdx,
                headerIdx: entry.idx,
                keepOuterHeader: false,
              };
            });
          }
        }

        // Location mode or legacy status mode with `type: 'header'` items inside main-section-header
        const subGroups = [];
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (!it) continue;
          if (it.type === 'header') {
            const id = String(it.id || `group-${i}`).replace(/^header-/, '');
            subGroups.push({ idx: i, id, rawTitle: it.label || it.title || id, isStandalone: false });
          } else if (it.type === 'section-header' && (it.sectionId === 'standalone' || it.id === 'section-standalone')) {
            subGroups.push({ idx: i, id: 'conversations', rawTitle: 'Conversations', isStandalone: true });
          }
        }
        if (subGroups.length > 0) {
          return subGroups.map((entry, k) => {
            const nextIdx = k + 1 < subGroups.length ? subGroups[k + 1].idx : Infinity;
            const endIdx = nextIdx === Infinity ? Infinity : nextIdx - 1;
            return {
              id: entry.id,
              label: resolveNativeGroupLabel(entry.id, entry.rawTitle, rowByIndex.get(entry.idx), langCode),
              startIdx: entry.idx,
              endIdx,
              headerIdx: entry.idx,
              keepOuterHeader: !entry.isStandalone,
            };
          });
        }
      }

      // DOM fallback when React items are unavailable (e.g. unit tests)
      const domSections = [];
      for (let i = 0; i < rows.length; i++) {
        if (!headers[i]) continue;
        const hdr = rows[i].querySelector?.('[data-testid="section-header"]');
        const sid = hdr?.getAttribute?.('data-section-id') || rows[i].getAttribute?.('data-sidebar-section-drop-id') || `sec-${i}`;
        const id = sid === 'standalone' || sid === 'section-standalone' ? 'conversations' : sid.replace(/^section-/, '');
        const rawTitle = hdr?.getAttribute?.('data-title') || hdr?.textContent || id;
        const idx = indices[i] !== null ? indices[i] : i;
        domSections.push({ idx, id, rawTitle, row: rows[i] });
      }
      if (domSections.length >= 2) {
        return domSections.map((entry, k) => ({
          id: entry.id,
          label: resolveNativeGroupLabel(entry.id, entry.rawTitle, entry.row, langCode),
          startIdx: k === 0 ? 0 : entry.idx,
          endIdx: k + 1 < domSections.length ? domSections[k + 1].idx - 1 : Infinity,
          headerIdx: entry.idx,
          keepOuterHeader: false,
        }));
      }

      return [
        { id: groupBy, label: lang[groupBy] || lang.project, startIdx: 0, endIdx: Infinity, headerIdx: 0, keepOuterHeader: false },
      ];
    }

    function applyVisibility(sections, fromScroll = false) {
      if (!sections) return;
      const searching = isSearching(sections.searchInput);
      wasSearching = searching;

      if (sections.mode === 'virtualized') {
        const { listInner, rows } = sections;
        const reactInfo = readSidebarReactInfo(sections.listScroller);
        const nextGroupBy = detectGroupBy(sections, reactInfo, !fromScroll);
        const groupByChanged = nextGroupBy !== currentGroupBy;
        if (groupByChanged) {
          currentGroupBy = nextGroupBy;
          clearProjectHandoff();
          clearAlignment();
          projectOffsets.clear();
          projectCopies.clear();
          cachedConvIdx = null;
        }
        const indices = rows.map(readRowIndex);
        const sameRows = lastRows.length === rows.length && rows.every((row, i) =>
          lastRows[i] === row && lastIndices[i] === indices[i]
        );
        const headers = rows.map(isSpacerOrConvHeader);
        const sameGroups = sameRows && !groupByChanged && lastHeaders.every((kind, i) => kind === headers[i]);
        if (!searching && (!sameGroups || cachedConvIdx === null || reactInfo?.items)) {
          const boundaryIdx = findConversationBoundaryIndex(rows, cachedConvIdx, indices, headers, reactInfo, currentGroupBy);
          if (reactInfo?.items) {
            if (boundaryIdx !== cachedConvIdx) {
              clearProjectHandoff();
              projectOffsets.clear();
              projectCopies.clear();
              cachedConvIdx = boundaryIdx;
            }
          } else if (boundaryIdx !== null && boundaryIdx > 0 && boundaryIdx !== cachedConvIdx) {
            clearProjectHandoff();
            projectOffsets.clear();
            projectCopies.clear();
            cachedConvIdx = boundaryIdx;
          }
        }

        const langCode = String(getLanguage?.() || 'zh-CN');
        const nextTabs = buildTabsForGroupBy(currentGroupBy, reactInfo, rows, indices, headers, cachedConvIdx, langCode);
        const tabsSig = nextTabs.map((t) => `${t.id}:${t.label}:${t.startIdx}:${t.endIdx}`).join('|');
        const preferredId = activeTabByGroup[currentGroupBy];
        let nextActiveTabObj = nextTabs.find((t) => t.id === (groupByChanged ? preferredId : activeTab)) ||
          nextTabs.find((t) => t.id === preferredId) ||
          nextTabs[0];
        activeTab = nextActiveTabObj.id;
        activeTabByGroup[currentGroupBy] = activeTab;
        currentTabs = nextTabs;
        activeTabObj = nextActiveTabObj;

        const tab = searching ? null : activeTab;
        if (fromScroll && sameRows && lastAppliedTab === tab && !groupByChanged &&
            lastAppliedGroupBy === currentGroupBy && tabsSig === lastTabsSig) {
          return;
        }

        const filterSourceRow = rows.find((row) =>
          Boolean(row.querySelector?.('[data-testid="section-header"] [aria-haspopup="menu"], [data-testid="customize-sidebar-button"]'))
        ) || null;
        const trigger = filterSourceRow?.querySelector?.('[data-testid="section-header"] [aria-haspopup="menu"], [data-testid="customize-sidebar-button"]') || null;
        const needsFilterOverlay = nextTabs.length > 1 && !nextActiveTabObj.keepOuterHeader && nextActiveTabObj.headerIdx > 0;
        const targetHeaderRow = needsFilterOverlay
          ? rows.find((row, i) => (indices[i] !== null ? indices[i] : i) === nextActiveTabObj.headerIdx) || null
          : null;
        const effectiveFilterRow = needsFilterOverlay && trigger && filterSourceRow && filterSourceRow !== targetHeaderRow
          ? filterSourceRow
          : null;
        const effectiveTrigger = effectiveFilterRow ? trigger : null;
        const filterChanged = filterRow !== effectiveFilterRow || filterTrigger !== effectiveTrigger;
        setSharedFilter(effectiveFilterRow, effectiveTrigger);
        if (sameGroups && lastAppliedTab === tab && lastAppliedGroupBy === currentGroupBy &&
            tabsSig === lastTabsSig && !filterChanged) {
          return;
        }
        setConvHeader(targetHeaderRow);
        setFilterAnchor(effectiveFilterRow && targetHeaderRow ? targetHeaderRow : null);
        lastRows = rows;
        lastIndices = indices;
        lastHeaders = headers;
        lastAppliedTab = tab;
        lastAppliedGroupBy = currentGroupBy;
        lastTabsSig = tabsSig;

        runGuardedMut(() => {
          if (searching || nextTabs.length <= 1) {
            if (listInner.hasAttribute(TAB_ATTR)) listInner.removeAttribute(TAB_ATTR);
            for (const row of rows) {
              if (row.hasAttribute(GROUP_ATTR)) row.removeAttribute(GROUP_ATTR);
              if (row.hasAttribute(HIDDEN_ATTR)) row.removeAttribute(HIDDEN_ATTR);
            }
            return;
          }

          if (listInner.getAttribute(TAB_ATTR) !== activeTab) listInner.setAttribute(TAB_ATTR, activeTab);

          for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const idx = indices[i] !== null ? indices[i] : i;
            const item = reactInfo?.items ? reactInfo.items[idx] : null;
            const inRange = idx >= nextActiveTabObj.startIdx && idx <= nextActiveTabObj.endIdx && item?.type !== 'spacer';
            const keepOuter = Boolean(nextActiveTabObj.keepOuterHeader && row === filterSourceRow);
            const isMatchingTab = inRange || keepOuter;
            const group = isMatchingTab ? activeTab : 'inactive';

            if (row.getAttribute(GROUP_ATTR) !== group) {
              row.setAttribute(GROUP_ATTR, group);
            }
            if (!isMatchingTab && row !== effectiveFilterRow) {
              if (row.getAttribute(HIDDEN_ATTR) !== '1') row.setAttribute(HIDDEN_ATTR, '1');
            } else {
              if (row.hasAttribute(HIDDEN_ATTR)) row.removeAttribute(HIDDEN_ATTR);
            }
          }
        });
        return;
      }

      // Fallback non-virtualized mode
      const { projectSection, convSection } = sections;
      runGuardedMut(() => {
        if (searching) {
          projectSection.removeAttribute(HIDDEN_ATTR);
          convSection.removeAttribute(HIDDEN_ATTR);
        } else if (activeTab === 'projects') {
          projectSection.removeAttribute(HIDDEN_ATTR);
          if (!convSection.hasAttribute(HIDDEN_ATTR)) convSection.setAttribute(HIDDEN_ATTR, '1');
        } else {
          convSection.removeAttribute(HIDDEN_ATTR);
          if (!projectSection.hasAttribute(HIDDEN_ATTR)) projectSection.setAttribute(HIDDEN_ATTR, '1');
        }
      });
    }

    function getEffectiveTabs() {
      if (currentTabs.length > 0) return currentTabs;
      const lang = TAB_LABELS[String(getLanguage?.() || 'zh-CN')] || TAB_LABELS['zh-CN'];
      return [
        { id: 'projects', label: lang[currentGroupBy] || lang.project, startIdx: 0, endIdx: 0, headerIdx: 0, keepOuterHeader: false },
        { id: 'conversations', label: lang.conversations, startIdx: 0, endIdx: Infinity, headerIdx: 0, keepOuterHeader: false },
      ];
    }

    function syncTabButtons(doc, bar, tabs) {
      const existing = Array.from(bar.querySelectorAll?.('[data-tab]') || []);
      const sameStructure = existing.length === tabs.length && existing.every((btn, i) => btn.getAttribute('data-tab') === tabs[i].id);
      if (sameStructure) {
        for (let i = 0; i < tabs.length; i++) {
          const btn = existing[i];
          const tab = tabs[i];
          const selected = String(activeTab === tab.id);
          if (btn.textContent !== tab.label) btn.textContent = tab.label;
          if (btn.getAttribute('aria-selected') !== selected) btn.setAttribute('aria-selected', selected);
        }
        return;
      }
      for (const btn of existing) btn.remove();
      for (let i = 0; i < tabs.length; i++) {
        const tab = tabs[i];
        const btn = markSkipI18n(doc.createElement('button'));
        btn.type = 'button';
        btn.className = 'ag-lite-sb-tab';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('data-tab', tab.id);
        btn.setAttribute('aria-selected', String(activeTab === tab.id));
        btn.textContent = tab.label;
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          setTab(tab.id);
        });
        bar.appendChild(btn);
      }
    }

    function updateTabUi() {
      if (!mountEl) return;
      const tabs = getEffectiveTabs();
      const activeIdx = Math.max(0, tabs.findIndex((t) => t.id === activeTab));
      const bar = mountEl.querySelector('.ag-lite-sb-tabs');
      if (!bar) return;
      const doc = mountEl.ownerDocument || (typeof document !== 'undefined' ? document : null);
      if (doc) syncTabButtons(doc, bar, tabs);
      if (bar.getAttribute('data-active') !== activeTab) bar.setAttribute('data-active', activeTab);
      if (bar.getAttribute('data-count') !== String(tabs.length)) bar.setAttribute('data-count', String(tabs.length));
      if (bar.getAttribute('data-group-by') !== currentGroupBy) bar.setAttribute('data-group-by', currentGroupBy);
      bar.style?.setProperty?.('--ag-lite-sb-count', String(tabs.length));
      bar.style?.setProperty?.('--ag-lite-sb-active-idx', String(activeIdx));
    }

    function setTab(nextTab) {
      const tabs = getEffectiveTabs();
      const target = tabs.find((t) => t.id === nextTab);
      if (!target && !validTab(nextTab)) return;
      if (activeTab === nextTab) return;
      if ((currentGroupBy === 'project' || currentGroupBy === 'repo') && activeTab === 'projects' && !projectHandoff) {
        saveProjectOffsets();
      }
      clearProjectHandoff();
      clearAlignment();
      activeTab = nextTab;
      activeTabByGroup[currentGroupBy] = nextTab;
      rememberTab();
      sync();
      if ((currentGroupBy === 'project' || currentGroupBy === 'repo') && activeTab === 'projects') {
        beginProjectHandoff(currentSections);
      } else if (activeTabObj && !activeTabObj.keepOuterHeader && activeTabObj.headerIdx > 0) {
        alignIncomingTab(currentSections, activeTabObj.headerIdx);
      }
      if (currentSections?.listScroller) currentSections.listScroller.scrollTop = 0;
    }

    function syncMountLayout(sections) {
      if (!mountEl) return;
      if (isFlexGapParent(sections.mountParent)) {
        if (mountEl.getAttribute(IN_FLEX_ATTR) !== '1') mountEl.setAttribute(IN_FLEX_ATTR, '1');
      } else if (mountEl.hasAttribute(IN_FLEX_ATTR)) {
        mountEl.removeAttribute(IN_FLEX_ATTR);
      }
    }

    function ensureMountObserver(sections) {
      if (typeof MutationObserver !== 'function') return;
      if (mountObservedParent === sections.mountParent) return;
      mountObserver?.disconnect();
      mountObserver = null;
      mountObservedParent = sections.mountParent || null;
      if (!mountObservedParent) return;
      mountObserver = new MutationObserver(() => {
        if (!mountEl || !mountEl.isConnected || !currentSections) return;
        if (
          mountEl.parentElement === currentSections.mountParent &&
          currentSections.mountBefore &&
          currentSections.mountBefore.parentElement === currentSections.mountParent &&
          !isDirectlyBefore(currentSections.mountParent, mountEl, currentSections.mountBefore)
        ) {
          runGuardedMut(() => {
            currentSections.mountParent.insertBefore(mountEl, currentSections.mountBefore);
          });
        }
      });
      mountObserver.observe(mountObservedParent, { childList: true });
    }

    function ensureMount(sections) {
      if (mountEl && (!mountEl.isConnected || mountEl.parentElement !== sections.mountParent)) {
        try { mountEl.remove(); } catch {}
        mountEl = null;
      }
      if (mountEl && mountEl.isConnected) {
        if (
          sections.mountBefore &&
          sections.mountBefore.parentElement === sections.mountParent &&
          !isDirectlyBefore(sections.mountParent, mountEl, sections.mountBefore)
        ) {
          runGuardedMut(() => {
            sections.mountParent.insertBefore(mountEl, sections.mountBefore);
          });
        }
        syncMountLayout(sections);
        ensureMountObserver(sections);
        updateTabUi();
        return;
      }

      const doc = sections.sidebarRoot.ownerDocument;
      doc.querySelectorAll?.(`.${SWITCHER_CLASS}`).forEach((n) => n.remove());

      const wrap = markSkipI18n(doc.createElement('div'));
      wrap.className = SWITCHER_CLASS;
      wrap.setAttribute('data-ag-lite-owned', '1');

      const bar = markSkipI18n(doc.createElement('div'));
      bar.className = 'ag-lite-sb-tabs';
      bar.setAttribute('role', 'tablist');
      bar.setAttribute('data-active', activeTab);

      const thumb = markSkipI18n(doc.createElement('span'));
      thumb.className = 'ag-lite-sb-thumb';
      thumb.setAttribute('aria-hidden', 'true');
      bar.appendChild(thumb);

      syncTabButtons(doc, bar, getEffectiveTabs());
      wrap.appendChild(bar);

      runGuardedMut(() => {
        if (sections.mountBefore && sections.mountBefore.parentElement === sections.mountParent) {
          sections.mountParent.insertBefore(wrap, sections.mountBefore);
        } else {
          sections.mountParent.insertBefore(wrap, sections.mountParent.firstChild);
        }
      });

      mountEl = wrap;
      syncMountLayout(sections);
      ensureMountObserver(sections);
      updateTabUi();
    }

    function sync() {
      if (typeof document === 'undefined') return;
      if (!isEnabled()) {
        destroy();
        return;
      }
      const sections = locateSidebarSections(document);
      const nextList = sections?.listInner;
      if (currentSections?.listInner !== nextList) {
        listObserver?.disconnect();
        listObserver = null;
        setSharedFilter(null, null);
        clearProjectHandoff();
        projectOffsets.clear();
        projectCopies.clear();
        clearAlignment();
        lastAppliedTab = null;
        lastRows = [];
        cachedConvIdx = null;
        if (nextList && typeof MutationObserver === 'function') {
          // Classify recycled rows during the native commit, before the next paint.
          listObserver = new MutationObserver((records) => {
            const changed = records.filter((rec) => {
              if (rec.target !== nextList) {
                return (rec.target.parentElement === nextList && !isDecorationNode(rec.target)) ||
                  (rec.type === 'childList' && filterRow?.contains(rec.target));
              }
              return [...rec.addedNodes, ...rec.removedNodes].some((node) => node.nodeType === 1 && !isDecorationNode(node));
            });
            if (changed.length) {
              refreshVirtualRows(changed.some((rec) => rec.type === 'childList' && rec.target !== nextList));
            }
          });
          listObserver.observe(nextList, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-index'] });
        }
      }
      currentSections = sections;
      const scrollFallback = listObserver ? null : sections?.listScroller || null;
      if (boundScroller !== scrollFallback) {
        boundScroller?.removeEventListener?.('scroll', onScroll);
        boundScroller = scrollFallback;
        boundScroller?.addEventListener?.('scroll', onScroll, { passive: true });
      }
      if (boundSearch !== (sections?.searchInput || null)) {
        boundSearch?.removeEventListener?.('input', onSearch);
        boundSearch = sections?.searchInput || null;
        boundSearch?.addEventListener?.('input', onSearch);
      }
      if (!sections) {
        mountObserver?.disconnect();
        mountObserver = null;
        mountObservedParent = null;
        setConvHeader(null);
        if (mountEl) {
          document.querySelectorAll(`[${HIDDEN_ATTR}]`).forEach((el) => el.removeAttribute(HIDDEN_ATTR));
          mountEl.remove();
          mountEl = null;
        }
        return;
      }
      applyVisibility(sections);
      if (isSearching(sections.searchInput)) {
        clearAlignment();
        clearProjectHandoff();
      } else {
        updateProjectHandoff();
        syncConversationAlignment(sections);
      }
      if (sections.mode === 'sections' || cachedConvIdx !== null || currentTabs.length > 0 || sections.rows?.length > 0) {
        ensureMount(sections);
      }
    }

    function destroy() {
      if (scrollFrame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(scrollFrame);
      scrollFrame = null;
      listObserver?.disconnect();
      listObserver = null;
      mountObserver?.disconnect();
      mountObserver = null;
      mountObservedParent = null;
      setConvHeader(null);
      setSharedFilter(null, null);
      clearProjectHandoff();
      projectOffsets.clear();
      projectCopies.clear();
      clearAlignment();
      boundScroller?.removeEventListener?.('scroll', onScroll);
      boundSearch?.removeEventListener?.('input', onSearch);
      boundScroller = boundSearch = currentSections = null;
      lastRows = [];
      lastIndices = [];
      lastHeaders = [];
      lastAppliedTab = null;
      lastAppliedGroupBy = null;
      currentGroupBy = 'project';
      currentTabs = [];
      activeTabObj = null;
      lastTabsSig = '';
      wasSearching = false;
      if (typeof document === 'undefined') return;
      document.querySelectorAll(`[${HIDDEN_ATTR}]`).forEach((el) => el.removeAttribute(HIDDEN_ATTR));
      document.querySelectorAll(`[${GROUP_ATTR}]`).forEach((el) => el.removeAttribute(GROUP_ATTR));
      document.querySelectorAll(`[${CONV_HDR_ATTR}]`).forEach((el) => el.removeAttribute(CONV_HDR_ATTR));
      document.querySelectorAll(`[${CONV_HAS_FILTER_ATTR}]`).forEach((el) => el.removeAttribute(CONV_HAS_FILTER_ATTR));
      document.querySelectorAll(`[${TAB_ATTR}]`).forEach((el) => el.removeAttribute(TAB_ATTR));
      document.querySelectorAll(`.${SWITCHER_CLASS}`).forEach((el) => el.remove());
      mountEl = null;
      cachedConvIdx = null;
    }

    return {
      sync,
      setTab,
      observesRowsAt: (node) => Boolean(listObserver && currentSections?.listInner?.contains(node)),
      getActiveTab: () => activeTab,
      getGroupBy: () => currentGroupBy,
      destroy,
    };
  }

  const api = { locateSidebarSections, findConversationBoundaryIndex, readRowIndex, createSidebarSwitcherController };
  if (typeof module === 'object' && module.exports) module.exports = api;
  G.__agPrismLiteSidebarSwitcher = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
