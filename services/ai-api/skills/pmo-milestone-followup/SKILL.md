---
name: "pmo-milestone-followup"
title: "项目里程碑诊断与二阶段群催办规程"
description: "基于同源生产管理口径诊断滞后里程碑与逾期任务，并起草需真人确认的项目群催办卡"
allowed-tools: "production.management.projects_query production.management.stats production.management.tasks_query production.management.milestones_and_handoffs production.management.draft_task_followup"
---

# 项目里程碑诊断与二阶段群催办规程

适用场景：项目经理或 PMO 查询项目真实完成率、排查逾期瓶颈节点或向项目协同群发送催办提醒时加载。

## 标准执行步骤

1. **同源统计先行**：先调用 `production.management.stats` 获取与生产管理系统 100% 同源的完成率与阶段分布，严禁自行口算百分比。
2. **定位滞后根因**：结合 `production.management.milestones_and_handoffs` 与 `production.management.tasks_query` 识别逾期任务与卡点提资。
3. **二阶段催办确认**：仅在用户明确要求起草催办时调用 `production.management.draft_task_followup` 生成待确认卡片，明确提示用户点击确认后才会投递至项目群。
