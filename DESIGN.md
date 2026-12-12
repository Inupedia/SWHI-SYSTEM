---
version: "2.3"
name: "InupediaOS · macOS 26 (Tahoe / Liquid Glass) 统一应用设计规范"
description: "全系统（含 apps/system 自身与所有独立业务应用）遵循的 macOS 26 外壳、Liquid Glass 材质、MagicUI ProgressiveBlur、排印缩放、控件高度、克制文案与解耦式 Theme System v1 架构规范"
reference_os: "macOS 26 (Tahoe · Liquid Glass)"
shared_package: "@swhi/system-ui"
---

# InupediaOS · macOS 26 统一应用设计规范（DESIGN.md）

> **核心原则**：所有运行在 InupediaOS 内的界面——**包括 `apps/system` 自身（系统设置、控制中心、通知中心、窗口铬条）以及 S01 生产项目管理、文件资源与未来全部独立业务应用**——必须共享同一套 macOS 26 外壳、材质体系、排印缩放、基础控件与皮肤契约（集中托管在 `@swhi/system-ui`）。任何应用不得各自安装第三方 UI 库、手写原生控件替代品或另造外壳。

---

## 1. 架构铁律：唯一 UI 依赖层（`@swhi/system-ui`）

- **全量依赖托管**：shadcn/ui、Radix UI、Animate UI（`@animate-ui/react`）、Base UI（`@base-ui/react`）、Magic UI（含 `ProgressiveBlur`）、ReUI、Motion、Sonner、Lucide Icons、Date-fns、Headless Tree 与 Tailwind v4 主题全部由 `@swhi/system-ui` 统一安装与源码导出。
- **应用零重复安装**：`apps/system`、`apps/production-management`、`apps/files`、`apps/app-factory` 及未来新应用仅依赖 `@swhi/system-ui` 与统一的 `<SystemUIProvider>` / `notify.*` 反馈入口，只在各自包内编写**业务定制组件**。
- **`cn()` 自定义 Token 保护**：[cn.ts](packages/system-ui/src/lib/cn.ts) 必须通过 `extendTailwindMerge` 显式注册全部自定义 `@theme` 字号类（`display` / `page-title` / `detail-title` / `section-title` / `body` / `control` / `supporting` / `caption` / `metric`）与阴影类（`soft` / `card` / `float` / `modal`），禁止退回裸 `twMerge`，避免与颜色类组合时静默剥离字号或颜色（已由 [consistency.test.ts](packages/system-ui/src/__tests__/consistency.test.ts) 自动化锁死）。
- **自动化约束**：`pnpm check:boundaries` 与 ESLint 禁止第一方应用直接依赖 Radix、Animate UI、Base UI、Lucide、Sonner、Motion，禁止应用内新建 `src/ui` 平台控件，禁止在应用样式中重定义全局主题色，并限制新增任意色值工具类。第三方 UI 只能由 `@swhi/system-ui` 封装后再导出。

---

## 2. macOS 26 Liquid Glass 材质与窗口外壳契约

### 2.1 窗口与宿主合成层级

