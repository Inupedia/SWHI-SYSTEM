# ADR-021: System Motion 2.0、跨组件空间协调与桌面交互架构

- **状态**：已采纳
- **日期**：2026-12-13
- **关联文档**：[ADR-002](ADR-002-monorepo-and-package-boundaries.md)、[ADR-007](ADR-007-ui-components-tokens-and-assets.md)、[ADR-015](ADR-015-platform-theme-system.md)

## 1. 背景与问题

在 `apps/system` 与 `@swhi/system-ui` 既有实现中，系统已具备 Motion (`^14.12.0`)、`@animate-ui/react` (`^2.4.6`) 与无头内核 `@swhi/system-core`，但与原生 macOS 桌面体验仍存在以下结构性差距：

1. **窗口与 Dock 缺乏空间锚点关联**：`WindowFrame` 与 `SettingsWindow` 最小化采用硬编码 `{ y: 300, scale: 0.28 }`，与目标 Dock 图标坐标和 Dock 停靠方向（`bottom / left / right`）完全脱节。
2. **窗口最大化触发连续布局重排**：使用 `transition: left/top/width/height 260ms`，在动画帧期间持续触发布局和内部 `iframe` 尺寸变更。
3. **Dock 存在两套实现且缺少交互闭环**：`apps/system/src/dock/Dock.tsx` 使用 `width/height` 驱动放大，与 `packages/system-ui/src/magicui/dock.tsx` 并存；缺少图标锚点注册、可中断弹簧自动隐藏、全方向阻尼弹跳和拖拽排序。
4. **Motion 规范分裂**：`apps/system/src/motion/tokens.ts` 与 `packages/system-ui/src/lib/motion.ts` 各自维护一套参数；`Dialog`、`Checkbox`、`Tabs` 滑块、`SegmentedControl`、`MenuBar` 尚未完全发挥已安装的 Animate UI / Motion 能力。
5. **多窗口管理能力不足**：面对未来二十余个业务应用，缺少系统级 Mission Control 窗口总览与 `Alt/Cmd+Tab` 应用切换器。

## 2. 架构决策

### 2.1 单一动画引擎与依赖边界
- **唯一核心动效引擎**：保留 `motion`（Motion for React），不引入 GSAP / React Spring 以避免多套 RAF 循环与包体冗余。
- **第三方交互依赖全部收敛在 `@swhi/system-ui`**：包括 `@animate-ui/react`、`motion`、以及新引入的 `@dnd-kit/core`、`@dnd-kit/sortable`、`@dnd-kit/utilities`。
- 扩展 `scripts/check-boundaries.mjs` 与 `eslint.config.js`，禁止任何第一方业务 App 直接引用 `@dnd-kit/*`。
- **不直接替换 `DesktopShell` / `@swhi/system-core`**：`react-ui-os` 与 `ThanasOS` 仅作为交互范式参考；所有窗口、叠加层（含 `mission-control`）状态继续由无头 `@swhi/system-core` 权威管理。

### 2.2 统一 Motion Token 与 Shell Anchor Coordinator
- 在 `@swhi/system-ui` 建立统一动效原语层（`packages/system-ui/src/motion/`），通过 `@swhi/system-ui/motion` 导出：
  - `MOTION_DURATIONS`、`MOTION_EASINGS`、`MOTION_SPRINGS`、`motionTransitions`、`pickTransition`；
  - `ShellAnchorRegistry`（记录 Dock 图标、菜单栏触发按钮的实时 `DOMRect` 与回退边锚点）；
  - `computeMinimizeTargetTransform()` 与 `computeGenieClipPath()`（针对跨源 `iframe` 安全约束设计的坐标变换 + GPU 曲线形变）。
- `apps/system/src/motion/tokens.ts` 降级为对 `@swhi/system-ui/motion` 的兼容重导出，彻底消除两套 Token 分裂。

### 2.3 iframe 安全的窗口最小化与最大化策略
- **严禁卸载或克隆替换业务 `iframe`**：跨源 `iframe` 无法通过常规 DOM 克隆/Canvas 截图保真采样，因此窗口最小化始终作用于真实窗口容器本身，保持 `iframe` 挂载与未提交状态完整。
- **最小化 / 恢复双模式**：
  - **Genie Curve + 真实坐标收缩（默认）**：基于目标 Dock 图标实时 `DOMRect` 计算 `(dx, dy, scaleX, scaleY)` 与方向自适应 `clip-path` 漏斗路径（底部/左侧/右侧 Dock 分别对齐），在 GPU 合成层完成可中断过渡；动画途中点击 Dock 图标立刻反向接管展开。
  - **精确 Scale 降级 / Reduced Motion**：当 `reduceMotion` 开启时立即切换无位移动画；在不支持或关闭曲线形变时平滑退化为精准坐标 Scale。
- **最大化 / 还原 FLIP 过渡**：状态切变瞬间提交目标 `bounds`，由 `useLayoutEffect` 计算旧/新几何反变换 `(dx, dy, scaleX, scaleY)` 并通过 GPU `transform` 平滑收敛到单位矩阵，消除每帧 `left/top/width/height` 触发布局和 `iframe` 反复 reflow。

