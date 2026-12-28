-- 0024_ai_runtime_v2_tools_and_context.sql
-- 1. Upgrade `files.workspace` (7 AI tools) and `production.management` (5 AI tools) manifests with specialist document/collaboration & PMO workflow tools.
-- 2. Grant `context:read` to `system.message` and `context:read` + `files:pick/preview/reveal` to `ai.workspace` for Personal AI Workbench & cross-window Context Pill.

DO $$
DECLARE
  msg_caps CONSTANT TEXT[] := ARRAY['context:read'];
  ai_caps CONSTANT TEXT[] := ARRAY['context:read', 'files:pick', 'files:preview', 'files:reveal'];

  files_ai_tools CONSTANT JSONB := '[
    {
      "id": "files.workspace.search",
      "title": "多维智能搜索文件",
      "description": "按关键词、文件类别（CAD图纸/文档/表格/演示/图片/压缩包/文件夹）、扩展名、空间或当前目录范围、大小与修改时间搜索授权文件",
      "kind": "query",
      "executionTarget": "backend",
      "resultRenderer": "file-list",
      "inputSchema": {
        "properties": {
          "query": { "type": "string", "description": "文件名关键词（留空则按分类/目录条件筛选）", "maxLength": 160 },
          "category": { "type": "string", "description": "文件类别过滤", "enum": ["all", "drawing", "document", "spreadsheet", "presentation", "image", "archive", "folder"], "default": "all" },
          "extension": { "type": "string", "description": "精确扩展名（不带点，如 pdf、dwg、xlsx）", "maxLength": 16 },
          "locationId": { "type": "string", "description": "限定空间 ID（如 space.personal、space.project）", "maxLength": 64 },
          "folderId": { "type": "string", "description": "限定目录节点 UUID（递归搜索子目录）", "maxLength": 64 },
          "useCurrentFolder": { "type": "boolean", "description": "是否限定在当前打开的文件目录内搜索（用户说“这里/当前目录”时设为 true）" },
          "minSizeMb": { "type": "number", "description": "最小文件体积（MB）", "minimum": 0, "maximum": 10240 },
          "updatedWithinDays": { "type": "integer", "description": "最近 N 天内更新的文件", "minimum": 1, "maximum": 3650 },
          "favoritesOnly": { "type": "boolean", "description": "仅搜索我的收藏文件" },
          "sortBy": { "type": "string", "description": "排序方式", "enum": ["updated_desc", "size_desc", "name_asc"], "default": "updated_desc" },
          "limit": { "type": "integer", "description": "最多返回条数（1-25）", "minimum": 1, "maximum": 25, "default": 12 }
        },
        "required": []
      }
    },
    {
      "id": "files.workspace.stats",
      "title": "目录与空间文件统计",
      "description": "对当前打开目录、指定文件夹或用户全部授权空间进行文件数量、总占用体积、格式分布占比及 Top 大文件聚合统计",
      "kind": "query",
      "executionTarget": "backend",
      "resultRenderer": "stats",
      "inputSchema": {
        "properties": {
          "scope": { "type": "string", "description": "统计范围：current（当前打开目录/空间）、folder（指定 folderId）、location（指定空间）、all（全部授权空间）", "enum": ["current", "folder", "location", "all"], "default": "current" },
          "locationId": { "type": "string", "description": "当 scope=location 时的空间 ID", "maxLength": 64 },
          "folderId": { "type": "string", "description": "当 scope=folder 时的目录 UUID", "maxLength": 64 }
        },
        "required": []
      }
    },
    {
      "id": "files.workspace.preview_or_open",
      "title": "打开文件预览或定位目录",
      "description": "按文件节点 UUID 或文件名检索定位用户有权访问的文件，并在桌面直接拉起文件预览窗（Quick Look）或在文件管理器中定位高亮",
      "kind": "ui_action",
      "executionTarget": "backend",
      "resultRenderer": "file-list",
      "inputSchema": {
        "properties": {
          "nodeId": { "type": "string", "description": "目标文件或文件夹的精确 UUID（已知时优先传入）", "maxLength": 64 },
          "query": { "type": "string", "description": "未知 UUID 时按文件名关键词匹配目标文件", "maxLength": 160 },
          "action": { "type": "string", "description": "操控动作：preview（弹出文件预览窗）、reveal（在文件目录树中定位高亮）、open_folder（打开目标文件夹）", "enum": ["preview", "reveal", "open_folder"], "default": "preview" }
        },
        "required": []
      }
    },
    {
      "id": "files.workspace.read_document",
      "title": "读取技术报告与文档正文",
      "description": "读取用户有权访问的技术报告、设计说明、计算表格或规范文档正文与章节结构（支持 docx/odt/xlsx/xls/ods/csv/md/txt/json/pdf），可按章节关键词定向提取供逐条校审核对",
      "kind": "query",
      "executionTarget": "backend",
      "resultRenderer": "markdown",
      "inputSchema": {
        "properties": {
          "nodeId": { "type": "string", "description": "目标文档节点精确 UUID（已知时优先传入；留空时取当前选中文档或按 query 检索）", "maxLength": 64 },
          "query": { "type": "string", "description": "未指定 nodeId 时按文件名关键词匹配目标文档", "maxLength": 160 },
          "sectionQuery": { "type": "string", "description": "可选章节标题或正文关键词（如“消能防冲”“水文气象”“投资概算”），优先提取匹配章节及上下文", "maxLength": 120 },
          "maxChars": { "type": "integer", "description": "单次提取最大字符数（1000-16000，默认 8000）", "minimum": 1000, "maximum": 16000, "default": 8000 }
        },
        "required": []
      }
    },
    {
      "id": "files.workspace.inspect_collaboration",
      "title": "核查提资锁与跨专业版本依赖",
      "description": "核查目标文件或当前选中文件的版本状态、独占编辑锁（CAD/WPS Checkout）、正式提资冻结锁（Submission Hold）以及跨专业上下游引用依赖是否因上游升版而需复核（review_needed）",
      "kind": "query",
      "executionTarget": "backend",
      "resultRenderer": "resource-list",
      "inputSchema": {
        "properties": {
          "nodeId": { "type": "string", "description": "待核查文件 UUID（留空时检查当前勾选文件或按 query 定位）", "maxLength": 64 },
          "query": { "type": "string", "description": "按文件名关键词定位待核查文件", "maxLength": 160 }
        },
        "required": []
      }
    },
    {
      "id": "files.workspace.organize",
      "title": "智能整理目录与批量归档",
      "description": "对当前目录或指定文件夹生成智能整理方案预览（按文件类型建夹归类、按月份归档、按扩展名归类、归入新子文件夹或批量规范重命名），经用户确认后一键落盘",
      "kind": "mutation",
      "executionTarget": "backend",
      "resultRenderer": "mutation-plan",
      "inputSchema": {
        "properties": {
          "strategy": { "type": "string", "description": "整理策略：by_category（按图纸/文档/表格等类型建夹归类）、by_month（按修改年月归档）、by_extension（按扩展名建夹）、move_to_folder（移入指定子目录）、batch_rename（批量前缀/替换重命名）", "enum": ["by_category", "by_month", "by_extension", "move_to_folder", "batch_rename"], "default": "by_category" },
          "locationId": { "type": "string", "description": "目标空间 ID（默认取当前打开空间或个人空间）", "maxLength": 64 },
          "folderId": { "type": "string", "description": "待整理目录 UUID（留空取当前打开目录或空间根目录）", "maxLength": 64 },
          "onlySelected": { "type": "boolean", "description": "是否仅整理当前界面勾选的文件" },
          "targetFolderName": { "type": "string", "description": "当 strategy=move_to_folder 时的新建/目标子文件夹名称", "maxLength": 80 },
          "renamePrefix": { "type": "string", "description": "当 strategy=batch_rename 时添加的名称前缀", "maxLength": 40 },
          "replaceFrom": { "type": "string", "description": "当 strategy=batch_rename 时要替换的原文本", "maxLength": 40 },
          "replaceTo": { "type": "string", "description": "当 strategy=batch_rename 时替换为的新文本", "maxLength": 40 }
        },
        "required": []
      }
    },
    {
      "id": "files.workspace.convert",
      "title": "文件格式转换与打包解压",
      "description": "基于无网安全沙箱转换或打包文件：支持 Office 文档/表格/演示转 PDF、CAD DWG 转 DXF、Excel/CSV/JSON/Markdown 表格互转、多文件打包为 ZIP 及解压 ZIP，先生成预览确认单，确认后写入目录并支持直接预览",
      "kind": "mutation",
      "executionTarget": "backend",
      "resultRenderer": "mutation-plan",
      "inputSchema": {
        "properties": {
          "targetFormat": { "type": "string", "description": "目标格式：pdf（Office/表格/PPT转PDF）、dxf（DWG转DXF）、csv（表格转CSV）、json（表格/CSV转JSON）、md（表格/CSV转Markdown表）、zip（打包压缩为ZIP）、unzip（解压ZIP到子文件夹）", "enum": ["pdf", "dxf", "csv", "json", "md", "zip", "unzip"] },
          "nodeIds": { "type": "string_array", "description": "源文件或目录 UUID 列表（留空时优先取当前界面已勾选文件或按 query 匹配）", "maxItems": 30 },
          "query": { "type": "string", "description": "未指定 nodeIds 且未勾选文件时，按文件名查找待转换源文件", "maxLength": 160 },
          "outputName": { "type": "string", "description": "可选自定义输出文件名或压缩包名（无需路径）", "maxLength": 120 },
          "destinationLocationId": { "type": "string", "description": "可选输出空间 ID（默认存入源文件所在可写目录，只读空间自动存入个人空间）", "maxLength": 64 },
          "destinationFolderId": { "type": "string", "description": "可选输出目录 UUID", "maxLength": 64 }
        },
        "required": ["targetFormat"]
      }
    }
  ]'::jsonb;

  pm_ai_tools CONSTANT JSONB := '[
    {
      "id": "production.management.projects_query",
      "title": "检索生产工程项目",
      "description": "按项目名称、项目编号、状态（进行中/已关闭）或流域地区检索当前用户有权访问的生产项目及阶段进度",
      "kind": "query",
      "executionTarget": "backend",
      "resultRenderer": "resource-list",
      "inputSchema": {
        "properties": {
          "query": { "type": "string", "description": "项目名称、编号或地区关键词", "maxLength": 120 },
          "status": { "type": "string", "description": "项目状态过滤", "enum": ["all", "进行中", "已关闭"], "default": "all" },
          "limit": { "type": "integer", "description": "返回条数（1-20）", "minimum": 1, "maximum": 20, "default": 10 }
        },
        "required": []
      }
    },
    {
      "id": "production.management.stats",
      "title": "生产项目与任务统计",
      "description": "统计当前用户负责或参与的生产项目数量、任务完成率（自动排除已终止任务）、各状态任务分布及逾期情况（支持单项目或全盘统计）",
      "kind": "query",
      "executionTarget": "backend",
      "resultRenderer": "stats",
      "inputSchema": {
        "properties": {
          "projectId": { "type": "string", "description": "可选指定项目 ID（留空时若当前窗口正在查看某项目则统计该项目，否则统计全盘）", "maxLength": 80 },
          "portfolioAll": { "type": "boolean", "description": "是否强制统计用户全部授权项目组合" }
        },
        "required": []
      }
    },
    {
      "id": "production.management.tasks_query",
      "title": "检索生产任务与校审进度",
      "description": "按项目、关键词、是否逾期或未完成状态检索生产设计/校审任务清单及截止日期",
      "kind": "query",
      "executionTarget": "backend",
      "resultRenderer": "resource-list",
      "inputSchema": {
        "properties": {
          "projectId": { "type": "string", "description": "限定项目 ID", "maxLength": 80 },
          "query": { "type": "string", "description": "任务名称关键词", "maxLength": 120 },
          "overdueOnly": { "type": "boolean", "description": "仅看已逾期任务" },
          "openOnly": { "type": "boolean", "description": "仅看未完成任务", "default": true },
          "limit": { "type": "integer", "description": "返回条数（1-25）", "minimum": 1, "maximum": 25, "default": 12 }
        },
        "required": []
      }
    },
    {
      "id": "production.management.milestones_and_handoffs",
      "title": "查询项目里程碑与跨专业提资",
      "description": "查询指定生产项目（或当前活动项目）的阶段节点、里程碑达成/滞后状态、跨专业提资单（待接收/退回/已接收）及近期校审退回意见",
      "kind": "query",
      "executionTarget": "backend",
      "resultRenderer": "resource-list",
      "inputSchema": {
        "properties": {
          "projectId": { "type": "string", "description": "项目 ID（留空时自动取当前项目群或当前打开的生产项目上下文）", "maxLength": 80 },
          "includeCompletedMilestones": { "type": "boolean", "description": "是否包含已完成的里程碑（默认 false 聚焦未完成与风险节点）", "default": false }
        },
        "required": []
      }
    },
    {
      "id": "production.management.draft_task_followup",
      "title": "生成逾期任务催办提醒并投递项目群",
      "description": "针对指定生产项目的逾期或待办任务生成结构化 PMO 进度催办单预览（列出责任人、专业、截止日期与催办说明），经用户点击确认后投递至该项目协同群",
      "kind": "mutation",
      "executionTarget": "backend",
      "resultRenderer": "mutation-plan",
      "inputSchema": {
        "properties": {
          "projectId": { "type": "string", "description": "目标项目 ID（留空时取当前项目群或活动窗口项目上下文）", "maxLength": 80 },
          "overdueOnly": { "type": "boolean", "description": "是否仅催办已逾期任务（默认 true；若无逾期任务可设为 false 催办临近待办）", "default": true },
          "note": { "type": "string", "description": "可选催办协调说明（如节点要求或跨专业配合提示）", "maxLength": 400 }
        },
        "required": []
      }
    }
  ]'::jsonb;
