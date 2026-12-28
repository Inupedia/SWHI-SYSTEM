# ADR-036：系统级粘贴板抽屉（Paste 风格）、跨应用复制联动与可设保存期持久化架构

- **状态**：已采纳
- **日期**：2026-12-28
- **关联**：[ADR-004](ADR-004-application-host-and-trust-boundary.md)、[ADR-005](ADR-005-auth-session-and-lock.md)、[ADR-006](ADR-006-sdk-protocol-and-capabilities.md)、[ADR-013](ADR-013-resource-and-vfs-architecture.md)、[ADR-021](ADR-021-system-motion-and-desktop-ux-2.md)、[ADR-033](ADR-033-theme-system-v3-dynamic-immersion-skins.md)

## 1. 背景与目标

水利工程员工在日常办公中频繁跨 `apps/production-management`、`apps/files`、`apps/message` 与 `apps/ai` 多窗口复制与复用工程编号、校审意见、智能体回复、系统链接、设计色值及 SWHI 文件引用（`swhi-files-clipboard:v1`）。在纯 Web 多独立 Origin iframe 架构及局域网 HTTP / 生产 HTTPS 双运行环境下，系统需要一套对标 [Paste](https://pasteapp.io/) 核心体验、支持用户自选历史保存时长（最长一个月且退出浏览器仍记录）、全应用复制按钮零遗漏联动并支持直接拖拽入聊天/表单应用的系统级粘贴板能力。

## 2. 核心架构与功能裁剪决策

### 2.1 对标 Paste 的精简范围与直接拖拽体验

- **保留核心**：
  1. **底部横向 Liquid Glass 卡片架（`ClipboardShelfOverlay`）**：归入 `@swhi/system-core` `OverlayKind`（`'clipboard'`），采用 `.swhi-glass-regular` 与 `--z-panel (680)`；当程序坞位于底部时自动平滑下沉退让；通过无浏览器热键冲突的 `⌥⇧V`（`Alt+Shift+V`，基于 `event.code === 'KeyV'` 兼容 macOS 字符映射）、顶栏按钮、系统菜单及 `Spotlight (⌘K)` 唤起。
  2. **五类零外网纯文本派生卡片**：`@swhi/system-contracts` 的 `classifyClipboardContent` 纯前端识别 `text`（纯文本）、`code`（代码片段）、`link`（结构化域名与路径）、`color`（白名单正则校验的 CSS 色值色板，阻断样式注入）与 `file-ref`（直接复用 `parseFilesFromClipboardText` 将 `swhi-files-clipboard:v1` 渲染为带 `<MiddleTruncate>` 的文件卡片并联动 `SystemFilePreviewModal`）。
  3. **自定义固定板（Pinboards）与键盘效率流**：支持多颜色分类固定板、`SegmentedControl` 类型快筛、`<SearchInput>` 浅深双模全文过滤、`←/→` 选择、`1–9` 快选、`Space` 打开 `<PreviewModal>` 全文预览（`Escape` 分层仅关闭预览弹窗不误关抽屉）及 `Enter` 一键回填或复制。
  4. **宿主桌面指针拖拽引擎与文件双向流转（Host Pointer Drag & Bidirectional File Copy）**：鉴于跨源沙箱 `<iframe>` 下浏览器原生 HTML5 `DataTransfer` 存在 OOPIF 事件隔离、保护态不可读及 Safari 剥离自定义 MIME 等固有缺陷，粘贴板卡片拖拽统一由宿主 `useClipboardPointerDrag` 指针拖拽引擎驱动（起拖 `>= 6px` 自动激活 `html[data-swhi-clipboard-dragging='true'] iframe { pointer-events: none }` 防跨源吞事件与误失焦关闭，抽屉平滑下沉半透明避让并渲染跟随光标的毛玻璃浮卡预览 `ClipboardDragGhost`）：
     - **Z 序精确命中与单窗口最小暴露广播**：宿主通过 `document.elementsFromPoint` 定位光标下方未被遮挡的顶层 `[data-window-body-id]` 窗口，仅向当前悬停的那一个目标窗口单播 `clipboard.dragStateChanged`（离开即时发送 `{ active: false }`，背景窗口零暴露），松手时聚焦目标窗口、投递 `clipboard.pasteText` 并自动收起粘贴板抽屉（`Escape` 可随时取消拖拽）。
     - **拖入即时通讯（`apps/message`）**：悬停即刻点亮全会话窗口 `<DropOverlay>` 引导；松手投放文件卡片时即时注入乐观文件元数据，零闪烁呈现与粘贴文件完全一致的待发送附件卡片及访问权限条（聊天消息附件亦支持一键反向复制为 `swhi-files-clipboard:v1` 粘贴板文件卡）；投放文本/代码/链接/色值直接插入草稿。
     - **拖入或粘贴至文件中心（`apps/files`）**：悬停可写目录即刻展示复制专属 `<DropOverlay>`（只读智能视图给出明确提示），松手（或聚焦时点击卡片/`⌘V`）自动调用 `POST /api/v1/nodes/{id}/copy`（`keepBoth` 防重名）落盘生成文件或目录树副本并高亮新节点。
- **明确不做**：不做跨团队共享看板（协同归口 `Message` / `Files`）、不做后台网页外链爬虫抓 OG 图（防 SSRF）、不做富文本 `dangerouslySetInnerHTML` 回放（防 XSS）、不在未授权无手势后台伪造系统剪贴板轮询（提供显式「读取系统剪贴板」按钮导入外部软件复制内容）。

### 2.2 全应用复制按钮联动与 HTTP 局域网兼容桥接

- **统一剪贴入口（`@swhi/system-ui` `copyTextToClipboard`）**：在局域网非 HTTPS Origin（`window.isSecureContext === false`）下浏览器禁用 `navigator.clipboard`。全部第一方界面组件（`AiCodeBlock`、`LogDialog`）与业务应用复制动作（`apps/message` 消息「复制内容」/ 智能体「复制回复」/ 代码块复制 / 编辑器右键复制剪切、`apps/ai` 试炼场复制、`apps/files` 文件引用复制、`apps/dev-diagnostics` 追踪复制）统一收口至 `copyTextToClipboard`：优先调用 `navigator.clipboard.writeText`，不可用时自动回退至离屏只读 `<textarea>` + `execCommand('copy')` 并无损恢复原选区与焦点，成功后同步派发窗口内 `swhi:clipboard-write` 事件。
- **单向只写采集（`clipboard.recordCopy`）**：`@swhi/system-sdk` 的 `bindIframeDomBridge` 与宿主 `ClipboardService` 同时监听捕获级 `copy` / `cut`、`swhi:clipboard-write` 及可配置环境下的 `navigator.clipboard.writeText` 钩子。子应用仅可单向汇报刚复制的纯文本（宿主以已认证 `manifest.id/name/icon` 标记来源，子应用**绝不可**读取历史）；自动跳过 `input[type="password"]`、`[data-clipboard-sensitive="true"]` 与超过 `48 KiB` UTF-8 预算的大文本。
- **原焦点回填（`clipboard.pasteText`）**：唤起抽屉前由 `captureClipboardPasteOrigin` 记录宿主可编辑控件或活动窗口 `windowId`；提交卡片时先经支持 HTTP 回退的 `runtime.clipboard.writeText` 写入系统剪贴板兜底 `⌘V`，随后聚焦原窗口 `iframe` 下发 `clipboard.pasteText` 事件完成受控回填。

### 2.3 可设最长一个月（30 天）跨浏览器退出持久化与安全红线

- **用户可调保存时长（0–30 天，跨退出保留）**：`services/platform-api` 迁移 `0023_clipboard_history_and_retention.sql` 新增 `clipboard_settings`（`retention_days CHECK (BETWEEN 0 AND 30)`，默认 `7` 天，上限 `30` 天即一个月；`0` 为「仅本次会话」）与 `clipboard_history_items`（按 `(user_id, content_hash)` SHA-256 唯一索引去重避免 32 KiB B-tree 键溢出，单用户保留最近 `200` 条并按 `expires_at` 在读写及缩减保存期时即时清理）。用户即使关闭并重开浏览器，登录会话恢复后即从 `GET /api/v1/me/clipboard` 自动水合未过期历史。
- **会话隔离、锁屏冻结与固定板永久存储**：锁屏态（`locked`）立即隐藏抽屉、阻断新采集并在服务端返回 `423 SESSION_LOCKED`；登出或切换账号（`sessionEpoch` 递增）即刻清空前端内存缓存，绝不使用浏览器 `localStorage` 残留敏感内容。常用固定板继续经 `0022_clipboard_pinboards.sql`（复合外键 `(pinboard_id, user_id)`，单用户最多 `12` 个固定板 / `200` 条固定项）永久跨设备同步。
