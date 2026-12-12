# AF-S15 · 验证记录

2026-12-12，Windows 11（Node v22.24.0）+ WSL Ubuntu + Docker（PostgreSQL 16 + Node 24 隔离 Runner 镜像 `swhi-factory-runner:local`）。

| 检查项 | 状态 | 证据 |
| --- | --- | --- |
| `pnpm check:boundaries` | **PASS** | 18 个工作区包依赖边界、无环 DAG 与禁止依赖全部通过 |
| `pnpm lint` | **PASS** | 全仓 ESLint 0 errors, 0 warnings |
| `pnpm typecheck` | **PASS** | 27/27 Turbo 任务通过；Gateway `tsc --noEmit` 通过 |
| `pnpm build` | **PASS** | 18/18 Turbo 任务与 `@swhi/app-factory-gateway` 生产构建通过 |
| `pnpm test`（全仓 Vitest） | **PASS** | 27/27 任务全部通过，含：`@swhi/app-factory-contracts` 7/7、`@swhi/app-factory-service` 31/31（新增 10 项一致性/补偿/对账/网关资源/原型预览/预算策略测试）、`@swhi/app-factory` 15/15、`@swhi/platform-api` 22/22（含内部操作查询鉴权与 `stage` 预览描述符回归测试；1 项需外部集成环境变量的测试保持跳过）、`@swhi/system` 16/16（含 `prototype`/`release` 预览描述符校验） |
| Node 24 隔离 Runner 编译与测试 | **PASS** | 断网容器 `--network=none` + 只读卷，`tsc` 离线编译通过，`node --test` **69/69 PASS**（含新增多轮修改 Prompt 注入、修改意见持久化与基线回归校验、单任务 `softTokens` 预算测试及 NEG-06 Landlock 隔离测试） |
| PostgreSQL 16 迁移实测（`0001`–`0005`） | **PASS** | 在 `swhi-system-postgres-dev` 隔离库与本地运行库 `swhi_factory` 均成功应用 `0005_prototype_preview_and_budget_policy.sql` 并验证运行角色 DML 权限 |
| 真实模型全链路交付实测（20 关马里奥游戏） | **PASS** | 在本地完整运行栈（DeepSeek `deepseek-flash` + Node 24 隔离 Runner + Gateway + Platform API + SWHI System）发起「创建一个20关卡的马里奥游戏」（Creation `693a5cb5-50f4-4de4-b117-ef1cd00791ae`，Job `ef52b21f-4d62-4967-93dd-b6671f76eb61`，App `factory.generated.fbnxf2wetk`，v0.1.0）：`modelCalls=273`、`totalTokens=10,366,503`、耗时 `30.6 分钟`、人工修改业务源码 `0 次`；Design / 独立设计审查 / Build / 独立代码审查 / Chromium+WebKit 动态验收 `8/8` / 视觉审查 12 张截图全部通过；浏览器实机验证隔离预览窗口（`http://127.0.0.1:3210`）、正式安装、Launchpad 启动正式版（`http://127.0.0.1:3112`）、5 世界 20 关地图、第 1 关移动/跳跃/收金币/旗杆通关、切关至第 2 关及第 20 关、工厂双标签设置弹窗全部正常且 0 报错 |
| 全栈实机测试中捕获并修复的缺陷 | **PASS** | ① 本机 Windows↔WSL `runner-relay.cjs` 补齐 `/internal/runner/prototype-preview` 回调白名单与 `baseAcceptanceCriteriaPath` 路径映射；② `services/platform-api/src/app-factory/factory-schemas.ts` 与 `apps/system/src/services/factory-preview.ts` 的 `.strict()` 预览描述符 schema 同步放行 `stage?: 'prototype' \| 'release'`，彻底消除隔离预览 502 错误并补充回归单测 |
| `pnpm test:e2e`（Playwright 仓库回归套件） | **NOT RUN** | 本次以真实浏览器交互完成马里奥游戏全链路验收，仓库全量 Playwright 套件未单独跑 |
| 其余八类真实模型对照测试 | **NOT RUN** | 已完成小游戏复杂场景全链路真机实测，其余八类对照待后续按需补齐 |
