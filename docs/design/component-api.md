# 平台组件接口

第一方应用只从 `@swhi/system-ui` 取这些组件。交互控件、浮层与系统铬条采用原样 vendored 的 `bilalgursen/liquid-glass`（WebGL2 光学引擎，由 `SystemUIProvider` 内置的 `LiquidGlassSurfaceBridge` 自动按材质与无障碍降级）；数据容器恒保持实色。业务数据留在应用里，组件只接收展示所需的文字和状态。

## 页面骨架

所有标准页面骨架均从 `@swhi/system-ui` 根入口导出。工作画布采用纯白实色（默认 `#ffffff` / 深色 `#1c1c1e`）+ macOS 中性灰侧栏（`#f5f5f7` / `#232325`）+ 停靠纯白磨砂顶栏（`<AppShell headerMode="docked">` 默认）。

| 组件 | 来源 | 用途 |
|---|---|---|
| `AppShell` | `@swhi/system-ui` | 全部第一方应用唯一主壳（侧栏 + 右缘居中折叠胶囊 `app-shell-sidebar-toggle` + `56px` 顶栏 + 实色画布舞台 + 左下角 `AppShellIdentityFooter`）；支持 `sidebarWidth`（`'default'` `240px` / `'wide'` `288px`，统一折叠至 `64px` 且图标锁定 `x = 32px` 轴线零跳动）、`brandAction`、`renderSidebarTop`（配合 `AppShellCollapsibleSection`）与 `headerMode`（默认 `'docked'`） |
| `AppPage` | `@swhi/system-ui` | 统一业务页容器：`layout`（`'scroll'` / `'viewport'`）、`width`（`'full'` / `'contained'` `max-w-6xl` / `'narrow'` `max-w-4xl`），锁定 `px-5 py-4 lg:px-6 lg:py-5` 与 `gap-4` |
| `PageHeader` | `@swhi/system-ui` | 页面主标题（始终位于卡片外顶部）、`description`、`meta`、`leading`、`size`（`'default'` `26px` / `'compact'` `18px`）与 `actions`（自动包裹 `ControlSizeProvider value="md"` = `40px`） |
| `PageToolbar` | `@swhi/system-ui` | 容器宽度感知工具栏（内置 `ResizeObserver` 与 `PageToolbarContext`）：`variant`（`'attached'` / `'standalone'`）、`density`（默认 `'md'` -> `40px`；`'lg'` -> `48px`）、`collapseBelow`（默认 `820`）、`narrowBelow`（默认 `540`）、语义插槽 `start` / `search`（锁定最小可用宽 `min-w-[10.5rem]`）/ `filters` / `end`（支持渲染函数按 `{ width, isCompact, isNarrow }` 折叠次要控件），配套 `ToolbarGroup`（默认 `flex-nowrap`）、`ToolbarButtonGroup`、`ToolbarSeparator`、`ToolbarFilterPopover`、`ToolbarOverflowMenu` |
| `ContentSurface` / `PageBody` | `@swhi/system-ui` | 实色主内容表面：`variant="card"`（`rounded-lg border-border/85 bg-card shadow-soft`，遵循窗口外大内小同心递减）、`plain`（无外框网格/工坊容器）、`split`（带分隔线多栏容器） |
| `PageLayout` / `Panel` | `@swhi/system-ui` | 兼容工作空间滚动容器与实色卡片面板 |
| `WorkspaceToolbar` / `WorkspaceSearch` | `@swhi/system-ui` | 响应式筛选对话框工作区工具栏（内置 `ControlSizeProvider`，默认 `density="md"` = `40px`） |
| `FilterPanel` | `@swhi/system-ui/patterns` | 筛选字段网格，由工具栏的筛选对话框使用 |
| `DataTable` | `@swhi/system-ui/patterns` | 与 `RecordTable` 同一实现（实色容器，行高 `48px` / 表头 `44px`）。聚焦表格区域后，左右方向键横向滚动，Home / End / PageUp / PageDown 纵向滚动 |
| `TableViewport` | `@swhi/system-ui/patterns` | 另一张数据表的滚动区域，键盘与 `DataTable` 相同。工作台队列、空间对象、专题图层、立项申请、工时明细、工时批次详情、项目结果、任务看板、任务甘特、标准表单目录、专业任务树和选择列表在区域本身获得焦点时也使用这组键 |

## Liquid Glass 控件与 40/48px 尺度契约

全平台废除旧 28/32/36px 紧凑档位，所有交互控件通过 `ControlSizeProvider` / `useControlSize()` 对齐 **`md`**（`40px` / `--control-height`，默认）与 **`lg`**（`48px` / `--control-height-lg`，主 CTA）两档严格外盒定高：

