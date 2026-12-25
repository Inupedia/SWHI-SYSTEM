export interface WorksheetJsonShape {
  sheets?: Array<{
    name?: string;
    rows?: Array<[number, number, Array<[number, number, string]>]>;
    rowCount?: number;
    columnCount?: number;
  }>;
}

export function worksheetJsonToMatrix(parsed: WorksheetJsonShape): string[][] {
  const firstSheet = parsed.sheets?.[0];
  if (!firstSheet || !Array.isArray(firstSheet.rows) || firstSheet.rows.length === 0) {
    return [];
  }
  const maxCols = Math.min(256, Math.max(1, firstSheet.columnCount ?? 1));
  const out: string[][] = [];
  for (const rowTuple of firstSheet.rows.slice(0, 5000)) {
    const cells = Array.isArray(rowTuple?.[2]) ? rowTuple[2] : [];
    let highestCol = 0;
    const rowMap = new Map<number, string>();
    for (const cell of cells) {
      const colIdx = typeof cell?.[0] === 'number' ? cell[0] : 0;
      const text = typeof cell?.[2] === 'string' ? cell[2] : '';
      if (colIdx < maxCols) {
        rowMap.set(colIdx, text);
        if (colIdx + 1 > highestCol) highestCol = colIdx + 1;
      }
    }
    const width = Math.max(highestCol, 1);
    const rowArr: string[] = [];
    for (let c = 0; c < width; c += 1) {
      rowArr.push(rowMap.get(c) ?? '');
    }
    out.push(rowArr);
  }
  return out;
}

const MAX_TABULAR_ROWS = 5000;

export function parseCsvToMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const text = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (rows.length >= MAX_TABULAR_ROWS) break;
    } else {
      field += ch;
    }
  }
  if ((field.length > 0 || row.length > 0) && rows.length < MAX_TABULAR_ROWS) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function parseJsonArrayToMatrix(jsonText: string): string[][] {
  const parsed = JSON.parse(jsonText) as unknown;
  if (!Array.isArray(parsed) || parsed.length === 0) return [];
  if (Array.isArray(parsed[0])) {
    return parsed
      .slice(0, MAX_TABULAR_ROWS)
      .map((r) => (Array.isArray(r) ? r.map((v) => (v == null ? '' : String(v))) : []));
  }
  const records = parsed
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === 'object' && !Array.isArray(item))
    )
    .slice(0, MAX_TABULAR_ROWS - 1);
  if (records.length === 0) return [];
  const headers: string[] = [];
  const seen = new Set<string>();
  for (const rec of records) {
    for (const key of Object.keys(rec)) {
      if (!seen.has(key) && headers.length < 128) {
        seen.add(key);
        headers.push(key);
      }
    }
  }
  return [
    headers,
    ...records.map((rec) =>
      headers.map((h) => {
        const val = rec[h];
        if (val == null) return '';
        return typeof val === 'object' ? JSON.stringify(val) : String(val);
      })
    ),
  ];
}

export function serializeMatrixToCsv(matrix: readonly (readonly string[])[]): string {
  return matrix
    .map((row) =>
      row
        .map((cell) => {
          if (/[",\n\r]/.test(cell)) {
            return `"${cell.replace(/"/g, '""')}"`;
          }
          return cell;
        })
        .join(',')
    )
    .join('\n');
}

export function serializeMatrixToJson(matrix: readonly (readonly string[])[]): string {
  if (matrix.length === 0) return '[]\n';
  if (matrix.length === 1) return `${JSON.stringify(matrix, null, 2)}\n`;
  const headers = matrix[0]!.map((h, idx) => h.trim() || `column_${idx + 1}`);
  const objects = matrix.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = row[idx] ?? '';
    });
    return obj;
  });
  return `${JSON.stringify(objects, null, 2)}\n`;
}

export function serializeMatrixToMarkdown(matrix: readonly (readonly string[])[]): string {
  if (matrix.length === 0) return '（空表格）\n';
  const colCount = Math.max(1, ...matrix.map((r) => r.length));
  const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const padRow = (r: readonly string[]) =>
    Array.from({ length: colCount }, (_, i) => esc(r[i] ?? ''));
  const head = padRow(matrix[0]!);
  const divider = Array.from({ length: colCount }, () => '---');
  const lines = [
    `| ${head.join(' | ')} |`,
    `| ${divider.join(' | ')} |`,
    ...matrix.slice(1).map((r) => `| ${padRow(r).join(' | ')} |`),
  ];
  return `${lines.join('\n')}\n`;
}
