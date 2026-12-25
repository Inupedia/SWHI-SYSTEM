import { WorkspaceContextRefSchema } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import {
  classifyFileCategory,
  extractFilesContextHints,
  FILES_AI_TOOL_DECLARATIONS,
  formatBytesHuman,
} from './declarations.js';
import {
  parseCsvToMatrix,
  parseJsonArrayToMatrix,
  serializeMatrixToCsv,
  serializeMatrixToJson,
  serializeMatrixToMarkdown,
  worksheetJsonToMatrix,
} from './tabular-convert.js';

describe('files.workspace AI SDK tool declarations, context hints, and tabular conversion', () => {
  const FOLDER_ID = '11111111-1111-4111-8111-111111111111';
  const FILE_A = '22222222-2222-4222-8222-222222222222';
  const FILE_B = '33333333-3333-4333-8333-333333333333';

  it('validates all 5 files.workspace AI tools and extracts active context selection hints', () => {
    expect(FILES_AI_TOOL_DECLARATIONS.map((t) => t.id)).toEqual([
      'files.workspace.search',
      'files.workspace.stats',
      'files.workspace.preview_or_open',
      'files.workspace.organize',
      'files.workspace.convert',
    ]);
    expect(classifyFileCategory('dwg')).toBe('drawing');
    expect(classifyFileCategory('.xlsx')).toBe('spreadsheet');
    expect(formatBytesHuman(1536 * 1024)).toBe('1.5 MB');

    const ctx = WorkspaceContextRefSchema.parse({
      type: 'files.selection',
      id: FILE_A,
      label: '已选 2 项',
      attributes: {
        locationId: 'space.project',
        folderId: FOLDER_ID,
        selectedIds: `${FILE_A},${FILE_B}`,
        selectedCount: 2,
      },
    });
    const hints = extractFilesContextHints({ appId: 'files.workspace', context: ctx });
    expect(hints).toEqual({
      locationId: 'space.project',
      folderId: FOLDER_ID,
      selectedIds: [FILE_A, FILE_B],
      label: '已选 2 项',
    });
  });

  it('converts deterministically between Worksheet JSON, CSV, JSON records, and Markdown tables', () => {
    const wsMatrix = worksheetJsonToMatrix({
      sheets: [
        {
          name: '清单',
          columnCount: 3,
          rows: [
            [0, 1, [[0, 1, '编号'], [1, 1, '图纸名称'], [2, 1, '版本']]],
            [1, 1, [[0, 1, 'H-01'], [1, 1, '枢纽总平面,修订'], [2, 1, 'v2']]],
          ],
        },
      ],
    });
    expect(wsMatrix).toEqual([
      ['编号', '图纸名称', '版本'],
      ['H-01', '枢纽总平面,修订', 'v2'],
    ]);

    const csv = serializeMatrixToCsv(wsMatrix);
    expect(csv).toBe('编号,图纸名称,版本\nH-01,"枢纽总平面,修订",v2');
    expect(parseCsvToMatrix(csv)).toEqual(wsMatrix);

    const jsonText = serializeMatrixToJson(wsMatrix);
    expect(JSON.parse(jsonText)).toEqual([
      { 编号: 'H-01', 图纸名称: '枢纽总平面,修订', 版本: 'v2' },
    ]);
    expect(parseJsonArrayToMatrix(jsonText)).toEqual(wsMatrix);

    const md = serializeMatrixToMarkdown(wsMatrix);
    expect(md).toContain('| 编号 | 图纸名称 | 版本 |');
    expect(md).toContain('| H-01 | 枢纽总平面,修订 | v2 |');
  });
});
