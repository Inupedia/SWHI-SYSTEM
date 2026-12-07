# S4 Plan — System Shell 产品化

> **阶段**：Sprint 4  
> **参考计划**：`plan.md` §8、§9.5、§12 (T04–T08, T10–T12, T16, T21)、§13  
> **日期**：2026-12-07

## 1. 目标与范围

1. 建立前端服务装配层（`apps/system/src/bootstrap/`、`services/`）：
   - 真实 `PlatformApiClient`（Cookie Session、`X-CSRF-Token`、AbortController、统一 `401`/`423` 处理）。
   - `WorkspaceController`：管理会话、跨标签页 `BroadcastChannel` + `visibilitychange` 复查、500ms 防抖乐观锁偏好保存（含未同步提示与冲突重载）、在线/离线状态感知、窗口恢复同步。
2. 建立系统路由（`/login`、`/desktop`、`/open?app=&route=`）与受控深链跳转意图保存。
3. 产品化全部核心桌面界面（保留 ThanasOS Liquid Glass 质感与动效，彻底清除假设备仿真）：
   - `LoginScreen` 与 `LockScreenOverlay`（真实账号登录、服务端锁屏/解锁）。
   - `MenuBar`、`Dock`（余弦放大、运行点、键盘焦点与右键菜单）、`Launchpad`（仅授权目录 + 空态）、`WindowLayer` / `WindowFrame`（拖拽/8向缩放/pointer shield/dirty 确认框/错误隔离）。
   - `Spotlight`（`Ctrl/Meta+K`，授权应用与系统命令搜索，支持中英文、别名与键盘导航）。
   - `ControlCenter`（真实主题、动效、透明度、Dock 与壁纸快捷切换）与 `SettingsWindow`（外观、程序坞、小组件、辅助功能、会话与关于信息）。
4. 落盘 `docs/adr/ADR-007-ui-components-tokens-and-assets.md`。

## 2. 退出门槛（Exit Gate）

- [ ] `pnpm check` 全绿，零硬编码假应用或虚假设备状态。
- [ ] 可对接真实 Platform API 完成登录、主题/壁纸/Dock 修改保存与刷新恢复、锁屏/解锁、退出登录与跨标签页同步。
- [ ] `apps/system` 构建体积保持精简，视觉基线与 S0 对比达标。
