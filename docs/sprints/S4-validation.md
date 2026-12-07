# S4 Validation — System Shell 产品化验收证据

> **阶段**：Sprint 4  
> **日期**：2026-12-07  
> **状态**：**PASS**

## 1. 交付物与功能清单

- **真实服务接入与会话生命周期**：`apps/system/src/services/platform-api-client.ts`、`workspace-controller.ts`（Cookie 会话、CSRF token、500ms 防抖乐观锁保存、版本冲突与未同步提示、跨标签页 BroadcastChannel + visibility 复查、窗口恢复同步）。
- **系统路由与深链**：`apps/system/src/router/SystemRouter.tsx`（`/login`、`/desktop`、`/open?app=&route=`，未登录保存短期受控跳转意图，无效/无权深链展示受控提示）。
- **核心产品化桌面界面**：
  - `login/LoginScreen.tsx` & `login/LockScreenOverlay.tsx`（真实认证、服务端锁屏解锁、无演示旁路）
  - `menubar/MenuBar.tsx`（无假 Wi-Fi/蓝牙/电量，含真实系统菜单、当前活动 App、离线/未同步指示、Spotlight、AI 系统级入口、控制中心、通知中心与账户菜单）
  - `dock/Dock.tsx`（继承 ThanasOS 余弦钟形放大、点击弹跳与运行点，接入 `selectDockEntries` 单一数据源，支持底部/左侧/右侧位置、图标尺寸、自动隐藏、右键固定/关闭与键盘焦点）
  - `launchpad/LaunchpadOverlay.tsx`（仅渲染授权应用、实时检索与规范空态）
  - `spotlight/SpotlightOverlay.tsx`（`Ctrl/Meta+K`，支持中英文/拼音关键词搜索授权应用与系统命令，键盘上下/Enter/ESC 与焦点恢复）
  - `control-center/ControlCenterPanel.tsx` & `settings/SettingsWindow.tsx`（主题、5 套原创壁纸、程序坞、小组件开关、减弱动态/降透明、账户会话与 Web Runtime 能力说明）
  - `windows/WindowFrame.tsx`（三色交通灯、rAF 拖拽、8 向缩放、拖拽/缩放 iframe pointer shield、未保存修改关闭确认 Dialog）

## 2. 实际执行命令与结果

- `pnpm check` → 退出码 `0`（boundaries PASS、lint 0 errors/0 warnings、typecheck 8/8 PASS、test PASS、build 8/8 PASS）。
- `apps/system` 生产构建：`CSS 36.20 kB (gzip 7.33 kB)`，总 JS `gzip 168.63 kB`（远优于 S0 上游基线 `886.95 kB`）。
- 完整端到端浏览器回归（T04–T12、T16、T21）将在 S5/S6 接入 Application Host 与 Widget/Notifications 后于 S7 统一执行并留存 Playwright 截图与 trace 证据。
