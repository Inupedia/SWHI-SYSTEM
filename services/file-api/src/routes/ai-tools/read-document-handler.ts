import { Readable } from 'node:stream';
import { inflateSync } from 'node:zlib';
import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type { AiToolExecutionResult } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { checkNodeAccess } from '../../auth/scope.js';
import type { FileApiConfig } from '../../config/env.js';
import { openZipDirectory, openZipFileEntry } from '../../storage/archive-reader.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import { resolveReadableTarget } from '../../storage/resolve-readable.js';
import { readStreamToBuffer } from '../../storage/watermarked-delivery.js';
import { clearanceSqlPredicate } from '../files/shared-view.js';
import { convert as convertViaSidecar } from '../previews.js';
import {
  isNodeVisibleToSharedAudience,
  resolveFilesAudienceConstraint,
  resolveToolFileActor,
} from './audience-scope.js';
import { buildLatestFileRef, extractFilesContextHints } from './declarations.js';
import {
  parseCsvToMatrix,
  serializeMatrixToMarkdown,
  worksheetJsonToMatrix,
  type WorksheetJsonShape,
} from './tabular-convert.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_READABLE_DOC_BYTES = 24 * 1024 * 1024;
const TEXT_EXTS = new Set(['txt', 'md', 'json', 'xml', 'yaml', 'yml', 'sql', 'log', 'rtf']);

interface DocSection {
  heading: string | null;
  body: string;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec) || 32))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16) || 32));
}

function parseDocxXmlToSections(xml: string): DocSection[] {
  const sections: DocSection[] = [];
  let currentHeading: string | null = null;
  let currentLines: string[] = [];

  const flush = () => {
    const joined = currentLines.join('\n').trim();
    if (currentHeading || joined) {
      sections.push({ heading: currentHeading, body: joined });
    }
    currentLines = [];
  };

  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let match: RegExpExecArray | null;
  while ((match = pRegex.exec(xml)) !== null) {
    const pInner = match[1]!;
    const styleMatch = /<w:pStyle\b[^>]*w:val="([^"]+)"/i.exec(pInner);
    const hasOutline = /<w:outlineLvl\b/i.test(pInner);
    const isHeading =
      hasOutline ||
      Boolean(styleMatch && /^(?:heading|title|标题|章|节|\d+$)/i.test(styleMatch[1]!));

    const textParts: string[] = [];
    const tRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tRegex.exec(pInner)) !== null) {
      if (tm[1] !== undefined) textParts.push(decodeXmlEntities(tm[1]));
      else if (tm[0].startsWith('<w:tab')) textParts.push('\t');
      else textParts.push('\n');
    }
    const line = textParts.join('').replace(/[ \t]+/g, ' ').trim();
    if (!line) continue;

    if (isHeading && line.length <= 140) {
      flush();
      currentHeading = line;
    } else {
      currentLines.push(line);
    }
  }
  flush();
  return sections;
}

function parseOdtXmlToSections(xml: string): DocSection[] {
  const sections: DocSection[] = [];
  let currentHeading: string | null = null;
  let currentLines: string[] = [];
  const flush = () => {
    const joined = currentLines.join('\n').trim();
    if (currentHeading || joined) sections.push({ heading: currentHeading, body: joined });
    currentLines = [];
  };

  const blockRe = /<text:(h|p)\b[^>]*>([\s\S]*?)<\/text:\1>/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(xml)) !== null) {
    const tag = m[1];
    const clean = decodeXmlEntities(m[2]!.replace(/<text:tab[^>]*\/>/g, '\t').replace(/<[^>]+>/g, '')).trim();
    if (!clean) continue;
    if (tag === 'h') {
      flush();
      currentHeading = clean;
    } else {
      currentLines.push(clean);
    }
  }
  flush();
  return sections;
}

