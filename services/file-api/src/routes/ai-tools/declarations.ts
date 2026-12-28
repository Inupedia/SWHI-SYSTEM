import {
  AppAiToolDeclarationSchema,
  type AiActiveWorkspaceContext,
  type AppAiToolDeclaration,
  type FileRef,
} from '@swhi/system-contracts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FileSemanticCategory =
  | 'drawing'
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'image'
  | 'archive'
  | 'other';

export const CATEGORY_EXTENSIONS: Readonly<Record<Exclude<FileSemanticCategory, 'other'>, readonly string[]>> = {
  drawing: ['dwg', 'dxf'],
  document: ['pdf', 'doc', 'docx', 'odt', 'txt', 'md', 'rtf'],
  spreadsheet: ['xls', 'xlsx', 'ods', 'csv'],
  presentation: ['ppt', 'pptx', 'odp'],
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz'],
};

export const CATEGORY_LABELS: Readonly<Record<FileSemanticCategory, string>> = {
  drawing: 'CAD 图纸',
  document: '文档资料',
  spreadsheet: '数据表格',
  presentation: '演示文稿',
  image: '图片素材',
  archive: '压缩归档',
  other: '其他文件',
};

export const CATEGORY_FOLDER_NAMES: Readonly<Record<FileSemanticCategory, string>> = {
  drawing: '01-图纸文件',
  document: '02-文档报告',
  spreadsheet: '03-数据表格',
  presentation: '04-汇报演示',
  image: '05-图片资料',
  archive: '06-压缩归档',
  other: '07-其他文件',
};

export function classifyFileCategory(extensionRaw: string | null | undefined): FileSemanticCategory {
  const ext = (extensionRaw ?? '').trim().toLowerCase().replace(/^\./, '');
  for (const [cat, list] of Object.entries(CATEGORY_EXTENSIONS) as Array<
    [Exclude<FileSemanticCategory, 'other'>, readonly string[]]
  >) {
    if (list.includes(ext)) return cat;
  }
  return 'other';
}

export function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function buildLatestFileRef(nodeId: string): FileRef {
  return {
    v: 1,
    resourceId: nodeId,
    revision: { mode: 'latest' },
  };
}

export function buildPinnedOrLatestFileRef(
  nodeId: string,
  versionId?: string | null
): FileRef {
  if (versionId && UUID_RE.test(versionId)) {
    return {
      v: 1,
      resourceId: nodeId,
      revision: { mode: 'pinned', versionId },
    };
  }
  return buildLatestFileRef(nodeId);
}

export interface FilesContextHints {
  locationId: string | null;
  folderId: string | null;
  selectedIds: string[];
  selectionTruncated: boolean;
  label: string | null;
  pinnedVersionsByNodeId: Record<string, string>;
}

