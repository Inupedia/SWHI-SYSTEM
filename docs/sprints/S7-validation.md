# Sprint 7 验收报告（S7-validation.md）

> **日期**：2026-12-07  
> **验收环境**：macOS arm64 (Apple Silicon, 10 CPUs, 16 GB RAM), Node.js `v22.22.2`, pnpm `10.33.2`, PostgreSQL `16.8-alpine` (Docker `127.0.0.1:54329`), Playwright Chromium (`chromium-1255`) + WebKit (`webkit-2336`)  
> **参考计划**：`plan.md` v1.0（§11–§15）、`docs/sprints/S7-plan.md`、`docs/adr/ADR-010-deployment-performance-and-security-acceptance.md`

---

## 1. T01–T25 全量验收矩阵

> 每项严格记录执行状态（`PASS / FAIL / BLOCKED / NOT RUN`）、验证命令、日期、环境与实际证据路径；不隐瞒已知限制或未认证项。

| ID | 验收场景 | 状态 | 日期 | 验证命令 / 方式 | 证据路径与实测结果 |
|---|---|---|---|---|---|
| **T01** | S0 上游 commit、许可证与资产来源确认；视觉基线可重现 | **PASS** | 2026-12-07 | S0 实测克隆构建 + 6 张原版截图 + 许可证审计 | [`docs/upstream/sources.md`](../upstream/sources.md)、[`docs/upstream/reuse-matrix.md`](../upstream/reuse-matrix.md)、[`docs/upstream/visual-baseline.md`](../upstream/visual-baseline.md)、[`docs/upstream/screenshots/`](../upstream/screenshots/)、[`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md)、[`docs/adr/ADR-001-upstream-selection-and-sync.md`](../adr/ADR-001-upstream-selection-and-sync.md) |
| **T02** | 冻结锁文件安装、边界检查、lint、typecheck、测试、生产构建全绿 | **PASS** | 2026-12-07 | `pnpm install --frozen-lockfile && pnpm check` | 8 个 workspace 包全部通过；ESLint 0 error；`tsc --noEmit` 0 error；Vitest 9 文件 33 用例全绿；生产构建 8/8 成功 |
| **T03** | Core / SDK 零 React/DOM/业务 App 依赖，包依赖 DAG 无环 | **PASS** | 2026-12-07 | `pnpm check:boundaries` + `pnpm --filter @swhi/system-core test` | `scripts/check-boundaries.mjs` 静态依赖图 + 禁入全局检测通过；`core-purity.test.ts` 与 `sdk-baseline.test.ts` 纯 Node 通过 |
| **T04** | 未登录不可访问受保护桌面/API；真实账号成功/失败/限流 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/platform-api test` + `pnpm test:e2e` | 实连 PG 16 验证未登录 `401`、错误密码 `401`、Argon2id 真实登录成功、触发登录限流 `429`（`services/platform-api/src/platform-api.test.ts`） |
| **T05** | 刷新保持合法会话，过期/退出/停用后拒绝 API | **PASS** | 2026-12-07 | `pnpm --filter @swhi/platform-api test` + `pnpm test:e2e` | `page.reload()` 保持会话；退出登录撤销 DB 会话并清理前端状态；禁用账号立即 `401/403` |
| **T06** | 锁屏后受保护 API 拒绝，错误密码无法解锁，正确解锁轮换会话 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/platform-api test` + `pnpm test:e2e` | 锁屏后 `/me/apps` 返回 `423 SESSION_LOCKED`；错密码 `401`；正确密码解锁并轮换会话 Cookie + CSRF Token |
| **T07** | 用户 A/B 配置与通知隔离，跨标签页退出/锁屏同步 | **PASS** | 2026-12-07 | `pnpm test:e2e`（Chromium + WebKit 双 Context / 双 Tab） | Alice/Bob 双账号独立浏览器 Context 验证零数据泄漏；`BroadcastChannel` 实时跨标签页同步锁屏与退出状态 |
| **T08** | Catalog 禁用/撤销/无权限 App 不出现在 Dock/Launchpad/Spotlight，深链不可绕过 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/platform-api test` + `pnpm test:e2e` | 服务端按 `enabled && user_app_grants` 取交集下发；撤销授权后三入口全部消失且直访深链不渲染未授权应用 |
| **T09** | Dock / Launchpad / Spotlight 三入口启动同一个 App；重复点击不创建第二主窗口 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/system-core test` + `pnpm test:e2e` | `system-core.test.ts` + E2E 实测单实例聚焦策略，重复启动返回已有窗口 |
| **T10** | 窗口移动、尺寸、最大化、最小化、恢复、关闭、焦点和边界正确 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/system-core test` + `pnpm test:e2e` | `bounds.ts`（Branch 92.85%）+ `create-system.ts` 状态机 + E2E 拖拽/最大化/最小化/恢复/脏关闭确认对话框全绿 |
| **T11** | 浏览器尺寸变化、缩放、Dock 变化后仍可访问窗口 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/system-core test` + `pnpm test:e2e` | `computeWorkArea` 与 `clampWindowBounds` 动态回弹；E2E 实测 `1366×768`、`1920×1080`、`1280×720` 切换不丢窗口 |
| **T12** | Launchpad 搜索/空态、Spotlight 中英文/键盘、Escape、焦点恢复 | **PASS** | 2026-12-07 | `pnpm test:e2e`（Chromium + WebKit） | 实测 Launchpad 搜索过滤与空态、Spotlight 快捷键/中英文检索/方向键/Enter/Escape 关闭 |
| **T13** | 独立 origin 测试 App 只安装 SDK 就能握手、设置标题、订阅主题、深链与通知 | **PASS** | 2026-12-07 | `pnpm test:e2e`（`http://127.0.0.1:5174` 嵌入 `http://127.0.0.1:5173`） | 独立 origin iframe 握手成功，实测改窗口标题、主题自动切 `light`、接收深链路由、发送持久化通知、发布 ContextRef |
| **T14** | 错误 origin/source/nonce/version、越权 method、超大消息、超时均拒绝 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/system test` + `pnpm test:e2e` | `host-rpc-bridge.test.ts` 对抗单测覆盖全部拒绝路径；E2E 实测未授权 `session.getUserSummary` 返回 `CAPABILITY_DENIED` |
| **T15** | App 导航/关闭/注销撤销端口，旧 RPC 不得修改新窗口/会话 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/system test` + `pnpm test:e2e` | `bridge.dispose()` 立即关闭 `MessagePort` 并清除监听器，陈旧端口后续 RPC 零副作用 |
| **T16** | 偏好真实保存、跨会话恢复、revision 冲突、请求失败显示未同步 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/platform-api test` + `pnpm test:e2e` | 乐观并发 `expectedRevision` 冲突返回 `409`；E2E 实测切暗/亮主题与壁纸后刷新持久化恢复 |
| **T17** | Widget 添加、删除、排序、恢复，错误数据隔离 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/system test` + `pnpm test:e2e` | `widget-validation.test.ts` 验证非法 Schema 降级隔离；E2E 实测桌面 Widget 添加/移除/持久化 |
| **T18** | 通知来源、已读、合法深链、跨用户越权拒绝 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/platform-api test` + `pnpm test:e2e` | SDK 写入真实 PG 通知、通知中心已读切换、深链安全校验、用户 B 访问用户 A 通知返回 `404`（防 IDOR） |
| **T19** | App 不 ready、资源加载失败、服务失败、网络断开有受控 UI 与重试 | **PASS** | 2026-12-07 | `pnpm --filter @swhi/system test` + `pnpm test:e2e` | E2E 故障注入（独立 origin 挂起/超时）触发受控降级卡片（重试/关闭），桌面与其余面板保持可用 |
| **T20** | AI 不属于业务目录，仅系统级入口，不产生模型网络请求 | **PASS** | 2026-12-07 | `pnpm test:e2e`（全过程网络监听断言） | 仅 MenuBar 存在系统级 `AI` 入口；打开面板呈现明确未开放说明与受控 ContextRef，外部网络请求计数严格为 `0` |
| **T21** | `1366×768`、`1920×1080`、`1280×720`、缩放、暗/亮色、`reduced-motion` | **PASS** | 2026-12-07 | `pnpm test:e2e`（Chromium + WebKit）+ 视觉人工审阅 | 12 张多视窗/双引擎截图归档于 [`docs/sprints/s7-screenshots/`](s7-screenshots/)，已逐张核验暗/亮色对比度与布局无裁切 |
| **T22** | CSRF、XSS 文本、跨用户 IDOR、禁用账号、CSP/frame policy | **PASS** | 2026-12-07 | `pnpm --filter @swhi/platform-api test` + `pnpm test:e2e` | 缺/错 CSRF 或错误 Origin 返回 `403`；CSP/安全头存在；纯文本渲染无 `dangerouslySetInnerHTML`；IDOR 与禁用账号拦截全绿 |
| **T23** | Runtime 在 Web 返回不支持原生权限；代码中无 Tauri/Rust/Agent 实现 | **PASS** | 2026-12-07 | `pnpm check:boundaries` + `pnpm --filter @swhi/system-runtime test` | `web-runtime.test.ts` 验证 `localProcess`/`localSandbox` 恒为 `false`、`NOT_SUPPORTED` 拒绝；边界检查确认零 Tauri/Rust/Agent 依赖 |
| **T24** | 生产构建没有 test app、假账号、秘密或 Mock 业务数据 | **PASS** | 2026-12-07 | `node scripts/verify-prod-artifacts.mjs` | 扫描 `apps/system/dist` 与 `services/platform-api/dist` 共 21 个构建产物文件，确认零测试应用 fixture、零硬编码密钥、零演示凭据 |
| **T25** | 性能基线、窗口生命周期资源回收（50 次循环）、备份恢复演练 | **PASS** | 2026-12-07 | `node scripts/perf-and-backup-drill.mjs` + Vitest 50 次循环单测 | 详见第 2、3 节实测数据（50 并发 p95 = 54.84 ms；50 次 Core/RPC 循环零残留；PG 隔离恢复校验完整一致） |

---

## 2. 单元覆盖率与测试统计

- **全量 Vitest**：`9` 个测试文件，`33` 个测试用例全部通过：
  - `@swhi/system-contracts`：1 文件，6 用例
  - `@swhi/system-core`：2 文件，10 用例 — **Stmts 95.56% / Branch 81.58% / Funcs 98.33%**（达成 `plan.md` 核心模块 Branch ≥ 80% 目标）
  - `@swhi/system-runtime`：1 文件，3 用例
  - `@swhi/system-sdk`：2 文件，4 用例 — 核心模块 `src/`（`client.ts` / `define-app.ts` / `errors.ts`）**Stmts 98.42% / Branch 82.35% / Funcs 100%**；浏览器 DOM 传输层 `connectIframePortTransport` 由真实跨源 Playwright E2E（Chromium + WebKit）实测验证
  - `@swhi/system`：2 文件，6 用例（含 `HostRpcBridge` 对抗测试、50 次端口生命周期回收与 Widget Schema 隔离校验）
  - `@swhi/platform-api`：1 文件，4 组真实 PostgreSQL 集成测试（涵盖认证、锁屏、CSRF、目录授权、乐观并发偏好、通知 IDOR 与审计日志）
- **Playwright 全栈 E2E**（`tests/e2e/system.e2e.spec.ts`）：
  - **Chromium (`chromium-1255`)**：PASS（`23.0s`）
  - **WebKit (`webkit-2336`)**：PASS（`14.1s`）
- **依赖安全审计**：
  - 排查并升级修复 `zod`（`3.25.76` → `4.6.7`，修复 `GHSA-mrhx-c7xc-m3w5`）与 `react-router-dom`（`6.30.1` → `7.18.7`，修复 `GHSA-x8j4-g9rr-8j87`）。
  - 执行 `pnpm audit --prod --audit-level=high --registry=https://registry.npmjs.org` 结果：**`No known vulnerabilities found`**（0 高危 / 0 严重漏洞）。

---

## 3. 性能基线与备份恢复演练实测记录（T25）

> 测试环境：macOS arm64 (10 CPUs, 16 GB RAM), Node.js `v22.22.2`, PostgreSQL `16.8-alpine` (Docker 本地回环)

### 3.1 首屏构建资源体积（对比 S0 ThanasOS 基线）

| 构建产物 | 原始大小 | Gzip 大小 | 备注 |
|---|---:|---:|---|
| `apps/system/dist/index.html` | 0.56 kB | 0.35 kB | — |
| `apps/system/dist/assets/index-*.css` | 40.07 kB | 7.99 kB | Tailwind + Liquid Glass tokens |
| `apps/system/dist/assets/motion-*.js` | 127.56 kB | 42.14 kB | Framer Motion 独立拆包 |
| `apps/system/dist/assets/vendor-*.js` | 180.91 kB | 59.51 kB | React / React DOM / Router 拆包 |
| `apps/system/dist/assets/index-*.js` | 327.58 kB | 96.53 kB | System Shell + Core + SDK Host + Zod 4 |
| **合计首屏资源** | **676.68 kB** | **206.52 kB** | 远低于 S0 ThanasOS 基线 `886.95 kB` gzip（缩减约 76.7%） |

### 3.2 API 并发性能与 Argon2id 独立测量（`node scripts/perf-and-backup-drill.mjs`）

- **Argon2id 登录成本**（50 次真实密码哈希登录）：`p50 = 35.90 ms`，`p95 = 44.28 ms`（未为压低延迟降低安全参数）
- **50 并发活跃用户读取**（`/auth/session` + `/me/apps` + `/me/preferences` 共 `450` 次请求）：
  - 失败率：`0 / 450`（`0%`）
  - 延迟：`p50 = 8.90 ms`，`p95 = 54.84 ms`（远优于初始目标 `≤ 300 ms`），`p99 = 85.21 ms`

### 3.3 窗口与 RPC 生命周期回收（50 次连续循环）

- **Headless Core**（`packages/system-core/src/system-core.test.ts`）：连续 50 次 `launchApp -> markAppFailed -> retryApp -> markAppReady -> closeWindow`，结束后 `windows = 0`、`instances = 0`、`eventBus.listenerCount() = 0`。
- **Host RPC Bridge**（`apps/system/src/application-host/host-rpc-bridge.test.ts`）：连续 50 次 `HostRpcBridge` 创建 → `MessageChannel` 握手 → RPC 往返 → `dispose()`，所有端口、消息监听器与握手定时器全部释放。

### 3.4 PostgreSQL 隔离库备份与恢复演练

- 执行 `pg_dump -Fc` 导出当前业务库（含 50 名压测用户、50 条会话、50 条偏好记录与 `schema_migrations`）
- 在同一 PostgreSQL 实例创建隔离演练库 `swhi_restore_drill`，执行 `pg_restore`
- 核对恢复后记录数：`users = 50`、`sessions = 50`、`user_preferences = 50`、`schema_migrations = 1`，与源库 100% 一致
- 演练结束后自动清理临时演练库与临时压测账号

---

## 4. 视觉基线归档（S7 Screenshots）

所有截图位于 [`docs/sprints/s7-screenshots/`](s7-screenshots/)，涵盖 Chromium 与 WebKit 双引擎、暗色与亮色模式及 `1366×768`、`1920×1080`、`1280×720` 多视窗：

- 登录页：`swhi-login-chromium-1366x768.png`、`swhi-login-webkit-1366x768.png`
- 暗色桌面与小组件：`swhi-desktop-dark-chromium-1366x768.png`、`swhi-desktop-dark-webkit-1366x768.png`
- 多视窗适配：`swhi-desktop-chromium-1920x1080.png`、`swhi-desktop-chromium-1280x720.png`
- Launchpad / Spotlight：`swhi-launchpad-chromium-1366x768.png`、`swhi-spotlight-chromium-1366x768.png`（及对应 WebKit 截图）
- 亮色模式 + 独立 Origin SDK 窗口：`swhi-sdk-window-light-chromium-1366x768.png`、`swhi-sdk-window-light-webkit-1366x768.png`

---

## 5. 发布检查清单（Release Checklist）

- [x] `pnpm install --frozen-lockfile && pnpm check` 全工作区绿灯
- [x] `node scripts/verify-prod-artifacts.mjs` 确认生产构建无测试应用、无默认弱密码、无演示账号、无 Mock 数据
- [x] `pnpm audit --prod --audit-level=high` 零高危/严重漏洞
- [x] `pnpm test:e2e` Chromium + WebKit 双引擎全绿
- [x] 生产部署样板齐备：[`infra/compose.prod.example.yml`](../../infra/compose.prod.example.yml)、[`infra/proxy/nginx.prod.example.conf`](../../infra/proxy/nginx.prod.example.conf)、[`apps/system/Dockerfile`](../../apps/system/Dockerfile)、[`services/platform-api/Dockerfile`](../../services/platform-api/Dockerfile)、[`.env.example`](../../.env.example)
- [x] 架构/设计/SDK/安全/运维/ADR 001–010 文档与 [`README.md`](../../README.md) 全部齐全并与实现一致

---

## 6. 诚实披露：已知限制与未认证项

以下事项属于 Phase 1 边界内明确延后或需企业侧签认的项目，**不宣称已完成生产级企业认证**：

1. **企业身份源与 SSO**：Phase 1 使用真实本地 Argon2id 账号与 HttpOnly Cookie Session；企业级 OIDC/SAML IdP、组织架构同步与跨应用身份交换需待企业提供身份体系资料后在后续阶段实施。
2. **原生桌面客户端（Tauri）**：Playwright WebKit 验证仅代表 Web 渲染与交互兼容性预筛，不代表已在真实 Windows WebView2、macOS WKWebView 或 Linux WebKitGTK 中完成 Tauri 打包与原生权限审计。
3. **正式生产 SLA 与安全渗透测试**：本报告性能基线与备份恢复演练在开发机 Docker 环境下实测；正式生产上线前仍需在企业目标网络拓扑下完成容量压测、合规审计与备份策略签认。
4. **Production Management 业务接入与 AI 能力**：本阶段严格未迁移 Production Management 业务页面、未接入任何大模型/Agent；AI 仅保留系统级未开放占位面板。
