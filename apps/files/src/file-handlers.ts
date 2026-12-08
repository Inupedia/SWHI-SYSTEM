import type { FileHandler } from '@swhi/system-contracts';

export type PreviewRendererKind =
  | 'pdf'
  | 'image'
  | 'markdown'
  | 'csv'
  | 'json'
  | 'text'
  | 'office'
  | 'worksheet'
  | 'cad'
  | 'bim'
  | 'video'
  | 'audio'
  | 'unsupported';

export interface ResolvedFileHandler {
  handler: FileHandler;
  renderer: PreviewRendererKind;
  readyInCurrentPhase: boolean;
  note?: string;
}

/**
 * Extensible File Handler Registry (F05 / ADR-013).
 * Business apps & specialized viewers (Office / CAD / BIM / GIS) plug into this contract.
 */
export const BUILTIN_FILE_HANDLERS: ReadonlyArray<ResolvedFileHandler> = [
  {
    handler: {
      id: 'builtin.pdf',
      appId: 'files.workspace',
      label: 'PDF.js 分段阅读器',
      extensions: ['pdf'],
      mimeTypes: ['application/pdf'],
      capabilities: ['preview', 'open', 'print'],
      priority: 100,
    },
    renderer: 'pdf',
    readyInCurrentPhase: true,
  },
  {
    handler: {
      id: 'builtin.image',
      appId: 'files.workspace',
      label: '原生图像查看器',
      extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'],
      mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'],
      capabilities: ['preview', 'open', 'print'],
      priority: 100,
    },
    renderer: 'image',
    readyInCurrentPhase: true,
  },
  {
    handler: {
      id: 'builtin.markdown',
      appId: 'files.workspace',
      label: 'Markdown 文档查看器',
      extensions: ['md', 'markdown'],
      mimeTypes: ['text/markdown'],
      capabilities: ['preview', 'open', 'print'],
      priority: 100,
    },
    renderer: 'markdown',
    readyInCurrentPhase: true,
  },
  {
    handler: {
      id: 'builtin.csv',
      appId: 'files.workspace',
      label: 'CSV 数据表格视图',
      extensions: ['csv', 'tsv'],
      mimeTypes: ['text/csv', 'text/tab-separated-values'],
      capabilities: ['preview', 'open', 'print'],
      priority: 100,
    },
    renderer: 'csv',
    readyInCurrentPhase: true,
  },
  {
    handler: {
      id: 'builtin.json',
      appId: 'files.workspace',
      label: 'JSON 结构查看器',
      extensions: ['json', 'geojson'],
      mimeTypes: ['application/json', 'application/geo+json'],
      capabilities: ['preview', 'open'],
      priority: 95,
    },
    renderer: 'json',
    readyInCurrentPhase: true,
  },
  {
    handler: {
      id: 'builtin.text',
      appId: 'files.workspace',
      label: '纯文本 / 代码查看器',
      extensions: ['txt', 'log', 'xml', 'yaml', 'yml', 'sql', 'ts', 'tsx', 'js', 'css', 'html'],
      mimeTypes: ['text/plain', 'application/xml', 'text/yaml'],
      capabilities: ['preview', 'open', 'print'],
      priority: 90,
    },
    renderer: 'text',
    readyInCurrentPhase: true,
  },
  {
    handler: {
      id: 'builtin.video',
      appId: 'files.workspace',
      label: '视频流播放器',
      extensions: ['mp4', 'webm'],
      mimeTypes: ['video/mp4', 'video/webm'],
      capabilities: ['preview', 'open'],
      priority: 90,
    },
    renderer: 'video',
    readyInCurrentPhase: true,
  },
  {
    handler: {
      id: 'builtin.audio',
      appId: 'files.workspace',
      label: '音频播放器',
      extensions: ['mp3', 'wav', 'ogg'],
      mimeTypes: ['audio/mpeg', 'audio/wav', 'audio/ogg'],
      capabilities: ['preview', 'open'],
      priority: 90,
    },
    renderer: 'audio',
    readyInCurrentPhase: true,
  },
  {
    handler: {
      id: 'builtin.worksheet',
      appId: 'files.workspace',
      label: '工作表查看器',
      extensions: ['xls', 'xlsx', 'ods'],
      mimeTypes: ['application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.oasis.opendocument.spreadsheet'],
      capabilities: ['preview', 'open', 'print'],
      priority: 60,
    },
    renderer: 'worksheet',
    readyInCurrentPhase: true,
    note: '本地工作簿可在主动上传后通过工作表查看器打开。',
  },
  {
    handler: {
      id: 'builtin.office',
      appId: 'files.workspace',
      label: 'Office 文档查看器',
      extensions: ['doc', 'docx', 'odt', 'ppt', 'pptx', 'odp'],
      mimeTypes: [
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ],
      capabilities: ['preview', 'open'],
      priority: 50,
    },
    renderer: 'office',
    readyInCurrentPhase: true,
    note: '本地 Office 文件可在主动上传后通过文档查看器打开。',
  },
  {
    handler: {
      id: 'builtin.cad',
      appId: 'files.workspace',
      label: 'CAD 工程图纸查看器',
      extensions: ['dwg', 'dxf'],
      mimeTypes: ['application/acad', 'image/vnd.dxf'],
      capabilities: ['preview', 'open'],
      priority: 50,
    },
    renderer: 'cad',
    readyInCurrentPhase: true,
  },
  {
    handler: {
      id: 'builtin.bim',
      appId: 'files.workspace',
      label: 'BIM 模型查看器',
      extensions: ['ifc'],
      mimeTypes: ['application/x-step'],
      capabilities: ['preview', 'open'],
      priority: 50,
    },
    renderer: 'bim',
    readyInCurrentPhase: true,
  },
];

export function resolveFileHandler(extension: string, mimeType: string): ResolvedFileHandler | null {
  const ext = extension.toLowerCase().replace(/^\./, '');
  const baseMime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  const sorted = [...BUILTIN_FILE_HANDLERS].sort((a, b) => b.handler.priority - a.handler.priority);
  for (const item of sorted) {
    if (ext && item.handler.extensions.includes(ext)) return item;
    if (baseMime && item.handler.mimeTypes.includes(baseMime)) return item;
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes < 1024 * 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024 * 1024 * 1024)).toFixed(2)} TB`;
}
