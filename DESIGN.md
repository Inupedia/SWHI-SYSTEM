---
version: "3.0"
name: "InupediaOS · macOS 26 (Tahoe / Liquid Glass) 统一应用设计规范"
description: "全系统（含 apps/system 自身与所有独立业务应用）遵循的四层设计架构（L0–L3）、纯白工作画布与浅灰侧栏表面哲学、按密度档位驱动的语义控件高度契约（28/32/36 · 32/36/40 · 36/40/44px）、标准页面骨架、macOS 26 材质分层与 Theme System v3（原生 macOS 26 + 可选主题皮肤）完整视觉语言规范"
reference_os: "macOS 26 (Tahoe · Liquid Glass)"
shared_package: "@swhi/system-ui"
---

# SWHI System（界面品牌：InupediaOS）· macOS 26 统一应用设计规范（DESIGN.md）

> **核心原则**：目标不是做出“长得像 macOS 的网页”，而是以 **macOS 26（Tahoe）视觉语言 + Apple HIG 交互习惯 + 成熟企业级桌面软件信息密度**，建立可约束全平台所有应用（含 `apps/system`、`apps/production-management`、`apps/files`、`apps/message`、`apps/app-factory`、`apps/dev-diagnostics` 与 App Factory 生成应用）的统一设计标准。所有基础控件与皮肤契约集中托管于 `@swhi/system-ui`，任何应用不得私自引入第三方 UI 库或另造外壳。

---

## 1. 架构铁律：四层设计体系与唯一 UI 依赖层（`@swhi/system-ui`）

### 1.1 SWHI 四层设计架构（L0 – L3）

**越接近桌面与系统导航，越可以使用玻璃；越接近业务数据，越需要稳定、清晰、高对比的实色表面。**

| 层级 | 范围 | 典型元素 | 默认材质原则 |
|---|---|---|---|
| **L0 · Desktop Environment** | OS 桌面空间 | Wallpaper、透明 MenuBar、悬浮 Dock、桌面小组件、Mission Control | 透明 / `shell.glass.regular` / `shell.glass.clear` |
| **L1 · System Chrome** | 共享系统铬条 | Window Titlebar、App Toolbar、Sidebar、Inspector、Control Center、Spotlight、Notification Center | `shell.glass.frosted` / `shell.glass.regular` / `shell.glass.clear` |
| **L2 · Application Workspace** | 应用工作空间 | 导航结构、Page Header、FilterPanel、DataTable、表单、业务面板 | 实色 `surface.window` / `surface.canvas` / `surface.card` |
| **L3 · Domain Content** | 业务专业领域 | 水利工程、水文监测、GIS 地图、BIM/CAD 预览、项目与工时台账 | 高对比实色 + 受保护的 `status.*` / `domain.*` 语义色 |

### 1.2 唯一 UI 依赖层边界

- **全量依赖托管**：shadcn/ui、Radix UI、Animate UI（`@animate-ui/react`）、Base UI（`@base-ui/react`）、Magic UI（含 `ProgressiveBlur`）、ReUI、Motion、Sonner、Lucide Icons、Date-fns、Headless Tree 与 Tailwind v4 主题全部由 `@swhi/system-ui` 统一安装与源码导出。
- **应用零重复安装**：`apps/system`、`apps/production-management`、`apps/files`、`apps/message`、`apps/app-factory`、`apps/dev-diagnostics` 及未来新应用仅依赖 `@swhi/system-ui` 与统一的 `<SystemUIProvider>` / `notify.*` 反馈入口，只在各自包内编写**业务定制组件**。
- **`cn()` 自定义 Token 保护**：[cn.ts](packages/system-ui/src/lib/cn.ts) 必须通过 `extendTailwindMerge` 显式注册全部自定义 `@theme` 字号类（`display` / `page-title` / `detail-title` / `section-title` / `body` / `control` / `supporting` / `caption` / `metric`）与阴影类（`soft` / `card` / `float` / `modal`），禁止退回裸 `twMerge`，避免与颜色类组合时静默剥离字号或颜色（已由 [consistency.test.ts](packages/system-ui/src/__tests__/consistency.test.ts) 自动化锁死）。
- **自动化约束**：`pnpm check:boundaries` 与 ESLint 禁止第一方应用直接依赖 Radix、Animate UI、Base UI、Lucide、Sonner、Motion，禁止应用内新建 `src/ui` 平台控件，禁止在应用样式中重定义全局主题色，并限制新增任意色值工具类。第三方 UI 只能由 `@swhi/system-ui` 封装后再导出。

