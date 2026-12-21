import { z } from 'zod';

const count = z.number().int().nonnegative();
const cells = z.array(z.tuple([count, count, z.string()]));
const workbook = z.object({
  sheets: z.array(z.object({
    name: z.string(), rowCount: count, columnCount: count,
    rows: z.array(z.tuple([count, count, cells])),
  })).min(1),
  truncated: z.boolean().optional(),
});

export type Workbook = z.infer<typeof workbook>;

export function parseWorkbook(value: unknown) {
  const result = workbook.safeParse(value);
  return result.success ? result.data : null;
}

// Row and cell runs use zero-based start and repeat counts. Bound both axes
// before expanding, even when a spreadsheet contains millions of empty cells.
export function previewRows(sheet: Workbook['sheets'][number]) {
  const height = Math.min(300, sheet.rowCount);
  const width = Math.min(40, sheet.columnCount);
  const rows = Array.from({ length: height }, () => Array<string>(width).fill(''));
  for (const [start, length, values] of sheet.rows) {
    if (start >= height) break;
    const row = Array<string>(width).fill('');
    for (const [col, repeat, text] of values) row.fill(text, col, Math.min(width, col + repeat));
    rows.fill(row, start, Math.min(height, start + length));
  }
  return rows;
}
