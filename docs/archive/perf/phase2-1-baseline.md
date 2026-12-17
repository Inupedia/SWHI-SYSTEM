# Phase 2.1 性能、内存与安全边界实测报告（InupediaOS / SWHI System + Production Management）

- **测试日期**：2026-12-07（UTC `2026-12-07T10:47:22Z`）
- **复现脚本**：`scripts/perf-production-management-baseline.mjs`（5 轮冷启动/恢复 P50/P95 + 15 轮反复开关内存稳定性 + 真实 OS 进程树 RSS 采样）
- **实测环境**：Headless Chromium (`1512×920`)，连接 `ssh local` 五容器独立运行时（`postgres` + `platform-api` + `production-api` + `system-web` + `production-management`），无任何本地 Docker / Mock 替换。

## 1. 关键延迟实测（5 轮样本 P50 / P95）

| 指标 | 5 轮样本 (ms) | P50 (ms) | P95 (ms) | 说明 |
| --- | --- | ---: | ---: | --- |
| Production Management 冷启动 → SDK Ready | `242, 168, 160, 162, 164` | **164** | **242** | Launchpad 点击 → cross-origin iframe 加载并完成 MessageChannel 握手 |
| Production Management 冷启动 → BFF 统一认证就绪 | `268, 194, 185, 194, 190` | **194** | **268** | 含 `GET /api/v1/auth/me?forceVerify=1` 强校验与 Launch Ticket 兑换 HttpOnly Cookie |
| Unloaded → 恢复就绪 | `87, 135, 177, 118, 140` | **135** | **177** | 手动挂起释放内存后，点击 Dock 图标重新挂载 iframe 并恢复认证 |
| `全部项目` 路由切换 + 真实 API 渲染 | 单轮采样 | **700** | — | 含 `GET /api/v1/projects?sort=updated&page=1&pageSize=20` 服务端分页与 DTO 列表渲染 |

## 2. 真实内存（Chromium 进程树 OS RSS + Host JS Heap）与空闲 CPU

> **口径说明**：Host CDP `Performance.getMetrics` 仅反映宿主 renderer 的 V8 JS Heap，不能代表跨源 Production Management OOPIF 进程内存。下表同时报告 **OS 级 Chromium 整棵进程树 RSS**（Browser + GPU + Host Renderer + Production Management OOPIF，`ps -axo rss` 汇总）与 **Host JS Heap / DOM 节点**。

| 状态 | OS Chromium 进程树 RSS (MB) | 进程数 | CPU (%) | Host JS Heap (MB) | Host DOM Nodes | Live Iframes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 空桌面基线（Production Management 未打开） | **449.58** | 4 | 0.3% | 7.62 | 503 | 0 |
| Production Management Active（工作台） | **533.83** | 4 | 66.3% | 18.43 | 1,602 | 1 |
| Production Management Active（全部项目 · 真实 API） | **559.66** | 4 | 35.2% | 21.92 | 3,038 | 1 |
| Production Management Idle（最小化驻留 2s 稳定后） | **478.38** | 4 | **0.1%** | 22.56 | 3,043 | 1 |
| Production Management Unloaded（手动右键挂起释放） | **494.08** | 4 | 10.7% | 11.14 | 445 | **0** |
| Production Management Restored（从挂起恢复） | **524.31** | 4 | 91.5% | 26.31 | 1,453 | 1 |

- **观察结论（如实记录）**：
  - 打开 Production Management OOPIF 后，Chromium 总 RSS 增加约 **+84 ~ +110 MB**；最小化进入 `idle` 并稳定 2s 后 CPU 降至 **0.1%**，总 RSS 降至 **478.38 MB**。
  - 手动执行 Dock 右键 `"挂起释放内存"` 后，`iframeCount` 归零，Host DOM Nodes 从 `3,043` 降至 `445`，Host JS Heap 从 `22.56 MB` 降至 `11.14 MB`（已关闭不安全的 5 分钟自动卸载，防止未持久化本地草稿丢失）。

## 3. 15 轮反复开关内存稳定性（Leak Check）

| 轮次 | 打开时 OS RSS (MB) | 关闭后 OS RSS (MB) | 打开时 Host JS Heap (MB) | 关闭后 Host JS Heap (MB) |
| --- | ---: | ---: | ---: | ---: |
| Cycle 1 | 556.13 | 549.03 | 44.26 | 16.99 |
| Cycle 5 | 546.19 | 535.25 | 28.26 | 24.90 |
| Cycle 10 | 538.30 | 528.23 | 42.31 | 33.82 |
| Cycle 15 | 547.47 | **544.95** | 56.47 | 47.98 |

- **结论（如实记录）**：
  - **OS 级 Chromium 总 RSS 在 15 轮开关后完全平稳**（Cycle 1 关闭后 `549.03 MB` → Cycle 15 关闭后 `544.95 MB`，无单调上涨）。
  - Host V8 JS Heap 在 15 轮快速连续开关中处于增量分配区间（`16.99 → 47.98 MB`，未手动强制 Major GC），后续可增加长时 soak + 强制 GC 后基线持续观测。

## 4. 关键契约与真实数据库安全验证结果

- **真实 PostgreSQL 集成测试（`services/production-api/src/production-api.pg.test.ts`）**：**PASS（2/2 suites，837ms）**，直连 `ssh local` 独立测试库 `swhi_production_test`（无 fake pool），执行真实 `0001` + `0002` SQL 迁移与种子数据，验证：
  - `alice` 仅见 `project-1, project-2`，`bob` 仅见 `project-3, project-4`，`admin` 见全部 23 个可访问项目（排除 `project-24`）；
  - `alice` 访问未授权 `GET /api/v1/projects/project-3` 返回 `403 FORBIDDEN`；
  - `GET /api/v1/projects/export` 严格遵守相同用户权限范围；
  - ADR-012 远程 Widget 与 Todo Provider 按用户维度隔离，未知用户 fail-closed 返回 `0` / `[]`；
  - 平台会话锁屏（`423 SESSION_LOCKED`）、吊销（`401 SESSION_REVOKED`）与快速切号（旧 Cookie 拒绝，新 Ticket 签发新会话）全部实时生效。
- **前端真实 DTO 与零静默回退（Fix 2）**：
  - 实测 `Projects.tsx` 容器属性 `data-list-source="api"`，行数据与导出直接消费服务端 DTO；
  - 新增单元测试 `apps/production-management/src/__tests__/production-api-integration.test.ts` 验证 `403` 时直接暴露 `ServiceError('FORBIDDEN')` 且绝不静默回退 Mock。
- **ADR-012 远程 Provider 实测（Production Management 未打开状态）**：
  - `GET /api/v1/me/widgets/production.management.summary/data` → `200`（`21 项`，`53 项逾期 / 53 待办`）
  - `GET /api/v1/me/todos?status=open` → `200`（`20` 条可跳转待办）
- **浏览器 Console / Page Errors**：`0` / `0`。