---

## 2. macOS 26 Liquid Glass 材质与窗口外壳契约

### 2.1 材质分层与规范 Token（全部由 Theme Engine 下发）

玻璃属于**功能与导航层**，绝不作为窗口主体或业务内容的默认背景。组件不得自行写死 `blur`、`opacity` 或暗色阴影，必须统一消费 Theme Engine 的 `--swhi-*` Token，保证 `liquid-glass` / `frosted` / `solid` / `high-contrast` / `reduce-transparency` 一致降级：

| 逻辑 Token | CSS 变量 / 工具类 | 适用区域 | 材质行为 |
|---|---|---|---|
| `shell.menubar` | `--swhi-shell-menubar-bg` / `.swhi-menubar-glass` | 顶部菜单栏（`28px`） | 默认**全透明**悬浮于壁纸之上，按壁纸顶缘亮度自动切换 `data-menubar-tone="dark" \| "light"` 可读墨色；`frosted` 为轻磨砂；`solid` / `high-contrast` / `reduce-transparency` 退回不透明实色 |
| `shell.glass.regular` | `--swhi-shell-glass-regular` / `.swhi-glass-regular` | Control Center、Notification Center、Intelligence Panel、悬浮 Dock（`.swhi-dock-glass` + `--swhi-shell-dock-shadow`） | 轻透柔和 Regular Glass（`blur(34px–36px) saturate(185%–190%)`）；Dock 胶囊轻薄且阴影全部 Token 化，`AppIcon` 统一柔和顶光与底影，与胶囊分离 |
| `shell.glass.clear` | `--swhi-shell-glass-clear` / `.swhi-glass-clear` | Spotlight、App Switcher HUD、桌面小组件（`--swhi-shell-widget-*`） | 更高透明度 Clear Glass（`blur(40px) saturate(195%)`），配高对比文字与明晰内高光边 |
| `shell.glass.frosted` | `--swhi-shell-glass-frosted` / `.swhi-titlebar-glass` / `.macos-sidebar-glass` / `.macos-header-glass` | 窗口标题栏（`40px`）、侧边导航栏（`240px`/`64px`，浅色 `#f5f5f7` / 深色 `#232325`）、应用停靠顶栏（`56px`） | 柔和导航层玻璃；`<AppShell>` 默认采用 `headerMode="docked"` 停靠纯白磨砂顶栏（带底部分隔线，不再因 `scrollStage` 隐式变为灰底浮动顶栏）；仅当显式传入 `headerMode="floating"` 时在滚动时启用 **Scroll Edge Effect**（`data-scrolled="true"`） |
| `surface.window` | `--swhi-shell-window-surface` / `.swhi-window-body` | 应用窗口内容主体（`WindowFrame`） | **恒为实色**（与当前主题 `canvas` 一致，默认浅色 `#ffffff` / 深色 `#1c1c1e`），彻底杜绝全窗毛玻璃与壁纸透色 |
| `surface.canvas` | `--swhi-color-surface-canvas` / `.macos-stage-surface` | 应用主舞台画布（`SettingsWindow` / `AppShell`） | **纯白工作画布（Option A）**：默认浅色 `#ffffff` / 深色 `#1c1c1e`，与中性灰侧栏（`--sidebar: #f5f5f7` / `#232325`）形成清晰 L1/L2 中性分层；应用路由根容器严禁私自覆写 `bg-card` / `bg-white` / `bg-canvas` |
| `surface.card` | `--swhi-color-surface-card` / `<ContentSurface variant="card">` / `.surface-frame` | 数据卡片、表格、表单、GIS 信息面板 | 实色结构化细描边表面（`rounded-lg border border-border/85 bg-card shadow-soft`），遵循**外大内小同心圆角递减法则**（窗口 `--swhi-radius-window` → 弹窗 `rounded-xl` → 一级卡片/表格 `rounded-lg` → 嵌套子块/控件 `rounded-md` → 复选框/微件 `rounded-xs`/`sm`），严禁无意义的卡片套卡片或硬编码 `rounded-[Npx]` |
| `surface.popover` | `--swhi-color-surface-popover` / `.macos-popover-glass` | 下拉菜单、右键菜单、选择器浮层 | 轻微透明毛玻璃（`rounded-xl shadow-float`），`solid` 与高对比度时退回实色 |

