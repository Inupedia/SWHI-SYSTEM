# ADR-015: 平台级主题系统架构（Theme Engine · DTCG Tokens · Cross-Framework Adapters）

- **状态**：已被 [ADR-031](ADR-031-theme-system-v2-visual-languages.md) 取代
- **日期**：2026-12-08
- **关联**：[`DESIGN.md`](../../DESIGN.md)、[`PRODUCT.md`](../../PRODUCT.md)、[`AGENTS.md`](../../AGENTS.md)

## 背景与问题

早期节日换肤实现（v2.1）存在五项架构局限：
1. **Skin 与 Theme 耦合**：节日皮肤同时绑死配色、侧栏与桌面壁纸；在系统设置或控制中心更换壁纸会强制将 `skinId` 重置为 `default`，用户无法同时使用春节主题与个人壁纸。
2. **定义与渲染分散**：元数据与预览色值在 `skins.ts`，实际配色硬编码在 `theme.css` 与 `desktop-glass.css` 的 `html[data-skin="..."]` 选择器中，新增主题需同步改动多处文件。
3. **过度依赖 `@swhi/system-ui`**：未来接入 Vue/Element Plus、Ant Design、原生 HTML、ECharts 与水利 GIS/数字孪生等独立技术栈应用时，无法自动消费局部 shadcn CSS 变量。
4. **缺少语义分层与业务色保护**：未明确区分 `ui.*`、`shell.*`、`status.*` 与 `domain.*` 权限边界，红/橙色系主题存在与防洪预警、险情状态视觉混淆的风险。
5. **缺少按应用分级适配能力**：历史遗留或特定业务系统缺乏声明自身换肤能力等级（`full | color | mode | none`）的契约机制。

## 决策

参考 VS Code 主题扩展与 Webview 同步机制、DTCG 2025.10 Design Tokens 规范与 Ant Design 分层思想，落地「宿主单次解析 → SDK 协议分发 → 应用端适配器渲染」的三段式平台主题架构：

1. **协议扩展与向后兼容（`@swhi/system-contracts`）**
   - 新增 `theme.ts`，定义 `THEME_TOKEN_VERSION = 1`、`ThemeId`、`ThemePresetId`、`AccentColorId`、`CustomAccentHex`、`SurfaceMaterial`（`liquid-glass` / `frosted` / `solid`）、`AppAppearanceCapability`（`support: 'full' | 'color' | 'mode' | 'none'`）与 `--swhi-*` 解析 Token 契约。
   - 扩展 `UserPreferencesSchema` 与 `SdkThemePayloadSchema` 携带解耦后的外观维度、`revision` 与 `tokens`，并全部提供默认值，保持与历史 PostgreSQL JSONB 记录及旧版 SDK 应用 100% 兼容。
   - 将 5 套节日矢量背景升格为独立壁纸（`WallpaperIdSchema` 扩充至 10 套），节日皮肤收敛为一次性应用的 **Theme Preset（外观预设）**。

2. **纯 TypeScript 主题引擎（新增 `@swhi/system-theme`）**
   - 严禁依赖 React、Vue 或 DOM（纳入 `scripts/check-boundaries.mjs` 自动校验）。
   - 采用 DTCG 风格数据结构管理 9 套内置主题（4 套工作台主题 + 5 套节日/仪式主题）与 6 套外观预设。
   - 宿主 `WorkspaceController` 单次解析并按入参缓存，生成单调递增 `revision` 快照；自动基于相对亮度计算并确保自定义强调色满足 **WCAG AA（≥ 4.5:1）** 对比度；`sanitizeThemeTokens()` 白名单校验阻断 CSS 注入；`PROTECTED_BASE_TOKENS` 最终覆写锁定 `status.*` 与 `domain.*`（水文/防洪/GIS）语义色不被覆盖。
   - 提供 `toSdkPayload(snapshot, appearance)` 按 App Manifest `appearance.support` 分级裁剪分发载荷。

3. **跨框架适配器层（新增 `@swhi/system-theme-adapters`）**
   - 零 React/Vue/AntD/ElementPlus 运行时依赖，提供 `cssVarsAdapter`（原生 HTML）、`shadcnAdapter`、`elementPlusAdapter`（`--el-*`）、`antDesignAdapter`（ConfigProvider Token 配置对象）与 `customAdapter`（ECharts/GIS 调色板与受保护领域色）。
   - 提供统一绑定入口 `bindWorkspaceTheme(client, { adapter })` 与 `bindStandaloneTheme({ adapter })`，内置首次拉取、实时订阅、`revision` 去重、旧版负载兼容与断连兜底。

4. **底层语义映射与宿主零重载分发**
   - `@swhi/system-ui` 的 `theme.css` 与 `desktop-glass.css` 移除全部硬编码 `html[data-skin="..."]` 配色块，改由 `--swhi-*` 语义变量映射至 shadcn 与外壳变量；同时支持 `liquid-glass` / `frosted` / `solid` 材质与高对比度模式。
   - `EmbeddedAppHost` 仅通过已有 `MessagePort` 推送 `theme.changed` 并在窗口从 `idle` 恢复至 `active` 时补发最新 `revision`，绝不重挂载 iframe 或丢失未提交表单状态。
   - `SettingsWindow` 新增实时真实业务组件预览舞台（`AppearanceLivePreview`），并按认知负荷原则将主题方案与桌面壁纸分组呈现。

## 后果与收益

- **新增主题零业务改码**：只需向 `ThemeRegistry` 注册 DTCG 主题包即可即时生效于宿主与全部跨源应用。
- **跨技术栈接入成本极低**：Vue/Element Plus、Ant Design、原生 HTML 与 GIS 应用只需一行 `bindWorkspaceTheme` + 对应适配器。
- **向后兼容与零停机升级**：旧数据库偏好自动平滑迁移至 `themeId`，无需破坏性表结构变更。
- **工程边界清晰**：`pnpm check:boundaries` 强制锁死新包 DAG 无环与无头纯净性。