| 组件 | 来源 | 说明 |
|---|---|---|
| `ControlSizeProvider` / `useControlSize` | `@swhi/system-ui` | 上下文尺寸继承（显式 `size` > 最近 Provider > `'md'`） |
| `LiquidGlassSurfaceBridge` / `LiquidGlassPaneLayer` / `useLiquidGlassTheme` | `@swhi/system-ui` | 将 Theme Engine 的 `material`、`reduce-transparency`、`high-contrast`、`.dark` 与主题主色桥接至 WebGL2 `GlassSurfaceProvider`；实色/无障碍态自动退回不透明表面 |
| `Button` / `IconButton` / `SplitButton` | `@swhi/system-ui` | `Button`（`default`/`destructive`/`outline`/`secondary`/`glass` 由 `GlassButton` 驱动，`ghost`/`link` 为轻胶囊，`size="md" \| "lg" \| "icon" \| "icon-lg"`）；`IconButton` 自动映射 `icon` / `icon-lg`；内置 `tooltip` / `tooltipSide` 属性（替代原生 `title=`）；`SplitButton` 由上游 `GlassButtonGroup` 提供一体化玻璃体 |
| `Input` / `InputGroup` / `SearchInput` / `Textarea` | `@swhi/system-ui` | `GlassLayer kind="field"` 玻璃输入域（`InputGroup` 内自动防双层玻璃，`aria-invalid` 触发 `INPUT_SHAKE`）；`SearchInput` 为业务应用唯一标准搜索框；`GlassSearchField` 仅限 `apps/system` 深色壁纸覆盖层 |
| `SelectTrigger` / `SelectControl` | `@swhi/system-ui` | `SelectControl` 使用 `width` 控制宽度（`narrow` `124px` / `compact` `152px` / `standard` `176px` / `wide` `240px` / `fluid`）、`size` / `controlSize` 控制 `md`/`lg` 高度，弹层挂 `LiquidGlassPaneLayer` |
| `Switch` / `Slider` / `Checkbox` / `RadioGroup` | `@swhi/system-ui` | 分别由上游 `controls/Switch`、`controls/RangeSlider` 与 `useGlassCap` 物理水滴帽驱动，自动同步主题主色与暗亮模式（`Checkbox` 完整支持 `indeterminate`） |
| `ToolbarFilterPopover` / `ToolbarOverflowMenu` / `ToolbarButtonGroup` | `@swhi/system-ui` | 工具栏容器收窄时的标准折叠控件：`ToolbarFilterPopover` 提供玻璃筛选浮层、激活数徽标与一键重置；`ToolbarOverflowMenu` 提供 `···` 次要操作菜单；`ToolbarButtonGroup` 提供相连按钮组（如 `< \| 今天 \| >`） |
| `SegmentedControl` / `TabsList` / `DatePicker` | `@swhi/system-ui` | `SegmentedControl` 与 `TabsList` 使用 `GlassLayer` + `GlassLens` 滑动光学透镜（外盒精确 `40/48px`，自动继承 `ControlSizeContext`） |
| `Combobox` / `PeoplePicker` | `@swhi/system-ui` | 基于 `@base-ui/react/combobox` 的标准异步检索组合框（含多选芯片 `ComboboxChips` 与 `LiquidGlassPaneLayer` 弹层）；`PeoplePicker` 为跨应用统一选人组件 |
| `GlassButton` / `GlassCard` / `GlassActionButton` / `GlassSlideToConfirm` / `GlassCounter` / `GlassDateReel` / `GlassToaster` / `useGlassCap` 等 | `@swhi/system-ui` · `@swhi/system-ui/liquid-glass` | 上游 `bilalgursen/liquid-glass` 完整原语家族与物理转场（`sweepPage`）按需直出 |

## 领域组件

来源：`@swhi/system-ui/patterns`。颜色读取 `--swhi-color-domain-*` 与状态色，不读取强调色。

| 组件 | 主要属性 |
|---|---|
| `ProjectStatus` | `value` 项目状态原文 |
| `ProjectPhase` | `name` 阶段名称，`current` 是否为当前阶段 |
| `TaskProgress` | `value` 为 0–100 或 `null`。`label` 默认「办理进度」。无任务时显示 `emptyLabel`。进度条使用受保护的信息色。策划目录里的完成率使用同一信息色，达到 100% 时使用成功色。 |
| `ApprovalTimeline` | `steps`：`id`、`title`、`detail`、`at`、`state`（`done` / `current` / `pending` / `rejected`），`label` 默认「审批过程」 |
| `EngineeringAlert` | `level` 为 `watch`（关注）、`warning`（预警）或 `emergency`（险情），`title`、`children` |
| `GisLegend` | `items`：`id`、`label`、`swatch`，`title` 默认「图例」 |
| `ObjectStatus` | `label`、`swatch`。`swatch` 取 `water`、`hydro`、`watch`、`warning`、`emergency`、`selected`、`neutral` |

`Status` 与 `ProjectStatus` 用 `statusTone` 选择成功、预警、险情、信息和中性色。完成、已建档、已更正、可安排、已解决、已核验、在任和已连接为成功；拒绝发布、异常、不一致和已失效为险情；退回、争议、待审批、待正式审批、待核对、待重核、待变更校审和需协调为预警；校审中、跟踪中、专业处理中、变更核对中、待办理和其余带「待」的状态为信息。未识别的词保持中性。外观设置的业务预览使用这些组件，不另画一套状态色。