> **LightningCSS / Vite 8 强制规则**：所有手写 CSS 规则中，**`-webkit-backdrop-filter` 必须写在标准 `backdrop-filter` 之前**，否则 Vite 8 / LightningCSS 压缩时会丢弃标准 `backdrop-filter` 导致 Chromium 模糊完全失效（已由单元测试锁死）。

### 2.2 标准 `<AppShell>`、统一页面骨架与跨应用布局模板

- **侧栏与折叠规范（全应用统一，禁止自造侧栏）**：所有第一方业务应用必须使用 `@swhi/system-ui` 的 `<AppShell>`，禁止另起 `<aside>` 或在顶栏自造折叠图标按钮。侧栏提供标准宽度 `sidebarWidth="default"`（`240px` / `w-60`，适用项目/文件/工坊/诊断）与宽列表预设 `sidebarWidth="wide"`（`288px` / `w-72`，适用即时通讯等主从列表应用）；两者折叠后均平滑收窄至 `64px`（`w-16`），统一通过侧栏右侧垂直居中的边缘折叠胶囊（`data-slot="app-shell-sidebar-toggle"`，内置旋转 `ChevronLeft` 与右侧 `Tooltip`）切换，窄屏 `<1024px` 自动切换左侧 `<Sheet>`。品牌图标、折叠态列表项头像/图标及底部 `<AppShellIdentityFooter>` 全部锁定在 `x = 32px` 垂直中轴（0px 水平跳动）；侧栏搜索/筛选区通过 `renderSidebarTop` + `<AppShellCollapsibleSection>` 平滑收放，品牌区主动作通过 `brandAction` 承载。侧栏采用 macOS 中性灰 L1 表面（默认 `#f5f5f7` / `#232325`），与主画布（`#ffffff` / `#1c1c1e`）清晰分离；导航项 `<AppShellNavItem>` 统一 `40px`（`min-h-11 lg:min-h-10`）与 `text-control`（`14px`）。
- **顶栏与身份栏**：固定 `56px`，默认 `headerMode="docked"`（纯白磨砂停靠顶栏 + `border-b`，与 `scrollStage` 解耦，仅承载面包屑与业务操作区 `headerRight`，**严禁**在顶栏渲染「SWHI 统一认证」等认证状态胶囊）；用户身份与角色统一由侧栏左下角 `<AppShellIdentityFooter>`（`size-9` 圆形头像 + 姓名 + 授权说明）跨应用零差异承载。
- **统一 SDK 页面解剖（全部从 `@swhi/system-ui` 根入口导出）**：
  - `<AppPage layout="viewport" | "scroll" width="full" | "contained" | "narrow">`：锁定全平台统一外边距（`px-5 py-4 lg:px-6 lg:py-5`）与区块间距（`gap-4`），`contained = max-w-6xl mx-auto`、`narrow = max-w-4xl mx-auto`。
  - `<PageHeader title description meta leading actions size="default" | "compact">`：`<h1>` 始终位于卡片外顶部（`default: text-page-title 26px`；`compact: text-detail-title 18px`），右侧 `actions` 自动包裹 `<ControlSizeProvider value="sm">`（`36px`）。
  - `<ContentSurface variant="card" | "plain" | "split">` + `<PageBody>`：`card` 提供结构化细描边主容器（`rounded-lg border border-border/85 bg-card shadow-soft overflow-hidden`）；`plain` 用于多卡片网格与工坊页面；`split` 用于带分隔线的多栏分屏。
  - `<PageToolbar variant="attached" | "standalone" density="toolbar" | "comfortable" | "compact" collapseBelow narrowBelow start search filters end>`（配套 `<ToolbarGroup>` / `<ToolbarButtonGroup>` / `<ToolbarSeparator>` / `<ToolbarFilterPopover>` / `<ToolbarOverflowMenu>`）：默认 `density="toolbar"` 自动通过 `ControlSizeProvider` 向所有子控件下发 `sm`（`36px`），零手写高度覆写；内置 `ResizeObserver` 容器宽度感知（`start` / `filters` / `end` 支持接收 `{ width, isCompact, isNarrow }`），并强制遵循**桌面单行工具栏纪律**：
    - `search` 槽位锁定最小可用宽度（`min-w-[10.5rem]`），严禁被兄弟控件挤压至占位符不可见；
    - 禁止在同一卡片顶部叠加空壳主工具栏 + 超载次工具栏（如视图切换器独占一行、下方按钮被迫折成两排错落换行）；
    - 当容器宽度低于 `collapseBelow` 时，次要筛选条件与次要按钮必须折叠进 `<ToolbarFilterPopover>`（带活跃计数徽标与一键重置）或 `<ToolbarOverflowMenu>`，保持桌面端（`1024–1920px`）始终单行整齐，被动图例与统计条下沉至卡片底部状态栏。
