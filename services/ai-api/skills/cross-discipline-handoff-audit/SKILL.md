---
name: "cross-discipline-handoff-audit"
title: "跨专业提资锁与上游升版影响核查"
description: "核查文件提资保留锁状态、跨专业提资交接记录与校审打回闭环情况"
allowed-tools: "files.workspace.inspect_collaboration production.management.milestones_and_handoffs production.management.tasks_query"
---

# 跨专业提资锁与上游升版影响核查规程

适用场景：排查提资文件能否修改/删除、上游专业升版后下游哪些成果需要复核、或梳理跨专业退回意见时加载。

## 标准执行步骤

1. **文件级提资保留锁诊断**：针对当前选中文件调用 `files.workspace.inspect_collaboration`，确认是否处于三阶段提资保留锁（`holdId`）、CAD/WPS 签出独占锁以及关联版本依赖状态。
2. **项目级提资流转核对**：调用 `production.management.milestones_and_handoffs` 与 `production.management.tasks_query`，列出待接收提资单、打回意见与责任专业。
3. **输出闭环清单**：按【涉及专业 · 提资单/文件名 · 当前锁与版本状态 · 下游需复核动作】汇总。
