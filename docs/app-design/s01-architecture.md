# S01 生产项目管理 — 无损迁移架构与 SWHI System 集成说明

> **应用 ID**：`s01.production`  
> **前端包**：`apps/production-management`（`@swhi/production-management`，独立 Vite + Tailwind v4 构建、独立 Origin）  
> **接入方案**：**方案 A（原版 S01 全量无损迁移 + 非侵入式 `@swhi/system-sdk` 接入）**——完整保留原 `swhi-production-management` 全部 P01–P21 业务模块（20 个功能页面、23 个演示项目、ReUI 甘特图 + WbsTree + Excel 粘贴、看板/列表/甘特任务办理、21 张 QB-2021 标准表单、工时/材料/团队/协同/现场服务/产值成本/外协/交付收尾/空间一张图/系统管理）与原版 macOS 26 白色界面，不做破坏性 UI 重写或功能删减。

---

## 一、集成边界与依赖约束（经 `pnpm check:boundaries` 自动强制）

```mermaid
flowchart TB
    System["SWHI System Host (apps/system)"] -. "MessageChannel / MessagePort (@swhi/system-sdk)" .-> S01["apps/production-management (独立 Origin)"]
    S01 --> SDK["@swhi/system-sdk"]
    S01 --> Bridge["src/integration/SystemSdkBridge.tsx"]
    S01 --> OriginalApp["原版 S01 全量功能模块 (P01-P21)"]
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
  - 真实远程容器部署（`pnpm deploy:local:s01`）+ Chromium 实机验证：在 SWHI System 桌面窗口内完成 SDK 握手、动态窗口标题联动与 Workbench / Projects / Planning Gantt / Task Execution / Standard Forms 路由切换，零崩溃、零控制台错误。
- **实机验证截图**：
  - [s01-lossless-workbench.png](screenshots/s01-lossless-workbench.png)
  - [s01-lossless-projects.png](screenshots/s01-lossless-projects.png)
  - [s01-lossless-planning-gantt.png](screenshots/s01-lossless-planning-gantt.png)

---

## 四、后续真实后端演进（尚未实施，待用户确认排期）

- 接入独立 `services/production-api` + PostgreSQL 业务库，按 ADR-011 通过 Launch Ticket 兑换业务独立 `HttpOnly` 会话。
- 按 ADR-012 接入 S01 实时桌面 Widget Provider 与统一待办汇聚。
