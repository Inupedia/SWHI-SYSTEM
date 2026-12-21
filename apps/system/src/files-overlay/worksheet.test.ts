import { describe, expect, it } from 'vitest';
import { parseWorkbook, previewRows } from './worksheet';

describe('worksheet preview', () => {
  it('expands runs with blank cells and blank rows', () => {
    const sheet = { name: '明细', rowCount: 3, columnCount: 4, rows: [[1, 2, [[1, 2, 'A']]]] };
    const parsed = parseWorkbook({ sheets: [sheet] });
    expect(previewRows(parsed!.sheets[0]!)).toEqual([
      ['', '', '', ''],
      ['', 'A', 'A', ''],
      ['', 'A', 'A', ''],
    ]);
  });

  it('limits expansion even for large repeated ranges', () => {
    const rows = previewRows({
      name: 'sheet', rowCount: 1000000, columnCount: 10000,
      rows: [[299, 999701, [[39, 9961, 'end']]]],
    });
    expect(rows).toHaveLength(300);
    expect(rows[299]).toHaveLength(40);
    expect(rows[299]?.[39]).toBe('end');
  });

  it('rejects invalid sheets so the document viewer can take over', () => {
    expect(parseWorkbook({ sheets: [] })).toBeNull();
    expect(parseWorkbook({ sheets: [{ name: 'bad', rowCount: 1, columnCount: 1, rows: [['a']] }] })).toBeNull();
  });
});