function parseXlsxXmlToMarkdown(sharedStringsXml: string | null, sheetXml: string): string {
  const shared: string[] = [];
  if (sharedStringsXml) {
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let sm: RegExpExecArray | null;
    while ((sm = siRe.exec(sharedStringsXml)) !== null) {
      const texts: string[] = [];
      const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
      let tm: RegExpExecArray | null;
      while ((tm = tRe.exec(sm[1]!)) !== null) texts.push(decodeXmlEntities(tm[1]!));
      shared.push(texts.join(''));
    }
  }

  const matrix: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(sheetXml)) !== null && matrix.length < 300) {
    const rowCells: string[] = [];
    const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cm: RegExpExecArray | null;
    while ((cm = cellRe.exec(rm[1]!)) !== null && rowCells.length < 32) {
      const attrs = cm[1]!;
      const body = cm[2]!;
      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch?.[1] ?? '';
      if (cellType === 'inlineStr') {
        const tMatch = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/.exec(body);
        rowCells.push(tMatch ? decodeXmlEntities(tMatch[1]!) : '');
      } else {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
        const rawVal = vMatch ? decodeXmlEntities(vMatch[1]!).trim() : '';
        if (cellType === 's') {
          const idx = Number(rawVal);
          rowCells.push(Number.isInteger(idx) && shared[idx] !== undefined ? shared[idx]! : rawVal);
        } else {
          rowCells.push(rawVal);
        }
      }
    }
    if (rowCells.some((c) => c.trim().length > 0)) matrix.push(rowCells);
  }
  return matrix.length > 0 ? serializeMatrixToMarkdown(matrix) : '';
}

function parseMarkdownToSections(text: string): DocSection[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const sections: DocSection[] = [];
  let heading: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    const joined = buf.join('\n').trim();
    if (heading || joined) sections.push({ heading, body: joined });
    buf = [];
  };
  for (const line of lines) {
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(line.trim());
    const cnMatch = !hMatch && /^(?:第[一二三四五六七八九十百0-9]+[章节篇]|[一二三四五六七八九十]+、|\d+(?:\.\d+){0,2}\s+\S)/.test(line.trim()) && line.trim().length <= 80;
    if (hMatch) {
      flush();
      heading = hMatch[2]!.trim();
    } else if (cnMatch) {
      flush();
      heading = line.trim();
    } else {
      buf.push(line);
    }
  }
  flush();
  return sections;
}

function extractPdfTextSections(buf: Buffer): DocSection[] {
  const latin = buf.toString('latin1');
  const chunks: string[] = [];
  const collectOps = (content: string) => {
    const litRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
    let m: RegExpExecArray | null;
    while ((m = litRe.exec(content)) !== null) {
      if (m[1] !== undefined) {
        chunks.push(m[1].replace(/\\([()\\])/g, '$1').replace(/\\n/g, '\n'));
      } else if (m[2] !== undefined) {
        const subRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
        let sm: RegExpExecArray | null;
        const parts: string[] = [];
        while ((sm = subRe.exec(m[2])) !== null) {
          parts.push(sm[1]!.replace(/\\([()\\])/g, '$1'));
        }
        if (parts.length > 0) chunks.push(parts.join(''));
      }
    }
  };

  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let sm: RegExpExecArray | null;
  while ((sm = streamRe.exec(latin)) !== null && chunks.length < 4000) {
    const rawSlice = Buffer.from(sm[1]!, 'latin1');
    try {
      const inflated = inflateSync(rawSlice);
      collectOps(inflated.toString('utf8'));
    } catch {
      collectOps(sm[1]!);
    }
  }
  const combined = chunks.join('\n').replace(/[^\S\n]+/g, ' ').trim();
  return combined ? parseMarkdownToSections(combined) : [];
}

