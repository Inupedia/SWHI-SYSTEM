# SWHI System SDK 接入开发指南（V1）

> **包名**：`@swhi/system-sdk`  
> **协议**：`swhi.workspace` v1（`MessageChannel` / `MessagePort`）  
> **目标受众**：未来接入 SWHI System 的 20+ 独立业务系统开发团队

## 1. 接入架构与信任边界

- 业务应用独立构建、独立部署于受控独立 origin（例如 `https://production.apps.example.internal`），由 SWHI System 的 `Application Host` 通过沙箱 `iframe` 挂载，且 origin 必须列入部署侧 `ALLOWED_APP_ORIGINS` 白名单（与反向代理 CSP `frame-src` 同步）。
- 业务应用 **只需安装 `@swhi/system-sdk`**，严禁引用 `apps/system`、`@swhi/system-core` 或 `@swhi/system-runtime` 内部源码。
- **身份与授权边界（见 ADR-011 / ADR-022 / ADR-023）**：
  - Host **绝不**通过 SDK 透传平台 Session Cookie、access token 或企业上游 Bearer Token。
  - `session.getUserSummary()` 与 `session.getPermissions()` 仅用于前端界面展示与交互引导，**严禁**作为业务后端接口的认证或越权校验依据。
  - 业务系统（如 Production Management、Files、Message、App Factory）统一通过 `session.getLaunchTicket()` 申请 30 秒一次性 Launch Assertion Ticket，由各自业务 BFF 经独立服务凭据向 Platform API 原子核销并签发隔离的 host-only `HttpOnly` Cookie，且在受保护请求前逐请求核验平台会话族与锁屏状态；若需访问企业上游，必须由后端经 ADR-023 受控代理完成。详见 [ADR-011](../adr/ADR-011-cross-app-trusted-identity-and-production-auth.md)、[ADR-022](../adr/ADR-022-enterprise-login.md) 与 [ADR-023](../adr/ADR-023-enterprise-upstream-bff-bridge.md)。
- **显式信任模式（`trustMode`）**：
  - `trusted_internal`（默认支持）：经过审核的独立 Origin 企业内部应用，必须配置 `sandbox.allowSameOrigin: true` 且严禁与宿主同源，允许建立完整受控 SDK 通信。
  - `external_link`（支持）：在新标签页以 `noopener,noreferrer` 打开，不嵌入 iframe、不建立 SDK 通信（`capabilities` 与 `widgets` 必须为空）。
  - `restricted_external`（默认拒绝）：严格隔离的外部应用模式，未经独立安全评审不得启用。
- **能力最小权限（Default Deny）**：应用实际可执行的方法取 `Manifest 声明 ∩ 管理员授予 ∩ Host 支持` 交集，未授权调用返回 `WorkspaceSdkError('CAPABILITY_DENIED')`。

## 2. Manifest 规范（Schema v1）

管理员通过 `PUT /api/v1/admin/apps/:appId` 注册应用清单，必须通过 `AppManifestSchema` 校验：

```json
{
  "schemaVersion": 1,
  "id": "production.management",
  "version": "1.0.0",
  "name": "生产项目管理系统",
  "description": "工程项目计划、台账与成果管理",
  "aliases": ["xiangmu", "pm", "project"],
  "icon": "icon:projects",
  "category": "engineering",
  "trustMode": "trusted_internal",
  "entry": "https://production.apps.example.internal/",
  "allowedOrigins": ["https://production.apps.example.internal"],
  "defaultRoute": "/projects",
  "window": {
    "defaultMode": "maximized",
    "defaultWidth": 1180,
    "defaultHeight": 760,
    "minWidth": 640,
    "minHeight": 420,
    "singleton": true,
    "resizable": true,
    "maximizable": true
  },
  "sandbox": {
    "allowSameOrigin": true,
    "allowForms": true
  },
  "capabilities": ["window:title", "window:control", "theme:read", "navigation:receive", "session:summary", "files:pick", "files:open", "files:preview", "files:reveal"],
  "widgets": [
    {
      "id": "production.management.project-progress",
      "title": "项目进度",
      "description": "无需打开窗口即可跟踪在建项目的完成率、专业进度与里程碑",
      "rendererKind": "progress",
      "allowedSizes": ["sm", "md", "lg"],
      "defaultSize": "md",
      "dataProviderKey": "production.management.project-progress",
      "allowMultiple": true,
      "refreshIntervalMs": 60000
    }
  ],
  "sdkVersion": { "min": 1, "max": 1 }
}
```

