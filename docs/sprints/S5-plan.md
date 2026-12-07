# S5 Plan — System SDK、Application Host 与独立 Origin 验证应用

> **阶段**：Sprint 5  
> **参考计划**：`plan.md` §7、§12 (T13, T14, T15, T19)、§13  
> **日期**：2026-12-07

## 1. 目标与范围

1. 完善 `@swhi/system-sdk`（零 React/Core 依赖，独立构建与类型导出）：
   - `defineWorkspaceApp(manifest)`（基于 `AppManifestSchema` 校验）
   - `transport/port-transport.ts`（`postMessage` 接收 `MessageChannel` 专用 `MessagePort`、精确 `hostOrigin` / `window.parent` 校验、64 KiB 报文上限、超时与断连清理）
   - `createWorkspaceClient()`：完整 V1 能力门面（`app.getBootInfo`、`app.ready`、`window.*`、`theme.get/subscribe`、`notification.create`、`context.publish`、`navigation.onOpenRoute`、`session.getUserSummary`、`dispose`）
2. 实现 `apps/system/src/application-host/`：
   - `HostRpcBridge`：每次挂载生成随机 `nonce`、精确 `targetOrigin` 握手、单次握手校验、协议版本校验、大小限制、频率限制、能力交集鉴权、窗口所有权绑定、ready 前有界路由队列、关闭/导航/注销即刻吊销端口。
   - `EmbeddedAppHost.tsx`：受控 `sandbox` iframe、握手超时故障隔离与重试、主题/路由同步（同 App 路由变更不重挂载 iframe）。
   - 接入 `WindowLayer.tsx`。
3. 构建独立 origin 验证应用 `examples/sdk-test-app`（运行在 `http://127.0.0.1:5174`，仅依赖 `@swhi/system-sdk`），支持握手、标题修改、主题订阅、深链接收、通知创建、上下文发布、未保存修改关闭拦截与 `?simulate=hang` 超时故障注入。
4. 编写 SDK 单元测试与 Host 对抗性 RPC 测试（覆盖 T13、T14、T15，SDK 分支覆盖率 ≥ 80%）。
5. 落盘 `ADR-004`、`ADR-006` 与 `docs/sdk/integration-guide.md`。

## 2. 退出门槛（Exit Gate）

- [ ] `@swhi/system-sdk` 与 `HostRpcBridge` 单测与对抗测试全绿（T14/T15 全部负例拒绝）。
- [ ] `examples/sdk-test-app` 仅依赖 `@swhi/system-sdk`，`pnpm check` 全绿。
- [ ] `ADR-004`、`ADR-006`、`docs/sdk/integration-guide.md` 落盘完成。
