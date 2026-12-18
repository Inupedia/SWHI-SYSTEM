# ADR-020：App Factory 状态一致性、多轮迭代规格继承与设计原型预览

- **状态**：Accepted
- **日期**：2026-12-12
- **关联**：[ADR-016](ADR-016-app-factory-runtime-and-release.md)、[ADR-018](ADR-018-app-factory-job-recovery.md)、[ADR-019](ADR-019-dsh-runner-orchestration.md)、[`docs/app-factory/engineering.md`](../app-factory/engineering.md)

## 背景

在完成 AF-S14 架构与代码审阅后，确认当前 App Factory 的核心分层（独立 Runner、可信门禁、统一 SDK/UI、完整生命周期）方向正确，但存在五类阻碍产品化可靠交付的关键缺口：

1. **任务完成与取消竞争及半成品版本风险**：`completion.ts` 先写入 `approved` 版本再复制制品与分配预览端口，且与 `cancel.ts` 缺少统一的行锁终态竞争控制。
2. **跨库发布一致性与健康检查薄弱**：Platform Catalog 与 Factory DB 分别提交，缺少本地写入失败/激活后健康失败的自动补偿，缺少重启及周期对账；Gateway `/__gw/health` 仅检查 `index.html` 是否存在。
3. **多轮修改规格断层**：修改任务仅对原始需求计算 `requirementSha256`，且独立设计审查与代码审查提示词未直接包含历史修改与本次修改意见，长期迭代存在遗漏新需求或丢失旧功能的回归风险。
4. **用户首次可见成果过晚**：仅在 Ship 全量验收后才提供隔离预览，未兑现架构设计中的 Design 原型预览。
5. **默认关闭预算与能力边界不明确**：默认 `FACTORY_MAX_MODEL_CALLS=0` / `MAX_TOKENS=0` / `DEADLINE_MINUTES=0`，缺少管理员可视化的生成预算与超额策略配置；创作入口未明确当前产品边界。

## 决策

1. **原子化终态提交与行锁竞争控制**
   - `completion.ts` 在数据库事务前完成只读证据核验与磁盘目录暂存（`releases/<app>/<ver>.staging-<id>` 与 `previews/<id>`）。
   - 在单一 PostgreSQL 事务中对 `factory_jobs` 加 `FOR UPDATE` 行锁，重新核对 `runner_token_hash` 与实时状态（若并发已进入 `cancelling` 则收敛为 `cancelled` 并清理暂存目录）。
   - 使用事务级咨询锁 `pg_advisory_xact_lock(21420302)` 串行分配预览端口，原子写入 `factory_versions`、`factory_previews`、`factory_jobs` 与事件，失败时整体回滚并清理暂存目录。
   - `cancel.ts` 全路径改为 `FOR UPDATE` 事务转换，避免与调度或完成回调产生双写。

2. **跨库发布补偿、启动对账与深度资源健康检查**
   - Platform API 新增内部只读查询端点 `GET /api/v1/internal/app-factory/operations/:operationId`（仅限 `factory.publisher` 服务凭据）。
   - Factory Service 发布操作按 `creation_id` 加锁串行；`publishApp` / `unpublishApp` 提交后若本地数据库写入失败或激活后健康检查失败，自动以 `${operationId}:compensate` 向 Platform API 补偿回滚至上一健康版本（或首次安装撤销激活），若补偿受阻则置为 `blocked` 交由对账任务收敛。
   - 服务启动及后台 `reconcileTick` 运行 `reconcilePendingOperations`，按 Platform 权威操作日志前向补全已提交操作或安全中止未提交操作。
   - Gateway `/__gw/health` 升级为解析 `index.html` 并验证所有本地引用的 JS/CSS 静态资源均位于发布目录内、存在且非空，返回结构化诊断字段。

3. **累计产品规格与多轮回归基线**
   - 在 `@swhi/app-factory-contracts` 中定义 `buildEffectiveRequirement(requirement, priorRefinements, feedback)`：`create` 任务保持原需求文本与摘要不变（向后兼容）；`refine` 任务沿 `base_version_id` 追溯所有已验收历史修改并合并本次修改形成累计产品规格，作为 `dispatch.ts` 与 `completion.ts` 共享的 `requirementSha256` 依据。
   - Runner 准备修改工作区时写入 `.factory/product-spec.md` 与基线 `.factory/base-acceptance-criteria.json`，并将累计修改上下文注入 Design、Build、Design Review、Code Review 与 Visual Review；静态校验对完整有效规格执行持久化断言检测（`AC-02`）与基线回归数量保护。

4. **Design 阶段隔离原型预览（`preview_stage = 'prototype'`）**
   - Design 通过独立审查后，Runner 尽最大努力构建独立 `prototype-dist`（不覆盖最终 `dist` 或 `build-report.json`，构建失败不阻塞进入 Build），经 `POST /internal/runner/prototype-preview` 注册为 `candidate` 版本与 `preview_stage = 'prototype'` 隔离预览。
   - 宿主窗口标题明确标注 `原型 · <应用名>`，正式安装与回滚门禁依然严格拒绝 `candidate` 状态；Ship 验收通过后自动撤销原型预览并替换为正式候选预览。

5. **持久化预算策略与创作工作台收敛**
   - 通过 `0005_prototype_preview_and_budget_policy.sql` 引入 `factory_budget_settings` 单例配置与 `factory_previews.preview_stage`，提供 `/api/v1/app-factory/budget-settings` 管理员配置与四档预设（轻量/标准/复杂/不限制），并支持 `pause_for_approval` / `fail` 超额策略与单任务 `softTokens` 透传。
   - `infra/app-factory/runtime.env.example` 更新为推荐非零默认预算（保留 `0` 显式关闭语义）；前端工作台默认折叠原始工程日志、在首页明确适用场景与能力边界，并在详情页突出设计原型预览、累计产品规格与快捷迭代建议。

## 后果

- 任务取消、完成、安装、回滚、卸载在单机崩溃与并发竞争下均保持跨库最终一致，且不留下孤立 `approved` 版本或空壳制品。
- 多轮修改具备端到端的需求哈希绑定与回归核对依据，防止“改了新功能丢了旧功能”。
- 用户可在 Design 完成后数分钟内于隔离系统窗口提前体验原型，同时正式交付门禁与安全隔离边界零妥协。
