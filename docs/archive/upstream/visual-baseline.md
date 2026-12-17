# ThanasOS 视觉与交互基线记录（S0）

> **来源 Commit**：`Thanas-R/Thanas-OS@5a430db1abf4c4545c88c717b9eaebb1d789a0ae`  
> **采集环境**：Node `v22.22.2`，`vite preview` 本地预览，Playwright Chromium（`1366×768` 与 `1920×1080`）  
> **采集日期**：2026-12-07

## 1. 基线截图索引

| 截图文件 | 视窗尺寸 | 内容说明 |
|---|---|---|
| `docs/upstream/screenshots/thanasos-lock-1366x768.png` | 1366×768 | 初次进入时的 Apple 风格 Hello 动画（已判定涉及 Apple 品牌模仿，SWHI 不复制） |
| `docs/upstream/screenshots/thanasos-lock-1920x1080.png` | 1920×1080 | 同上（1920×1080 视窗） |
| `docs/upstream/screenshots/thanasos-desktop-1366x768.png` | 1366×768 | 桌面主界面：顶栏、左侧毛玻璃 Widget 栈、底部液态玻璃 Dock 与壁纸空间层次 |
| `docs/upstream/screenshots/thanasos-desktop-1920x1080.png` | 1920×1080 | 1920×1080 下的桌面比例与空间留白基线 |
| `docs/upstream/screenshots/thanasos-spotlight-1366x768.png` | 1366×768 | `Ctrl+K` 触发的 Spotlight 全屏浅模糊遮罩与 `28px` 圆角玻璃搜索面板 |
| `docs/upstream/screenshots/thanasos-controlcenter-1366x768.png` | 1366×768 | 右上角毛玻璃 Control Center 面板布局与层次 |

## 2. 必须继承的视觉质量要素

1. **毛玻璃与液态玻璃层次（Liquid Glass）**：
   - MenuBar：约 `28px` 高，`backdrop-filter: blur(28px) saturate(180%)`，底部 `1px solid rgba(255,255,255,0.08)` 细腻边框。
   - Dock：底部悬浮居中，`backdrop-filter: blur(80px–120px) saturate(180%–200%)`，圆角外框配内高光 `inset 0 1px 0 rgba(255,255,255,0.15)`，余弦钟形放大动画与底部运行点。
   - Widget 卡片：柔和暗色磨砂底（或浅色高对比适配），圆角 `20px–24px`，信息密度克制。
   - Spotlight / Launchpad：平滑弹簧入场、键盘上下选择与 `Escape` 退出恢复焦点。
   - 窗口外框：经典左上三色交通灯（失焦时降灰）、柔和深阴影、8 向拖拽缩放。

## 3. 明确剔除或替换的视觉与功能项

- 删除 Apple "hello" 启动页、乌龟徽标、Apple/Google/GitHub/VSCode 等第三方品牌 PNG 图标、未明许可壁纸与个人作品集 App。
- 删除顶栏假蓝牙、假 Wi-Fi 列表、假电池图标与 Control Center 中的 AirDrop / ApplePay Sponsor / 假音乐播放器。
- 删除 `desktopScale = 0.9` CSS 缩放黑魔法，改用标准 1:1 像素布局和响应式尺寸，保证文字锐利与窗口坐标精确。
