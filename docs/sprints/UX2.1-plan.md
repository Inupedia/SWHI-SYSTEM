# UX2.1 · Desktop UX 2.1 精细化重构实施计划

- **状态**：DONE
- **基准提交**：`639cb44`（UX 2.0）
- **关联 ADR**：[ADR-021](../adr/ADR-021-system-motion-and-desktop-ux-2.md)

## 阶段拆解

1. **Phase 0 — 架构缺陷修复与统一 `useWindowMotion`**
   - 拆分 `WindowFrame` / `SettingsWindow` 为 Geometry、Transform、Unclipped Shadow、Clip、Content 五层，常态 `clip-path: none` 彻底消除外阴影裁切。
   - 抽取 `apps/system/src/windows/useWindowMotion.ts` 统一管理 FLIP、Minimize/Restore 与 Mission Control 独立变换；支持最大化→最小化→恢复、连续双击等全路径连续打断且零残留 `MotionValue`。
   - 最小化窗口增加 `inert` 与 `aria-hidden="true"` 隔离键盘焦点，同时保持跨源 `iframe` 挂载与页面输入状态。
   - 应用切换器增加 Web 安全快捷键 `Alt+\`` 与菜单栏/Spotlight 入口，解除对操作系统 `Alt+Tab` 的单点依赖。
2. **Phase 1 — 窗口动效真实性（Scale 默认 + 14 顶点多阶段 Genie）**
   - `@swhi/system-contracts` 扩展 `dock.minimizeEffect: 'scale' | 'genie'`（默认 `'scale'`），系统设置程序坞页新增切换控件。
   - Scale 效果保持自然宽高比与末端淡出；Genie 使用 5 阶段 14 顶点三次 S 曲线采样漏斗轮廓并在恢复完成瞬间恢复 `clip-path: none`。
   - 最小化与恢复前均实时重测 Dock 图标可见中心，兼容 `bottom/left/right`、`autoHide` 与图标拖拽重排。
3. **Phase 2 — Dock 3.0（集中式 `O(n)` 前缀和与几何缓存）**
   - `packages/system-ui/src/motion/dock-math.ts` 提供 `computeDockFrameLayout` 单次 `O(n)` 前缀和计算（支持 30+ 图标无抖动、无溢出）。
   - `Dock.tsx` 缓存容器静止 `rect`（指针移动过程零 `getBoundingClientRect()` 调用），将缩放后的可见按钮本身注册到 `ShellAnchorRegistry`。
4. **Phase 3 — 真窗口 Mission Control 空间总览**
   - 新增 `computeMissionControlLayout` 与 `MissionControlProvider`，直接以独立 GPU `overviewTransform` 缩放排列真实挂载的 `WindowFrame` 与 `SettingsWindow`，不改 Core 持久 `bounds`、不克隆/重载跨源 `iframe`。
   - 仅已最小化/挂起窗口降级显示于底部 `z-618` 托盘，支持直接点击恢复与关闭确认。
5. **Phase 4–5 — 微交互与实机浏览器性能验收**
   - 去除 `.swhi-titlebar-glass` 冗余嵌套模糊以满足多窗口合成预算；
   - 修复 `tests/e2e/motion-ux2.e2e.spec.ts` Dock testid 与跨源 `iframe` 真实输入保活断言；
   - 在真实 PostgreSQL 16 + Chromium 下执行全量单测、`design-system.e2e.spec.ts` 与 `motion-ux2.e2e.spec.ts`（含 `requestAnimationFrame` 帧时间实测）。
