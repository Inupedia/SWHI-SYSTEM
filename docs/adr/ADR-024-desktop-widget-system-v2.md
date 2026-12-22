# ADR-024：桌面小组件体系重构（三尺寸规范、二维网格引擎、解耦缓存与 Widget SDK）

- **状态**：已采纳
- **日期**：2026-12-18
- **取代**：[ADR-009](ADR-009-widgets-notifications-and-ai-boundary.md)（Widget V1 布局部分）、[ADR-012](ADR-012-widget-registry-and-todo-provider-boundary.md)（Widget 拉取部分）

## 背景

在 Phase 1.1（ADR-012）建立起受控后端 Provider 与动态 Widget 目录的基础上，原桌面小组件实现存在五项结构性短板：

1. **三尺寸未落地**：协议虽定义了 `sm / md / lg`，但布局层和组件库将 `lg` 与 `md` 等同为 `2×1`，且渲染器未感知实例 `size`，无法区分信息密度。
2. **一维排序模型与双轨坐标计算**：桌面持久化依赖一维 `order` 数组，渲染走 CSS Grid + Flex Wrap，拖拽命中走另一套 `computeLogicalSlots()` + 卡片平均高度估算；拖拽时触发全局重排、无法保留桌面空白区域，且 `pointercancel` 错误走提交路径。
3. **数据生命周期与组件挂载耦合**：拖拽期间原卡片卸载并新建浮层渲染，导致 `ProviderBackedWidgetView` 重复挂载、重复请求数据与闪烁。
4. **缺少业务开发者 Widget SDK**：`packages/system-sdk` 无声明式 Widget API，业务模板受限于 `metric / list / timeline` 三种，且不支持多实例配置。
5. **组件库缺少尺寸预览与分类**：Gallery Drawer 仅按 `defaultSize` 添加，不支持小/中/大尺寸实时预览、分类筛选与多实例管理。

## 决策

### 1. 统一三尺寸与网格公式（`@swhi/system-contracts`）

- 网格基元固定为 `WIDGET_GRID_CELL_SIZE = 164`、`WIDGET_GRID_GAP = 16`。
- 统一三尺寸占格：`sm` (`1×1`, `164×164`)、`md` (`2×1`, `344×164`)、`lg` (`2×2`, `344×344`)。
- 统一像素公式：`width = columns * cellSize + (columns - 1) * gap`、`height = rows * cellSize + (rows - 1) * gap`。
- 协议层强制校验 `allowedSizes.includes(defaultSize)`，运行时使用 `resolveWidgetSize()` 兜底。

### 2. 无头二维网格布局引擎（`@swhi/system-core/widgets`）

- `WidgetLayoutItemSchema` 新增可选 `position: { x, y }`，同时保留向后兼容的 `order` 字段；历史无 `position` 数据由 `normalizeWidgetLayout()` 无损迁移至不重叠的二维坐标，保留用户有意留出的空白桌面区域。
- 桌面渲染与拖拽命中严格共享同一套 `gridPositionToPixelRect()` / `pointToWidgetGridPosition()` 单一真源坐标计算，废弃平均高度估算与 CSS Flex Wrap 双轨换算。
- 碰撞化解（`resolveWidgetPlacement()`）采用最小扰动原则：落入空位时其余组件零位移；发生碰撞时仅将重叠组件移至最近可用格，非碰撞组件原地不动。
- 拖拽生命周期严格区分：`pointerup` 一次性提交；`pointercancel`、`Escape` 与 `window blur` 均回滚原布局且绝不提交。

### 3. 解耦数据缓存与多实例配置（`apps/system` + `platform-api`）

- 引入 `WidgetDataCacheStore` 按 `(sessionEpoch, widgetId, normalizedConfig)` 独立缓存与引用计数轮询，与 React 组件挂载解耦；拖拽浮层与尺寸切换直接复用内存快照，零重复请求、零闪烁；会话切换或锁屏立即全量清空并中止在途请求。
- `GET /api/v1/me/widgets/:widgetId/data` 支持受控 `config` 查询参数（扁平安全 KV 校验），经 `remote-providers` 转发给业务 Provider；扩展 `collectWidgetActions()` 对全部 8 种标准数据类型强制执行非系统组件的跨 `appId` 动作伪造校验。

### 4. Widget SDK 与三场景真实接入（`@swhi/system-sdk/widgets` + `@swhi/system-ui/widgets`）

- 扩展标准模板为 `metric / list / timeline / progress / chart / calendar / file-list / activity / quick-actions`（以及系统内置 `clock`），全部渲染器沉淀至 `@swhi/system-ui/widgets` 并按 `sm / md / lg` 及 `views` 密度配置差异化渲染。
- 提供 `@swhi/system-sdk/widgets` 的 `defineWidget()` 与 `defineAppWidgets()`，支持 `supportedSizes`、`views`、`allowMultiple`、`configFields`。
- 第一阶段保持受控 Standard Widget 安全边界（自定义隔离渲染 W08 留待后续阶段），并落地三类真实场景：
  1. 系统日历（`system.calendar`）：`sm` 今日卡片 / `md` 本周七日条 / `lg` 完整月历。
  2. Files 最近文件（`files.workspace.recent` + `file-api` `/api/v1/internal/providers/widget-recent-files`）：三尺寸信息密度 + 空间/文件深链跳转。
  3. 生产项目管理项目进度（`production.management.project-progress` + `production-api` `/api/v1/internal/providers/widget-project-progress`）：多实例单项目监控 + 严格项目权限隔离（fail-closed）+ 专业进度与里程碑。
