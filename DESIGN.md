---
version: "4.0"
name: "InupediaOS · Liquid Glass (WebGL2) 统一应用设计规范"
description: "全系统（含 apps/system 与所有独立业务应用）遵循的四层设计架构（L0–L3）、基于 bilalgursen/liquid-glass 的 WebGL2 真实光学玻璃与控件优先法则、全局统一 40/48px 两档语义控件契约、纯白工作画布与浅灰侧栏表面哲学，以及 Theme System v3 视觉语言规范"
reference_os: "macOS 26 (Tahoe · Liquid Glass)"
shared_package: "@swhi/system-ui"
---

# SWHI System（界面品牌：InupediaOS）· Liquid Glass 统一应用设计规范（DESIGN.md）

> **核心原则**：全面采用 [`bilalgursen/liquid-glass`](https://github.com/bilalgursen/liquid-glass)（WebGL2 真实光学折射 + 物理弹簧交互，原样 vendored 于 `packages/system-ui/src/vendor/liquid-glass/`，详见 [ADR-034](docs/adr/ADR-034-liquid-glass-webgl2-ui-adoption.md)），以 **macOS 26（Tahoe）Liquid Glass 视觉语言 + Apple HIG 交互习惯 + 成熟企业级桌面软件信息结构**，建立约束全平台所有应用（含 `apps/system`、`apps/production-management`、`apps/files`、`apps/message`、`apps/app-factory`、`apps/dev-diagnostics`）的统一设计标准。所有基础控件、光学材质桥接与皮肤契约集中托管于 `@swhi/system-ui`，任何应用不得私自引入第三方 UI 库或另造外壳。

---

## 1. 架构铁律：四层设计体系与唯一 UI 依赖层（`@swhi/system-ui`）

### 1.1 SWHI 四层设计架构（L0 – L3）

**玻璃属于交互控件、系统浮层与顶层导航，绝不用于业务主画布与数据容器；越接近业务数据，越需要稳定、清晰、高对比的实色表面。**

| 层级 | 范围 | 典型元素 | 默认材质原则 |
|---|---|---|---|
| **L0 · Desktop Environment** | OS 桌面空间 | Wallpaper、透明 MenuBar、悬浮 Dock、桌面小组件、Mission Control | 透明 / WebGL2 `LiquidGlassPaneLayer` + `shell.glass.regular` / `shell.glass.clear` |
| **L1 · System Chrome** | 共享系统铬条与浮层 | Window Titlebar、App Toolbar、Sidebar、Control Center、Spotlight、Notification Center、Intelligence Panel | 侧栏与标题栏实色/磨砂分界；悬浮面板启用 WebGL2 `LiquidGlassPaneLayer` |
| **L2 · Application Workspace** | 应用工作空间 | 导航结构、Page Header、FilterPanel、DataTable、业务卡片、表单容器、ScrollArea | **容器恒为实色** `surface.window` / `surface.canvas` / `surface.card`；**内部交互控件与弹出层使用 Liquid Glass** |
| **L3 · Domain Content** | 业务专业领域 | 水利工程、水文监测、GIS 地图、BIM/CAD 预览、项目与工时台账 | 高对比实色 + 受保护的 `status.*` / `domain.*` 语义色 |

### 1.2 唯一 UI 依赖层边界

- **全量依赖托管**：`bilalgursen/liquid-glass`（原样 vendored，禁止手改）、`@ui-sdk/core` / `@ui-sdk/react`（严格锁版本匹配 `packages/system-ui/src/vendor/liquid-glass/UPSTREAM.json`）、shadcn/ui、Radix UI、Animate UI（`@animate-ui/react`）、Base UI（`@base-ui/react`）、Magic UI（含 `ProgressiveBlur`）、ReUI、Motion、Lucide Icons、Date-fns、Headless Tree 与 Tailwind v4 主题全部由 `@swhi/system-ui` 统一安装与源码导出。全站 Toast 已由上游 `GlassToaster` 替代 Sonner，不再引入 `sonner`。
- **应用零重复安装**：`apps/system`、`apps/production-management`、`apps/files`、`apps/message`、`apps/app-factory`、`apps/dev-diagnostics` 及未来新应用仅依赖 `@swhi/system-ui` 与统一的 `<SystemUIProvider>` / `notify.*` 反馈入口，只在各自包内编写**业务定制组件**。
- **`cn()` 自定义 Token 保护**：[cn.ts](packages/system-ui/src/lib/cn.ts) 必须通过 `extendTailwindMerge` 显式注册全部自定义 `@theme` 字号类（`display` / `page-title` / `detail-title` / `section-title` / `body` / `control` / `supporting` / `caption` / `metric`）与阴影类（`soft` / `card` / `float` / `modal`），禁止退回裸 `twMerge`，避免与颜色类组合时静默剥离字号或颜色（已由 [consistency.test.ts](packages/system-ui/src/__tests__/consistency.test.ts) 自动化锁死）。
- **自动化约束**：`pnpm check:boundaries`、`pnpm check:liquid-glass` 与 ESLint 禁止第一方应用直接依赖 Radix、Animate UI、Base UI、Lucide、Motion 或 `@ui-sdk/*`，禁止篡改 `packages/system-ui/src/vendor/liquid-glass/**`，禁止应用内新建 `src/ui` 平台控件或重定义全局主题色。

---

## 2. Liquid Glass（WebGL2）材质引擎与窗口外壳契约

### 2.1 WebGL2 光学桥接与无障碍降级（`LiquidGlassSurfaceBridge`）

`<SystemUIProvider>` 在根部挂载 `<LiquidGlassSurfaceBridge>`（[liquid-glass-surface.tsx](packages/system-ui/src/lib/liquid-glass-surface.tsx)），实时观测 `<html>` 的 Theme Engine 状态并驱动上游 `GlassSurfaceProvider` 与物理节拍 `setGlassTempo('quick')`：

- **`material="liquid-glass"`（默认）**：向控件下发 `surface="hybrid"`，向弹出层/系统浮层下发 `LiquidGlassPaneLayer`（`tint: 0.6` / `blur: 10.25` / 边缘折射着色器），向输入域下发 `kind="field"`（`tint: 0.74` / `blur: 3.5`）。
- **`material="frosted"`**：切换为柔和磨砂 `surface="frosted"`。
- **`material="solid"` / `data-reduce-transparency="true"` / `data-high-contrast="true"`**：标记 `data-swhi-glass-solid="true"`，卸载非交互 `LiquidGlassPaneLayer` 并通过 `--glass-tint: 1` 强制全部 `[data-glass-host]` 退回不透明高对比实色表面。
- **WebGL2 自动兜底**：若运行环境无 WebGL2 上下文（如无头测试或禁用硬件加速），上游引擎自动回落到等价 CSS 玻璃表现，不抛异常。

### 2.2 材质分层与规范 Token（全部由 Theme Engine 下发）

组件不得自行写死 `blur`、`opacity` 或暗色阴影，必须统一消费 Theme Engine 的 `--swhi-*` Token 与 `@swhi/system-ui` 光学组件：

| 逻辑 Token | CSS 变量 / 组件与工具类 | 适用区域 | 材质行为 |
|---|---|---|---|
| `shell.menubar` | `--swhi-shell-menubar-bg` / `.swhi-menubar-glass` | 顶部菜单栏（`28px`） | 默认**全透明**悬浮于壁纸之上，按壁纸顶缘亮度自动切换 `data-menubar-tone="dark" \| "light"` 可读墨色；`frosted` 为轻磨砂；`solid` / `high-contrast` / `reduce-transparency` 退回不透明实色 |
| `shell.glass.regular` | `--swhi-shell-glass-regular` / `.swhi-glass-regular` + `<LiquidGlassPaneLayer>` | Control Center、Notification Center、Intelligence Panel、悬浮 Dock（`.swhi-dock-glass` + `--swhi-shell-dock-shadow`） | WebGL2 光学折射面板 + Token 化 Dock 阴影与圆润胶囊（`rounded-3xl`）；`AppIcon` 与胶囊分离 |
| `shell.glass.clear` | `--swhi-shell-glass-clear` / `.swhi-glass-clear` + `<LiquidGlassPaneLayer>` | Spotlight、App Switcher HUD、桌面小组件（`--swhi-shell-widget-*`） | 更高透明度 Clear Glass，配高对比文字与清晰折射高光边 |
| `shell.glass.frosted` | `--swhi-shell-glass-frosted` / `.swhi-titlebar-glass` / `.macos-sidebar-glass` / `.macos-header-glass` | 窗口标题栏（`40px`）、侧边导航栏（`240px`/`64px`，浅色 `#f5f5f7` / 深色 `#232325`）、应用停靠顶栏（`56px`） | 柔和导航层分界；`<AppShell>` 默认采用 `headerMode="docked"` 停靠纯白磨砂顶栏（带底部分隔线）；显式 `headerMode="floating"` 时在滚动时启用 **Scroll Edge Effect**（`data-scrolled="true"`） |
| `surface.window` | `--swhi-shell-window-surface` / `.swhi-window-body` | 应用窗口内容主体（`WindowFrame`） | **恒为实色**（默认浅色 `#ffffff` / 深色 `#1c1c1e`），杜绝全窗毛玻璃与壁纸透色 |
| `surface.canvas` | `--swhi-color-surface-canvas` / `.macos-stage-surface` | 应用主舞台画布（`SettingsWindow` / `AppShell`） | **纯白工作画布**：默认浅色 `#ffffff` / 深色 `#1c1c1e`，与中性灰侧栏形成清晰 L1/L2 分层；路由根容器严禁私自覆写 `bg-card` / `bg-white` / `bg-canvas` |
| `surface.card` | `--swhi-color-surface-card` / `<ContentSurface variant="card">` / `.surface-frame` | 数据卡片、表格、表单容器、GIS 信息面板 | 实色结构化细描边表面（`rounded-2xl` / `rounded-lg border border-border/85 bg-card shadow-soft`），遵循**外大内小同心圆角递减法则**（窗口 `--swhi-radius-window` → 玻璃弹窗/抽屉 `rounded-3xl` → 菜单/卡片 `rounded-2xl` / `rounded-lg` → 胶囊控件 `rounded-full` / `rounded-xl`），严禁硬编码 `rounded-[Npx]` |
| `surface.popover` | `data-glass-host=""` + `<LiquidGlassPaneLayer>` | 下拉菜单、右键菜单、选择器、Popover、Dialog、Sheet、Drawer、Tooltip、HoverCard | WebGL2 实时折射浮层（`rounded-2xl` / `rounded-3xl`），`solid` / 高对比度 / 降低透明度时退回实色 |

> **LightningCSS / Vite 8 强制规则**：所有手写 CSS 规则中，**`-webkit-backdrop-filter` 必须写在标准 `backdrop-filter` 之前**，否则 Vite 8 / LightningCSS 压缩时会丢弃标准 `backdrop-filter`（已由单元测试锁死）。

### 2.3 标准 `<AppShell>`、统一页面骨架与跨应用布局模板

- **侧栏与折叠规范（全应用统一，禁止自造侧栏）**：所有第一方业务应用必须使用 `@swhi/system-ui` 的 `<AppShell>`，禁止另起 `<aside>` 或在顶栏自造折叠图标按钮。侧栏提供标准宽度 `sidebarWidth="default"`（`240px` / `w-60`）与宽列表预设 `sidebarWidth="wide"`（`288px` / `w-72`，适用即时通讯等主从列表应用）；折叠后均收窄至 `64px`（`w-16`），通过右侧居中边缘折叠胶囊（`data-slot="app-shell-sidebar-toggle"`）切换，窄屏 `<1024px` 自动切换左侧 `<Sheet>`。品牌图标、折叠态图标与底部 `<AppShellIdentityFooter>` 锁定在 `x = 32px` 中轴；导航项 `<AppShellNavItem>` 统一 `40px`（`min-h-11 lg:min-h-10`）与 `text-control`（`14px`）。
- **顶栏与身份栏**：固定 `56px`，默认 `headerMode="docked"`（纯白磨砂停靠顶栏 + `border-b`，仅承载面包屑与 `headerRight`，**严禁**在顶栏渲染认证状态胶囊）；用户身份与角色统一由侧栏左下角 `<AppShellIdentityFooter>` 跨应用零差异承载。
- **统一 SDK 页面解剖（全部从 `@swhi/system-ui` 根入口导出）**：
  - `<AppPage layout="viewport" | "scroll" width="full" | "contained" | "narrow">`：锁定统一外边距（`px-5 py-4 lg:px-6 lg:py-5`）与区块间距（`gap-4`），`contained = max-w-6xl mx-auto`、`narrow = max-w-4xl mx-auto`。
  - `<PageHeader title description meta leading actions size="default" | "compact">`：`<h1>` 始终位于卡片外顶部（`default: text-page-title 26px`；`compact: text-detail-title 18px`），右侧 `actions` 自动包裹 `<ControlSizeProvider value="md">`（`40px`）。
  - `<ContentSurface variant="card" | "plain" | "split">` + `<PageBody>`：`card` 提供实色结构化细描边主容器；`plain` 用于多卡片网格与工坊页面；`split` 用于带分隔线的多栏分屏。
  - `<PageToolbar variant="attached" | "standalone" density="md" | "lg" collapseBelow narrowBelow start search filters end>`（配套 `<ToolbarGroup>` / `<ToolbarButtonGroup>` / `<ToolbarSeparator>` / `<ToolbarFilterPopover>` / `<ToolbarOverflowMenu>`）：默认 `density="md"` 自动通过 `ControlSizeProvider` 向所有子控件下发 `md`（`40px`），显式 `density="lg"` 下发 `lg`（`48px`），零手写高度覆写；内置 `ResizeObserver` 容器宽度感知，并强制遵循**桌面单行工具栏纪律**：
    - `search` 槽位锁定最小可用宽度（`min-w-[10.5rem]`），严禁被兄弟控件挤压至占位符不可见；
    - 禁止在同一卡片顶部叠加空壳主工具栏 + 超载次工具栏；
    - 当容器宽度低于 `collapseBelow` 时，次要筛选条件与次要按钮必须折叠进 `<ToolbarFilterPopover>`（带活跃计数徽标与一键重置）或 `<ToolbarOverflowMenu>`，保持桌面端（`1024–1920px`）单行整齐，被动图例与统计条下沉至卡片底部状态栏。
- **启动台（Launchpad）**：外层网格画布最大宽度 `960px` 水平居中，内部采用固定单元宽 `140px`、自适应 `3–6` 列 CSS Grid，严格从搜索栏正下方第 1 行第 1 列（`items-start` + `content-start`）起排。
- **按应用类型选择页面模板**：
  - **管理系统**（如生产项目管理）：`Sidebar + Docked Header + AppPage + PageHeader + ContentSurface(card) + PageToolbar(attached)`
  - **文件系统**（如文件资源）：`Sidebar + Docked Header + AppPage(viewport) + PageHeader + ContentSurface(card/split) + PageToolbar(attached)`
  - **工坊 / 卡片网格类**（如应用工厂）：`Sidebar + Docked Header + AppPage(scroll, contained/narrow) + PageHeader + PageToolbar(standalone) + ContentSurface(plain)`
  - **即时协作 / 主从列表类**（如即时通讯）：`AppShell(sidebarWidth="wide", brandAction, renderSidebarTop + AppShellCollapsibleSection, scrollStage=false) + Docked Header + 主舞台`
  - **GIS / 图纸类**：`Map Canvas + Floating Inspector`
  - **工具类 / 轻量应用**：`Compact Workspace`（单主舞台 + 精简顶栏）

### 2.4 可调整窗口内的设置布局

- 系统设置以正文区 `@container/settings` 的可用宽度决定列数，独立弹窗按自身容器排版。窗口内的表单和选项网格禁止用浏览器视口断点切列。
- 使用 `SettingsGroup` 和 `SettingsRow`。短状态用 `ToneBadge` 单行完整显示。空间不足时，标签、按钮或操作组整体换行，禁止缩小字号、挤压图标或截断状态。说明、路径和长地址允许在行内断开。
- **验收覆盖**：窄窗、默认窗口、最大化与放大字体，检查状态、长地址、多操作组及键盘焦点，确保内容不横向溢出。`pnpm check:design` 校验容器、网格断点及共享布局约束。

### 2.5 OverlayManager Z-Index 层级契约

全桌面与窗口浮层严格绑定以下 CSS 变量，确保锁屏恒在最高层，对话框内打开的选择器/提示不被遮挡，普通应用窗口恒留在顶部菜单栏之下：

| 层级 | Token | 值 | 说明 |
|---|---|---|---|
| 壁纸层 | `--z-wallpaper` | `0` | 主题日/夜双态壁纸（原生 macOS 26 无限清晰纯 SVG 液态玻璃曲面 + 5 套可选 WebP 场景） |
| 桌面小组件 | `--z-widgets` | `10` | `WidgetBoard` 网格 |
| 应用窗口 | `--z-windows-base` | `20+` | Core 顺序不变；画面层叠压缩至 `≤ 480`，留在菜单栏之下 |
| 顶部菜单栏 | `--z-menubar` | `500` | 固定 `28px`，全局状态与入口 |
| 小组件拖拽放置层 | `--z-widget-drop` | `510` | 桌面小组件编辑/拖拽落点高亮 |
| 窄屏提示 | `--z-notice` | `540` | 视口过窄时的非阻塞提示 |
| 系统设置窗口 | `--z-settings` | `560` | `system-surface`，独立于业务 App |
| 启动台 | `--z-launchpad` | `600` | 全屏模糊网格，`Escape` 关闭 |
| 调度中心（Mission Control） | `--z-mission-control` | `605` | 窗口平铺总览舞台（HUD 顶栏 `--z-mission-hud: 618`） |
| 程序坞呼出条 | `--z-dock-reveal` | `610` | 自动隐藏时的边缘热区 |
| 程序坞 | `--z-dock` | `620` | 位于启动台之上，支持下/左/右位置 |
| Spotlight | `--z-spotlight` | `650` | `Ctrl/⌘K`，关闭后恢复原焦点 |
| 小组件库 | `--z-widget-gallery` | `660` | 桌面小组件目录 |
| 应用切换器 | `--z-switcher` | `670` | `⌘Tab` / `Alt+Tab` 快速切换面板 |
| 控制中心/通知/AI | `--z-panel` | `680` | 顶栏右侧下拉浮层 |
| 系统横幅 | `--z-banner` | `690` | 桌面警告条 |
| 模态对话框 | `--z-dialog` | `860` | Dialog、Alert、Sheet、Drawer |
| 菜单与弹出层 | `--z-popover` | `880` | Popover、HoverCard、下拉、右键和选择器；可从对话框内打开 |
| 提示 | `--z-tooltip` | `890` | 玻璃/不透明弹出提示，低于锁屏 |
| 主题点击微粒 | `--z-click-fx` | `892` | 主题桌面点击瞬时粒子反馈（`pointer-events: none`） |
| 拖拽幽灵层 | `--z-drag-overlay` | `895` | 甘特图/看板跨区拖拽跟随浮层，严禁越过锁屏 |
| 隐私锁屏 | `--z-lock` | `900` | 服务端锁屏全屏遮罩（全系统最高层，严禁任何业务组件 ≥ 900） |

---

## 3. 系统级字体缩放与统一排印体系

字体大小统一由 **InupediaOS 系统设置（外观 → 字体大小）** 与 **控制中心** 控制，通过 `@swhi/system-sdk` 同步至所有应用：

| `fontScale` 档位 | `html` 根字号 | 适用场景 |
|---|---|---|
| `compact`（紧凑） | `14.5px` | 高信息密度大表 / 多窗口并排 |
| `default`（标准 · 默认） | `16px` | macOS 26 标准桌面工作台 |
| `large`（大号） | `17.5px` | 大屏演示 / 高可读性阅读 |

### 唯一允许使用的语义字阶（全部 `rem` 等比缩放）

| 语义类名 | 标准档尺寸 | 适用位置 |
|---|---|---|
| `text-display` | `2rem`（`32px`） | 桌面与重要展示标题，字距 `-0.02em` |
| `text-page-title` | `1.625rem`（`26px`） | 页面主标题 `<h1>` |
| `text-detail-title` | `1.125rem`（`18px`） | 对话框、抽屉、关于卡片标题 |
| `text-section-title` | `1rem`（`16px`） | 分组标题（含 `SettingsGroup`）与预览顶栏 |
| `text-body` | `0.9375rem`（`15px`） | 正文与侧栏品牌名 |
| `text-control` | `0.875rem`（`14px`） | 按钮、输入框、选择器、标签页、侧栏导航项、设置项标签、表格正文 |
| `text-supporting` | `0.75rem`（`12px`） | 窗口标题、表头、状态胶囊、面包屑、计数与时间戳 |
| `text-caption` | `0.75rem`（`12px`） | 次要说明，字距 `0.01em` |

字重沿用 `font-medium` / `font-semibold`。中英文使用同一系统字体栈。数字、版本、容量与时间使用 `.tabular`。长文本使用截断，不缩小到语义字阶之外。工程表格的紧凑浏览通过 `fontScale=compact` 实现，不另造字号。

> **铁律**：严禁在 `apps/system` 或任何业务 App 中使用 `text-[10px]`、`text-[11px]`、`text-xs`、`text-sm` 替代上述语义字阶。数字、版本、容量与时间统一启用 `.tabular`（`tabular-nums`）。

---

## 4. 统一 Liquid Glass 控件、40/48px 标尺、动效与触控交互矩阵

### 4.1 全局统一两档控件尺度（废除 28/32/36px 紧凑体系）

全平台交互控件废除历史三档密度（`compact`/`regular`/`comfortable`）与 `xs`/`sm` 紧凑高度，统一对齐上游 Liquid Glass 胶囊几何，仅保留两档全局尺度（随 `html[data-font-scale]` 等比 `rem` 缩放），严禁手写 `h-*` 覆写控件高度：

| 档位 (`ControlSize`) | CSS Token | 高度 (`default` 字阶) | 适用场景 |
|---|---|---:|---|
| **`md`** *(全站默认)* | `--control-height` (`--swhi-control-height`) | **`40px`** (`2.5rem`) | **全部表单字段、`<PageToolbar>`、`<WorkspaceToolbar>`、`<PageHeader actions>`、工具栏按钮、筛选器、分段切换、对话框操作与行内动作** |
| **`lg`** *(大号突出 CTA)* | `--control-height-lg` (`--swhi-control-height-lg`) | **`48px`** (`3rem`) | 登录/锁屏主按钮、Hero/引导主 CTA、显式 `density="lg"` 工具栏 |

所有核心交互控件均接入 `useControlSize()` 并由 `bilalgursen/liquid-glass` 原语驱动；数据容器恒保持实色：

| 控件类型 | 外盒高度 (`md` / `lg`) | 强制组件与底层实现（严禁手写原生替代或覆写 `h-*`） |
|---|---|---|
| **按钮 / 图标按钮 / 拆分按钮** | `40px / 48px` | `<Button>`（`default`/`destructive`/`outline`/`secondary`/`glass` 由 `GlassButton` 驱动；`ghost`/`link` 为轻胶囊；`size="md" \| "lg" \| "icon" \| "icon-lg"`）/ `<IconButton>` / `<SplitButton>`（`GlassButtonGroup` 一体化玻璃体） |
| **输入框 / 组合输入框 / 文本域** | `40px / 48px` | `<Input>` / `<InputGroup>` / `<Textarea>` / `<FileInput>`（`GlassLayer kind="field"` 胶囊或 `rounded-3xl` 玻璃域，非法态触发 `INPUT_SHAKE`；`InputGroup` 内部通过 `InsideInputGroupContext` 防止双重玻璃） |
| **业务搜索框** | `40px / 48px` | `<SearchInput>`（基于 `InputGroup`，支持清空与快捷键；**严禁在业务应用中使用深色壁纸专用的 `<GlassSearchField>`**） |
| **下拉选择器 / 组合检索框 / 日期选择** | `40px / 48px` | `<Select>` + `<SelectTrigger>` / `<SelectControl>` / `<Combobox>` / `<PeoplePicker>` / `<DatePicker>`（弹层全部挂 `data-glass-host=""` + `<LiquidGlassPaneLayer>`） |
| **分段切换 / 标签页** | `40px / 48px` | `<SegmentedControl>`（`role="radiogroup"`）与 `<TabsList>`（`role="tablist"`），均由 `GlassLayer` 底座 + `GlassLens` 滑动折射透镜驱动（无面板单选严禁误用 `<Tabs>`） |
| **开关 / 滑块 / 复选框 / 单选组** | 标准物理尺寸 | `<Switch>`（上游 `controls/Switch`，动态同步主题主色）/ `<Slider>`（上游 `controls/RangeSlider`）/ `<Checkbox>` 与 `<RadioGroup>`（上游 `useGlassCap` 物理水滴帽；禁止使用原生 `<input type="range" | "checkbox" | "radio">`） |
| **弹出浮层与模态抽屉** | 自适应 | `<Dialog>` / `<AlertDialog>` / `<Sheet>` / `<Drawer>` / `<RecordDrawer>` / `<Popover>` / `<DropdownMenu>` / `<ContextMenu>` / `<Menubar>` / `<Tooltip>` / `<HoverCard>` / `<Accordion>`（统一 `data-glass-host=""` + `<LiquidGlassPaneLayer>`；弹窗与抽屉坚持**三段式布局**：固定头部含关闭钮 → 独立 `<ScrollArea>` 正文 → 固定底部栏） |
| **瞬时反馈 Toast** | 自适应 | `<Toaster>`（上游 `GlassToaster`）+ `notify.*`（`@ui-sdk/react/toast`）；已彻底移除 Sonner |
| **实色容器与数据表格** | 行 `48px`（`3rem`）/ 表头 `44px`（`2.75rem`） | `<Table>` / `<DataTable>` / `<Card>` / `<ContentSurface>` / `<ScrollArea>` / `<Empty>` / `<Skeleton>` / `<Separator>`（**恒为实色表面，不叠加玻璃背景**） |

此外，`@swhi/system-ui`（与子路径 `@swhi/system-ui/liquid-glass`）亦直接导出上游高级原语（`GlassCard`、`GlassActionButton`、`GlassSlideToConfirm`、`GlassCounter`、`GlassDateReel`、`GlassSearch`、`GlassBadge`、`GlassButtonGroup`、`GlassLayer`、`GlassLens`、`sweepPage` 等）供 `apps/system` 与特定交互按需组合。

### 4.2 动效与触控交互标准

- **物理弹簧与降级钩子**：Liquid Glass 控件统一使用上游物理弹簧与 `setGlassTempo('quick')` 节拍；窗口打开 `250–320ms`、Launchpad `300–350ms`、最小化 `350–450ms`。优先使用 `transform` / `opacity`，禁止无意义的持续闪烁或装饰性动画；所有动效严格响应 `prefers-reduced-motion: reduce` 与 `.swhi-reduce-motion`；开启降低透明度（`data-reduce-transparency="true"`）或高对比度（`data-high-contrast="true"`）时，立即关闭 WebGL2 玻璃折射与 `backdrop-filter` 并退回不透明高对比实色表面。
- **触控 Hit Area（Apple HIG）**：40/48px 默认控件天然接近 Apple HIG 44pt 触控标准；窗口交通灯、菜单栏按钮与图标按钮均通过 `touch-target` 在 `@media (pointer: coarse)` 下保证 `44×44px` 热区。
- **键盘优先**：重要操作不得仅存在于右键菜单；窗口、启动台、Spotlight、设置侧栏与表格均须支持键盘操作与可见焦点环。全局键盘快捷键须统一通过 `@swhi/system-ui` 的 `isOverlayOpen()` 判断是否存在激活的模态弹窗或打开菜单，禁止各自手写 DOM 选择器。

### 4.3 交互语义、文本截断与图标尺寸契约

- **热区零重叠与符号隔离**：同一角落严禁叠加两个可点动作；`CloseButton`（`×`）**仅限无损关闭视图、收起面板或清空输入**；可逆移除使用「即时执行 + 撤销 Toast」；不可逆业务删除/撤回统一调用 `useConfirm()`，禁止各应用散装手写 `AlertDialog`。
- **提示与悬浮资料卡**：交互按钮统一使用 `<Button tooltip="...">` / `<IconButton tooltip="...">` 或 `<Tooltip>`，**严禁在交互按钮上使用原生 `title=`**；结构化成员/资源预览统一使用 `@swhi/system-ui` `<HoverCard>`（默认 `250ms` 延迟）。
- **文本省略规范**：带扩展名或版本号的文件名必须使用 `<MiddleTruncate>` 中间省略；「主名称 + 次要说明/后缀」必须拆分为独立弹性节点，确保主标识或短后缀 `shrink-0`。
- **空状态与四档 Lucide 图标尺度**：第一方业务应用统一使用 `<Empty>` 或 `<EmptyState>`；全平台统一沿用 Lucide Icons（经 `@swhi/system-ui/icons` 导出），收敛为 4 档标准尺度：紧凑辅助 `14px`（`size-3.5`）、常规控件/菜单 `16px`（`size-4`）、导航与面板头部 `20px`（`size-5`）、空状态与特征徽标 `24–32px`（`size-6`–`size-8`）。

---

## 5. 文案克制铁律（去教学化 · 少即是多）

成熟的桌面操作系统通过**清晰的控件标签、直观的视觉预览与即时反馈**让人一看即懂，严禁在界面中堆砌「教学说明」或「工程自白」：

- **禁止自明项副标题**：如「外观模式」「字体大小」「减弱动态效果 / 降低毛玻璃透明度」等本身表意清晰，不加冗长解释段落。
- **禁止工程口号与技术实现自白**：界面中不出现面向开发者的架构宣传文案。
- **画廊卡片留白**：皮肤与壁纸卡片仅保留预览图、名称与必要徽标，避免堆砌多层嵌套卡片。
- **保留真正有信息增量的状态**：仅保留实时数值（如 `56px`、`v12 · 已同步`）、错误恢复动作与必要的权限/覆盖提示（限单行简短句）。

---

## 6. 平台级主题系统架构（Theme System v3 · 全维动态沉浸皮肤 · 壳内分离）

主题系统在保持「只换系统外壳、绝不侵入业务应用内容区」边界的基础上，与 WebGL2 Liquid Glass 光学引擎协同工作（详见 [ADR-033](docs/adr/ADR-033-theme-system-v3-dynamic-immersion-skins.md) 与 [ADR-034](docs/adr/ADR-034-liquid-glass-webgl2-ui-adoption.md)）：

1. **原生默认 macOS 26 + 五套可选主题皮肤（全部支持日/夜浅深双模式）**：
   - `themeId` 默认为无额外皮肤修饰的 **`default`（默认 · macOS 26 流体玻璃）**，提供无限清晰昼/夜双态纯 SVG 液态玻璃曲面壁纸、标准系统光标、原生 Unicode 表情与零装饰系统外壳；另提供 5 套可选主题皮肤：**竹韵熊猫（`panda`）**、**暖阳阿黄（`tianyuan`）**、**沧澜江豚（`jiangtun`）**、**赛博机甲猫（`cyber-cat`，默认深色）**、**丹枫小熊猫（`red-panda`）**；
   - 切换主题时重置其默认搭配（`mode`、`material`、`accentColor`），之后用户可独立覆盖；控件密度已全局统一为 `40/48px`（系统设置不再展示密度选项，`migrateLegacyPreferencesInput()` 将历史 `compact`/`comfortable` 无损归一为 `'regular'`）。
2. **「默认纯净原生 · 可选皮肤克制 · 业务内区零侵入」的严格边界（`@swhi/system-theme` + `@swhi/system-ui` + `apps/system`）**：
   - `THEME_TOKEN_VERSION = 3`：覆盖全套色板、圆角、自托管 OFL 字体、阴影、统一 40/48px 控件几何、动效曲线与 3 项可选皮肤细粒度开关（`immersion`: `cursorEnabled`、`frameMascotEnabled`、`themedEmojiEnabled`，在 `default` 原生模式下恒定关闭）；无障碍（高对比度、减弱动态、降低透明度）优先级恒高于装饰皮肤与玻璃折射；
   - **系统外壳层（L0/L1）**：全系统保留标准圆形 macOS 交通灯、WebGL2 光学折射 Dock/面板与纯净桌面小组件；原生 `default` 下零附加装饰，切换至 5 套可选主题皮肤时在 L0/L1 启用聚焦窗柔光边、Spotlight 框顶探头视线追踪、登录/锁屏密码遮眼交互与顶栏印记；
   - **业务应用层（L2/L3 跨域 iframe）**：保持实色无干扰工作区与标准布局；`apps/message` 通过 `@swhi/system-ui/themed-emoji` 呈现 18 枚聊天表情透明 WebP 贴纸，后端仍存标准 Unicode；
   - `status.*`（正常/预警/险情）与 `domain.*`（水文/防洪/GIS）受引擎最终覆写锁定，6 套内置主题 × 浅/深双色均通过 WCAG AA ≥ 4.5:1 自动化校验。
3. **跨框架适配（`@swhi/system-theme-adapters`）**：
   - 宿主 `WorkspaceController` 单次解析生成带单调 `revision` 的快照并按 Manifest `appearance.support` 裁剪分发；`cssVarsAdapter` 同步写入 `data-swhi-theme` / `data-swhi-cursor` / `data-swhi-emoji` / `data-swhi-frame-mascot` 与内置高精矢量 SVG 硬件光标；`antDesignAdapter()`、`elementPlusAdapter()` 同步映射圆角、字体与统一 `40px`（`2.5rem`）控件高度。

---

## 7. 组件进入 system-ui 与 App Factory 三层约束

- **组件准入门槛**：新组件在导出前必须同时具备 Props/Events/Slots API、浅色与深色、三种材质（含实色/高对比降级）、统一 `md`/`lg` 尺度、窗口尺寸适配、键盘与焦点、粗指针触控热区、物理动效、完整状态与组件测试。
- **App Factory 三层治理**：
  1. **Design Contract**：生成前必须读取本 `DESIGN.md` 与实际 `@swhi/system-ui` 公共导出，按应用类型选择匹配模板并明确内容层实色与交互/导航层玻璃分离。
  2. **Component Contract**：静态与设计审查强校验优先使用 `@swhi/system-ui`，禁止重复引入第三方 UI 库或私改全局主题色。
  3. **Visual QA**：隐藏 QA 自动在真实 Chromium/WebKit 中验证 Light/Dark、Liquid Glass/Frosted/Solid、Compact/Default/Large 字体与多宽度视口，由独立多模态 Reviewer 查看真实截图给出结论。

---

## 8. 新应用 / 独立开发者接入模板（3 步零偏差）

1. **`package.json`**：SWHI 原生应用依赖 `"@swhi/system-ui": "workspace:*"`、`"react"`、`"@swhi/system-sdk"`、`"@swhi/system-theme-adapters"`；Vue / Ant Design / 原生 HTML 应用仅需依赖 `"@swhi/system-sdk"` 与 `"@swhi/system-theme-adapters"`。
2. **`src/index.css`**（shadcn/system-ui 应用）：首行引入 `@import "@swhi/system-ui/theme.css";`。
3. **SDK 主题绑定**：
   - 宿主态：`const dispose = bindWorkspaceTheme(client, { adapter: shadcnAdapter() })`（Vue 用 `elementPlusAdapter()`，Ant Design 用 `antDesignAdapter(...)`，GIS/ECharts 用 `customAdapter(...)`）；
   - 独立预览态：`bindStandaloneTheme({ adapter: shadcnAdapter() })`。

---

## 9. 验证基线与回归门禁

- **静态门禁**：`pnpm check:design` 校验 Token、内容实色与玻璃铬条分离、透明菜单栏自适应墨色、启动台居中网格、程序坞 Token 化阴影、触控热区、领域组件、语义字号与纯文本渲染；`pnpm check:boundaries`、`pnpm check:liquid-glass` 与 ESLint 共同守护第一方应用仅经 `@swhi/system-ui` 使用 UI、vendor 44 文件零篡改以及 `@ui-sdk/*` 精确锁版本。CI 串联运行 `pnpm check:static`。
- **质量门禁**：`pnpm test:quality` 覆盖可访问名称、点击区、对话框语义、Tab 焦点陷阱与焦点恢复、键盘切换主题、透明菜单栏对比度与降级、实色窗口主体、1024–1920 响应式无溢出，以及多窗口开启时延与长任务预算。
- **视觉回归**：`pnpm test:visual` 按「主题 × 材质 × 排印 × 高对比度」矩阵截取桌面、启动台、Spotlight、控制中心、设置三预览场景与业务窗口。基线按操作系统与浏览器分目录存放于 `tests/e2e/__screenshots__/<platform>/<browser>/`；缺失平台基线时需先执行 `pnpm test:visual --update-snapshots` 生成基线。
- **截图稳定性**：截屏前固定系统时钟、关闭外壳动效（`reduceMotion`）、将指针移离程序坞并释放焦点，避免 Tooltip 与焦点环进入基线；焦点行为由质量门禁单独验证。
