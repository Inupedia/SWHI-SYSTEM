# S8 — Phase 1.1 系统硬化与业务接入就绪验收报告

> **审阅基准**：提交 `829572c` 深度架构审阅意见（P0-01～P0-04、P1-01～P1-04、P2）+ Dock 悬停标签视觉修复  
> **执行日期**：2026-12-07  
> **执行环境**：macOS arm64 (10 vCPU / 16 GiB RAM) · Node v22.22.2 · PostgreSQL 16.8 (`swhi_system_test` 专用测试库) · Playwright Chromium & WebKit  
> **结论定位**：**Phase 1.1 工程基线验收通过（具备进入 Phase 2 接入 Production Management 的工程与安全边界条件）**；本报告基于本机实测与 CI 配置核验，**不宣称已完成企业正式生产安全认证**（企业上线仍须完成企业 OIDC/LDAP 身份源对接、独立第三方渗透测试与生产 SRE 签收）。

---

## 一、审阅整改项逐项核验（P0 / P1 / P2 + UI）

| 编号 | 整改目标 | 关键代码与契约落点 | 验证方式与真实结果 | 状态 |
|---|---|---|---|---|
| **UI-Dock** | 修复 Dock hover 悬浮标签文字不可见（Tailwind v3 无效透明度 `/88`、`/18`） | `apps/system/src/dock/Dock.tsx`（改为标准 `bg-neutral-950/95`、`border-white/20`、`z-50`、`data-testid="*-tooltip"`） | Playwright Chromium + WebKit 实测悬停 `dock-launchpad`，断言 `opacity === 1`、非透明深底与可读文字 `"启动台"`，并复核截图 `swhi-dock-hover-chromium-1366x768.png` | **PASS** |
| **P0-01** | 彻底消除 CI 假通过与 PG 集成测试静默跳过；强制专用 `_test` 测试库隔离；移除安全审计 `\|\| true` | `services/platform-api/src/db/test-db-guard.ts`、`services/platform-api/src/platform-api.test.ts`、`infra/postgres/init-roles.sql`、`turbo.json`、`.github/workflows/ci.yml`、`playwright.config.ts` | ① 停库实测 `platform-api.test.ts` 主动抛 `ECONNREFUSED` 失败（不再假绿）；② 非 `_test` 库名被 `[SAFETY GUARD]` 拦截；③ `swhi_system_test` 上 6/6 PG 集成测试全过；④ CI 已纳入真实 PG 16 迁移与集成测试、Chromium+WebKit E2E、产物洁净扫描、严格 `pnpm audit --prod --audit-level=high`（无 `\|\| true`） | **PASS** |
| **P0-02** | 明确并实现跨应用可信身份兑换机制，严禁业务后端轻信前端 `userId` 或向 iframe 暴露平台 Session Token | `docs/adr/ADR-011-cross-app-trusted-identity-and-production-auth.md`、`packages/system-contracts/src/auth-ticket.ts`、`services/platform-api/migrations/0002_launch_tickets.sql`、`services/platform-api/src/auth/launch-ticket-routes.ts` | `platform-api.test.ts` 实测 `POST /api/v1/apps/:appId/launch-ticket` 签发 30s 一次性票据（仅存 SHA-256），服务端 `POST /api/v1/internal/launch-tickets/redeem` 校验 `X-SWHI-Service-Secret` 与 `audienceOrigin`，错误密钥 `401`、错误受众 `401`、合法 BFF 核销 `200`、二次重放 `401` | **PASS** |
| **P0-03** | 消除 `AppManifest` 沙箱默认值与 SDK 握手策略冲突，显式拆分三种应用信任模式 | `packages/system-contracts/src/app.ts`（`trustMode`: `trusted_internal` / `restricted_external` / `external_link` + `.superRefine`）、`services/platform-api/src/catalog/routes.ts`、`apps/system/src/application-host/EmbeddedAppHost.tsx` | 契约单测（8/8 PASS）与 API 集成测试验证：`trusted_internal` 强制独立 Origin 且 `allowSameOrigin: true`；`external_link` 禁开 iframe 与 SDK 能力；`restricted_external` 返回 `400 UNSUPPORTED_TRUST_MODE`；同源嵌入被宿主硬拒绝 | **PASS** |
| **P0-04** | 引入 `sessionEpoch` 与 `windowGeneration`，完整覆盖 iframe 内部刷新重握手、锁屏冻结、权限实时撤销与目录刷新保活 | `apps/system/src/application-host/host-rpc-bridge.ts`、`apps/system/src/application-host/EmbeddedAppHost.tsx`、`apps/system/src/services/workspace-controller.ts`、`packages/system-sdk/src/transport/port-transport.ts`、`examples/sdk-test-app/src/App.tsx` | ① 单元测试验证 `setFrozen(true)` 拒绝入站 RPC 为 `UNAUTHORIZED` 并静默抑制出站事件；② Playwright Chromium + WebKit 实测跨源 iframe 内点击 `window.location.reload()` 自动重建新代际握手并成功更新标题；③ 锁屏挂载冻结遮罩、解锁后不中断在线 `MessagePort` 并恢复 RPC；④ DB 撤销授权并触发可见性刷新后，运行中窗口、Dock 图标与对应业务小组件自动关闭移除 | **PASS** |
| **P1-01** | 在保持唯一权威 Zustand Vanilla Store 的前提下，按域拆分 `create-system.ts` 并瘦身 `workspace-controller.ts` | `packages/system-core/src/{core-context.ts,create-system.ts,applications/commands.ts,windows/commands.ts,overlays/commands.ts,context/commands.ts}`、`apps/system/src/services/pending-deep-link.ts` | `create-system.ts` 从 29 KB 瘦身为 ~95 行装配入口；`@swhi/system-core` 覆盖率 **Stmts 95.72% / Branch 81.81% / Funcs 98.43%**；`pnpm check:boundaries` 全绿 | **PASS** |
| **P1-02** | 将硬编码 Widget 演进为后端授权驱动的动态 Widget Registry + 标准渲染器 + 受控后端 Data Provider | `packages/system-contracts/src/widget.ts`、`services/platform-api/src/widgets/widget-routes.ts`、`apps/system/src/widgets/{ProviderBackedWidgetView.tsx,widget-registry.ts,WidgetBoard.tsx}` | Playwright Chromium + WebKit 实测：**在从未打开 `example.sdk-test` 应用窗口的情况下**，成功添加该应用在 Manifest 中声明的小组件 `sdk-test.app-summary`，通过通用受控 Provider `app.notification-summary` 拉取真实后端指标并渲染；产物扫描确认 `platform-api/dist` 零测试应用 ID 污染 | **PASS** |
| **P1-03** | 制定统一业务待办聚合契约与 `TodoAggregatorService`，与低信任通知严格分离且零伪造数据 | `docs/adr/ADR-012-widget-registry-and-todo-provider-boundary.md`、`packages/system-contracts/src/todo.ts`、`services/platform-api/src/todos/todo-routes.ts` | `platform-api.test.ts` 实测 `GET /api/v1/me/todos` 默认返回空列表（零编造待办）；`TodoAggregatorService` 实测过滤越权 `appId` 冒充项并隔离故障 Provider 为 `degraded` | **PASS** |
| **P1-04** | 动态化 Nginx CSP `frame-src` 与 `ALLOWED_APP_ORIGINS` 同步；清理公共仓库中所有私有局域网 IP 与服务器路径 | `infra/proxy/nginx.local-server.conf.template`、`infra/proxy/nginx.sdk-test-app.conf.template`、`infra/compose.local-server.yml`、`scripts/deploy-local.sh`、`.env.deploy.example`、`.gitignore`、`README.md` | `git grep` 确认跟踪文件零私有内网 IP/个人路径；私有配置收口至 gitignored `.env.deploy.local`；API 集成测试验证未入 `ALLOWED_APP_ORIGINS` 的 Manifest 返回 `400 ORIGIN_NOT_ALLOWLISTED` | **PASS** |
| **P2** | 真机浏览器全量回归、多轮 iframe 窗口开关 DOM 回收检查、性能与隔离恢复演练、文档同步与 `ssh local` 更新部署 | `tests/e2e/system.e2e.spec.ts`、`docs/{architecture,sdk,security,operations,progress.md}`、`docs/sprints/S8-hardening-validation.md` | Chromium（33.5s）+ WebKit（17.3s）全过；8 轮连续跨源 iframe 窗口开关后 `iframe` 与窗口 DOM 节点均归 `0`；50 并发读取 P95 **53.50ms**（目标 `<300ms`）；隔离库恢复演练通过（2 个迁移完整恢复） | **PASS** |