### 2.1 使用 `@swhi/system-sdk/widgets` 声明多尺寸与多实例 Widget

业务应用推荐使用 `defineWidget` 与 `defineAppWidgets` 声明桌面小组件（自动校验命名空间 `<appId>.<name>`、尺寸集合与默认尺寸一致性）：

```ts
import { defineAppWidgets, defineWidget } from '@swhi/system-sdk/widgets';

const recentFilesWidget = defineWidget({
  id: 'files.workspace.recent',
  title: '最近文件',
  description: '最近访问的企业文件',
  rendererKind: 'file-list',
  supportedSizes: ['sm', 'md', 'lg'],
  defaultSize: 'md',
  provider: 'files.workspace.recent',
  views: {
    sm: { renderer: 'metric' },
    md: { renderer: 'list', maxItems: 3 },
    lg: { renderer: 'file-list', maxItems: 6, showOwner: true, showModifiedTime: true },
  },
  refreshInterval: 60_000,
});

export const widgets = defineAppWidgets('files.workspace', [recentFilesWidget]);
```

> 标准网格规格：`sm` 为 `1×1`（`164×164`）、`md` 为 `2×1`（`344×164`）、`lg` 为 `2×2`（`344×344`），格距 `16px`。支持 `metric`、`list`、`timeline`、`progress`、`file-list`、`chart`、`calendar`、`activity`、`quick-actions` 等标准模板；详情参见 [ADR-024](../adr/ADR-024-desktop-widget-system-v2.md)。

### 2.2 接入统一 AI 平台：明确区分「工具提供方」与「模型消费方」

所有平铺业务应用均无需各自维护模型供应商密钥或重复开发聊天窗口，统一按职责选择以下两种标准 SDK 接入模式（可同时启用，详见 [ADR-035](../adr/ADR-035-unified-ai-platform-and-ioc-actions.md)）：

#### 模式 A：工具提供方（业务应用向 Spotlight / Message / AI 工作台暴露受控业务能力）

只需完成工具声明、业务 Handler 与 `kind: "ai-tools"` 服务端点配置，无需修改 `ai-api`、`platform-api`、智能体管理后台、`Spotlight` 或 `Message`：

1. **Manifest 工具声明（`@swhi/system-sdk/ai-tools`）**：声明查询（`query`）、两阶段变更（`mutation`）或客户端界面动作（`ui_action`）及标准卡片渲染器（`file-list` / `stats` / `mutation-plan` / `resource-list` / `markdown`）：

```ts
import { defineAiTool, defineAppAiTools } from '@swhi/system-sdk/ai-tools';

export const myAppAiTools = defineAppAiTools('archive.management', [
  defineAiTool({
    id: 'archive.management.stats',
    title: '案卷归档统计',
    description: '按项目或年度统计已归档与待校审案卷数量及占比',
    kind: 'query',
    requiredPermission: 'archive:read',
    resultRenderer: 'stats',
    parameters: {
      year: { type: 'integer', description: '统计年份' },
    },
  }),
]);
```

2. **挂载业务 Handler 与配置 `ai-tools` 端点（`@swhi/service-kit`）**：在业务服务挂载 `registerAppAiToolRoutes`（自动提供 `/api/v1/internal/ai-tools/execute`、Bearer 校验、Schema 校验、触发者身份透传及 `plan -> ref1.<planId>.<sig> -> commit` 持久化租约双阶段防护），并在平台 `APP_PROVIDER_ENDPOINTS` 注册 `kind: "ai-tools"` 端点（工具返回长文档正文时建议同时填充 `evidence` 覆盖度收据）：

```ts
import { defineBackendAiTool, registerAppAiToolRoutes } from '@swhi/service-kit';

registerAppAiToolRoutes(app, {
  providerToken: config.providerToken,
  tools: [
    defineBackendAiTool(myAppAiTools[0]!, async ({ actor }) => ({
      ok: true,
      summary: `已按 ${actor.login} 权限汇总案卷统计`,
      output: {
        renderer: 'stats',
        title: '案卷归档统计',
        metrics: [{ label: '已归档案卷', value: '128 卷', tone: 'brand' }],
      },
      clientActions: [],
    })),
  ],
});

// APP_PROVIDER_ENDPOINTS 新增独立 ai-tools Provider 即可自动获得执行路由：
// [{ "kind": "ai-tools", "id": "archive-ai-tools", "appId": "archive.management",
//    "endpoint": "http://archive-api:3010/api/v1/internal/ai-tools/execute", "token": "<32+ chars>" }]
```

