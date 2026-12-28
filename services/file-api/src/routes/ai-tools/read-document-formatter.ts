import type { AiToolEvidenceItem, AiToolExecutionResult } from '@swhi/system-contracts';
import type { ScopedFileNode } from '../../auth/scope.js';
import { buildPinnedOrLatestFileRef } from './declarations.js';
import type { DocSection, ParsedSpreadsheetExtract } from './document-parsers.js';

export function buildDocumentReadExecutionResult(params: {
  node: ScopedFileNode;
  ext: string;
  effectiveVersionId: string | null;
  versionSource: 'explicit_version' | 'pinned_attachment' | 'latest';
  targetVersionNumber: number;
  latestVersionNumber: number;
  sections: readonly DocSection[];
  sheetExtract: ParsedSpreadsheetExtract | null;
  workbookSheetNames: readonly string[];
  baseTruncationReasons: readonly string[];
  sectionQuery: string;
  maxChars: number;
  charOffset?: number;
}): AiToolExecutionResult {
  const {
    node,
    ext,
    effectiveVersionId,
    versionSource,
    targetVersionNumber,
    latestVersionNumber,
    sections,
    sheetExtract,
    workbookSheetNames,
    sectionQuery,
    maxChars,
  } = params;
  const requestedOffset = Math.max(0, Math.floor(params.charOffset ?? 0));

  const truncationReasons = [...params.baseTruncationReasons];
  if (sheetExtract?.rowTruncated) {
    truncationReasons.push(
      `工作表「${sheetExtract.sheetName}」共 ${sheetExtract.totalRows} 个非空行，本次仅读取前 ${sheetExtract.readRows} 行（行 ${sheetExtract.rowRange}）`
    );
  }
  if (sheetExtract?.colTruncated) {
    truncationReasons.push(
      `工作表「${sheetExtract.sheetName}」共 ${sheetExtract.totalCols} 列，本次仅读取前 ${sheetExtract.readCols} 列（列 ${sheetExtract.colRange}）`
    );
  }

  const sectionOutline = sections
    .filter((s) => Boolean(s.heading))
    .map((s) => `§${s.index} ${s.heading}`)
    .slice(0, 40);

  let selectedSections: readonly DocSection[] = sections;
  let matchedBySectionQuery = false;
  if (sectionQuery && sections.length > 1) {
    const qLower = sectionQuery.toLowerCase();
    const matched = sections.filter(
      (s) =>
        (s.heading && s.heading.toLowerCase().includes(qLower)) ||
        s.body.toLowerCase().includes(qLower)
    );
    if (matched.length > 0 && matched.length < sections.length) {
      selectedSections = matched;
      matchedBySectionQuery = true;
      truncationReasons.push(
        `按章节关键词「${sectionQuery}」定向提取 ${matched.length}/${sections.length} 个章节`
      );
    }
  }

  const formattedBlocks = selectedSections.map((s) =>
    s.heading ? `### [§${s.index}] ${s.heading}\n${s.body}` : s.body
  );
  const fullFormatted = formattedBlocks.join('\n\n').trim();
  if (!fullFormatted) {
    return {
      ok: false,
      summary: `文档「${node.name}」（V${targetVersionNumber}）内容为空，未提取到可校审正文或单元格数据`,
      clientActions: [],
    };
  }

  const safeOffset = Math.min(requestedOffset, fullFormatted.length);
  const endOffset = Math.min(fullFormatted.length, safeOffset + maxChars);
  const rawSlice = fullFormatted.slice(safeOffset, endOffset);
  const hasLeadingOffset = safeOffset > 0;
  const hasTrailingMore = endOffset < fullFormatted.length;
  const nextCharOffset = hasTrailingMore ? endOffset : null;

  if (hasLeadingOffset || hasTrailingMore) {
    truncationReasons.push(
      `正文分段提取：当前窗口字符 [${safeOffset.toLocaleString()}..${endOffset.toLocaleString()}) / 共 ${fullFormatted.length.toLocaleString()} 字符${
        nextCharOffset !== null
          ? `（后续可传入 charOffset=${nextCharOffset}${effectiveVersionId ? ` 与 versionId=${effectiveVersionId}` : ''} 继续读取）`
          : '（已读至末尾）'
      }`
    );
  }

  const isTruncated = truncationReasons.length > 0;
  const displayExcerpt = hasTrailingMore
    ? `${rawSlice}\n\n…（后续内容未读完，可从 charOffset=${nextCharOffset} 续读）`
    : rawSlice;

  const versionBadge =
    effectiveVersionId && targetVersionNumber !== latestVersionNumber
      ? `V${targetVersionNumber}（锁定历史版本，当前最新为 V${latestVersionNumber}）`
      : effectiveVersionId
        ? `V${targetVersionNumber}（锁定版本）`
        : `V${targetVersionNumber}（当前最新）`;
  const rangeLabel = sheetExtract
    ? `工作表「${sheetExtract.sheetName}」(${workbookSheetNames.indexOf(sheetExtract.sheetName) + 1 || 1}/${Math.max(1, workbookSheetNames.length)}) · 行 ${sheetExtract.rowRange ?? '无'} (${sheetExtract.readRows}/${sheetExtract.totalRows}) · 列 ${sheetExtract.colRange ?? '无'} (${sheetExtract.readCols}/${sheetExtract.totalCols})`
    : `章节 ${selectedSections.length}/${sections.length} · 字符 ${safeOffset.toLocaleString()}..${endOffset.toLocaleString()}/${fullFormatted.length.toLocaleString()}`;

  const provenanceHeaderLines = [
    `> **来源文件**：\`${node.virtual_path || node.name}\`（\`nodeId=${node.id}\`）`,
    `> **读取版本**：${versionBadge}${effectiveVersionId ? ` · \`versionId=${effectiveVersionId}\`` : ''}`,
    `> **实际读取范围**：${rangeLabel} · **完整性**：${isTruncated ? '部分提取（存在截断/未读范围）' : '全量完整读取'}`,
    ...(workbookSheetNames.length > 1
      ? [`> **工作簿全部表名**：${workbookSheetNames.join('、')}`]
      : []),
    ...(sectionOutline.length > 0
      ? [`> **章节目录索引**：${sectionOutline.slice(0, 18).join(' ｜ ')}`]
      : []),
    ...(truncationReasons.length > 0
      ? [`> **截断与范围说明**：${truncationReasons.join('；')}`]
      : []),
  ];

  const markdown = `${provenanceHeaderLines.join('\n')}\n\n${displayExcerpt}`;
  const summary = `已读取「${node.name}」${versionBadge}（${rangeLabel}${isTruncated ? `；注意：${truncationReasons[0]}` : '，全量完整读取'}）`;
  const fileRef = buildPinnedOrLatestFileRef(node.id, effectiveVersionId);

  const evidenceItem: AiToolEvidenceItem = {
    evidenceId: `doc:${node.id}:${effectiveVersionId ?? `v${targetVersionNumber}`}:${safeOffset}`,
    sourceType: sheetExtract ? 'spreadsheet' : 'file_document',
    sourceId: node.id,
    title: `${node.name} (V${targetVersionNumber})`,
    versionId: effectiveVersionId,
    versionLabel: `V${targetVersionNumber}`,
    ...(sectionQuery
      ? { sectionLabel: `关键词「${sectionQuery}」(${selectedSections.length}/${sections.length})` }
      : selectedSections.length > 0
        ? { sectionLabel: `${selectedSections.length}/${sections.length} 章节` }
        : {}),
    ...(sheetExtract
      ? {
          sheetName: sheetExtract.sheetName,
          cellRange: `${sheetExtract.colRange ?? 'A'} · 行 ${sheetExtract.rowRange ?? '1'}`,
        }
      : {}),
    content: rawSlice.slice(0, 32_000),
    coverage: {
      unit: 'chars',
      extracted: rawSlice.length,
      deliveredToModel: rawSlice.length,
      total: fullFormatted.length,
      complete: !isTruncated,
      totalSections: sections.length,
      deliveredSections: selectedSections.length,
      charOffset: safeOffset,
      nextCharOffset,
      ...(truncationReasons.length > 0
        ? { truncationReason: truncationReasons.join('；').slice(0, 320) }
        : {}),
    },
  };

  return {
    ok: true,
    summary,
    output: {
      renderer: 'markdown',
      title: `文档校审原文提取 · ${node.name} (V${targetVersionNumber})`,
      markdown: markdown.slice(0, 11_950),
    },
    evidence: [evidenceItem],
    clientActions: [],
    data: {
      nodeId: node.id,
      fileName: node.name,
      virtualPath: node.virtual_path,
      locationId: node.location_id,
      format: ext,
      versionNumber: targetVersionNumber,
      latestVersionNumber,
      versionId: effectiveVersionId,
      versionSource,
      sectionOutline,
      matchedBySectionQuery,
      ...(sheetExtract
        ? {
            workbookSheets: workbookSheetNames,
            activeSheet: sheetExtract.sheetName,
            rowRange: sheetExtract.rowRange,
            colRange: sheetExtract.colRange,
            readRows: sheetExtract.readRows,
            totalRows: sheetExtract.totalRows,
            readCols: sheetExtract.readCols,
            totalCols: sheetExtract.totalCols,
          }
        : {
            readSections: selectedSections.length,
            totalSections: sections.length,
          }),
      charOffset: safeOffset,
      nextCharOffset,
      extractedChars: rawSlice.length,
      deliveredToModelChars: rawSlice.length,
      totalChars: fullFormatted.length,
      truncated: isTruncated,
      truncationReasons,
      fileRef,
    },
  };
}