export function extractFilesContextHints(
  activeContext: AiActiveWorkspaceContext | null | undefined
): FilesContextHints {
  if (!activeContext || activeContext.appId !== 'files.workspace') {
    return {
      locationId: null,
      folderId: null,
      selectedIds: [],
      selectionTruncated: false,
      label: null,
      pinnedVersionsByNodeId: {},
    };
  }
  const attrs = activeContext.context.attributes ?? {};
  const locationId =
    typeof attrs.locationId === 'string' && attrs.locationId.trim()
      ? attrs.locationId.trim()
      : null;
  const folderId =
    typeof attrs.folderId === 'string' && UUID_RE.test(attrs.folderId.trim())
      ? attrs.folderId.trim()
      : activeContext.context.type === 'files.folder' && UUID_RE.test(activeContext.context.id)
        ? activeContext.context.id
        : null;

  const directIds = Array.isArray(activeContext.context.selectionIds)
    ? activeContext.context.selectionIds.map((s) => s.trim()).filter((s) => UUID_RE.test(s))
    : [];
  const rawSelected = typeof attrs.selectedIds === 'string' ? attrs.selectedIds : '';
  const fallbackIds =
    directIds.length > 0
      ? directIds
      : rawSelected
          .split(',')
          .map((s) => s.trim())
          .filter((s) => UUID_RE.test(s));
  const selectedIds = [...new Set(fallbackIds)];
  if (
    selectedIds.length === 0 &&
    activeContext.context.type === 'files.selection' &&
    UUID_RE.test(activeContext.context.id)
  ) {
    selectedIds.push(activeContext.context.id);
  }
  const declaredCount =
    typeof attrs.selectedCount === 'number' && Number.isFinite(attrs.selectedCount)
      ? attrs.selectedCount
      : selectedIds.length;
  const selectionTruncated =
    Boolean(activeContext.context.selectionTruncated) ||
    (selectedIds.length > 0 && declaredCount > selectedIds.length);

  const pinnedVersionsByNodeId: Record<string, string> = {};
  if (Array.isArray(activeContext.pinnedFiles)) {
    for (const ref of activeContext.pinnedFiles) {
      if (
        ref &&
        UUID_RE.test(ref.resourceId) &&
        ref.revision.mode === 'pinned' &&
        UUID_RE.test(ref.revision.versionId)
      ) {
        pinnedVersionsByNodeId[ref.resourceId] = ref.revision.versionId;
      }
    }
  }
  if (Array.isArray(activeContext.referencedObjects)) {
    for (const obj of activeContext.referencedObjects) {
      if (obj && UUID_RE.test(obj.id) && obj.versionId && UUID_RE.test(obj.versionId)) {
        pinnedVersionsByNodeId[obj.id] = obj.versionId;
      }
    }
  }
  if (typeof attrs.pinnedVersionMap === 'string' && attrs.pinnedVersionMap.trim()) {
    for (const pair of attrs.pinnedVersionMap.split(',')) {
      const [nid, vid] = pair.split(':').map((s) => s.trim());
      if (nid && vid && UUID_RE.test(nid) && UUID_RE.test(vid) && !pinnedVersionsByNodeId[nid]) {
        pinnedVersionsByNodeId[nid] = vid;
      }
    }
  }
  if (
    typeof attrs.pinnedVersionId === 'string' &&
    UUID_RE.test(attrs.pinnedVersionId.trim()) &&
    selectedIds.length > 0 &&
    !pinnedVersionsByNodeId[selectedIds[0]!]
  ) {
    pinnedVersionsByNodeId[selectedIds[0]!] = attrs.pinnedVersionId.trim();
  }

  return {
    locationId,
    folderId,
    selectedIds,
    selectionTruncated,
    label: activeContext.context.label ?? null,
    pinnedVersionsByNodeId,
  };
}

export const FILES_SEARCH_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'files.workspace.search',
  title: '多维智能搜索文件',
  description:
    '按关键词、文件类别（CAD图纸/文档/表格/演示/图片/压缩包/文件夹）、扩展名、空间或当前目录范围、大小与修改时间搜索授权文件',
  kind: 'query',
  executionTarget: 'backend',
  resultRenderer: 'file-list',
  inputSchema: {
    properties: {
      query: { type: 'string', description: '文件名关键词（留空则按分类/目录条件筛选）', maxLength: 160 },
      category: {
        type: 'string',
        description: '文件类别过滤',
        enum: ['all', 'drawing', 'document', 'spreadsheet', 'presentation', 'image', 'archive', 'folder'],
        default: 'all',
      },
      extension: { type: 'string', description: '精确扩展名（不带点，如 pdf、dwg、xlsx）', maxLength: 16 },
      locationId: { type: 'string', description: '限定空间 ID（如 space.personal、space.project）', maxLength: 64 },
      folderId: { type: 'string', description: '限定目录节点 UUID（递归搜索子目录）', maxLength: 64 },
      useCurrentFolder: {
        type: 'boolean',
        description: '是否限定在当前打开的文件目录内搜索（用户说“这里/当前目录”时设为 true）',
      },
      minSizeMb: { type: 'number', description: '最小文件体积（MB）', minimum: 0, maximum: 10240 },
      updatedWithinDays: { type: 'integer', description: '最近 N 天内更新的文件', minimum: 1, maximum: 3650 },
      favoritesOnly: { type: 'boolean', description: '仅搜索我的收藏文件' },
      sortBy: {
        type: 'string',
        description: '排序方式',
        enum: ['updated_desc', 'size_desc', 'name_asc'],
        default: 'updated_desc',
      },
      limit: { type: 'integer', description: '最多返回条数（1-25）', minimum: 1, maximum: 25, default: 12 },
    },
    required: [],
  },
});