- **启动台（Launchpad）**：外层网格画布最大宽度 `960px` 水平居中（与搜索栏共享同一垂直中轴），内部采用固定单元宽 `140px`、自适应 `3–6` 列 CSS Grid，严格从搜索栏正下方第 1 行第 1 列（左上锚点，`items-start` + `content-start`）起排；末行未满时严格对齐上方列轨道，保障键盘导航与拖拽槽位稳定（仅空状态容器居中展示）。
- **按应用类型选择页面模板**（共享同一 `<AppShell>` + `<AppPage>` + `<PageHeader>` + `<PageToolbar>` + `<ContentSurface>` 骨架）：
  - **管理系统**（如生产项目管理）：`Sidebar + Docked Header + AppPage + PageHeader + ContentSurface(card) + PageToolbar(attached)`
  - **文件系统**（如文件资源）：`Sidebar + Docked Header + AppPage(viewport) + PageHeader + ContentSurface(card/split) + PageToolbar(attached)`
  - **工坊 / 卡片网格类**（如应用工厂）：`Sidebar + Docked Header + AppPage(scroll, contained/narrow) + PageHeader + PageToolbar(standalone) + ContentSurface(plain)`
  - **即时协作 / 主从列表类**（如即时通讯）：`AppShell(sidebarWidth="wide", brandAction, renderSidebarTop + AppShellCollapsibleSection, scrollStage=false) + Docked Header(会话标题与右侧操作) + 主舞台(时间线与输入区 + 按需右侧详情面板)`
  - **GIS / 图纸类**：`Map Canvas + Floating Inspector`
  - **工具类 / 轻量应用**：`Compact Workspace`（单主舞台 + 精简顶栏）

---

### 2.3 可调整窗口内的设置布局

- 系统设置以正文区 `@container/settings` 的可用宽度决定列数，独立弹窗按自身容器排版。窗口内的表单和选项网格禁止用浏览器视口断点切列。
- 使用 `SettingsGroup` 和 `SettingsRow`。短状态用 `ToneBadge` 单行完整显示。空间不足时，标签、按钮或操作组整体换行，禁止缩小字号、挤压图标或截断状态。说明、路径和长地址允许在行内断开。
- **验收覆盖**：窄窗、默认窗口、最大化与放大字体，检查状态、长地址、多操作组及键盘焦点，确保内容不横向溢出。`pnpm check:design` 校验容器、网格断点及共享布局约束。

### 2.4 OverlayManager Z-Index 层级契约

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
| 提示 | `--z-tooltip` | `890` | 不透明弹出表面，低于锁屏 |
| 主题点击微粒 | `--z-click-fx` | `892` | 主题桌面点击瞬时粒子反馈（`pointer-events: none`） |
| 拖拽幽灵层 | `--z-drag-overlay` | `895` | 甘特图/看板跨区拖拽跟随浮层，严禁越过锁屏 |
| 隐私锁屏 | `--z-lock` | `900` | 服务端锁屏全屏遮罩（全系统最高层，严禁任何业务组件 ≥ 900） |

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

