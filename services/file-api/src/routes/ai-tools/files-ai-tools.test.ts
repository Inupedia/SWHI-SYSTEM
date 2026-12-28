import { WorkspaceContextRefSchema } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { batchEvaluateAudienceNodeAccess } from '../../auth/batch-authorize.js';
import { satisfiesRequiredAccess, type ScopedFileNode } from '../../auth/scope.js';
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
import { commitConvertPlan } from './convert-commit.js';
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

  it('separates browse permission from ai_content_read, preserves >3 structured pinnedFiles versions, and evaluates 100x10 audience ACLs in O(1) batch SQL queries', async () => {
    const sampleNode = {
      id: eightFileIds[0]!,
      location_category: 'project',
      location_read_only: false,
    } as unknown as ScopedFileNode;

    // 1. `browse`-only grant satisfies metadata `read`, but MUST NOT satisfy `ai_content_read`!
    expect(satisfiesRequiredAccess('read', sampleNode, new Set(['browse']))).toBe(true);
    expect(satisfiesRequiredAccess('ai_content_read', sampleNode, new Set(['browse']))).toBe(false);
    expect(satisfiesRequiredAccess('ai_content_read', sampleNode, new Set(['preview']))).toBe(true);
    expect(satisfiesRequiredAccess('ai_content_read', sampleNode, new Set(['download']))).toBe(true);

    // 2. Structured `pinnedFiles` preserves all 3+ locked attachment versionIds without 155-char string truncation
    const v1 = '11111111-aaaa-4111-8111-111111111101';
    const v2 = '11111111-aaaa-4111-8111-111111111102';
    const v3 = '11111111-aaaa-4111-8111-111111111103';
    const hints = extractFilesContextHints({
      appId: 'files.workspace',
      context: { type: 'files.selection', id: eightFileIds[0]! },
      pinnedFiles: [
        { v: 1, resourceId: eightFileIds[0]!, revision: { mode: 'pinned', versionId: v1 } },
        { v: 1, resourceId: eightFileIds[1]!, revision: { mode: 'pinned', versionId: v2 } },
        { v: 1, resourceId: eightFileIds[2]!, revision: { mode: 'pinned', versionId: v3 } },
      ],
    });
    expect(hints.pinnedVersionsByNodeId[eightFileIds[0]!]).toBe(v1);
    expect(hints.pinnedVersionsByNodeId[eightFileIds[1]!]).toBe(v2);
    expect(hints.pinnedVersionsByNodeId[eightFileIds[2]!]).toBe(v3);

    // 3. Batch authorization: 100 nodes * 10 group members (1,000 checks) executes <= 7 SQL queries total!
    const hundredNodeIds = Array.from(
      { length: 100 },
      (_, idx) => `44444444-4444-4444-8444-${String(idx + 1).padStart(12, '0')}`
    );
    const primaryActor = {
      id: '99999999-0000-4000-8000-000000000001',
      login: 'member_1',
      roles: ['designer'],
    };
    const ninePeers = Array.from({ length: 9 }, (_, idx) => ({
      id: `99999999-0000-4000-8000-${String(idx + 2).padStart(12, '0')}`,
      login: `member_${idx + 2}`,
      roles: ['designer'],
    }));

    let sqlQueryCount = 0;
    const batchPool = {
      async query(sql: string) {
        sqlQueryCount += 1;
        if (sql.includes('WITH RECURSIVE tree AS')) {
          return {
            rows: [
              {
                id: FOLDER_ID,
                parent_id: null,
                acl_inherit: true,
                kind: 'folder',
                status: 'active',
                location_id: 'space.project',
                location_category: 'project',
                location_read_only: false,
                location_adapter_kind: 'managed_posix',
                owner_user_id: null,
                owner_login: 'member_1',
                virtual_path: '/东江枢纽',
                sensitivity_level: 'internal',
                no_external_share: false,
                max_access_tier: 'full',
                root_project_id: 'PRJ-DJ',
                root_project_status: 'active',
                root_dept_id: null,
                hidden_by_parent: false,
                current_version_id: null,
              },
              ...hundredNodeIds.map((id, idx) => ({
                id,
                parent_id: FOLDER_ID,
                acl_inherit: true,
                kind: 'file',
                status: 'active',
                location_id: 'space.project',
                location_category: 'project',
                location_read_only: false,
                location_adapter_kind: 'managed_posix',
                owner_user_id: null,
                owner_login: 'member_1',
                virtual_path: `/东江枢纽/报告_${idx}.docx`,
                // Last 5 files require `controlled` clearance; peer #9 only has `internal` clearance!
                sensitivity_level: idx >= 95 ? 'controlled' : 'internal',
                no_external_share: false,
                max_access_tier: 'full',
                root_project_id: null,
                root_project_status: null,
                root_dept_id: null,
                hidden_by_parent: false,
                current_version_id: null,
              })),
            ],
          };
        }
        if (sql.includes('FROM fs_space_memberships')) {
          return {
            rows: [primaryActor, ...ninePeers].map((a) => ({
              location_id: 'space.project',
              user_id: a.id,
              lower_login: a.login,
              permission: 'read',
            })),
          };
        }
        if (sql.includes('FROM fs_platform_users')) {
          return {
            rows: [primaryActor, ...ninePeers].map((a, idx) => ({
              platform_user_id: a.id,
              clearance_level: idx === 9 ? 'internal' : 'controlled',
            })),
          };
        }
        return { rows: [] };
      },
    } as unknown as Pool;

    const decisions = await batchEvaluateAudienceNodeAccess({
      db: batchPool,
      nodeIds: hundredNodeIds,
      primaryActor: primaryActor as never,
      peerActors: ninePeers as never,
      requiredAccess: 'read',
    });

    expect(sqlQueryCount).toBeLessThanOrEqual(7);
    expect(decisions.get(hundredNodeIds[0]!)).toEqual({ actorAllowed: true, sharedAllowed: true });
    // Node 98 is `controlled` -> primaryActor (`controlled`) can read, but peer #9 (`internal`) cannot -> sharedAllowed: false!
    expect(decisions.get(hundredNodeIds[98]!)).toEqual({ actorAllowed: true, sharedAllowed: false });
  });

  it('enforces per-item idempotency via fs_ai_plan_item_receipts so retrying a partially failed batch conversion skips completed items without duplicate files', async () => {
    const PLAN_ID = '77777777-7777-4777-8777-777777777777';
    const srcIds = [
      '33333333-0000-4000-8000-000000000001',
      '33333333-0000-4000-8000-000000000002',
      '33333333-0000-4000-8000-000000000003',
    ];

    const receipts = new Map<string, string>();
    const createdNodes = new Map<string, { id: string; name: string; storageKey: string }>();
    let failOnThirdItem = true;
    let stageUploadCalls = 0;

    const txQuery = async (sql: string, params: unknown[] = []) => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (norm.includes('FROM fs_ai_plan_item_receipts r INNER JOIN fs_nodes n')) {
        const key = `${String(params[0])}:${String(params[1])}`;
        const nodeId = receipts.get(key);
        return { rows: nodeId && createdNodes.has(nodeId) ? [{ created_node_id: nodeId }] : [] };
      }
      if (norm.startsWith('INSERT INTO fs_ai_plan_item_receipts')) {
        const key = `${String(params[0])}:${String(params[1])}`;
        if (params[4]) receipts.set(key, String(params[4]));
        return { rows: [] };
      }
      if (norm.includes('WITH RECURSIVE anc AS')) {
        const id = String(params[0]);
        if (id === FOLDER_ID) {
          return {
            rows: [
              {
                id: FOLDER_ID,
                name: '转换输出',
                kind: 'folder',
                status: 'active',
                parent_id: null,
                location_id: 'space.project',
                location_category: 'project',
                location_read_only: false,
                location_adapter_kind: 'managed_posix',
                owner_user_id: '11111111-1111-4111-8111-111111111199',
                owner_login: 'chenwy',
                version: 1,
                virtual_path: '/转换输出',
                membership: 'write',
                sensitivity_level: 'internal',
                no_external_share: false,
                max_access_tier: 'full',
                acl_chain: [{ id: FOLDER_ID, depth: 0, aclInherit: true }],
                acl_rules: [],
                matched_grants: [],
              },
            ],
          };
        }
        const idx = srcIds.indexOf(id);
        if (idx === -1) return { rows: [] };
        return {
          rows: [
            {
              id,
              name: `监测表_${idx + 1}.csv`,
              kind: 'file',
              extension: 'csv',
              status: 'active',
              parent_id: FOLDER_ID,
              location_id: 'space.project',
              location_category: 'project',
              location_read_only: false,
              location_adapter_kind: 'managed_posix',
              storage_key: `src-key-${idx + 1}`,
              owner_user_id: '11111111-1111-4111-8111-111111111199',
              owner_login: 'chenwy',
              version: 1,
              virtual_path: `/项目空间/监测表_${idx + 1}.csv`,
              membership: 'write',
              sensitivity_level: 'internal',
              no_external_share: false,
              max_access_tier: 'full',
              acl_chain: [{ id, depth: 0, aclInherit: true }],
              acl_rules: [],
              matched_grants: [],
            },
          ],
        };
      }
      if (norm.includes('FROM fs_locations') && norm.includes('WHERE l.id = $1')) {
        return {
          rows: [
            {
              id: 'space.project',
              name: '项目空间',
              category: 'project',
              read_only: false,
              adapter_kind: 'managed_posix',
              enabled: true,
              permission: 'write',
            },
          ],
        };
      }
      if (norm.includes('FROM fs_nodes n') && norm.includes('WHERE n.id = $1')) {
        const id = String(params[0]);
        if (id === FOLDER_ID) {
          return {
            rows: [
              {
                id: FOLDER_ID,
                name: '转换输出',
                kind: 'folder',
                status: 'active',
                parent_id: null,
                location_id: 'space.project',
                location_category: 'project',
                location_read_only: false,
                location_adapter_kind: 'managed_posix',
                virtual_path: '/转换输出',
                membership: 'write',
              },
            ],
          };
        }
      }
      if (norm.startsWith('INSERT INTO fs_nodes')) {
        if (failOnThirdItem && createdNodes.size === 2) {
          throw new Error('模拟第 3 项存储落盘短暂中断');
        }
        const id = String(params[0]);
        const name = String(params[3] ?? 'output.json');
        createdNodes.set(id, { id, name, storageKey: String(params[5] ?? '') });
        return { rows: [{ id }] };
      }
      if (norm.includes('WHERE n.id = ANY($1::uuid[])')) {
        const ids = (params[0] as string[]) ?? [];
        return {
          rows: ids
            .map((id) => createdNodes.get(id))
            .filter(Boolean)
            .map((n) => ({
              id: n!.id,
              name: n!.name,
              kind: 'file',
              extension: 'json',
              size_bytes: 64,
              updated_at: new Date(),
              virtual_path: `/转换输出/${n!.name}`,
              location_id: 'space.project',
              location_name: '项目空间',
            })),
        };
      }
      return { rows: [] };
    };

    const mockConvertPool = {
      query: txQuery,
      async connect() {
        return { query: txQuery, release() {} };
      },
    } as unknown as Pool;

    const { Readable } = await import('node:stream');
    const mockAdapters = {
      managed: {
        kind: 'managed_posix',
        async openReadStream() {
          return { stream: Readable.from(Buffer.from('测点,水位\nP1,128.5', 'utf8')) };
        },
        async putStream(stream: NodeJS.ReadableStream) {
          stageUploadCalls += 1;
          const chunks: Buffer[] = [];
          for await (const ch of stream) chunks.push(Buffer.from(ch as Uint8Array));
          const buf = Buffer.concat(chunks);
          return {
            storageKey: `managed/${stageUploadCalls}`,
            sizeBytes: buf.length,
            sha256: 'a'.repeat(64),
            etag: `"etag-${stageUploadCalls}"`,
          };
        },
        async discardUpload() {},
      },
    } as never;

    const mockConfig = {
      maxUploadBytes: 10 * 1024 * 1024,
      personalQuotaBytes: 100 * 1024 * 1024,
      sharedQuotaBytes: 100 * 1024 * 1024,
    } as never;
    const actor = {
      id: '11111111-1111-4111-8111-111111111199',
      login: 'chenwy',
      roles: ['designer'],
    } as never;

    // Attempt 1: Files 1 & 2 succeed, File 3 fails -> returns partially_succeeded with 2 files recorded!
    const attempt1 = await commitConvertPlan(
      mockConvertPool,
      mockConfig,
      mockAdapters,
      undefined,
      actor,
      {
        _planId: PLAN_ID,
        targetFormat: 'json',
        sourceNodeIds: srcIds,
        destinationLocationId: 'space.project',
        destinationFolderId: FOLDER_ID,
        outputName: '监测汇总.json',
      },
      'req-conv-1',
      new AbortController().signal
    );
    expect(attempt1.ok).toBe(false);
    expect(attempt1.executionStatus).toBe('partially_succeeded');
    expect(createdNodes.size).toBe(2);
    expect(stageUploadCalls).toBe(3);

    // Attempt 2: Retry with same _planId -> skips Files 1 & 2 (stageUploadCalls increases by ONLY 1 -> 4 total, createdNodes = 3!)
    failOnThirdItem = false;
    const attempt2 = await commitConvertPlan(
      mockConvertPool,
      mockConfig,
      mockAdapters,
      undefined,
      actor,
      {
        _planId: PLAN_ID,
        targetFormat: 'json',
        sourceNodeIds: srcIds,
        destinationLocationId: 'space.project',
        destinationFolderId: FOLDER_ID,
        outputName: '监测汇总.json',
      },
      'req-conv-2',
      new AbortController().signal
    );
    expect(attempt2.ok).toBe(true);
    expect(attempt2.executionStatus).toBe('succeeded');
    expect(createdNodes.size).toBe(3);
    expect(stageUploadCalls).toBe(4);
  });
});
