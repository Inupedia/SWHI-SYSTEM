# 生产项目管理 — 无损迁移架构与 SWHI System 集成说明

> **应用 ID**：`production.management`  
> **前端包**：`apps/production-management`（`@swhi/production-management`，独立 Vite + Tailwind v4 构建、独立 Origin）  
> **接入方案**：**方案 A（原版 Production Management 全量无损迁移 + 非侵入式 `@swhi/system-sdk` 接入）**——完整保留原 `swhi-production-management` 全部 P01–P21 业务模块（20 个功能页面、23 个演示项目、ReUI 甘特图 + WbsTree + Excel 粘贴、看板/列表/甘特任务办理、21 张 QB-2021 标准表单、工时/材料/团队/协同/现场服务/产值成本/外协/交付收尾/空间一张图/系统管理）与原版 macOS 26 白色界面，不做破坏性 UI 重写或功能删减。

---

## 一、集成边界与依赖约束（经 `pnpm check:boundaries` 自动强制）

```mermaid
flowchart TB
    System["SWHI System Host (apps/system)"] -. "MessageChannel / MessagePort (@swhi/system-sdk)" .-> Production Management["apps/production-management (独立 Origin)"]
    Production Management --> SDK["@swhi/system-sdk"]
    Production Management --> Bridge["src/integration/SystemSdkBridge.tsx"]
    Production Management --> OriginalApp["原版 Production Management 全量功能模块 (P01-P21)"]
```

### 强制边界规则
1. `@swhi/production-management` 在工作区内**仅依赖 `@swhi/system-sdk`**，严禁引用 `apps/system`、`@swhi/system-core` 或 `@swhi/system-runtime`。
2. 根 `package.json` 通过 `pnpm.packageExtensions` 为 `lucide-react` 补充可选 peer `@types/react`，实现工作区内 React 18（`apps/system`、`packages/system-ui`）与 React 19（`apps/production-management`）类型完全隔离。
3. 独立构建与独立 Origin 部署：容器镜像通过 `apps/production-management/Dockerfile` 构建，经 Nginx `try_files $uri $uri/ /index.html` 与 `frame-ancestors ${SYSTEM_PUBLIC_ORIGIN}` 受控嵌入桌面宿主。

---

## 二、非侵入式 SDK 接入点

原版 UI 与业务代码保持原样，仅增加以下 3 处最小适配：

1. **`src/integration/SystemSdkBridge.tsx` + `src/integration/host-status.ts`**：
   - 仅当运行于 iframe 宿主内（`window.parent !== window`）时通过 `createWorkspaceClient({ signal })` 完成受控握手；独立访问时自动降级，零报错。
   - **动态窗口标题同步**：随路由与当前项目/阶段自动调用 `client.window.setTitle(...)`（如 `我的工作台 · 生产项目管理`、`清源水库除险加固工程 · 立项与策划`）。
   - **深链路由联动**：监听 `client.navigation.onOpenRoute(route)` 响应桌面宿主跳转。
   - **只读上下文上报**：防抖去重调用 `client.context.publish(...)` 上报当前页面或项目摘要。
   - **减弱动效同步**：订阅 `client.theme.subscribe` 同步 `data-reduce-motion`。
2. **`src/app/Shell.tsx` 顶部状态条**：
   - 仅在 SDK 握手成功后，于原「演示数据」标签旁增加轻量绿色指示 `已接入 SWHI`，不改动其余任何布局、配色、导航或表单。
3. **跨源 iframe 路由过渡兼容（`src/components/ui/page-transition.tsx`、`src/app/WorkspaceTransition.tsx`）**：
   - 在独立打开时完整保留 React 19 `<ViewTransition>`；在跨源 iframe（OOPIF）嵌入模式下自动切换为 `WorkspaceTransition` 内置 WAAPI 淡入过渡，规避 Chromium 跨源 iframe 调用 `document.startViewTransition()` 触发的合成器崩溃问题。

---