BEGIN
  UPDATE apps
  SET manifest = jsonb_set(manifest, '{aiTools}', files_ai_tools),
      revision = revision + 1,
      updated_at = now()
  WHERE id = 'files.workspace';

  UPDATE apps
  SET manifest = jsonb_set(manifest, '{aiTools}', pm_ai_tools),
      revision = revision + 1,
      updated_at = now()
  WHERE id = 'production.management';

  UPDATE apps
  SET manifest = jsonb_set(
        manifest,
        '{capabilities}',
        (
          SELECT jsonb_agg(DISTINCT cap ORDER BY cap)
          FROM (
            SELECT jsonb_array_elements_text(COALESCE(manifest->'capabilities', '[]'::jsonb)) AS cap
            UNION
            SELECT unnest(msg_caps) AS cap
          ) merged
        )
      ),
      revision = revision + 1,
      updated_at = now()
  WHERE id = 'system.message';

  UPDATE app_grants
  SET allowed_capabilities = (
        SELECT array_agg(DISTINCT cap ORDER BY cap)
        FROM (
          SELECT unnest(allowed_capabilities) AS cap
          UNION
          SELECT unnest(msg_caps) AS cap
        ) merged
      ),
      updated_at = now()
  WHERE app_id = 'system.message'
    AND NOT (allowed_capabilities @> msg_caps);

  UPDATE apps
  SET manifest = jsonb_set(
        jsonb_set(
          manifest,
          '{description}',
          '"个人 AI 协同工作台、企业专业智能体目录与全平台模型连接、配额审计治理中心"'::jsonb
        ),
        '{capabilities}',
        (
          SELECT jsonb_agg(DISTINCT cap ORDER BY cap)
          FROM (
            SELECT jsonb_array_elements_text(COALESCE(manifest->'capabilities', '[]'::jsonb)) AS cap
            UNION
            SELECT unnest(ai_caps) AS cap
          ) merged
        )
      ),
      revision = revision + 1,
      updated_at = now()
  WHERE id = 'ai.workspace';

  UPDATE app_grants
  SET allowed_capabilities = (
        SELECT array_agg(DISTINCT cap ORDER BY cap)
        FROM (
          SELECT unnest(allowed_capabilities) AS cap
          UNION
          SELECT unnest(ai_caps) AS cap
        ) merged
      ),
      updated_at = now()
  WHERE app_id = 'ai.workspace'
    AND NOT (allowed_capabilities @> ai_caps);
END
$$;