字重沿用 `font-medium` / `font-semibold`。中英文使用同一系统字体栈。数字、版本、容量与时间使用 `.tabular`。长文本使用截断，不缩小到语义字阶之外。工程表格的紧凑密度通过 `fontScale=compact` 实现，不另造字号。

> **铁律**：严禁在 `apps/system` 或任何业务 App 中使用 `text-[10px]`、`text-[11px]`、`text-xs`、`text-sm` 替代上述语义字阶。数字、版本、容量与时间统一启用 `.tabular`（`tabular-nums`）。

---

## 4. 统一控件、高度、动效与触控交互矩阵

### 4.1 几何尺寸与按密度驱动的外盒控件契约（三档密度 × 三档 `ControlSize` + `ControlSizeContext`）

全平台交互控件统一绑定 `theme.css` 语义高度 Token（由 Theme Engine 按 `density: compact | regular | comfortable` 下发，并随 `html[data-font-scale]` 等比 `rem` 缩放），严禁使用 `min-h-*` + 内部固定高度导致外盒撑爆：

| 档位 (`ControlSize`) | CSS Token | `compact`（紧凑） | `regular`（标准·默认） | `comfortable`（宽松） | 适用场景 |
|---|---|---:|---:|---:|---|
| **`xs`** | `--control-height-xs` (`--swhi-control-height-xs`) | **`28px`** (`1.75rem`) | **`32px`** (`2rem`) | **`36px`** (`2.25rem`) | 表格行内操作、分页器、窄 Inspector 面板 |
| **`sm`** *(工具栏与页头默认)* | `--control-height-sm` (`--swhi-control-height-sm`) | **`32px`** (`2rem`) | **`36px`** (`2.25rem`) | **`40px`** (`2.5rem`) | **所有 `<PageToolbar>`、`<WorkspaceToolbar>`、`<PageHeader actions>` 与卡片内筛选操作** |
| **`default`** *(表单与主 CTA)* | `--control-height` (`--swhi-control-height`) | **`36px`** (`2.25rem`) | **`40px`** (`2.5rem`) | **`44px`** (`2.75rem`) | 表单字段（Dialog / Settings）、登录页、独立主操作按钮 |

圆角同样由当前主题的 `--swhi-radius-*` Token 驱动（默认 macOS 26 `10/12px`、竹韵熊猫圆润 `12/14px`、暖阳柴犬舒朗 `14/16px`、沧澜江豚流线 `14/16px`、赛博机甲猫切角 `6/8px`、国风锦鲤雅致 `10/12px`）；表格行高与表头高由 `--swhi-table-row-height` / `--swhi-table-head-height` 跟随密度自动缩放。

所有核心交互控件均接入 `useControlSize()` 并锁定外盒精确高度与统一 `border-input` 描边对比度；放在 `<PageToolbar>` 或 `<PageHeader actions>` 内时无需手工传入 `size` 或 `h-*`：

| 控件类型 | `default` / `sm` / `xs` 外盒高度 | 强制组件（严禁手写原生替代或覆写 `h-*`） |
|---|---|---|
| **输入框 / 组合输入框** | `40px / 36px / 32px` | `<Input>` / `<InputGroup>`（`bg-card border-input`，`InputGroupInput` 恒 `h-full`） |
| **业务搜索框** | `40px / 36px / 32px` | `<SearchInput>`（基于 `InputGroup`，支持清空与快捷键；**严禁在业务应用中使用深色壁纸专用的 `<GlassSearchField>`**） |
| **下拉选择器** | `40px / 36px / 32px` | `<Select>` + `<SelectTrigger>` / `<SelectControl width="..." size="..." />`（`@animate-ui/react` + `.macos-popover-glass`） |
| **日期选择器** | `40px / 36px / 32px` | `<DatePicker>`（透传 `size` 并继承 `ControlSizeContext`） |
| **分段切换 / 单选组** | `40px / 36px / 32px` | `<SegmentedControl>`（`role="radiogroup"`，外盒定高 + 内部项恒 `h-full`，无面板的切换禁止误用 `<Tabs>`） |
| **标签页** | `40px / 36px / 32px` | `<Tabs>` + `<TabsList>` + `<TabsTrigger>` + `<TabsContent>` |
| **按钮 / 图标按钮 / 拆分按钮** | `40px / 36px / 32px` | `<Button>` / `<IconButton>` / `<SplitButton>`（`outline` 统一 `border-input`；紧凑尺寸内置 `touch-target`） |
| **滑块 / 开关** | 标准轨道 | `<Slider>` / `<Switch>`（禁止使用原生 `<input type="range">`） |
| **滚动容器** | 自适应 | `<ScrollArea>`（禁止在主舞台与面板手写裸 `overflow-y-auto`）；弹窗 `<DialogContent>` 与抽屉 `<SheetContent>` / `<RecordDrawer>` 严格采用**三段式结构**（固定头部含关闭按钮 `X` → 独立正文 `<ScrollArea>` 并留足右侧安全间距 → 固定底部操作栏），禁止滚动条与关闭按钮或表单边框贴靠重叠 |
| **表格与列表行** | 行 `44px`（`h-11`）/ 表头 `40px`（`h-10`） | `<Table>` / `<DataTable>`（支持键盘滚动与焦点管理） |

