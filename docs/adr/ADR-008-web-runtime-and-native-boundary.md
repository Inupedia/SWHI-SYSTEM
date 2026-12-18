# ADR-008：Web Runtime 适配与未来 Tauri 2 迁移边界

- **状态**：已采纳
- **日期**：2026-12-07
- **相关规范**：[`docs/architecture/overview.md`](../architecture/overview.md)

## 背景

SWHI System 坚持 Web First / Native Ready，但 Phase 1 明确不引入 Tauri CLI、Rust 工具链或原生插件。需要以最小抽象代价把浏览器 I/O 与未来原生桌面能力隔离，避免污染 Core 或伪造未实现能力。

## 决策

1. **集中化 Runtime Ports（`@swhi/system-runtime`）**：定义 `SystemRuntime` 契约，包含 `getCapabilities()`、`storage`（按用户隔离的非权威偏好缓存）、`clipboard`、`externalLinks`、`notifications`、`lifecycle`（在线状态、可见性、窗口尺寸、跨标签页信号）以及 `native`（原生能力占位）。
2. **明确拒绝而非伪装**：Web Runtime 中 `localFilesystem`、`localProcess`、`localSandbox` 恒为 `false`；调用未支持的原生方法统一抛出 `RuntimeError('NOT_SUPPORTED', ...)`。
3. **资源与配置自包含**：禁止在代码中硬编码内网域名或外链 CDN 字体；API base 与允许 App origins 全部通过环境配置注入。
4. **不在 Phase 1 宣称跨平台 WebView 已验收**：使用 Playwright Chromium + WebKit 进行兼容性预筛，真实的 WebView2 / WKWebView / Tauri Capabilities / 跨站 Cookie 与原生安全存储在未来独立桌面阶段验收。

## 后果

- Core 100% 与浏览器解耦，T23 边界检查自动保证仓库内无 Tauri/Rust 泄漏代码。
