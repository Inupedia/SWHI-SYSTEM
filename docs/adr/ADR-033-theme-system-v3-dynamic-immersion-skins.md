# ADR-033: Theme System v3 — 全维灵宠动态主题、破界窗口外壳、双栖桌宠与聊天 Emoji 语义换肤

- **状态**：已采纳
- **日期**：2026-12-22
- **取代**：[ADR-031](ADR-031-theme-system-v2-visual-languages.md)
- **关联**：[ADR-015](ADR-015-platform-theme-system.md)、[`DESIGN.md`](../../DESIGN.md)、[`AGENTS.md`](../../AGENTS.md)

## 背景与问题

ADR-031 落地的 Theme System v2 虽扩展了圆角/字体/密度维度，但整体仍停留在静态换色与静态 WebP 背景图层面，缺少桌面级沉浸互动体验：
1. 窗口外壳、Spotlight、Dock 与锁屏缺乏标志性的动态性格与角色互动反馈；
2. 静态壁纸无法与桌面小组件、指针或角色产生真实空间联动；
3. 聊天表情与鼠标指针无法随主题同步换肤。

## 决策

1. **五套全维灵宠动态主题（`THEME_TOKEN_VERSION = 3`）**
   - 彻底取代旧 5 套静态工作台主题、8 张静态 WebP 壁纸与日历节日叠加层（`festiveOverlay`），推出 **竹韵熊猫（`panda`，默认）**、**暖阳柴犬（`shiba`）**、**沧澜江豚（`jiangtun`）**、**赛博机甲猫（`cyber-cat`，默认深色）** 与 **国风锦鲤（`koi`）** 五套全维动态世界；
   - 全部 5 套均支持浅色（昼）与深色（夜）双态配色及互动场景，且经自动化测试保证 WCAG AA ≥ 4.5:1，受保护的 `status.*` 与 `domain.*` 水利语义色恒定锁定；
   - 通过 `migrateLegacyPreferencesInput()` 无损迁移历史 v1/v2 用户偏好并剔除废弃字段。
2. **「只换外面的壳，零侵入内部业务，空间克制」的内外边界**
   - 全部 5 套主题视觉资产统一采用自产立体手办级透明 WebP 与 32×32 PNG 硬件光标（彻底淘汰手绘 SVG 艺术图）；所有窗口外壳与桌面互动元素严格停留在 L0/L1 系统宿主层（`apps/system` + `@swhi/system-ui`），并恪守空间语义克制：仅聚焦非最大化窗口顶角点缀轻量主题耳饰（标准圆形 macOS 交通灯，非聚焦窗口零多余挂件）、Dock 保持纯净微染液态玻璃（零耳朵/突起，运行指示灯使用主题主色）、小组件保持纯净玻璃（仅桌宠栖息时柔光提示）、Spotlight 框顶探头视线追踪与登录/锁屏密码遮眼交互；
   - 独立 Origin 业务应用（iframe 内部 L2/L3）保持纯实色工作画布与零布局变更，仅通过 `--swhi-*` Token 同步清爽主色，并由 `@swhi/system-theme-adapters` 按闭集 `BuiltinThemeId` 注入内置可信 32×32 PNG 硬件级多状态指针（`sanitizeThemeTokens()` 继续严格阻断 `url()` 注入）。
3. **日/夜互动场景壁纸与单只双栖桌宠舞台**
   - `WallpaperLayer` 升级为昼/夜双态平滑交叉淡入的微缩立体场景 WebP 壁纸，暴露 3 个可点击 `SceneAnchor` 热点并支持指针轻视差；
   - `DesktopPetStage` 维持同屏单只活体桌宠（8 姿态透明 WebP 序列切换），在桌面空旷时于壁纸热点与 `WidgetBoard` 真实卡片 `DOMRect` 之间巡游（跳上小组件触发卡片受压微弹与柔光边、拖拽小组件惊跳、整点/未读消息变化主动拍打提醒），当业务窗口遮挡桌面时自动跃迁至焦点窗口标题栏上沿或 Dock 边缘栖息，绝不遮挡窗口正文区；支持鼠标拖拽拎起放置与点击抚摸。
4. **Unicode 零侵入聊天 Emoji 实时换肤**
   - `services/message-api` 与数据库继续存储标准 Unicode 字符；`@swhi/system-ui` 提供 `<ThemedEmoji>` 与 `renderTextWithThemedEmojis()`，通过监听 `html[data-swhi-theme]` 与 `data-swhi-emoji` 将 `apps/message` 的 18 个核心表情与消息快捷回应实时渲染为当前主题的高精度透明 WebP 立体角色贴纸。
5. **四项独立沉浸开关与一键专注静默**
   - `UserPreferences.immersion` 提供 `petEnabled`、`frameMascotEnabled`、`cursorEnabled`、`themedEmojiEnabled` 四项独立开关；控制中心提供一键「专注静默模式」；`reduceMotion` 与 `highContrast` 优先级恒高于一切动态装饰。

## 后果与验收

- 全系统桌面、窗框、光标、桌宠、壁纸、小组件、Spotlight、锁屏与聊天表情实现一键联动换壳，业务应用零改码且无版权外部素材依赖。
- 旧静态壁纸 WebP 与节日粒子层同提交清理，保持仓库反熵增单向收敛。