### 2.4 Dock 统一与拖拽重排
- 保留 `Dock.tsx` 已验证无自激抖动的**静止坐标余弦模型**，升级为 GPU `transform` 缩放 + 邻近图标位移 + 容器弹性平滑过渡；移除冗余的 `magicui/dock.tsx` 重复实现（或转为指向系统原语的薄封装并保持既有导出兼容）。
- 通过 `@swhi/system-ui` 封装的 `@dnd-kit` 排序原语支持 Dock 固定应用拖拽重排与 Launchpad 应用自定义顺序拖拽，持久化复用现有 `UserPreferences.dock.pinnedAppIds` 与 `UserPreferences.launchpad.appOrder` 契约，无需额外数据库表变更。

### 2.5 系统级多窗口视图（Mission Control & App Switcher）
- 在 `@swhi/system-core` 的 `OverlayKind` 扩展 `'mission-control'`，支持通过快捷键（`Ctrl+Up` / `F3`）、菜单栏或 Dock 唤起所有已打开/最小化窗口的弹簧网格总览，支持直接聚焦、恢复最小化窗口、关闭窗口与桌面快速切换。
- 在 `DesktopShell` 集成 macOS 风格应用切换器 HUD（`Alt+Tab` / 快捷键唤起），支持键盘连续循环切换与释放确认。

### 2.6 Liquid Glass 分层与渲染性能平衡
- 优化 `packages/system-ui/src/styles/desktop-glass.css` 与 `window-chrome.tsx`：
  - 将四层材质（Desktop Glass / Floating Glass / Window Chrome Glass / Content Surface）进一步解耦，降低 `.swhi-window-glass` 主体 `backdrop-filter` 半径避免多窗口 GPU 过载，强化窗口标题栏玻璃感与聚焦/失焦的阴影及边缘高光区分。

## 3. 合成层隔离、飞行材质与控件约束

1. **窗口 5 层隔离与零常态 `clip-path`**：`WindowFrame` 与 `SettingsWindow` 拆分为 `Geometry+Drag+inert` → `FLIP/Overview/Minimize Transform` → `Unclipped Shadow` → `Clip+Glass` → `Chrome+Content`，统一由 `useWindowMotion` 驱动；常态下 `clip-path` 严格为 `none` 以保护外阴影；最小化窗口加挂 `inert` 与 `aria-hidden="true"` 阻断键盘焦点进入。
2. **默认 Scale + 可选 14 顶点 Genie**：`@swhi/system-contracts` 定义 `dock.minimizeEffect: 'scale' | 'genie'`（默认 `'scale'`），缩放效果采用等比坐标收缩与末端淡出；Genie 采用 5 阶段 14 顶点三次 S 曲线采样轮廓，并在恢复前重新测量 Dock 图标实时坐标以兼容重排与方向切换。
3. **最小化/恢复飞行材质**：祖先 `opacity < 1` 会成为 Backdrop Root 导致 `backdrop-filter` 失效；`useWindowMotion` 暴露 `transition` 状态并标记 `data-window-transition`，飞行期切换不透明材质、关闭模糊、去除描边，Genie `clip-path` 上移至 section 同步裁剪边框，透明度仅在飞行后段下降。
4. **Dock 3.0 集中式 `O(n)` 前缀和引擎**：`Dock.tsx` 与 `dock-math.ts` 采用单次前缀和 `O(n)` 集中计算并缓存静止容器几何（`onMouseMove` 零 `getBoundingClientRect()`），内部缩放按钮注册进 `ShellAnchorRegistry`。
5. **真窗口 Mission Control 与合成预算**：`MissionControlProvider` 与 `computeMissionControlLayout` 直接对已挂载真实 `WindowFrame` / `SettingsWindow` 应用独立 `overviewTransform`（绝不篡改 Core 持久化 `bounds` 或重载跨源 `iframe`）；移除 `.swhi-titlebar-glass` 重复 `backdrop-filter` 控制多窗口模糊面预算（`<= 12`），应用切换器支持 `Alt+\`` 快捷键与菜单栏/Spotlight 入口。
6. **单一分段控件与过渡禁令**：`primitives/SegmentedControl`（`radiogroup` + 漫游焦点）为唯一单选分段控件，无 `TabsContent` 的 `Tabs` 禁止代用；`apps/system` 与 `system-ui` 的 `ui/`、`primitives/` 禁止 `transition-all`（均由 `check:design` 门禁强制）。

## 4. 后果与验证要求

- **正面收益**：所有升级后的基础组件（Animate UI `Dialog` / `Checkbox` / 滑动 `Tabs` / Motion `SegmentedControl` / `Menubar` / `Sortable` / 统一 Motion Token）沉淀在 `@swhi/system-ui`，业务 App 及 App Factory 未来生成的全部应用天然继承。
- **验证红线**：全量通过 `pnpm check:boundaries`、`pnpm check:design`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`，并在真实 Chromium 环境下通过 Playwright 交互与动画/性能验收测试；任何调试用 Motion 展示不进入生产构建。
