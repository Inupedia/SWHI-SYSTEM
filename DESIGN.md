---
version: "2.0"
name: "InupediaOS · macOS 26 (Tahoe / Liquid Glass) 统一应用设计规范"
description: "全系统及独立业务应用必须遵循的 macOS 26 外壳、材质、排版、缩放、控件与交互规范"
reference_os: "macOS 26 (Tahoe · Liquid Glass)"
shared_package: "@swhi/system-ui"
---

# InupediaOS · macOS 26 统一应用设计规范（DESIGN.md）

> **核心原则**：所有运行在 InupediaOS 内的应用（系统内置应用、S01 生产项目管理、文件资源及未来所有独立开发者应用）**必须共享同一套 macOS 26 外壳组件、材质系统、字体缩放体系与基础控件库**（全部集中托管在 `@swhi/system-ui`），任何应用不得各自安装第三方 UI 库或另造窗口外壳。

---

## 1. 架构铁律：唯一 UI 依赖层（`@swhi/system-ui`）

- **全量依赖托管**：shadcn/ui、Radix UI、Animate UI（`@animate-ui/react`）、Base UI（`@base-ui/react`）、Magic UI、ReUI、Motion、Sonner、Lucide Icons、Date-fns、Headless Tree 与 Tailwind v4 主题全部由 `@swhi/system-ui` 统一安装与导出。
- **业务 App 零重复安装**：`apps/system`、`apps/production-management`、`apps/files` 及未来新应用仅需依赖 `@swhi/system-ui`，仅在各自包内编写**业务定制组件**。
- **一处修改、全系统生效**：调整 `@swhi/system-ui` 中的任何 Token、圆角、控件或 `<AppShell>`，所有应用自动同步升级。

---

## 2. macOS 26 Liquid Glass 材质与窗口外壳契约（强制使用 `<AppShell>`）

所有业务应用必须以 `@swhi/system-ui` 导出的 **`<AppShell>`** 作为最外层窗口骨架，确保跨应用几何、留白、毛玻璃模糊与滚动条体验 100% 一致：

| 区域 | 规范尺寸与材质 | 强制组件 / 类名 |
|---|---|---|
| **左侧导览栏（Sidebar）** | 展开 `240px`（`w-60`）/ 折叠 `64px`（`w-16`），窄屏 `<1024px` 自动切换为左侧 `<Sheet>` 抽屉；macOS 26 Liquid Glass 半透明毛玻璃 `backdrop-blur(28px) saturate(165%)` | `<AppShell>` + `.macos-sidebar-glass` |
| **侧栏品牌头** | 固定 `56px`（`h-14`），`size-9` 主题色圆角图标 + `text-body font-semibold` 应用名 + `text-supporting` 副标题（禁止塞入状态徽标导致截断） | `<AppShell appTitle appSubtitle appIcon>` |
| **侧栏导航项** | 统一 `40px` 高度（`min-h-10`），`text-body`（`15px`）字号，内置弹簧 `layoutId` 激活底板动画；折叠态自动显示右侧 `<Tooltip>` | `<AppShellNavGroup>` + `<AppShellNavItem>` |
| **左下角用户身份栏** | 固定底栏 `border-t border-sidebar-border p-2.5`，`size-9` 圆形头像 + `text-control font-semibold` 用户名 + `text-supporting` 登录名与「系统统一授权」 | `<AppShellIdentityFooter>`（`<AppShell>` 自动内置） |
| **顶部工具栏（Header）** | 固定 `56px`（`h-14`），macOS 26 毛玻璃 `.macos-header-glass`，左置折叠按钮（`PanelLeftClose`/`PanelLeftOpen`）+ `<Breadcrumb>`，右置统一绿色 `• SWHI 统一认证` 状态胶囊 | `<AppShell breadcrumb authBadge headerRight>` |
| **主舞台与滚动条** | 统一包裹在 S01 `<ScrollArea>` 中，自带顶/底边缘渐隐（`.app-scroll-fade`）与右侧细线滚动进度条（`.app-scroll-progress`），内容留白 `p-5 lg:p-7` | `<AppShell scrollStage={true}>` |
| **内容主卡片** | `#F2F4F7`（浅）/ `#12151D`（深）画布上承载实色圆角 `16px` 工作面板（`rounded-2xl border border-border bg-card shadow-soft`） | `.surface-frame` |
| **减弱透明度降级** | 响应系统设置 `accessibility.reduceTransparency`，`html[data-reduce-transparency="true"]` 自动退回高对比实色面 | `applySystemAppearance()` |

