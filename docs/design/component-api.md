# 平台组件接口

第一方应用只从 `@swhi/system-ui` 取这些组件。业务数据留在应用里，组件只接收展示所需的文字和状态。

## 页面骨架

所有标准页面骨架均从 `@swhi/system-ui` 根入口导出。工作画布采用纯白实色（默认 `#ffffff` / 深色 `#1c1c1e`）+ macOS 中性灰侧栏（`#f5f5f7` / `#232325`）+ 停靠纯白磨砂顶栏（`<AppShell headerMode="docked">` 默认）。

| 组件 | 来源 | 用途 |
|---|---|---|
| `AppShell` | `@swhi/system-ui` | 应用主壳（侧栏 + `56px` 顶栏 + 实色画布舞台）；`headerMode` 默认 `'docked'`，与 `scrollStage` 解耦 |
| `AppPage` | `@swhi/system-ui` | 统一业务页容器：`layout`（`'scroll'` / `'viewport'`）、`width`（`'full'` / `'contained'` `max-w-6xl` / `'narrow'` `max-w-4xl`），锁定 `px-5 py-4 lg:px-6 lg:py-5` 与 `gap-4` |
| `PageHeader` | `@swhi/system-ui` | 页面主标题（始终位于卡片外顶部）、`description`、`meta`、`leading`、`size`（`'default'` `26px` / `'compact'` `18px`）与 `actions`（自动包裹 `ControlSizeProvider value="sm"` = `36px`） |
| `PageToolbar` | `@swhi/system-ui` | 容器宽度感知工具栏（内置 `ResizeObserver` 与 `PageToolbarContext`）：`variant`（`'attached'` / `'standalone'`）、`density`（默认 `'toolbar'` -> `36px`；`'comfortable'` -> `40px`；`'compact'` -> `32px`）、`collapseBelow`（默认 `820`）、`narrowBelow`（默认 `540`）、语义插槽 `start` / `search`（锁定最小可用宽 `min-w-[10.5rem]`）/ `filters` / `end`（支持渲染函数按 `{ width, isCompact, isNarrow }` 折叠次要控件），配套 `ToolbarGroup`（默认 `flex-nowrap`）、`ToolbarButtonGroup`、`ToolbarSeparator`、`ToolbarFilterPopover`、`ToolbarOverflowMenu` |
| `ContentSurface` / `PageBody` | `@swhi/system-ui` | 主内容表面：`variant="card"`（`rounded-2xl border-border/85 bg-card shadow-soft`）、`plain`（无外框网格/工坊容器）、`split`（带分隔线多栏容器） |
| `PageLayout` / `Panel` | `@swhi/system-ui` | 兼容工作空间滚动容器与卡片面板 |
| `WorkspaceToolbar` / `WorkspaceSearch` | `@swhi/system-ui` | 响应式筛选对话框工作区工具栏（内置 `ControlSizeProvider`，默认 `density="toolbar"` = `36px`，筛选弹窗内部自动恢复 `40px`） |
| `FilterPanel` | `@swhi/system-ui/patterns/workspace` | 筛选字段网格，由工具栏的筛选对话框使用 |
| `DataTable` | `@swhi/system-ui/patterns/workspace` | 与 `RecordTable` 同一实现。聚焦表格区域后，左右方向键横向滚动，Home / End / PageUp / PageDown 纵向滚动 |
| `TableViewport` | `@swhi/system-ui/patterns/workspace` | 另一张数据表的滚动区域，键盘与 `DataTable` 相同。工作台队列、空间对象、专题图层、立项申请、工时明细、工时批次详情、项目结果、任务看板、任务甘特、标准表单目录、专业任务树和选择列表在区域本身获得焦点时也使用这组键 |

## 控件高度契约与密度继承

所有交互控件均通过 `ControlSizeProvider` / `useControlSize()` 对齐 `xs`（`32px` / `--control-height-xs` / `rounded-sm`）、`sm`（`36px` / `--control-height-sm` / `rounded-md`，工具栏与页头默认）、`default`（`40px` / `--control-height` / `rounded-md`，表单与主 CTA）三档严格外盒定高：

| 组件 | 来源 | 说明 |
|---|---|---|
| `ControlSizeProvider` / `useControlSize` | `@swhi/system-ui` | 上下文尺寸继承（显式 `size` > 最近 Provider > `'default'`） |
| `Button` / `IconButton` / `SplitButton` | `@swhi/system-ui` | `outline` 统一 `border-input`；`IconButton` 自动映射 `icon-xs` / `icon-sm` / `icon`；`SplitButton` 提供主操作 + 下拉菜单无缝组合 |
| `Input` / `InputGroup` / `SearchInput` | `@swhi/system-ui` | `SearchInput` 为所有业务应用唯一标准搜索框（支持 `value` / `onChange` / `onValueChange` / `onSubmit` / `clearable` / `shortcut`）；`GlassSearchField`（旧名 `@deprecated SearchField`）仅限 `apps/system` 深色壁纸覆盖层 |
| `SelectTrigger` / `SelectControl` | `@swhi/system-ui` | `SelectControl` 使用 `width` 控制宽度（`narrow` `124px` / `compact` `152px` / `standard` `176px` / `wide` `240px` / `fluid`）、`size` / `controlSize` 控制高度（兼容旧宽度字符串） |
| `ToolbarFilterPopover` / `ToolbarOverflowMenu` / `ToolbarButtonGroup` | `@swhi/system-ui` | 工具栏容器收窄时的标准折叠控件：`ToolbarFilterPopover` 提供毛玻璃筛选浮层、激活数徽标与一键重置（内部自动恢复 `40px` 表单高度）；`ToolbarOverflowMenu` 提供 `···` 次要操作菜单；`ToolbarButtonGroup` 提供相连按钮组（如 `< \| 今天 \| >`） |
| `SegmentedControl` / `TabsList` / `DatePicker` | `@swhi/system-ui` | 外盒精确 `32/36/40px`（`SegmentedControl` 内部选项恒 `h-full`，无 `min-h-` 溢出）；全部自动继承 `ControlSizeContext` |

