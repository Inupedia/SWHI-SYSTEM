# UX2 · 系统级动效重构与 macOS 桌面体验 2.0 实施计划

- **状态**：IN PROGRESS
- **关联 ADR**：[ADR-021](../adr/ADR-021-system-motion-and-desktop-ux-2.md)
- **范围**：全量交付 Phase 0（P0）→ Phase 1（P1）→ Phase 2（P2）→ Phase 3（P3），严格遵循 `AGENTS.md` 依赖边界与安全红线。

---

## Phase 0（P0）：统一动效基座、窗口空间轨迹与 Dock 物理升级

1. **统一 Motion 规范与坐标协调器**
   - 在 `packages/system-ui/src/motion/` 建立 `tokens.ts`、`anchor-registry.ts`、`window-geometry.ts`、`index.ts`，通过 `@swhi/system-ui/motion` 导出。
   - `apps/system/src/motion/tokens.ts` 统一代理 `@swhi/system-ui/motion`，消除双套参数。
   - `packages/system-ui/src/lib/motion.ts` 复用统一 Token。
2. **窗口最小化 / 恢复（真实 Dock 坐标 + 可中断 + iframe 保活）**
   - `Dock.tsx` 为每个内置/业务图标注册真实 `DOMRect` 锚点（含 `bottom / left / right` 与 autoHide 回退点）。
   - `WindowFrame.tsx` 与 `SettingsWindow.tsx` 最小化时动态计算朝目标 Dock 图标的 `(dx, dy, scaleX, scaleY)` 与方向感知 `transformOrigin` / Genie 曲线形变；恢复时从同一位置展开；中途点击立刻反向接管；绝不卸载 `iframe`。
3. **窗口最大化 / 还原 FLIP 优化**
   - 移除 `WindowFrame.tsx` / `SettingsWindow.tsx` 的 `left/top/width/height` CSS 过渡，改为基于 `useLayoutEffect` 的 FLIP GPU `transform` 过渡，并与 `dragX/dragY` 零冲突共存。
4. **Dock 动效与物理体验升级**
   - 保留静止坐标余弦模型，重构 `DockTile` 为 GPU `transform: scale()` + 邻近图标 `translate` 位移（消除放大时逐帧 flex 宽高重排），自动扩展容器视觉宽度/高度。
   - 升级启动多段阻尼弹跳（支持 bottom/left/right 方向）、可中断弹簧自动隐藏、临时应用 `AnimatePresence` 进出过渡。
   - 清理重复的 `magicui/dock.tsx` 实现风险（保持导出兼容，标注弃用或统一）。

## Phase 1（P1）：系统叠加层、基础组件补全与 Liquid Glass 层次

1. **系统面板动效重构**
   - `SpotlightOverlay.tsx`：初始紧凑搜索框 → 输入或展开建议平滑高度过渡 + `layoutId` 连续滑动选中高亮 + 选中项右侧 Quick Look 预览卡片。
   - `LaunchpadOverlay.tsx`：桌面渐进退场模糊、网格空间缩放与 `LayoutGroup` 搜索过滤平滑重排。
   - `ControlCenterPanel.tsx`：锚定菜单栏控制中心触发按钮真实坐标动态定位展开。
2. **`@swhi/system-ui` 基础组件补全**
   - `Dialog` 迁移至 `@animate-ui/react/primitives/radix-ui/dialog`（保持 `z-[var(--z-dialog)]`）。
   - `Checkbox` 迁移至 `@animate-ui/react/primitives/radix-ui/checkbox`。
   - `Tabs` 启用 Motion `layoutId` 连续滑动选中指示底板（保持 Radix 无障碍与 API 兼容）。
   - `SegmentedControl` 增加 Motion `layoutId` 弹簧滑块。
   - 新增 `@swhi/system-ui` `Menubar` 封装（基于 `@animate-ui/react/primitives/radix-ui/menubar`），升级 `MenuBar.tsx` 支持菜单横向滑过连续切换（同时保留 `check-design-gates.mjs` 所有可访问性与测试契约）。
3. **Liquid Glass 视觉材质与多窗口层次**
   - 优化 `desktop-glass.css` 与 `window-chrome.tsx`：降低窗口主体 `backdrop-filter` 避免多窗口 GPU 过载，强化标题栏玻璃、边缘高光以及聚焦/失焦窗口阴影反差。

## Phase 2（P2）：拖拽排序、通知中心物理堆叠与 Genie 曲线形变

1. **`@dnd-kit` 集成与边界加固**
   - 在 `@swhi/system-ui` 安装并封装 `@dnd-kit/core`、`@dnd-kit/sortable`、`@dnd-kit/utilities`（`packages/system-ui/src/dnd/`）。
   - 在 `scripts/check-boundaries.mjs` 与 `eslint.config.js` 禁止第一方业务 App 直接引用 `@dnd-kit/*`。
2. **Dock 图标拖拽排序 & Launchpad 应用拖拽排序**
   - Dock 固定应用支持按住拖拽让位排序并持久化至 `preferences.dock.pinnedAppIds`（兼容 `bottom/left/right` 方向）。
   - Launchpad 支持拖拽排序并持久化至 `preferences.launchpad.appOrder`。
3. **通知中心弹性堆叠与滑动关闭**
   - `NotificationCenterPanel.tsx` 通知卡片支持 `AnimatePresence` 弹性进出、展开/折叠堆叠与水平拖拽滑动标为已读/收纳，同时保留全部按钮与键盘可访问性。
4. **iframe 安全 Genie 曲线形变增强**
   - 在 `window-geometry.ts` 中实现基于方向感知的 GPU `clip-path` / `border-radius` / `skew` 漏斗收缩动画，并支持偏好或 `reduceMotion` 下的精准 Scale / 即时降级。

## Phase 3（P3）：Mission Control 窗口总览与 App Switcher

1. **Core 扩展**：`@swhi/system-core` `OverlayKind` 新增 `'mission-control'`，补充单测。
2. **Mission Control（`MissionControlOverlay.tsx`）**：
   - 支持快捷键（`Ctrl+Up` / `F3`）、菜单栏与 Spotlight 命令唤起；
   - 以弹簧网格卡片展示全部打开及最小化窗口（含图标、标题、状态标记、聚焦态、关闭按钮），点击直接恢复/聚焦，点击空白回到桌面。
3. **App Switcher（`AppSwitcherOverlay.tsx`）**：
   - 支持快捷键（`Alt+Tab` / `Alt+Shift+Tab`）唤起 macOS 风格居中毛玻璃 HUD，按顺序高亮切换已运行应用，松开按键或按回车立即激活目标窗口（含最小化恢复）。

## 验收与质量门禁

- 单元测试：覆盖 `system-core`（`mission-control`）、`system-ui`（Motion Token、Anchor Registry、Genie/FLIP 几何计算、`Dialog`/`Tabs`/`SegmentedControl`/`Checkbox`/`Menubar`/`Sortable`）。
- 仓库门禁：`pnpm check:boundaries`、`pnpm check:design`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build` 全部 PASS。
- 端到端与视觉/交互验收：新增 Playwright 回归测试覆盖窗口真实坐标最小化与中断恢复、iframe 跨最小化保活、FLIP 最大化、Dock 悬停放大与拖拽重排、Spotlight 滑块与动态高度、Mission Control、App Switcher 与 Reduced Motion。
