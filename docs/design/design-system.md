# SWHI System 设计体系规范

## 1. 视觉语言与材质分层

- **Liquid Glass（受控毛玻璃）**：仅用于 MenuBar、悬浮 Dock、Control Center、Notification Center、Spotlight、Launchpad、窗口标题栏与桌面小组件。小组件颜色、边框、阴影与模糊读取 `--swhi-shell-widget-*`，不在组件里写死色值。
- **高对比实色正文**：文件列表、数据表格、复杂表单、GIS 信息面板与业务 iframe 内容区使用实色背景（`--background` / `--card`）。状态与领域语义色不随强调色改变。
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
- **键盘可达性**：所有菜单、Dock 图标、窗口交通灯、Spotlight、Launchpad 与小组件排序均提供按钮与键盘操作替代，不依赖双击或右键作为唯一入口。聚焦窗口支持 Ctrl/⌘W 关闭、Ctrl/⌘M 最小化、Ctrl/⌘⌥F 缩放、Ctrl/⌘` 切换。有未保存内容时关闭会先确认。
- **质量门禁**：`pnpm check:design` 校验领域色不跟随强调色、外壳点击区分立、文件三层工具栏、领域组件导出，以及第一方应用纯文本渲染。端到端测试在隔离数据库中截取登录、桌面、程序坞、启动台、Spotlight 与窗口的明暗基线。