## 领域组件

来源：`@swhi/system-ui/patterns/domain`。颜色读取 `--swhi-color-domain-*` 与状态色，不读取强调色。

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

## 提示

`Tooltip` 使用弹出层的不透明表面、边框和 `text-caption`，不使用强调色填充。程序坞标签与应用内提示都走这个组件。提示层叠在程序坞和普通窗口之上。

## 程序坞

应用图标的右键菜单使用 `@swhi/system-ui` 的 `ContextMenu`。固定、挂起和关闭都从同一菜单触发。挂起项使用预警色，关闭项使用危险色。关闭未保存窗口时仍走窗口的确认对话框。自动隐藏在菜单打开期间保持程序坞可见。

## 键盘

聚焦窗口：Ctrl/⌘W 关闭，Ctrl/⌘M 最小化，Ctrl/⌘⌥F 缩放，Ctrl/⌘` 切换。未保存内容会先确认。Ctrl/⌘K 打开全局搜索。

`containTabKey(event, container)` 把 Tab 留在模态层内。启动台、全局搜索、快速预览和锁屏使用它。锁屏打开时，后面的桌面标记为不可交互。

## 文件系统原语（FS-S1）

来源：`@swhi/system-ui`（或 `@swhi/system-ui/patterns`）。令牌类名遵循 `text-body`、`text-control`、`bg-card`、`border-border` 等平台样式，禁止应用内复制。

| 组件 | 主要属性 |
|---|---|
| `SplitPane` | `left` / `right` 子树；`ratio` / `onRatioChange`；`minLeftWidth` / `minRightWidth`；分隔条拖拽与 `ArrowLeft` / `ArrowRight`；`onActivePaneChange` |
| `StatusStrip` | `left` / `center` / `right` 三槽页脚状态条 |
| `EditablePathBar` | `segments`（`id`、`label`、`onActivate`）；`editValue` / `onSubmitPath`；`Ctrl+L` 或 `Alt+D` 进入编辑，`Esc` 取消 |
| `TokenSearchField` | `tokens` / `onTokensChange`；`draft` / `onDraftChange`；`Space` 提交词元、`Backspace` 删除末尾词元；可选 `collapsedTokenCount` |
| `StagingShelf` | `items`；`onRemoveItem` / `onClear`；标题区显示计数 |
| `SidebarTabList` | `tabs`（`pinned`、`closable`）；`activeId` / `onSelect` / `onClose` / `onPinToggle` |
| `ContextMenuActionRow` | 最多 4 项 `actions`（`icon`、`label`、`onSelect`）；可 `attachBottom` 适配向上展开的菜单 |
| `CommandPalette` | `open` / `commands` / `query`；对话框内 `containTabKey`；分组列表与 `shortcut` 展示 |
| `QuickLookDialog` | `title` / `children` / `onOpenChange`；`onPrevious` / `onNext`；`containTabKey` 与关闭后焦点归还 |
| `ResourceRefCard` | `resource: ResourceRef`；可选 `status`（`ok` / `missing` / `forbidden`）与预览/打开/定位/解绑回调 |
| `ResourceAttachmentList` | `resources: ResourceRef[]`；行级预览/打开/解绑 |
| `ResourcePickerTrigger` | 选择器触发按钮；`label` / `detail` / `onClick` |

## 文件系统原语（FS-S4 壳增量）

| 组件 | 主要属性 |
|---|---|
| `FavoriteTileGrid` | `items`（`id`/`label`/`icon`）；`columns` 2\|3；`onActivate`（本轮无 dnd） |
| `FsSidebarNav` | 首页 / 收藏瓷贴 / `sections` 链接组 / `StagingShelf` / 底部 `SidebarTabList` |
| `FsPaneToolbar` | 上级/刷新/路径槽/新建上传/视图 `SegmentedControl`（details\|list\|grid\|photos）/分栏 |
| `FsEntryTable` | Details 表：`rows` + `selectedId`/`selectedIds` + `onActivate`（replace/toggle/range）/ `onOpen`；inset 行选；`paneFocused`；行内 `FileGlyph` |
| `MasonryPhotoWall` | `items`（`groupLabel`/`src`/`aspectRatio`）；粘性分组头；非虚拟化 demo 量级 |
| `FileGlyph` | 授权例外：Arke `files/*-s|l.svg` 类型图（AGPL NOTICE）；folder 用 Arke `folder` mask + Token 色；`data-variant` / `data-arke-art` |
| `ArkeIcon` | 授权例外：Arke chrome `icons/*.svg` CSS mask + `currentColor`（无橙） |
