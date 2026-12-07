---
version: alpha
name: "通用工作台设计系统"
description: "面向数据浏览、编辑与协作的浅色工作界面规范"
colors:
  primary: "#0A5FD6"
  primary-hover: "#084FB3"
  ring: "#0A5FD6"
  accent: "#EBF3FF"
  accent-foreground: "#084FB3"
  canvas: "#F2F4F7"
  surface: "#FFFFFF"
  surface-secondary: "#F8F9FC"
  foreground: "#111827"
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
  chart-1: "#0A5FD6"
  chart-2: "#0F766E"
  chart-3: "#4F56A6"
  chart-4: "#A15C07"
  chart-5: "#B03A5B"
  primary-foreground: "#FFFFFF"
  muted: "#EEF0F5"
  chart-grid: "#E6EBF2"
typography:
  page-title: { fontSize: "1.625rem", lineHeight: 1.3, fontWeight: 600 }
  detail-title: { fontSize: "1.125rem", lineHeight: 1.45, fontWeight: 600 }
  section-title: { fontSize: "1rem", lineHeight: 1.5, fontWeight: 600 }
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", sans-serif'
    fontSize: "0.9375rem"
    lineHeight: 1.65
    fontWeight: 400
  control: { fontSize: "0.875rem", lineHeight: 1.5, fontWeight: 500 }
  supporting: { fontSize: "0.75rem", lineHeight: 1.5, fontWeight: 400 }
  metric: { fontSize: "1.75rem", lineHeight: 1.2, fontWeight: 600 }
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
spacing:
  unit: "4px"
  tight: "8px"
  compact: "12px"
  standard: "16px"
  section: "20px"
  loose: "24px"
  group: "32px"
  region: "48px"
  wide: "64px"
components:
  application-canvas:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.foreground}"
  secondary-panel:
    backgroundColor: "{colors.surface-secondary}"
  button-secondary:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.control}"
    height: "40px"
  supporting-text:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.supporting}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.control}"
    typography: "{typography.control}"
    height: "40px"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.control}"
    height: "40px"
  text-input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "4px 12px"
  navigation-item:
    textColor: "{colors.foreground}"
    rounded: "{rounded.control}"
  navigation-item-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-foreground}"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
    padding: "{spacing.standard}"
  drawer:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.overlay}"
    width: "384px"
  badge:
    backgroundColor: "{colors.neutral-soft}"
    textColor: "{colors.neutral}"
    rounded: "{rounded.control}"
  badge-success:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success}"
  badge-warning:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning}"
  badge-danger:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
  badge-info:
    backgroundColor: "{colors.info-soft}"
    textColor: "{colors.info}"
  chart-legend-swatch-1:
    backgroundColor: "{colors.chart-1}"
  chart-legend-swatch-2:
    backgroundColor: "{colors.chart-2}"
  chart-legend-swatch-3:
    backgroundColor: "{colors.chart-3}"
  chart-legend-swatch-4:
    backgroundColor: "{colors.chart-4}"
  chart-legend-swatch-5:
    backgroundColor: "{colors.chart-5}"
---

# 通用工作台设计系统

## Overview

适用于管理后台、协作工具、数据工作台和其他高频操作界面。视觉取向是 macOS 风格的浅色工作区。浅灰画布衬托白色工作面，系统蓝集中用于主操作、选中项和焦点。信息靠标题、对齐、留白和分隔线形成层级。

**跨项目采用。** 直接复制这份文件，把 frontmatter 中的 token 映射到目标项目主题，优先复用已有共享组件。业务名称、字段、权限、路由和页面编排由各项目定义。React 项目采用 Tailwind CSS v4 管理主题，shadcn/ui 与 Radix 提供基础控件，Drawer 使用 Animate UI 的 Base UI 版本。其他框架实现相同的语义与交互。共享样式放在组件或主题层。

## Colors

