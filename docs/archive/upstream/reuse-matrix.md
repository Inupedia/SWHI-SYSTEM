# 上游模块复用矩阵（S0）

> 依据 `plan.md` §2.1 输出。所有决策均基于固定 commit 源码与许可核查结果。

| 模块 | 上游来源与原路径 | 固定 Commit | 许可证 | 决策 | 风险说明 | 改造与实现理由 |
|---|---|---|---|---|---|---|
| Liquid Glass 与主题 CSS Tokens | ThanasOS `src/index.css`、`tailwind.config.ts` | `5a430db` | MIT | **选择性复用 + 演进** | 含 Google Fonts CDN 与未明许可光标 | 保留 Frost/Liquid Glass 材质、阴影、圆角与动效变量；移除外链字体、光标和 Mapbox/GitHub 样式，沉淀至 `packages/system-ui` |
| Dock（余弦放大曲线与视觉） | ThanasOS `src/components/macos/Dock.tsx` | `5a430db` | MIT | **选择性复用 + 重构** | 依赖 `MacOSContext`、硬编码 Trash 外链与未明许可图标、缺少键盘导航与右键菜单 | 保留余弦钟形放大、rAF 平滑插值、点击弹跳和运行点指示；接入 `system-core` 单一数据源，支持收藏/运行去重、右键菜单、位置/大小配置与键盘焦点 |
| Window Frame（窗口外框与拖拽缩放） | ThanasOS `src/components/macos/Window.tsx` | `5a430db` | MIT | **选择性复用 + 重构** | `desktopScale=0.9` 坐标错误、无 iframe pointer shield、缺少最小化恢复/标题同步/加载失败态 | 保留交通灯按钮视觉、毛玻璃外框、8 向缩放交互；改为由 `system-core` 统一提交 bounds 与焦点，增加拖拽 pointer shield、iframe 宿主插槽与无障碍快捷键 |
| Menu Bar（顶栏与毛玻璃菜单） | ThanasOS `src/components/macos/MenuBar.tsx` | `5a430db` | MIT | **参考视觉 + 重写** | 强耦合假蓝牙/假 Wi-Fi/假电池/个人链接 | 保留 28px 毛玻璃顶栏与下拉菜单质感；改为 SWHI 品牌菜单、当前活动 App 菜单、用户账户菜单、Spotlight 入口、AI 系统级占位入口、控制中心与真实时钟 |
| Launchpad（全屏网格启动台） | ThanasOS `src/components/apps/LaunchpadApp.tsx` | `5a430db` | MIT | **选择性复用 + 重构** | 作为假窗口挂载、硬编码 18 个作品集 App | 保留全屏模糊背景、搜索胶囊、交错入场/退场动效与分页；改为由 `OverlayManager` 统一管理层级，仅展示当前用户已授权的应用目录并支持空态与键盘导航 |
| Spotlight（全局命令与搜索） | ThanasOS `src/components/macos/Spotlight.tsx` | `5a430db` | MIT | **选择性复用 + 重构** | 搜索硬编码博客/书签/作品集 | 保留 `Ctrl/Meta+K` 玻璃面板、弹簧动画与上下键导航；接入 `SearchService`，搜索已授权应用、别名/拼音关键词与系统命令 |
| Control Center（快捷控制中心） | ThanasOS `src/components/macos/ControlCenter.tsx` | `5a430db` | MIT | **参考视觉 + 重写** | 含假 Wi-Fi/蓝牙/AirDrop/音量/NowPlaying/Sponsor | 保留毛玻璃磁贴与药丸滑块视觉；只保留真实配置项（主题切换、减少动画、壁纸快切、Dock 自动隐藏/大小、锁定屏幕） |
| Notification Center（通知中心） | ThanasOS `src/components/macos/NotificationCenter.tsx` | `5a430db` | MIT | **参考视觉 + 重写** | 硬编码 4 条假通知（Mail/AppleInsider 等） | 保留右侧毛玻璃滑出面板与顶部大时钟视觉；接入真实后端持久化通知、来源标记、已读/全部已读与受控深链跳转 |
| Lock Screen / Login（登录与锁屏） | ThanasOS `src/components/macos/LockScreen.tsx` | `5a430db` | MIT | **参考视觉 + 重写** | 无真实认证，点击即进入 | 保留全屏壁纸、极简大时钟与毛玻璃交互语言；实现真实员工账号密码登录表单与服务端锁屏/重新鉴权解锁 |
| 桌面上下文与状态管理 | ThanasOS `src/contexts/MacOSContext.tsx` | `5a430db` | MIT | **放弃（全面替换）** | 耦合 React、localStorage、DOM 与硬编码应用 | S2 中以 `packages/system-core`（Zustand vanilla）完全取代 |
| 18 个作品集 App 与静态媒体资产 | ThanasOS `src/components/apps/*`、`src/assets/*`、`public/cursors/*` | `5a430db` | 源码 MIT / 资产不明 | **全部放弃** | 商标/版权不明、体积臃肿、非企业功能 | 不迁入 SWHI System；所有系统图标与壁纸改为原创自托管资产 |
| Headless Core 模块划分 | AspectOS `packages/core/src/*`（`WindowManager`、`AppRegistry`、`FocusManager`、`ScreenBounds`、`EventBus`、`createOSStore`） | `99c0e09` | 无根 LICENSE 文件（子包标注 MIT） | **仅架构参考（不复制代码）** | 缺少根 LICENSE 文本；且存在 `WindowManager` 与 `OSStore` 双份状态同步复杂度 | 借鉴其 Core/UI 分离与屏幕边界夹取思路；自主实现单一权威 Zustand vanilla Store（消除双份状态同步问题） |
| Service Provider 依赖生命周期 | OS.js `osjs-common/src/core.js`、`service-provider.js`、`utils.js` | `45d60ea` / `0aa8744` | BSD 2-Clause | **仅架构参考（不复制代码）** | 运行时基于 JS + `async-dependency-graph`，且依赖解析仅匹配第一个 provider、存在全局 service locator `core.make()` | 借鉴显式 `dependencies` + `initialize` → `start` → `dispose` 阶段思想；自主实现严格类型化、Kahn 拓扑排序、重复/缺失/循环检测、`AbortSignal` 与失败回滚的轻量容器 |
