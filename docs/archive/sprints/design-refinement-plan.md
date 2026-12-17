# 平台设计系统收敛 · 实施计划（UI/UX Refinement）

> 依据：2026-12 SWHI-SYSTEM UI/UX Refinement 方案（Phase 1–4）。目标不是改版，而是在现有 macOS 26 外壳与 Theme Engine 之上做一次平台级收敛：唯一组件入口、统一交互语言、业务体验一致、可回归的质量门禁。

## 不可变更的架构前提

- `@swhi/system-ui` 是第一方应用唯一的 UI 实现入口；Radix / Animate UI / Base UI / Magic UI / Motion / Sonner / Lucide 只作为其内部依赖。
- 业务 App 只做页面编排与业务逻辑，不新建平台控件、不复制组件、不直接引入第三方 UI 库、不重定义全局主题色。
- System Core 负责窗口生命周期、Z 序与焦点；Theme Engine 负责 Token 与材质；视觉统一不等于把业务逻辑搬进组件库。

## Phase 1 · Foundations（最高优先级）

| 项目 | 交付 |
|---|---|
| 唯一组件入口 | ESLint `no-restricted-imports` + `check:boundaries` 禁止第一方应用直接依赖 Radix/Animate/Base/Motion/Lucide/Sonner 与跨包深路径 |
| Token 覆盖 | `--swhi-shell-widget-*` 接入 Theme Engine；`status.*` / `domain.*` 不随强调色变化；新增 `text-display` / `text-caption` |
| 材质分工 | Liquid Glass / Frosted / Solid 三态；系统浮层用玻璃，表格、表单、业务面板用实色 |
| 外观设置 | 推荐预设卡片（完整桌面预览）+ 自定义分组（颜色模式、材质、壁纸、强调色、排印、辅助功能）+ 三场景实时预览 + 自定义状态与恢复预设 |
| 规范同步 | `DESIGN.md` v2.3、`docs/design/design-system.md`、新增 `docs/design/component-api.md` |

## Phase 2 · System Shell

| 区域 | 交付 |
|---|---|
| Menubar | 左右分区、时钟与通知独立点击区、未开放 AI 入口显式标注、Popover 统一 |
| Dock | 统一尺寸 / Tooltip / 运行态；右键菜单改用共享 ContextMenu；`aria-controls` 与 `aria-expanded` 完整 |
| Launchpad | 固定 / 常用 / 最近使用 / 分类分区、搜索、空状态、分页 |
| Window | `WindowTitlebar` / `WindowControls` / `WindowResizeHandles` 收敛到 system-ui；Z 序 Token 化；脏关闭确认；焦点恢复 |
| Spotlight | Provider 注册协议（apps / commands / files / projects / knowledge / people），不读 App 内部 Store |
| 焦点管理 | `containTabKey` + `useModalFocusTrap` + `useShellPanelFocus`；关闭后焦点回到 opener |

## Phase 3 · Application Experience

| 区域 | 交付 |
|---|---|
| Files | 页面操作 / 浏览工具 / 选中项操作三层分离；Inspector 增加访问权限；Breadcrumb、传输、空状态统一 |
| Production | 统一 PageHeader / WorkspaceToolbar / DataTable / FilterPanel / RecordDrawer；表格键盘滚动覆盖全部列表与树 |
| 领域组件 | `ProjectStatus`、`ProjectPhase`、`TaskProgress`、`ApprovalTimeline`、`EngineeringAlert`、`GisLegend`、`ObjectStatus` |
| 组件治理 | 新组件必须具备 API、深浅色、三材质、响应式、键盘焦点、统一动效、完整状态、文档与测试；`check:design` 静态门禁 |

## Phase 4 · Quality Assurance

| 项目 | 交付 |
|---|---|
| 视觉回归 | `tests/e2e/visual.e2e.spec.ts`：主题 × 材质 × 排印 × 高对比度矩阵，覆盖桌面、启动台、Spotlight、控制中心、设置（三预览场景）与业务窗口 |
| 无障碍与键盘 | `tests/e2e/design-system.e2e.spec.ts`：可访问名称、点击区、对话框语义、Tab 焦点陷阱、焦点恢复、键盘主题切换 |
| 响应式 | 1024 / 1280 / 1440 / 1920 无横向溢出；紧凑视口下设置窗口贴合工作区 |
| 性能 | 两业务窗口 + 设置 + 控制中心：窗口开启时延、长任务预算、大尺寸毛玻璃层数量上限 |
| CI | `pnpm check:design` 加入 CI；`pnpm test:e2e` 覆盖新增两套用例 |

## 明确不做

不推翻 System Core、App Registry 与 Theme Engine；不改变业务数据模型；不引入第二套 UI 库；不为视觉效果增加无意义动画；不以组件数量作为完成标准。