- `canvas` 用于应用底色，`surface` 用于面板和浮层，`surface-secondary` 用于面板内分区，`muted` 用于低强调控件。适配 shadcn/ui 时，`background` 映射到 `canvas`，`card` 和 `popover` 映射到 `surface`。
- `primary` 用于主按钮和链接。当前导航和选中项用 `accent` 底、`accent-foreground` 字。容器分隔使用 `border`，控件边界使用 `input`，焦点提示使用 `ring`。
- 正文和辅助文字的对比度至少 4.5:1，必要的控件边界和焦点标记至少 3:1。状态色搭配文字或图标；同一图表系列跨视图用同一颜色。

## Typography

全局继承 `typography.body.fontFamily`。标题保留正常中文间距，允许换行。连续说明约 42 个汉字宽。计数、金额、时间和百分比使用等宽数字；坐标、代码及需要逐字符比较的编号可使用 `mono`。

| 角色 | 使用方式 |
| --- | --- |
| `page-title` | 页面主标题，通常每页一个。 |
| `detail-title` / `section-title` | 详情标题使用 18 px，分区及紧凑快览标题使用 16 px。 |
| `body` / `control` | 正文使用 15 px。按钮、字段、标签页、表格和导航使用 14 px。表格正文常规字重为 400，强调可用 600。 |
| `supporting` / `metric` | 编号、备注和短提示使用 12 px。重点指标数字使用 28 px。 |

## Layout

- 页面由页头、主要工作区和按需出现的辅助区构成。页头放标题、必要的上下文和主要操作。需要持续可见的提交操作放在正文滚动区之外。
- 工作台可使用常驻侧栏和顶栏。桌面侧栏参考宽度 240 px、折叠 64 px，主从工作区的选择列可从 320 px 起，按内容密度调整。
- 搜索与常用筛选靠左，视图切换靠右。容器变窄时折叠次要筛选和视图入口，触发器保留可访问名称。宽表优先将次要信息收进主列，并提供局部横向滚动。
- 工具栏和分页保持稳定。窄屏重排长表单和详情，底部操作区域考虑安全区并为正文留足滚动空间。以 320、390、768、1366 和 1920 px 为代表尺寸验收。

## Elevation & Depth

静态内容优先使用实色面和 1 px 分隔。普通可交互卡片使用轻阴影，临时浮层提高深度。

| 用途 | 阴影 |
| --- | --- |
| 控件与轻反馈 | `0 1px 2px rgb(25 40 65 / 0.04), 0 1px 1px rgb(25 40 65 / 0.03)` |
| 菜单和浮层 | `0 8px 28px rgb(25 40 65 / 0.1)` |
| 对话框与抽屉 | `0 24px 64px rgb(25 40 65 / 0.18)` |

模糊集中用于半透明顶栏和 Drawer 遮罩。常规 Dialog 使用轻遮罩，正文原位淡入。

## Shapes

标准控件圆角 10 px，行与组合控件常用 8–12 px，主面板使用 16 px。Dialog 在窄屏使用 20 px、宽屏 24 px，浮动 Drawer 使用 24 px 圆角和 8 px 外沿留白。标准控件高度 40 px，密集上下文可用 36 或 32 px，触屏主操作至少 44 px。

## Motion & Micro-interaction

- 按压约 90 ms，颜色反馈约 150 ms，可点击卡片允许 2 px 轻抬升。行内悬停使用底色或描边，文字和图标保持原位。
- 路由切换由 Animate UI Page Transition 在工作区内交叉淡化，导航和顶栏留在原位。同一记录的列表标题与详情标题可通过唯一、稳定的记录标识接续；每次切换以一处有业务关联的共享元素为主。
- 子视图、搜索、筛选和分页沿用局部交互，结果区以最终尺寸呈现。滚动恢复在绘制前完成，常规 Dialog 只改变透明度。减少动态效果时使用短淡化；浏览器历史导航或缺少原生 View Transition 时可使用工作区的短淡入。
- Drawer 使用 Animate UI Base UI 的滑入曲线、吸附和跟手拖拽。应用节奏以库默认的 0.8 倍为参考，抽屉整体平移，面板内容与背景保持各自尺寸。
- 响应 `prefers-reduced-motion`，关闭非必要位移和持续动画，保留焦点、选中和状态反馈。

