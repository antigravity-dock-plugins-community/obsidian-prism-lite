# Obsidian Prism Lite · 黑曜棱镜轻量版

> Built upon [Obsidian Prism](https://github.com/RMvdesi/obsidian-prism) by [@RMvdesi](https://github.com/RMvdesi), licensed under [GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html). Upstream component notices are preserved in `NOTICE` and `THIRD_PARTY_NOTICES.md`.

为 **AGY Plugin Manager** 打造的轻量光学界面美化与硬件加速动效插件，聚焦核心质感与高刷流畅度，彻底移除与现有生态重复及高耗能的冗余模块。

## 保留与定制功能

1. **四套深浅换肤配色**：深空黑曜 (`obsidian`)、暖炭玄岩 (`warm`)、白昼冷晶 (`crystal`)、暖白画册 (`alabaster`)，支持跟随系统/宿主亮暗自动切换。
2. **Smoked Obsidian 磨砂切面与细节微调**：输入框、消息气泡、变更卡片、按钮及键帽质感统一；支持 5 种强调色、3 档圆角、4 档代码字体 + 连字、环境光浓度调节。
3. **首页与侧栏美化 + 专属「项目 / 对话」滑块切换**：把官方侧栏原生上下排列的“项目”与“对话”列表改为轻量胶囊滑块切换。跨重启记住最后的标签，两页都能使用原生显示选项查看各自归档会话，搜索时同时展示。
4. **子面板主题同步**：自动向 `plugin://*` 侧边栏子面板同步 24 项主题变量，消除切换闪白。
5. **WebGPU 离屏渲染与合成层动效**：
   - **Gemini 风格点阵与地平线辉光**。首页以 **60 FPS** 为目标播放点阵和辉光。发送消息进入正式对话后，同一块辉光画布接续至会话底部，Agent 工作时以 **30 FPS** 为目标流动，空闲时定格。主工作区圆角轮廓增加了轻微的边缘对比与阴影。渲染使用 WebGPU 优先、WebGL2 兜底和 `OffscreenCanvas` Worker。
   - **窗口边缘三态微光提醒**：待确认、异常中断、长任务后台完成边缘微光提醒，定格后 `0fps`。
   - **纯合成层阻尼弹簧 + 平滑光标 + 微动态图标**：仅驱动 `transform` 与 `opacity` 合成层属性，零同步回流与全页模糊（`off` / `subtle` / `standard` / `ultra`）。
   - **窗口失焦时暂停装饰动效**。在「显卡动效与光效调节」中开启。极光、点阵、星尘和扫光失焦时暂停，回到 Antigravity 后续播。流式文字、滚动和原生控件照常更新。默认关闭。
6. **模型推理深度滑块、代码块折叠 & 仓库选择防截断**：模型菜单推理深度拖动条 + Orchestrator WebGPU/离屏切工水晶条（全合成层滑轨无回流）；超长代码块标题吸顶及 `>= 48` 行手动折叠/展开；GitHub 远程仓库选择列表将长组织名次行弱化、仓库名置顶并适度放宽弹窗，解决组织名过长导致仓库名被遮挡的问题。

## 开发规范与渲染架构 (`v1.3.0`)

所有新增或修改的画布、粒子、着色器与 UI 动画均须遵循 [DEVELOPMENT_SPEC.md](./DEVELOPMENT_SPEC.md)（**Obsidian Prism Lite 动画与渲染开发规范**）：
- **WebGPU 优先**：新画布与光效优先采用 WebGPU（WGSL），WebGL2 作为显卡兜底，禁用主线程 Canvas 2D 逐帧像素循环。
- **离屏多线程**：持续性画布与物理模拟通过 `OffscreenCanvas` + 内联 `Blob` Worker 脱离 JS 主线程，并提供安全降级路径。
- **UI 动效仅限合成层**：DOM/CSS 动画只驱动 `transform` 与 `opacity`，严禁每帧修改布局属性、动态 `filter: blur()`、`@property` 旋转渐变角、同步读写回流、`steps(...)` 降帧卡顿或全页 `backdrop-filter`。
- **按场景调度与回收**。新建对话首页持续播放。模型菜单在前台打开时维持动效，退出场景时释放对应资源。

## 与其他插件的零冲突设计

- **零重复**：不包含配额/遥测统计、界面汉化、文件预览或思考翻译。
- **零冲突**：所有插件自绘控制元素均带有 `translate="no"` 与 `data-antigravity-zh-skip="1"` 标记，不干扰 `antigravity-hans`；推理滑块仅挂载在模型菜单内部，不触碰 `agy-quota-badge` 按钮徽章。

## 许可证

遵循 **`GPL-3.0-only`** 开源协议。详见 [LICENSE](./LICENSE)、[NOTICE](./NOTICE) 与 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
