---
name: "workspace-archive-planner"
title: "工程目录分类归档与无网转换二阶段规程"
description: "扫描当前工程目录文件结构，生成分类整理归档或格式转换的二阶段待确认方案"
allowed-tools: "files.workspace.search files.workspace.organize files.workspace.convert"
---

# 工程目录分类归档与无网转换二阶段规程

适用场景：整理杂乱工程目录、批量按图纸/报告/表格归档或执行无网文档格式转换时加载。

## 标准执行步骤

1. **先盘点再规划**：优先结合当前活动目录上下文调用 `files.workspace.search` 摸清待整理文件清单与命名规律。
2. **生成二阶段预览单**：调用 `files.workspace.organize` 或 `files.workspace.convert` 生成二阶段变更预览方案（含 `planToken`），供用户核对目标路径后点击确认执行，绝不声称写操作已自动生效。