---

## 二、真机 E2E 实测暴露并修复的真实缺陷记录

本轮通过真实 Chromium + WebKit 端到端测试而非 Mock 假测，捕获并根治了 4 个高隐蔽度工程缺陷：

1. **Dock 悬停标签透明不可见**：Tailwind v3 默认不生成 `/88`、`/18` 透明度类，导致 tooltip 丢失背景色；已统一改为标准 `bg-neutral-950/95` + `border-white/20` 并纳入 E2E 计算样式断言。
2. **React 18 `<StrictMode>` 跨源握手竞态**：开发态双次 mount 导致二次 `handshake:ready` 提前销毁进行中 `MessageChannel`；已为 `@swhi/system-sdk` 增加 `AbortSignal` + `queueMicrotask` 单次发送保护，并在 `EmbeddedAppHost` 忽略进行中的重复 `handshake:ready`。
3. **目录刷新误杀在线 `MessagePort`**：解锁或切回标签页触发 `refreshCatalog()` 返回新的 `grantedApp` 对象引用时，原先 `useEffect` 依赖原对象引用导致静默重建 Bridge 而未重建 iframe；已改为按稳定 `appConfigKey`（`id + revision + grantedCapabilities + trustMode`）触发同步重建，确保无变更刷新零断连。
4. **Chromium iframe 内部重载自源 `document.referrer` 陷阱**：Chromium 在 iframe 调用 `window.location.reload()` 后会将 `document.referrer` 指向 iframe 自身 Origin，导致 SDK 向 `window.parent` 发送 `handshake:ready` 时目标 Origin 错配被丢弃；已在 `port-transport.ts` 显式过滤 `refOrigin === window.location.origin`。

