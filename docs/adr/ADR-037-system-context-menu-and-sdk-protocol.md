# ADR-037：System SDK 全局右键接管、跨源顶层上下文菜单与防点击劫持协议

- **状态**：已采纳
- **日期**：2026-12-28
- **关联**：[ADR-004](ADR-004-application-host-and-trust-boundary.md)、[ADR-005](ADR-005-auth-session-and-lock.md)、[ADR-006](ADR-006-sdk-protocol-and-capabilities.md)、[ADR-033](ADR-033-theme-system-v3-dynamic-immersion-skins.md)、[ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md)、[ADR-036](ADR-036-system-clipboard-and-pinboards.md)

## 1. 背景与问题

在多独立 Origin 沙箱 `<iframe>` 桌面架构下，若未统一接管 `contextmenu` 事件，用户在桌面壁纸、顶栏、窗口标题栏、登录/锁屏页以及各业务子应用的输入框、文本选区、超链接或目录留白处右击时，会漏出浏览器原生菜单（含“重新加载框架 / 查看源代码 / 另存为”），破坏数字工作空间的一致体验；同时，业务子应用若仅在 `<iframe>` 内部自绘浮层，小尺寸窗口边缘容易裁剪菜单，且非 React 第三方业务系统难以零 UI 依赖获得与当前主题一致的毛玻璃菜单。

## 2. 核心架构决策

### 2.1 三层确定性冒泡接管（零侵入兼容既有局部复杂菜单）

按 DOM 事件委托天然顺序分层协同，实现浏览器原生右键 **100% 封锁** 与局部复杂菜单零改动共存：

1. **组件局部层（`#root` React 事件委托）**：现役复杂局部 `<ContextMenu>`（如 `apps/files` 单文件 20+ 项操作菜单、`apps/message` 会话通知子菜单与富文本菜单、`Dock` 图标、桌面小组件卡片、粘贴板卡片）及 GIS 画布右键结束绘制优先运行并调用 `event.preventDefault()`。
2. **SDK 桥接层（`document` 冒泡阶段，`@swhi/system-sdk`）**：当 `event.defaultPrevented === false` 时，同步快照焦点控件与选区范围（`selectionStart..End` 或 `Range.cloneRange()`），按 LIFO 顺序求值 `registerContextMenuResolver` 声明式解析器并提取通用目标上下文（输入框/只读框/密码敏感框、非敏感选中文本、安全 `http:/https:/mailto:` 链接），始终调用 `event.preventDefault()` 阻断浏览器原生菜单：
   - 已连接宿主 `MessagePort` 时，发送 `contextMenu.open` 交由宿主顶层渲染；
   - 独立直连非 `<iframe>` 模式或握手前阶段，派发 `swhi:standalone-context-menu` 交由 `SystemUIProvider` 本地同构渲染。
3. **UI 根兜底层（`window` 冒泡阶段，`@swhi/system-ui` `SystemUIProvider` / `installContextMenuGuard`）**：拦截登录页、锁屏页、应用冷启动过渡态与无语义装饰空白区的残余右键，确保全生命周期零原生右键泄漏（锁屏态仅静默拦截，严禁弹出任何菜单）。

### 2.2 宿主顶层渲染、Radix 焦点栈融合与跨源防点击劫持

- **虚拟坐标毛玻璃表面（`<SystemContextMenuSurface>`）**：基于 `@animate-ui/react/primitives/radix-ui/dropdown-menu` 虚拟锚点封装，采用 `.macos-popover-glass` 与 `z-[var(--z-popover)]`（`880`），天然入栈暂停底层 Radix `<Dialog>` 的 `FocusScope`（避免焦点陷阱强行执行 `input.select()` 覆盖用户部分文本选区，且按 `Escape` 仅关闭菜单不误关弹窗），并自动携带 `role="menu"[data-state="open"]` 接入 `isOverlayOpen()`。
- **跨源物理像素级防点击劫持（Anti-Clickjacking）**：宿主 `openWindowRpcContextMenu` 处理子应用 `contextMenu.open` 时强制校验：① 会话处于 `authenticated` 非锁屏态；② 请求窗口为当前活跃最前焦点窗口（`focusedWindowId === win.id && !selectIsSettingsFrontmost(state)`）且无全屏遮罩或宿主模态弹窗；③ 将子应用内 `(clientX, clientY)` 按缩放比换算并严格夹取在 `iframe.getBoundingClientRect()` 与桌面工作区交集内；④ `document.elementFromPoint(hostX, hostY) === iframeEl` 确保锚点未被上层元素遮挡，而菜单面板自身可自然跨出小窗口边界并自动碰撞翻转。
- **单次关闭限流保护与跨窗口互斥**：SDK 仅在本地持有活跃 `openHostMenuId` 时对 `pointerdown / wheel / scroll / Escape / blur` 发送**单次** `contextMenu.close`，防止高频滚轮触发 `HostRpcBridge` `30次/10s` 速率限制；打开任意新菜单时广播 `contextMenu.dismissLocal`（触发 `swhi:dismiss-local-context-menu`），安全收起失焦窗口内的局部 `<ContextMenu>` 而不误伤 `<Dialog>`。

### 2.3 智能上下文联动与全桌面覆盖

- **编辑与跨源剪贴归属**：密码框与 `[data-clipboard-sensitive="true"]` 在契约 Schema 层强制禁止携带 `selectedText` 并禁用剪切/复制；普通复制/剪切在宿主真实点击手势下写入系统剪贴板并按子应用已认证 `manifest` 归属记录至 `ClipboardService`（`ADR-036`）；局域网 HTTP 等无 `navigator.clipboard.readText` 环境绝不静默粘贴过期历史，而是恢复原焦点并引导 `⌘V` 或同菜单内的「打开系统粘贴板… (`⌥⇧V`)」定点回填。
- **选区、桌面、标题栏与文件中心空白区**：非输入区选中文本支持一键带入 `Spotlight (⌘K)` 预填检索或经 `ai.quick-playground` 草稿通道冷/热投递至 `ai.workspace`（规避 `SafeRelativeRouteSchema` 512 字符上限）；宿主补齐桌面壁纸右键（编辑桌面小组件、直达外观设置、全局搜索、粘贴板、调度中心、显示桌面）与窗口标题栏右键（最小化、最大化/还原、左右半屏并排、先聚焦后专注当前窗口、脏状态安全关闭）；`apps/files` 基于 `registerContextMenuResolver` 补齐目录空白处与空目录 `<Empty>` 右键（新建文件夹、上传文件/文件夹、双源粘贴、全选、视图切换、刷新）。