3. **前端实时上下文与客户端工具注册（`@swhi/system-sdk`）**：打开应用时调用 `client.context.publish(ref)` 发布当前目录/选中项/项目上下文，按需调用 `client.ai.registerTools({ ... })` 响应宿主转发的客户端界面操作（参考现役样板 `services/file-api/src/routes/ai-tools/index.ts` 与 `services/production-api/src/routes/ai-tools.ts`）。

#### 模式 B：模型消费方（业务应用主动调用统一 AI 推理、流式生成或智能体清单）

当业务应用自身界面需要调用大模型（如表单智能填写、专业摘要辅助）时，通过 `@swhi/service-kit` 的 `registerAppAiBridgeRoutes` 在本应用 BFF 一行挂载 `/api/v1/ai-bridge/{agents,completions,stream}`，前端使用 `@swhi/system-sdk` 的 `createAiBridgeClient()` 同源调用，统一复用 `services/ai-api` 的应用授权、角色限制、Token 预算与用量审计（参考契约测试 `packages/service-kit/src/ai-bridge-kit.test.ts`）：

```ts
// 1. 业务服务 BFF（@swhi/service-kit）
import { createAiInternalClient, registerAppAiBridgeRoutes } from '@swhi/service-kit';

const aiInternalClient = createAiInternalClient({
  aiApiInternalUrl: config.aiApiInternalUrl,
  internalToken: config.aiInternalToken,
  callerAppId: 'archive.management',
});
registerAppAiBridgeRoutes(app, {
  callerAppId: 'archive.management',
  aiClient: aiInternalClient,
  authenticateRequest: (req, reply, { requireCsrf }) =>
    requireAppSession(req, reply, { requireCsrf, requiredPermission: 'ai:invoke' }),
});

// 2. 业务前端（@swhi/system-sdk）
import { createAiBridgeClient } from '@swhi/system-sdk';

const aiBridge = createAiBridgeClient({ getCsrfToken: () => session.csrfToken });
const result = await aiBridge.complete({
  role: 'chat',
  messages: [{ role: 'user', content: '提炼本案卷归档摘要' }],
});
```

## 3. 快速接入示例（含主题适配器与 React StrictMode 兼容）

```ts
import { createWorkspaceClient, WorkspaceSdkError } from '@swhi/system-sdk';
import { bindWorkspaceTheme, shadcnAdapter } from '@swhi/system-theme-adapters';

// 在 React useEffect 中建议传入 AbortController.signal，确保 StrictMode 卸载时安全中止握手
const ac = new AbortController();
const client = await createWorkspaceClient({
  timeoutMs: 10_000,
  signal: ac.signal,
  // 生产环境强烈建议锁定可信桌面 Host origin
  allowedHostOrigins: ['https://workspace.example.internal'],
});

const boot = await client.app.getBootInfo();
// 推荐通过 @swhi/system-theme-adapters 一行绑定全量主题（深浅色、强调色、材质、字号、高对比度与减弱动效）
const unbindTheme = bindWorkspaceTheme(client, {
  adapters: [shadcnAdapter],
});
const unsubNav = client.navigation.onOpenRoute((route) => {
  router.navigate(route);
});

// 注册应用内 Spotlight 命令（⌘K 全局搜索命中后经 onExecuteCommand 回调）
await client.spotlight.setCommands([
  { id: 'open-projects', title: '全部项目', keywords: ['xiangmu', 'projects'] },
]);
const unsubSpotlight = client.spotlight.onExecuteCommand(async (invocation) => {
  if (invocation.commandId === 'open-projects') {
    router.navigate('/projects');
    return { status: 'executed' };
  }
  return { status: 'not_found' };
});

await client.window.setTitle('项目概况');

// 卸载/页面退出时务必清理资源；若 iframe 内部调用 window.location.reload()，
// Host 会自动递增 Window Generation、吊销旧端口并重新建立干净的 MessagePort 握手。
window.addEventListener('beforeunload', () => {
  ac.abort();
  unbindTheme();
  unsubNav();
  unsubSpotlight();
  client.dispose();
});
```

> **多框架主题适配（`@swhi/system-theme-adapters`）**：除 React/shadcn 用的 `shadcnAdapter` 外，还提供原生 CSS 变量、Element Plus、Ant Design 及 GIS/ECharts 自定义适配能力（见 [ADR-015](../adr/ADR-015-platform-theme-system.md) / [ADR-033](../adr/ADR-033-theme-system-v3-dynamic-immersion-skins.md)）；业务应用在 Manifest 中声明 `appearance.support: "full"` 即可在切换外观、密度与可选主题指针时保持运行态不重载。