export const FILES_STATS_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'files.workspace.stats',
  title: '目录与空间文件统计',
  description:
    '对当前打开目录、指定文件夹或用户全部授权空间进行文件数量、总占用体积、格式分布占比及 Top 大文件聚合统计',
  kind: 'query',
  executionTarget: 'backend',
  resultRenderer: 'stats',
  inputSchema: {
    properties: {
      scope: {
        type: 'string',
        description: '统计范围：current（当前打开目录/空间）、folder（指定 folderId）、location（指定空间）、all（全部授权空间）',
        enum: ['current', 'folder', 'location', 'all'],
        default: 'current',
      },
      locationId: { type: 'string', description: '当 scope=location 时的空间 ID', maxLength: 64 },
      folderId: { type: 'string', description: '当 scope=folder 时的目录 UUID', maxLength: 64 },
    },
    required: [],
  },
});

export const FILES_PREVIEW_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'files.workspace.preview_or_open',
  title: '打开文件预览或定位目录',
  description:
    '按文件节点 UUID 或文件名检索定位用户有权访问的文件，并在桌面直接拉起文件预览窗（Quick Look）或在文件管理器中定位高亮',
  kind: 'ui_action',
  executionTarget: 'backend',
  resultRenderer: 'file-list',
  inputSchema: {
    properties: {
      nodeId: { type: 'string', description: '目标文件或文件夹的精确 UUID（已知时优先传入）', maxLength: 64 },
      versionId: { type: 'string', description: '可选指定要预览的历史版本 UUID（如消息附件锁定的版本）', maxLength: 64 },
      query: { type: 'string', description: '未知 UUID 时按文件名关键词匹配目标文件', maxLength: 160 },
      action: {
        type: 'string',
        description: '操控动作：preview（弹出文件预览窗）、reveal（在文件目录树中定位高亮）、open_folder（打开目标文件夹）',
        enum: ['preview', 'reveal', 'open_folder'],
        default: 'preview',
      },
    },
    required: [],
  },
});

export const FILES_ORGANIZE_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'files.workspace.organize',
  title: '智能整理目录与批量归档',
  description:
    '对当前目录或指定文件夹生成智能整理方案预览（按文件类型建夹归类、按月份归档、按扩展名归类、归入新子文件夹或批量规范重命名），经用户确认后一键落盘',
  kind: 'mutation',
  executionTarget: 'backend',
  resultRenderer: 'mutation-plan',
  inputSchema: {
    properties: {
      strategy: {
        type: 'string',
        description: '整理策略：by_category（按图纸/文档/表格等类型建夹归类）、by_month（按修改年月归档）、by_extension（按扩展名建夹）、move_to_folder（移入指定子目录）、batch_rename（批量前缀/替换重命名）',
        enum: ['by_category', 'by_month', 'by_extension', 'move_to_folder', 'batch_rename'],
        default: 'by_category',
      },
      locationId: { type: 'string', description: '目标空间 ID（默认取当前打开空间或个人空间）', maxLength: 64 },
      folderId: { type: 'string', description: '待整理目录 UUID（留空取当前打开目录或空间根目录）', maxLength: 64 },
      onlySelected: { type: 'boolean', description: '是否仅整理当前界面勾选的文件' },
      targetFolderName: { type: 'string', description: '当 strategy=move_to_folder 时的新建/目标子文件夹名称', maxLength: 80 },
      renamePrefix: { type: 'string', description: '当 strategy=batch_rename 时添加的名称前缀', maxLength: 40 },
      replaceFrom: { type: 'string', description: '当 strategy=batch_rename 时要替换的原文本', maxLength: 40 },
      replaceTo: { type: 'string', description: '当 strategy=batch_rename 时替换为的新文本', maxLength: 40 },
    },
    required: [],
  },
});

