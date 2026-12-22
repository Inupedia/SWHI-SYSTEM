# ADR-031: Theme System v2 — 完整视觉语言、密度契约、专属壁纸与节日氛围叠加层

- **状态**：已被 [ADR-033](ADR-033-theme-system-v3-dynamic-immersion-skins.md) 取代
- **日期**：2026-12-22
- **关联**：[ADR-015](ADR-015-platform-theme-system.md)、[`DESIGN.md`](../../DESIGN.md)、[`AGENTS.md`](../../AGENTS.md)

## 背景与问题

ADR-015 落地的 Theme System v1 虽解耦了颜色与壁纸，但在真实使用中存在四项明显不足：
1. **换主题只是换色**：9 套内置主题仅覆盖色值，缺乏圆角、字体、阴影、控件密度与动效节奏维度。
2. **壁纸高度同质化**：10 张壁纸共享同一“天空渐变 + 三层山脊”SVG 模板。
3. **工作台与节日皮肤混排**：5 套节日皮肤占满主题目录，用户无法在宣纸或青山主题上叠加节日氛围。
4. **单文件膨胀**：`packages/system-theme/src/themes/builtin.ts` 达 1,100 行，新增与维护成本高。

## 决策

1. **五套完整视觉语言主题（`THEME_TOKEN_VERSION = 2`）**
   - 精简并深化为 `jingwei`（经纬 · 默认）、`xuanzhi`（宣纸 · 编审）、`graphite`（石墨 · 专业高密）、`qingshan`（青山 · 自然舒朗）、`command`（指挥舱 · 仅深色）。
   - 每套主题由独立模块化 DTCG 包定义完整视觉语言：色彩、圆角阶梯（`--swhi-radius-*`）、字体与字距（`--swhi-font-*` / `--swhi-tracking-*`）、阴影模型（`--swhi-shadow-*`）、动效曲线与时长（`--swhi-motion-*`）、默认材质/密度/壁纸及模式硬约束。
   - 切换主题重置推荐默认组合，之后材质、壁纸、密度与强调色可独立覆盖；形状、字体与动效不开放零散覆盖。
2. **按密度档位驱动的语义高度契约**
   - 新增 `ControlDensity`（`compact` 28/32/36px · `regular` 32/36/40px · `comfortable` 36/40/44px），通过 `--swhi-control-height-*`、`--swhi-table-*` 与 `--swhi-space-card-pad` 穿透全部 `@swhi/system-ui` 控件及跨源业务应用；`antDesignAdapter` 与 `elementPlusAdapter` 同步映射圆角、字体与控件高度。
3. **Token + 白名单签名组件配方**
   - 绝大多数差异通过 `--swhi-*` CSS 变量穿透；`@swhi/system-ui/src/styles/theme-recipes.css` 仅为 7 类白名单签名组件（窗口标题栏、卡片/ContentSurface、按钮、输入框、侧栏、Dock、菜单栏）提供按 `html[data-swhi-theme]` 切换的 CSS 配方，高对比度等无障碍开关优先级恒高于主题。
4. **自托管 OFL 字体与专属双版 WebP 壁纸**
   - 内置 SIL OFL 1.1 开源字体子集（`SWHI Noto Serif SC` 600 与 `SWHI JetBrains Mono` 400/600），经 `@font-face` 按主题懒加载，无外部 CDN 依赖。
   - 提供 5 套主题专属浅/深双版 WebP 壁纸与 3 套独立构图的轻量矢量备选壁纸（等高线、几何折光、海平线），顶缘亮度自动匹配菜单栏对比度。
5. **日历驱动的独立节日氛围叠加层**
   - `festiveOverlay`（`auto` / `off` / `manual`）独立叠加于任意主题之上，内置 2024–2036 农历与公历节日窗口（春节、端午、中秋、国庆、元旦）；可在设置与控制中心一键关闭；指挥舱自动模式及减弱动态/高对比度下默认静默。
6. **一次性无壳迁移**
   - 同提交删除 `SkinIdSchema`、`ThemePresetIdSchema`、`packages/system-ui/src/lib/skins.ts` 与旧 `skinTokens` 兼容壳；通过 `migrateLegacyPreferencesInput()` 在 Platform API 与宿主读取旧偏好记录时一次性迁移旧 `themeId` / `skinId` / `wallpaperId` 且不丢失其他设置。

## 后果与验收

- 全平台与跨源业务应用在零业务改码前提下获得五套截然不同的视觉语言与密度切换能力。
- 所有内置主题与自定义强调色均通过 WCAG AA ≥ 4.5:1 自动化校验，`status.*` 与 `domain.*` 语义色绝对受保护。
- `builtin.ts` 与 `ThemeEffects.tsx` 均拆分为 `< 500` 行职责单一模块，单向压低仓库棘轮基线。
