import { inflateSync } from 'node:zlib';
import { serializeMatrixToMarkdown } from './tabular-convert.js';

export interface DocSection {
  index: number;
  heading: string | null;
  body: string;
}

export interface ParsedSpreadsheetExtract {
  sheetName: string;
  markdown: string;
  readRows: number;
  totalRows: number;
  readCols: number;
  totalCols: number;
  rowRange: string | null;
  colRange: string | null;
  rowTruncated: boolean;
  colTruncated: boolean;
}

export interface XlsxSheetManifestItem {
  name: string;
  entryPath: string;
}

const MAX_SHEET_ROWS = 300;
const MAX_SHEET_COLS = 32;

export function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec) || 32))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16) || 32));
}

export function columnIndexToExcelLetters(colIndexZeroBased: number): string {
  let n = colIndexZeroBased + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

export function parseExcelCellCoordinate(
  cellRef: string
): { colIndex: number; rowNumber: number } | null {
  const m = /^([A-Za-z]+)(\d+)$/.exec(cellRef.trim());
  if (!m) return null;
  const letters = m[1]!.toUpperCase();
  let colIndex = 0;
  for (let i = 0; i < letters.length; i += 1) {
    const code = letters.charCodeAt(i);
    if (code < 65 || code > 90) return null;
    colIndex = colIndex * 26 + (code - 64);
  }
  const rowNumber = Number(m[2]);
  if (!Number.isInteger(rowNumber) || rowNumber < 1) return null;
  return { colIndex: colIndex - 1, rowNumber };
}

export function parseXlsxWorkbookManifest(
  workbookXml: string | null,
  relsXml: string | null,
  availableEntryPaths: readonly string[]
): XlsxSheetManifestItem[] {
  const relTargetById = new Map<string, string>();
  if (relsXml) {
    const relRe = /<Relationship\b([^>]*)\/?>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = relRe.exec(relsXml)) !== null) {
      const attrs = rm[1]!;
      const id = /\bId="([^"]+)"/i.exec(attrs)?.[1];
      const target = /\bTarget="([^"]+)"/i.exec(attrs)?.[1];
      if (id && target) {
        const normalized = target.startsWith('/')
          ? target.replace(/^\/+/, '')
          : target.startsWith('xl/')
            ? target
            : `xl/${target.replace(/^\.\//, '')}`;
        relTargetById.set(id, normalized);
      }
    }
  }

  const sheets: XlsxSheetManifestItem[] = [];
  if (workbookXml) {
    const sheetRe = /<sheet\b([^>]*)\/?>/gi;
    let sm: RegExpExecArray | null;
    let idx = 0;
    while ((sm = sheetRe.exec(workbookXml)) !== null) {
      idx += 1;
      const attrs = sm[1]!;
      const rawName = /\bname="([^"]+)"/i.exec(attrs)?.[1];
      const rId = /\br:id="([^"]+)"/i.exec(attrs)?.[1];
      const name = rawName ? decodeXmlEntities(rawName) : `Sheet${idx}`;
      const mappedPath = (rId && relTargetById.get(rId)) || `xl/worksheets/sheet${idx}.xml`;
      if (availableEntryPaths.includes(mappedPath)) {
        sheets.push({ name, entryPath: mappedPath });
      }
    }
  }

  if (sheets.length > 0) return sheets;

  return availableEntryPaths
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((entryPath, i) => ({ name: `Sheet${i + 1}`, entryPath }));
}

export function parseXlsxSharedStrings(sharedStringsXml: string | null): string[] {
  const shared: string[] = [];
  if (!sharedStringsXml) return shared;
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let sm: RegExpExecArray | null;
  while ((sm = siRe.exec(sharedStringsXml)) !== null) {
    const texts: string[] = [];
    const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tRe.exec(sm[1]!)) !== null) texts.push(decodeXmlEntities(tm[1]!));
    shared.push(texts.join(''));
  }
  return shared;
}

