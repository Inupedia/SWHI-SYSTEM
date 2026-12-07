# SWHI System 设计体系规范

## 1. 视觉语言与材质分层

- **Liquid Glass（受控毛玻璃）**：仅用于 MenuBar（`28px`）、悬浮 Dock、Control Center、Notification Center、Spotlight、Launchpad 与窗口标题栏外框（`packages/system-ui/src/styles/tokens.css`）。
- **高对比实色正文**：系统设置表单、弹窗正文、业务应用 iframe 内容区始终使用高对比实色背景与语义前景色（`--background` / `--foreground` / `--card`），保证长期办公可读性。
- **字体栈**：完全自托管系统字体栈（`-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif`），零外部 Google Fonts CDN 请求。

## 2. OverlayManager Z-Index 层级契约

| 层级 | Token | 值 | 说明 |
|---|---|---|---|
| 壁纸层 | `--z-wallpaper` | `0` | 原创 SVG/渐变山峦壁纸 |
| 桌面小组件 | `--z-widgets` | `10` | `WidgetBoard` 网格 |
| 应用窗口 | `--z-windows-base` | `20+` | Core 维护单调递增 `zIndex` |
| 顶部菜单栏 | `--z-menubar` | `500` | 固定 `28px`，全局状态与入口 |
| 程序坞 | `--z-dock` | `520` | 余弦钟形放大、支持下/左/右位置 |
| 系统设置窗口 | — | `560` | `system-surface`，非业务 App |
| 启动台 | `--z-launchpad` | `600` | 全屏模糊网格，Escape 关闭 |
| Spotlight | `--z-spotlight` | `650` | `Ctrl/Meta+K`，关闭恢复原焦点 |
| 控制中心/通知/AI | `--z-panel` | `680` | 顶栏右侧下拉浮层 |
| 模态对话框 | `--z-dialog` | `750` | Radix Dialog（如未保存关闭确认） |
| 隐私锁屏 | `--z-lock` | `900` | 服务端锁屏全屏遮罩 |

## 3. 无障碍与降级策略

- **主题**：支持 `light`、`dark`、`system` 三态持久化与即时同步至已连接 SDK 应用。
- **减弱动态效果**：响应操作系统 `prefers-reduced-motion: reduce` 及用户偏好开关 `.swhi-reduce-motion`。
- **降低透明度**：用户可开启 `.swhi-reduce-transparency`，立即关闭 `backdrop-filter` 改为高对比实色表面。
- **键盘可达性**：所有菜单、Dock 图标、窗口交通灯、Spotlight、Launchpad 与小组件排序均提供按钮与键盘操作替代，不依赖双击或右键作为唯一入口。
