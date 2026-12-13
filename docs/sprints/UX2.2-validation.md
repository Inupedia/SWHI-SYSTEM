# UX2.2 · UI/UX 细节修复验收记录

- **验收日期**：2026-12-13
- **关联**：[UX2.2 计划](UX2.2-plan.md) · [ADR-021](../adr/ADR-021-system-motion-and-desktop-ux-2.md)
- **环境**：Windows 11 · Node `v22.24.0` · WSL Docker PostgreSQL 16 · Playwright Headless Chromium（软件光栅）

## 1. 工程门禁

| 检查项 | 命令 | 结果 | 证据 |
|---|---|---|---|
| 依赖边界 | `pnpm check:boundaries` | **PASS** | 18 包 |
| 设计门禁（含新增 `transition-all` / Tabs-无面板 / 飞行材质门禁） | `pnpm check:design` | **PASS** | 新门禁首次运行即捕获 `AppearanceLivePreview.tsx` 的 Tabs 误用并已修复 |
| ESLint | `pnpm lint` | **PASS** | 0 errors / 0 warnings |
| TypeScript | `pnpm typecheck` | **PASS** | 27/27 Turbo 任务 |
| Vitest（含真实 PG 16） | `pnpm test` | **PASS** | 27/27；`system-ui` 36/36、`system` 17/17、`production-management` 77/77、`platform-api` 22 passed |
| 生产构建 | `pnpm build` | **PASS** | 18/18 |
| 产物洁净扫描 | `node scripts/verify-prod-artifacts.mjs` | **PASS** | 97 文件 |

## 2. 真实浏览器 E2E（Chromium）

| 用例 | 结果 | 证据 |
|---|---|---|
| `UX2.2-1` 最小化飞行无白边 | **PASS** | 逐帧采样 30 帧（飞行中 22 帧）：所有“可见且半透明”帧均 `data-window-transition="minimize"`、玻璃 `backdrop-filter: none`、section 边框透明、阴影无 `0 0 0 1px`；飞行前 120ms 不透明度 > 0.99；恢复后玻璃模糊回归 |
| `UX2.2-2` 控制中心分段控件 | **PASS** | “外观主题/字体大小”为 `radiogroup`、各 3 个 `radio`、轨道边框 ≥1px 且非透明；面板内 `tablist` 数量为 0；点击跨源 iframe 内输入框后面板关闭 |
| `design-system.e2e.spec.ts` | **PASS** | 9/9（含三窗口模糊预算 ≤ 12） |
| `motion-ux2` 1-4 / 6 / 9 | **PASS** | 最小化/恢复/中断、Dock 放大、Reduce Motion/Transparency |
| `motion-ux2` 7-8 Mission Control | **单独/子集 PASS；整套连跑 FLAKY（见下）** | 单独与两两组合运行 10 次全部通过，`P50 = 50ms, P95 = 66.7ms`，与基线 `a500be3`（stash 对照，同命令 3 次：`P50 = 50ms, P95 = 66.7–83.3ms`）一致 |

> [!WARNING]
> **7-8 帧数断言在“design + motion 整套 15 用例连跑”中 3 次有 2 次 FAIL**（550ms 内仅采到 6–7 帧，`P50 ≈ 100ms`）。
> 已排查：与 UX2.2-1、UX2.2-2、1-4 任一用例两两组合运行均通过；对基线代码做同子集 stash 对照，数值相同。
> 判断为 Headless 软件光栅在长序列后资源累积导致，**未证实是本轮回归，也未证实与本轮无关**，状态如实记为 **FLAKY / 未完全通过**。需在带硬件 GPU 的真机浏览器上复测。

## 3. 未执行

| 项 | 状态 | 说明 |
|---|---|---|
| `Projects` 空状态平铺（本地部署实测） | **PASS** | 生产管理 `empty` 演示场景下 Chromium 实测：“暂无授权项目”高度 543px = 结果区 543px（列表与表格视图相同）；工作台待办 427/459、计划节点 437/461、立项申请 513/545（差值为内边距）；个人工时、负荷核对空态居中于整列。截图已人工核对 |
| 文件应用“当前目录为空”平铺 | **NOT RUN（视觉）** | 文件应用单独打开需工作空间统一认证，本轮未获得可用登录账号；父容器为 `flex-1 flex-col`，`Empty fill` 以 `flex-1` 撑满，仅经代码审查与门禁验证 |
| WebKit 回归 | **NOT RUN** | 同 UX2.1 |
| 修改前后对比视频 | **NOT RUN** | 以逐帧计算样式采样替代 |
| 窗口从 Dock 方向展开 | **NOT DONE** | 未纳入本轮（见计划） |

## 4. 审查结论更正

审查报告中“控制中心点击 iframe 不关闭”一条不成立：`DesktopShell.tsx` 已有全局 `window.blur` 监听覆盖控制中心/通知中心/智能面板。本轮新增 E2E `UX2.2-2` 已实测确认该行为正常，未重复实现。
