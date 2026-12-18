# ADR-004：应用宿主模型（独立 Origin iframe）、CSP 与信任边界

- **状态**：已采纳
- **日期**：2026-12-07
- **相关规范**：[`docs/security/threat-model.md`](../security/threat-model.md)

## 背景

企业未来将有 20+ 独立业务系统接入 SWHI System，需要防止单个业务应用异常拖垮桌面，且业务系统与桌面代码库、构建周期与发布节奏必须完全解耦。

## 决策

1. **V1 唯一业务宿主模式为独立 Origin `iframe`**：生产环境中 System Shell 与 Platform API 同源，业务 App 部署在受控独立 origin（如 `https://production.apps.example.internal`），测试环境使用独立端口 origin（`http://127.0.0.1:5174`）验证跨域握手。
2. **严控 iframe `sandbox` 与 CSP**：
   - 默认仅启用 `allow-scripts`（及按 Manifest 声明的 `allow-forms`）；禁止默认开启 `allow-top-navigation`、`allow-popups`、`allow-downloads`。
   - 跨源可信业务 App 如需自身 Cookie/Storage，必须经管理员显式审计后配置 `sandbox.allowSameOrigin: true`；明确同源 `iframe` 不构成安全隔离。
   - Platform API 响应下发 `Content-Security-Policy` 含 `frame-ancestors 'none'` 与白名单 `frame-src`。
3. **身份不透传**：Host 绝不通过 SDK 传递 Cookie、access token 或 refresh token，也不以 Host 声称的身份代替业务 App 后端鉴权。未来 Production Management 接入时另行通过独立 ADR 选定企业 SSO/OIDC 联邦方式。
4. **故障与指针隔离**：跨源 iframe 不依赖 DOM `load` 探测，而是以 SDK 握手/ready 状态为准；超时后展示可控错误态与重试/关闭按钮。窗口拖拽与缩放期间在 iframe 上方挂载临时 pointer shield，避免跨源 iframe 吞噬指针事件。

## 后果

- 业务系统仅需安装 `@swhi/system-sdk`，无需了解桌面内部实现或 React 版本。
- 业务应用无响应或崩溃被严格隔离在单个窗口内。