### 4.2 动效与触控交互标准

- **统一 Motion Tokens 与降级钩子**：Button Press `90–100ms`、Hover/Feedback `120–160ms`、Menu/Popover `150–200ms`、Page Transition `180–240ms`、Window Open `250–320ms`、Launchpad `300–350ms`、Window Minimize `350–450ms`。优先使用 `transform` / `opacity`，窗口位置与 Dock 放大保持连续 Spring，禁止无意义的持续闪烁或装饰性动画；所有动效严格响应 `prefers-reduced-motion: reduce` 与用户偏好类 `.swhi-reduce-motion`，降低毛玻璃透明度开关 `.swhi-reduce-transparency` 立即关闭 `backdrop-filter` 并退回高对比实色表面。
- **触控 Hit Area（Apple HIG）**：桌面端保持视觉紧凑，不强行放大图标；所有紧凑图标按钮、窗口交通灯、菜单栏按钮与关闭按钮均通过 `touch-target` 工具类在 `@media (pointer: coarse)` 下扩展不可见 `44×44px` 点击区。
- **键盘优先**：重要操作不得仅存在于右键菜单；窗口、启动台、Spotlight、设置侧栏与表格均须支持键盘操作与可见焦点环。全局键盘快捷键须统一通过 `@swhi/system-ui` 的 `isOverlayOpen()` 判断是否存在激活的模态弹窗或打开菜单，禁止各自手写 DOM 选择器。

### 4.3 交互语义、文本截断与图标尺寸契约

- **热区零重叠与符号隔离**：同一角落严禁叠加两个可点动作（如小组件右上角专属留给 `WidgetHeaderAction` `↗`，日常态禁止放置悬浮删除叉号；Launchpad 固定操作收归右键菜单；Mission Control 关闭统一置于缩略图左上角；窗口缩放热区置于窗口外沿 `-inset-1.5` 不遮挡滚动条）。`CloseButton`（`×`）**仅限无损关闭视图、收起面板或清空输入**；可逆移除使用「即时执行 + 撤销 Toast」；不可逆业务删除/撤回统一调用 `useConfirm()`，禁止各应用散装手写 `AlertDialog`。
- **提示与悬浮资料卡**：交互按钮统一使用 `<Button tooltip="...">` / `<IconButton tooltip="...">` 或 `<Tooltip>`，**严禁在交互按钮上使用原生 `title=`**；结构化成员/资源预览统一使用 `@swhi/system-ui` `<HoverCard>`（默认 `250ms` 延迟，兼顾键盘聚焦与触屏）。
- **文本省略规范**：带扩展名或版本号的文件名必须使用 `<MiddleTruncate>` 中间省略（始终保留末尾版本与 `.ext`，仅在真实溢出时悬停弹出 `Tooltip`）；「主名称 + 次要说明/后缀」（如 `@候选` 的「姓名 + 末级部门」、群成员「姓名 +（我）」、转发头「群名 + 发送人」）必须拆分为独立弹性节点，确保主标识或关键短后缀 `shrink-0` 不被次要长文本挤压截断。
- **空状态与四档图标尺度**：第一方业务应用统一使用 `<Empty>`（属性驱动工作区空态）或 `<EmptyState>`（组合式空态），`StatePanel` 仅保留给 App Factory 模板兼容；Lucide 图标收敛为 4 档标准尺度：紧凑辅助 `14px`（`size-3.5`）、常规控件/菜单 `16px`（`size-4`）、导航与面板头部 `20px`（`size-5`）、空状态与特征徽标 `24–32px`（`size-6`–`size-8`）。

