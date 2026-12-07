# S1 Plan — Monorepo 与工程基线

> **阶段**：Sprint 1  
> **参考计划**：`plan.md` §3.2、§4、§5、§12 (T02, T03)、§13  
> **日期**：2026-12-07

## 1. 目标与范围

1. 建立 pnpm Workspace + Turborepo Monorepo 与统一根命令（`dev`、`build`、`lint`、`typecheck`、`test`、`test:e2e`、`check:boundaries`、`check`、`db:migrate`、`bootstrap:admin`）。
2. 建立五个共享核心包：`@swhi/system-contracts`、`@swhi/system-core`、`@swhi/system-sdk`、`@swhi/system-runtime`、`@swhi/system-ui`，使用明确的 `exports` 与独立 `tsconfig.json` / `tsup` 或 `tsc` 构建。
3. 建立 `apps/system`、`services/platform-api` 与 `examples/sdk-test-app` 的初始可构建工程，将 ThanasOS 的 Liquid Glass 视觉语言与桌面交互基线洁净迁入 `apps/system` 与 `packages/system-ui`（不带入未授权资产与虚假仿真功能）。
4. 建立自动化边界检查脚本 `scripts/check-boundaries.mjs`、ESLint 9 扁平配置（含 `no-restricted-imports`）以及 `.github/workflows/ci.yml`。
5. 产出 `docs/adr/ADR-002-monorepo-and-package-boundaries.md` 并完成 T02、T03 初版验证。

## 2. 退出门槛（Exit Gate）

- [ ] `pnpm install --frozen-lockfile`、`pnpm check:boundaries`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build` 全部通过。
- [ ] T03 初版：Core 与 SDK 无 React/DOM/业务 App 依赖，包依赖图无环，跨包无深层 `../../src` 引用。
- [ ] `apps/system` 可本地构建并渲染桌面壳（保留 Liquid Glass 视觉质感，无假业务数据与未授权商标资产）。
- [ ] `docs/adr/ADR-002-monorepo-and-package-boundaries.md`、`docs/sprints/S1-validation.md`、`docs/progress.md` 更新完成。