## 4. V1 方法与能力权限矩阵

| 方法 / 订阅 | 所需 Capability | 行为与限制 |
|---|---|---|
| `app.getBootInfo()` | 无（基础握手） | 返回 `appId`、`instanceId`、有效能力列表、`initialRoute`、主题快照与语言；不含任何认证凭据 |
| `app.ready()` | 无（默认由 `createWorkspaceClient` 自动调用） | 通知宿主就绪并释放待投递深链队列 |
| `window.setTitle(title)` | `window:title` | 更新当前窗口标题（纯文本，限 120 字符），不可修改其他窗口 |
| `window.setDirty(dirty, reason?)` | `window:control` | 声明未保存状态；用户关闭窗口时宿主弹出确认框，绝不静默提交 |
| `window.minimize() / focus() / requestClose()` | `window:control` | 仅作用于当前窗口实例 |
| `theme.get() / theme.subscribe(cb)` | `theme:read` | 读取并实时订阅宿主完整主题状态（深浅色、强调色、材质、密度、字号、主题指针/表情开关 `immersion`、高对比度与 `reducedMotion`）；建议配合 `@swhi/system-theme-adapters` 的 `bindWorkspaceTheme` 使用 |
| `notification.create({ title, body, route? })` | `notification:create` | 发送仅归属当前用户的低信任 UI 消息，限长防频控，严禁当作正式审批证据 |
| `context.publish(ref)` | `context:write` | 发布有限结构化对象引用（≤12 标量字段），按窗口与会话隔离 |
| `navigation.onOpenRoute(cb)` | `navigation:receive` | 接收 `/open?app=<id>&route=<encoded>` 校验后的相对路由，不重挂载 iframe |
| `lifecycle.onStateChange(cb) / onFocusChange(cb)` | 无（基础生命周期） | 接收窗口 `active` / `idle`（最小化/恢复）状态切换以及桌面多窗口 `focused`（获焦/失焦）事件 |
| `sync.invalidate(input) / subscribe(topics, cb)`（配套 `subscribeWorkspaceSync`） | 基础握手 + `APP_ALLOWED_SYNC_TOPICS` 域发布白名单 | 向宿主跨窗口同步总线发送轻量领域失效信号（`< 2 KiB`，零业务明文），并订阅来自同桌面其他窗口或平台单流 SSE（`/api/v1/me/events`）的跨应用/跨用户实时失效事件（可见窗 0ms 直推、`idle` 窗恢复合并冲刷，详见 [ADR-038](../adr/ADR-038-cross-app-reactive-sync-bus.md)） |
| `session.getUserSummary()` | `session:summary` | 返回脱敏用户摘要（`id`、`login`、`displayName`、`enterpriseLogin` 等），严禁用于替代 App 后端鉴权 |
| `session.getLaunchTicket()` | `session:summary` | 申请 30 秒一次性 Launch Assertion Ticket，仅用于交由本应用 BFF 向 Platform API 原子核销建立隔离业务会话 |
| `session.getPermissions()` | `session:summary` | 读取当前用户在本应用内获授的细粒度权限码数组（来自企业菜单同步的 `app_grants.granted_permissions`，见 ADR-022），仅作 UI 引导，服务端必须复验 |
| `spotlight.setCommands(items) / open() / onExecuteCommand(fn) / onCancelCommand(fn)` | `navigation:receive` | 向系统全局 Spotlight (`⌘K`) 注册/更新本应用可检索命令（支持 `description`、结构化 `paramsSchema` 及静态 Manifest `mode: 'draft'` 冷启动草稿唤醒），供关键词检索、Spotlight AI 意图解析与 Message 智能体统一调度，始终要求草稿确认回执 `draft_ready`（[ADR-035](../adr/ADR-035-unified-ai-platform-and-ioc-actions.md)） |
| `clipboard.open() / writeText(text) / recordCopy(text) / onPasteText(fn) / getActiveDrag() / onDragStateChange(fn) / completeDrop()` | 无（基础握手，仅限受信任宿主通道单向写入与拖拽/焦点回填） | 唤起系统底部粘贴板抽屉（`⌥⇧V`）、写入剪贴板并同步至宿主剪贴历史（配合 `@swhi/system-ui` `copyTextToClipboard` 兼容 HTTP 局域网复制联动，自动跳过 `password` / `[data-clipboard-sensitive="true"]` 与 `>48 KiB` 负载，子应用不可读取历史），接收 `clipboard.pasteText` 原焦点回填及 `clipboard.dragStateChanged` 跨源拖拽投放状态并经 `clipboard.completeDrop` 回传投放完成收起抽屉（[ADR-036](../adr/ADR-036-system-clipboard-and-pinboards.md)） |
| `contextMenu.open(input) / close() / registerResolver(fn)`（配套 `registerContextMenuResolver` / `installContextMenuGuard`） | 无（基础握手，强制校验最前焦点窗口与 `elementFromPoint` 无遮挡锚点） | 自动在子应用全局接管并屏蔽浏览器原生右键，无损让路局部 `@swhi/system-ui` `ContextMenu`；未命中局部菜单时按 LIFO 求值业务声明式 `registerResolver` 或提取通用输入框/选中文本/安全链接上下文，交由宿主顶层在桌面视口渲染毛玻璃菜单（突破小窗口 `<iframe>` 裁剪且零 React 依赖），支持最多 32 项与 1 级子菜单（[ADR-037](../adr/ADR-037-system-context-menu-and-sdk-protocol.md)） |
| `ai.getAvailability() / openHub({ route? }) / registerTools(handlers)` | `ai:assist`（`registerTools` 仅响应已获授权窗口的宿主 `MessagePort` 调用） | 查询统一 AI 中心（`ai.workspace`）可用态、唤起 AI 中心指定路由，或注册 `executionTarget: 'client'` 的客户端界面 AI 工具处理器 |
| `ai.complete / stream / listAgents`（`createAiBridgeClient`） | 同源业务会话 + CSRF + `ai:invoke` | 由 `transport/http-ai-transport.ts` 经同源业务 BFF `/api/v1/ai-bridge/*` 受控转发至 `services/ai-api`，按应用配额与角色策略执行文本/推理/多模态/结构化调用（浏览器永不直连模型供应商） |
| `files.pick(input)` | `files:pick` | 经 Host 路由至 `files.workspace` 打开受控文件选择器（支持 `projectId` + `category` 直达项目分类目录）并返回 `FileRef[]`；`purpose: 'submission'` 时执行不可变提资版本暂挂并返回精确 `holds`（`holdId` 锁定凭据，零二进制经 `MessagePort`） |
| `files.open(input)` | `files:open` | 经 Host 路由至 `files.workspace` 打开指定 `FileRef` |
| `files.preview(input)` | `files:preview` | 经 Host 路由至 `files.workspace` 触发统一 macOS Quick Look 预览 |
| `files.reveal(input)` | `files:reveal` | 经 Host 路由至 `files.workspace` 在目录树中定位目标资源 |
| `files.upload / download / resolve / getProjectSpace / ensureProjectSpace / getVersions / getLinks / commitBusinessLinks` | 同源业务会话 + CSRF | 由 `transport/http-files-transport.ts`（`createFilesBridgeClient`）经同源业务 BFF `/api/v1/files-bridge/*` 流式上传/下载、解析元数据与提交 `fs_resource_links`（推荐直接配合 `@swhi/system-ui` 的 `FileAttachmentField` 使用，详见 [ADR-027](../adr/ADR-027-unified-files-platform-and-oss-bridge.md)） |
| `files.resolveIntent / cancelIntent` | 仅限 `files.workspace` | 专供受信任文件应用结算或取消 Host 编排的跨应用选文会话（`ALLOWED_FILE_ACTION_APP_IDS` 白名单强制限定） |
| `factory.refreshCatalog / openPreview` | 仅限 `factory.workspace` | 专供 App Factory 触发宿主目录刷新与打开隔离预览窗口（详见 [`docs/app-factory/architecture.md`](../app-factory/architecture.md#41-host-rpc-扩展仅授权-factoryworkspace)） |

## 5. 标准错误码

`UNAUTHORIZED` · `CAPABILITY_DENIED` · `INVALID_ARGUMENT` · `UNSUPPORTED_VERSION` · `NOT_SUPPORTED` · `TIMEOUT` · `DISCONNECTED` · `RATE_LIMITED` · `PAYLOAD_TOO_LARGE` · `INTERNAL`

## 6. 业务应用响应头要求

业务应用静态托管或反向代理必须设置：

```http
Content-Security-Policy: frame-ancestors https://workspace.example.internal;
```
