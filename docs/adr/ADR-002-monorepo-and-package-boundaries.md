# ADR-002：Monorepo 结构、五个核心共享包与依赖边界

- **状态**：已采纳
- **日期**：2026-12-07
- **相关规范**：[`AGENTS.md`](../../AGENTS.md) §2、`scripts/check-boundaries.mjs`

## 背景

SWHI System 需要长期支持 20+ 独立业务应用与未来桌面原生外壳（Tauri 2），必须从一开始就确立清晰的依赖方向、最小包拆分粒度与自动化边界防线，避免 Core 与 SDK 互相循环引用、或 Shell/React 代码渗透到 Core 和 Platform API。

## 决策

1. **包管理与任务编排**：采用 `pnpm@10.33.2` Workspace + `Turborepo`（固定 Node `22.22.2`），所有构建与测试任务通过根目录 `package.json` 脚本统一入口执行。
2. **五个共享包（严控粒度，不拆十几个微包）**：
   - `@swhi/system-contracts`：纯 TS 类型、Zod schema、协议常量与 HTTP/RPC 契约；零内部包依赖。
   - `@swhi/system-core`：无头状态机（Zustand vanilla）、应用目录/实例、窗口状态机、焦点、事件与服务生命周期；仅依赖 `@swhi/system-contracts` 与 `zustand`。
   - `@swhi/system-sdk`：第三方/内部业务 App 接入协议客户端、transport adapter、能力门面与错误类型；仅依赖 `@swhi/system-contracts` 与 `zod`，框架无关。
   - `@swhi/system-runtime`：运行环境能力契约（ports）与 Web adapter；仅依赖 `@swhi/system-contracts`，未来新增 Tauri adapter 无需改动 Core。
   - `@swhi/system-ui`：基于 Radix/shadcn primitives、Tailwind 与 Liquid Glass CSS tokens 的共享基础组件；不依赖 Core、SDK 或 Runtime。
3. **顶层应用与服务**：
   - `apps/system`：唯一 System Shell，负责 bootstrap 装配、React bindings、Application Host 与系统界面。
   - `services/platform-api`：Fastify + PostgreSQL 模块化单体，仅依赖 `@swhi/system-contracts`。
   - `examples/sdk-test-app`：独立 Vite 构建与独立 origin，仅依赖 `@swhi/system-sdk`。
4. **双层自动边界检查**：
   - ESLint 9 扁平配置针对每个包路径设置 `no-restricted-imports` 与 `no-restricted-globals`。
   - `scripts/check-boundaries.mjs` 校验工作区依赖图无环、禁止未授权包依赖、禁止跨包深层 `/src/` 引用、禁止 Phase 1 引入 Tauri/Rust 代码。

## 后果

- 任何越界依赖在 `pnpm check:boundaries` 或 `pnpm lint` 阶段即刻阻断。
- `@swhi/system-contracts` 作为单一事实来源，确保前端、SDK 与 Fastify 后端共用同一套 Zod schema，杜绝契约漂移。
