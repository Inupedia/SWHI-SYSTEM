import { WorkspaceContextRefSchema } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import {
  checkUnifiedFileToolNodeScope,
  type ResolvedFilesAudienceConstraint,
} from './audience-scope.js';
import {
  classifyFileCategory,
  extractFilesContextHints,
  FILES_AI_TOOL_DECLARATIONS,
  formatBytesHuman,
} from './declarations.js';
import {
  parseXlsxSharedStrings,
  parseXlsxSheetXml,
  parseXlsxWorkbookManifest,
} from './document-parsers.js';
import { commitOrganizePlan } from './organize-commit.js';
import { handleFilesOrganizeTool } from './organize-handler.js';
import { buildDocumentReadExecutionResult } from './read-document-formatter.js';
import { handleFilesStatsTool } from './stats-handler.js';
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

  it('preserves exact Excel column coordinates on sparse rows (empty B2 does not shift C2 into B2) and marks multi-sheet extracts truncated', () => {
    const sharedStrings = parseXlsxSharedStrings(
      `<sst><si><t>项目</t></si><si><t>设计值</t></si><si><t>实测值</t></si><si><t>流量</t></si></sst>`
    );
    const sparseSheetXml = `
      <worksheet><sheetData>
        <row r="1">
          <c r="A1" t="s"><v>0</v></c>
          <c r="B1" t="s"><v>1</v></c>
          <c r="C1" t="s"><v>2</v></c>
        </row>
        <row r="2">
          <c r="A2" t="s"><v>3</v></c>
          <c r="C2"><v>38.2</v></c>
        </row>
      </sheetData></worksheet>
    `;
    const extract = parseXlsxSheetXml({
      sheetName: '水力参数校核',
      sheetXml: sparseSheetXml,
      sharedStrings,
    });
    expect(extract.colRange).toBe('A-C');
    expect(extract.rowRange).toBe('1-2');
    // Row 2 MUST preserve empty B2 cell between 流量 (A2) and 38.2 (C2): "| 2 | 流量 |  | 38.2 |"
    expect(extract.markdown).toContain('| 行号 | A | B | C |');
    expect(extract.markdown).toContain('| 1 | 项目 | 设计值 | 实测值 |');
    expect(extract.markdown).toContain('| 2 | 流量 |  | 38.2 |');

    const manifest = parseXlsxWorkbookManifest(
      `<workbook><sheets><sheet name="水力参数校核" sheetId="1" r:id="rId1"/><sheet name="消能防冲复核" sheetId="2" r:id="rId2"/></sheets></workbook>`,
      `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`,
      ['xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']
    );
    expect(manifest.map((m) => m.name)).toEqual(['水力参数校核', '消能防冲复核']);

    const docRes = buildDocumentReadExecutionResult({
      node: {
        id: eightFileIds[0]!,
        name: '水力计算书.xlsx',
        kind: 'file',
        extension: 'xlsx',
        size_bytes: 4096,
        version: 4,
        virtual_path: '/A水库工程/水力计算书.xlsx',
        location_id: 'space.project',
        location_category: 'project',
        location_adapter_kind: 'object',
        parent_id: FOLDER_ID,
        storage_key: 'obj/v3',
        external_fingerprint: null,
        external_identity: null,
      } as unknown as Parameters<typeof buildDocumentReadExecutionResult>[0]['node'],
      ext: 'xlsx',
      effectiveVersionId: '33333333-3333-4333-8333-333333333333',
      versionSource: 'pinned_attachment',
      targetVersionNumber: 3,
      latestVersionNumber: 4,
      sections: [{ index: 1, heading: '工作表「水力参数校核」', body: extract.markdown }],
      sheetExtract: extract,
      workbookSheetNames: ['水力参数校核', '消能防冲复核'],
      baseTruncationReasons: ['工作簿共 2 张工作表，本次仅读取「水力参数校核」'],
      sectionQuery: '',
      maxChars: 8000,
    });
    expect(docRes.ok).toBe(true);
    expect(docRes.data).toMatchObject({
      versionNumber: 3,
      latestVersionNumber: 4,
      versionSource: 'pinned_attachment',
      truncated: true,
      activeSheet: '水力参数校核',
      colRange: 'A-C',
    });
    expect(docRes.summary).toContain('V3（锁定历史版本，当前最新为 V4）');
    expect(docRes.summary).not.toContain('全量完整读取');
  });

  it('aborts organize commit when file parent, name, or version drifted since preview and fails closed on unscoped stats', async () => {
    const updateCalls: string[] = [];
    const txQuery = async (sql: string, params?: unknown[]) => {
      if (sql.includes('UPDATE fs_nodes') || sql.includes('INSERT INTO fs_nodes')) {
        updateCalls.push(sql);
        return { rows: [] };
      }
      if (sql.includes('FROM fs_locations l')) {
        return {
          rows: [
            {
              id: 'space.personal',
              name: '个人空间',
              category: 'personal',
              read_only: false,
              adapter_kind: 'object',
              permission: 'write',
            },
          ],
        };
      }
      if (sql.includes('FROM fs_nodes n') && sql.includes('WHERE n.id = $1')) {
        const nodeId = params?.[0];
        if (nodeId === FOLDER_ID) {
          return {
            rows: [
              {
                id: FOLDER_ID,
                name: '工作目录',
                kind: 'folder',
                status: 'active',
                parent_id: null,
                location_id: 'space.personal',
                location_category: 'personal',
                location_read_only: false,
                location_adapter_kind: 'object',
                hidden_by_parent: false,
                owner_user_id: '11111111-1111-4111-8111-111111111199',
                owner_login: 'chenwy',
                version: 1,
                virtual_path: '/工作目录',
              },
            ],
          };
        }
        // Simulate file version advancing from V2 -> V3 after plan preview!
        return {
          rows: [
            {
              id: eightFileIds[0],
              name: '初步设计报告.docx',
              kind: 'file',
              status: 'active',
              parent_id: FOLDER_ID,
              location_id: 'space.personal',
              location_category: 'personal',
              location_read_only: false,
              location_adapter_kind: 'object',
              hidden_by_parent: false,
              owner_user_id: '11111111-1111-4111-8111-111111111199',
              owner_login: 'chenwy',
              version: 3,
              virtual_path: '/工作目录/初步设计报告.docx',
            },
          ],
        };
      }
      return { rows: [] };
    };
    const driftPool = {
      query: txQuery,
      async connect() {
        return { query: txQuery, release() {} };
      },
    } as unknown as Pool;

    const driftRes = await commitOrganizePlan(
      driftPool,
      undefined,
      {
        id: '11111111-1111-4111-8111-111111111199',
        login: 'chenwy',
        roles: ['designer'],
      } as unknown as Parameters<typeof commitOrganizePlan>[2],
      {
        locationId: 'space.personal',
        folderId: FOLDER_ID,
        strategy: 'by_category',
        operations: [
          {
            nodeId: eightFileIds[0]!,
            sourceName: '初步设计报告.docx',
            targetSubfolder: '文档',
            nextName: '初步设计报告.docx',
            expectedParentId: FOLDER_ID,
            expectedVersion: 2,
          },
        ],
      },
      'req-drift-1'
    );
    expect(driftRes.ok).toBe(false);
    expect(driftRes.executionStatus).toBe('failed');
    expect(driftRes.summary).toContain('新版本（V3）');
    expect(updateCalls).toHaveLength(0);

    // P2-2: handleFilesStatsTool with default scope='current' and no open folder/location fails closed
    const statsNoTargetPool = {
      async query(sql: string) {
        if (sql.includes('fs_platform_users')) return { rows: [] };
        throw new Error(`Unexpected global stats scan when scope=current has no context: ${sql}`);
      },
    } as unknown as Pool;

    const unscopedStats = await handleFilesStatsTool(statsNoTargetPool, {
      actor: {
        userId: '11111111-1111-4111-8111-111111111199',
        login: 'chenwy',
        roles: ['designer'],
      },
      phase: 'query',
      input: { scope: 'current' },
      activeContext: null,
      audienceScope: null,
      requestId: 'req-stats-1',
      signal: new AbortController().signal,
    });
    expect(unscopedStats.ok).toBe(false);
    expect(unscopedStats.summary).toContain('scope=all');
  });

  it('enforces 4-way project subtree intersection (P0-2) so Project A group chat rejects Project B same-named files and missing project spaces', async () => {
    const PROJ_A_ROOT = 'aaaaaaaa-0000-4000-8000-000000000001';
    const PROJ_B_ROOT = 'bbbbbbbb-0000-4000-8000-000000000002';
    const PROJ_A_DOC = 'aaaaaaaa-1111-4111-8111-111111111111';
    const PROJ_B_DOC = 'bbbbbbbb-2222-4222-8222-222222222222';

    const mockPool = {
      async query(sql: string, params?: unknown[]) {
        if (sql.includes('WITH RECURSIVE ancestors AS')) {
          const nodeId = params?.[0];
          const rootId = params?.[1];
          // PROJ_A_DOC is under PROJ_A_ROOT; PROJ_B_DOC is under PROJ_B_ROOT!
          const matched =
            (nodeId === PROJ_A_DOC && rootId === PROJ_A_ROOT) ||
            (nodeId === PROJ_B_DOC && rootId === PROJ_B_ROOT);
          return { rows: matched ? [{ '?column?': 1 }] : [] };
        }
        if (sql.includes('FROM fs_nodes n') && sql.includes('WHERE n.id = $1')) {
          const id = params?.[0];
          return {
            rows: [
              {
                id,
                name: '初步设计报告.docx',
                kind: 'file',
                status: 'active',
                parent_id: id === PROJ_A_DOC ? PROJ_A_ROOT : PROJ_B_ROOT,
                location_id: 'space.project',
                location_category: 'project',
                location_read_only: false,
                location_adapter_kind: 'object',
                hidden_by_parent: false,
                membership: 'write',
                owner_user_id: null,
                owner_login: 'zhanggong',
                version: 1,
                clearance_mode: 'inherit',
                virtual_path:
                  id === PROJ_A_DOC
                    ? '/A水库工程/初步设计报告.docx'
                    : '/B水库工程/初步设计报告.docx',
              },
            ],
          };
        }
        if (sql.includes('fs_grants')) {
          return { rows: [{ role: 'editor' }] };
        }
        return { rows: [] };
      },
    } as unknown as Pool;

    const actor = {
      id: '11111111-1111-4111-8111-111111111199',
      login: 'zhanggong',
      roles: ['admin'],
      grantedPermissions: ['files:read', 'files:write'],
    } as unknown as Parameters<typeof checkUnifiedFileToolNodeScope>[0]['fileActor'];

    const projectAAudience: ResolvedFilesAudienceConstraint = {
      isShared: true,
      excludePersonal: true,
      missingProjectSpace: false,
      projectId: 'PRJ-A',
      lockedLocationId: 'space.project',
      lockedRootFolderId: PROJ_A_ROOT,
      lockedProjectLabel: 'A 水库工程',
      otherMemberActors: [],
      audienceMemberUserIds: [],
    };

    const allowA = await checkUnifiedFileToolNodeScope({
      db: mockPool,
      fileActor: actor,
      nodeId: PROJ_A_DOC,
      requiredAccess: 'read',
      audience: projectAAudience,
    });
    expect(allowA.ok).toBe(true);

    const denyB = await checkUnifiedFileToolNodeScope({
      db: mockPool,
      fileActor: actor,
      nodeId: PROJ_B_DOC,
      requiredAccess: 'read',
      audience: projectAAudience,
    });
    expect(denyB.ok).toBe(false);
    if (!denyB.ok) {
      expect(denyB.message).toContain('A 水库工程');
    }

    const denyMissingSpace = await checkUnifiedFileToolNodeScope({
      db: mockPool,
      fileActor: actor,
      nodeId: PROJ_A_DOC,
      requiredAccess: 'read',
      audience: { ...projectAAudience, missingProjectSpace: true, lockedRootFolderId: null },
    });
    expect(denyMissingSpace.ok).toBe(false);
  });
});