export const FILES_CONVERT_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'files.workspace.convert',
  title: '文件格式转换与打包解压',
  description:
    '基于无网安全沙箱转换或打包文件：支持 Office 文档/表格/演示转 PDF、CAD DWG 转 DXF、Excel/CSV/JSON/Markdown 表格互转、多文件打包为 ZIP 及解压 ZIP，先生成预览确认单，确认后写入目录并支持直接预览',
  kind: 'mutation',
  executionTarget: 'backend',
  resultRenderer: 'mutation-plan',
  inputSchema: {
    properties: {
      targetFormat: {
        type: 'string',
        description: '目标格式：pdf（Office/表格/PPT转PDF）、dxf（DWG转DXF）、csv（表格转CSV）、json（表格/CSV转JSON）、md（表格/CSV转Markdown表）、zip（打包压缩为ZIP）、unzip（解压ZIP到子文件夹）',
        enum: ['pdf', 'dxf', 'csv', 'json', 'md', 'zip', 'unzip'],
      },
      nodeIds: {
        type: 'string_array',
        description: '源文件或目录 UUID 列表（留空时优先取当前界面已勾选文件或按 query 匹配）',
        maxItems: 30,
      },
      query: { type: 'string', description: '未指定 nodeIds 且未勾选文件时，按文件名查找待转换源文件', maxLength: 160 },
      outputName: { type: 'string', description: '可选自定义输出文件名或压缩包名（无需路径）', maxLength: 120 },
      destinationLocationId: { type: 'string', description: '可选输出空间 ID（默认存入源文件所在可写目录，只读空间自动存入个人空间）', maxLength: 64 },
      destinationFolderId: { type: 'string', description: '可选输出目录 UUID', maxLength: 64 },
    },
    required: ['targetFormat'],
  },
});

export const FILES_READ_DOCUMENT_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'files.workspace.read_document',
  title: '读取技术报告与文档正文',
  description:
    '读取用户有权访问的技术报告、设计说明、计算表格或规范文档正文与章节结构（支持 docx/odt/xlsx/xls/ods/csv/md/txt/json/pdf），可按章节关键词定向提取供逐条校审核对',
  kind: 'query',
  executionTarget: 'backend',
  resultRenderer: 'markdown',
  inputSchema: {
    properties: {
      nodeId: {
        type: 'string',
        description: '目标文档节点精确 UUID（已知时优先传入；留空时取当前选中文档或按 query 检索）',
        maxLength: 64,
      },
      versionId: {
        type: 'string',
        description: '可选指定文件历史版本 UUID（例如消息附件锁定的版本 versionId）',
        maxLength: 64,
      },
      query: {
        type: 'string',
        description: '未指定 nodeId 时按文件名关键词匹配目标文档',
        maxLength: 160,
      },
      sheetName: {
        type: 'string',
        description: '读取 Excel/ODS 表格时可选指定工作表名称（留空默认读取第一张工作表并返回工作簿全部表名）',
        maxLength: 80,
      },
      sectionQuery: {
        type: 'string',
        description: '可选章节标题或正文关键词（如“消能防冲”“水文气象”“投资概算”），优先提取匹配章节及上下文',
        maxLength: 120,
      },
      maxChars: {
        type: 'integer',
        description: '单次提取最大字符数（1000-16000，默认 8000）',
        minimum: 1000,
        maximum: 16000,
        default: 8000,
      },
      charOffset: {
        type: 'integer',
        description: '分段续读起始字符偏移量（当上轮证据返回 nextCharOffset 时传入以继续读取后续章节正文）',
        minimum: 0,
        maximum: 2000000,
        default: 0,
      },
    },
    required: [],
  },
});

export const FILES_INSPECT_COLLAB_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'files.workspace.inspect_collaboration',
  title: '核查提资锁与跨专业版本依赖',
  description:
    '核查目标文件或当前选中文件的版本状态、独占编辑锁（CAD/WPS Checkout）、正式提资冻结锁（Submission Hold）以及跨专业上下游引用依赖是否因上游升版而需复核（review_needed）',
  kind: 'query',
  executionTarget: 'backend',
  resultRenderer: 'resource-list',
  inputSchema: {
    properties: {
      nodeId: {
        type: 'string',
        description: '待核查文件 UUID（留空时检查当前勾选文件或按 query 定位）',
        maxLength: 64,
      },
      query: {
        type: 'string',
        description: '按文件名关键词定位待核查文件',
        maxLength: 160,
      },
    },
    required: [],
  },
});

export const FILES_AI_TOOL_DECLARATIONS: readonly AppAiToolDeclaration[] = [
  FILES_SEARCH_TOOL,
  FILES_STATS_TOOL,
  FILES_PREVIEW_TOOL,
  FILES_READ_DOCUMENT_TOOL,
  FILES_INSPECT_COLLAB_TOOL,
  FILES_ORGANIZE_TOOL,
  FILES_CONVERT_TOOL,
];
