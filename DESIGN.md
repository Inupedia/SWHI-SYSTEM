---
version: "1.0"
name: "InupediaOS / SWHI System 统一工作台设计系统"
description: "源自 S01 (swhi-production-management) 的全局视觉规范，统一驱动桌面 Shell、系统设置、文件资源及后续全部业务应用（支持浅色与深色模式）"
source_reference: "swhi-production-management/DESIGN.md"
colors:
  light:
    primary: "#0A5FD6"
    primary-hover: "#084FB3"
    primary-foreground: "#FFFFFF"
    ring: "#0A5FD6"
    accent: "#EBF3FF"
    accent-foreground: "#084FB3"
    canvas: "#F2F4F7"
    surface: "#FFFFFF"
    surface-secondary: "#F8F9FC"
    sidebar: "#F7F8FA"
    foreground: "#111827"
    muted: "#EEF0F5"
    muted-foreground: "#59606E"
    border: "#E3E6EE"
    input: "#CBD0DC"
    success: "#156F3D"
    success-soft: "#EAF7EF"
    warning: "#9A5400"
    warning-soft: "#FFF5E3"
    danger: "#C61A2C"
    danger-soft: "#FFF0F2"
    info: "#0854BF"
    info-soft: "#ECF3FF"
    neutral: "#4F5665"
    neutral-soft: "#EEF0F5"
  dark:
    primary: "#3B8BFF"
    primary-hover: "#5CA0FF"
    primary-foreground: "#FFFFFF"
    ring: "#3B8BFF"
    accent: "#1C2D4A"
    accent-foreground: "#7DB8FF"
    canvas: "#12151D"
    surface: "#181C26"
    surface-secondary: "#1E2330"
    sidebar: "#151922"
    foreground: "#EEF2F8"
    muted: "#212735"
    muted-foreground: "#96A0B5"
    border: "#272E3F"
    input: "#343D52"
    success: "#4ADE80"
    success-soft: "rgba(34, 197, 94, 0.14)"
    warning: "#FBBF24"
    warning-soft: "rgba(245, 158, 11, 0.15)"
    danger: "#F87171"
    danger-soft: "rgba(239, 68, 68, 0.16)"
    info: "#60A5FA"
    info-soft: "rgba(59, 130, 246, 0.16)"
    neutral: "#9CA3AF"
    neutral-soft: "rgba(148, 163, 184, 0.14)"
typography:
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", sans-serif'
    fontSize: "0.9375rem"
    lineHeight: 1.65
  control: { fontSize: "0.875rem", lineHeight: 1.5, fontWeight: 500 }
  supporting: { fontSize: "0.75rem", lineHeight: 1.5, fontWeight: 400 }
  mono: { fontFamily: '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }
rounded:
  xs: "6px"
  sm: "8px"
  control: "10px"
  group: "12px"
  panel: "16px"
  overlay-compact: "20px"
  overlay: "24px"
  pill: "999px"
---

# InupediaOS / SWHI System 统一工作台设计系统

## 1. 设计取向与跨应用单一事实来源

本规范直接继承并统一了 **S01（`swhi-production-management`）** 的 macOS 风格高密度工作台视觉语言，并将 **全部 UI 依赖（shadcn/ui、Radix UI、Animate UI、Base UI、Magic UI、ReUI、Motion、Sonner、Lucide Icons）与全部通用组件** 完整提炼至 `@swhi/system-ui`。

- **唯一 UI 依赖层**：`apps/system`、`apps/production-management`、`apps/files` 及所有后续新应用均 **不再各自安装** 任何第三方 UI 组件库或重复拷贝 `components/ui`，只需依赖 `@swhi/system-ui` 即可自动获得全套组件与动效，修改 `@swhi/system-ui` 即全系统同步生效：
  - 主题样式入口：`@import "@swhi/system-ui/theme.css";`（内置 Tailwind v4 `@theme`、明暗变量、`motion.css` 及 `@source` 自动扫描；桌面 Shell 额外引入 `@import "@swhi/system-ui/desktop-glass.css";`）
  - 根 Provider：`<SystemUIProvider>`（统一装配 `MotionConfig`、`AnimateUIProvider`、`LazyMotion`、`TooltipProvider`、`ConfirmProvider`、`data-pointer-input` 与 `Sonner Toaster`）
  - 导出子路径：`@swhi/system-ui`（全部 42 个 shadcn/AnimateUI 控件 + 桌面组件）、`@swhi/system-ui/ui/*`、`@swhi/system-ui/magicui/*`、`@swhi/system-ui/reui/*`、`@swhi/system-ui/patterns`、`@swhi/system-ui/icons`、`@swhi/system-ui/motion`、`@swhi/system-ui/sonner`

## 2. 色彩与明暗双模规范

- 浅色模式以 `#F2F4F7` 画布衬托 `#FFFFFF` 实色工作面与 `#F7F8FA` 侧边栏，系统蓝 `#0A5FD6` 集中用于主操作、选中态与焦点环。
- 深色模式以 `#12151D` 画布衬托 `#181C26` 工作面与 `#151922` 侧边栏，高对比提亮蓝 `#3B8BFF` 与 `#1C2D4A` 选中底色保证 ≥ 4.5:1 可读性。
- 所有状态色（成功/警告/危险/信息/中性）统一使用 `*-soft` 浅底 + 主语义文字色，禁止硬编码杂散色值。

## 3. 控件、圆角、阴影与微动效

- **选择器与菜单**：严禁使用未经封装的浏览器原生 `<select>` 或手工定位 `<div>` 右键菜单；统一使用 `@swhi/system-ui` 提供的 Radix `Select` 与 `ContextMenu`（Portal 渲染、边缘碰撞避让、键盘导航、焦点管理与 `shadow-float` 浮层阴影）。
- **圆角阶梯**：小徽标 `6–8px`，按钮/输入框/选择器 `10px`，控件组与浮层菜单 `12px`，主内容面板与卡片 `16px`，对话框与 Quick Look `20–24px`。
- **表格与列表**：标准行高 `44px`（`h-11`），粘性半透明表头（`bg-surface-secondary/95 backdrop-blur-sm`），数字、容量、日期统一启用 `tabular-nums`。
- **微动效**：按钮使用 `app-press`（90ms 轻按压 `scale: 0.98`），列表/导航行使用 `app-press-row`，可交互卡片使用 `app-lift`（悬停 2px 轻抬升 + `shadow-float`），弹层使用 `app-dialog-fade`；严格响应 `prefers-reduced-motion`。
- **浏览器细节**：统一设置 `text-autospace: ideograph-alpha ideograph-numeric`、`line-break: strict`、`caret-color: var(--primary)`、`::selection` 品牌浅蓝选区及轻量 macOS 风格滚动条。

## 4. 新应用接入模板（标准 3 步）

1. 在 `package.json` 仅依赖 `"@swhi/system-ui": "workspace:*"` 与 `react / react-dom`（开发依赖 `@tailwindcss/vite` + `tailwindcss`，已在 `scripts/check-boundaries.mjs` 纳入合规白名单）。
2. 在 `src/index.css` 顶部直接引入 `@import "@swhi/system-ui/theme.css";`（无需单独维护 `tailwind.config.ts` 或 `postcss.config.js`）。
3. 在 `src/main.tsx` 使用 `<SystemUIProvider>` 包裹根组件，业务页面直接从 `@swhi/system-ui`、`@swhi/system-ui/patterns`、`@swhi/system-ui/icons`、`@swhi/system-ui/sonner` 引入所有组件；仅在当前 App 内编写业务定制组件。
