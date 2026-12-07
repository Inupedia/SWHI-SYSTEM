# Phase 2.1 — SWHI System + S01 真实性能与纵向闭环基线报告

> **采集时间**：2026-12-07T09:45:26Z  
> **测试环境**：远程 Linux Docker 部署环境（`postgres:16-alpine` + `platform-api` + `production-api` + `system-web` + `s01-production`），Headless Chromium `1512×920`，通过可复现脚本 [perf-s01-baseline.mjs](../../scripts/perf-s01-baseline.mjs) 采集真实 CDP `Performance.getMetrics` 与网络响应。

---

## 一、实测核心指标（Chromium CDP）

| 场景 | 宿主 JS Heap Used (MB) | 宿主 JS Heap Total (MB) | 宿主 DOM Nodes | 存活 `<iframe>` 数 | 关键耗时 (ms) |
|---|---:|---:|---:|---:|---:|
| 空桌面（无运行应用） | `7.96` | `12.08` | `529` | `0` | — |
| S01 冷启动（SDK 握手就绪） | — | — | — | `1` | **`215 ms`** |
| S01 冷启动（Launch Ticket 兑换 `HttpOnly` 业务会话完成） | `18.72` | `30.16` | `1,614` | `1` | **`220 ms`** |
| 切换「全部项目」（服务端 SQL 分页 `GET /api/v1/projects`） | `22.19` | `35.73` | `3,085` | `1` | **`703 ms`** |
| 最小化 S01（`runtimeState: idle`） | `22.81` | `35.73` | `3,090` | `1` | — |
| 挂起释放内存（`runtimeState: unloaded`） | `21.12` | `36.98` | `3,123` | **`0`** | — |
| 从 `unloaded` 点击恢复（按原路由重挂载 + Cookie 复用） | `20.81` | `38.56` | `1,277` | `1` | **`637 ms`** |
| 连续 3 轮打开/关闭循环 | `[24.41, 39.72, 22.74]` | — | — | `0/1` | GC 回收回归正常，无持续泄漏 |

> 注：由于 Chromium Site Isolation，跨源 iframe 拥有独立渲染进程，宿主 `Performance.getMetrics` 统计宿主进程内存与 DOM；`s01Unloaded` 阶段 `iframeCount` 降为 `0` 且 `HostRpcBridge` 永久销毁 `MessagePort`，同时浏览器释放该跨源 iframe 独立渲染进程内存。

---

## 二、纵向闭环实机核验结果

1. **ADR-012 脱离窗口的桌面小组件与统一待办（S01 窗口未打开）**
   - `GET /api/v1/me/widgets/s01.production.summary/data` → **`200 OK`**，直连 `production-api` / PostgreSQL `swhi_production` 返回 `value: "21"`（在建生产项目）、`delta: "55 项逾期 / 55 待办"`。
   - `GET /api/v1/me/todos?status=open` → **`200 OK`**，聚合返回 `20` 条 S01 实时待办，Provider `s01.production.todos` 状态 `ok`。
2. **ADR-011 统一认证与 `HttpOnly` 业务会话**
   - S01 经受控 `MessagePort` 请求 `session.getLaunchTicket()` → `POST /api/v1/auth/redeem-ticket` → **`200 OK`**（`platform-api` 原子核销并绑定 `business_session_bindings`），S01 抬头实时切换为 `SWHI 统一认证`。
   - 重载或挂起恢复时经 `GET /api/v1/auth/me`（**`200 OK`**）复用有效 `HttpOnly` 会话，且 `production-api` 定期调用 `POST /api/v1/internal/business-sessions/status` 复核平台锁屏/注销状态。
3. **P0-01 服务端按需分页查询**
   - 进入「全部项目」实测触发 `GET /api/v1/projects?sort=updated&page=1&pageSize=20` → **`200 OK`**，筛选、排序、分页与任务完成率（复用 `@swhi/production-domain` `computeTaskCompletionRate`）均由 `production-api` + PostgreSQL 执行。
4. **控制台与运行健康度**
   - `consoleErrors: 0`，`pageErrors: 0`。

---

## 三、如实说明当前边界（不夸大范围）

- 已完成后端化与独立库持久化：统一认证（Launch Ticket + `HttpOnly` 业务会话）、项目列表服务端筛选/排序/分页、项目详情摘要、工作台汇总、WBS 规则服务端校验（`@swhi/production-domain`）、实时桌面小组件与统一待办 Provider。
- P06–P21 其余细粒度业务写流程（材料、团队、策划编辑、派工、校审流转、工时审批、产值外协、交付收尾、21 张标准表单）仍保留原 S01 前端无损本地数据层，后续按实际业务排期逐模块迁入 `services/production-api`。
