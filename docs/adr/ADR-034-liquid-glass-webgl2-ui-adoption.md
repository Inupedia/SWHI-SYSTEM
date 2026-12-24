# ADR-034: 全面采用 bilalgursen/liquid-glass（WebGL2 光学引擎）与全局 40/48px 统一控件尺度

- **状态**：已采纳
- **日期**：2026-12-24
- **关联**：[ADR-033](ADR-033-theme-system-v3-dynamic-immersion-skins.md)、[`DESIGN.md`](../../DESIGN.md)、[`AGENTS.md`](../../AGENTS.md)、[`docs/design/component-api.md`](../design/component-api.md)

## 背景与问题

早期 `@swhi/system-ui` 与系统壳通过手写 CSS `backdrop-filter` 模拟液态玻璃，缺乏真实的折射、色散、焦散边缘高光与弹簧物理反馈；同时三档控件密度（`compact` 28/32/36px、`regular` 32/36/40px、`comfortable` 36/40/44px）叠加 `xs`/`sm`/`default` 三档局部尺寸，导致跨页面视觉标尺分散、维护成本高。

为避免闭门造车，决定全面采用 MIT 开源的 [`bilalgursen/liquid-glass`](https://github.com/bilalgursen/liquid-glass)（基于 WebGL2 实时折射着色器、物理阻尼弹簧与 `@ui-sdk/react` 状态机）作为全平台 Liquid Glass 视觉与交互底座。

## 决策

1. **上游零改写原样 Vendoring 与机械化防漂移门禁**
   - 通过 [`scripts/sync-liquid-glass.mjs`](../../scripts/sync-liquid-glass.mjs)（`pnpm liquid-glass:sync`）将上游 `src/components/ui`、`src/components/controls` 与 `src/lib` 共 44 个源文件原样同步至 `packages/system-ui/src/vendor/liquid-glass/`，并生成 `UPSTREAM.json` 记录上游 commit（`38ed8b9b`）、全部文件 SHA-256 摘要及 `@ui-sdk/core`、`@ui-sdk/react` 精确版本锁（`0.1.0-beta.13`）。
   - 新增 [`scripts/check-liquid-glass.mjs`](../../scripts/check-liquid-glass.mjs)（接入 `pnpm check:static`），每次提交前自动校验 44 个 vendor 文件字节级零篡改、`packages/system-ui/package.json` 的 `@ui-sdk/*` 精确锁定与同步状态；严禁手改 `packages/system-ui/src/vendor/liquid-glass/**` 或脱离上游单独升级 `@ui-sdk/*`。
   - 依赖边界门禁（`scripts/check-boundaries.mjs` 与 `eslint.config.js`）禁止任何业务应用直接引入 `@ui-sdk/*`，统一由 `@swhi/system-ui` 托管并在 [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md) 登记 MIT / Apache-2.0 版权声明。
   - 通过 `packages/system-ui/tsconfig.vendor.json` + `packages/system-ui/scripts/build-vendor-types.mjs` 单独为 vendor 输出类型声明并经 package subpath imports `#liquid-glass/*` 暴露，在零修改上游文件的前提下与全仓严格的 `noUncheckedIndexedAccess: true` 隔离。

2. **组件全量采用与「控件玻璃化 · 内容容器实色」原则**
   - 新增 `packages/system-ui/src/lib/liquid-glass-surface.tsx` 提供 `<LiquidGlassSurfaceBridge>`（将 SWHI Theme Engine 的 `data-material`、`data-reduce-transparency`、`data-high-contrast`、`.dark` 与 `--swhi-color-action-primary` 实时桥接至上游 `GlassSurfaceProvider`、`setGlassTempo('quick')` 与 `data-swhi-glass-solid`）和 `<LiquidGlassPaneLayer>`；同时通过 `@swhi/system-ui/liquid-glass` 与根入口导出上游完整 `Glass*` 家族与 `useGlassCap` 等原语。
   - **替换与重做交互控件与浮层**：`Button`（`GlassButton`）、`Switch`（上游 `controls/Switch`）、`Slider`（上游 `controls/RangeSlider`）、`Checkbox` 与 `RadioGroup`（上游 `useGlassCap`）、`Input` / `InputGroup` / `SearchInput` / `Textarea`（`GlassLayer kind="field"`）、`SegmentedControl` / `Tabs`（`GlassLayer` + `GlassLens` 滑动透镜）、`SplitButton`（`GlassButtonGroup`）、`Progress` / `GlassPanel` / `GlassSearchField`、全部弹出层与对话抽屉（`Select`、`DropdownMenu`、`Popover`、`ContextMenu`、`Menubar`、`Combobox`、`Tooltip`、`HoverCard`、`Dialog`、`AlertDialog`、`Sheet`、`Drawer`、`RecordDrawer`、`Accordion`）以及系统壳浮层（`Dock`、`ControlCenterPanel`、`NotificationCenterPanel`、`IntelligencePanel`、`SpotlightOverlay`）全面接入 `data-glass-host=""` + `LiquidGlassPaneLayer`；彻底移除 `sonner`，改由上游 `GlassToaster` 与 `@ui-sdk/react/toast` 承载全站 `notify.*` 反馈；继续沿用 Lucide 图标体系。
   - **严格恪守容器实色与无障碍降级**：遵循上游与 SWHI 四层设计原则（玻璃仅用于交互控件、浮层与系统铬条，不用于业务主画布与数据容器），`Table`、`Sidebar`、业务 `Card`、`ContentSurface`、`ScrollArea`、`Skeleton`、`Separator`、`Empty` 与窗口主体恒保持实色；当开启 `material="solid"`、`reduce-transparency`、`high-contrast` 或浏览器不支持 WebGL2 时，自动退回零开销实色 / CSS 降级表面。

3. **废除紧凑三档密度，全平台统一 40/48px 两档标尺**
   - 废除历史 28/32/36px 紧凑密度体系，将全系统 `ControlSize` 收敛为 `md`（`40px` / `2.5rem`，`--swhi-control-height`）与 `lg`（`48px` / `3rem`，`--swhi-control-height-lg`）两档，与上游 Liquid Glass 胶囊几何对齐；表格行高统一 `3rem`（`48px`）、表头 `2.75rem`（`44px`）。
   - 系统设置移除「控件密度」切换器；`@swhi/system-theme` 的 `migrateLegacyPreferencesInput()` 将数据库历史 `compact`/`comfortable` 偏好无损归一化为 `'regular'`，避免破坏已存用户配置。

4. **App Factory 模板范围隔离**
   - `services/app-factory/engineering/templates/app-template/` 属于 `AGENTS.md` 受保护禁改路径，本次改造不触碰该目录，后续按独立 App Factory 模板升级周期同步适配。

## 后果与验收

- 全平台 UI 获得真实 WebGL2 光学折射、物理弹簧动效与统一 40/48px 胶囊标尺，且可随时通过 `pnpm liquid-glass:sync` 跟进上游更新。
- 彻底移除 `sonner` 及历史密度分支，全仓 24 个工作区包通过 `pnpm check:static`（含 `check:liquid-glass`）、`typecheck`、`lint`、`test` 与 `build` 闭环验证。
