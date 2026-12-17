# S0 Plan — 上游验证与架构基线

> **阶段**：Sprint 0（上游实证、许可与资产核查、视觉基线与复用矩阵）  
> **参考计划**：`plan.md` §2、§2.1、§12 (T01)、§13  
> **日期**：2026-12-07

## 1. 目标与范围

在写入任何系统实现代码之前，对三大上游参考仓库进行真实源码核查与实证：

1. **ThanasOS** (`https://github.com/Thanas-R/Thanas-OS`)
   - 获取真实 commit SHA、默认分支、许可证文件、文件树、lockfile、技术栈与依赖版本。
   - 核查源码与静态资产（图标、壁纸、字体、音频、第三方/Apple 品牌素材）的授权边界，识别不可复用的商标或未明授权资产。
   - 实际安装依赖、执行构建并在本地运行，使用 Playwright 在 `1366×768` 和 `1920×1080` 采集桌面、Dock、Launchpad、窗口、Spotlight/控制中心/锁屏等真实视觉与交互基线截图。
2. **AspectOS** (`https://github.com/wdzierson/aspect-os`)
   - 获取真实 commit SHA、默认分支、许可证与源码结构。
   - 审阅其 Headless Core（App Registry、Window Manager、Focus、Event Bus、Core/UI 分离）设计，决定参考边界。
3. **OS.js** (`https://github.com/os-js/OS.js` 及核心 common/client 服务实现)
   - 获取真实 commit SHA、默认分支、许可证与 Service Provider 生命周期实现。
   - 审阅显式服务依赖、拓扑初始化/启动/销毁机制，确定自研轻量服务容器边界。

## 2. 前置条件

- 仓库位于 `/Users/inupedia/Side Projects/SWHI-SYSTEM`，工作区仅含 `plan.md`。
- 不修改上游仓库与原 Production Management 仓库；上游克隆至外部临时 scratch 目录进行只读分析与验证。
- 本地具备 Node.js v22、pnpm 10、Playwright Chromium/WebKit。

## 3. 交付物与目标文件

- `docs/upstream/sources.md`：上游精确仓库、commit SHA、默认分支、许可证、构建结果与资产审计摘要。
- `docs/upstream/reuse-matrix.md`：按模块逐项列出原路径、commit、许可证、决策（复用 / 参考 / 放弃）、风险与改造理由。
- `docs/upstream/visual-baseline.md` 及 `docs/upstream/screenshots/*.png`：ThanasOS 在 `1366×768` 与 `1920×1080` 下的真实运行截图与交互检查记录。
- `docs/adr/ADR-001-upstream-selection-and-sync.md`：上游选择、许可隔离、资产替换与同步策略决策。
- `THIRD_PARTY_NOTICES.md`：上游及第三方许可证和版权声明骨架（持续维护）。
- `AGENTS.md`：仓库级执行约束、验证命令与完成定义。
- `docs/sprints/S0-validation.md`：T01 验收证据与结果。
- `docs/progress.md`：项目总进度追踪。

## 4. 验证与退出门槛（Exit Gate）

- [ ] T01：所有上游真实 commit SHA、许可证文本与资产授权清单已核实，无任何猜测。
- [ ] ThanasOS 实测安装、构建与运行日志可复现，`1366×768` 与 `1920×1080` 视觉基线截图落盘。
- [ ] 明确可复用代码范围与必须替换/删除的资产及仿真功能。
- [ ] `docs/adr/ADR-001-upstream-selection-and-sync.md`、`THIRD_PARTY_NOTICES.md`、`docs/upstream/*`、`docs/sprints/S0-validation.md`、`docs/progress.md` 完整落盘。