export async function handleFilesReadDocumentTool(
  pool: Pool,
  config: FileApiConfig,
  adapters: FileRouteAdapters,
  ctx: BackendAiToolExecutionContext
): Promise<AiToolExecutionResult> {
  const fileActor = await resolveToolFileActor(pool, ctx);
  if (!fileActor) {
    return { ok: false, summary: '无法解析当前文件访问身份', clientActions: [] };
  }

  const audience = await resolveFilesAudienceConstraint(pool, fileActor, ctx.audienceScope);
  const hints = extractFilesContextHints(ctx.activeContext);
  const rawNodeId =
    typeof ctx.input.nodeId === 'string' && UUID_RE.test(ctx.input.nodeId)
      ? ctx.input.nodeId
      : !ctx.input.query && hints.selectedIds.length === 1
        ? hints.selectedIds[0]!
        : null;
  const rawQuery = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';
  const sectionQuery =
    typeof ctx.input.sectionQuery === 'string' ? ctx.input.sectionQuery.trim() : '';
  const maxChars =
    typeof ctx.input.maxChars === 'number'
      ? Math.min(16_000, Math.max(1_000, Math.floor(ctx.input.maxChars)))
      : 8_000;

  let targetNodeId = rawNodeId;
  if (!targetNodeId && rawQuery) {
    const esc = rawQuery.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const found = await pool.query<{ id: string }>(
      `SELECT n.id
       FROM fs_nodes n
       INNER JOIN fs_locations l ON l.id = n.location_id
       WHERE l.enabled = true AND l.category <> 'chat' AND n.status = 'active'
         AND ($4::boolean = false OR l.category <> 'personal')
         AND n.kind = 'file'
         AND NOT fs_hidden_by_parent(n.parent_id)
         AND ${clearanceSqlPredicate('n', '$1')}
         AND n.name ILIKE $2 ESCAPE '\\'
       ORDER BY (lower(n.name) = lower($3)) DESC, n.updated_at DESC
       LIMIT 15`,
      [fileActor.id, `%${esc}%`, rawQuery, audience.excludePersonal]
    );
    for (const row of found.rows) {
      const access = await checkNodeAccess(pool, fileActor, row.id, 'read');
      if (access.allowed && (await isNodeVisibleToSharedAudience(pool, row.id, audience))) {
        targetNodeId = row.id;
        break;
      }
    }
  }

  if (!targetNodeId) {
    return {
      ok: false,
      summary: rawQuery
        ? `未在当前可用空间找到可读文档「${rawQuery}」`
        : '请指定要读取校审的文档名称，或在文件管理器中选中目标文档',
      clientActions: [],
    };
  }

  const access = await checkNodeAccess(pool, fileActor, targetNodeId, 'read');
  if (!access.allowed || !access.node || access.node.kind !== 'file') {
    return { ok: false, summary: '目标文件不存在、非文档文件或当前账号无读取权限', clientActions: [] };
  }
  if (
    (audience.excludePersonal && access.node.location_category === 'personal') ||
    !(await isNodeVisibleToSharedAudience(pool, targetNodeId, audience))
  ) {
    return {
      ok: false,
      summary: '目标文档不在当前多人会话全员共享可见范围内，为防止正文内容外泄已拦截，请前往智能体 1v1 私聊或 AI 工作台执行校审',
      clientActions: [],
    };
  }

  const node = access.node;
  const sizeBytes = Math.max(0, Number(node.size_bytes ?? 0) || 0);
  if (sizeBytes > MAX_READABLE_DOC_BYTES) {
    return {
      ok: false,
      summary: `文档「${node.name}」体积超过 24 MB 安全读取上限，请拆分章节后再提取`,
      clientActions: [],
    };
  }
  if (!node.storage_key) {
    return { ok: false, summary: `文档「${node.name}」缺少可读存储对象`, clientActions: [] };
  }

  const ext = (node.extension || node.name.split('.').pop() || '').toLowerCase().replace(/^\./, '');
  const readable = await resolveReadableTarget({
    db: pool,
    adapters,
    locationAdapterKind: node.location_adapter_kind,
    locationId: node.location_id,
    storageKey: node.storage_key,
    nodeId: node.id,
  });

  let sections: DocSection[] = [];
  if (ext === 'docx' || ext === 'odt' || ext === 'xlsx') {
    const { zip, entries } = await openZipDirectory(
      {
        adapter: readable.adapter,
        key: readable.storageKey,
        fingerprint: node.external_fingerprint ?? undefined,
        identity: node.external_identity,
      },
      sizeBytes,
      MAX_READABLE_DOC_BYTES,
      ctx.signal
    );
    try {
      const readEntryUtf8 = async (entryPath: string): Promise<string | null> => {
        const found = entries.find((e) => e.path === entryPath && e.file);
        if (!found?.file) return null;
        const stream = await openZipFileEntry(zip, found.file, ctx.signal);
        const buf = await readStreamToBuffer(stream);
        return buf.toString('utf8');
      };
      if (ext === 'docx') {
        const docXml = await readEntryUtf8('word/document.xml');
        if (docXml) sections = parseDocxXmlToSections(docXml);
      } else if (ext === 'odt') {
        const contentXml = await readEntryUtf8('content.xml');
        if (contentXml) sections = parseOdtXmlToSections(contentXml);
      } else {
        const sharedXml = await readEntryUtf8('xl/sharedStrings.xml');
        const sheetEntry = entries.find(
          (e) => e.file && /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.path)
        );
        if (sheetEntry?.file) {
          const stream = await openZipFileEntry(zip, sheetEntry.file, ctx.signal);
          const md = parseXlsxXmlToMarkdown(sharedXml, (await readStreamToBuffer(stream)).toString('utf8'));
          if (md) sections = [{ heading: '工作表数据预览', body: md }];
        }
      }
    } finally {
      zip.close();
    }
  } else {
    const { stream } = await readable.adapter.openReadStream(
      readable.storageKey,
      undefined,
      node.external_fingerprint
        ? { fingerprint: node.external_fingerprint, identity: node.external_identity }
        : undefined
    );
    const buf = await readStreamToBuffer(stream);
    if (ext === 'csv' || ext === 'tsv') {
      const matrix = parseCsvToMatrix(buf.toString('utf8').replace(/\t/g, ext === 'tsv' ? ',' : '\t'));
      sections = [{ heading: '表格数据（前 300 行）', body: serializeMatrixToMarkdown(matrix.slice(0, 300)) }];
    } else if (TEXT_EXTS.has(ext)) {
      sections = parseMarkdownToSections(buf.toString('utf8'));
    } else if ((ext === 'xls' || ext === 'ods') && config.officePreviewSocket) {
      const converted = await convertViaSidecar(
        config.officePreviewSocket,
        `worksheet/${ext}`,
        Readable.from(buf),
        ctx.signal ?? AbortSignal.timeout(15_000)
      );
      const parsed = JSON.parse(
        (await readStreamToBuffer(converted)).toString('utf8')
      ) as WorksheetJsonShape;
      sections = [{ heading: '工作表数据', body: serializeMatrixToMarkdown(worksheetJsonToMatrix(parsed).slice(0, 300)) }];
    } else if (ext === 'pdf') {
      sections = extractPdfTextSections(buf);
      if (sections.length === 0) {
        return {
          ok: false,
          summary: `PDF 文档「${node.name}」未提取到可解析文本层（可能为扫描件或纯图形图纸），请先提供可编辑 Word 报告或文本说明`,
          clientActions: [],
        };
      }
    } else {
      return {
        ok: false,
        summary: `暂不支持直接提取 .${ext || '未知'} 格式正文（支持 docx / odt / xlsx / csv / md / txt / json / 文本型 pdf）`,
        clientActions: [],
      };
    }
  }

  const headings = sections
    .map((s) => s.heading)
    .filter((h): h is string => Boolean(h && h.trim()));
  const fullFormatted = sections
    .map((s) => (s.heading ? `### ${s.heading}\n${s.body}` : s.body))
    .filter(Boolean)
    .join('\n\n');
  const totalChars = fullFormatted.length;

  let selectedSections = sections;
  if (sectionQuery) {
    const qLower = sectionQuery.toLowerCase();
    const matched = sections.filter(
      (s) =>
        (s.heading && s.heading.toLowerCase().includes(qLower)) ||
        s.body.toLowerCase().includes(qLower)
    );
    if (matched.length > 0) selectedSections = matched;
  }

  const assembled = selectedSections
    .map((s) => (s.heading ? `### ${s.heading}\n${s.body}` : s.body))
    .filter(Boolean)
    .join('\n\n');
  const truncated = assembled.length > maxChars || selectedSections.length < sections.length;
  const excerpt = assembled.slice(0, maxChars);
  const fileRef = buildLatestFileRef(node.id);

  const headerLine = [
    `**文档**：${node.name}（V${node.version}）`,
    `**总字符数**：${totalChars}`,
    `**本次提取**：${excerpt.length} 字符${truncated ? '（已按范围截断，可用 sectionQuery 定向读取其他章节）' : '（完整正文）'}`,
    headings.length > 0 ? `**章节目录**：${headings.slice(0, 16).join(' / ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return {
    ok: true,
    summary: `已提取「${node.name}」（V${node.version}）正文 ${excerpt.length}/${totalChars} 字符（共 ${sections.length} 个段落/章节）`,
    output: {
      renderer: 'markdown',
      title: `正文提取 · ${node.name}（V${node.version}）`,
      markdown: `${headerLine}\n\n---\n\n${excerpt.slice(0, 10_500)}`,
    },
    clientActions: [
      {
        type: 'files.preview',
        fileRef,
        title: `预览原文档 ${node.name}`,
      },
    ],
    data: {
      nodeId: node.id,
      fileName: node.name,
      version: node.version,
      totalChars,
      returnedChars: excerpt.length,
      truncated,
      sectionCount: sections.length,
      headings: headings.slice(0, 30),
      content: excerpt,
    },
  };
}
