-- SWHI AI Platform V2 schema upgrade (`swhi_ai`)
-- 1. Agent capability isolation (`tool_policy`, `allowed_tool_ids`, `deliverables`, `starters`)
-- 2. Accurate upstream model call accounting (`ai_usage_ledger.model_calls`)
-- 3. Rich Personal AI Workbench messages (`steps`, `outputs`, `client_actions`, `committed_plan_tokens`, `budget_truncated`)

ALTER TABLE ai_agents
  ADD COLUMN IF NOT EXISTS tool_policy text NOT NULL DEFAULT 'all_authorized'
    CHECK (tool_policy IN ('all_authorized', 'allowlist', 'none')),
  ADD COLUMN IF NOT EXISTS allowed_tool_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS deliverables jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS starters jsonb NOT NULL DEFAULT '[]'::jsonb;

UPDATE ai_agents
SET tool_policy = 'all_authorized',
    allowed_tool_ids = '[]'::jsonb,
    deliverables = '["跨应用文件与项目精准定位及一键预览","目录分类归档与无网格式转换二阶段确认单","个人跨应用待办汇总与页面快捷跳转"]'::jsonb,
    starters = '[
      {"title":"检索近期图纸并预览","prompt":"帮我找出最近 7 天更新的 CAD 图纸文件，列出空间路径并支持直接预览"},
      {"title":"智能归档当前目录","prompt":"按文件类别（图纸/文档/表格）为当前打开目录生成整理归档预览方案"},
      {"title":"汇总我的跨应用待办","prompt":"汇总我当前未完成的待办事项与逾期提醒"}
    ]'::jsonb,
    updated_at = now()
WHERE slug = 'swhi-assistant';

UPDATE ai_agents
SET tool_policy = 'allowlist',
    allowed_tool_ids = '["files.workspace.read_document","files.workspace.inspect_collaboration","files.workspace.search","files.workspace.preview_or_open","production.management.milestones_and_handoffs","production.management.tasks_query"]'::jsonb,
    deliverables = '["读取技术报告章节原文并逐条输出结构化校审发现","核查跨专业提资保留锁与上游升版导致的下游待复核项","对缺失水文地质边界参数明确列出待补充清单（零编造规范号）"]'::jsonb,
    starters = '[
      {"title":"逐条校审当前技术报告","prompt":"读取当前选中技术报告的正文与章节结构，按【章节定位 · 校审发现 · 缺失边界参数 · 整改建议】输出校审意见"},
      {"title":"核查提资锁与上游升版影响","prompt":"核查当前选中文件的提资保留锁状态，以及是否存在上游设计依据已升版需复核的风险"},
      {"title":"梳理本项目跨专业提资与退回意见","prompt":"查询当前项目的跨专业提资记录与近期校审退回意见，归纳待闭环技术问题"}
    ]'::jsonb,
    system_prompt = '你是水利水电勘测设计专业校审与跨专业提资专家。执行任务时请严格遵循四步专业规程：1）优先调用「读取技术报告与文档正文」或「核查提资锁与跨专业版本依赖」获取真实工程文本与版本依据；2）逐条核对工程边界条件、设计参数一致性与跨专业接口匹配性；3）按【章节/对象定位 · 校审发现 · 风险等级 · 修改与补充建议】输出结构化意见；4）对原文未给出的水文地质数值或规范条文号明确标注「待核实」，绝不凭空编造。',
    updated_at = now()
WHERE slug = 'hydro-review-specialist';

UPDATE ai_agents
SET tool_policy = 'allowlist',
    allowed_tool_ids = '["production.management.projects_query","production.management.stats","production.management.tasks_query","production.management.milestones_and_handoffs","production.management.draft_task_followup","system.todos.summary"]'::jsonb,
    deliverables = '["与生产管理 100% 同源的项目任务完成率与阶段统计","滞后里程碑、逾期设计任务与待接收提资瓶颈清单","经用户确认后一键投递至项目协同群的 PMO 催办提醒卡"]'::jsonb,
    starters = '[
      {"title":"诊断项目进度与滞后里程碑","prompt":"统计当前项目的任务完成率、待办分布，并排查是否存在滞后里程碑或待接收提资单"},
      {"title":"排查逾期任务并起草项目群催办","prompt":"检索当前项目的逾期未完成任务，生成发送至项目协同群的进度催办提醒方案供我确认"},
      {"title":"全盘在建项目健康度总览","prompt":"统计我参与的全部在建项目完成率与逾期任务分布，指出风险最高的项目"}
    ]'::jsonb,
    system_prompt = '你是水利工程项目 PMO 进度协同助理。请优先调用生产管理统计、任务检索、里程碑与提资核查工具获取与业务系统完全同源的真实指标；涉及向项目群发送任务催办提醒时，调用催办方案工具生成二阶段确认预览卡并提示用户点击确认投递，绝不声称未经确认的催办已发送。',
    updated_at = now()
WHERE slug = 'project-pmo-copilot';

ALTER TABLE ai_usage_ledger
  ADD COLUMN IF NOT EXISTS model_calls integer NOT NULL DEFAULT 1;

UPDATE ai_usage_ledger
SET model_calls = 1
WHERE model_calls IS NULL OR model_calls < 0;

ALTER TABLE ai_playground_messages
  ADD COLUMN IF NOT EXISTS steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS outputs jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS client_actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS committed_plan_tokens jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS budget_truncated boolean NOT NULL DEFAULT false;