/**
 * Parses an XLSX worksheet XML respecting exact cell coordinates (`r="C2"`) so sparse rows
 * with empty cells never shift values into adjacent columns, and annotates exact row/column headers.
 */
export function parseXlsxSheetXml(params: {
  sheetName: string;
  sheetXml: string;
  sharedStrings: readonly string[];
  maxRows?: number;
  maxCols?: number;
}): ParsedSpreadsheetExtract {
  const maxRows = params.maxRows ?? MAX_SHEET_ROWS;
  const maxCols = params.maxCols ?? MAX_SHEET_COLS;
  const shared = params.sharedStrings;

  const parsedRows: Array<{ rowNum: number; cells: Map<number, string> }> = [];
  let maxObservedCol = -1;
  let autoRowNum = 0;

  const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(params.sheetXml)) !== null) {
    const rowAttrs = rm[1]!;
    const rowInner = rm[2]!;
    const explicitRow = Number(/\br="(\d+)"/.exec(rowAttrs)?.[1] ?? 0);
    autoRowNum = explicitRow > 0 ? explicitRow : autoRowNum + 1;
    const rowNum = autoRowNum;

    const cells = new Map<number, string>();
    let seqColCursor = 0;
    const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm: RegExpExecArray | null;
    while ((cm = cellRe.exec(rowInner)) !== null) {
      const attrs = cm[1]!;
      const body = cm[2] ?? '';
      const refAttr = /\br="([A-Za-z]+\d+)"/.exec(attrs)?.[1];
      const coord = refAttr ? parseExcelCellCoordinate(refAttr) : null;
      const colIndex = coord ? coord.colIndex : seqColCursor;
      seqColCursor = colIndex + 1;

      const cellType = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? '';
      let val = '';
      if (cellType === 'inlineStr') {
        const texts: string[] = [];
        const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
        let tm: RegExpExecArray | null;
        while ((tm = tRe.exec(body)) !== null) texts.push(decodeXmlEntities(tm[1]!));
        val = texts.join('');
      } else {
        const vMatch = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body);
        const rawVal = vMatch ? decodeXmlEntities(vMatch[1]!).trim() : '';
        if (cellType === 's') {
          const idx = Number(rawVal);
          val = Number.isInteger(idx) && shared[idx] !== undefined ? shared[idx]! : rawVal;
        } else if (cellType === 'b') {
          val = rawVal === '1' ? 'TRUE' : rawVal === '0' ? 'FALSE' : rawVal;
        } else {
          val = rawVal;
        }
      }

      if (val.trim().length > 0) {
        cells.set(colIndex, val);
        if (colIndex > maxObservedCol) maxObservedCol = colIndex;
      }
    }

    if (cells.size > 0) {
      parsedRows.push({ rowNum, cells });
    }
  }

  return formatSparseRowsToExtract({
    sheetName: params.sheetName,
    parsedRows,
    totalCols: maxObservedCol + 1,
    maxRows,
    maxCols,
  });
}

export function formatDenseMatrixToExtract(params: {
  sheetName: string;
  matrix: readonly (readonly string[])[];
  maxRows?: number;
  maxCols?: number;
}): ParsedSpreadsheetExtract {
  const maxRows = params.maxRows ?? MAX_SHEET_ROWS;
  const maxCols = params.maxCols ?? MAX_SHEET_COLS;
  const parsedRows: Array<{ rowNum: number; cells: Map<number, string> }> = [];
  let maxObservedCol = -1;

  params.matrix.forEach((row, idx) => {
    const cells = new Map<number, string>();
    row.forEach((cell, cIdx) => {
      const val = String(cell ?? '');
      if (val.trim().length > 0) {
        cells.set(cIdx, val);
        if (cIdx > maxObservedCol) maxObservedCol = cIdx;
      }
    });
    if (cells.size > 0) {
      parsedRows.push({ rowNum: idx + 1, cells });
    }
  });

  return formatSparseRowsToExtract({
    sheetName: params.sheetName,
    parsedRows,
    totalCols: maxObservedCol + 1,
    maxRows,
    maxCols,
  });
}

