# SWHI Enterprise App Design Specification（企业专业应用界面规范）

> **定位**：与根目录 [`DESIGN.md`](../../DESIGN.md) 及 [`docs/design/component-api.md`](../design/component-api.md) 保持单一真相源，规范基于 `@swhi/system-ui` 根入口构建的企业专业应用页面骨架与交互模式，服务 Production Management、Files、App Factory 及未来 20+ 独立业务应用。  
> **核心理念**：**桌面负责美感，App 负责生产力**——系统桌面像 macOS，企业应用像运行在其中的 Finder、Linear、Xcode 与 Figma，而非套壳的传统后台模板。

---

## 一、边界划分：System 负责什么 vs App 负责什么

| 职责 | 归属 | 规范约束 |
|---|---|---|
| 登录/锁屏/会话、Dock、顶部菜单栏、全局 Spotlight、系统通知中心、桌面小组件、AI 占位、红黄绿窗口控制与窗口边框 | **SWHI System** | 业务 App **严禁**重复渲染窗口标题栏红黄绿按钮、Dock、企业全局导航或个人登录页 |
| 应用主壳（`<AppShell>`）、页面容器（`<AppPage>`）、页头与宽度感知工具栏（`<PageHeader>` / `<PageToolbar>`）、内容画布（`<ContentSurface>`）、对象检查器与操作条 | **Business App（仅从 `@swhi/system-ui` 根入口与 `@swhi/system-ui/patterns` 导入）** | 通过 `@swhi/system-sdk` 与 `@swhi/system-theme-adapters` 同步窗口标题、明暗/材质/字号主题、未保存状态（Dirty）、业务上下文与深链路由 |

---

## 二、四种标准企业应用工作模式

1. **Resource Library（资源库模式，参考 Finder + Linear）**：
   - 基于 `<AppShell>` + `<AppPage layout="viewport">` 组合：左侧导航侧栏（`#f5f5f7` / 深色 `#232325`）+ 中部高密度资源浏览区（`<PageToolbar>` 切换 列表 / 表格 / 卡片）+ 按需展开的右侧动态属性检查器。
   - 交互规范：`↑/↓` 键盘移动焦点、单击更新右侧检查器、双击进入工作空间、`Space` 触发 Quick Look 快览。
2. **Object Workspace（对象工作空间，参考 Xcode）**：
   - 顶部固定停靠纯白磨砂顶栏（`<AppShell headerMode="docked">`）展示主对象与阶段上下文（面包屑返回、阶段切换、视图切换、面板折叠）。
   - 左侧业务导航或对象树（WBS / 专业包），中部纯白实色工作画布（`<ContentSurface>` + 表格 / 甘特 / 分解树），右侧属性检查器，底部按需出现正式操作栏。
3. **Task Studio（专注办理空间，参考 Figma / 专业审阅器）**：
   - 剥离无关导航，顶部保留极简返回路径与任务切换；左侧窄轨展示成果文件与批次；中部最大化呈现核心成果与批注画布；右侧展示结构化意见与依据；底部固定正式业务操作条。
4. **Cross-Object Center（跨对象管理中心，参考 Linear + 资源排程器）**：
   - 承载不属于单一项目的跨项目业务（负荷核对、工时审批、全局地图），沿用 `<AppShell>` + `<AppPage>` 统一模式切换，避免强行先选项目。

---

## 三、`@swhi/system-ui` 标准页面骨架原语（对齐 `DESIGN.md`）

> 历史草案中的 `AppLayout` / `@swhi/system-ui/app` 已由下述统一公开原语取代；第一方业务应用必须直接从 `@swhi/system-ui` 根入口（及 `@swhi/system-ui/patterns` 领域/表格模式入口）导入，严禁深路径引用内部实现。详细 Props 见 [`docs/design/component-api.md`](../design/component-api.md)。

| 组件 | 来源 | 职责与契约 |
|---|---|---|
| `AppShell` | `@swhi/system-ui` | 统一应用主壳（侧栏 + `56px` 顶栏 + 实色画布舞台）；`headerMode` 默认 `'docked'`，与滚动舞台解耦 |
| `AppPage` | `@swhi/system-ui` | 统一业务页容器：`layout`（`'scroll'` / `'viewport'`）、`width`（`'full'` / `'contained'` / `'narrow'`），锁定标准内边距与间距 |
| `PageHeader` | `@swhi/system-ui` | 页面主标题（始终位于卡片外顶部）、描述、状态元信息与操作区（自动继承 `sm` `36px` 控件高度） |
| `PageToolbar` | `@swhi/system-ui` | 容器宽度感知工具栏（内置 `ResizeObserver`）：语义插槽 `start` / `search` / `filters` / `end`，配套 `ToolbarFilterPopover`、`ToolbarOverflowMenu`、`ToolbarButtonGroup` |
| `ContentSurface` / `PageBody` / `Panel` | `@swhi/system-ui` | 主内容表面：`card`、`plain`、`split` 三态布局表面 |
| `WorkspaceToolbar` / `WorkspaceSearch` | `@swhi/system-ui` | 响应式工作区筛选工具栏与搜索入口（配套标准 `SearchInput`） |
| `FilterPanel` / `DataTable` / `TableViewport` | `@swhi/system-ui/patterns` | 统一筛选字段网格与键盘可滚动数据表容器 |
| `Empty` / `Dialog` / `SegmentedControl` / `AnimatedDisclosure` | `@swhi/system-ui` | 统一空态（`fill` 平铺居中）、模态层、无面板分段切换与受控展开容器（禁用裸 `<details>`） |

---

## 四、视觉、排版与键盘规范

- **信息密度与字体**：沿用根目录 [`DESIGN.md`](../../DESIGN.md) 语义字号阶梯（`text-display` 至 `text-caption`，支持系统 `fontScale` 缩放），所有编号、工日、日期、比例统一开启 `tabular-nums` 等宽数字对齐。
- **控件高度与密度继承**：所有交互控件通过 `ControlSizeProvider` 严格对齐 `xs`（`32px`）/ `sm`（`36px`）/ `default`（`40px`）三档外盒定高。
- **色彩与明暗主题**：完全复用 `@swhi/system-ui` 语义 Token 与 `@swhi/system-theme-adapters` 注入变量，内容区保持干净实色层次；水利工程状态色（正常/关注/预警/险情）独立受保护，不随强调色偏移。
- **标准快捷键**：
  - `Ctrl/Cmd + \`：折叠/展开左侧导航栏
  - `Ctrl/Cmd + I`：折叠/展开右侧属性面板
  - `↑` / `↓`：资源列表上下切换选中项；`Space` 触发 Quick Look 快览；`Enter` 打开；`Esc` 关闭弹层
  - `Ctrl/Cmd + K`：唤起系统全局 Spotlight 搜索
- **视口适配**：正式覆盖 `1366×768`、`1920×1080` 及 SWHI System 窗口自由缩放态（最小窗口无水平溢出崩溃）。
