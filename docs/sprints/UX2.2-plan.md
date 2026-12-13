# UX2.2 · UI/UX 细节修复计划

- **日期**：2026-12-13
- **基线**：`a500be3`（UX 2.1）
- **来源**：代码级 UI/UX 审查（用户反馈 3 项 + 审查补充项），已获用户批准
- **关联**：[ADR-021](../adr/ADR-021-system-motion-and-desktop-ux-2.md) · [UX2.2 验收](UX2.2-validation.md)

## 批次 1 · 最小化“未到图标先出白边”（P0）

| 根因 | 修复 |
|---|---|
| 飞行时祖先 `opacity < 1` 成为 Backdrop Root，`backdrop-filter` 失效，窗口退化为浅色平板 | `useWindowMotion` 导出 `transition: 'minimize' \| 'restore' \| null`；section 标记 `data-window-transition`，CSS 在飞行期改用“窗口色叠加 `--background`”的不透明材质并关闭模糊 |
| `border` 与 `--swhi-window-shadow` 内的 `0 0 0 1px` 叠成 2px 浅色边 | 去掉阴影 token 中的 1px 环，仅保留 `border`；飞行期 `windowSurfaceStyle(focused, { transition, effect })` 把 border 置透明、阴影换成柔和投影（Genie 为 none） |
| Genie 只裁剪内容层，矩形边框/阴影残留 | `clip-path` 移到 Layer 3（section），边框与内容一起被曲线裁剪 |
| 透明度过早下降（25% 进度已 0.96） | Scale：`[1,1,1,0.6,0]@[0,.5,.75,.92,1]`；Genie：`[1,1,1,0.55,0]` |
| 最大化态最小化首帧外扩 6px | 最小化且 `restoreMode === 'maximized'` 时保留 `p-1.5` |

## 批次 2 · 分段控件统一 + 控制中心（P0）

- `primitives/SegmentedControl` 成为唯一分段控件：`radiogroup` + 漫游焦点 + 始终可见的轨道边框；新增 `size: 'sm' | 'md'`、`fullWidth`。
- `patterns/SegmentedControl` 改为该原语的适配层（API 不变）。
- 系统内 7 处“无面板的 Tabs”全部替换：控制中心（外观主题、字体大小）、系统设置（颜色模式、窗口材质、字体大小、程序坞位置、最小化效果）、外观预览场景。
- 控制中心：壁纸选中改用 `outline`（不再画不透明 ring-offset 光晕）；“降低透明度”不再覆盖用户选的材质；“自动隐藏程序坞”补图标；面板随窗口 `resize` 重新定位。
- `check:design` 新增门禁：`apps/system` 禁止 `TabsList` 无 `TabsContent`。

## 批次 3 · 空状态（P0）

> [!IMPORTANT]
> 第一版只把空状态从底部挿到顶部（320px 小卡片），用户指出仍不对——主结果区为空时，空状态应**平铺整个结果区**，而且同类问题存在于文件应用等多处。第二版改为系统级方案。

- `Empty` 新增 `fill`：空状态即主内容区时去掉虚线卡片，撑满整个区域并居中内容；`SelectionListEmpty` 永远按此方式渲染。
- `theme.css`：当 ScrollArea 内容（及一层包裹）含 `[data-empty-fill]` 时，内容盒拉伸到视口高度并变为纵向 flex。
- 举一反三覆盖：全部项目（三种视图）、立项申请、任务执行、工作台（待办/计划节点/最近访问）、策划、进度（3 处）、系统管理（2 处）、项目空间任务、负荷核对、个人工时、文件应用（企业目录 + 本地目录）、应用工厂我的应用。
- `Projects.tsx`：三种空态统一为一个 `emptyState`；0 条时隐藏分页；`Empty` 去业务化默认文案，新增 `variant` 图标。
- 文件应用视图切换（列表/图标/分栏）的 Tabs 误用一并改为 `SegmentedControl`。
- `check:design`：主结果区必须 `<Empty fill>`；“Tabs 无面板”门禁扩展到全部应用。

## 批次 4 · 其他（P1）

- Dock：缓存几何在位置/图标尺寸变化、`ResizeObserver`、自动隐藏动画结束时失效；弹跳改为每应用独立计时，窗口 `loading` 期间持续弹跳直至就绪。
- `transition-all` 清零（system 壳层 + system-ui ui/primitives），`check:design` 新增门禁。
- 应用启动：两段加载合并为同一个带应用图标的启动画面（同 key 同位置，图标不重挂载），150ms 延迟淡入，不透明窗口色背景。
- Mission Control 悬停：去掉 `ring-4 ring-primary`，改为 1.03 轻微放大 + 2px 半透明白边。

## 未纳入本轮

- 窗口打开从 Dock 图标方向展开（需区分“新启动”与“会话恢复”的窗口，避免刷新后全部窗口从 Dock 飞出）——留待后续。