| 动效 | 时长与曲线 |
| --- | --- |
| 按压 | 90 ms |
| 颜色反馈 | 150 ms，`cubic-bezier(0.2, 0.75, 0.25, 1)` |
| 结果区和详情淡入 | 180 ms，同颜色反馈曲线 |
| 页面工作区换页 | 进入 220 ms，离开 140 ms，使用 Animate UI 进出场曲线 |
| 共享记录标题 | 280 ms，使用 Animate UI resize 曲线 |
| Dialog | 淡入 150 ms，同颜色反馈曲线；淡出 100 ms，`ease-out` |
| Drawer | 滑入 320 ms，`cubic-bezier(0.34, 1.2, 0.64, 1)`；滑出 128 ms，`cubic-bezier(0.4, 0, 1, 1)` |

## Components

| 场景 | 首选组件与规则 |
| --- | --- |
| 按钮与图标 | shadcn/ui Button 搭配 Lucide。主操作用蓝色实底，次要操作用描边，行内辅助操作用 Ghost。图标按钮有可访问名称。 |
| 输入与表单 | Input、Textarea、Select 和共享字段容器。使用可见标签和就地错误，填写时用细边框显示焦点，错误态保留红边及错误文字。按钮和选择器的键盘焦点使用 2 px 外环；指针选择关闭后可恢复焦点，外环随输入方式显示。 |
| 搜索与筛选 | 搜索和筛选需一起提交时，输入与选择先更新草稿，由「搜索」、搜索框 Enter 或「应用筛选」提交。结果、分页、导出和 URL 读取同一份已应用条件。局部列表可使用即时过滤。 |
| 列表与表格 | 逐条阅读用 Item 或选择列表，横向比较用语义 Table。表格标准行至少 44 px。主入口和行内动作分别可聚焦，整行共享选中底色和边界，宽表保留键盘滚动。 |
| Popover / DropdownMenu | 用于依附触发器的局部选择和短操作，使用 Portal、边缘避让和明确的关闭行为。 |
| Dialog / AlertDialog | Dialog 承载需要集中注意的表单和编辑。长内容独立滚动，主要动作固定在页脚。危险或不可逆操作使用 AlertDialog，说明操作对象和后果。 |
| Drawer | 从列表、看板、时间轴或画布快速查阅一条记录。桌面优先右侧浮层，宽度 384 px；窄屏可用底部抽屉。使用吸附档位时，同时提供拖拽和显式展开按钮。遮罩约 30% 黑色与 8 px 模糊。完整详情有独立入口，关闭后恢复焦点与滚动位置。React 使用 Animate UI 的 Base UI Drawer。 |
| Sheet | 用于边缘导航等通用面板，例如窄屏主导航。 |
| Tabs / 视图切换 | Tabs 切换同级分区，分段控件切换同一数据的呈现方式。需分享或刷新保留的视图可写入 URL。 |
| 状态与反馈 | 徽标附短状态词。一次性结果使用 Sonner Toast，持续限制和错误使用内联 Alert。空、错、无权限各给出对应恢复动作。 |
| 专用组件 | 时间尺度、层级结构可选 ReUI Gantt、Tree 或 Timeline。Magic UI 与 Motion for React 用于有操作含义的反馈，沿用相同的 token、时序和减少动态效果规则。 |

React 抽屉入口为 `@animate-ui/react/primitives/base-ui/drawer`。 [Animate UI Base UI Drawer](https://animate-ui.com/docs/primitives/base-ui/drawer)

初始进入页面时保持自然焦点，提供「跳到主要内容」。应用内换页可将焦点交给新标题。模态层有明确名称、可键盘触达的关闭按钮和 Escape 行为，关闭后把焦点还给触发项。应用路由避免覆盖当前编辑或弹层中的焦点。

## Do's and Don'ts

### Do

- **Do** 先复用主题 token 和共享组件，再组合业务页面。
- **Do** 在窄屏、键盘和减少动态效果模式下验证主要流程。
- **Do** 让每个状态都有清楚的文字、图标或语义反馈。

### Don't

- **Don't** 为单个页面另造一套主色、控件、圆角或动效。
- **Don't** 在视图切换时缩放结果区或移动正在输入的文字。
- **Don't** 将业务字段、路由、权限和验收清单写成跨项目视觉规范。