---

## 5. 文案克制铁律（去教学化 · 少即是多）

成熟的桌面操作系统通过**清晰的控件标签、直观的视觉预览与即时反馈**让人一看即懂，严禁在界面中堆砌「教学说明」或「工程自白」：

- **禁止自明项副标题**：如「外观模式」「字体大小」「减弱动态效果 / 降低毛玻璃透明度」等本身表意清晰，不加冗长解释段落。
- **禁止工程口号与技术实现自白**：界面中不出现面向开发者的架构宣传文案。
- **画廊卡片留白**：皮肤与壁纸卡片仅保留预览图、名称与必要徽标，避免堆砌多层嵌套卡片。
- **保留真正有信息增量的状态**：仅保留实时数值（如 `56px`、`v12 · 已同步`）、错误恢复动作与必要的权限/覆盖提示（限单行简短句）。

---

## 6. 平台级主题系统架构（Theme System v3 · 全维动态沉浸皮肤 · 壳内分离）

为让系统外观突破单纯换色换壁纸，实现搜狗输入法皮肤式的全维感官联动，同时严守**「只换系统外壳、绝不侵入业务应用内容区」**的工程边界，主题系统演进至 v3（详见 [ADR-033](docs/adr/ADR-033-theme-system-v3-dynamic-immersion-skins.md)）：

1. **原生默认 macOS 26 + 五套可选主题皮肤（全部支持日/夜浅深双模式）**：
   - `themeId` 默认为无额外皮肤修饰的 **`default`（默认 · macOS 26 流体玻璃）**，提供无限清晰昼/夜双态纯 SVG 液态玻璃曲面壁纸、标准系统光标、原生 Unicode 表情与零装饰系统外壳；另提供 5 套可选主题皮肤：**竹韵熊猫（`panda`）**、**暖阳柴犬（`shiba`，致敬 Inupedia）**、**沧澜江豚（`jiangtun`，致敬水利工程）**、**赛博机甲猫（`cyber-cat`，默认深色、亦支持浅色全息）**、**国风锦鲤（`koi`，思源宋体标题 + 朱砂鎏金）**；
   - 切换主题时重置其默认搭配（`mode`、`material`、`density`、`accentColor`），之后用户可独立覆盖；旧版 v1/v2 偏好通过 `migrateLegacyPreferencesInput()` 无损迁移（中性旧主题 `jingwei`/`graphite`/`default` 归入原生 `default`）；
   - 取消独立静态壁纸库与独立节日覆盖层，原生默认采用纯 SVG 液态玻璃曲面壁纸（全分辨率零模糊），5 套可选主题自带统一手办级日/夜双态 WebP 静止场景壁纸（3 个可点击热点 `SceneAnchor`，关闭鼠标视差晃动）。
