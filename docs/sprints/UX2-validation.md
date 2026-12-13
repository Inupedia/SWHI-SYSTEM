# UX2 · 系统级动效重构与 macOS 桌面体验 2.0 验收记录

- **验收日期**：2026-12-13
- **关联文档**：[ADR-021](../adr/ADR-021-system-motion-and-desktop-ux-2.md) · [实施计划](UX2-plan.md)
- **执行环境**：Windows · Node `v22.24.0` · pnpm `10.33.2`

## 1. 交付项核对

| 阶段 | 交付内容 | 关键文件 | 状态 |
|---|---|---|---|
| **Phase 0** | 统一 Motion Token、Shell Anchor Registry、Genie/Scale/FLIP 几何与 Dock GPU 数学内核 | `packages/system-ui/src/motion/{tokens,anchor-registry,window-geometry,dock-math,index}.ts`、`apps/system/src/motion/tokens.ts` | **DONE** |
| **Phase 0** | 窗口真实 Dock 坐标最小化/恢复（含方向感知 Genie 漏斗 + 中途打断反向恢复 + iframe 保活）与 FLIP 最大化/还原 | `apps/system/src/windows/WindowFrame.tsx`、`apps/system/src/settings/SettingsWindow.tsx` | **DONE** |
| **Phase 0/2** | Dock GPU `transform` 缩放 + 邻近位移、锚点注册、全方向多段阻尼弹跳、可中断弹簧自动隐藏、临时应用进出动画与 `@dnd-kit` 固定应用拖拽排序 | `apps/system/src/dock/Dock.tsx`、`packages/system-ui/src/dnd/sortable.tsx` | **DONE** |
| **Phase 1** | `@swhi/system-ui` 基础组件补全（Animate UI `Dialog`/`Checkbox`/`Menubar`、Motion `layoutId` 滑块 `Tabs`/`SegmentedControl`）与 Liquid Glass 四层材质/窗口焦距阴影优化 | `packages/system-ui/src/ui/{dialog,checkbox,tabs,menubar}.tsx`、`SegmentedControl.tsx`、`desktop-glass.css`、`window-chrome.tsx` | **DONE** |
| **Phase 1/2** | Spotlight 动态高度 + 连续滑块 + Quick Look 预览、Launchpad `LayoutGroup` + 拖拽排序持久化、Control Center 菜单栏锚点对齐、MenuBar 连续滑过切换 | `apps/system/src/{spotlight,launchpad,control-center,menubar}/*` | **DONE** |
| **Phase 2** | 通知中心弹性堆叠与水平滑动标为已读；边界门禁禁止业务 App 直接引用 `@dnd-kit/*` | `apps/system/src/notifications/NotificationCenterPanel.tsx`、`scripts/check-boundaries.mjs`、`eslint.config.js` | **DONE** |
| **Phase 3** | `@swhi/system-core` 扩展 `'mission-control'`，新增调度中心窗口总览（`F3` / `Ctrl+↑` / 菜单栏 / Spotlight）与 `Alt+Tab` 应用切换器 HUD | `packages/system-core/src/events/event-bus.ts`、`apps/system/src/mission-control/MissionControlOverlay.tsx`、`apps/system/src/switcher/AppSwitcherOverlay.tsx`、`DesktopShell.tsx` | **DONE** |

## 2. 自动化门禁与测试结果

| 检查项 | 命令 | 结果 | 实测摘要 |
|---|---|---|---|
| 依赖边界检查 | `pnpm check:boundaries` | **PASS** | 18 个 workspace 包 DAG 无环、无头核心纯净、已封禁第一方 App 直接引入 `@dnd-kit/*` |
| 设计系统静态门禁 | `pnpm check:design` | **PASS** | Token、领域组件、Shell 契约、可访问性、纯文本渲染全绿 |
| ESLint 静态检查 | `pnpm lint` | **PASS** | 0 errors / 0 warnings |
| 全工作区 TypeScript 严格检查 | `pnpm typecheck` | **PASS** | 18/18 packages 通过 |
| `@swhi/system-ui` 单元测试 | `pnpm --filter @swhi/system-ui test` | **PASS** | 8/8 files，**35/35 tests**（含 `motion-system.test.ts` 与 `motion-components.test.tsx`） |
| `@swhi/system-core` 单元测试 | `pnpm --filter @swhi/system-core test` | **PASS** | 2/2 files，**19/19 tests**（含 `mission-control` overlay 状态机） |
| `@swhi/system` 单元测试 | `pnpm --filter @swhi/system test` | **PASS** | 6/6 files，**17/17 tests**（含 Launchpad `customOrder` 排序） |
| 其余非 PG 包单测（contracts/sdk/runtime/theme/files/app-factory/platform-api 非库路由） | `pnpm --filter ... test`（Node 22.24.0） | **PASS** | 全部通过（含 `publisher-routes.test.ts` 4/4） |
| 全工作区生产构建 | `pnpm build` | **PASS** | 18/18 packages 构建成功 |
| 生产产物洁净度扫描 | `node scripts/verify-prod-artifacts.mjs` | **PASS** | 97 个构建产物文件扫描无测试 fixture / 敏感残留 |
| `platform-api` 真实 PostgreSQL 集成测试 | `pnpm --filter @swhi/platform-api test` | **BLOCKED** | 本地宿主机无 Docker / PostgreSQL 实例监听 `127.0.0.1:54329`（`ECONNREFUSED`），待连入 PG 16 测试库复验 |
| Playwright 端到端与浏览器交互回归 | `pnpm test:e2e`（含新增 `tests/e2e/motion-ux2.e2e.spec.ts`） | **BLOCKED** | 依赖 `platform-api` 与 `127.0.0.1:54329` 测试库启动；新增用例已落盘，待启动 PG 后在 Chromium/WebKit 执行实机帧率与交互回归 |

## 3. 待在具备 PostgreSQL / Docker 环境补跑的实机验收命令

```bash
# 启动测试库后执行
pnpm --filter @swhi/platform-api test
pnpm test:e2e tests/e2e/motion-ux2.e2e.spec.ts
pnpm test:e2e
```
