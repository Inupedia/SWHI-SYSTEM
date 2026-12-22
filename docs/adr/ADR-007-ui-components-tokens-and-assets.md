# ADR-007：shadcn/ThanasOS 组件策略、设计 Tokens 与自托管资产

> **Superseded / Evolved 注记**：本 ADR 记录 Phase 1 初始组件与 Token 基线（原位保留以维持 ADR 连续编号）。现役主题引擎、DTCG Token 分层、跨框架适配器、统一页面骨架（`<AppShell>`/`<AppPage>`）与动效体系已演进至 [ADR-015](ADR-015-platform-theme-system.md)、[ADR-021](ADR-021-system-motion-and-desktop-ux-2.md)、[`DESIGN.md`](../../DESIGN.md) 与 [`docs/design/component-api.md`](../design/component-api.md)。

- **状态**：部分被 [ADR-015](ADR-015-platform-theme-system.md) 与 [ADR-021](ADR-021-system-motion-and-desktop-ux-2.md) 取代
- **日期**：2026-12-07
- **关联**：[`DESIGN.md`](../../DESIGN.md)、[`docs/design/component-api.md`](../design/component-api.md)

## 背景

SWHI System 需要兼顾 macOS 桌面级毛玻璃质感（Liquid Glass、空间层次、弹簧微交互）与企业级可访问性、浅色/深色对比度及知识产权合规性。

## 决策

1. **组件决策顺序**：复用 `@swhi/system-ui` 共享原语 → 基于 Radix UI 的 shadcn 源码（`Button`、`Dialog`、`Input`、`Switch`）→ 自研桌面专属组件（`Dock`、`WindowFrame`、`Launchpad`、`Spotlight`、`ControlCenter`）。严禁引入 Ant Design / MUI / Element Plus 等重型组件库。
2. **统一 CSS Tokens**：所有颜色、圆角、阴影、玻璃模糊度、z-index 层级集中定义在 `@swhi/system-ui` 样式层（现已拆分为 `packages/system-ui/src/styles/theme.css`、`desktop-glass.css`、`motion.css` 等），同时提供 `.swhi-reduce-transparency` 与 `prefers-reduced-motion` / `.swhi-reduce-motion` 降级样式，保证高对比与低性能设备可用性。
3. **正文实色高对比**：毛玻璃材质仅用于 MenuBar、Dock、浮层与窗口标题栏外框；正文、设置表单与业务应用内容区保持高对比实色表面。
4. **100% 自托管原创资产**：使用系统原生中英文字体栈（零 Google Fonts 外链）、Lucide 图标 + 原创渐变圆角 squircle 图标与 5 套原创矢量山峦/光晕壁纸，彻底消除第三方商标与版权风险。

## 后果

- 浅色/深色/跟随系统模式、125%/150% 缩放与减弱动画/透明度偏好一致生效。
- 生产构建产物自包含，可在无外网企业内网环境离线加载。
