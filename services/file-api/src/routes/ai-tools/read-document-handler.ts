import { Readable } from 'node:stream';
import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type { AiToolExecutionResult } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { checkVersionReadAccess } from '../../auth/version-access.js';
import type { FileApiConfig } from '../../config/env.js';
import { openZipDirectory, openZipFileEntry } from '../../storage/archive-reader.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import { resolveReadableTarget } from '../../storage/resolve-readable.js';
import { readStreamToBuffer } from '../../storage/watermarked-delivery.js';
import { clearanceSqlPredicate } from '../files/shared-view.js';
import { convert as convertViaSidecar } from '../previews.js';
import {
  checkUnifiedFileToolNodeScope,
  missingProjectSpaceSummary,
  resolveFilesAudienceConstraint,
  resolveToolFileActor,
} from './audience-scope.js';
import { extractFilesContextHints } from './declarations.js';
import { buildDocumentReadExecutionResult } from './read-document-formatter.js';
import {
  extractPdfTextSections,
  formatDenseMatrixToExtract,
  parseDocxXmlToSections,
  parseMarkdownToSections,
  parseOdtXmlToSections,
  parseXlsxSharedStrings,
  parseXlsxSheetXml,
  parseXlsxWorkbookManifest,
  type DocSection,
  type ParsedSpreadsheetExtract,
} from './document-parsers.js';
import {
  parseCsvToMatrix,
  worksheetJsonToMatrix,
  type WorksheetJsonShape,
} from './tabular-convert.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_READABLE_DOC_BYTES = 24 * 1024 * 1024;
const TEXT_EXTS = new Set(['txt', 'md', 'json', 'xml', 'yaml', 'yml', 'sql', 'log', 'rtf']);
const SENSITIVITY_RANK: Record<string, number> = { public: 0, internal: 1, controlled: 2 };