function formatSparseRowsToExtract(params: {
  sheetName: string;
  parsedRows: ReadonlyArray<{ rowNum: number; cells: Map<number, string> }>;
  totalCols: number;
  maxRows: number;
  maxCols: number;
}): ParsedSpreadsheetExtract {
  const { sheetName, parsedRows, totalCols, maxRows, maxCols } = params;
  if (parsedRows.length === 0 || totalCols <= 0) {
    return {
      sheetName,
      markdown: '',
      readRows: 0,
      totalRows: 0,
      readCols: 0,
      totalCols: 0,
      rowRange: null,
      colRange: null,
      rowTruncated: false,
      colTruncated: false,
    };
  }

  const slicedRows = parsedRows.slice(0, maxRows);
  const readCols = Math.min(totalCols, maxCols);
  const coordHeader = [
    '行号',
    ...Array.from({ length: readCols }, (_, c) => columnIndexToExcelLetters(c)),
  ];
  const matrixWithCoords: string[][] = [coordHeader];

  for (const r of slicedRows) {
    const rowArr: string[] = [String(r.rowNum)];
    for (let c = 0; c < readCols; c += 1) {
      rowArr.push(r.cells.get(c) ?? '');
    }
    matrixWithCoords.push(rowArr);
  }

  const firstRowNum = slicedRows[0]!.rowNum;
  const lastRowNum = slicedRows[slicedRows.length - 1]!.rowNum;

  return {
    sheetName,
    markdown: serializeMatrixToMarkdown(matrixWithCoords),
    readRows: slicedRows.length,
    totalRows: parsedRows.length,
    readCols,
    totalCols,
    rowRange: `${firstRowNum}-${lastRowNum}`,
    colRange: `A-${columnIndexToExcelLetters(readCols - 1)}`,
    rowTruncated: parsedRows.length > maxRows,
    colTruncated: totalCols > maxCols,
  };
}

export function parseDocxXmlToSections(xml: string): DocSection[] {
  const sections: DocSection[] = [];
  let currentHeading: string | null = null;
  let currentLines: string[] = [];

  const flush = () => {
    const joined = currentLines.join('\n').trim();
    if (currentHeading || joined) {
      sections.push({ index: sections.length + 1, heading: currentHeading, body: joined });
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

export function parseOdtXmlToSections(xml: string): DocSection[] {
  const sections: DocSection[] = [];
  let currentHeading: string | null = null;
  let currentLines: string[] = [];
  const flush = () => {
    const joined = currentLines.join('\n').trim();
    if (currentHeading || joined) {
      sections.push({ index: sections.length + 1, heading: currentHeading, body: joined });
    }
    currentLines = [];
  };

  const blockRe = /<text:(h|p)\b[^>]*>([\s\S]*?)<\/text:\1>/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(xml)) !== null) {
    const tag = m[1];
    const clean = decodeXmlEntities(
      m[2]!.replace(/<text:tab[^>]*\/>/g, '\t').replace(/<[^>]+>/g, '')
    ).trim();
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

export function parseMarkdownToSections(text: string): DocSection[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const sections: DocSection[] = [];
  let heading: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    const joined = buf.join('\n').trim();
    if (heading || joined) {
      sections.push({ index: sections.length + 1, heading, body: joined });
    }
    buf = [];
  };
  for (const line of lines) {
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(line.trim());
    const cnMatch =
      !hMatch &&
      /^(?:第[一二三四五六七八九十百0-9]+[章节篇]|[一二三四五六七八九十]+、|\d+(?:\.\d+){0,2}\s+\S)/.test(
        line.trim()
      ) &&
      line.trim().length <= 80;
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

export function extractPdfTextSections(buf: Buffer): DocSection[] {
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
