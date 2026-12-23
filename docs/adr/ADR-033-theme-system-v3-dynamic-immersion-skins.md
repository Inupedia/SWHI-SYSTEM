# ADR-033: Theme System v3 — 默认原生 macOS 26 外观与五套可选纯图动态皮肤（壳内分离）

- **状态**：已采纳
- **日期**：2026-12-23
- **取代**：[ADR-031](ADR-031-theme-system-v2-visual-languages.md)
- **关联**：[ADR-015](ADR-015-platform-theme-system.md)、[`DESIGN.md`](../../DESIGN.md)、[`AGENTS.md`](../../AGENTS.md)

## 背景与问题

ADR-031 落地的 Theme System v2 虽扩展了圆角/字体/密度维度，但缺少更具表现力的可选主题皮肤；同时日常办公用户开箱即用仍需要零干扰、无多余挂件与桌宠的纯净原生 macOS 26（Tahoe / Liquid Glass）桌面体验。

## 决策

1. **默认原生 macOS 26（`default`）+ 五套可选纯图皮肤（`THEME_TOKEN_VERSION = 3`）**
   - 默认主题设为无皮肤修饰的 **`default`（默认 · macOS 26 流体玻璃）**：采用无限清晰昼/夜双态纯 SVG 液态玻璃多景深曲面壁纸、标准系统光标、原生 Unicode 表情、纯净窗口/Dock/Spotlight/锁屏与零装饰外壳；
   - 另提供 5 套可选主题皮肤：**竹韵熊猫（`panda`）**、**暖阳柴犬（`shiba`）**、**沧澜江豚（`jiangtun`）**、**赛博机甲猫（`cyber-cat`，默认深色）** 与 **国风锦鲤（`koi`）**；
   - 全部 6 套内置主题均支持浅色（昼）与深色（夜）双态配色，经自动化测试保证 WCAG AA ≥ 4.5:1，受保护的 `status.*` 与 `domain.*` 水利语义色恒定锁定；
   - 通过 `migrateLegacyPreferencesInput()` 无损迁移历史 v1/v2 偏好（`default`/`jingwei`/`graphite` 归入原生 `default`，并剔除废弃的 `wallpaperId`/`festiveOverlay`/`immersion.petEnabled`）。
2. **彻底移除窗框耳朵与桌宠，恪守空间克制与壳内分离**
   - 主题场景壁纸与表情贴纸采用自产手办级透明 WebP，硬件指针采用高精矢量 SVG（`data:image/svg+xml`，支持 Retina 高分屏无锯齿渲染），并彻底移除窗框耳朵挂件、桌面宠物与壁纸鼠标视差晃动；
   - 全系统窗口统一标准圆形 macOS 交通灯，Dock 与桌面小组件保持纯净液态玻璃；可选主题仅在 L0/L1 系统宿主层提供昼/夜静止场景 WebP 壁纸（3 热点 + 顶部菜单栏 46px 高可读性柔光罩）、聚焦窗微光边、以及经 `@swhi/system-ui/desktop-themes` 隔离并按主题动态懒加载的 5 只 3D 完整球头动物 `bot-avatar` 2.5D WebGL 角色（`panda` 熊猫、`shiba` 柴犬、`jiangtun` 江豚、`cyber-cat` 机甲猫、`koi` 毛绒瑞龙）：用于 Spotlight 框顶全屏光标追踪与动作彩蛋、登录/锁屏密码扭头闭眼/偷瞄/摇头/开心互动、外观设置实时预览区互动试玩，并同步高清 `flat` 正脸为顶栏与切换器小徽标；原生 `default` 零加载、零渲染；
   - 独立 Origin 业务应用（iframe 内部 L2/L3）保持纯实色工作画布与零布局变更；原生 `default` 或在设置/控制中心关闭「使用主题自定义指针」时恢复系统默认光标，启用可选主题指针时由 `@swhi/system-theme-adapters` 按闭集 `BuiltinThemeId` 注入内置可信矢量 SVG 硬件光标（`sanitizeThemeTokens()` 持续阻断 `url()` 注入）。
3. **Unicode 零侵入聊天 Emoji 实时换肤与三项独立开关**
   - `services/message-api` 与数据库继续存储标准 Unicode 字符；`@swhi/system-ui/themed-emoji`（独立于 `@swhi/system-ui/desktop-themes` 壁纸与外壳素材子路径，使非聊天业务应用打包零冗余 WebP、`apps/message` 零壁纸/外壳图打包）提供的 `<ThemedEmoji>` 在 `default` 主题下直接渲染原生 Unicode，在 5 套可选主题下将 `apps/message` 的 18 枚核心表情与快捷回应渲染为对应透明 WebP 贴纸；
   - `UserPreferences.immersion` 提供 `cursorEnabled`（独立开关，设置与控制中心均可一键停用主题指针恢复系统鼠标）、`frameMascotEnabled`（主题互动装饰与点击微粒）、`themedEmojiEnabled`（聊天表情换肤）三项独立开关（在 `default` 原生模式下恒定关闭）；控制中心同时提供一键「专注静默模式」；`reduceMotion` 与 `highContrast` 优先级恒高于一切皮肤装饰。

## 后果与验收

- 开箱即享纯净无干扰的 macOS 26 原生桌面，按需一键切换至 5 套高工艺纯图主题皮肤，业务应用零改码且无版权外部素材依赖。
- 旧手绘 SVG 主题、耳饰与桌宠模块同提交彻底清理，仓库反熵增单向收敛。
