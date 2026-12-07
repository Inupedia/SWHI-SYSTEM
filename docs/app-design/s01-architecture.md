# S01 生产项目管理 — 新架构设计与 Phase 2 演进路线

> **应用 ID**：`s01.production`  
> **前端包**：`apps/production-management`（`@swhi/production-management`，独立 Vite 构建、独立 Origin）  
> **领域包**：`packages/production-domain`（`@swhi/production-domain`，纯 TypeScript + Zod，零 React/DOM）  
> **当前阶段**：**Phase 2 第一轮（产品形态、设计体系、纯领域模型与 6 个代表性交互界面）**——明确标识使用 Mock Repository 供设计评审，不宣称 S01 全量生产化完成。

---

## 一、分层架构与依赖边界（经 `pnpm check:boundaries` 自动强制）

```mermaid
flowchart TB
    System["SWHI System Host (apps/system)"] -. "MessageChannel / MessagePort (@swhi/system-sdk)" .-> S01["apps/production-management (独立 Origin)"]
    S01 --> SDK["@swhi/system-sdk"]
    S01 --> UI["@swhi/system-ui (primitives + app/)"]
    S01 --> Domain["@swhi/production-domain (纯业务实体与规则)"]
    S01 --> UIStore["UI State Store (布局/选中/筛选/场景)"]
    S01 --> Repo["ProductionRepository 接口"]
    Repo --> MockAdapter["MockProductionRepository (第一轮设计评审)"]
    Repo -. "Phase 2 S9" .-> HttpAdapter["HttpProductionRepository → services/production-api"]
```

### 强制边界规则
1. `@swhi/production-domain` 严禁依赖 React、DOM、`localStorage` 或任何 `@swhi/system-*` 运行时包，确保核心业务规则可在纯 Node 与未来 `services/production-api` 双向复用（注：前端共享规则仅做即时校验体验，绝不替代后端权威鉴权与并发校验）。
2. `@swhi/production-management` 仅依赖 `@swhi/system-sdk`、`@swhi/system-ui` 与 `@swhi/production-domain`，严禁引用 `apps/system`、`@swhi/system-core` 或 `@swhi/system-runtime`。
3. 严禁在生产构建中隐瞒演示状态：第一轮评审界面的顶部状态条明确标注 **「设计评审演示数据 · Mock Adapter」**，并提供四态验证切换器（正常 / 空数据 / 加载中 / 错误 / 无权限）方便真实浏览器评审。

---

## 二、System 集成与跨应用认证边界

1. **SDK 最小真实纵向链路（`apps/production-management/src/integration/`）**：
   - `sdk-bridge.ts`：通过 `createWorkspaceClient({ signal })` 完成独立 Origin 握手（支持 React 18 StrictMode 与 iframe 内部重载重握手）。
   - **主题同步**：自动监听 `client.theme.subscribe` 切换 `.dark` 根类与 `data-reduce-motion`。
   - **窗口标题与未保存守卫**：随当前工作模式与选中项目/任务实时调用 `client.window.setTitle(...)`；计划编辑或校审回复产生未保存草稿时调用 `client.window.setDirty(true)` 联动宿主关闭确认框。
   - **深链路由**：监听 `client.navigation.onOpenRoute(route)` 直接跳转至 `/library`、`/projects/:projectId/overview`、`/projects/:projectId/planning`、`/projects/:projectId/dispatch`、`/studio/review/:taskId`、`/production/workload`。
   - **受控上下文发布**：切换项目、WBS 节点或校审任务时通过 `client.context.publish(...)` 上报有限结构化只读引用（≤12 标量字段），供系统级 AI 占位面板预览。
2. **统一认证会话边界（遵循 ADR-011）**：
   - `src/bootstrap/auth.ts` 仅通过 `session.getUserSummary()` 获取脱敏姓名用于界面抬头展示，**严禁**将其作为业务后端鉴权凭据。
   - 后续 S8/S9 接入真实 `services/production-api` 时，采用 System `POST /api/v1/apps/s01.production/launch-ticket` → S01 BFF 服务端携带 `X-SWHI-Service-Secret` 调用 `POST /api/v1/internal/launch-tickets/redeem` 原子兑换业务独立 `HttpOnly` 会话；权限撤销或锁屏时宿主自动冻结/关闭通道。
3. **桌面 Widget 与统一待办边界（遵循 ADR-012）**：
   - 原 P01 工作台不再作为 S01 首页；S01 Manifest 声明桌面受控小组件，并由后端 Provider 驱动（无需打开 S01 窗口即可在桌面展示状态）；业务待办统一通过 `TodoAggregatorService` 汇聚至 `/api/v1/me/todos`，点击直达 S01 对应深链路由。

---

## 三、第一轮交付范围与后续 Phase 2 路线（S3–S9）

### 第一轮（本轮交付）— 6 个代表性交互界面
1. **项目资源库（P02）**：Finder + Linear 风格浏览、List/Table/Cards 切换、筛选、键盘导航、Inspector、Spacebar QuickLook、双击进入项目。
2. **项目概览（P05）**：固定项目+阶段上下文切换、只读商务/合同属性、已发布里程碑时间线、任务完成率与形象进度明确区分。
3. **策划计划（P09–P10）**：默认表格主编辑 + 同步甘特图视图（单一 `PlanNode[]` 模型）、1–3 级深度硬约束、基线只读锁定与变更草案、SDK Dirty 联动。
4. **任务分解与派工（P11）**：左侧工作包锚定、3 级任务树（父聚合/叶执行）、三主办互异与资格校验、预计工日汇总、P12 负荷核对前置门禁。
5. **设计校审（P13 · Task Studio）**：专注办理画布、成果批次（`V1.0 / V2.0`）与批注定位、表 023 检查项、结构化校审意见闭环、严格执行 TC020（校核修改直达审查）与 TC021（审查退回仅复审）。
6. **跨项目负荷核对（P12 · Production Center）**：跨项目并发时间轴、严禁虚构自动负荷百分比、外系统缺失显示 `未取得`、人工核对依据表单与职责分离（无直接派工按钮）。

### 后续演进路线（不在本轮宣称完成）
- **S3–S6**：完善项目资源库高级筛选/导出、项目全生命周期工作区（团队/材料/进度变更）、Task Studio 真实文件预览与多任务流转、Production Center 工时填报/审批（P03–P04）与全局地图（P20）。
- **S7**：补齐 P06 立项、P07 材料、P08 团队、P14–P19 协同/现场/经营/外协/交付收尾与 21 张标准表单打印回填，完成 P01–P21 全量回归。
- **S8–S9**：建设独立 `services/production-api` + PostgreSQL 业务库、完成 Launch Ticket BFF 真实会话兑换、对象存储受控文件预览、S01 实时 Widget/Todo Provider、业务审计与生产就绪验收。