2. **「默认纯净原生 · 可选皮肤克制 · 业务内区零侵入」的严格边界（`@swhi/system-theme` + `@swhi/system-ui` + `apps/system`）**：
   - `THEME_TOKEN_VERSION = 3`：覆盖全套色板、圆角、自托管 OFL 字体（思源宋体标题子集、JetBrains Mono）、阴影、密度几何、动效曲线与 3 项可选皮肤细粒度开关（`immersion`: `cursorEnabled` 独立主题自定义指针开关，关闭即全桌面与应用恢复系统原生指针；`frameMascotEnabled` 主题互动装饰与点击微粒；`themedEmojiEnabled` 聊天表情皮肤，在 `default` 原生模式下恒定关闭）；支持控制中心一键切换主题指针与专注模式；无障碍（高对比度、减弱动态、降低透明度）优先级恒高于装饰皮肤；
   - **系统外壳层（L0/L1）**：全系统彻底移除窗口耳朵、角贴与桌面灵宠；保留标准圆形 macOS 交通灯、纯净毛玻璃 Dock 与纯净桌面小组件；原生 `default` 下零附加装饰，切换至 5 套可选主题皮肤时在 L0/L1 启用聚焦窗柔光边、基于 `@bot-avatar/react` 2.5D WebGL 引擎按主题懒加载的 3D 完整球头动物角色（Spotlight 框顶全屏光标追踪与搜索状态动作联动、登录/锁屏密码扭头闭眼与偷瞄/报错摇头/成功开心互动、外观设置实时预览互动试玩）与同步小徽标；
   - **业务应用层（L2/L3 跨域 iframe）**：保持实色无干扰工作区与标准布局，不叠加任何遮挡装饰；原生 `default` 或关闭「使用主题自定义指针」时保持系统默认光标，启用可选主题指针时由 `@swhi/system-theme-adapters` 本地查表注入可信内置高精矢量 SVG 硬件光标（`data:image/svg+xml`，Retina 屏幕清晰无锯齿，严禁通过不可信 RPC Token 传递 `url()`）；`apps/message` 通过 `@swhi/system-ui/themed-emoji`（与 `@swhi/system-ui/desktop-themes` 桌面壁纸/外壳资产隔离）的 `<ThemedEmoji>` 呈现 18 枚常用聊天表情的透明 WebP 立体贴纸，后端数据库仍存标准 Unicode 零侵入；
   - `status.*`（正常/预警/险情）与 `domain.*`（水文/防洪/GIS）受引擎最终覆写锁定，6 套内置主题 × 浅/深双色均通过 WCAG AA ≥ 4.5:1 自动化校验。
3. **跨框架适配（`@swhi/system-theme-adapters`）**：
   - 宿主 `WorkspaceController` 单次解析生成带单调 `revision` 的快照并按 Manifest `appearance.support`（`full` / `color` / `mode` / `none`）与 `supportsDensity` 裁剪分发；`cssVarsAdapter` 同步写入 `data-swhi-theme` / `data-swhi-cursor` / `data-swhi-emoji` / `data-swhi-frame-mascot` 及内置光标 CSS 变量（`default` 下自动关闭自定义光标与皮肤标志）；`antDesignAdapter()`、`elementPlusAdapter()` 同步映射圆角、字体与控件高度。

---

## 7. 组件进入 system-ui 与 App Factory 三层约束

- **组件准入门槛**：新组件在导出前必须同时具备 Props/Events/Slots API、浅色与深色、三种材质、窗口尺寸适配、键盘与焦点、粗指针触控热区、统一动效、完整状态（Default / Hover / Active / Disabled / Loading / Error）与组件测试。
- **App Factory 三层治理**：
  1. **Design Contract**：生成前必须读取本 `DESIGN.md` 与实际 `@swhi/system-ui` 公共导出，按应用类型选择匹配模板并明确内容层实色与导航层玻璃分离。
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

- **静态门禁**：`pnpm check:design` 校验 Token、内容实色与玻璃铬条分离、透明菜单栏自适应墨色、启动台居中网格、程序坞 Token 化阴影、触控热区、领域组件、Files 工具栏分层、语义字号与纯文本渲染；`pnpm check:boundaries` 与 ESLint 约束第一方应用只能经 `@swhi/system-ui` 使用 UI。CI 同时运行两者。
- **质量门禁**：`pnpm test:quality` 覆盖可访问名称、点击区、对话框语义、Tab 焦点陷阱与焦点恢复、键盘切换主题、透明菜单栏对比度与降级、实色窗口主体、1024–1920 响应式无溢出，以及多窗口开启时延、长任务预算与大尺寸毛玻璃层上限。
- **视觉回归**：`pnpm test:visual` 按「主题 × 材质 × 排印 × 高对比度」矩阵截取桌面、启动台、Spotlight、控制中心、设置三预览场景与业务窗口。基线按操作系统与浏览器分目录存放于 `tests/e2e/__screenshots__/<platform>/<browser>/`；缺失平台基线时该平台跳过而不是误报失败，需先执行 `pnpm test:visual --update-snapshots` 生成基线。
- **截图稳定性**：截屏前固定系统时钟、关闭外壳动效（`reduceMotion`）、将指针移离程序坞并释放焦点，避免 Tooltip 与焦点环进入基线；焦点行为由质量门禁单独验证。