## 三、全量保留功能与验证记录

- **全量保留范围**：P01 我的工作台、P02 全部项目（23 项目 / 卡片-列表-表格切换 / 导出）、P03–P04 个人工时与审批、P05 项目概况、P06 立项申请、P07 来源材料、P08 项目团队、P09–P10 立项与策划（WBS 目录 / ReUI 甘特图 / 编审发布 / Excel 粘贴）、P11 任务分解与派工、P12 资源与负荷、P13 任务办理、P14 跨专业协同、P15 现场服务、P16–P17 产值成本与分包外协、P18 成果交付与收尾、P19 标准表单（21 张 QB-2021）、P20 项目一张图、P21 系统配置与审计。
- **自动化验证**：
  - 原版 12 个测试套件 / 72 个用例（`pnpm --filter @swhi/production-management test`）全部 PASS。
  - 全工作区 `pnpm check:boundaries`、`pnpm lint`、`pnpm --filter @swhi/production-management lint`、`pnpm typecheck`、`pnpm build`、`node scripts/verify-prod-artifacts.mjs` 全部 PASS。
  - 真实远程容器部署（`pnpm deploy:local:production`）+ Chromium 实机验证：在 SWHI System 桌面窗口内完成 SDK 握手、动态窗口标题联动与 Workbench / Projects / Planning Gantt / Task Execution / Standard Forms 路由切换，零崩溃、零控制台错误。
- **实机验证截图**：
  - [production-management-lossless-workbench.png](screenshots/production-management-lossless-workbench.png)
  - [production-management-lossless-projects.png](screenshots/production-management-lossless-projects.png)
  - [production-management-lossless-planning-gantt.png](screenshots/production-management-lossless-planning-gantt.png)

---

## 四、Phase 2.1 纵向业务后端与多应用资源治理（已落地）

- **独立业务后端 `services/production-api`（`@swhi/production-api`）**：
  - 仅依赖 `@swhi/system-contracts` 与 `@swhi/production-domain`（复用 `computeTaskCompletionRate`、`validateWbsTree` 作为服务端权威规则，消除领域包闲置）。
  - 独立 PostgreSQL 数据库 `swhi_production` + 最小权限运行账号 `swhi_prod_app`（与 `swhi_system` 库隔离）。
  - **ADR-011 统一认证闭环**：Host 通过受控 `MessagePort` 交付 `session.getLaunchTicket()` → `POST /api/v1/auth/redeem-ticket` → 服务端核销并签发 `HttpOnly` 业务会话 Cookie，定期核验平台锁屏/注销状态；Production Management 顶部状态实时显示 `SWHI 统一认证`。
  - **P0-01 服务端分页查询**：`GET /api/v1/projects` 实现 PostgreSQL 筛选、排序、分页与任务统计聚合；`GET /api/v1/projects/:projectId` 与 `GET /api/v1/workbench/summary` 按需拉取。
  - **ADR-012 远程 Provider 网关**：`POST /api/v1/internal/providers/widget-summary` 与 `POST /api/v1/internal/providers/todos` 在 Production Management 未打开时直接向桌面提供实时在建项目指标与待办聚合。
- **3 态应用资源生命周期（`active` / `idle` / `unloaded`）**：
  - 最小化切 `idle` 并经 SDK `lifecycle.stateChanged` 通知应用暂停非必要活动；支持 Dock 右键「挂起释放内存」及 5 分钟空闲自动卸载（`dirty` 未保存草稿严格保护，卸载时移除 iframe 并释放 `MessagePort`，恢复时按原路由重挂载）。
- **真实性能与集成基线**：见 [phase2-1-baseline.md](../perf/phase2-1-baseline.md) 与 [perf-production-management-baseline.mjs](../../scripts/perf-production-management-baseline.mjs)。
- **后续演进边界**：P06–P21 其余细粒度业务写操作仍保留无损本地数据层，按排期逐步迁移至 `services/production-api` PostgreSQL 事务表。