| 层级 | 材质与模糊参数 | 规范说明 |
|---|---|---|
| **桌面窗口容器**（`WindowFrame` / `SettingsWindow`） | `.swhi-window-glass`：`backdrop-filter: blur(48px) saturate(190%)` | 承载桌面壁纸与背景窗口的柔和扩散；iframe 宿主保持 `bg-transparent` 与 `html[data-hosted="true"]` 透明合成 |
| **应用左侧导航栏**（`Sidebar` + `SidebarContent`） | `.macos-sidebar-glass`：`blur(32px) saturate(185%)` + **MagicUI `<ProgressiveBlur>`** | 展开 `240px`（`w-60`）/ 折叠 `64px`（`w-16`），窄屏 `<1024px` 切换左侧 `<Sheet>`；`SidebarContent` 内置顶部（`20px`）与底部（`32px`）渐进式滚动模糊 |
| **顶部浮动工具栏**（`header`） | `.macos-header-glass`：`blur(32px) saturate(185%)` | 固定 `56px`（`h-14`），在 `<AppShell scrollStage={true}>` 中浮动于 `<ScrollArea>` 之上（内容区 `pt-14`），滚动内容从顶栏下方自然虚化滑过 |
| **右侧主舞台画布** | `.macos-stage-surface`（宿主态 `92%` 浅 / `90%` 深半透） | 与左侧毛玻璃视觉连贯，同时保证前景 `.surface-frame` 实色卡片高对比可读 |
| **下拉与右键浮层**（`Select` / `DropdownMenu` / `ContextMenu` / `Popover`） | `.macos-popover-glass`：`blur(28px) saturate(185%)`，`rounded-xl shadow-float` | 所有浮层统一毛玻璃圆角与 `rounded-lg` 菜单项 |
| **减弱透明度降级** | `html[data-reduce-transparency="true"]` | 所有 `.swhi-*-glass`、`.macos-*-glass` 退回高对比实色面，`[data-slot="progressive-blur"]` 自动隐藏 |

> **LightningCSS / Vite 8 强制规则**：所有手写 CSS 规则中，**`-webkit-backdrop-filter` 必须写在标准 `backdrop-filter` 之前**，否则 Vite 8 / LightningCSS 压缩时会丢弃标准 `backdrop-filter` 导致 Chromium 模糊完全失效（已由单元测试锁死）。

### 2.3 材质分工与小组件 Token

玻璃只用于系统浮层，不作为业务内容的默认背景。

| 表面 | 材质 |
|---|---|
| Menubar、Dock、Popover、Dialog、窗口标题栏、桌面小组件 | Liquid Glass / Frosted，`solid` 与降低透明度时退回实色 |
| 数据表格、表单、文件列表、GIS 与业务信息面板 | 实色表面（`--background` / `--card`） |

桌面小组件必须读取 Theme Engine 的 `--swhi-shell-widget-bg`、`--swhi-shell-widget-border`、`--swhi-shell-widget-shadow`、`--swhi-shell-widget-blur`，不得在 `.swhi-widget-glass` 中写死颜色。`status.*` 与 `domain.*` 不随强调色或节日主题改变。

### 2.2 标准 `<AppShell>` 与跨应用统一元素

- **侧栏品牌头**：固定 `56px`（`h-14`），`size-9` 主题色圆角图标 + `text-body font-semibold` 应用名 + `text-supporting` 副标题。
- **侧栏导航项（`<AppShellNavItem>`）**：统一 `40px` 高度（`min-h-11 lg:min-h-10`），**`text-control`（`14px`）**，选中态 `font-semibold` + 弹簧 `layoutId` 底板（`motionTransitions.selection`），计数徽标统一圆角胶囊；`apps/system` 系统设置左侧栏同样强制复用 `<SidebarContent>` + `<AppShellNavItem>`。
- **顶栏状态徽标（`<AuthStatusBadge>`）**：统一 `h-7`（`28px`）、`text-supporting`（`12px`）、`font-medium` 绿色圆点胶囊，跨应用零差异。
- **左下角身份栏（`<AppShellIdentityFooter>`）**：固定底栏 `border-t border-sidebar-border p-2.5`，`size-9` 圆形头像 + `text-control font-semibold` 姓名 + `text-supporting` 账号与授权说明。
- **内容主面板（`.surface-frame`）**：`rounded-2xl border border-border bg-card shadow-soft`，主舞台留白 `p-5 lg:p-7`。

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

字重沿用 `font-medium` / `font-semibold`。中英文使用同一系统字体栈。数字、版本、容量与时间使用 `.tabular`。长文本使用截断，不缩小到语义字阶之外。工程表格的紧凑密度通过 `fontScale=compact` 实现，不另造字号。

> **铁律**：严禁在 `apps/system` 或任何业务 App 中使用 `text-[10px]`、`text-[11px]`、`text-xs`、`text-sm` 替代上述语义字阶。数字、版本、容量与时间统一启用 `.tabular`（`tabular-nums`）。

