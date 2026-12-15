# SWHI Enterprise App Design Specification（企业专业应用界面规范 v1）

> **定位**：沉淀在 `packages/system-ui/src/app/` 中的统一企业专业应用界面框架，服务 Production Management 及未来 20+ 独立业务应用。  
> **核心理念**：**桌面负责美感，App 负责生产力**——系统桌面像 macOS，企业应用像运行在其中的 Finder、Linear、Xcode 与 Figma，而非套壳的传统后台模板。

---

## 一、边界划分：System 负责什么 vs App 负责什么

| 职责 | 归属 | 规范约束 |
|---|---|---|
| 登录/锁屏/会话、Dock、顶部菜单栏、全局 Spotlight、系统通知中心、桌面小组件、AI 占位、红黄绿窗口控制与窗口边框 | **SWHI System** | 业务 App **严禁**重复渲染窗口标题栏红黄绿按钮、Dock、企业全局导航或个人登录页 |
| 应用内模式切换、对象导航树（Navigator）、主专业工作画布（Canvas）、动态属性检查器（Inspector）、对象快览（QuickLook）、底部正式操作栏（ActionBar） | **Business App（基于 `@swhi/system-ui/app`）** | 通过 `@swhi/system-sdk` 同步窗口标题、明暗主题、未保存状态（Dirty）、业务上下文与深链路由 |

---

## 二、四种标准企业应用工作模式

1. **Resource Library（资源库模式，参考 Finder + Linear）**：
   - 三栏结构：`左侧集合/筛选 Navigator（220px 可折叠）` + `中部高密度资源浏览区（支持 列表 / 表格 / 卡片 切换）` + `右侧动态 Inspector（300px 可折叠）`。
   - 交互规范：`↑/↓` 键盘移动焦点、单击更新右侧 Inspector、双击进入工作空间、`Space` 触发 QuickLook 快览。
2. **Object Workspace（对象工作空间，参考 Xcode）**：
   - 顶部固定**当前主对象与阶段上下文栏**（含面包屑返回资源库、阶段切换、视图切换、面板折叠按钮）。
   - 左侧业务导航或对象树（WBS / 专业包），中部专业工作画布（表格 / 甘特 / 分解树），右侧属性 Inspector，底部按需出现 `ActionBar`。
   - 查看甘特图、大表格或地图时支持一键折叠左右面板，将 Canvas 最大化。
3. **Task Studio（专注办理空间，参考 Figma / 专业审阅器）**：
   - 剥离无关导航，顶部仅保留极简返回路径与任务切换；左侧窄轨展示成果文件与批次；中部最大化呈现核心成果与批注画布；右侧展示结构化意见/依据 Inspector；底部固定正式业务 `ActionBar`。
4. **Cross-Object Center（跨对象管理中心，参考 Linear + 资源排程器）**：
   - 承载不属于单一项目的跨项目业务（负荷核对、工时审批、全局地图），保留与 Resource Library 一致的顶部模式切换，避免强行先选项目。

---

## 三、`packages/system-ui/src/app/` 通用布局原语清单

| 组件 | 职责 | 关键交互与无障碍 |
|---|---|---|
| `AppLayout` | 三栏标准专业应用骨架 | 支持 `navigatorOpen` / `inspectorOpen` 受控或非受控折叠；窗口窄于 1120px 自动收起 Inspector，窄于 860px 允许抽屉式切换 |
| `AppToolbar` | 上下文工具栏（44px 紧凑高度） | 左侧模式/面包屑，中部搜索或视图分段控件，右侧面板折叠按钮与状态标签 |
| `Navigator` | 侧栏对象树与集合分组 | `NavigatorSection` + `NavigatorItem`，统一 28–32px 紧凑行高、计数徽章、焦点环 |
| `Inspector` | 右侧动态对象检查器 | 顶部对象标题与关闭按钮（复用 `CloseButton`），`InspectorSection` + `InspectorField` 键值元信息 |
| `ResourceBrowser` | Finder/Linear 风格资源浏览器头部与视图切换 | 内置搜索、`list \| table \| cards` 分段切换、筛选标签与数量统计 |
| `QuickLook` | 空格快览弹层 | 基于 Radix Dialog，支持 `Space` / `Esc` 即时关闭与直达进入按钮 |
| `StudioLayout` | 专注办理空间布局 | 极简顶栏 + 可折叠文件窄轨 + 宽幅画布 + 审查侧栏 + 底部 `ActionBar` |
| `ActionBar` | 底部正式业务操作条 | 左侧状态/未保存标记与依据提示，右侧明确区隔草稿保存与正式流转按钮 |
| `StatePanel` | 统一四态面板 | `empty` / `loading` / `error` / `forbidden` 标准化反馈与恢复动作 |

---

## 四、视觉、排版与键盘规范

- **信息密度与字体**：主界面正文 `13px`，元数据与表格次级信息 `12px`，所有编号、工日、日期、比例统一开启 `tabular-nums` 等宽数字对齐。
- **色彩与明暗主题**：完全复用 `@swhi/system-ui` 语义 Token（`--background`、`--card`、`--muted`、`--border`、`--primary`、`--foreground`），内容区保持干净实色层次，随宿主 `theme.subscribe` 实时切换浅色/深色与 `reducedMotion`。
- **标准快捷键**：
  - `Ctrl/Cmd + \`：折叠/展开左侧 Navigator
  - `Ctrl/Cmd + I`：折叠/展开右侧 Inspector
  - `↑` / `↓`：资源列表上下切换选中项
  - `Space`：在资源库中打开/关闭当前选中对象的 QuickLook 快览
  - `Enter`：打开当前选中项目/对象
  - `Esc`：关闭弹层或清除焦点
- **视口适配**：正式覆盖 `1366×768`、`1920×1080` 及 SWHI System 窗口自由缩放态（最小支持 `760×480` 无水平溢出崩溃）。
