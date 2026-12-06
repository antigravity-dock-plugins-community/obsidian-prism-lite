# Maintenance Log — obsidian-prism-lite

## [v1.6.7] - 2026-12-06 15:22

### Summary

- 改造侧栏顶部滑块，使其根据 Antigravity 当前选中的分组方式动态切换为原生分组列表本身：
  - `overlays/sidebar-switcher.js`：重构 `buildTabsForGroupBy`、`syncTabButtons` 与 `applyVisibility`，在 `状态`（`status`）模式下直接读取原生分组段落（如 `进行中` / `空闲` / `等待输入` / `未读`）并生成对应滑块标签；在 `环境`（`location`）模式下读取原生环境分组（如 `此电脑` / `远程`）并保持外层 `main-section-header` 固定可见；在 `项目` / `仓库` 模式下显示 `[项目 | 对话]` / `[仓库 | 对话]`；在 `无` 模式下显示单个平铺标签且不隐藏任何会话。
  - `overlays/sidebar-switcher.js`：泛化滚动位置对齐、原生分组筛选按钮悬浮固定与 `+` 按钮避让逻辑，使其在切换到 `空闲`、`远程` 等第 2 个及后续任意动态分组标签时均可正常工作。
  - `overlays/prism-theme.css`：为 `.ag-lite-sb-tabs` 与 `.ag-lite-sb-thumb` 增加 `--ag-lite-sb-count` 与 `--ag-lite-sb-active-idx` 动态列数与滑块偏移支持，将固定列头与避让选择器由 `[data-ag-lite-tab="conversations"]` 泛化为 `[data-ag-lite-tab]`，并补充 `data-count="3|4|5"` 紧凑内边距适配。
  - `test/overlays-behavior.test.mjs`：更新动态原生分组（`location`、`status`、`none`）滑块行为断言及样式规则正则匹配，并将全部版本载体（`package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/theme-runtime.js`、`overlays/effort-slider.js`、`settings.html`、`test/*.test.mjs`）同步升级至 `1.6.7`。

### Files Changed

- `overlays/sidebar-switcher.js` — 动态读取并生成对应 `groupBy` 模式的原生分组滑块按钮与过滤对齐逻辑。
- `overlays/prism-theme.css` — 支持动态分组数量滑块宽度/偏移计算及全标签吸顶/防重叠样式。
- `package.json`, `agy-plugin.json`, `lib/bundle.js`, `overlays/theme-runtime.js`, `overlays/effort-slider.js`, `settings.html` — 同步版本号 `1.6.6` -> `1.6.7`。
- `test/overlays-behavior.test.mjs`, `test/service-lifecycle.test.mjs`, `test/settings-and-bundle.test.mjs` — 更新多分组滑块测试与 `1.6.7` 版本断言。
- `MAINTENANCE_LOG.md` — 新增 `v1.6.7` 维护日志记录。

### Verification

- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName }` -> `SYNTAX_OK`。
- `node --test test/*.test.mjs` -> 40/40 通过，0 失败。
- `python scripts/package.py` -> `[OK] obsidian-prism-lite-v1.6.7.zip | v1.6.7 | files=28 | size=266639`。
- `node "d:\Documents\codex\agy plugins mannager\scripts\scan-plugin.mjs" "...\obsidian-prism-lite-v1.6.7.zip"` -> `[NONE] 代码筛查通过，未发现敏感或高危行为 (已扫描 21 个代码文件)`。

## [v1.6.6] - 2026-12-06 15:09

### Summary

- 修复从活跃会话切换到另一个活跃会话时，已展开的详细工作流程反复刷新闪烁 3-4 次的问题：
  - `overlays/choreo-effects.js`：将流式文本渐显观察范围收窄至 `[data-testid="planner-response-text"]`（不再监听包裹整个工作流程的 `[data-testid="agent-response"]`），在 `isInSkippedStreamSubtree` 中排除工作流步骤容器（`data-step-list`、`data-step-rows`、`thinking-collapsible-trigger`、`tool-group-collapsible`、`worked-for-collapsible`、`run-command-step`、`view-file-step`、`changed-files-card`、`system-message-row`），提高 `snapTextLens` 上限至 `4096`，并在切换会话时清理在途渐显高亮；同时改造 `syncExpands`，仅在思考面板由折叠（`aria-expanded="false"`）转为展开（`aria-expanded="true"`）或已观察的变更文件卡片由收起转为展开时触发 `data-ag-lite-cs-unfold="1"`，不再对切换会话或步骤重渲染时已处于展开状态的面板重复播放 `opacity: 0 -> 1` 动画。
  - `overlays/prism-theme.css`：在 `[data-testid="worked-for-collapsible"]` 等按钮样式规则中排除 `.hidden`（`:not(.hidden)`），防止展开详细流程时被 `display: inline-flex !important` 强行显示已隐藏的汇总按钮。
  - `overlays/theme-runtime.js`：补充响应区内折叠触发器子面板增删时的脏标记检测，确保折叠后重新展开可正常触发动画。
- 适配 Antigravity 侧栏新版五种分组方式（项目 `project` / 仓库 `repo` / 环境 `location` / 状态 `status` / 无 `none`）：
  - `overlays/sidebar-switcher.js`：读取侧栏虚拟列表（`Mxd` Fiber 的 `subtitleContext.groupBy` 与 `items`，并保留 DOM/测试回退探测）同步切换顶部滑块左侧标签（`项目`/`仓库`/`环境`/`状态`/`无`，兼容繁体中文与英文）；修复 `location`/`status`/`none` 模式下主标题 `data-title="Conversations"` 与独立 `standalone` 分组混淆导致切换器失效的问题；在无独立 `standalone` 分组的 `环境`/`状态` 模式下支持切换到「对话」标签平铺展示全部会话（隐藏分组头），并在「无」模式下保持全部会话可见。
- 修复切换到「对话」标签后，「对话」标题旁的新建会话「+」按钮与分组/自定义侧栏按钮重叠的问题：
  - `overlays/sidebar-switcher.js` & `overlays/prism-theme.css`：当顶部项目/分组标题行的自定义按钮（`[data-ag-lite-sb-filter-aligned="1"]`）悬浮对齐到「对话」标题行上方时，为对齐行设置 `pointer-events: none !important`（仅触发按钮可点），并为「对话」标题行标记 `data-ag-lite-sb-conv-has-filter="1"` 与动态宽度变量 `--ag-lite-sb-filter-gap`（默认 `24px`），将右侧「+」按钮向左让出完整按钮间距，消除重叠。
- 同步将版本号升级至 `1.6.6`，并在 `test/overlays-behavior.test.mjs` 新增工作流防闪烁与侧栏五种分组/防重叠回归测试。

### Files Changed

- `overlays/choreo-effects.js` — 收窄流式文本监听至 `planner-response-text`、跳过工作流步骤子树、切会话清理高亮，并按状态跃迁触发 `syncExpands`。
- `overlays/sidebar-switcher.js` — 支持 `project`/`repo`/`location`/`status`/`none` 五种分组标签与内容切换，增加 `data-ag-lite-sb-conv-has-filter` / `--ag-lite-sb-filter-gap` 防重叠标记。
- `overlays/prism-theme.css` — 排除 `.hidden` 折叠触发按钮、为悬浮自定义按钮行设置 `pointer-events: none` 并左移「对话」右侧「+」按钮容器。
- `overlays/theme-runtime.js`、`package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/effort-slider.js`、`settings.html` — 完善折叠重展开脏标记检测并同步版本号至 `1.6.6`。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 更新版本断言并新增工作流防闪烁、五种分组切换及防重叠单元测试。
- `dist/obsidian-prism-lite-v1.6.6.zip` — 本地安装包。

### Verification

- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }; Write-Output 'SYNTAX_OK'` → `SYNTAX_OK`（全部通过）。
- `node --test test/*.test.mjs` → 40/40 通过（0 失败）。
- `python scripts/package.py` → `[OK] obsidian-prism-lite-v1.6.6.zip | v1.6.6 | files=28 | size=264514 | sha256=50a2c0df4c87d1050227c1e49274489ef9d32c36822505847a04a7a1b41c6e56`。
- `node "d:\Documents\codex\agy plugins mannager\scripts\scan-plugin.mjs" "d:\Documents\codex\maintain and create agy plugins\obsidian-prism-lite\dist\obsidian-prism-lite-v1.6.6.zip"` → `[NONE] 代码筛查通过，未发现敏感或高危行为 (已扫描 21 个代码文件)`。

## [v1.6.4] - 2026-12-01 10:44

### Summary

- 修复浅色模式下重启或更新插件后窗口右上角控制按钮区（Windows TitleBarOverlay）自动变黑（`#000000`）的问题：`overlays/theme-runtime.js` 中 `rgbToHex` 原先未解析透明度通道，将 Antigravity 顶部菜单栏 `[data-testid="title-menu-bar"]` 的透明背景 `rgba(0, 0, 0, 0)` 误解析为纯黑 `#000000` 并调用 `setTitleBarOverlay` 覆盖；现已让 `rgbToHex` 对透明色（`transparent` 或 `alpha <= 0.05`）返回 `null`，并在 `syncTitleBarOverlay` 中沿顶部栏祖先链及根背景变量（`--background` / `--shell` / `--sidebar`）取真实不透明底色（浅色模式为 `#F4F7FB` 等浅色调，深色模式为 `#0B0B0E` 等深色调）。
- 同步将插件版本号从 `1.6.3` 升级至 `1.6.4`（PATCH 升级），并在 `test/overlays-behavior.test.mjs` 中新增透明颜色解析与浅色标题栏同步单元测试。

### Files Changed

- `overlays/theme-runtime.js` — 修复 `rgbToHex` 透明度判定与 `syncTitleBarOverlay` 祖先链/背景变量回退取色，并同步版本至 `1.6.4`。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/effort-slider.js`、`settings.html` — 版本号同步升级至 `1.6.4`。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 更新版本断言并新增 `rgbToHex` / `syncTitleBarOverlay` 单元测试。
- `dist/obsidian-prism-lite-v1.6.4.zip` — 本地安装包。

### Verification

- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }; Write-Output 'SYNTAX_OK'` → `SYNTAX_OK`（全部通过）。
- `node --test test/*.test.mjs` → 37/37 通过（0 失败）。
- `python scripts/package.py` → `[OK] obsidian-prism-lite-v1.6.4.zip | v1.6.4 | files=27 | size=255819 | sha256=4e578018a59ad4344013246a21464a99eaae469704b947af49ed5c497884ecd7`（`dist/` 仅保留 `obsidian-prism-lite-v1.6.4.zip`）。
- `node "d:\Documents\codex\agy plugins mannager\scripts\scan-plugin.mjs" "d:\Documents\codex\maintain and create agy plugins\obsidian-prism-lite\dist\obsidian-prism-lite-v1.6.4.zip"` → `[NONE] 代码筛查通过，未发现敏感或高危行为 (已扫描 20 个代码文件)`。
- `node index.js --status` → `{"ok":true,"service":"obsidian-prism-lite","version":"1.6.3","cdpPort":4658,"attachedPages":1,"palette":"obsidian","themeMode":"auto","motionLevel":"ultra"}`（当前本机运行中守护进程仍为旧版 `1.6.3`，更新安装后将升级为 `1.6.4`）。

### Publication

- 2026-12-01 10:45（北京时间）发布到 AGY Dock GitHub 插件商店。Release 标签为 `obsidian-prism-lite-v1.6.4`（`isDraft=false`, `isPrerelease=false`），商店目录提交为 `def400663366720a22f5ee370672c4f9cd6f2aff`。
- GitHub Release 资产校验 → `obsidian-prism-lite-v1.6.4.zip` 大小 `255819` 字节，SHA-256 `4e578018a59ad4344013246a21464a99eaae469704b947af49ed5c497884ecd7`，与本地安装包及商店目录一致。

## [v1.6.3] - 2026-12-01 10:32

### Summary

- 修复斜杠命令与 `@` 提及弹出面板（`[data-mention-menu]` / `[role="listbox"]`）背景全透明、与后方对话文字重叠无法看清的问题：`overlays/prism-theme.css` 中 `[data-testid="agent-input-box"] > .surface-composer > div:not(.surface-composer-card)` 透明重置规则原先误匹配了挂载于 `.surface-composer` 下的弹出面板容器，导致背景色、边框与阴影全部失效；现已将该面板（`[data-mention-menu]`、`[role="listbox"]`、`[role="menu"]`、`[data-testid="slash-command-menu"]`）排除在透明化及工具栏按钮规则外，并为 `[data-mention-menu]` 补全不透明卡片底色（`var(--card)`）、边框、阴影及 `z-index: 40` 层级。
- 同步将插件版本号从 `1.6.2` 升级至 `1.6.3`（PATCH 升级），并在 `test/overlays-behavior.test.mjs` 中新增斜杠命令/提及弹出面板不透明回归测试。

### Files Changed

- `overlays/prism-theme.css` — 从输入框透明重置规则中排除弹出列表面板，新增 `html[data-ag-lite-cs-style] [data-mention-menu]` 实色卡片底色、阴影与层级规则。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/effort-slider.js`、`overlays/theme-runtime.js`、`settings.html` — 版本号同步升级至 `1.6.3`。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 更新版本断言并新增弹出面板防透明回归测试。
- `dist/obsidian-prism-lite-v1.6.3.zip` — 本地安装包。

### Verification

- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }; Write-Output 'SYNTAX_OK'` → `SYNTAX_OK`（全部通过）。
- `node --test test/*.test.mjs` → 36/36 通过（0 失败）。
- `python scripts/package.py` → `[OK] obsidian-prism-lite-v1.6.3.zip | v1.6.3 | files=27 | size=255639 | sha256=e72cc03b172c8ab81b62b132713c8be1291f8a59e89f847e09e1b6c6e74402d6`（`dist/` 仅保留 `obsidian-prism-lite-v1.6.3.zip`）。
- `node "d:\Documents\codex\agy plugins mannager\scripts\scan-plugin.mjs" "d:\Documents\codex\maintain and create agy plugins\obsidian-prism-lite\dist\obsidian-prism-lite-v1.6.3.zip"` → `[NONE] 代码筛查通过，未发现敏感或高危行为 (已扫描 20 个代码文件)`。
- `node index.js --status` → `{"ok":true,"service":"obsidian-prism-lite","version":"1.6.2","cdpPort":4658,"attachedPages":1,"palette":"obsidian","themeMode":"auto","motionLevel":"ultra"}`（当前本机运行中守护进程仍为旧版 `1.6.2`，更新安装后将升级为 `1.6.3`）。

### Publication

- 2026-12-01 10:33（北京时间）发布到 AGY Dock GitHub 插件商店。Release 标签为 `obsidian-prism-lite-v1.6.3`（`isDraft=false`, `isPrerelease=false`），商店目录提交为 `d56a5367d7579714b602700c22882e9c70e2cfb2`。
- GitHub Release 资产校验 → `obsidian-prism-lite-v1.6.3.zip` 大小 `255639` 字节，SHA-256 `e72cc03b172c8ab81b62b132713c8be1291f8a59e89f847e09e1b6c6e74402d6`，与本地安装包及商店目录一致。

## [v1.6.2] - 2026-12-01 09:32

### Summary

- 调整侧栏「项目 | 对话」分段切换栏插入位置以适配 Antigravity 原生「插件（Plugins）」分组：重构 `overlays/sidebar-switcher.js` 中的 `locateSwitcherMount`，将切换栏锚定在侧栏纵向滚动区内部、列表容器正上方（即原生 `[data-testid="plugins-section"]` 下方、项目/对话列表上方）；无论用户未安装带侧栏入口的原生插件，还是原生「插件」分组在窗口打开后异步稍晚出现，均通过 `ensureMount` 位置校验与轻量 `mountObserver` 保证切换栏始终位于「插件」分组下方、列表正上方，且切页只控制项目/对话列表显隐，绝不误隐藏「插件」分组。
- 适配切换栏置于原生 `flex-col`（`gap: 16px`）分组容器后的紧凑间距（`data-ag-lite-sb-in-flex="1"`），保持中英文界面（`项目/对话`、`專案/對話`、`Projects/Chats`）、深浅色主题与侧栏根字号 `rem` 缩放兼容。
- 修复切换到「对话」标签后列表顶部留白过大，以及下滑对话列表时「对话」标题、共享筛选按钮与新建「+」按钮向下跳动的问题：为当前会话分组标题标记 `data-ag-lite-sb-conv-hdr="1"` 并与共享筛选行（`data-ag-lite-sb-filter-aligned="1"`）一同固定在滚动视口顶部（`position: sticky; top: 0px`），以 `--ag-lite-sb-filter-pull` 抵消隐藏项目标题行的占位，并在初始挂载及虚拟列表标题切换为 `position: sticky` 滚动吸顶时保持 `--ag-lite-sb-offset` 稳定对齐。
- 同步将插件版本号从 `1.6.1` 升级至 `1.6.2`（PATCH 升级），并在 `test/overlays-behavior.test.mjs` 中新增原生「插件」分组位置、异步晚挂载重排、绝不误隐藏插件分组及滚动吸顶对齐回归测试。

### Files Changed

- `overlays/sidebar-switcher.js` — 重构 `locateSwitcherMount`、新增 `mountObserver` 与 `data-ag-lite-sb-in-flex` / `data-ag-lite-sb-conv-hdr` / `--ag-lite-sb-filter-pull` 状态管理，并在初始化同步及标题吸顶滚动期间持续保持 `--ag-lite-sb-offset`。
- `overlays/prism-theme.css` — 新增 `.ag-lite-sb-tabs-wrap[data-ag-lite-sb-in-flex="1"]` 间距适配规则，以及 `[data-ag-lite-tab="conversations"]` 下会话标题与共享筛选按钮顶部吸顶对齐规则。
- `overlays/theme-runtime.js` — `markDirtyFromElement` 补充 `[data-testid="plugins-section"]` 监听并同步版本至 `1.6.2`。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/effort-slider.js`、`settings.html` — 版本号同步升级至 `1.6.2`。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 更新版本断言，新增侧栏原生插件分组排序、异步出现保护、不误隐藏与滚动吸顶对齐单元测试。
- `dist/obsidian-prism-lite-v1.6.2.zip` — 本地安装包。

### Verification

- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }; Write-Output 'SYNTAX_OK'` → `SYNTAX_OK`（全部通过）。
- `node --test test/*.test.mjs` → 35/35 通过（0 失败）。
- `python scripts/package.py` → `[OK] obsidian-prism-lite-v1.6.2.zip | v1.6.2 | files=27 | size=255546 | sha256=8ceacf928e997b990d1ad297849b86e96ffe1d73e7d29ecddc18f378a5361571`（`dist/` 仅保留 `obsidian-prism-lite-v1.6.2.zip`）。
- `node "d:\Documents\codex\agy plugins mannager\scripts\scan-plugin.mjs" "d:\Documents\codex\maintain and create agy plugins\obsidian-prism-lite\dist\obsidian-prism-lite-v1.6.2.zip"` → `[NONE] 代码筛查通过，未发现敏感或高危行为 (已扫描 20 个代码文件)`。
- `node index.js --status` → `{"ok":true,"service":"obsidian-prism-lite","version":"1.6.1","cdpPort":4028,"attachedPages":1,"palette":"obsidian","themeMode":"auto","motionLevel":"ultra"}`（当前本机运行中守护进程为旧版 `1.6.1`，商店更新安装后将升级为 `1.6.2`）。

### Publication

- 2026-12-01 09:32（北京时间）发布到 AGY Dock GitHub 插件商店。Release 标签为 `obsidian-prism-lite-v1.6.2`（`isDraft=false`, `isPrerelease=false`），商店目录提交为 `271455e3da04d449e3795ac979f781d2217beb40`。
- GitHub Release 资产校验 → `obsidian-prism-lite-v1.6.2.zip` 大小 `255546` 字节，SHA-256 `8ceacf928e997b990d1ad297849b86e96ffe1d73e7d29ecddc18f378a5361571`，与本地安装包及商店目录一致。

## [v1.6.1] - 2026-11-28 12:39

### Summary

- 修复开启黑曜棱镜轻量版后左侧会话栏字体大小被固定、无法随 Antigravity「外观 → 字体大小」同步缩放的问题：移除 `overlays/prism-theme.css` 中对新建对话/自动化/扩展导航按钮、会话行（`[data-testid="conversation-row-sidebar"]`）、项目标题（`[data-testid="project-header"]`）、分组标题（`[data-testid="section-header"]` 等）及侧栏「更多」按钮（`.ag-cs-sb-more-btn`）的固定 `px` 字号与固定 `height` 覆盖，改用基于根字号的相对最小高度（`calc(... / 14 * 1rem)`）与 `height:auto`，并同步调整紧凑模式与顶部「项目 / 对话」分段切换条（`.ag-lite-sb-tab`）按 `rem` 比例缩放（保留折叠图标栏 `font-size:0 !important`）。
- 动效渲染帧率（`rippleFps`）新增「无上限（原生满帧）」（`0`）选项：开启后首页点阵波纹、彩点光环及模型图标动效将跟随显示器原生 `requestAnimationFrame` 刷新率满帧运行，不再受 60/120 FPS 节流限制；同时保护 `pickFps` 与运行期读取逻辑，避免 `null` / 空字符串 / `false` 被误判为 `0`。
- 同步将插件版本号从 `1.6.0` 升级至 `1.6.1`（PATCH 升级），并在 `test/settings-and-bundle.test.mjs` 与 `test/overlays-behavior.test.mjs` 中新增侧栏根字号缩放回归测试及无上限满帧单元测试。

### Files Changed

- `overlays/prism-theme.css` — 解除侧栏按钮、会话行、项目/分组标题与「更多」按钮的固定字号与行高限制，并将紧凑模式及 `.ag-lite-sb-tab` 改为基于根字号的自适应尺寸。
- `lib/settings.js`、`settings.html` — `VALID_RIPPLE_FPS` 与设置页分段开关新增 `0`（「无上限（原生满帧）」）选项，并完善空值/布尔值回退守卫。
- `overlays/ripple-core.js`、`overlays/home-ripple-host.js`、`overlays/antigravity-vortex.js`、`overlays/theme-runtime.js` — 透传并支持 `rippleFps: 0` 原生满帧渲染与零最小帧间隔。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/effort-slider.js`、`settings.html`、`overlays/theme-runtime.js` — 版本号同步升级至 `1.6.1`。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 更新版本断言，新增侧栏字号缩放、无上限满帧归一化及 `createHomeFrameLoop` 原生满帧单元测试。
- `dist/obsidian-prism-lite-v1.6.1.zip` — 本地安装包。

### Verification

- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }; Write-Output 'SYNTAX_OK'` → `SYNTAX_OK`（全部通过）。
- `node --test test/*.test.mjs` → 34/34 通过（0 失败）。
- `python scripts/package.py` → `[OK] obsidian-prism-lite-v1.6.1.zip | v1.6.1 | files=27 | size=254133 | sha256=a7a5e1dbcc18cf029d47b627d2a18ad74cc742dd52b762e03d74ae3221b44166`（`dist/` 仅保留 `obsidian-prism-lite-v1.6.1.zip`）。
- `node "d:\Documents\codex\agy plugins mannager\scripts\scan-plugin.mjs" "d:\Documents\codex\maintain and create agy plugins\obsidian-prism-lite\dist\obsidian-prism-lite-v1.6.1.zip"` → `[NONE] 代码筛查通过，未发现敏感或高危行为 (已扫描 20 个代码文件)`。
- `node index.js --status` → `{"ok":true,"service":"obsidian-prism-lite","version":"1.6.0","cdpPort":8151,"attachedPages":1,"palette":"obsidian","themeMode":"auto","motionLevel":"ultra"}`（当前本机运行中守护进程仍为旧版 `1.6.0`，商店更新安装后将升级为 `1.6.1`）。

### Publication

- 2026-11-28 12:39（北京时间）发布到 AGY Dock GitHub 插件商店。Release 标签为 `obsidian-prism-lite-v1.6.1`（`isDraft=false`, `isPrerelease=false`，`Latest` 仍保持为主程序 `v2.10.0`），商店目录提交为 `44f45466e8e1d9809f5068e8bb7f4b64a229e47f`。
- GitHub Release 资产校验 → `obsidian-prism-lite-v1.6.1.zip` 大小 `254133` 字节，SHA-256 `a7a5e1dbcc18cf029d47b627d2a18ad74cc742dd52b762e03d74ae3221b44166`，与本地安装包及商店目录一致。

## [v1.6.0] - 2026-11-26 22:32

### Summary

- 新增 Antigravity 官网同款「彩点光环（弧线聚拢）」首页背景动效（基于 `d:\Desktop\antigravity-vortex-demo_弧线聚拢版.html` 定稿方案）：鼠标不在页面区域时彩点均匀漂浮呼吸；移入区域瞬间外围彩点沿弧线向内聚拢并带柔和回弹与呼吸跟手；点击空白处触发局部水波涟漪。
- 完整保留原有的「点阵波纹（原版）」首页动效与正式对话底部柔和辉光，并在 `settings.html` 的「显卡动效与光效调节」卡片中新增「首页背景动效风格」切换开关及彩点疏密、聚拢回弹力度、点击水波涟漪三项调节。
- 严格遵循 `obsidian-prism-lite` 独立命名规范（`ag-lite-*` / `data-ag-lite-*` / `__agPrismLiteAntigravityVortex`），并同步将插件版本号从 `1.5.9` 升级至 `1.6.0`（MINOR 升级）。

### Files Changed

- `overlays/antigravity-vortex.js` — 新增弧线聚拢彩点光环渲染器，支持透明画布叠加、深浅/钛银配色自适应、60/120 FPS 帧率控制、窗口失焦/减动画暂停及页面切换回收。
- `overlays/gemini-ripple.js`、`overlays/theme-runtime.js`、`lib/bundle.js`、`overlays/prism-theme.css` — 接入 `homeRippleStyle`（`glyph` / `vortex`）动效切换路由、按需注入及 `.ag-lite-vortex-canvas` 布局与光效浓淡样式；进入正式对话页面后自动收起首页粒子并保留原有底部辉光。
- `lib/settings.js`、`settings.html` — 新增 `homeRippleStyle`、`vortexDensity`、`vortexRush`、`vortexRipple` 设置项、顶部预览框色彩效果联动，以及版本号同步更新至 `1.6.0`。
- `package.json`、`agy-plugin.json`、`overlays/effort-slider.js` — 版本号同步升级至 `1.6.0`。
- `test/settings-and-bundle.test.mjs`、`test/overlays-behavior.test.mjs`、`test/service-lifecycle.test.mjs` — 更新版本号断言，新增设置归一化、按需打包隔离校验及弧线聚拢/原版切换单元测试。
- `dist/obsidian-prism-lite-v1.6.0.zip` — 本地安装包。

### Verification

- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过（`SYNTAX_OK`）。
- `node --test test/*.test.mjs` → 32/32 通过（0 失败）。
- `python scripts/package.py` → `[OK] obsidian-prism-lite-v1.6.0.zip | v1.6.0 | files=27 | size=253633 | sha256=983959b21eed5f76b141ac861044f7a78708bf424a58ec7a85494ed83d5dd5ad`（`dist/` 仅保留 `obsidian-prism-lite-v1.6.0.zip`）。
- `node "d:\Documents\codex\agy plugins mannager\scripts\scan-plugin.mjs" "d:\Documents\codex\maintain and create agy plugins\obsidian-prism-lite\dist\obsidian-prism-lite-v1.6.0.zip"` → `[NONE]` 代码筛查通过，未发现敏感或高危行为（已扫描 20 个代码文件）。
- `node index.js --status` → 当前运行中正式守护进程健康（`v1.5.9`，`cdpPort=8942`，`attachedPages=1`；新版本安装包尚未覆盖替换线上进程，待推送/安装后生效）。

## [v1.5.9] - 2026-11-25 22:14

### Summary

- 修复 Antigravity 批量归档多个会话时原生“撤销”提示弹窗出现重叠、位置偏移、文字缺失及悬停展开异常的问题：移除 `overlays/prism-theme.css` 中覆盖在 `.agy-toast, .toast-root` 上的 `position:relative !important`、`overflow:hidden !important` 与 `padding-left:14px !important`，保留宿主原生绝对定位叠放、底部悬停桥接区与内边距度量；同时将左侧强调细条内缩为圆角安全边距（`left:3px;top:9px;bottom:9px;width:2.5px;border-radius:999px`）。
- 同步将插件版本号从 `1.5.8` 升级至 `1.5.9`，并在 `test/overlays-behavior.test.mjs` 中新增 `.agy-toast/.toast-root` 布局回归检查。

### Files Changed

- `overlays/prism-theme.css` — 修正 `:is(.agy-toast,.toast-root)` 样式规则，保留原生定位叠放与悬停区域，调整左侧指示条位置。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`settings.html`、`overlays/theme-runtime.js`、`overlays/effort-slider.js` — 版本号同步升级至 `1.5.9`。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 更新版本断言并新增原生提示弹窗布局保护测试。
- `dist/obsidian-prism-lite-v1.5.9.zip` — 本地安装包。

### Verification

- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过。
- `node --test test/*.test.mjs` → 31/31 通过（0 失败）。
- `python scripts/package.py` → `[OK] obsidian-prism-lite-v1.5.9.zip | v1.5.9 | files=26 | size=239626 | sha256=db6a200758072545d056a2cd33e095b5e15e60dd5aaca1c5c33e727b85f6a783`（`dist/` 仅保留 `obsidian-prism-lite-v1.5.9.zip`）。
- `node "d:\Documents\codex\agy plugins mannager\scripts\scan-plugin.mjs" "...\dist\obsidian-prism-lite-v1.5.9.zip"` → `[NONE]` 代码筛查通过，未发现敏感或高危行为（已扫描 19 个代码文件）。
- `node index.js --status` → 当前运行中正式守护进程健康（`v1.5.8`，`cdpPort=7447`，`attachedPages=1`）。

### Publication

- 2026-11-25 22:19（北京时间）发布到 AGY Dock GitHub 插件商店。Release 标签为 `obsidian-prism-lite-v1.5.9`（`isDraft=false`, `isPrerelease=false`，主程序 `v2.9.5` 仍保持为 `Latest`），商店目录提交为 `b4110c9ec475d7b4da48eb0bd82934af71895bd2`。
- 下载实测校验（经本地代理拉取 Release 压缩包）→ 239626 字节，SHA-256 `db6a200758072545d056a2cd33e095b5e15e60dd5aaca1c5c33e727b85f6a783`，与商店目录一致。

## [v1.5.8] - 2026-11-25 22:06

### Summary

- 彻底隔离 `obsidian-prism-lite` 与原版 `RMvdesi/obsidian-prism` 之间的全部 DOM 属性、类名、样式节点 ID、定制事件与全局对象命名，避免原版插件执行 `--stop` 清理时误拆轻量版的样式开关、背景容器与脚本状态。
- 在 `overlays/theme-runtime.js` 中新增根样式与主题属性自愈保护：如运行期间根节点属性或 `#ag-prism-lite-style` 样式表被外部意外移除，将在同一事件周期自动补回；正常调用 `dispose()` 卸载前先断开监听，保持零残留退出。
- 在 `test/settings-and-bundle.test.mjs` 与 `test/overlays-behavior.test.mjs` 中新增命名隔离门禁与自愈恢复单元测试。

### Files Changed

- `overlays/animated-icons.js`、`overlays/choreo-effects.js`、`overlays/codeblock-fold.js`、`overlays/edge-aura.js`、`overlays/effort-slider.js`、`overlays/gemini-ripple.js`、`overlays/home-ripple-host.js`、`overlays/model-glyph-crystal.js`、`overlays/prism-theme.css`、`overlays/ripple-core.js`、`overlays/sidebar-switcher.js`、`overlays/smooth-caret.js`、`overlays/theme-runtime.js` — 全量切换为 `data-ag-lite-*` / `ag-lite-*` / `__agPrismLite*` 专属命名，补齐 `data-ag-lite-owned="1"` 归属标记与根外观自愈逻辑。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`settings.html`、`overlays/theme-runtime.js`、`overlays/effort-slider.js` — 版本号同步升级至 `1.5.8`。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 更新隔离命名与版本断言，新增自愈恢复测试与原版清理目标零重叠校验。
- `dist/obsidian-prism-lite-v1.5.8.zip` — 本地安装包。

### Verification

- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过。
- `node --test test/*.test.mjs` → 30/30 通过（0 失败）。
- `python scripts/package.py` → `[OK] obsidian-prism-lite-v1.5.8.zip | v1.5.8 | files=26 | size=239644 | sha256=68ed543bd8e6eb846460e171b40c3cb4cec7f38e164925aee49f3e63194757b2`（`dist/` 仅保留 `obsidian-prism-lite-v1.5.8.zip`）。
- `node "d:\Documents\codex\agy plugins mannager\scripts\scan-plugin.mjs" "...\dist\obsidian-prism-lite-v1.5.8.zip"` → `[NONE]` 代码筛查通过，未发现敏感或高危行为（已扫描 19 个代码文件）。

### Publication

- 2026-11-25 22:06（北京时间）发布到 AGY Dock GitHub 插件商店。Release 标签为 `obsidian-prism-lite-v1.5.8`（`isDraft=false`, `isPrerelease=false`，主程序 `v2.9.5` 仍保持为 `Latest`），商店目录提交为 `55907afd73b341b60609aaa3003bf9e22635098c`。
- 下载实测校验（经本地代理拉取 Release 压缩包）→ 239644 字节，SHA-256 `68ed543bd8e6eb846460e171b40c3cb4cec7f38e164925aee49f3e63194757b2`，与商店目录一致。

## [v1.5.7] - 2026-11-24 23:27

### Summary

- 首页点阵水波纹指针移动改为前沿立即转发至后台渲染 Worker（同帧突发合并），消除多余的一帧跟手延迟。
- 在配置规范、管理页（`settings.html`）及渲染管线中新增「动效渲染帧率（60 / 120 FPS）」开关（默认 `60`，通过 `rippleFps` 联动首页水波纹与模型图标帧间隔）。
- AI 流式回复文字淡入升级为基于 `CSS.highlights` 的 5 档逐块柔和浮现（跳过 `<pre>` 代码块，失焦或暂停动效时立即清空，保留无 `CSS.highlights` 环境的 `data-ag-lite-block-in` 回退）。

### Files Changed

- `lib/settings.js`、`settings.html` — 新增 `rippleFps`（`60` / `120`）配置与管理页分段开关。
- `overlays/theme-runtime.js`、`overlays/gemini-ripple.js`、`overlays/home-ripple-host.js`、`overlays/ripple-core.js` — 透传 `rippleFps`，并实现指针移动前沿立即转发与同帧突发合并。
- `overlays/choreo-effects.js`、`overlays/prism-theme.css` — 升级流式文字为 `CSS.highlights` 逐块淡入并添加 `::highlight(ag-lite-stream-f0..4)` 样式。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/effort-slider.js`、`DEVELOPMENT_SPEC.md` — 同步 `v1.5.7` 版本与规范说明。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 更新版本号断言及指针立即转发、`60/120 FPS`、`CSS.highlights` 流式淡入与暂停清理测试。
- `dist/obsidian-prism-lite-v1.5.7.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` → 29/29 通过（0 失败）。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; ... }` → 全部通过。
- `python scripts/package.py` → 26 个文件，239232 字节，SHA-256 `a2a6035057e592bf6cb6599d92de01d1d95dd69df0d232ef5bffc7f35d7288a7`。
- `node scripts/scan-plugin.mjs "...\dist\obsidian-prism-lite-v1.5.7.zip"` → `[NONE]` 代码筛查通过，未发现敏感或高危行为（已扫描 19 个代码文件）。

### Publication

- 2026-11-24 23:27（北京时间）发布到 AGY Dock GitHub 插件商店。Release 标签为 `obsidian-prism-lite-v1.5.7`（`isDraft=false`, `isPrerelease=false`，未覆盖主程序最新标签 `v2.9.5`），商店目录提交为 `8b6803f5bbb9db08415e32095761c61061dd9b29`。

## [v1.5.6] - 2026-11-24 13:57

### Summary

- 将「项目 / 对话」切换条移到侧栏最外层列表滚动区之前。滚动列表时切换条保持原位，也避开宿主滚动区的渐隐遮罩。

### Files Changed

- `overlays/sidebar-switcher.js` — 按侧栏实际滚动容器确定挂载点。
- `test/overlays-behavior.test.mjs` — 覆盖宿主双层滚动结构下的挂载位置。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/theme-runtime.js`、`overlays/effort-slider.js`、`settings.html`、`test/service-lifecycle.test.mjs`、`test/settings-and-bundle.test.mjs` — 版本同步。
- `dist/obsidian-prism-lite-v1.5.6.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` → 27/27 通过，包括侧栏切换、筛选重新对齐，以及守护进程启停、健康检查和单实例。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过。
- `node --input-type=module`（CDP 探针）→ 在运行中的 Antigravity 确认旧挂载点位于带渐隐遮罩的外层滚动区。用隔离布局运行新版切换逻辑，内外层分别滚动约 45 px 和 90 px 后，切换条纵坐标不变，两个标签仍可点击切换。
- `python -B -`（在 `dist` 内独立调用标准打包器）→ 26 个文件，236191 字节。CRC、清单、路径与源码字节比对均通过。SHA-256 `c10d14c9863f69feebff19a658004bc584eeea9250826336bc675d125cca4bb9`。
- `node index.js --status` → 正式服务仍为 v1.5.5，附着 1 个页面。

### Publication

- 2026-11-24 14:01（北京时间）上架 AGY Dock 插件商店。GitHub 发布标签为 `obsidian-prism-lite-v1.5.6`，市场目录提交为 `ad18e330ae9a18f817724bd6f6cfbbc88d8d4e06`。两处均附上侧栏切换条固定的更新说明。
- `node --test --test-reporter=dot test/*.test.mjs` → 发布前复测 27/27 通过。
- `gh release view obsidian-prism-lite-v1.5.6 --repo haoan33/AGY-Dock --json tagName,isDraft,isPrerelease,assets` → 公开正式发布，包含 1 个 ZIP。
- `python -B -X utf8 -`（通过 `curl.exe` 匿名读取）→ 默认市场目录显示 v1.5.6，另外 5 个插件条目与提交前相同。按商店链接下载得到 236191 字节，与本地包逐字节相同，SHA-256 与目录一致。

## [v1.5.5] - 2026-11-23 15:53

### Summary

- 后台暂停只作用于极光、点阵、星尘、扫光等装饰动效。原生流式正文、状态指示、滚动与控件过渡继续运行。
- 窗口失焦时直接显示插件已标记及新收到的正文。仍按时清理正文过渡标记，仅为需续播的装饰效果保留剩余时间。

### Files Changed

- `overlays/prism-theme.css`、`overlays/choreo-effects.js`、`overlays/effort-slider.js` — 收窄 CSS 暂停范围，区分装饰计时与功能动画。
- `settings.html`、`README.md`、`DEVELOPMENT_SPEC.md` — 说明暂停范围。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/theme-runtime.js` — 版本同步。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 正文、滑块、装饰暂停与版本回归。
- `dist/obsidian-prism-lite-v1.5.5.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` → 27/27 通过，覆盖正文清理、新正文、功能滑块结束、装饰扫光余时与隔离服务生命周期。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过。
- `node`（临时 CDP 隔离探针）→ 可见的 Antigravity 渲染器中，触发失焦后连续插入三段正文。旧版三段内容均已插入 DOM，但显示动画停在透明状态。新版新段落与原有段落的最终不透明度均为 1，原生状态指示、平滑滚动和控件过渡保留，文件扫光失焦暂停并在聚焦恢复。探针未发送模型请求。
- `node index.js --status` → 正式服务仍为 v1.5.4，附着 1 个页面。
- `python -B -`（调用标准打包器）→ 26 个文件，236029 字节。通过 CRC、清单、版本、路径和源码字节一致性校验。SHA-256 `92877215a0083349cab7f6c8bb0048cfb7c3e5b058d341af736b32e42425d31e`。

### Publication

- 2026-11-23 17:02（北京时间）首次上架 AGY Dock 插件市场。GitHub 发布标签为 `obsidian-prism-lite-v1.5.5`，市场目录提交为 `ddfb4e409b025609080cea52a0e17d3c0f0c02bb`。发布页与目录均包含 v1.5.5 更新日志。
- `node --test test/*.test.mjs` → 发布前复测 27/27 通过。入口、库和动效脚本的 `node --check` 均通过，安装包与本地文件逐项比对一致。
- `gh release view obsidian-prism-lite-v1.5.5 --repo haoan33/AGY-Dock --json tagName,isDraft,isPrerelease,url,assets` → 公开正式发布，包含唯一插件安装包。管理器的最新正式版本仍为 v2.8.1。
- `python -B -X utf8 -`（通过 `curl.exe` 匿名读取）→ 默认市场目录包含 v1.5.5，原有 5 条插件记录一致。按条目下载得到 236029 字节，与本地压缩包逐字节匹配，SHA-256 与市场目录一致。

## [v1.5.4] - 2026-11-23 11:23

### Summary

- 连续拖动侧栏分界线时保留极光和点阵画面。宽度稳定后合并画布尺寸更新，空闲会话在下一帧补画一次。WebGPU 极光在同一设备上复用画布配置。
- 修复 WebGPU 设备丢失后极光仍被当作可绘制的旧状态。先在原 Worker 和画布恢复受影响的渲染器。无法恢复或再次丢失时，换用新画布与 WebGL2 Worker。恢复期间隐藏失效的极光层。

### Files Changed

- `overlays/home-ripple-host.js`、`overlays/ripple-core.js`、`overlays/prism-theme.css` — 尺寸合并、重绘时机和 GPU 恢复。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/theme-runtime.js`、`overlays/effort-slider.js`、`settings.html` — 版本同步。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 拖动缩放、空闲重绘、GPU 恢复和版本回归。
- `DEVELOPMENT_SPEC.md`、`dist/obsidian-prism-lite-v1.5.4.zip` — 缩放及设备恢复规则和本地安装包。

### Verification

- `node --test test/*.test.mjs` → 27/27 通过，覆盖拖动合并、空闲补画、受影响渲染器的恢复、后端降级，以及隔离服务生命周期。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过。
- `node`（临时 CDP 探针）→ 正式服务的极光 Worker 报 WebGPU 模式，但设备缓存已清空。Worker 画布宽 622 px，页面仍保留 502 px 的旧画布，极光采样为空。
- `node`（临时 CDP 隔离探针）→ Antigravity 中验证空闲对话、Agent 工作中的对话和新建对话页。五次连续调整宽度从五次尺寸提交合并为一次，采样的极光和字符层有有效内容，极光未出现全不透明白色像素。主动销毁测试 WebGPU 设备后，第一次在原 Worker 和画布恢复，第二次由 WebGL2 Worker 重新绘制极光与点阵。
- `node index.js --status` → 正式服务仍为 v1.5.3，附着 1 个页面。
- `python -B -`（调用标准打包器）→ 26 个文件，236118 字节。通过 CRC、清单、版本、路径和源码字节一致性校验。SHA-256 `cc298e82214f92bffd2a052cbe3500fcc5deb3033e2a994987df7f17b7eb8ebe`。

## [v1.5.3] - 2026-11-23 10:55

### Summary

- 模型切换带来的推理等级变化复用滑块点击跳档的合成层过渡。新档位位置改变时从当前画面接续，同一终点的后续选择和宿主确认复用进行中的动画。
- 同一轮松手到点击复用模型解析，保留键盘激活和新指针目标的实时读取。原生模型提交和当前选中反馈在点击时完成，完整菜单行、子菜单和图标同步合并到选中反馈首帧之后。

### Files Changed

- `overlays/effort-slider.js` — 外部切档共用过渡、手势解析和菜单更新调度。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/theme-runtime.js`、`settings.html` — 版本同步。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 模型切换、相同终点、快速反向、手势和版本回归。
- `DEVELOPMENT_SPEC.md`、`dist/obsidian-prism-lite-v1.5.3.zip` — 模型切换渲染规则及本地安装包。

### Verification

- `node --test test/*.test.mjs` → 27/27 通过，包含模型切换和手势回归、隔离服务生命周期。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过。
- `node`（临时 CDP 探针）→ 在 Antigravity 真实渲染器的隔离模型菜单中，用模拟原生模型提供者和受控帧时钟对比 v1.5.2 与 v1.5.3。一次切换对应的模型上下文解析从 4 次降至 1 次，整页子菜单查询由点击中 1 次移到选中反馈绘制后 1 次。切换到同一位置复用动画，反向切换前后圆钮位置偏差为 0，宿主确认不重播。三次选择各提交原生模型 API 一次，菜单和滑块保留原节点。
- `node index.js --status` → 正式服务仍为 v1.5.2，附着 1 个页面。
- `python -B -`（调用标准打包器）→ 26 个文件，235413 字节。通过 CRC、清单、版本、路径和源码字节一致性校验。SHA-256 `fcaf9578d1f5d15d84829750e3f56b13f683985a026530455d47a6c277c03524`。

## [v1.5.2] - 2026-11-23 10:36

### Summary

- 「对话」页的共享筛选按钮跟随原生对话标题的纵向位置。切换标签和滚动时与标题及新建按钮同行。标题暂被虚拟列表回收时隐藏筛选，挂回时恢复。
- 保留原生菜单节点和事件。复用标题的样式观察来同步位置与入场偏移，滚动期间由浏览器统一移动列表内容。

### Files Changed

- `overlays/sidebar-switcher.js`、`overlays/prism-theme.css` — 对话标题与筛选的位置同步、回收及样式。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/theme-runtime.js`、`overlays/effort-slider.js`、`settings.html` — 版本同步。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 标题移位、回收、切换与版本回归。
- `dist/obsidian-prism-lite-v1.5.2.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` → 26/26 通过，覆盖标题偏移更新、虚拟行回收和重新挂载、清理观察器，以及隔离服务生命周期。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过。
- `node`（临时 CDP 探针）→ 在 Antigravity 渲染器中用隔离侧栏复现旧版滚动错位。新版在首次渲染、切换、标题偏移更新、三档滚动和重新挂载时，筛选与加号的纵向偏差均为 0，横向间距保持 4 px。标题回收时隐藏筛选，原生按钮保留父节点。
- `node index.js --status` → 正式服务仍为 v1.5.1，附着 1 个页面。
- `python -B -`（调用标准打包器）→ 26 个文件，234976 字节。通过 CRC、清单、版本、路径和源码字节一致性校验。SHA-256 `1f2bdca62017211f4cc8b8eba18074cff47bc9701d0e3e8448d993bedce76347`。

## [v1.5.1] - 2026-11-23 10:06

### Summary

- 推理滑块点击跳档时，圆钮、填充层、流光及星尘遮罩共用同一段合成层过渡。主线程只写一次位置终值，并按实际动画位置更新刻度和光效。
- 松手提交档位和宿主确认复用当前过渡。快速反向点击从当前画面起步，开始拖动时切回直接跟手。既有的后台暂停开关同时控制这段过渡。

### Files Changed

- `overlays/effort-slider.js` — 点击过渡、宿主确认、反向点击、拖动接管和暂停恢复。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/theme-runtime.js`、`settings.html` — 版本同步。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 点击切档和版本回归。
- `DEVELOPMENT_SPEC.md` — 跳档过渡和宿主状态同步规范。
- `dist/obsidian-prism-lite-v1.5.1.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` → 26/26 通过。覆盖松手和宿主确认不重启过渡、反向从当前画面开始、暂停恢复、拖动跟手，以及隔离服务生命周期。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过。
- `node`（临时 CDP 探针）→ 本机 Antigravity 工作台处于隐藏状态。隔离样本在其真实渲染器中使用受控时间模拟 65 ms 档位提交间隔，比较 v1.5.0 与 v1.5.1 的低→高和高→低。圆钮位置属性写入次数分别由 16 和 15 降到 1，圆钮与填充边缘误差小于 0.001 px，梯度保持原位，两次点击各提交一次，随后拖动到 51% 即跟随到 51%。实时前台帧率未测。
- `node index.js --status` → 本机正式服务仍为 v1.5.0，附着 1 个页面。
- `python -B -`（调用标准打包器）→ 26 个文件，234661 字节。通过 CRC、清单、版本、路径和源码字节一致性校验。SHA-256 `bb5862fa376f038578784215075fe69a916392ba7818f118bf2bce2e942efc2a`。

## [v1.5.0] - 2026-11-23 09:54

### Summary

- 设置页在「显卡动效与光效调节」加入「窗口失焦时暂停动效」，默认关闭。开启时，主工作台失焦或最小化会保留画布最后一帧，暂停 CSS 动画、插件帧循环和侧栏滑动特效。重新聚焦后续播，聚焦但仍不可见时保持暂停。
- 首页波纹、会话极光和 Claude 点阵复用原画布和 Worker，动画时钟跳过后台停留时间。扫光保留剩余播放时间。短 CSS 过渡在后台直接应用当前状态，Agent 和正文继续更新。

### Files Changed

- `settings.html`、`lib/settings.js` — 开关、默认值和持久化。
- `overlays/theme-runtime.js`、`overlays/prism-theme.css` — 集中同步工作台焦点、可见性和 CSS 动画状态。
- `overlays/gemini-ripple.js`、`overlays/home-ripple-host.js`、`overlays/ripple-core.js` — 共享画布、Worker 与主线程降级的停帧和续播。
- `overlays/effort-slider.js`、`overlays/model-glyph-crystal.js`、`overlays/choreo-effects.js` — 模型面板帧循环、侧栏滑动和一次性动画的清理计时器。
- `package.json`、`agy-plugin.json`、`lib/bundle.js` — 版本同步。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 焦点和可见性、恢复后的动画时钟、设置与版本断言。
- `README.md`、`DEVELOPMENT_SPEC.md`、`dist/obsidian-prism-lite-v1.5.0.zip` — 功能说明、维护规则和本地安装包。

### Verification

- `node --test test/*.test.mjs` → 26/26 通过，覆盖停帧期间 Agent 状态更新、扫光剩余时长和隔离服务的启动、健康检查、重复启动、停止。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过。
- `node`（临时 CDP 探针）→ 在 Antigravity 渲染器的隔离样本中触发焦点和可见性事件。首页和 Claude 点阵在暂停期间的两次采样像素哈希一致，恢复后画面变化。两个真实 Worker 各收到一次暂停和一次恢复，首页画布身份保持。CSS 伪元素定格，恢复后继续播放。设置页的默认、点击切换和保存载荷通过模拟管理桥验证。
- `node index.js --status` → 本机正式服务仍运行 v1.4.5，附着 1 个页面。v1.5.0 的验证使用隔离样本。
- `python -B -`（调用标准打包器）→ 26 个文件，233485 字节。通过 CRC、清单、版本、路径和源码字节一致性校验。SHA-256 `1cbb4f0d241659c1b6e6b0e34d4d1ae8767cb9c6b66313f407ffb7383b9c8331`。

## [v1.4.5] - 2026-11-23 09:36

### Summary

- WebGPU 极光在绘制通道裁剪确定透明的行，保留原着色器、导数计算和边界余量。
- 固定纵向浮动滚动条的轨道和点击宽度，通过 `scaleX` 和透明度实现滑块加粗。
- 关闭模型菜单时停止 Claude 点阵排帧，缓存一组已就绪的 GPU Worker 和画布 8 秒。快速重开复用管线并重播原扫光。缓存失效时恢复降级路径，超时或卸载时回收资源。
- 波纹驱动复用高斯权重，静置期间跳过物理步进，WebGPU 只上传有变化的区段并清除上次覆盖的残影。首页持续以 60 FPS 为目标渲染。

### Files Changed

- `overlays/ripple-core.js` — 极光裁剪、波纹计算和局部上传。
- `overlays/prism-theme.css` — 滚动条固定尺寸与合成层过渡。
- `overlays/effort-slider.js` — Claude Worker 停帧、复用及回收。
- `package.json`、`agy-plugin.json`、`settings.html`、`lib/bundle.js`、`overlays/theme-runtime.js` — 版本同步。
- `test/overlays-behavior.test.mjs`、`test/service-lifecycle.test.mjs`、`test/settings-and-bundle.test.mjs` — 波场覆盖范围、缓存生命周期、降级及版本断言。
- `DEVELOPMENT_SPEC.md` — 补充片元裁剪、波场局部上传、固定命中区和限时复用要求。
- `dist/obsidian-prism-lite-v1.4.5.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` → 25/25 通过，包含模拟宿主上的服务单实例、健康检查和停止。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` → 全部通过。
- `node`（临时 CDP 探针）→ Antigravity 的 NVIDIA WebGPU 设备对 v1.4.4 和 v1.4.5 各画 4 组 480×240 极光，逐像素差异均为 0，无验证错误。临时滚动条样本中轨道和拇指宽度保持 9 px、4.5 px，悬停只过渡缩放与透明度。同一工作台内的 Claude 滑块样本关开两次入场共用 1 个真实 WebGPU Worker 和画布，最终释放 1 次。
- `node`（临时波纹回放）→ 146×51 与 200×73 网格各回放 240 帧，高度样本完全一致。按实际上传范围累计，上传字节分别由 7,118,376 降至 6,832,324，及由 13,957,600 降至 12,792,548。连续交互模拟的单帧 P95 分别为 1.27→1.20 ms 和 2.20→2.12 ms，属于 Node 算法基准。
- `node index.js --status` → 已安装服务仍为 v1.4.4，连接 1 个页面。v1.4.5 使用独立样本验证。
- `python -B -`（调用标准打包器）→ 26 个文件，231752 字节。通过 CRC、清单、版本、路径和源码字节一致性校验。SHA-256 `eeb0fdbe747e623c6a92e90ddda5b03f707ebbbd8cb2210aba5f503e5ed4f900`。

## [v1.4.4] - 2026-11-23 09:08

### Summary

- 修复「项目 / 对话」最后选择随 Antigravity 的回环端口变化而丢失的问题。守护进程将有效标签和选择时间保存在本机，重新连接时提供给工作台，并继续兼容原有浏览器存储。
- 「对话」标签现在可使用原生「显示选项 → 仅显示已归档」。保留原有 React 按钮、菜单和虚拟列表标题高度。只显示共享按钮，按当前标签分类会话，并在列表边界变化时作废旧项目行位置缓存。

### Files Changed

- `index.js`、`lib/service.js`、`lib/cdp.js`、`lib/bundle.js` — 侧栏本地持久化、主框架校验和启动恢复。
- `overlays/sidebar-switcher.js`、`overlays/prism-theme.css`、`overlays/theme-runtime.js` — 保留原生筛选按钮和分类逻辑。
- `README.md`、`settings.html`、`package.json`、`agy-plugin.json`、`overlays/effort-slider.js` — 说明与版本同步。
- `test/overlays-behavior.test.mjs`、`test/service-lifecycle.test.mjs`、`test/settings-and-bundle.test.mjs` — 恢复上次标签、归档入口、主框架桥接和版本断言。
- `dist/obsidian-prism-lite-v1.4.4.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` -> 23/23 通过。覆盖新页面恢复项目、切换后写入独立状态、跨端口读取、拒绝子框架写入、保留原生筛选按钮及服务生命周期。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` -> 全部语法检查通过。
- `node` -> 在原生 Antigravity 窗口临时应用共用筛选样式。点击命中原生筛选按钮，选中「仅显示已归档」后「对话」页显示 7 条独立归档会话。随后恢复原标签及筛选状态。原生 CDP 还确认单独注册绑定即可收到事件，并可在触发上下文校验主框架。
- `node index.js --status` -> 本机正式服务仍运行 v1.4.3。新版的跨启动恢复由本地回归测试覆盖。
- `python -B -` -> 标准打包生成 26 个文件，通过清单、CRC、路径和源码字节一致性校验。安装包 230445 字节，SHA-256 `f3e68139138e5a0a127e27d9a574c377b509d4a8988eb986a05ac9bd5dd56d45`。

## [v1.4.3] - 2026-11-23 08:48

### Summary

- 修复启动器冷启动时的注入竞态。CDP 已连接但同一回环 URL 还未渲染工作台时，短时等待 React 挂载，保留后续探测资格。
- 新文档预加载等待 body 与目标工作台就绪。预加载和即时注入共用相同配置下的一次挂载。挂载完成后才计入已连接窗口。停止服务时同时取消等待并清理已挂载效果。

### Files Changed

- `lib/workbench-ready.js` — 共用的工作台和文档就绪检查。
- `lib/cdp.js`、`lib/bundle.js` — 注入握手、预加载取消和重复挂载合并。
- `package.json`、`agy-plugin.json`、`settings.html`、`overlays/theme-runtime.js`、`overlays/effort-slider.js` — 同步版本至 v1.4.3。
- `test/service-lifecycle.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/overlays-behavior.test.mjs` — 同一 URL 延后就绪、等待 body、重复初始化、启动健康检查和版本断言。
- `DEVELOPMENT_SPEC.md` — 记录冷启动时目标识别、文档就绪与实际挂载分开验证的要求。
- `dist/obsidian-prism-lite-v1.4.3.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` -> 22/22 通过，覆盖同一 URL 晚挂载、body 晚到、待挂载取消、子框架排除、预加载合并与服务启动/健康检查/停止。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` -> 全部 JavaScript 语法通过。
- `node index.js --status` -> 本机正式服务仍为 v1.4.2，附着 1 个窗口。启动器与正式窗口的冷启动未进行完整端到端重启。
- `python -B -` -> 校验 ZIP 26 个文件、CRC、清单、路径、版本和源码字节一致，包含共享就绪模块。ZIP 228779 字节，SHA-256 `23656389ee56948b298e9bde42dde59a9b07e81dd5845429896c0faf23bfb759`。

## [v1.4.2] - 2026-11-23 00:32

### Summary

- 将 Agent 输出期间的极光垂直扩展参数从 0.24 调为 0.30。光带整体更高，原有起伏幅度、缓收节奏和静态高度保持。继续使用原单层画布与 30 FPS 上限。

### Files Changed

- `overlays/ripple-core.js` — 提高运行阶段光幕的垂直范围。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`settings.html`、`overlays/theme-runtime.js`、`overlays/effort-slider.js` — 同步版本。
- `test/overlays-behavior.test.mjs`、`test/service-lifecycle.test.mjs`、`test/settings-and-bundle.test.mjs` — 更新运行高度和版本断言。
- `dist/obsidian-prism-lite-v1.4.2.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` -> 20/20 通过，含活动高度、空闲定格、30 FPS 调度和服务健康检查、启动幂等与停止。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` -> 全部 JavaScript 语法通过。
- `node` -> Antigravity 隔离 WebGPU 渲染器与 v1.4.1 同时钟对照。活动光幕的像素透明度加权平均高度分别从深色 40.52 升至 43.83、浅色 40.62 升至 43.91 CSS px，空闲高度一致。
- `python -B -` -> 安装包 25 个文件，CRC、清单、路径和源码一致性校验通过。ZIP 大小 227383 字节，SHA-256 `b30813eccd554ec0fc2d5da3c8c4be63b11bfd7b441a3adb713031e2ba582c40`。

## [v1.4.1] - 2026-11-23 00:28

### Summary

- 加强 Agent 工作时的地平线极光。加快横向流动，提高有效亮度和折射强度，并让亮度和光幕高度错相起伏。保留同一块画布、同一个 Worker、30 FPS 会话帧率与原有采样分辨率。Agent 结束后仍缓收至静态。

### Files Changed

- `overlays/ripple-core.js` — 加强共用着色器的正式会话动效参数。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`settings.html`、`overlays/theme-runtime.js`、`overlays/effort-slider.js` — 同步版本。
- `test/overlays-behavior.test.mjs`、`test/service-lifecycle.test.mjs`、`test/settings-and-bundle.test.mjs` — 验证流动幅度、空闲值、30 FPS 限制及版本。
- `dist/obsidian-prism-lite-v1.4.1.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` -> 20/20 通过，含模拟帧率、极光起伏与定格、服务健康检查、启动幂等及停止。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` -> 语法检查通过。
- `node` -> 用 v1.4.0 包内源码为基线，在 Antigravity 隔离 WebGPU 渲染器里以相同尺寸和动画时钟比较 RGB 输出。每隔 200 ms 的采样差均值在深色主题从 0.80 提升到 2.35，浅色主题从 2.04 提升到 4.82。未向 Agent 发送实际请求。
- `python -B -` -> 安装包 25 个文件，CRC、清单、路径和源码一致性校验通过。ZIP 大小 227381 字节，SHA-256 `4613868ecd1ca84f39a219f907b397e656b1fddd2b413edbfbe0e96cec3a941b`。
- `node index.js --status` -> 本机正式服务仍运行 v1.4.0。

## [v1.4.0] - 2026-11-23 00:22

### Summary

- 用同一个宿主、Worker 和地平线渲染器接续首页和正式对话。首条消息开始生成后，原有辉光从首页接到正式对话底部。原生节点短暂共存时也只挂一组画布。
- 保留首页 60 FPS 目标。正式对话隐藏点阵并停止字形和波场绘制，只绘制底部 32% 的区域，横纵各按 0.6 倍采样。Agent 工作时以 30 FPS 为目标，结束后缓收并定格。文档不可见时停帧，Canvas 2D 降级保持静态。
- 加强主工作区原生圆角分隔。沿用原来的圆角和布局，使用 1 px 内描边与浅阴影。修改范围限定在目标插件目录。

### Files Changed

- `overlays/gemini-ripple.js`、`overlays/home-ripple-host.js`、`overlays/ripple-core.js`、`overlays/theme-runtime.js` — 场景选择、画布接续、统一 Agent 状态与 Worker 调度。
- `overlays/prism-theme.css` — 底部辉光层、点阵显隐和工作区围边。
- `lib/bundle.js`、`settings.html`、`README.md`、`DEVELOPMENT_SPEC.md` — 注入条件、设置说明与渲染要求。
- `package.json`、`agy-plugin.json`、`overlays/effort-slider.js` — 同步版本至 v1.4.0。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 共用渲染器、目标帧率、停帧和版本校验。
- `dist/obsidian-prism-lite-v1.4.0.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` -> 19/19 通过。120 Hz 模拟中，首页绘制 60 FPS，正式会话稳态 5 秒绘制 150 次辉光，点阵提交数保持不变。覆盖空闲定格、后台停帧、状态消息合并，以及服务健康检查、启动幂等和停止。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` -> 全部 JavaScript 语法检查通过。
- `node` -> 在 Antigravity 隔离 WebGPU 渲染器中模拟首页发送及会话切换。只构造一个 Worker。首页与正式对话使用同一画布，交接首个采样有辉光像素，点阵在正式对话隐藏，辉光运行时变化、空闲时连续两次像素哈希一致。800 × 520 CSS 像素的视口中，正式会话辉光画布为 480 × 100 像素。圆角仍为 12 px，实测 1 px 内描边和浅阴影生效。
- `node` -> 4300 段的合成流式更新和滚动测试。关闭/开启极光的帧间隔 P95 分别为 55.5/55.8 ms，文本更新加滚动 P95 分别为 40.6/40.4 ms。该压力样本本身帧间隔较长，结果仅用于对比额外开销。未发送真实 Agent 请求。
- `python -B -` -> 调用标准打包脚本生成 v1.4.0。校验 25 个文件、CRC、清单、路径和源码字节一致。ZIP 大小 227266 字节，SHA-256 `763aac11ac8374a3f9271f44b764181ff1d8d4e67f7dc6005e215cc7bc03299e`。
- `node index.js --status` -> 当前正式运行的本机服务为 v1.3.8，保持 1 个页面连接。

## [v1.3.8] - 2026-11-22 23:45

### Summary

- 对照上游 Obsidian Prism \`5dac53b\` 的原生首页挂载与渲染器停放逻辑。取消新建对话按钮上的 Worker 捕获处理和画布入场淡入。DOM 挂载时直接挂回原正式画布。会话视口可用于空闲时预绘，切出首页时保留一组画布并停止持续绘制。首页仍以 60 FPS 为目标运行，禁用和卸载时释放资源。
- 修复「对话 → 项目」时前四行闪烁。虚拟列表临时回收靠前项目行时，用原位且不可交互的行副本接续，真实行返回后立即移除副本。
- 更新开发规范、README 和设置说明，明确点击、画布生命周期与虚拟列表双向逐帧验证要求。

### Files Changed

- \`overlays/home-ripple-host.js\`、\`overlays/ripple-core.js\`、\`overlays/gemini-ripple.js\`、\`overlays/theme-runtime.js\`、\`overlays/prism-theme.css\` — 首页真实画布的预绘、复用与停放。
- \`overlays/sidebar-switcher.js\`、\`overlays/prism-theme.css\` — 补足虚拟列表临时缺失的项目行。
- \`DEVELOPMENT_SPEC.md\`、\`README.md\`、\`settings.html\` — 更新首页与项目列表渲染约束。
- \`package.json\`、\`agy-plugin.json\`、\`lib/bundle.js\`、\`overlays/effort-slider.js\` — 同步版本至 v1.3.8。
- \`test/overlays-behavior.test.mjs\`、\`test/service-lifecycle.test.mjs\`、\`test/settings-and-bundle.test.mjs\` — 更新项目缺行、首页帧与生命周期验证。
- \`dist/obsidian-prism-lite-v1.3.8.zip\` — 本地安装包。

### Verification

- \`node --test test/*.test.mjs\` -> 19/19 通过，含隔离服务健康检查、重复启动与停止，项目行接管、Worker 首帧、60 FPS 调度、停放和复用。
- \`Get-ChildItem -Path index.js,lib\\*.js,overlays\\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }\` -> 语法检查通过。
- \`node\` -> 在原生 Antigravity 窗口临时加载候选代码。一次快速来回导航样本中，点击处理 8.7 ms，约 337 ms 后采到原生首页。首页首帧两块画布均有真实像素，复用原画布且接下来四帧均保持两层可读。「对话 → 项目」开始时复现原生索引 1–4 缺失，副本从同步采样起可见并在后续原生提交时移除。前八行连续 11 个样本中位置偏差均为 0 px。
- \`node\` -> 在 Antigravity 隔离 renderer 验证会话视口预绘，以及首页尺寸不同的返回过程。只创建一个 Worker，首页挂载首帧和后续尺寸更新样本均有两层像素。最后一组独立的隐藏预绘样本用时 115 ms，其他样本耗时有波动。原生界面恢复至 v1.3.7。
- \`python -B -\` -> 调用标准打包脚本在隔离目录生成 v1.3.8。校验 25 个文件、CRC、清单、路径和源码字节一致。ZIP 大小 226134 字节，SHA-256 \`817d1f5181bfa84120971593256e262e37779861ecb0f1da28966d48a5ca58c9\`。
- \`node index.js --status\` -> 正式本机服务仍为 v1.3.7，保持 1 个页面连接。

## [v1.3.7] - 2026-11-22 23:27

### Summary

- 修复新建对话的白帧。宿主首页外层和内容层原先各播放 200 ms 淡入，首帧可能同时透明。限定在 Prism 首页内移除两层淡入，首页正文挂载即显示。
- 在悬停、按下或键盘激活新建对话按钮时预热实际 WebGPU Worker。进入首页时复用该 Worker，未进入时在 1.8 秒释放。正式画布保留 60 FPS 播放，入场使用 180 ms 的共同渐入。
- 修复「对话 → 项目」的反向闪帧。项目行折叠时的原生位置可能重合，部分行还会暂时离开 DOM。进入项目时复用稳定坐标，首次进入则按真实行高排版并等连续项目行到齐。确认原生坐标与行高一致后交回虚拟列表。
- 补充开发规范中首帧与虚拟列表双向验收要求。

### Files Changed

- `overlays/home-ripple-host.js`、`overlays/ripple-core.js`、`overlays/gemini-ripple.js`、`overlays/theme-runtime.js` — 新建对话意图检测、Worker 预热与取消、生命周期和版本同步。
- `overlays/sidebar-switcher.js`、`overlays/prism-theme.css` — 项目反向切换的临时排版和坐标接管，以及首页白帧与画布渐入。
- `DEVELOPMENT_SPEC.md` — 增加首页挂载可见、短时预热和双向虚拟列表画面验证规则。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/effort-slider.js`、`settings.html` — 同步版本至 v1.3.7。
- `test/overlays-behavior.test.mjs`、`test/service-lifecycle.test.mjs`、`test/settings-and-bundle.test.mjs` — 增加预热复用、超时取消、项目接管和连续播放检查。
- `dist/obsidian-prism-lite-v1.3.7.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` -> 19/19 通过，含隔离服务启动、健康检查、幂等与停止，以及 Worker 预热和项目跨帧接管验证。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` -> 全部 JavaScript 通过语法检查。
- `node` -> 在正式 Antigravity 窗口采样旧版。新建对话后的已挂载页面在 132 ms 和 315 ms 样本中外层和内层透明度都为 0。临时添加范围限定的 CSS 后，两层从首个挂载采样帧起透明度均为 1。旧版「对话 → 项目」首两帧发现 10 处和 4 处行重叠，临时正常流排版试验采样中重叠为 0。实验规则已移除，初始标签和滚动位置已恢复。
- `node` -> 在 Antigravity 临时隔离 renderer 验证新版完整代码。首页两层从首帧可见，复用唯一预热 Worker，隔离样本中真实画布在挂载后 34 ms 就绪，180 ms 过渡取得中间透明度 0.89。复现项目行折叠和索引 1 到 4 暂时缺失的过程，15 行恢复后坐标全部一致，索引 5 在原生重排前仍处于 149 px。「项目 → 对话」起点仍是 0 px。测试结束删除临时页面。正式守护进程仍运行 v1.3.6。
- `python -B -` -> 调用标准包脚本的 `main()` 在临时目录构建，通过 `verify_zip()` 校验 25 个文件、版本、CRC、路径及源码一致性。ZIP 大小 226484 字节，SHA-256 `10b02a25f96994bb6c2e4c7ed5de8819c006a425c9c15d00d3e834cc70eb11bb`。保留旧版安装包。

## [v1.3.6] - 2026-11-22 23:11

### Summary

- 移除首页的 CSS 占位辉光和字母纹理。正式辉光和点阵实际绘制首帧后，由两块画布的共同容器执行一次 360 ms 透明度渐入，避免预览切换时的字形、密度和色彩跳变。
- 首页共用 60 FPS 目标帧调度器，避免按上一帧的最短间隔取整导致高刷掉帧。移除首页静止、波纹衰减、失焦和可见性变化触发的自动停帧及重建。离开首页、首轮出现正式回复或关闭插件仍会回收 Worker 和画布。
- 在开发规范中记录模型菜单首帧争用、全局 DOM 扫描、虚拟列表闪帧、长会话流式处理、滑块重绘与节流、首页首帧和 Worker 时间源的问题，以及相应的实现和验证要求。
- 同步 README、设置页描述和版本号。

### Files Changed

- `overlays/ripple-core.js`、`overlays/home-ripple-host.js` — 共享首页帧调度、合并两层首帧就绪状态、简化首页生命周期。
- `overlays/gemini-ripple.js`、`overlays/theme-runtime.js`、`overlays/prism-theme.css` — 移除占位图层和相关状态，使用正式画布共同渐入。
- `DEVELOPMENT_SPEC.md`、`README.md`、`settings.html` — 记录场景调度、回归案例、验证办法和首页持续播放行为。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`overlays/effort-slider.js` — 同步版本至 v1.3.6。
- `test/overlays-behavior.test.mjs`、`test/service-lifecycle.test.mjs`、`test/settings-and-bundle.test.mjs` — 验证两层首帧共同揭示、60/120/144/240 Hz 帧调度、静置持续绘制、资源释放和一致版本。
- `dist/obsidian-prism-lite-v1.3.6.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` -> 19/19 通过。四种模拟刷新率的 5 秒测试均绘制 300 帧，长帧后没有集中补绘。首页 Worker 连续静置 5 秒仍绘制两层，退出时取消回调。隔离服务完成启动、幂等、健康检查及停止测试。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` -> 全部 JavaScript 通过语法检查。
- `node` -> Antigravity CDP 临时隔离页面验证两层实际由 WebGPU Worker 绘制。一次渐入时长 360 ms，采样透明度由 0 经 0.62 到 1。模拟窗口失焦后四个静置采样区间为 59.7、60.1、60.1、60.1 FPS，离开时终止一次 Worker 并移除画布。测试结束后删除临时页面，未替换正式窗口的插件。
- `python -B -` -> 调用标准包脚本的 `main()` 在临时目录构建，并通过 `verify_zip()` 校验 25 个文件、版本、CRC、路径及源码一致性。ZIP 大小 224699 字节，SHA-256 `fe4808db34b5989bb3fd2720a1ecc38dcd3b3f04b9ef15ccca84ee0d64dfcb19`。保留旧版安装包。

## [v1.3.5] - 2026-11-22 22:56

### Summary

- 恢复打开模型菜单后推理条的持续星尘与扫光，手离开鼠标后照常播放。保留固定渐变与合成层位移，只有可见星尘运行动画。Claude 入场后以 Worker 30 Hz 或主线程 GPU 24 Hz 继续点阵动效，2D 降级采用合成层扫光，失焦时暂停。
- 文件修改栏扫光恢复为 1600 ms，继续在原生会话首帧之后启动。取消 340 ms 固定等待。
- 新建对话首屏同步展示静态辉光与字母纹理，各自等动画画布完成首帧再淡出。新首页只检查本身所属的会话，不受并存的旧回复影响。
- 「项目 / 对话」切换时以分组标题抵消虚拟列表旧偏移，原生重排完成后释放偏移。移除列表整体透明度动画，同一 DOM 提交内分类新增与回收行。
- 额外性能优化包括星尘节点按需创建、首页 Worker 源码复用、GPU 初始化期间跳过空帧，以及统一 Worker 内部时钟。

### Files Changed

- `overlays/effort-slider.js` — 恢复持续动效，限定稳态渲染频率，推迟创建星尘节点。
- `overlays/gemini-ripple.js`、`overlays/home-ripple-host.js`、`overlays/ripple-core.js` — 新首页和旧会话隔离，首帧接管协议，Worker 初始化与绘制优化。
- `overlays/sidebar-switcher.js`、`overlays/theme-runtime.js` — 切换时校正旧偏移，按列表作用域处理原生节点回收。
- `overlays/choreo-effects.js`、`overlays/prism-theme.css` — 恢复文件修改栏扫光时长，加入首页首屏纹理与辉光样式和侧栏防闪保护。
- `package.json`、`agy-plugin.json`、`lib/bundle.js`、`settings.html` — 同步至 v1.3.5。
- `test/overlays-behavior.test.mjs`、`test/settings-and-bundle.test.mjs`、`test/service-lifecycle.test.mjs` — 更新动态星尘、画布接管、虚拟列表回收与版本回归断言。
- `dist/obsidian-prism-lite-v1.3.5.zip` — 本地安装包。

### Verification

- `node --test test/*.test.mjs` -> 17/17 通过，含独立 CDP 夹具下的守护进程启动、幂等、健康接口和停止验证，以及 144 Hz 入场与 30 Hz 稳态的 Worker 模拟。
- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` -> 全部 JavaScript 通过语法检查。
- `node` -> 通过当前 Antigravity CDP 的临时隔离 iframe 验证实际渲染。首页在 Worker 初始化前显示两层预览，WebGPU 两层首帧在该次运行 82 ms 后报告完成。旧偏移 454 → 200 → 0 px 的三个采样点中，标题相对滚动区均为 0 px，回收行没有显示。22 颗星尘和扫光在无指针输入时持续播放并在模拟失焦时暂停，Claude 扫光结束后两次像素采样仍有变化，文件栏扫光计算时长为 1.6 s。测试退出时移除临时 iframe，当前正式页面没有替换插件。
- `python -B -` -> 调用标准包脚本的 `main()` 在临时目录构建，`verify_zip()` 校验 25 个文件、版本、CRC、路径和源文件一致性。ZIP 大小 232546 字节，SHA-256 `3e0b17b54dd0a6f30712289393e3cb4428d9fd71b0f6297d07ccf2f288e1b39e`。保留先前版本安装包。

## [v1.3.4] - 2026-11-22 22:32

### Summary

- 模型菜单先绘制原生界面，再合并执行滑块与图标增强。移除「查看用量」的 300 ms 悬停拦截，交由宿主处理。
- 侧栏滚动复用当前列表并按帧合并，只有行或分组变化时更新显隐。搜索仅在进入或退出搜索时更新显隐，卸载时解绑监听。选中行未变时跳过几何读取。
- 推理条使用固定渐变与合成层裁切，拖动合并同一帧的输入，长帧按小步推进弹簧。Claude 画布跟随刷新节奏，扫光结束后保留静帧。星尘在静止或失焦时暂停。
- 流式文本只为新增回复块触发动画，代码折叠按变化的代码块增量同步。文件修改栏扫光改为原生界面绘制后触发，时长 600 ms。
- 首页波纹延后尺寸读取，合并指针消息，调整窗口时复用同网格的渲染器并合并回退路径的重建。离开首页或首轮结束时释放 Worker 与画布。

### Files Changed

- `overlays/effort-slider.js` — 延后模型菜单增强，合并子菜单查询和拖动更新，固定填充渐变，并在扫光完成后停帧。
- `overlays/sidebar-switcher.js`、`overlays/choreo-effects.js` — 合并侧栏处理，避免重复测量，修复卸载清理，调整文件卡和回复块动效调度。
- `overlays/theme-runtime.js`、`overlays/codeblock-fold.js` — 分离侧栏结构与选中变化，缩小流式动画与折叠检查范围。
- `overlays/home-ripple-host.js`、`overlays/gemini-ripple.js` — 延后首页布局与指针采样，合并回退路径尺寸更新，离开时销毁渲染器。
- `overlays/prism-theme.css` — 去掉列表先透明再淡入的规则，将文件修改栏扫光缩短至 600 ms。
- `agy-plugin.json`、`package.json`、`settings.html`、`lib/bundle.js` — 同步版本至 1.3.4。
- `test/overlays-behavior.test.mjs`、`test/service-lifecycle.test.mjs`、`test/settings-and-bundle.test.mjs` — 更新回归断言，增加菜单首帧、144 Hz 停帧、侧栏几何、代码块增量和首页 Worker 验证，并隔离服务测试的 CDP 端点。
- `dist/obsidian-prism-lite-v1.3.4.zip` — 本地安装包。

### Verification

- `Get-ChildItem -Path index.js,lib\*.js,overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }` -> 全部 JavaScript 文件语法检查通过。
- `node --test test/*.test.mjs` -> 17/17 通过。模拟 144 Hz 时 Claude 扫光完成后不再排帧，同一选中行的 60 次后续同步产生 0 次几何读取，首页 50 个连续指针事件合并为 1 条 Worker 更新。独立 CDP 测试夹具验证了 `/health` 在 1.2 s 内响应、重复启动幂等、`--stop` 后退出并清理状态文件，守护进程 stderr 为空。
- `python -B -` -> 通过标准包脚本的 `main()` 在临时目录构建，再运行 `verify_zip()`。25 个文件，225716 字节，SHA-256 `d73ae45492f7af6e9379341ffdd9a845ab0b4a90ec5038337da5938e00eaeac3`。清单、包版本、ZIP CRC、路径和源码一致性检查通过。v1.3.3 ZIP 字节保持一致。
- 当前 Antigravity 窗口未热注入此次版本。上述交互验证来自本地模拟，真实窗口耗时与 GPU 表现待实机验证。

## [v1.3.3] - 2026-11-22 22:07

### Summary
- 修复打开模型选择界面反应慢并还原 Antigravity 原生弹出动画路径：
  1. 移除打开模型菜单期间在 `<html>`（`document.documentElement`）上切换 `data-ces-slider-ready` 与 `data-ag-cs-model-menu` 引起的整页样式重算（实测两项根属性切换分别耗时 `46.7ms` 与 `21.1ms`），改由 `effort-slider.js` 在面板/子菜单节点直接维护轻量属性标记并从 `SLIDER_CSS` 与 `prism-theme.css` 移除 `html[...]` 门控。
  2. 移除 `SLIDER_CSS` 中全部 `:has(...)` 全局选择器（改为显式标记 `[data-ces-eff-row="1"]`、`[data-ces-orch-tail="1"]`、`[data-ces-hide-effort-sub="1"]` 并在关闭时清理），用轻量的 `_isElemQuickVisible()` 替代触发同步重排的 `el.checkVisibility()`，删除 `_mntSec()` 中多余的 `win.dispatchEvent(new Event("resize"))`，并移除 `applyVisualPct()` 挂载期同步 `_measureTrackBox(false)` 强排（交由 `ResizeObserver` 异步测量，默认 `trackW = 292`），同时在 `effort-slider.js` `MutationObserver` 中通过 `_allNodesOwned()` 过滤插件自有图标节点以避免与 `theme-runtime.js` 相互二次唤醒。
  3. 优化 `model-glyph-crystal.js`：`syncPanelRowGlyphs` 与 `syncModelGlyphOnButton` 复用 `cloneCachedSvgElement` `<template>` 克隆缓存；仅当当前激活模型为 Orchestrator 时才按需创建 `[data-testid="orchestrator-effort-bar"]` 与其 `<canvas>`。
  4. 还原原生打开动画路径：在 `prism-theme.css` 中移除 `[data-testid="orchestrator-effort-bar"]` 独立淡入动画与 `model-selector-trigger` 的 `:active { transform: scale(...) }` 缩放按压抖动，完整保留原生 `.agy-overlay.animate-slideIn`（`opacity, transform` 150ms）顺滑入场。
- 修复高思考等级模型切换至低思考等级模型时下方推理等级滑条后退动画卡顿/瞬移问题：
  1. 调整 `effort-slider.js` 中 `MOTION_FAST` 阻尼/速度参数（`maxSpeed: 5.2, accel: 64, decel: 44`）并在 `stepFrame(ts)` 中将单帧步长 `dt` 钳制至 `[0.004s, 0.022s]`，防止 React 提交卡顿后的首帧直接跨越整条轨道。
  2. 在 `_syncHeadTrig()` 中以 `_lastVisualChangeKey` 对 `opts.onVisualChange` 去重，避免滑条每帧驱动整面板 `_syncAgDom()` 扫描与重算。
  3. 将 `applyVisualPct()` 与初始化 `.ces-star` 显隐切换由 `style.display` 改为仅走合成层的 `style.opacity`；为 `.ces-ag-section`、行、标题、数值显示与 Orchestrator 轨道栏补全 `translate="no"` / `data-ag-no-i18n` / `data-antigravity-zh-skip` / `data-ag-owned="1"`，防止动画期间反复改写节点或额外触发翻译重扫。
- 同步全部版本载体至 `1.3.3`，新增 `v1.3.3` 单元测试与高→低切换平滑滑动仿真测试，并打包 `dist/obsidian-prism-lite-v1.3.3.zip`。

### Files Changed
- `overlays/effort-slider.js` — 移除 `:has(...)`、`checkVisibility()`、`dispatchEvent("resize")`、`html[data-ces-slider-ready]` 与初始化同步 `_measureTrackBox`；`MOTION_FAST` 调优与 `stepFrame` `dt` 钳制；`_lastVisualChangeKey` 回调去重；`.ces-star` 改为 `opacity` 显隐；`MutationObserver` 增加 `_allNodesOwned` 防回响过滤与 i18n/owned 标记；内部版本号同步 `v1.3.3`。
- `overlays/model-glyph-crystal.js` — 移除 `html[data-ag-cs-model-menu]` 根属性切换；`syncPanelRowGlyphs` 与 `syncModelGlyphOnButton` 改用 `cloneCachedSvgElement` 缓存克隆；`orchestrator-effort-bar` 改为仅在 Orchestrator 模型下按需创建。
- `overlays/prism-theme.css` — 移除 `[data-testid="orchestrator-effort-bar"]` 独立入场动画、移除 `model-selector-trigger` `:active` 缩小动画与死选择器 `html[data-ag-cs-model-menu="1"]`。
- `package.json`, `agy-plugin.json`, `lib/bundle.js`, `overlays/theme-runtime.js`, `settings.html` — 同步版本号为 `1.3.3`。
- `test/overlays-behavior.test.mjs`, `test/settings-and-bundle.test.mjs`, `test/service-lifecycle.test.mjs` — 同步 `1.3.3` 版本断言并新增 `v1.3.3` 模型菜单打开优化与 High→Low 滑条平滑退档回归测试。

### Verification
- `Get-ChildItem -Path index.js, lib\*.js, overlays\*.js | ForEach-Object { node --check $_.FullName }` -> 全部 `.js` 语法检查通过（exit code `0`）。
- `node --test test/*.test.mjs` -> `12/12 passed`（`fail 0`, `skipped 0`，含新增 `v1.3.3 model-selector fast native open & smooth High-to-Low effort slider glide` 与全部生命周期/打包/动效测试）。
- `python scripts/package.py` + `ZIP_VERIFY` -> `[OK] obsidian-prism-lite-v1.3.3.zip | v1.3.3 | files=25 | size=223814 | sha256=3650a454f003f627c139f6468a6769eaeeb3d8af4c707bc689c0b952ec30ed9e`（`bad=[]`，根目录含 `schemaVersion: 1`、`version: "1.3.3"`、`hasSettings: true` 的 `agy-plugin.json` 与 `settings.html`）。
- CDP 实机验证（Antigravity `port 13046`）：
  - 模型选择菜单打开：`RecalcStyle` 由优化前 `~382–457ms`（高负载下曾达 `1.12s`）降至 `210–229ms`（`PLUGIN_2/3`），`LayoutDuration` 降至 `2.7–3.1ms`，`ScriptDuration` 降至 `63.7–65.0ms`，保留原生 `.agy-overlay` `.animate-slideIn`（`opacity, transform` 150ms）过渡，根元素无 `data-ag-cs-model-menu` / `data-ces-slider-ready` 属性切换。
  - 高思考等级切至低思考等级（`Gemini 4 Hydrogen Extra High` -> `Gemini 4 Neon Low`）：滑条位置按 `1.00000 -> 0.96902 -> 0.90707 -> 0.81414 -> 0.69974 -> 0.58534 -> 0.47094 -> 0.37682 -> 0.28218 -> 0.22571 -> 0.14431 -> 0.09156 -> 0.04908 -> 0.00000` 连续 14 帧平滑减速回落，无单帧瞬移跳跃。

## [v1.3.2] - 2026-11-22 19:41

### Summary
- 修复「项目」标签页下切换会话时侧栏选中滑块（`.ag-cs-sidebar-glide-pill`）没有滑动动画的问题：
  - 实机 CDP 追踪定位到原因：`sidebar-switcher.js` 在 `applyVisibility()` 中遍历 `listInner.children` 时，把追加在列表末尾且无 `data-index` 的 `.ag-cs-sidebar-glide-pill` 误归类为 `conversations` 组并在「项目」页下附加上 `data-ag-lite-sb-hidden="1"`（`display: none`），导致滑块刚挂载即在下一帧被隐藏。
  - 在 `sidebar-switcher.js` 中新增 `isDecorationNode()` 跳过 `.ag-cs-sidebar-glide-pill` 及插件自有装饰节点，并在 `choreo-effects.js` 的 `measureSidebarGlide()` / `applySidebarGlide()` 中忽略隐藏分支内的选中行与跨标签切换时的误跳变。
- 移除从「新建对话（首页）」切换到其他会话以及在「新建对话」首次点击发送后的圆形扩散彩虹动画：
  - 移除 `choreo-effects.js` 中首页切出时的 `triggerLiftoff()` / `.ag-cs-liftoff-veil` / `.ag-cs-liftoff-ring` / `data-ag-cs-liftoff-bubble` 与对应 `prism-theme.css` 样式及关键帧。
  - 移除 `theme-runtime.js` 中在 `.agy-home` 点击 `[data-testid="send-button"]` 时触发点阵圆形彩虹爆发的 `onModelTriggerPress`（`triggerLiftoffBurst`）监听。
- 调慢「文件修改栏（`[data-testid="changed-files-card"]`）」彩虹扫光动画并延迟至会话切换渲染完成后再播放：
  - 将 `prism-theme.css` 中 `[data-ag-cs-caustic="1"]::after` 的 `ag-c-sw` 动画时长由 `760ms` 放慢至 `1600ms`（并同步调整 `CAUSTIC_DURATION_MS = 1650`）。
  - 在 `choreo-effects.js` 中新增 `scheduleCausticAfterSwitch()` 与 `cancelPendingCaustic()`：切换或进入会话时先取消未完成的扫光与早期 `MutationObserver` 触发，等待约 `340ms` 及双 `requestAnimationFrame` 待新会话界面稳定渲染后再触发扫光。
- 同步版本号至 `1.3.2`，新增 `v1.3.2` 单元测试与维护日志，并重新打包 `dist/obsidian-prism-lite-v1.3.2.zip`。

### Files Changed
- `overlays/sidebar-switcher.js` — 新增 `isDecorationNode()`，过滤 `.ag-cs-sidebar-glide-pill` 等装饰节点，避免在「项目」标签页被误隐藏。
- `overlays/choreo-effects.js` — 过滤隐藏侧栏行与跨标签误滑、移除 `triggerLiftoff` 相关圆形扩散彩虹动画、新增 `scheduleCausticAfterSwitch` 延迟扫光与 `1650ms` 持续时间管理。
- `overlays/theme-runtime.js` — 移除首页首次发送按钮触发 `triggerLiftoffBurst` 的 `pointerdown` 监听并清理残留类名判断，版本号更新为 `1.3.2`。
- `overlays/prism-theme.css` — 移除 `.ag-cs-liftoff-veil` / `.ag-cs-liftoff-ring` / `[data-ag-cs-liftoff-bubble]` 规则与关键帧，将 `ag-c-sw` 扫光动画放慢至 `1600ms`。
- `package.json`, `agy-plugin.json`, `lib/bundle.js`, `overlays/effort-slider.js`, `settings.html` — 同步版本号为 `1.3.2`。
- `test/overlays-behavior.test.mjs`, `test/settings-and-bundle.test.mjs`, `test/service-lifecycle.test.mjs` — 同步 `1.3.2` 版本断言并新增 `v1.3.2` 回归单元测试。

### Verification
- `Get-ChildItem -Path index.js, lib\*.js, overlays\*.js | ForEach-Object { node --check $_.FullName }` -> `JS_SYNTAX_OK`（exit code `0`）。
- `node --test test/*.test.mjs` -> `11/11 passed`（含新增 `v1.3.2` 项目标签页滑块、移除升空彩虹环及延迟放慢文件修改栏扫光回归测试与服务生命周期测试）。
- `python scripts/package.py` + `ZIP_VERIFY` -> `[OK] obsidian-prism-lite-v1.3.2.zip | v1.3.2 | files=25 | size=223203`（`manifest_ver=1.3.2`、`pkg_ver=1.3.2`、`hasSettings=True`、`settingsHtml=True`、`bad_paths=[]`）。
- CDP 实机验证（Antigravity `https://127.0.0.1:13048/c/a4faf825-5a32-4297-a272-285eb2411999`, port `13046`）：热注入 `v1.3.2` 后切换「项目」标签页下会话，滑块 `hid=null`、`disp=block` 并逐帧平滑滑动（`rectTop: 312.1 -> 326.6 -> 333.2 -> 337.8 -> 341.8 -> 343.3 -> 344.2 -> 344.9 -> ...`）；切换至带 `[data-testid="changed-files-card-header"]` 的会话时，`data-ag-cs-caustic="1"` 在点击约 `540.6ms`（界面切换稳定后）才触发且动画时长为 `1.6s`；首页切换与发送无圆形扩散彩虹节点。

## [v1.3.1] - 2026-11-22 18:56

### Summary
- 定位并修复切换会话卡顿与响应变慢问题：
  1. 移除 `theme-runtime.js` 在 `MutationObserver` 内同步调用 `choreoCtl.syncSidebarGlideNow()` 的行为，避免 React 提交期间强制全页样式与布局重算（实测 `measureSidebarGlide` CPU 采样从 `418` 降至Top 20 清零）；新增 `allDirtySet()` 饱和早停、属性变更先判 `data-testid`、未聚焦编辑器跳过 `smoothCaretCtl` 测量，以及 `syncSidecarIframes` 同主题变量缓存。
  2. 将 `theme-runtime.js` `runSync()` 重构为严格「Phase 1 纯读取（`smoothCaretCtl.measureSnapshot` + `choreoCtl.measure`）→ Phase 2 纯写入（属性、容器标记、`choreoCtl.apply`）」，并在 `choreo-effects.js` 中当选中会话未变化时跳过 `getBoundingClientRect()`；同时移除 `smooth-caret.js` 在写入 DOM 后立刻调用 `caret.getAnimations()` 触发整页样式刷新的逻辑。
  3. 精简 `prism-theme.css` 高开销选择器与规则：移除 `:has([data-sheet-inset])`（改由运行时显式同步 `data-ag-cs-sheet-inset="1"`）及侧栏行内 `div:has(> button + button)`，移除导致额外布局循环的折叠/消息项 `content-visibility: auto`，剔除冗余的 `>body:is(.theme-light,.light-theme,.light)` 重复选择器，并将 Markdown 高频 `color-mix()` 预置为 Obsidian / Warm 根色板变量；同时在 `effort-slider.js` 的 `_noiseSel` 中排除回复正文与侧栏会话行，减少无关扫描。
- 定位并修复侧栏切换会话滑块（`.ag-cs-sidebar-glide-pill`）滑动效果消失的问题：`choreo-effects.js` 在挂载滑块时立即设置初始 `transform` 锚定上一会话位置，改在 `requestAnimationFrame` 后启动 `pill.animate` 并以 `anim.ready` 锚定清理计时器（另设 `900ms` 兜底），避免动画时间轴在长任务尚未提交首帧前提前过期。
- 同步版本号至 `1.3.1`，补充回归单元测试并重新构建 `dist/obsidian-prism-lite-v1.3.1.zip`。

### Files Changed
- `overlays/theme-runtime.js` — 移除 `MutationObserver` 同步 `syncSidebarGlideNow()` 调用，实现 `runSync` 读写分离与 `lastSidecarVars` 缓存，增加 `allDirtySet()` 早停及 `data-ag-cs-sheet-inset` 同步，版本号更新为 `1.3.1`。
- `overlays/choreo-effects.js` — 拆出 `measure` / `apply` 接口，同一会话重复触发跳过 `getBoundingClientRect()`，使用 `lastSbRowRef` 修正滚动后起点，并以 `rAF` + `anim.ready` 稳定触发 `.ag-cs-sidebar-glide-pill` 合成层滑动。
- `overlays/smooth-caret.js` — 移除写入后同步调用 `caret.getAnimations()` 的强制样式刷新，改用短暂 `data-ag-cs-caret-typing` 重置闪烁相位。
- `overlays/prism-theme.css` — 移除热路径 `:has(...)`、引发额外布局的 `content-visibility: auto`、`>body:is(.theme-light,...)` 重复分支，并预置 Markdown/折叠区根色板变量替代高频运行时 `color-mix()`。
- `overlays/effort-slider.js` — `_noiseSel` 增加 `[data-testid="planner-response-text"]`、`[data-testid="agent-response"]`、`[data-testid="conversation-row-sidebar"]` 过滤，版本号更新为 `1.3.1`。
- `package.json`, `agy-plugin.json`, `lib/bundle.js`, `settings.html` — 同步版本号至 `1.3.1`。
- `test/overlays-behavior.test.mjs`, `test/settings-and-bundle.test.mjs`, `test/service-lifecycle.test.mjs` — 同步 `1.3.1` 版本断言并新增切换会话低开销、滑块 `rAF` + `anim.ready` 及 CSS 防回流不变量测试。

### Verification
- `Get-ChildItem -Path index.js, lib\*.js, overlays\*.js | ForEach-Object { node --check $_.FullName }` -> 全部 JS 文件语法检查通过（exit code `0`）。
- `node --test test/*.test.mjs` -> `10/10 passed`（含新增 `v1.3.1` 切换会话与滑块回归测试、`/health` 与 `--daemon`/`--stop` 生命周期测试）。
- `python scripts/package.py` + `ZIP_VERIFY` -> 生成并校验 `dist/obsidian-prism-lite-v1.3.1.zip`（25 个文件、`agy-plugin.json`/`package.json` 均为 `1.3.1`、含 `settings.html`、零 Zip-Slip 风险）。
- CDP 实机验证（Antigravity `https://127.0.0.1:3148/...`, port `3141`）：重新注入最新 bundle 后切换会话，观测到 `.ag-cs-sidebar-glide-pill` 在 `rAF` 逐帧采样中完整执行 `matrix(1,0,0,1,0,-31) -> -19.08 -> -13.05 -> -7.07 -> -3.64 -> -2.30 -> -1.10 -> -0.48 -> -0.12 -> 移除`，`measureSidebarGlide` 与 `getAnimations` 在 CPU Profile Top 20 中归零。

## [v1.3.0] - 2026-11-22 18:04

### Summary
- 制定并落地《Obsidian Prism Lite 动画与渲染开发规范》（`DEVELOPMENT_SPEC.md`），明确四大强制工程原则：**WebGPU 优先（WGSL + WebGL2 兜底）**、**`OffscreenCanvas` + 内联 `Blob` Worker 离屏多线程渲染**、**UI 动效仅限合成层（`transform` / `opacity`，禁布局回流、`steps(...)`、`@property` 旋转渐变与全页 `backdrop-filter`）**，以及**按需 `0fps` 休眠与显存即时回收**。
- 将首页点阵涟漪与地平线光晕（`ripple-core.js` / `home-ripple-host.js` / `gemini-ripple.js`）以及模型推理深度滑块 Claude 点阵光效（`effort-slider.js`）升级为 **WebGPU 优先 -> WebGL2 兜底** 并支持 **`OffscreenCanvas` + 内联 `Blob` Worker** 离屏渲染（含主线程安全降级、`0fps` 休眠与完整 GPU/Worker 显存回收）。
- 全面消除 UI 合成层与主线程卡顿：`effort-slider.js` 改用 `scaleX` / `translate3d` 纯合成层轨道与预模糊静态光晕并移除 `offsetWidth` 同步回流及无关 DOM/Fiber 扫描；`prism-theme.css` 移除 `steps(...)`、`@property --_fa` 旋转渐变重绘与多处 `backdrop-filter: blur(16px)`；`theme-runtime.js`、`choreo-effects.js`、`smooth-caret.js` 移除滚动根属性抖动并合并批量布局测量。
- 同步版本号至 `1.3.0`，补充对应单元测试，并打包生成 `dist/obsidian-prism-lite-v1.3.0.zip`。

### Files Changed
- `DEVELOPMENT_SPEC.md` — 新增仓库级插件动画与渲染强制开发规范文档（不打入运行时 ZIP）。
- `overlays/ripple-core.js`, `overlays/home-ripple-host.js`, `overlays/gemini-ripple.js` — 升级点阵涟漪与地平线光晕为 WebGPU 优先 + WebGL2 兜底 + `OffscreenCanvas` 内联 `Blob` Worker 多线程离屏渲染，保持新开会话门控与 `0fps` 休眠/显存释放。
- `overlays/effort-slider.js` — 升级 Claude 点阵画布为 WebGPU + WebGL2 + `OffscreenCanvas` 内联 `Blob` Worker 渲染，轨道/滑块改用纯合成层 `transform`，移除 `offsetWidth` 同步回流与无关流式节点 Observer 扫描，版本号同步为 `1.3.0`。
- `overlays/prism-theme.css`, `overlays/theme-runtime.js`, `overlays/choreo-effects.js`, `overlays/smooth-caret.js` — 移除 `steps(...)`、`@property --_fa`、`backdrop-filter: blur` 与 `data-ag-scrolling` 根属性抖动，改用旋转静态放大伪元素与读写分离批量布局测量，版本号同步为 `1.3.0`。
- `package.json`, `agy-plugin.json`, `lib/bundle.js`, `README.md`, `settings.html` — 同步版本号为 `1.3.0`，更新 WebGPU/离屏/合成层说明与规范文档链接。
- `test/overlays-behavior.test.mjs`, `test/settings-and-bundle.test.mjs`, `test/service-lifecycle.test.mjs` — 同步 `1.3.0` 版本断言并新增 WebGPU/Worker 源码编译、CSS 合成层规范及滑块无回流单元测试。

### Verification
- `node --check index.js lib/*.js overlays/*.js` -> `JS_SYNTAX_OK` (exit `0`)
- `node --test test/*.test.mjs` -> `9/9 passed` (`fail 0`, `skipped 0`, `885.3279ms`)
- `python scripts/package.py` -> `[OK] obsidian-prism-lite-v1.3.0.zip | v1.3.0 | files=25 | size=222716 | sha256=6b8f42d495adbc12d561ecea016518e76a2ddf3c8172fd6b2ef989f015be8c6b`
- `ZIP_VERIFY` -> `25 1.3.0 1.3.0 True` (`dist/obsidian-prism-lite-v1.3.0.zip` 清单版本与 `settings.html` 完整；窗口内实机 WebGPU/Offscreen 渲染效果待宿主环境实测)

## [v1.2.4] - 2026-11-22 17:39

### Summary
- 修复「未选中会话悬停时右侧按钮与标题文字重叠」的问题：宿主的 `hover:![--row-bg:var(--sidebar-muted)]` 位于 `@layer utilities` 且带 `!important`，会压过插件对 `--row-bg` 的覆盖并保留 `rgba(15,23,42,.052)` 半透明底色导致字透到图标下方。现改用独立自定义变量 `--ag-row-solid-bg` 基于真实侧栏底色 `--ag-cs-sidebar` 计算实底颜色，并将右侧 `.agy-row-actions` 渐变收实位置提前到 `20px`（先于第一个按钮出现前完全变为不透明实底）。
- 修复「切换对话后选中滑块闪一下」的问题：此前 `syncSidebarGlide` 仅在下一帧 `requestAnimationFrame` 运行，导致点击瞬间目标行在第 0 帧先亮出实底再被隐藏触发滑动。现于 `MutationObserver` 微任务阶段检测到会话选中切换时即刻同步触发 `syncSidebarGlideNow()`（首帧绘制前挂上 `[data-ag-cs-glide-target="1"]` 并启动滑块），同时为滑块定位使用两位小数精度坐标对齐行框。
- 同步版本号至 `1.2.4` 并重新打包 `dist/obsidian-prism-lite-v1.2.4.zip`。

### Files Changed
- `overlays/prism-theme.css` — 引入独立不透明变量 `--ag-row-solid-bg` 避开宿主 `@layer` `!important` 抢占，提前 `.agy-row-actions` 实底渐变至 `20px`。
- `overlays/choreo-effects.js` — 导出 `syncSidebarGlideNow()` 并使用小数精确坐标定位滑块、结束时清理全部 `[data-ag-cs-glide-target="1"]`。
- `overlays/theme-runtime.js` — 版本同步为 `1.2.4`，在监听微任务内遇到侧栏选中变化立即调用 `choreoCtl.syncSidebarGlideNow()` 消除首帧闪烁。
- `package.json`, `agy-plugin.json`, `lib/bundle.js`, `test/settings-and-bundle.test.mjs`, `test/service-lifecycle.test.mjs` — 同步版本号为 `1.2.4`。

### Verification
- `CSS brace depth check (overlays/prism-theme.css)` -> `CSS depth OK: 0`
- `node --check index.js lib/*.js overlays/*.js` -> `JS syntax check OK`
- `node --test test\*.test.mjs` -> `8/8 passed` (`fail 0`, `skipped 0`, `1303.6527ms`)
- `python scripts\package.py` -> `[OK] obsidian-prism-lite-v1.2.4.zip | v1.2.4 | files=25 | size=190493 | sha256=77b575714cf7787c0681dac0e8f3220fe56c9f6fce858117ed172dd0c9835e7b`
- `ZIP verification` -> `ZIP verified: dist/obsidian-prism-lite-v1.2.4.zip files: 25 pkg_ver: 1.2.4 mani_ver: 1.2.4`（窗口内实际动画与文字遮挡效果待用户重新导入新版确认）

## [v1.2.3] - 2026-11-22 17:30

### Summary
- 彻底修复侧边栏对话条目悬停/选中时右侧操作区白底遮挡错位问题：从 `[data-testid="sidebar-split"] > div:first-child .agy-button-custom` 中排除对话行内部全铺 `<a class="agy-button-custom inset-0">`（悬停不再叠加灰色蒙层），将 `--row-bg` 设为高优先级对齐行实底色，隐藏宿主叠加的 `.agy-row-actions::before` 并使 `.agy-row-actions` 纵向铺满行高与右边缘由行圆角统一裁剪。
- 修复切换对话时侧栏高亮框「旧框不立即消失且与滑块分离」的问题：去除旧行取消选中时的 `background-color` / `box-shadow` 缓慢渐变使旧框即时消失；改在虚拟滚动内容容器 `listInner` 底层（`z-index: 0`，文字下方）以单一实体滑块从旧位置滑向新位置，期间用 `[data-ag-cs-glide-target="1"]` 隐藏目标行静态底框并在动画结束原子交接；同时为 `MutationObserver` 补充 `data-selected` / `aria-selected` 属性监听。
- 取消插件对 `.agy-overlay` 弹出菜单（含模型/对话列表、右键/更多菜单）额外覆盖的 `transition`、`:has(...)` 与 `ag-cs-lens-in` 缩放动画，完全保留 Antigravity 原生渐隐渐显效果。
- 同步版本至 `1.2.3` 并重新打包 `dist/obsidian-prism-lite-v1.2.3.zip`。

### Files Changed
- `overlays/prism-theme.css` — 排除行内 `<a>` 悬停灰色蒙层、修正 `--row-bg` 与 `.agy-row-actions` 撑满对齐、增加 `[data-ag-cs-glide-target="1"]` 与 `z-index: 0` 单滑块样式、移除 `.agy-overlay` 额外弹出动画以还原原生渐隐渐显。
- `overlays/choreo-effects.js` — `syncSidebarGlide` 改在虚拟列表 `listInner` 内单实体滑移并与目标行原子交接（同时覆盖 `destroy` 清理）。
- `overlays/theme-runtime.js` — 版本同步为 `1.2.3`，为 `MutationObserver` 增加 `data-selected` / `aria-selected` / `data-cascade-id` 属性监听。
- `package.json`, `agy-plugin.json`, `lib/bundle.js` — 同步版本号为 `1.2.3`。
- `test/overlays-behavior.test.mjs`, `test/settings-and-bundle.test.mjs`, `test/service-lifecycle.test.mjs` — 新增单框滑移交接测试并同步版本号断言至 `1.2.3`。

### Verification
- `CSS brace depth check (overlays/prism-theme.css)` -> `CSS depth OK: 0`
- `node --check index.js lib/*.js overlays/*.js` -> `JS syntax check OK`
- `node --test test\*.test.mjs` -> `8/8 passed` (`fail 0`, `skipped 0`, `1092.0209ms`)
- `python scripts\package.py` -> `[OK] obsidian-prism-lite-v1.2.3.zip | v1.2.3 | files=25 | size=190356 | sha256=566e63e101db58c59a32ad30973d511f305f149ae9fa9b0e05486d9ea02a4dec`
- `ZIP verification` -> `ZIP verified: dist/obsidian-prism-lite-v1.2.3.zip files: 25 pkg_ver: 1.2.3 mani_ver: 1.2.3`（实际软件窗口内肉眼动画效果待用户重新导入新版后确认）

## [v1.2.2] - 2026-11-22 17:12

### Summary
- 修复侧边栏对话条目右侧悬浮/选中操作区（归档/置顶/菜单按钮容器）与卡片圆角边框重叠错位的问题：为 `[data-testid="conversation-row-sidebar"]` 增加 `overflow: hidden` 与统一 `--row-bg` 变量，使右侧渐变遮罩贴合圆角内边并完全覆盖底色。
- 修复切换会话时「修改文件栏」彩虹扫光 (`[data-ag-cs-caustic="1"]`) 卡顿：将 `@keyframes ag-c-sw` 从重绘型 `background-position` 改为纯合成层 `transform: translate3d(...)` 位移 + `opacity`，并将扫光触发延后 1 帧至硬切重排之后启动。
- 修复打开模型选择器下拉面板瞬间的卡顿/顿挫：取消 `.agy-overlay:has([data-testid="model-selector-panel"])` 与 `[data-starting-style]` 叠加的冗余弹性关键帧动画；移除点击模型按钮后重复触发的 `setTimeout(..., 0)` 同步；为 `effort-slider.js` 的 `MutationObserver` 增加微任务合并节流 (`schedScan`) 避免面板挂载瞬间多次同步遍历。
- 同步插件版本号至 `1.2.2` 并重新打包 `dist/obsidian-prism-lite-v1.2.2.zip`。

### Files Changed
- `overlays/prism-theme.css` — 对齐侧栏行右端操作区背景遮罩与圆角裁剪；改为 `translate3d` GPU 合成层彩虹扫光；移除模型面板打开时的冗余弹性关键帧叠加。
- `overlays/choreo-effects.js` — `forceSweep` 通过 `requestAnimationFrame` 延后 1 帧再启动扫光并保留 800ms 自动清理。
- `overlays/theme-runtime.js` — 版本同步为 `1.2.2`，移除 `onModelTriggerPress` 重复的 0ms 定时器刷新。
- `overlays/effort-slider.js` — 在 `installAntigravityObserver` 内添加 `schedScan()` 微任务合并，避免面板挂载期间反复同步扫描。
- `package.json`, `agy-plugin.json`, `lib/bundle.js` — 同步版本号为 `1.2.2`。
- `test/settings-and-bundle.test.mjs`, `test/service-lifecycle.test.mjs` — 同步版本号断言至 `1.2.2`。

### Verification
- `CSS brace depth check (overlays/prism-theme.css)` -> `CSS depth OK: 0`
- `node --check index.js lib/*.js overlays/*.js` -> `JS syntax check OK`
- `node --test test\*.test.mjs` -> `8/8 passed` (`fail 0`, `skipped 0`, `889.3638ms`)
- `python scripts\package.py` -> `[OK] obsidian-prism-lite-v1.2.2.zip | v1.2.2 | files=25 | size=189806 | sha256=bb71355b96d944ae410af64b6a6ffff935025b4d87315423bec864ff75cba306`
- `ZIP verification` -> `ZIP verified: dist/obsidian-prism-lite-v1.2.2.zip files: 25 pkg_ver: 1.2.2 mani_ver: 1.2.2`（无路径穿越，清单一致；窗口内实时肉眼与交互体验待用户导入新版后确认）

## [v1.2.1] - 2026-11-22 17:05

### Summary
- 根据用户红框标注与切换手感反馈修正两项体验细节（`v1.2.0 -> v1.2.1`）：
  1. **还原右侧主消息区域原版内嵌圆角矩形外框**：移除 `prism-theme.css` 中此前把 `[data-sheet-inset] [data-main-content-body]` / `[data-side-panel-body]` 的 `--card-gap`、`margin`、`border-radius` 与 `::after` 边框全部清零的覆盖规则，并让外层 `.agy-shell` 采用 `var(--sidebar)` 底色且仅在非内嵌模式显示多余中线，恢复 Antigravity 原生主面板四周圆角框与外圈留白间隔。
  2. **切换历史会话时右侧消息区改为原生硬切**：移除 `choreo-effects.js` 与 `prism-theme.css` 中的 `triggerConvHistoryGlide`、`[data-ag-cs-glide-item]` 及 `ag-s-dn` / `ag-s-up` 滑入动画，保留左侧边栏选中高亮底色条滑动（`.ag-cs-sidebar-glide-pill`）以及文件修改栏边缘彩虹扫光与首问起飞光环。
- 版本号同步更新至 `v1.2.1`。

### Files Changed
- `overlays/prism-theme.css` — 恢复 `[data-sheet-inset]` 主面板原生 `--card-gap` 圆角矩形外框、修正 `.agy-shell` 外框底色与非内嵌分割线条件，并删除 `[data-ag-cs-glide-item]` / `ag-s-dn` / `ag-s-up` 右侧消息切换动画规则。
- `overlays/choreo-effects.js` — 移除 `triggerConvHistoryGlide` 调用，保留左侧边栏滑动胶囊与文件修改栏彩虹扫光。
- `package.json` / `agy-plugin.json` / `lib/bundle.js` / `overlays/theme-runtime.js` — 版本号统一同步至 `1.2.1`。
- `test/settings-and-bundle.test.mjs` / `test/service-lifecycle.test.mjs` — 同步 `1.2.1` 版本断言。
- `dist/obsidian-prism-lite-v1.2.1.zip` — 构建并校验 `v1.2.1` 分发包。

### Verification
- `node -e "const css=require('fs').readFileSync('overlays/prism-theme.css','utf8');let d=0;for(const c of css){if(c==='{')d++;else if(c==='}')d--;}if(d!==0){console.error('Bad brace depth:',d);process.exit(1);}console.log('CSS depth OK:',d);"` -> `CSS depth OK: 0`
- `Get-ChildItem -Path index.js, lib\*.js, overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }; Write-Host "JS syntax OK"` -> `JS syntax OK` (exit code `0`)
- `node --test test\*.test.mjs` -> `8/8` 测试全部通过（`fail 0`, `skipped 0`, `duration_ms 762.0587`）
- `python scripts\package.py` -> `[OK] obsidian-prism-lite-v1.2.1.zip | v1.2.1 | files=25 | size=189463 | sha256=6246a0148026b82a30b6bd2da873dc45ae2ce791dcdea443710ce09dda7edd19`
- `python -c "import zipfile, json; ..."` -> `ZIP verified: 25 files, manifest= 1.2.1 pkg= 1.2.1`
- 实机画面验证受限说明：需用户在 AGY 插件管理器重新导入 `dist/obsidian-prism-lite-v1.2.1.zip` 后在本地 Antigravity 窗口内实测确认。

## [v1.2.0] - 2026-11-22 16:57

### Summary
- 根据用户对原版 `RMvdesi/obsidian-prism` 的实际体验对比及投票选择，升级交互与性能架构至 `v1.2.0`：
  1. **修复隐形卡顿根源（局部脏标记增量同步）**：重写 `theme-runtime.js` 的页面监听与同步管线，参照原版按区域分类更新（`sidebar` / `home` / `model` / `conv` / `code` / `composer`），跳过自身节点与悬浮提示弹窗，去掉全局子树 `class` 属性监听，并添加滚动中临时暂停标识（`data-ag-scrolling`），消除鼠标划过、打字或流式输出时误触发全量扫描的问题。
  2. **恢复新建对话首屏点阵波纹与点击扩散涟漪**：接入原版 `ripple-core.js` 与 `home-ripple-host.js`，支持背景点阵流光、鼠标划过柔光与左键点击涟漪波纹；保留新建对话页（存在 `[data-testid="home-greeting"]` 且无已完成回复）专属门禁，静止 1.2s–1.6s 后自动进入 `0fps` 休眠，切入旧对话即刻卸下并清零画布显存。
  3. **还原对话消息区「修改文件栏」圆角矩形分隔卡片**：移除此前将其置为透明无边框的覆盖规则，在深/浅色模式下恢复 `[data-testid="changed-files-card"]` 的圆角矩形边框与卡片底色。
  4. **补全用户勾选的全部轻量化固定动效（`overlays/choreo-effects.js`）**：
     - 切换会话或首次出现文件修改栏时触发一次性边缘彩虹扫光（`data-ag-cs-caustic="1"`）；
     - 切换模型时输入框边缘绕一圈对应模型色系彩虹脉冲环（`data-ag-cs-fiber-camp`）及图标弹跳；
     - 首页发送首条提问时屏幕扩散起飞光环（`.ag-cs-liftoff-veil`）与首气泡上浮；
     - 点击切换左侧边栏历史对话时高亮底色条横向/纵向丝滑滑移（`.ag-cs-sidebar-glide-pill`）；
     - 切换历史会话时消息轻微滑入（`data-ag-cs-glide-item`）、思考过程/文件列表展开弹性过渡（`data-ag-cs-unfold`）、弹窗缩放弹入；
     - AI 流式回复时按新段落块轻柔浮现（`data-ag-lite-block-in`），不做高耗能逐词拆分。
     - 同步修正 `prism-theme.css` 中此前误将 `caustic` / `fiber-camp` / `liftoff` 仅限 `ultra` 档位的条件，确保在默认 `standard` 与 `subtle` 档位均可流畅呈现。
- 版本号同步更新至 `v1.2.0`。

### Files Changed
- `overlays/ripple-core.js` / `overlays/home-ripple-host.js` — 引入并适配原版点阵涟漪核心（增加防翻译与插件归属标记，不可用时自动泊车回收显存）。
- `overlays/gemini-ripple.js` — 改为结合新对话专属门禁调用 `home-ripple-host`（并保留无画布环境的降级测试支持）。
- `overlays/choreo-effects.js` — 新增极轻固定一次性编排控制器，实现上述 7 项精选动效。
- `overlays/prism-theme.css` — 恢复 `[data-testid="changed-files-card"]` 圆角矩形卡片边框，放开 `subtle`/`standard` 档位下的一次性固定动画，新增 `.ag-lite-block-in` / `@keyframes ag-g-pp` 等动画规则（大括号深度校验归零）。
- `overlays/theme-runtime.js` — 改写为分区域脏标记调度、`body class` 独立监听、滚动暂停与起飞光环联动，默认版本升级为 `1.2.0`。
- `lib/bundle.js` / `package.json` / `agy-plugin.json` / `settings.html` — 按需注入列表纳入 `ripple-core.js`、`home-ripple-host.js`、`choreo-effects.js`，更新设置项说明，版本号统一同步为 `1.2.0`。
- `test/overlays-behavior.test.mjs` / `test/settings-and-bundle.test.mjs` / `test/service-lifecycle.test.mjs` — 同步 `1.2.0` 版本断言，补充点阵门禁与修改栏彩虹扫光单元测试。
- `dist/obsidian-prism-lite-v1.2.0.zip` — 重新打包生成 `v1.2.0` 分发包。

### Verification
- `node -e "const css=require('fs').readFileSync('overlays/prism-theme.css','utf8');let d=0;for(const c of css){if(c==='{')d++;else if(c==='}')d--;}if(d!==0){console.error('Bad brace depth:',d);process.exit(1);}console.log('CSS depth OK:',d);"` -> `CSS depth OK: 0`
- `Get-ChildItem -Path index.js, lib\*.js, overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }; Write-Host "JS syntax OK"` -> `JS syntax OK` (exit code `0`)
- `node --test test\*.test.mjs` -> `8/8` 测试全部通过（`fail 0`, `skipped 0`, `duration_ms 1128.5013`）
- `python scripts\package.py` -> `[OK] obsidian-prism-lite-v1.2.0.zip | v1.2.0 | files=25 | size=189785 | sha256=57593e0568560d5b2fd5db6acf719a588804729e49c21872cf2378e55b13abe3`
- `python -c "import zipfile, json; ..."` -> `ZIP verified: 25 files, manifest= 1.2.0 pkg= 1.2.0`（无越权/穿越路径）
- 实机画面验证受限说明：需用户在 AGY 插件管理器重新导入 `dist/obsidian-prism-lite-v1.2.0.zip` 后在本地 Antigravity 窗口内实测确认。

## [v1.1.0] - 2026-11-22 16:23

### Summary
- 彻底重构动画与交互性能架构（`v1.0.2 -> v1.1.0`），将原本高耗能的 WebGL2 / JS 帧循环动画全面替换为纯 CSS GPU 合成动效（仅使用 `transform` 与 `opacity`），并集中修复多项卡顿与菜单异常：
  1. **轻量动效技术栈重写（零后台逐帧运算）**：删除 `ripple-core.js`、`conv-aura.js`、`crystal-prism-core.js`、`motion-engine.js` 四个重型渲染模块；`gemini-ripple.js` 改写为仅在新建对话首屏（存在 `[data-testid="home-greeting"]` 且无已回复内容时）挂载纯 CSS 柔光球与脉冲环（`.ag-lite-gemini-backdrop`）；`edge-aura.js` 改写为纯 CSS 3 态定格零帧边缘微光（`.ag-lite-edge-aura`）；Orchestrator 滑轨改由纯 CSS 流光扫光（`.ag-cs-orch-track::before`）表现。
  2. **修复推理等级滑块卡顿与点击二次回跳**：为 `_curProf()` 增加 48ms 状态缓存并在切换提交与监听器通知时即时刷新，消除滑块每帧反复遍历 React Fiber 树的卡顿；关闭动画（`quick` 模式）时直接瞬时落位、零帧调度；为指针按下增加 `> 4px` 拖拽阈值且点击档位直接向目标刻度平滑靠拢，消除松手或单点后多跳一下的问题。
  3. **修复 Orchestrator 旧三级菜单漏屏蔽与二级菜单字号跳动**：调整 `_isL3()` 与 `_sySubs()`，只要模型面板开启即无条件识别并隐藏 Orchestrator 下的三级推理等级子菜单（`低`/`中`/`高`/`Extra High`），并在 CSS 中叠加 `[data-ag-cs-orch-l3="1"]` 双重隐藏；锁定 `[data-ag-cs-model-submenu="1"]` 与 `[data-ces-orch-row="1"]` 在常态及悬停高亮态下的字号/行高/内边距与无缩放表现，消除鼠标划过字体大小跳动。
  4. **侧栏「项目 / 对话」丝滑滑动胶囊与柔和列表淡入**：新增 `.ag-lite-sb-thumb` 滑块胶囊随 `data-active` 平滑横向滑动；切换标签时先通过 1 帧 `requestAnimationFrame` 让虚拟列表完成排布后再执行 `280ms` 纯透明度淡入（去除强制重排与位移动画）。
  5. **非紧急同步节流防抖**：在 `theme-runtime.js` 的 `runSync()` 中将 `syncSidecarIframes(false)` 与 `codeFoldCtl.sync()` 合并进 `120ms` 防抖调度并在卸载时清理定时器。
- 版本号同步升级至 `v1.1.0`，分发包精简至 `22` 个文件、`150,013` 字节（约 146 KB）。

### Files Changed
- `overlays/ripple-core.js` / `overlays/conv-aura.js` / `overlays/crystal-prism-core.js` / `overlays/motion-engine.js` — 已删除（由纯 CSS 合成动画替代）。
- `overlays/gemini-ripple.js` — 重写为纯 CSS 首屏波纹控制器（`ag-lite-gemini-backdrop`）。
- `overlays/edge-aura.js` — 重写为纯 CSS 0fps 三态边缘微光控制器（`ag-lite-edge-aura`）。
- `lib/bundle.js` — 移除 4 个重型模块注入并将默认版本升级至 `1.1.0`。
- `overlays/effort-slider.js` — 增加 48ms Fiber 缓存、快速模式零 rAF 瞬时落位、`>4px` 拖拽判定避免点击二次跳动，并修复 Orchestrator 三级子菜单隐藏判定。
- `overlays/sidebar-switcher.js` — 添加 `.ag-lite-sb-thumb` 滑块标记与 `data-active` 状态同步，改用 1 rAFSettled 280ms 淡入过渡。
- `overlays/prism-theme.css` — 补充滑块胶囊、280ms 纯透明度切换、二级菜单字体锁定与悬停规则、L3 兜底隐藏、纯 CSS Gemini 波纹/边缘微光/Orchestrator 流光及按压微交互。
- `overlays/theme-runtime.js` — 移除已删重型模块绑定、向 `modelGlyphCtl` 传入 `crystalPrismCore: null`、120ms 防抖调度侧栏/代码块次要同步、更新默认版本至 `1.1.0`。
- `settings.html` — 更新 Gemini 动态波纹描述，版本号逻辑同步。
- `agy-plugin.json` / `package.json` — 版本号同步更新为 `1.1.0`。
- `test/settings-and-bundle.test.mjs` / `test/service-lifecycle.test.mjs` / `test/overlays-behavior.test.mjs` — 同步 `1.1.0` 版本断言，校验重型模块已剔除及纯 CSS 波纹/边缘微光/滑动胶囊状态。
- `dist/obsidian-prism-lite-v1.1.0.zip` — 重新构建轻量分发包。

### Verification
- `node -e "const css=require('fs').readFileSync('overlays/prism-theme.css','utf8');let d=0;for(const c of css){if(c==='{')d++;else if(c==='}')d--;}if(d!==0){console.error('Bad brace depth:',d);process.exit(1);}console.log('CSS depth OK:',d);"` -> `CSS depth OK: 0`
- `Get-ChildItem -Path index.js, lib\*.js, overlays\*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }; Write-Host "JS syntax OK"` -> `JS syntax OK` (exit code `0`)
- `node --test test\*.test.mjs` -> `8/8` 测试全部通过（`fail 0`, `skipped 0`, 耗时 `985.7335ms`）
- `python scripts\package.py` -> `[OK] obsidian-prism-lite-v1.1.0.zip | v1.1.0 | files=22 | size=150013 | sha256=f59a8134fd4af2327e1d98f21136f8b81741c479209921a50a6dc004a59ad82b`
- `python -c "import zipfile, json; ..."` -> `ZIP verified: 22 files, manifest= 1.1.0 pkg= 1.1.0`（无越权/穿越路径）
- 实机画面验证受限说明：需用户在 AGY 插件管理器重新导入 `dist/obsidian-prism-lite-v1.1.0.zip` 后于本地 Antigravity 窗口内实测确认。

## [v1.0.2] - 2026-11-22 15:51

### Summary
- 修复 `v1.0.1` 实测反馈的 7 项核心问题：
  1. **侧栏「项目 / 对话」切换为空 + 切换动画缺失**：修正中文标题匹配正则中的 `\b` 边界错误，改用官方虚拟列表行 `data-index` 相对于 `section-header`（`对话`）的索引进行稳健分组并移除冗余 `top` 偏移，使虚拟列表自动从顶部重排；切换时触发 `ag-lite-sb-fade` 柔和淡入位移过渡。
  2. **左侧边栏拖拽卡顿延迟**：移除 `[data-testid="sidebar-split"] > div:first-child` 上的 `width` / `flex-basis` 动画过渡，完全还原 Antigravity 原生跟手拖拽。
  3. **跨会话切换时首屏波纹短暂闪现**：收紧 `gemini-ripple.js` 触发条件，仅在新建对话首屏（存在 `[data-testid="home-greeting"]`）时激活波纹，打开或切换已有对话直接进入 `settled`（`0fps`）且立即回收画布，消除闪烁。
  4. **首页输入框上方白条包裹**：去除首页工作区/本地检出工具条外层白框与边框，使其恢复为仅由两个悬浮胶囊按钮组成的简洁样式。
  5. **输入框光标失焦静止残留**：在 `theme-runtime.js` 接入 `focusin` / `focusout` / `selectionchange` / `input` / `keydown` 实时同步驱动 `smoothCaretCtl.queue`，并在 CSS 增加 `:not(:focus-within)` 兜底隐藏规则，失焦即消失。
  6. **模型切换菜单打开迟钝 & Orchestrator 旧子菜单残留**：移除菜单外层 `.agy-overlay` 的全屏实时模糊滤镜并在触发器按下时即刻同步面板，同时修正 `syncModelSelectorPanel` 参数传递错误及 `_L3_RE` 匹配不到 `Extra High` 的正则缺口，彻底屏蔽 Orchestrator 旧三级推理子菜单。
  7. **高思考等级切低思考等级滑动条后退卡顿**：消除 `effort-slider.js` 中 22 颗星尘在每帧回退过程中反复重置 `animationDuration`/`animationDelay` 造成的动画重启抖动，并移除与 JS 弹簧帧循环冲突的 CSS 透明度过渡。
- 版本号同步升级至 `v1.0.2`。

### Files Changed
- `overlays/sidebar-switcher.js` — 修复中文标题正则，改用 `data-index` 分组并添加切换动画触发。
- `overlays/gemini-ripple.js` — 仅限新建对话首屏激活波纹，已有会话切换即时静默回收。
- `overlays/effort-slider.js` — 扩展 `_L3_RE` 支持 `Extra High`、节流星尘参数更新消除后退卡顿。
- `overlays/prism-theme.css` — 移除侧栏宽度过渡与菜单 `backdrop-filter`、隐藏失焦光标、去掉首页选择条外壳、补充侧栏切换动画（大括号深度校验归零）。
- `overlays/theme-runtime.js` — 绑定光标聚焦/输入事件与模型菜单快速同步，修正 `syncModelSelectorPanel(triggerInfo)` 传参，更新默认版本至 `1.0.2`。
- `agy-plugin.json` / `package.json` / `lib/bundle.js` — 版本号同步更新为 `1.0.2`。
- `test/overlays-behavior.test.mjs` / `test/service-lifecycle.test.mjs` / `test/settings-and-bundle.test.mjs` — 更新波纹状态机与虚拟化侧栏 `data-index` 测试用例并同步版本断言。
- `dist/obsidian-prism-lite-v1.0.2.zip` — 重新打包生成发布包。

### Verification
- `node -e "const css=require('fs').readFileSync('overlays/prism-theme.css','utf8');let d=0;for(const c of css){if(c==='{')d++;else if(c==='}')d--;}if(d!==0)process.exit(1);console.log('CSS depth OK:',d);"` -> `CSS depth OK: 0`。
- `Get-ChildItem -Path index.js, lib\*.js, overlays\*.js | ForEach-Object { node --check $_.FullName }` -> 全部 JS 文件语法检查通过（exit code `0`）。
- `node --test test\*.test.mjs` -> **7/7** 测试全部通过（耗时 `1129.6ms`）。
- `python scripts\package.py` -> `[OK] obsidian-prism-lite-v1.0.2.zip | v1.0.2 | files=26 | size=212326 | sha256=df037c6a88912569aa6fd99271c7f125ba1864f8b3de4dee69f9a1570896b51c`。

## [v1.0.1] - 2026-11-22 15:29

### Summary
- 修复 `v1.0.0` 在 Antigravity 实机浅色/深色界面中的 6 项视觉与交互缺陷：
  1. **侧栏「项目 / 对话」滑块切换修复**：针对 Antigravity 原生 `[data-testid="conversation-list-sidebar"]` 虚拟化绝对定位列表结构，将滑块挂载至滚动容器外层顶部以彻底消除重叠与无法点击问题；新增虚拟行 `translateY` 分界识别与 `--ag-lite-conv-offset` 纵向位移对齐，实现真实单独切换「项目」或「对话」，搜索时自动展开双栏。
  2. **模型切换菜单浅色模式适配**：在 `overlays/prism-theme.css` 浅色分支中补齐 `.agy-overlay`、`[role="menu"]`、`[role="separator"]` 及 `[data-testid="model-selector-panel"]` 文本前景色规则。
  3. **清除输入框上方多余白条**：移除 `overlays/theme-runtime.js` 对 `[data-testid="agent-input-box"]` 空附件槽 `.hidden-if-empty` 误添加的 `.surface-composer-card` 类，并在 CSS 中彻底隐藏空 `.hidden-if-empty:empty`。
  4. **右上角窗口控制按钮颜色同步**：在 `overlays/theme-runtime.js` 中通过 `window.electronNative.setTitleBarOverlay` 实时同步顶部标题栏背景色与按钮图标深浅色，卸载时自动恢复宿主原生颜色。
  5. **左上角导航字号统一**：将侧栏自定义导航按钮（`.agy-button-custom`）统一纳入 `13px` / `31px` 样式规则，与「新建对话」「自动化」保持一致。
  6. **恢复原生圆角与外圈描边输入框样式**：在 `overlays/prism-theme.css` 中恢复 `[data-testid="agent-input-box"] > .surface-composer` 原生大圆角（`22px` 外圈 / `19px` 内卡）与外围描边结构，同时保留插件配色、聚焦高亮与模型品牌图标样式。
- 版本号同步升级至 `v1.0.1`。

### Files Changed
- `overlays/sidebar-switcher.js` — 支持虚拟化平铺侧栏列表的外部挂载、`readRowY` 坐标分界与独立显隐切换。
- `overlays/prism-theme.css` — 补充浅色弹窗规则、虚拟列表位移对齐、左上角字号统一、空附件槽隐藏与原生大圆角双层描边输入框样式（大括号深度校验归零）。
- `overlays/theme-runtime.js` — 修复空附件槽误加样式类，新增 `setTitleBarOverlay` 顶部控制栏颜色同步与卸载还原，更新默认版本至 `1.0.1`。
- `agy-plugin.json` / `package.json` / `lib/bundle.js` — 版本号同步更新为 `1.0.1`。
- `test/overlays-behavior.test.mjs` / `test/service-lifecycle.test.mjs` / `test/settings-and-bundle.test.mjs` — 补充虚拟化侧栏滑块集成测试并同步版本断言。
- `dist/obsidian-prism-lite-v1.0.1.zip` — 重新打包生成发布包。

### Verification
- `Get-ChildItem -Path index.js, lib\*.js, overlays\*.js | ForEach-Object { node --check $_.FullName }` -> 全部 JS 文件语法检查通过（exit code `0`）。
- `node --test test\*.test.mjs` -> **7/7** 测试全部通过（耗时 `998.9ms`，含虚拟化与双栏侧栏滑块、Gemini 波纹状态机、48 行代码折叠、按需裁剪打包及守护进程生命周期）。
- `python scripts\package.py` -> `[OK] obsidian-prism-lite-v1.0.1.zip | v1.0.1 | files=26 | size=211705 | sha256=cc3efdbcdb48613ebe83af749086de765c041ddaab436ef8d4baca78361b3005`。

## [v1.0.0] - 2026-11-22 15:10

### Summary
- 基于 `RMvdesi/obsidian-prism` (`GPL-3.0-only`) 从零构建适配 AGY Plugin Manager 的轻量级光学界面美化与显卡硬件加速动效插件 `obsidian-prism-lite`。
- 剔除与现有生态重复及高耗能模块（512K 试管/配额统计、界面汉化、Omni 检视台、思考过程翻译、桌面像素宠物、边框追光、水墨逐字淡入、左侧大纲与重型 Chat 空间），仅保留精选配色、磨砂切面、个性化微调、子面板配色同步、硬件弹簧动效、边缘三态微光、平滑光标、推理深度滑块与 >=48 行代码块折叠。
- 定制实现两项专属功能：
  1. **Gemini 风格三段式 WebGL2 首屏波纹**：仅在新对话空会话态（`idle`）与首次思考输出期（`thinking`）运行，出现完整回答后自动淡出销毁并回收显存至 `0x0`（`0fps`）。
  2. **左侧栏「项目 / 对话」原生列表滑块切换**：复用原生侧栏工作区与对话列表容器进行胶囊标签页切换，无任何冗余数据存储，搜索时自动同时展示，结构不匹配时安全回退原生布局。
- 全量新增界面控件均标注 `translate="no"` 与 `data-antigravity-zh-skip="1"` 防止与 `antigravity-hans` 冲突，推理滑块仅挂载于模型菜单内部以与 `agy-quota-badge` 零冲突共存。

### Files Changed
- `agy-plugin.json` / `package.json` — 插件清单（`schemaVersion: 1`, `healthUrl: http://127.0.0.1:12410/health`, `hasSettings: true`）与 npm 包元信息。
- `LICENSE` / `NOTICE` / `THIRD_PARTY_NOTICES.md` / `README.md` — 完整保留 `GPL-3.0-only` 许可证、原作者 `RMvdesi` 版权署名及衍生变更记录。
- `index.js` / `lib/cdp.js` / `lib/service.js` / `lib/settings.js` / `lib/bundle.js` — 纯 `node-cdp` 低功耗守护进程、单实例状态锁、配置标准化与按需模块组装器。
- `overlays/prism-theme.css` — 从原版裁剪冗余样式并新增侧栏滑块与波纹淡出规则（`169,259` 字节，大括号深度校验归零）。
- `overlays/theme-runtime.js` / `overlays/gemini-ripple.js` / `overlays/edge-aura.js` / `overlays/sidebar-switcher.js` / `overlays/codeblock-fold.js` / `overlays/effort-slider.js` — 前端协调器、定制模块及精简适配层，配合 `ripple-core.js`、`conv-aura.js`、`motion-engine.js`、`animated-icons.js`、`smooth-caret.js`、`crystal-prism-core.js`、`model-glyph-crystal.js`。
- `settings.html` — 零外部依赖的管理器内嵌设置页，集成 `window.AGYPluginSettings`、实时迷你配色预览与一键情景预设。
- `scripts/package.py` / `dist/obsidian-prism-lite-v1.0.0.zip` — 打包与安全校验脚本，生成 `209,668` 字节合规发布包。
- `test/settings-and-bundle.test.mjs` / `test/overlays-behavior.test.mjs` / `test/service-lifecycle.test.mjs` — 自动化单元测试与守护进程启停实测。

### Verification
- `Get-ChildItem -Path index.js, lib\*.js, overlays\*.js | ForEach-Object { node --check $_.FullName }` -> 全部 JS 文件语法检查通过（exit code `0`）。
- `node --test test\*.test.mjs` -> 7/7 测试全部通过（耗时 `1789.8ms`，覆盖配置标准化、按需裁剪打包、Gemini 三段式波纹状态机、48 行代码折叠阈值、侧栏项目/对话滑块切换、以及真实子进程 `--daemon` / `/health` / 单实例幂等 / `--status` / `--stop` 生命周期）。
- `python scripts\package.py` -> `[OK] obsidian-prism-lite-v1.0.0.zip | v1.0.0 | files=26 | size=209668 | sha256=6f821eb0666ff241e4f0829bdbeb01643148ac928eaa82839c353b65039daef6`。
- 实际 Antigravity 桌面窗口端到端注入效果尚未自动覆盖当前运行窗口（遵循未获明确操作指令不主动注入用户当前工作窗口的原则），待你通过插件管理器导入或手动运行确认视觉表现。
