# UX2.1 · Desktop UX 2.1 精细化重构实机验收记录

- **验收日期**：2026-12-13
- **关联文档**：[ADR-021](../adr/ADR-021-system-motion-and-desktop-ux-2.md) · [UX2.1 实施计划](UX2.1-plan.md)
- **执行环境**：Windows 11 · Node `v22.24.0` · WSL Ubuntu Docker (`swhi-system-postgres-dev` PostgreSQL 16.8) · Playwright Headless Chromium

## 1. 自动化门禁与实机测试结果

| 检查项 | 命令 | 结果 | 实测证据 |
|---|---|---|---|
| 依赖边界检查 | `pnpm check:boundaries` | **PASS** | 18 个 workspace 包 DAG 无环、无头核心纯净、第一方 App 禁止直连 `@dnd-kit/*` 等第三方 UI 包 |
| 设计系统静态门禁 | `pnpm check:design` | **PASS** | Token、领域组件、Shell 契约与纯文本渲染全绿 |
| ESLint 静态检查 | `pnpm lint` | **PASS** | 0 errors, 0 warnings |
| 全工作区 TypeScript 严格检查 | `pnpm typecheck` | **PASS** | 18/18 packages PASS |
| 全工作区 Vitest（含真实 PG 16 `platform-api`） | `pnpm test` | **PASS** | 27/27 Turbo 任务全部通过（含 `system-ui` 36/36、`system-core` 19/19、`system` 17/17、`platform-api` 真实 PostgreSQL 16 集成安全测试全绿） |
| 全工作区生产构建 | `pnpm build` | **PASS** | 18/18 packages PASS |
| 生产产物洁净度扫描 | `node scripts/verify-prod-artifacts.mjs` | **PASS** | 97 个构建文件扫描洁净 |
| Playwright Chromium — `design-system.e2e.spec.ts` | `pnpm exec playwright test tests/e2e/design-system.e2e.spec.ts --project=chromium` | **PASS** | **9/9 PASS**（含无障碍命名、Tab 焦点陷阱、多视口响应式、三窗口模糊合成预算 `<= 12` 与长任务门禁） |
| Playwright Chromium — `motion-ux2.e2e.spec.ts` | `pnpm exec playwright test tests/e2e/motion-ux2.e2e.spec.ts --project=chromium` | **PASS** | **4/4 PASS**（详见第 2 节实机帧率与交互核验） |
| Playwright WebKit 全量回归 | `pnpm test:e2e --project=webkit` | **NOT RUN** | 本轮聚焦 Chromium 实机验收与性能采样，WebKit 回归待后续补跑 |
| 动画慢速回放视频录制（修改前后对比） | — | **NOT RUN** | 本轮通过自动化 Playwright 断言与 `rAF` 采样完成验证，未额外导出修改前后对比视频文件 |

## 2. 实机浏览器交互与性能采样数据（Headless Chromium）

1. **窗口阴影与 5 层隔离**：常态下 `window-clip-*` 计算样式 `clip-path === 'none'`，窗口外阴影完整无裁切；最小化窗口具备 `inert` 与 `aria-hidden="true"` 焦点隔离。
2. **真实跨源 `iframe` 生命周期保活**：在跨源 `sdk-test-app` (`:5174`) 内部 `<input>` 输入动态文本后，连续执行「最大化 → 动画未结束立即最小化 → 中途点击 Dock 立即恢复」，恢复后 `flipTransform` 零残留、`clipPath === 'none'`，且 `iframe` 内部输入框文本完全保留未重置。
3. **三方向 Dock、AutoHide 与 Scale/Genie 双模式**：实机验证底部（`targetY > 80`）、左侧（`targetX < -100`）、右侧 + 自动隐藏（`targetX > 100`），以及设置面板即时切换 `Scale`（默认）与 14 顶点多阶段 `Genie` 效果并恢复后清除 `clip-path`。
4. **Dock 3.0 `O(n)` GPU 放大与帧时间实测**：
   - 悬停 `dock-launchpad` 实测视觉宽度由 `56px` 放大超过 `1.15x`，固定布局槽 `style.width/height` 恒定不变，移开后误差 `< 2px` 回到原尺寸；
   - **实机 `requestAnimationFrame` 采样（40 帧）**：`P50 = 16.7ms`，**`P95 = 16.7ms`**，`Max = 16.8ms`（满帧 60 FPS，优于 `<= 20ms` 目标）。
   - 单元测试验证 30 图标 `computeDockFrameLayout` 单次 `O(n)` 前缀和计算所有 29 处相邻间距精确恒定。
5. **真窗口 Mission Control 与 Web 安全应用切换器**：
   - 实机验证 `F3` 唤起时 2 个实时窗口以 `data-mission-live="true"` 直接缩放排布（宽度收缩 `< 0.9x` 且保持原宽高比），按 `Esc` 精准回到原桌面坐标（偏差 `< 3px`）；最小化窗口降级进入底部 `z-618` 托盘且可一键恢复；
   - **实机 `requestAnimationFrame` 采样（Headless Chromium 软件光栅）**：`P50 = 50.0ms`，`P95 = 66.7ms`，`Max = 66.7ms`（已通过去除标题栏冗余嵌套模糊与降低遮罩模糊半径将 P95 从 `83.3ms` 降至 `66.7ms`；Headless 无硬件 GPU 合成环境下全屏 `backdrop-filter` 由 CPU 软件光栅计算，仍需在带硬件 GPU 的真机浏览器上复测确认 `<= 20ms` 目标）。
   - 实机验证 `Alt+\``（`Alt+Backquote`）可靠唤起应用切换器 HUD 并按回车切换聚焦窗口。
6. **Reduced Motion & Reduce Transparency**：实机验证开启后 `html[data-reduce-motion="true"]`、`html[data-reduce-transparency="true"]` 生效，且 `.swhi-dock-glass` 计算样式 `backdropFilter === 'none'`。

## 3. 本轮实机 E2E 捕获并修复的真实缺陷

1. **Dock `TooltipTrigger asChild` 拦截缩放 `MotionValue`**：将 `<motion.div style={{ scale: smoothScale }}>` 移至 `<Tooltip>` 外层，彻底修复 Dock 视觉放大失效问题。
2. **Mission Control 透明外框拦截底部托盘点击**：将 Layer 1 未缩放容器在 `inLiveOverview` 期间设为 `pointer-events: none`（仅实际缩放层接收事件），并将顶部栏与底部最小化托盘提升至 `z-[618]`。
3. **多窗口冗余嵌套模糊超预算**：`design-system.e2e.spec.ts` 捕获 `.swhi-titlebar-glass` 在 `.swhi-window-glass` 内叠加第二层 `backdrop-filter` 导致模糊层数 `13 > 12`，移除标题栏重复模糊后恢复 `9/9 PASS`。
