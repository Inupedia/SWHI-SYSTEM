-- 0021_app_ai_tools_and_files_context.sql
-- 1. Grant `context:write` capability to `files.workspace` so Files publishes live folder & selection context to Host Spotlight.
-- 2. Register SDK `aiTools` declarations on `files.workspace` and `production.management` manifests.

DO $$
DECLARE
  files_caps CONSTANT TEXT[] := ARRAY['context:write'];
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
      "description": "统计当前用户负责或参与的生产项目数量、任务完成率、各状态任务分布及逾期情况（支持单项目或全盘统计）",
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
    }
  ]'::jsonb;
BEGIN
  UPDATE apps
  SET manifest = jsonb_set(
        jsonb_set(
          manifest,
          '{capabilities}',
          (
            SELECT jsonb_agg(DISTINCT cap ORDER BY cap)
            FROM (
              SELECT jsonb_array_elements_text(COALESCE(manifest->'capabilities', '[]'::jsonb)) AS cap
              UNION
              SELECT unnest(files_caps) AS cap
            ) merged
          )
        ),
        '{aiTools}',
        files_ai_tools
      ),
      revision = revision + 1,
      updated_at = now()
  WHERE id = 'files.workspace';

  UPDATE app_grants
  SET allowed_capabilities = (
        SELECT array_agg(DISTINCT cap ORDER BY cap)
        FROM (
          SELECT unnest(allowed_capabilities) AS cap
          UNION
          SELECT unnest(files_caps) AS cap
        ) merged
      ),
      updated_at = now()
  WHERE app_id = 'files.workspace'
    AND NOT (allowed_capabilities @> files_caps);

  UPDATE apps
  SET manifest = jsonb_set(manifest, '{aiTools}', pm_ai_tools),
      revision = revision + 1,
      updated_at = now()
  WHERE id = 'production.management';
END
$$;