## 窗口

来源：`@swhi/system-ui`。拖拽、缩放计算、生命周期和前后顺序仍在 System Core。画面上的窗口层叠压缩在菜单栏之下。提示、菜单和对话框分别读取 `--z-tooltip`、`--z-popover`、`--z-dialog`。对话框盖住普通窗口。从对话框内打开的菜单和提示再高一层，避免选项被对话框挡住。锁屏最高。

| 组件 | 主要属性 |
|---|---|
| `WindowTitlebar` | 标题、焦点、最大化、关闭/最小化/缩放回调与测试标识 |
| `WindowControls` | 交通灯按钮 |
| `WindowResizeHandles` | `onResizeStart(direction, event)`，方向为 `n` `s` `e` `w` `ne` `nw` `se` `sw` |
| `windowSurfaceClassName` / `windowSurfaceStyle` | 窗口表面类名与焦点样式 |

## 文件

- 页面操作：新建、上传、粘贴、存储位置、传输。
- 浏览工具：搜索、排序、视图、全选。工具条窄于 40rem 时，搜索独占一行，排序和视图换到下一行；窄于 24rem 时视图只保留图标，名称仍可由读屏读出。
- 选中项操作：只在有选择时出现，包含预览、属性、批量动作和删除。
- 属性面板读取权限、版本和标签。可编辑为成功色，只读为预警色。共享接收人、目标空间、本地位置、批量命名、高级搜索和工作表切换都使用系统下拉框。高级搜索的日期使用日期选择器，按钮显示 `yyyy-MM-dd`。CAD 图层使用复选框。网络存储凭据的保存方式使用 `RadioGroup`：方向键切换，Home 和 End 跳到两端。快速预览打开时接收键盘焦点，Tab 留在预览层内，Escape 或空格关闭，并在关闭后把焦点还给原控件。

## 全局搜索扩展

`registerSpotlightProvider({ id, search })` 位于系统应用的 `spotlight/providers`。`id` 可以是 `apps`、`commands`、`files`、`messages`、`projects`、`knowledge`、`people`。搜索层只接收返回的标题、副标题和关键词，不读取应用内部存储。

## 提示与统一弹窗反馈

- **错误、告警、确认与日志统一弹窗化**：所有业务应用与系统壳禁止向页面文档流插入告警 `<div>` 挤压或形变布局。瞬时操作反馈由 `SystemUIProvider` 挂载的 Liquid Glass `<Toaster>`（`GlassToaster`）+ `notify.*` 呈现；异常加载、权限受限、连接/操作失败、危险确认与执行/诊断/审计日志统一通过 `@swhi/system-ui` 提供的模态弹窗能力在 Portal 层呈现：
  - `FeedbackDialogProvider`（由 `SystemUIProvider` 自动挂载）+ `useFeedbackDialog()` / `FeedbackModal` / `Failure`：零布局占位，自动按语义合并重复错误并在点击「重试」时合并触发全部重试回调；
  - `ConfirmProvider`（由 `SystemUIProvider` 自动挂载）+ `useConfirm()`：统一危险操作与不可逆操作模态确认；
  - `LogDialog`：三段式 `<Dialog>` 日志与诊断详情弹窗（固定头部 + 独立 `<ScrollArea>` + 一键复制与关闭底部栏）。
- **Tooltip、HoverCard 与 MiddleTruncate**：`Tooltip` 使用弹出层表面、边框、`LiquidGlassPaneLayer` 与 `text-caption`，不使用强调色填充；按钮优先通过 `tooltip` 属性挂载，禁止交互按钮使用原生 `title=`。`HoverCard`（`openDelay=250`）用于成员名片等富信息悬停预览。`<MiddleTruncate>` 用于文件名中间省略（保留末尾版本号与扩展名，仅在溢出时显示 `Tooltip`）。
- **快捷键弹层感知**：`isOverlayOpen()`（`@swhi/system-ui`）统一检测当前文档是否存在打开的 `Dialog` / `AlertDialog` / 菜单浮层，供全局快捷键与路由焦点管理调用。

## 程序坞

程序坞采用 `data-glass-host=""` + `LiquidGlassPaneLayer` 光学折射胶囊。应用图标的右键菜单使用 `@swhi/system-ui` 的 `ContextMenu`。固定、挂起和关闭都从同一菜单触发。挂起项使用预警色，关闭项使用危险色。关闭未保存窗口时仍走窗口的确认对话框。自动隐藏在菜单打开期间保持程序坞可见。

## 键盘

聚焦窗口：Ctrl/⌘W 关闭，Ctrl/⌘M 最小化，Ctrl/⌘⌥F 缩放，Ctrl/⌘` 切换。未保存内容会先确认。Ctrl/⌘K 打开全局搜索。

`containTabKey(event, container)` 把 Tab 留在模态层内。启动台、全局搜索、快速预览和锁屏使用它。锁屏打开时，后面的桌面标记为不可交互。
