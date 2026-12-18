# ADR-006：SDK 协议版本、MessagePort RPC 校验、能力授权与深链接

- **状态**：已采纳
- **日期**：2026-12-07
- **相关规范**：[`docs/sdk/integration-guide.md`](../sdk/integration-guide.md)

## 背景

桌面宿主与独立构建的业务应用之间需要长期稳定、向后兼容、可校验且抗伪造的通信协议。

## 决策

1. **协议与版本协商**：协议标识 `swhi.workspace`，当前版本 `1`（由 Manifest `sdkVersion: { min, max }` 与握手载荷共同校验），不支持版本明确返回 `UNSUPPORTED_VERSION`。
2. **专用 `MessageChannel` 握手**：
   - 宿主每次挂载应用生成独立随机 `nonce` 并创建 `MessageChannel`，以精确 `targetOrigin`（严禁使用 `*`）向 `iframe.contentWindow` 发送 `handshake:init` 并移交 `port2`。
   - 仅接受来自预期 `contentWindow` 且 `event.origin` 命中 Manifest `allowedOrigins` 的一次有效握手；重复握手、错误 `nonce`、超 64 KiB 载荷、超频调用均拒绝。
3. **默认拒绝的能力交集模型**：有效能力 = `Manifest 声明 ∩ 管理员授予 ∩ Host 支持`。客户端不得在请求中指定其他 `windowId`、`appId` 或 `userId`，所有调用绑定至端口所属窗口实例。
4. **深链与未保存关闭保护**：
   - 规范入口 `/open?app=<id>&route=<encoded-relative-route>`，严格校验相对路径（拒绝协议相对 URL、`..`、`javascript:`/`data:`）。
   - 同一应用路由变化通过 `navigation.openRoute` 事件推送，不强制重挂载 iframe；应用 ready 前最多缓存 5 条待导航路由。
   - 应用可通过 `window.setDirty(true)` 声明未保存修改，宿主关闭前弹窗由用户显式确认，绝不静默保存或自动提交。

## 后果

- SDK 与 Transport 解耦，支持纯 Node 单元/对抗测试，且未来迁移原生桌面壳时业务应用调用代码无需重写。
