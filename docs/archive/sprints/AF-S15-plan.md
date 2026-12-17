# AF-S15 · App Factory 可靠性收敛、多轮回归与设计原型预览计划

> 依据架构与代码审查建议制定，聚焦 P0 一致性与多轮回归缺口、P1 设计原型预览 / 可配置预算 / 创作工作台优化，不新增 Agent 角色或冗余编排层级。决策见 [ADR-020](../adr/ADR-020-factory-consistency-and-prototype-preview.md)。

## 范围与优先级

| 优先级 | 任务项 | 核心交付 |
| --- | --- | --- |
| **P0** | 任务完成与取消状态一致性 | `completion.ts` 磁盘先暂存 + 单事务 `FOR UPDATE` 终态竞争控制 + 预览端口咨询锁 + 异常/取消清理；`cancel.ts` 事务行锁化 |
| **P0** | 跨库发布一致性与深度健康检查 | Platform API 内部操作查询接口；`operations.ts` 按应用串行、本地失败与激活后健康失败自动补偿、启动与周期 `reconcilePendingOperations`；Gateway `/__gw/health` 深度校验 `index.html` 及全部本地 JS/CSS 资源 |
| **P0** | 多轮修改需求继承与回归验收 | `buildEffectiveRequirement` 与版本链追溯；累计产品规格 `.factory/product-spec.md` 与基线 `.factory/base-acceptance-criteria.json`；补齐 Design/Build/Review/Visual 全链路修改意见与回归校验 |
| **P1** | Design 阶段隔离原型预览 | Runner Design 通过后 best-effort 构建 `prototype-dist`；BFF `POST /internal/runner/prototype-preview` 注册 `candidate` + `prototype` 预览（不可安装）；`PreviewPanel` 立即开放原型预览 |
| **P1** | 可配置生成预算与超额处理 | 迁移 `0005` 增加 `factory_budget_settings`；`/api/v1/app-factory/budget-settings` 管理员接口与四档预设；支持 `pause_for_approval` / `fail` 超额策略与单任务 `softTokens`；更新 `runtime.env.example` 推荐默认预算 |
| **P1** | 创作工作台与能力边界优化 | Create Studio 明确适用场景与当前边界；详情页呈现累计产品规格与快捷修改建议；默认折叠原始工程日志并在进度条展示预算配额 |
| **P0（待实测）** | 真实模型九类需求对照测试 | 保留 `services/app-factory/runner/bench/` 基线工具，需在配置真实外部模型密钥与本地全栈部署环境后执行，不伪造结果 |
