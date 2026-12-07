# SWHI System SDK 接入开发指南（V1）

> **包名**：`@swhi/system-sdk`  
> **协议**：`swhi.workspace` v1（`MessageChannel` / `MessagePort`）  
> **目标受众**：未来接入 SWHI System 的 20+ 独立业务系统开发团队

## 1. 接入架构与信任边界

- 业务应用独立构建、独立部署于受控独立 origin（例如 `https://s01.apps.example.internal`），由 SWHI System 的 `Application Host` 通过沙箱 `iframe` 挂载。
- 业务应用 **只需安装 `@swhi/system-sdk`**，严禁引用 `apps/system`、`@swhi/system-core` 或 `@swhi/system-runtime` 内部源码。
- **身份与授权边界**：Host 绝不通过 SDK 透传 Cookie、access token 或 refresh token；业务应用的后端接口鉴权必须由业务自身（或未来企业 SSO 联邦）独立保障。
- **能力最小权限（Default Deny）**：应用实际可执行的方法取 `Manifest 声明 ∩ 管理员授予 ∩ Host 支持` 交集，未授权调用返回 `WorkspaceSdkError('CAPABILITY_DENIED')`。

## 2. Manifest 规范（Schema v1）

管理员通过 `PUT /api/v1/admin/apps/:appId` 注册应用清单，必须通过 `AppManifestSchema` 校验：

```json
{
  "schemaVersion": 1,
  "id": "s01.production",
  "version": "1.0.0",
  "name": "生产项目管理系统",
  "description": "工程项目计划、台账与成果管理",
  "aliases": ["xiangmu", "s01", "project"],
  "icon": "icon:projects",
  "category": "engineering",
  "entry": "https://s01.apps.example.internal/",
  "allowedOrigins": ["https://s01.apps.example.internal"],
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
    "allowSameOrigin": false,
    "allowForms": true
  },
  "capabilities": ["window:title", "window:control", "theme:read", "navigation:receive"],
  "sdkVersion": { "min": 1, "max": 1 }
}
```

## 3. 快速接入示例

```ts
import { createWorkspaceClient, WorkspaceSdkError } from '@swhi/system-sdk';

const client = await createWorkspaceClient({
  timeoutMs: 10_000,
  // 生产环境强烈建议锁定可信桌面 Host origin
  allowedHostOrigins: ['https://workspace.example.internal'],
});

const boot = await client.app.getBootInfo();
const unsubTheme = client.theme.subscribe((next) => {
  applyTheme(next.resolvedTheme, next.reducedMotion);
});
const unsubNav = client.navigation.onOpenRoute((route) => {
  router.navigate(route);
});

await client.window.setTitle('项目概况');

// 卸载/页面退出时务必清理资源
window.addEventListener('beforeunload', () => {
  unsubTheme();
  unsubNav();
  client.dispose();
});
```

## 4. V1 方法与能力权限矩阵

| 方法 / 订阅 | 所需 Capability | 行为与限制 |
|---|---|---|
| `app.getBootInfo()` | 无（基础握手） | 返回 `appId`、`instanceId`、有效能力列表、`initialRoute`、主题与语言；不含任何认证凭据 |
| `app.ready()` | 无（默认由 `createWorkspaceClient` 自动调用） | 通知宿主就绪并释放待投递深链队列 |
| `window.setTitle(title)` | `window:title` | 更新当前窗口标题（纯文本，限 120 字符），不可修改其他窗口 |
| `window.setDirty(dirty)` | `window:control` | 声明未保存状态；用户关闭窗口时宿主弹出确认框，绝不静默提交 |
| `window.minimize() / focus() / requestClose()` | `window:control` | 仅作用于当前窗口实例 |
| `theme.get() / theme.subscribe(cb)` | `theme:read` | 读取并实时订阅宿主浅色/深色与 `reducedMotion` 偏好 |
| `notification.create({ title, body, route? })` | `notification:create` | 发送仅归属当前用户的低信任 UI 消息，限长防频控，严禁当作正式审批证据 |
| `context.publish(ref)` | `context:write` | 发布有限结构化对象引用（≤12 标量字段），按窗口与会话隔离 |
| `navigation.onOpenRoute(cb)` | `navigation:receive` | 接收 `/open?app=<id>&route=<encoded>` 校验后的相对路由，不重挂载 iframe |
| `session.getUserSummary()` | `session:summary` | 返回脱敏用户摘要（`id`、`login`、`displayName`），严禁用于替代 App 后端鉴权 |

## 5. 标准错误码

`UNAUTHORIZED` · `CAPABILITY_DENIED` · `INVALID_ARGUMENT` · `UNSUPPORTED_VERSION` · `NOT_SUPPORTED` · `TIMEOUT` · `DISCONNECTED` · `RATE_LIMITED` · `PAYLOAD_TOO_LARGE` · `INTERNAL`

## 6. 业务应用响应头要求

业务应用静态托管或反向代理必须设置：

```http
Content-Security-Policy: frame-ancestors https://workspace.example.internal;
```