---

## 4. 统一控件、高度与圆角矩阵

| 控件类型 | 默认高度 | 紧凑 / 小号 | 强制组件（严禁手写原生替代） |
|---|---|---|---|
| **输入框 / 搜索组合框** | `40px`（`h-(--control-height)`） | `sm: 36px` / `xs: 32px` | `<Input>` / `<InputGroup>`（`bg-card rounded-[10px]`，`InputGroupInput` `h-full` 防溢出） |
| **下拉选择器** | `40px`（`h-(--control-height)`） | `sm: 36px` / `xs: 32px` | `<Select>`（`@animate-ui/react` + `.macos-popover-glass`） |
| **分段切换 / 标签页** | `40px`（`h-(--control-height)`） | `sm: 36px` | `<Tabs>` + `<TabsList>` + `<TabsTrigger>`（禁止手写 `div + button` 边框分段条） |
| **按钮** | `40px`（`h-(--control-height)`） | `sm: 36px` / `xs: 32px` | `<Button>`（含 `icon` / `icon-sm` / `icon-xs`） |
| **滑块 / 开关** | 标准轨道 | — | `<Slider>` / `<Switch>`（禁止使用原生 `<input type="range">`） |
| **滚动容器** | 自适应 | — | `<ScrollArea>`（禁止在主舞台与面板手写裸 `overflow-y-auto`） |
| **表格与列表行** | 行 `44px`（`h-11`）/ 表头 `40px`（`h-10`） | — | `<Table>`（表头 `text-supporting` `12px`，正文 `text-control` `14px`） |

---

## 5. 文案克制铁律（去教学化 · 少即是多）

成熟的桌面操作系统通过**清晰的控件标签、直观的视觉预览与即时反馈**让人一看即懂，严禁在界面中堆砌「教学说明」或「工程自白」：

- **禁止自明项副标题**：如「外观模式」下不写“支持浅色、深色或自动跟随操作系统外观”；「字体大小」下不写“统一缩放系统桌面与全部已打开业务应用的文字及列表高度”；「悬停放大 / 减弱动态效果 / 降低毛玻璃透明度」等布尔开关本身已表意清楚，不加解释段落。
- **禁止工程口号与技术实现自白**：界面中不出现“零第三方版权风险”、“不执行外部任意脚本”、“以平台后端数据库为准”、“通过 SDK 自动适配无需改业务代码”等面向开发者的架构宣传文案。
- **画廊卡片留白**：皮肤卡片仅展示「微缩外壳预览 + 节日徽标 + 色点 + 名称」；壁纸卡片仅展示「预览图 + 名称」，去除冗长诗意副标题。
- **保留真正有信息增量的状态**：仅保留实时数值（如 `56px`、`v12 · 已同步`）、错误恢复动作与必要的权限/覆盖提示（限单行简短句）。

---

## 6. 平台级主题系统架构（Theme Engine · DTCG Tokens · 跨框架 Adapter）

为支持未来接入 React、Vue/Element Plus、Ant Design、原生 HTML、ECharts 与水利 GIS 等多技术栈应用，且**新增主题无需改动任何业务 App 代码**，主题系统按「宿主单次解析 → SDK 协议分发 → 应用端适配器渲染」解耦：

1. **外观属性完全解耦**：
   - `themeId`（主题方案：经纬蓝 / 暖白宣纸 / 青山翠微 / 石墨中性 / 岁朝朱金 / 桂月清辉 / 端阳青竹 / 山河锦绣 / 岁启极光）、`theme`（浅色 / 深色 / 系统）、`accentColor` + `customAccentHex`（独立强调色）、`material`（`liquid-glass` / `frosted` / `solid`）、`wallpaperId`（10 套独立壁纸）、`fontScale`、`accessibility.highContrast` 各自独立组合；
   - 节日皮肤升级为 **Theme Preset（外观预设）**：一键设置推荐主题与推荐壁纸，之后单独更换壁纸或强调色互不覆写。
