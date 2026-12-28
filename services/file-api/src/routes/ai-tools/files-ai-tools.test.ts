import { WorkspaceContextRefSchema } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import {
  classifyFileCategory,
  extractFilesContextHints,
  FILES_AI_TOOL_DECLARATIONS,
  formatBytesHuman,
} from './declarations.js';
import { handleFilesOrganizeTool } from './organize-handler.js';
import {
  parseCsvToMatrix,
  parseJsonArrayToMatrix,
  serializeMatrixToCsv,
  serializeMatrixToJson,
  serializeMatrixToMarkdown,
  worksheetJsonToMatrix,
} from './tabular-convert.js';

describe('files.workspace AI SDK tool declarations, full selections, and fail-closed boundaries', () => {
  const FOLDER_ID = '11111111-1111-4111-8111-111111111111';
  const eightFileIds = Array.from(
    { length: 8 },
    (_, i) => `22222222-2222-4222-8222-22222222220${i + 1}`
  );

  it('validates all 7 files.workspace AI tools and preserves all 8 selected file UUIDs without 4-item truncation', () => {
    expect(FILES_AI_TOOL_DECLARATIONS.map((t) => t.id)).toEqual([
      'files.workspace.search',
      'files.workspace.stats',
      'files.workspace.preview_or_open',
      'files.workspace.read_document',
      'files.workspace.inspect_collaboration',
      'files.workspace.organize',
      'files.workspace.convert',
    ]);
    expect(classifyFileCategory('dwg')).toBe('drawing');
    expect(classifyFileCategory('.xlsx')).toBe('spreadsheet');
    expect(formatBytesHuman(1536 * 1024)).toBe('1.5 MB');

    const ctx = WorkspaceContextRefSchema.parse({
      type: 'files.selection',
      id: eightFileIds[0]!,
      label: '已选 8 项',
      selectionIds: eightFileIds,
      attributes: {
        locationId: 'space.project',
        folderId: FOLDER_ID,
        selectedIds: eightFileIds.slice(0, 4).join(','),
        selectedCount: 8,
      },
    });
    const hints = extractFilesContextHints({ appId: 'files.workspace', context: ctx });
    expect(hints.selectedIds).toHaveLength(8);
    expect(hints.selectedIds).toEqual(eightFileIds);
    expect(hints.selectionTruncated).toBe(false);
  });

  it('fails closed when onlySelected=true has zero selected files instead of expanding to the whole folder', async () => {
    const fakePool = {
      async query(sql: string) {
        if (sql.includes('fs_platform_users')) return { rows: [] };
        throw new Error(`Unexpected folder scan query when onlySelected=true has no selection: ${sql}`);
      },
    } as unknown as Pool;

    const res = await handleFilesOrganizeTool(fakePool, undefined, {
      actor: {
        userId: '11111111-1111-4111-8111-111111111199',
        login: 'chenwy',
        roles: ['designer'],
      },
      input: { strategy: 'by_category', onlySelected: true },
      phase: 'plan',
      activeContext: {
        appId: 'files.workspace',
        context: {
          type: 'files.folder',
          id: FOLDER_ID,
          label: '水工设计图目录',
          attributes: { locationId: 'space.project', folderId: FOLDER_ID, selectedCount: 0 },
        },
      },
      audienceScope: null,
      requestId: 'req-test-1',
      signal: new AbortController().signal,
    });

    expect(res.ok).toBe(false);
    expect(res.summary).toContain('不会扩大到整个目录');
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
