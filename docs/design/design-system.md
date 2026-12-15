# SWHI System 设计体系规范

## 1. 视觉语言与材质分层（L0 – L3）

- **L0 桌面与透明菜单栏**：顶部菜单栏默认完全透明悬浮于壁纸之上，依据壁纸顶缘亮度自动切换明暗文字墨色（`data-menubar-tone="dark" | "light"`），在 `frosted` 下转为轻磨砂，在 `solid` / `high-contrast` / `reduce-transparency` 下退回不透明实色。程序坞胶囊轻薄通透，背景、边框与阴影全部读取 `--swhi-shell-dock-*`，应用图标采用统一柔和顶光与底影，不渲染厚重立体按钮感。
- **L1 导航与浮层玻璃（Regular vs Clear vs Frosted）**：仅用于窗口标题栏（`.swhi-titlebar-glass`）、侧栏（`.macos-sidebar-glass`）、浮动应用工具栏（`.macos-header-glass`，带滚动触发的 Scroll Edge Effect）、控制中心/通知中心（Regular Glass `.swhi-glass-regular`）、Spotlight/应用切换器（Clear Glass `.swhi-glass-clear`）、启动台（居中自适应网格，最大宽 `960px`）与桌面小组件（读取 `--swhi-shell-widget-*`）。
- **L2/L3 高对比实色正文**：应用窗口内容主体（`.swhi-window-body`）、主舞台画布（`.macos-stage-surface`）、文件列表、数据表格、复杂表单、GIS 信息面板与业务 iframe 内容区恒为实色背景（`--swhi-window-surface` / `--background` / `--card`），严禁全窗毛玻璃与多层无意义嵌套卡片。状态与领域语义色不随强调色改变。
- **排印**：只使用 `text-display`、`text-page-title`、`text-detail-title`、`text-section-title`、`text-body`、`text-control`、`text-supporting`、`text-caption`、`text-metric`。密度由系统 `fontScale` 控制。详见根目录 `DESIGN.md`。
- **字体栈**：完全自托管系统字体栈（`-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif`），零外部 Google Fonts CDN 请求。数字使用 `.tabular`。

## 2. OverlayManager Z-Index 层级契约

| 层级 | Token | 值 | 说明 |
|---|---|---|---|
| 壁纸层 | `--z-wallpaper` | `0` | 原创 SVG/渐变山峦壁纸 |
| 桌面小组件 | `--z-widgets` | `10` | `WidgetBoard` 网格 |
| 应用窗口 | `--z-windows-base` | `20+` | Core 顺序不变；画面层叠压缩到不超过 `480`，留在菜单栏之下 |
| 顶部菜单栏 | `--z-menubar` | `500` | 固定 `28px`，全局状态与入口 |
| 窄屏提示 | `--z-notice` | `540` | 视口过窄时的提示 |
| 系统设置窗口 | `--z-settings` | `560` | `system-surface`，非业务 App |
| 启动台 | `--z-launchpad` | `600` | 全屏模糊网格，Escape 关闭 |
| 程序坞呼出条 | `--z-dock-reveal` | `610` | 自动隐藏时的边缘热区 |
| 程序坞 | `--z-dock` | `620` | 位于启动台之上，支持下/左/右位置 |
| Spotlight | `--z-spotlight` | `650` | `Ctrl/Meta+K`，关闭恢复原焦点 |
| 小组件库 | `--z-widget-gallery` | `660` | 桌面小组件目录 |
| 控制中心/通知/AI | `--z-panel` | `680` | 顶栏右侧下拉浮层 |
| 系统横幅 | `--z-banner` | `690` | 桌面警告条 |
| 模态对话框 | `--z-dialog` | `860` | Dialog、Alert、Sheet、Drawer |
| 菜单与弹出层 | `--z-popover` | `880` | Popover、下拉、右键和选择；可从对话框内打开 |
| 提示 | `--z-tooltip` | `890` | 不透明弹出表面，仍低于锁屏 |
| 隐私锁屏 | `--z-lock` | `900` | 服务端锁屏全屏遮罩 |

## 3. 业务页面组件

- 页面骨架使用 `PageLayout`、`PageHeader`、`WorkspaceToolbar`。筛选内容放在 `FilterPanel`，数据表使用 `DataTable`（与 `RecordTable` 同一实现）。
- 领域语义使用 `ProjectStatus`、`ProjectPhase`、`TaskProgress`、`ApprovalTimeline`、`EngineeringAlert`、`GisLegend`、`ObjectStatus`。险情、预警、关注读取 `--swhi-color-domain-*`，不使用强调色。属性见 `docs/design/component-api.md`。
- 文件应用把常驻动作、浏览工具和选中项操作分成三层。选中项操作只在有选择时出现。

## 4. 无障碍与降级策略

- **主题**：支持 `light`、`dark`、`system` 三态持久化与即时同步至已连接 SDK 应用。
- **减弱动态效果**：响应操作系统 `prefers-reduced-motion: reduce` 及用户偏好开关 `.swhi-reduce-motion`。
- **降低透明度**：用户可开启 `.swhi-reduce-transparency`，立即关闭 `backdrop-filter` 改为高对比实色表面。
- **键盘与触控可达性**：所有菜单、Dock 图标、窗口交通灯、Spotlight、Launchpad 与设置分类均提供按钮与键盘方向键/快捷键操作，不依赖双击或右键作为唯一入口；紧凑控制项通过 `touch-target` 在粗指针触控屏上提供至少 `44×44px` 不可见点击区而不破坏桌面端视觉尺寸。聚焦窗口支持 Ctrl/⌘W 关闭、Ctrl/⌘M 最小化、Ctrl/⌘⌥F 缩放、Ctrl/⌘` 切换。有未保存内容时关闭会先确认。
- **质量门禁**：`pnpm check:design` 校验领域色不跟随强调色、外壳点击区分立、文件三层工具栏、领域组件导出，以及第一方应用纯文本渲染。端到端测试在隔离数据库中截取登录、桌面、程序坞、启动台、Spotlight 与窗口的明暗基线。
