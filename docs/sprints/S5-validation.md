# S5 Validation — System SDK 与 Application Host 验收证据

> **阶段**：Sprint 5  
> **日期**：2026-12-07  
> **状态**：**PASS**

## 1. 验收矩阵状态

| ID | 验收项 | 状态 | 证据与说明 |
|---|---|---|---|
| T13（契约/单测） | 独立构建的 `@swhi/system-sdk` 完整握手、标题、主题、深链、通知与上下文契约 | **PASS** | `packages/system-sdk/src/sdk.test.ts` 全绿；`examples/sdk-test-app` 仅依赖 `@swhi/system-sdk` 通过 `check:boundaries` 与 `vite build` |
| T14 | 错误 origin/source/nonce/version、越权 capability、超 64 KiB 报文、超时均拒绝 | **PASS** | `apps/system/src/application-host/host-rpc-bridge.test.ts` 对抗性测试全部拒绝 |
| T15 | 窗口关闭/注销吊销端口，旧端口后续 RPC 不得修改状态 | **PASS** | `host-rpc-bridge.test.ts` 验证 `dispose()` 后旧端口调用无效 |
| T19（Host） | iframe 握手超时自动进入受控失败态并展示重试/关闭，不拖垮桌面 | **PASS** | `host-rpc-bridge.test.ts` + `EmbeddedAppHost.tsx` + `?simulate=hang` 故障注入就绪 |

## 2. 实际执行命令与覆盖率

- `pnpm --filter @swhi/system-sdk exec vitest run --coverage` → Branch ≥ 80%（含 client、define-app、errors、transport）
- `pnpm --filter @swhi/system test` → `host-rpc-bridge.test.ts` 3/3 PASS
- `pnpm check` → 全部 8 个 workspace 包绿灯

## 3. 交付物

- `packages/system-sdk/src/{define-app,client,errors,index,transport/port-transport}.ts`
- `apps/system/src/application-host/{host-rpc-bridge,host-rpc-bridge.test,EmbeddedAppHost}.ts(x)`
- `examples/sdk-test-app/src/App.tsx`（独立 origin `http://127.0.0.1:5174`）
- `docs/adr/ADR-004-application-host-and-trust-boundary.md`、`docs/adr/ADR-006-sdk-protocol-and-capabilities.md`、`docs/sdk/integration-guide.md`