---

## 3. 系统级字体缩放与统一排印体系（System 统一控制）

字体大小严禁在各业务 App 内自行写死或偏移，统一由 **InupediaOS 系统设置（外观 → 全局字体大小）** 与 **控制中心** 调节，并通过 `@swhi/system-sdk` 实时下发至所有已打开的业务应用：

| 系统档位（`fontScale`） | `html` 根字号 | 适用场景 |
|---|---|---|
| `compact`（紧凑） | `14.5px` | 高信息密度大表 / 宽屏多窗口并排 |
| `default`（标准 · 默认） | `16px` | macOS 26 标准桌面工作台体验 |
| `large`（大号） | `17.5px` | 演示大屏或高可读性阅读 |

### 统一字阶与等比缩放（全部使用 `rem` Token）

| 语义类名 | 基准尺寸（标准档） | 使用场景 |
|---|---|---|
| `text-page-title` | `1.625rem`（`26px`） | 页面主标题（`<h1>`，位于 `surface-frame` 上方） |
| `text-detail-title` | `1.125rem`（`18px`） | 详情抽屉与对话框标题 |
| `text-section-title` | `1rem`（`16px`） | 分区标题与 Quick Look 顶栏标题 |
| `text-body` | `0.9375rem`（`15px`） | 正文与侧边栏导航项 |
| `text-control` | `0.875rem`（`14px`） | 按钮、输入框、下拉选择器、标签页、表格正文 |
| `text-supporting` | `0.75rem`（`12px`） | 辅助说明、表头、状态徽标、底栏统计 |

> **铁律**：禁止在业务 App 中随意使用 `text-[10px]`、`text-[11px]`、`text-xs` 缩小核心文字或按钮，必须使用上述语义字阶，确保所有 App 与系统壳字体大小完全一致并随系统档位等比缩放。数字、容量、金额与时间强制启用 `tabular-nums`（`.tabular`）。

---

## 4. 统一控件、列表高度与圆角规范

| 维度 | 标准值 | 规则说明 |
|---|---|---|
| **标准控件高度** | `2.5rem`（`40px`，`--control-height`） | `Input`、`InputGroup`、`SelectTrigger`、主 `Button` 统一 40px；密集工具栏次按钮可用 `size="sm"`（`36px`） |
| **列表与表格行高** | `2.75rem`（`44px`，`h-11`） | 所有 `<TableRow>` 与选择列表行统一 44px；表头 `40px`（`h-10`）粘性毛玻璃 |
| **侧栏导航行高** | `2.5rem`（`40px`，`min-h-10`） | 所有 `<AppShellNavItem>` 统一 40px |
| **选择器与右键菜单** | 禁止原生 `<select>` 与手工 `div` 菜单 | 强制使用 `@swhi/system-ui` 的 `@animate-ui/react` `<Select>` 与 `<ContextMenu>`（内置 `ScrollArea` 与弹簧进出场） |
| **圆角阶梯** | `10px` 控件 / `12px` 弹层 / `16px` 主面板 / `20–24px` 对话框 | 严禁任意混用圆角 |
| **微动效** | `app-press`（90ms）、`app-press-row`、`app-lift`（2px 抬升）、`AnimateUI tempo={0.8}` | 全系统统一遵循 `prefers-reduced-motion` 与系统「减弱动态效果」开关 |

---

## 5. 新应用 / 独立开发者接入模板（3 步零偏差）

1. **`package.json`**：仅依赖 `"@swhi/system-ui": "workspace:*"`、`"react"`、`"react-dom"`（开发依赖 `@tailwindcss/vite`、`tailwindcss`），不单独安装任何 UI 组件库。
2. **`src/index.css`**：首行引入 `@import "@swhi/system-ui/theme.css";`（无需 `tailwind.config.ts` / `postcss.config.js`）。
3. **`src/main.tsx` & `src/App.tsx`**：
   - 根节点使用 `<SystemUIProvider>` 包裹；
   - SDK 握手后调用 `applySystemAppearance(await client.theme.get())` 并订阅 `client.theme.subscribe(applySystemAppearance)`；
   - 应用外框直接使用 `<AppShell>` + `<AppShellNavGroup>` + `<AppShellNavItem>` + `.surface-frame` + `@swhi/system-ui` 控件。