---

## 三、全量验证命令与实测结果

| 检查命令 | 实测结果 | 备注 |
|---|---|---|
| `pnpm check:boundaries` | **PASS** | 8 个 workspace 包依赖 DAG 无环，Headless Core / SDK / Platform API 边界纯净 |
| `pnpm lint` | **PASS** | 0 errors, 0 warnings |
| `pnpm typecheck` | **PASS** | 8/8 包严格 TypeScript 校验通过 |
| `pnpm test` | **PASS** | 全工作区单测 + 契约测试 + `HostRpcBridge` 对抗测试 + 真实 `swhi_system_test` PostgreSQL 6/6 集成测试通过 |
| `pnpm build` | **PASS** | 8/8 包生产构建通过 |
| `node scripts/verify-prod-artifacts.mjs` | **PASS** | 25 个生产构建产物零测试 fixture、零密钥、零测试应用 ID |
| `pnpm audit --prod --audit-level=high --registry=https://registry.npmjs.org` | **PASS** | `No known vulnerabilities found`（无 `\|\| true`） |
| `pnpm test:e2e` | **PASS** | Chromium (33.5s) + WebKit (17.3s) 2/2 全链路通过（含离线业务小组件、Dock tooltip、iframe 重载、锁屏冻结、动态撤销、8 轮 DOM 回收） |
| `node scripts/perf-and-backup-drill.mjs` | **PASS** | 50 并发 450 请求 0 失败（P50 9.26ms / P95 53.50ms / P99 82.63ms）；Argon2id P95 51.11ms；隔离库恢复 50 用户 / 2 迁移完整通过 |

---

## 四、诚实边界说明（未宣称事项）

- **尚未接入企业正式 IdP**：当前为本地 Argon2id 账号体系 + 面向业务 BFF 的 Launch Assertion Ticket 兑换机制；企业级 LDAP/AD/OIDC SSO 将随企业身份平台选型在后续阶段对接。
- **尚未进行独立第三方渗透测试与长时间压测**：本轮验证覆盖 50 并发短时基线与单机 8 轮跨源窗口开关 DOM 回收，企业正式上线前仍需完成独立安全评估、生产级可观测性接入与多小时耐久压测。
- **业务迁移未越界**：本阶段严格未迁移 Production Management 业务页面、未引入 LLM/Agent/RAG、未引入 Tauri/Rust。