function isSensitivityAllowedForAiModel(sensitivityLevel?: string | null): boolean {
  const configuredCap = (process.env.AI_MAX_CONTENT_SENSITIVITY ?? 'controlled').trim().toLowerCase();
  const maxRank = SENSITIVITY_RANK[configuredCap] ?? 2;
  const docRank = SENSITIVITY_RANK[sensitivityLevel ?? 'internal'] ?? 1;
  return docRank <= maxRank;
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
  if (audience.missingProjectSpace) {
    return {
      ok: false,
      summary: missingProjectSpaceSummary(audience.projectId),
      clientActions: [],
    };
  }

  const hints = extractFilesContextHints(ctx.activeContext);
  const rawNodeId =
    typeof ctx.input.nodeId === 'string' && UUID_RE.test(ctx.input.nodeId)
      ? ctx.input.nodeId
      : !ctx.input.query && hints.selectedIds.length === 1
        ? hints.selectedIds[0]!
        : null;
  const rawQuery = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';
  const requestedSheetName =
    typeof ctx.input.sheetName === 'string' ? ctx.input.sheetName.trim() : '';
  const sectionQuery =
    typeof ctx.input.sectionQuery === 'string' ? ctx.input.sectionQuery.trim() : '';
  const maxChars =
    typeof ctx.input.maxChars === 'number'
      ? Math.min(16_000, Math.max(1_000, Math.floor(ctx.input.maxChars)))
      : 8_000;
  const charOffset =
    typeof ctx.input.charOffset === 'number' && Number.isFinite(ctx.input.charOffset)
      ? Math.max(0, Math.floor(ctx.input.charOffset))
      : 0;

  let targetNodeId = rawNodeId;
  if (!targetNodeId && rawQuery) {
    const esc = rawQuery.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const hasLockedTree = Boolean(audience.lockedLocationId && audience.lockedRootFolderId);
    const found = await pool.query<{ id: string }>(
      hasLockedTree
        ? `WITH RECURSIVE scope_tree AS (
             SELECT id FROM fs_nodes WHERE id = $5::uuid AND location_id = $6 AND status = 'active'
             UNION ALL
             SELECT c.id FROM fs_nodes c INNER JOIN scope_tree s ON c.parent_id = s.id WHERE c.status = 'active'
           )
           SELECT n.id
           FROM fs_nodes n
           INNER JOIN fs_locations l ON l.id = n.location_id
           WHERE l.enabled = true AND l.category <> 'chat' AND n.status = 'active'
             AND n.location_id = $6
             AND n.parent_id IN (SELECT id FROM scope_tree)
             AND ($4::boolean = false OR l.category <> 'personal')
             AND n.kind = 'file'
             AND NOT fs_hidden_by_parent(n.parent_id)
             AND ${clearanceSqlPredicate('n', '$1')}
             AND n.name ILIKE $2 ESCAPE '\\'
           ORDER BY (lower(n.name) = lower($3)) DESC, n.updated_at DESC
           LIMIT 15`
        : `SELECT n.id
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
      hasLockedTree
        ? [
            fileActor.id,
            `%${esc}%`,
            rawQuery,
            audience.excludePersonal,
            audience.lockedRootFolderId,
            audience.lockedLocationId,
          ]
        : [fileActor.id, `%${esc}%`, rawQuery, audience.excludePersonal]
    );
    for (const row of found.rows) {
      const check = await checkUnifiedFileToolNodeScope({
        db: pool,
        fileActor,
        nodeId: row.id,
        requiredAccess: 'ai_content_read',
        audience,
      });
      if (check.ok) {
        targetNodeId = row.id;
        break;
      }
    }
  }

  if (!targetNodeId) {
    return {
      ok: false,
      summary: rawQuery
        ? `未在当前可用空间找到具备正文预览/读取权限的文档「${rawQuery}」`
        : '请指定要读取校审的文档名称，或在文件管理器中选中目标文档',
      clientActions: [],
    };
  }

  const scopeCheck = await checkUnifiedFileToolNodeScope({
    db: pool,
    fileActor,
    nodeId: targetNodeId,
    requiredAccess: 'ai_content_read',
    audience,
  });
  if (!scopeCheck.ok || scopeCheck.node.kind !== 'file') {
    return {
      ok: false,
      summary: !scopeCheck.ok
        ? scopeCheck.reason === 'actor_denied'
          ? '目标文档不存在，或当前账号仅具备目录浏览权限、缺少正文预览/提取授权'
          : scopeCheck.message
        : '目标对象为文件夹，请选择具体文档文件读取',
      clientActions: [],
    };
  }

  const node = scopeCheck.node;
  if (!isSensitivityAllowedForAiModel(node.sensitivity_level)) {
    return {
      ok: false,
      summary: `文档「${node.name}」密级（${node.sensitivity_level}）超出当前 AI 模型内容处理策略上限，已阻断正文提取`,
      clientActions: [],
    };
  }
  const explicitVersionId =
    typeof ctx.input.versionId === 'string' && UUID_RE.test(ctx.input.versionId)
      ? ctx.input.versionId
      : null;
  const pinnedContextVersionId = hints.pinnedVersionsByNodeId[node.id] ?? null;
  const requestedVersionId = explicitVersionId ?? pinnedContextVersionId;
  const versionSource: 'explicit_version' | 'pinned_attachment' | 'latest' = explicitVersionId
    ? 'explicit_version'
    : pinnedContextVersionId
      ? 'pinned_attachment'
      : 'latest';

  let effectiveVersionId: string | null =
    requestedVersionId ??
    (typeof node.current_version_id === 'string' && UUID_RE.test(node.current_version_id)
      ? node.current_version_id
      : null);
  let targetStorageKey = node.storage_key;
  let targetSizeBytes = Math.max(0, Number(node.size_bytes ?? 0) || 0);
  let targetVersionNumber = Number(node.version ?? 1) || 1;
  const latestVersionNumber = Number(node.version ?? 1) || 1;

  if (requestedVersionId) {
    const verAccess = await checkVersionReadAccess(pool, fileActor, node.id, requestedVersionId);
    if (!verAccess.allowed || (!verAccess.canPreview && !verAccess.canDownload)) {
      return {
        ok: false,
        summary: `无法读取指定历史版本（${requestedVersionId}）：该版本不存在、已被物理销毁或缺少正文预览/提取权限`,
        clientActions: [],
      };
    }
    if (audience.isShared && audience.otherMemberActors.length > 0) {
      for (const peer of audience.otherMemberActors) {
        const peerVer = await checkVersionReadAccess(pool, peer, node.id, requestedVersionId);
        if (!peerVer.allowed || (!peerVer.canPreview && !peerVer.canDownload)) {
          return {
            ok: false,
            summary: '该文件的指定历史版本不在当前会话全员正文可读范围内，已拦截读取',
            clientActions: [],
          };
        }
      }
    }
    effectiveVersionId = verAccess.version.id;
    targetStorageKey = verAccess.version.storage_key;
    targetSizeBytes = Math.max(0, Number(verAccess.version.size_bytes ?? 0) || 0);
    targetVersionNumber = Number(verAccess.version.version ?? targetVersionNumber) || targetVersionNumber;
  }

  if (targetSizeBytes > MAX_READABLE_DOC_BYTES) {
    return {
      ok: false,
      summary: `文档「${node.name}」（V${targetVersionNumber}）体积超过 24 MB 安全读取上限，请拆分章节后再提取`,
      clientActions: [],
    };
  }
  if (!targetStorageKey) {
    return { ok: false, summary: `文档「${node.name}」缺少可读存储对象`, clientActions: [] };
  }

  const ext = (node.extension || node.name.split('.').pop() || '').toLowerCase().replace(/^\./, '');
  const readable = await resolveReadableTarget({
    db: pool,
    adapters,
    locationAdapterKind: node.location_adapter_kind,
    locationId: node.location_id,
    storageKey: targetStorageKey,
    nodeId: node.id,
    versionId: effectiveVersionId,
  });

  let sections: DocSection[] = [];
  let sheetExtract: ParsedSpreadsheetExtract | null = null;
  let workbookSheetNames: string[] = [];
  const truncationReasons: string[] = [];

  if (ext === 'docx' || ext === 'odt' || ext === 'xlsx') {
    const { zip, entries } = await openZipDirectory(
      {
        adapter: readable.adapter,
        key: readable.storageKey,
        fingerprint: node.external_fingerprint ?? undefined,
        identity: node.external_identity,
      },
      targetSizeBytes,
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
        const [sharedXml, workbookXml, relsXml] = await Promise.all([
          readEntryUtf8('xl/sharedStrings.xml'),
          readEntryUtf8('xl/workbook.xml'),
          readEntryUtf8('xl/_rels/workbook.xml.rels'),
        ]);
        const entryPaths = entries.filter((e) => Boolean(e.file)).map((e) => e.path);
        const manifest = parseXlsxWorkbookManifest(workbookXml, relsXml, entryPaths);
        workbookSheetNames = manifest.map((s) => s.name);

        let chosen = manifest[0] ?? null;
        if (requestedSheetName && manifest.length > 0) {
          const exact = manifest.find(
            (s) => s.name.toLowerCase() === requestedSheetName.toLowerCase()
          );
          const partial =
            exact ??
            manifest.find((s) =>
              s.name.toLowerCase().includes(requestedSheetName.toLowerCase())
            );
          if (!partial) {
            return {
              ok: false,
              summary: `未在工作簿「${node.name}」中找到工作表「${requestedSheetName}」（可用工作表：${workbookSheetNames.join('、')}）`,
              clientActions: [],
            };
          }
          chosen = partial;
        }

        if (chosen) {
          const sheetXml = await readEntryUtf8(chosen.entryPath);
          if (sheetXml) {
            sheetExtract = parseXlsxSheetXml({
              sheetName: chosen.name,
              sheetXml,
              sharedStrings: parseXlsxSharedStrings(sharedXml),
            });
            if (sheetExtract.markdown) {
              sections = [
                {
                  index: 1,
                  heading: `工作表「${sheetExtract.sheetName}」（行 ${sheetExtract.rowRange ?? '空'} · 列 ${sheetExtract.colRange ?? '空'}）`,
                  body: sheetExtract.markdown,
                },
              ];
            }
          }
          const omittedSheets = workbookSheetNames.filter((n) => n !== chosen!.name);
          if (omittedSheets.length > 0) {
            truncationReasons.push(
              `工作簿共 ${workbookSheetNames.length} 张工作表（${workbookSheetNames.join('、')}），本次仅读取「${chosen.name}」，其余 ${omittedSheets.length} 张表可通过 sheetName 参数指定读取`
            );
          }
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
      const matrix = parseCsvToMatrix(
        ext === 'tsv' ? buf.toString('utf8').replace(/\t/g, ',') : buf.toString('utf8')
      );
      workbookSheetNames = [node.name];
      sheetExtract = formatDenseMatrixToExtract({ sheetName: node.name, matrix });
      if (sheetExtract.markdown) {
        sections = [
          {
            index: 1,
            heading: `表格数据（行 ${sheetExtract.rowRange ?? '空'} · 列 ${sheetExtract.colRange ?? '空'}）`,
            body: sheetExtract.markdown,
          },
        ];
      }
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
      const sheetsList = Array.isArray(parsed.sheets) ? parsed.sheets : [];
      workbookSheetNames =
        sheetsList.length > 0
          ? sheetsList.map((s, idx) => (typeof s.name === 'string' && s.name ? s.name : `Sheet${idx + 1}`))
          : ['Sheet1'];

      let targetSheetIdx = 0;
      if (requestedSheetName && sheetsList.length > 0) {
        const foundIdx = workbookSheetNames.findIndex(
          (n) =>
            n.toLowerCase() === requestedSheetName.toLowerCase() ||
            n.toLowerCase().includes(requestedSheetName.toLowerCase())
        );
        if (foundIdx === -1) {
          return {
            ok: false,
            summary: `未在表格「${node.name}」中找到工作表「${requestedSheetName}」（可用工作表：${workbookSheetNames.join('、')}）`,
            clientActions: [],
          };
        }
        targetSheetIdx = foundIdx;
      }
      const chosenName = workbookSheetNames[targetSheetIdx] ?? 'Sheet1';
      const singleSheetJson: WorksheetJsonShape =
        sheetsList.length > 0 ? { sheets: [sheetsList[targetSheetIdx]!] } : parsed;
      const matrix = worksheetJsonToMatrix(singleSheetJson);
      sheetExtract = formatDenseMatrixToExtract({ sheetName: chosenName, matrix });
      if (sheetExtract.markdown) {
        sections = [
          {
            index: 1,
            heading: `工作表「${chosenName}」（行 ${sheetExtract.rowRange ?? '空'} · 列 ${sheetExtract.colRange ?? '空'}）`,
            body: sheetExtract.markdown,
          },
        ];
      }
      if (workbookSheetNames.length > 1) {
        truncationReasons.push(
          `工作簿共 ${workbookSheetNames.length} 张工作表（${workbookSheetNames.join('、')}），本次仅读取「${chosenName}」`
        );
      }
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
        summary: `暂不支持直接提取 .${ext || '未知'} 格式正文（支持 docx / odt / xlsx / xls / ods / csv / md / txt / json / 文本型 pdf）`,
        clientActions: [],
      };
    }
  }

  return buildDocumentReadExecutionResult({
    node,
    ext,
    effectiveVersionId,
    versionSource,
    targetVersionNumber,
    latestVersionNumber,
    sections,
    sheetExtract,
    workbookSheetNames,
    baseTruncationReasons: truncationReasons,
    sectionQuery,
    maxChars,
    charOffset,
  });
}