2. **DTCG 语义 Token 与权限分层（`@swhi/system-theme`）**：
   - 平台对外稳定接口为 `--swhi-*` CSS Custom Properties；`theme.css` 中的 `--primary`、`--background`、`--card`、`--sidebar` 等作为 shadcn/ui 底层适配映射；
   - 严格按 `ui.*`、`shell.*`、`status.*`、`domain.*` 分层：`status.*`（正常/预警/险情）与 `domain.*`（水文/防洪/GIS）受引擎保护，绝不被春节等主题或自定义强调色污染；所有内置主题与自定义强调色均自动校验 WCAG AA ≥ 4.5:1 对比度；
   - `sanitizeThemeTokens()` 白名单校验阻断 `url()`、`expression()` 等 CSS 注入风险。
3. **跨框架适配与按需降级（`@swhi/system-theme-adapters`）**：
   - 宿主 `WorkspaceController` 单次解析生成带单调 `revision` 的快照，`EmbeddedAppHost` 按 App Manifest `appearance.support`（`full` / `color` / `mode` / `none`）分发，不重挂载 iframe，不丢失未提交状态；
   - 应用端通过 `bindWorkspaceTheme(client, { adapter })` 选用 `shadcnAdapter()`、`elementPlusAdapter()`、`antDesignAdapter()`、`cssVarsAdapter()` 或 `customAdapter()`。

---

## 7. 组件进入 system-ui 的门槛

新组件在导出前需要同时具备：Props / Events / Slots API、浅色与深色、三种材质、窗口尺寸适配、键盘与焦点、统一动效、Default / Hover / Active / Disabled / Loading / Error、使用说明，以及组件测试。重要组件补视觉回归。业务状态色不得改用强调色表达。

## 8. 新应用 / 独立开发者接入模板（3 步零偏差）

1. **`package.json`**：SWHI 原生应用依赖 `"@swhi/system-ui": "workspace:*"`、`"react"`、`"@swhi/system-sdk"`、`"@swhi/system-theme-adapters"`；Vue / Ant Design / 原生 HTML 应用仅需依赖 `"@swhi/system-sdk"` 与 `"@swhi/system-theme-adapters"`。
2. **`src/index.css`**（shadcn/system-ui 应用）：首行引入 `@import "@swhi/system-ui/theme.css";`。
3. **SDK 主题绑定**：
   - 宿主态：`const dispose = bindWorkspaceTheme(client, { adapter: shadcnAdapter() })`（Vue 用 `elementPlusAdapter()`，Ant Design 用 `antDesignAdapter(...)`，GIS/ECharts 用 `customAdapter(...)`）；
   - 独立预览态：`bindStandaloneTheme({ adapter: shadcnAdapter() })`。

---

## 9. 验证基线与回归门禁

- **静态门禁**：`pnpm check:design` 校验 Token、领域组件、外壳契约、Files 工具栏分层、语义字号与纯文本渲染；`pnpm check:boundaries` 与 ESLint 约束第一方应用只能经 `@swhi/system-ui` 使用 UI。CI 同时运行两者。
- **质量门禁**：`pnpm test:quality` 覆盖可访问名称、点击区、对话框语义、Tab 焦点陷阱与焦点恢复、键盘切换主题、1024–1920 响应式无溢出，以及「两业务窗口 + 设置 + 控制中心」的窗口开启时延、长任务预算与大尺寸毛玻璃层上限。
- **视觉回归**：`pnpm test:visual` 按「主题 × 材质 × 排印 × 高对比度」矩阵截取桌面、启动台、Spotlight、控制中心、设置三预览场景与业务窗口。基线按操作系统与浏览器分目录存放于 `tests/e2e/__screenshots__/<platform>/<browser>/`；缺失平台基线时该平台跳过而不是误报失败，需先执行 `pnpm test:visual --update-snapshots` 生成基线。
- **截图稳定性**：截屏前固定系统时钟、关闭外壳动效（`reduceMotion`）、将指针移离程序坞并释放焦点，避免 Tooltip 与焦点环进入基线；焦点行为由质量门禁单独验证。
