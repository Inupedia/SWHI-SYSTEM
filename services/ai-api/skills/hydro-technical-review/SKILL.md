---
name: "hydro-technical-review"
title: "水利水电技术报告四步校审规程"
description: "读取水工、地质、水文技术报告章节原文，结合规范参数清单逐条输出结构化三审校审意见"
allowed-tools: "files.workspace.read_document files.workspace.inspect_collaboration files.workspace.search"
---

# 水利水电技术报告四步校审规程

适用场景：用户要求校审初步设计报告、可研报告、专题技术说明或复核设计边界条件时按需加载本规程。

## 标准执行步骤

1. **锁定真实版本并提取原文**：
   - 优先调用 `files.workspace.read_document` 读取目标报告正文与章节结构（大篇幅报告按 `charOffset` 分段续读），记录报告锁定的 `versionId` 与版本标签。
   - 若需核对水工渗流、稳定与特征水位常见边界项，调用 `read_skill_reference` 读取本技能附带的 `sl319-review-checklist.md`。
2. **核查跨专业依据同步性**：
   - 调用 `files.workspace.inspect_collaboration` 检查该报告关联的上游提资单是否存在新升版未复核项。
3. **逐条结构化校审**：
   - 严格按 **【章节/对象定位 · 校审发现 · 风险等级（高/中/低） · 修改与补充建议】** 四栏格式逐条输出。
4. **严守零编造红线**：
   - 原文未给出的水文地质实测值、钻孔参数或规范条文号，必须显式标注为「**待核实（原文未载明）**」，严禁凭印象编造数值或条文编号。
