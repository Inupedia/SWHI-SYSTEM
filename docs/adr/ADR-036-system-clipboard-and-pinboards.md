# ADR-036：系统级粘贴板抽屉（Paste 风格）与分层固定板（Pinboards）架构

- **状态**：已采纳
- **日期**：2026-12-26
- **关联**：[ADR-004](ADR-004-application-host-and-trust-boundary.md)、[ADR-005](ADR-005-auth-session-and-lock.md)、[ADR-006](ADR-006-sdk-protocol-and-capabilities.md)、[ADR-013](ADR-013-resource-and-vfs-architecture.md)、[ADR-021](ADR-021-system-motion-and-desktop-ux-2.md)、[ADR-033](ADR-033-theme-system-v3-dynamic-immersion-skins.md)

## 1. 背景与目标

水利工程员工在日常办公中频繁跨 `apps/production-management`、`apps/files`、`apps/message` 与 `apps/ai` 多窗口复制与复用工程编号、校审意见、系统链接、设计色值及 SWHI 文件引用（`swhi-files-clipboard:v1`）。在纯 Web 多独立 Origin iframe 架构下，系统需要一套对标 [Paste](https://pasteapp.io/) 核心体验、同时严守浏览器能力诚实原则与企业安全边界的系统级粘贴板能力。

## 2. 核心架构与功能裁剪决策

### 2.1 对标 Paste 的精简范围（「只留高频核心，拒绝臃肿与越界」）

- **保留核心**：
  1. **底部横向 Liquid Glass 卡片架（`ClipboardShelfOverlay`）**：归入 `@swhi/system-core` `OverlayKind`（`'clipboard'`），采用 `.swhi-glass-regular` 与 `--z-panel (680)`；当程序坞位于底部时自动平滑下沉退让，避免双层毛玻璃重叠；通过无浏览器热键冲突的 `⌥⇧V`（`Alt+Shift+V`，基于 `event.code === 'KeyV'` 兼容 macOS 字符映射）、顶栏按钮、系统菜单及 `Spotlight (⌘K)` 唤起。
  2. **五类零外网纯文本派生卡片**：`@swhi/system-contracts` 的 `classifyClipboardContent` 纯前端识别 `text`（纯文本）、`code`（代码片段）、`link`（结构化域名与路径）、`color`（白名单正则校验的 CSS 色值色板，阻断样式注入）与 `file-ref`（直接复用 `parseFilesFromClipboardText` 将 `swhi-files-clipboard:v1` 渲染为带 `<MiddleTruncate>` 的文件卡片并联动 `SystemFilePreviewModal`）。
  3. **自定义固定板（Pinboards）与键盘效率流**：支持多颜色分类固定板、`SegmentedControl` 类型快筛、`<SearchInput>` 浅深双模全文过滤、`←/→` 选择、`1–9` 快选、`Space` 打开 `<PreviewModal>` 全文预览（`Escape` 分层仅关闭预览弹窗不误关抽屉）及 `Enter` 一键回填或复制。
- **明确不做**：不做跨团队共享看板（协同归口 `Message` / `Files`）、不做后台网页外链爬虫抓 OG 图（防 SSRF）、不做富文本 `dangerouslySetInnerHTML` 回放（防 XSS）、不在未授权无手势后台伪造系统剪贴板轮询（提供显式「读取系统剪贴板」按钮导入浏览器外部软件刚复制的文本）。

### 2.2 跨源只写采集与原焦点受控回填闭环

- **单向只写采集（`clipboard.recordCopy`）**：在 `@swhi/system-sdk` `createWorkspaceClient` 握手层统一监听捕获级 `copy` / `cut`、`Alt+Shift+V`（转发 `clipboard.open`）及可配置环境下的受控 `navigator.clipboard.writeText` 同步钩子，同时对 `trusted_internal` iframe 授予 `allow="clipboard-write"`。子应用仅可单向汇报刚复制的纯文本（宿主以已认证 `manifest.id/name/icon` 标记来源，子应用**绝不可**读取系统剪贴板历史）；自动跳过 `input[type="password"]`、`[data-clipboard-sensitive="true"]` 与超过 `48 KiB` UTF-8 预算的大文本（超限不截断以免破坏系统剪贴板原值）。
- **原焦点回填（`clipboard.pasteText`）**：唤起抽屉前由 `captureClipboardPasteOrigin` 记录宿主当前可编辑控件或活动窗口 `windowId`；用户选中卡片提交时，宿主始终先写入系统剪贴板兜底 `⌘V`，随后聚焦原窗口 `iframe` 并下发 `clipboard.pasteText` 事件，由 SDK 先派发可取消 `paste` 事件（兼容 `RichMessageEditor` 解析 `FileRef`），未拦截时对非 `file-ref` 文本经原生 prototype setter 写入并派发 `input` 事件驱动受控表单更新。

### 2.3 分层持久化与会话/锁屏安全红线

- **临时历史仅驻内存（会话隔离）**：最近 `80` 条剪贴流水仅存 `apps/system` `ClipboardService` 内存并按内容精确去重前移；锁屏态（`locked`）立即隐藏抽屉、冻结 `HostRpcBridge` 并拒收新记录；登出或切换账号（`sessionEpoch` 递增）即刻清空内存，杜绝共享终端残留。
- **固定板服务端持久化**：`services/platform-api` 新增迁移 `0022_clipboard_pinboards.sql`（`clipboard_pinboards` 与 `clipboard_pins`，通过复合外键 `(pinboard_id, user_id)` 在数据库约束层根绝跨用户 IDOR，行锁事务限制单用户最多 `12` 个固定板 / `200` 条固定项），暴露 `/api/v1/me/clipboard*` 7 个接口（首次点击图钉自动创建默认「常用片段」看板）并同步导出至 OpenAPI 3.1 与 `@swhi/api-client`。
