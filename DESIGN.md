---
version: "2.1"
name: "InupediaOS · macOS 26 (Tahoe / Liquid Glass) 统一应用设计规范"
description: "全系统（含 apps/system 自身与所有独立业务应用）必须遵循的 macOS 26 外壳、Liquid Glass 材质、MagicUI ProgressiveBlur、排印缩放、控件高度、克制文案与节日皮肤架构规范"
reference_os: "macOS 26 (Tahoe · Liquid Glass)"
shared_package: "@swhi/system-ui"
---

# InupediaOS · macOS 26 统一应用设计规范（DESIGN.md）

> **核心原则**：所有运行在 InupediaOS 内的界面——**包括 `apps/system` 自身（系统设置、控制中心、通知中心、窗口铬条）以及 S01 生产项目管理、文件资源与未来全部独立业务应用**——必须共享同一套 macOS 26 外壳、材质体系、排印缩放、基础控件与皮肤契约（集中托管在 `@swhi/system-ui`）。任何应用不得各自安装第三方 UI 库、手写原生控件替代品或另造外壳。

---

## 1. 架构铁律：唯一 UI 依赖层（`@swhi/system-ui`）

- **全量依赖托管**：shadcn/ui、Radix UI、Animate UI（`@animate-ui/react`）、Base UI（`@base-ui/react`）、Magic UI（含 `ProgressiveBlur`）、ReUI、Motion、Sonner、Lucide Icons、Date-fns、Headless Tree 与 Tailwind v4 主题全部由 `@swhi/system-ui` 统一安装与源码导出。
- **应用零重复安装**：`apps/system`、`apps/production-management`、`apps/files` 及未来新应用仅依赖 `@swhi/system-ui`，只在各自包内编写**业务定制组件**。
- **`cn()` 自定义 Token 保护**：[cn.ts](packages/system-ui/src/lib/cn.ts) 必须通过 `extendTailwindMerge` 显式注册全部自定义 `@theme` 字号类（`page-title` / `detail-title` / `section-title` / `body` / `control` / `supporting` / `metric`）与阴影类（`soft` / `card` / `float` / `modal`），禁止退回裸 `twMerge`，避免与颜色类组合时静默剥离字号或颜色（已由 [consistency.test.ts](packages/system-ui/src/__tests__/consistency.test.ts) 自动化锁死）。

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
| `text-page-title` | `1.625rem`（`26px`） | 页面主标题 `<h1>` |
| `text-detail-title` | `1.125rem`（`18px`） | 对话框、抽屉、关于卡片标题 |
| `text-section-title` | `1rem`（`16px`） | 分组标题（含 `SettingsGroup`）与预览顶栏 |
| `text-body` | `0.9375rem`（`15px`） | 正文与侧栏品牌名 |
| `text-control` | `0.875rem`（`14px`） | 按钮、输入框、选择器、标签页、侧栏导航项、设置项标签、表格正文 |
| `text-supporting` | `0.75rem`（`12px`） | 窗口标题、表头、状态胶囊、面包屑、计数与时间戳 |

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

## 6. 节日与主题皮肤架构（零代码跨应用适配）

为支持节假日一键推送皮肤且**无需任何独立业务应用改代码或重新发布**，皮肤系统严格分层为「外壳 + 背景 + 点缀色」：

1. **状态与同步契约**：
   - `UserPreferencesSchema` 与 `SdkThemePayloadSchema` 统一携带 `skinId`（内置 `default`、`spring-festival`、`mid-autumn`、`dragon-boat`、`national-day`、`new-year`）及面向未来服务端推送的可选 `skinTokens`。
   - `EmbeddedAppHost` 在 `theme.get` 与 `theme.changed` 中向所有独立 Origin iframe 实时广播；应用端只需调用 `applySystemAppearance(theme)` 即可自动写入 `html[data-skin]` 与清洗后的 CSS 变量。
2. **仅变更外壳与背景（严禁破坏业务可读性）**：
   - **桌面与锁屏**：`WallpaperLayer` 接收 `skinId`，自动平滑交叉淡入节日原创矢量背景；切回 `default` 恢复个人壁纸。
   - **外壳层**：`WindowFrame` 顶边 2px `.swhi-window-skin-hairline` 流光边线、桌面 MenuBar / Dock 玻璃底色、应用 `.macos-sidebar-glass` 角落柔光（`--skin-sidebar-glow`）与 `.macos-header-glass` 微光（`--skin-header-sheen`）、主点缀色 `--primary` / `--accent` / `--sidebar-accent`（深浅模式均须满足 WCAG AA ≥ 4.5:1 对比度）。
   - **业务内容保护**：数据面板底色 `--card`、正文 `--foreground` / `--muted-foreground`、成功/警告/危险语义色保持稳定不变。
3. **未来服务端推送安全边界**：
   - 仅允许覆写 [skins.ts](packages/system-ui/src/lib/skins.ts) 中 `SAFE_SKIN_CSS_VARS` 白名单内的变量，所有色值经 `sanitizeSkinTokens()` 正则校验，阻断 `url()` 等 CSS 注入风险。

---

## 7. 新应用 / 独立开发者接入模板（3 步零偏差）

1. **`package.json`**：仅依赖 `"@swhi/system-ui": "workspace:*"`、`"react"`、`"react-dom"`（开发依赖 `@tailwindcss/vite`、`tailwindcss`），不单独安装任何第三方 UI 库。
2. **`src/index.css`**：首行引入 `@import "@swhi/system-ui/theme.css";`。
3. **`src/main.tsx` & `src/App.tsx`**：
   - 根节点包裹 `<SystemUIProvider>`；
   - SDK 握手后执行 `applySystemAppearance(await client.theme.get())` 并订阅 `client.theme.subscribe(applySystemAppearance)`（自动获得深浅色、字体缩放、减弱动态、降透与全部节日皮肤）；
   - 应用外框使用 `<AppShell>` + `<AppShellNavGroup>` + `<AppShellNavItem>` + `.surface-frame` + `@swhi/system-ui` 控件，并严格遵循本规范第 3–5 节的字阶、高度与精简文案原则。
