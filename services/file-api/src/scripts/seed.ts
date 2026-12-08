import { randomUUID } from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import { syncExternalMountToDb } from '../routes/files.js';
import { ManagedPosixStorageAdapter, MountedDirectoryAdapter } from '../storage/adapter.js';
import { extractExtension, inferMimeType } from '../storage/mime.js';

/**
 * Generates a real, spec-compliant 2-page PDF 1.4 binary buffer with accurate byte offsets
 * in the xref table so PDF.js renders every page cleanly over HTTP Range (206).
 */
export function buildSampleEngineeringPdf(title: string, subtitle: string): Buffer {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const page1Stream = [
    'BT',
    '/F1 20 Tf',
    '56 760 Td',
    `(${esc(title)}) Tj`,
    '/F1 11 Tf',
    '0 -28 Td',
    `(${esc(subtitle)}) Tj`,
    '0 -26 Td',
    '(InupediaOS / SWHI Resource & File Foundation - Verified Range-Streamed PDF) Tj',
    '0 -22 Td',
    '(Document Code: SWHI-ENG-2026-001   |   Status: Approved   |   Page 1 of 2) Tj',
    '0 -32 Td',
    '(1. Project Scope: Dam Reinforcement, Spillway Hydraulics & Reservoir Safety.) Tj',
    '0 -20 Td',
    '(2. Storage Architecture: Single Source of Truth via Pluggable StorageAdapter.) Tj',
    '0 -20 Td',
    '(3. Access Policy: Server-Side ACL + RFC 9110 Range 206 Partial Content.) Tj',
    'ET',
    '0.04 0.37 0.84 RG 1.5 w 56 716 m 540 716 l S',
    '0.92 0.95 1.00 rg 56 540 484 86 re f',
    '0.04 0.37 0.84 RG 0.8 w 56 540 484 86 re S',
    '0 0 0 rg BT /F1 11 Tf 72 602 Td (Key Hydraulic Metrics Summary) Tj',
    '0 -18 Td (Design Flood Level: 142.80 m   |   Check Flood Level: 145.20 m) Tj',
    '0 -18 Td (Spillway Peak Discharge: 2,480 m3/s   |   Dam Crest Elevation: 148.00 m) Tj ET',
  ].join('\n');

  const page2Stream = [
    'BT',
    '/F1 18 Tf',
    '56 760 Td',
    '(Appendix A - Review Sign-Off & Resource Reference) Tj',
    '/F1 11 Tf',
    '0 -28 Td',
    '(Page 2 of 2   |   Multi-Page Lazy Rendering Verification) Tj',
    '0 -26 Td',
    '(Lead Designer: Chen Wenyuan   |   Chief Reviewer: Li Ming) Tj',
    '0 -22 Td',
    '(Cross-App Flow: Files -> Message -> Knowledge -> AI -> Print Service) Tj',
    '0 -22 Td',
    '(All binary reads stream directly via authorized HTTP Range endpoints.) Tj',
    'ET',
    '0.30 0.70 0.46 RG 1.5 w 56 716 m 540 716 l S',
  ].join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `6 0 obj\n<< /Length ${Buffer.byteLength(page1Stream, 'utf8')} >>\nstream\n${page1Stream}\nendstream\nendobj\n`,
    `7 0 obj\n<< /Length ${Buffer.byteLength(page2Stream, 'utf8')} >>\nstream\n${page2Stream}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
  const parts: Buffer[] = [Buffer.from(header, 'binary')];
  const offsets: number[] = [0];
  let cursor = parts[0]!.byteLength;

  for (const obj of objects) {
    offsets.push(cursor);
    const buf = Buffer.from(obj, 'utf8');
    parts.push(buf);
    cursor += buf.byteLength;
  }

  const xrefOffset = cursor;
  const xrefLines = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((off) => `${String(off).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  ];
  parts.push(Buffer.from(xrefLines.join(''), 'utf8'));
  return Buffer.concat(parts);
}

const SAMPLE_SCHEMATIC_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
  <rect width="960" height="540" rx="20" fill="#F8F9FC"/>
  <rect x="28" y="28" width="904" height="484" rx="14" fill="#FFFFFF" stroke="#E3E6EE" stroke-width="2"/>
  <text x="56" y="76" font-family="sans-serif" font-size="22" font-weight="700" fill="#111827">SWHI 水库枢纽总平面布置示意图（矢量样例）</text>
  <text x="56" y="102" font-family="sans-serif" font-size="13" fill="#59606E">清源水库除险加固工程 · 初步设计阶段 · 高清矢量预览</text>
  <path d="M80 280 Q260 200 440 265 T860 250 L860 440 L80 440 Z" fill="#EBF3FF" stroke="#0A5FD6" stroke-width="2.5"/>
  <rect x="380" y="195" width="170" height="190" rx="8" fill="#111827" fill-opacity="0.06" stroke="#0A6CAF" stroke-width="2.5"/>
  <text x="415" y="295" font-family="sans-serif" font-size="16" font-weight="600" fill="#0A5FD6">主坝溢洪道</text>
  <circle cx="240" cy="310" r="38" fill="#EAF7EF" stroke="#4DB276" stroke-width="2.5"/>
  <text x="210" y="315" font-family="sans-serif" font-size="14" font-weight="600" fill="#156F3D">库区水位</text>
  <rect x="640" y="260" width="160" height="84" rx="10" fill="#FFF5E3" stroke="#9A5400" stroke-width="2"/>
  <text x="670" y="308" font-family="sans-serif" font-size="14" font-weight="600" fill="#9A5400">下游消能工</text>
</svg>`;

const SAMPLE_MD = `# 清源水库除险加固工程 · 初步设计说明

> 本文档由 **InupediaOS Files** 资源服务托管，支持跨应用通过 \`ResourceRef\` 引用至生产项目管理、消息与知识库。

## 1. 工程概况
- **项目编号**：\`DEMO-2026-001\`
- **所在流域**：太湖流域 · 湖州市
- **当前阶段**：初步设计（2026-09-01 至 2026-12-25）

## 2. 主要设计指标
| 指标项 | 数值 | 单位 |
| --- | ---: | --- |
| 设计洪水位 | 142.80 | m |
| 校核洪水位 | 145.20 | m |
| 溢洪道最大泄量 | 2,480 | m³/s |
| 坝顶高程 | 148.00 | m |

## 3. 归档与校审要求
1. 所有成果文件通过单一权威 \`resourceId\` 关联校审流程，不重复拷贝大文件。
2. 外部企业 NAS 共享目录以只读方式挂载，变更通过增量扫描同步并诚实标注缺失状态。
`;

const SAMPLE_CSV = `项目编号,项目名称,工程类型,所在流域,当前阶段,任务完成率,设总,更新日期
DEMO-2026-001,清源水库除险加固工程,水库工程,太湖流域,初步设计,25%,陈文远,2026-11-10
DEMO-2026-002,南溪河综合治理工程,河道治理,钱塘江流域,初步设计,17%,李明,2026-11-10
DEMO-2026-003,北岸灌区续建配套工程,灌区工程,太湖流域,初步设计,33%,李明,2026-11-10
DEMO-2026-004,青山水库扩建工程,水库工程,钱塘江流域,初步设计,33%,陈文远,2026-11-10
DEMO-2026-005,东湖防洪排涝工程,河道治理,太湖流域,初步设计,33%,李明,2026-11-10
`;

const SAMPLE_JSON = JSON.stringify(
  {
    schema: 'swhi.resource.index/v1',
    projectCode: 'DEMO-2026-001',
    projectName: '清源水库除险加固工程',
    authoritativeStorage: 'SWHI-Managed',
    linkedDisciplines: ['水工', '地质', '机电', '金属结构', '施工组织'],
    futureViewers: {
      pdf: 'pdfjs-range-viewer',
      ifc: 'bim-viewer (Phase 3.2)',
      dwg: 'cad-viewer (Phase 3.2)',
      geojson: 'gis-viewer (Phase 3.2)',
    },
  },
  null,
  2
);

export interface SeedFilesOptions {
  databaseUrl: string;
  managedStorageRoot: string;
  externalNasRoot: string;
}

export async function seedFilesData(opts: SeedFilesOptions): Promise<{
  locations: number;
  nasEntries: number;
}> {
  const managed = new ManagedPosixStorageAdapter(opts.managedStorageRoot);
  const externalNas = new MountedDirectoryAdapter(opts.externalNasRoot);
  await managed.ensureReady();
  await externalNas.ensureReady();

  // 1. Ensure sample files exist on the external read-only NAS mount (Enterprise-Shared/)
  const nasDirs = ['工程项目', '技术规范', '设计图纸', '历史归档'];
  for (const dir of nasDirs) {
    await fsp.mkdir(path.join(opts.externalNasRoot, dir), { recursive: true });
  }

  const nasSampleFiles: Array<[string, Buffer]> = [
    [
      '工程项目/清源水库初步设计报告.pdf',
      buildSampleEngineeringPdf(
        'Qingyuan Reservoir Preliminary Design Report',
        'Mounted from Enterprise NAS (Read-Only External Storage)'
      ),
    ],
    ['技术规范/水利水电工程制图标准摘要.md', Buffer.from(SAMPLE_MD, 'utf8')],
    ['设计图纸/水库枢纽布置示意图.svg', Buffer.from(SAMPLE_SCHEMATIC_SVG, 'utf8')],
    ['历史归档/2026水利工程进度台账.csv', Buffer.from(SAMPLE_CSV, 'utf8')],
    ['工程项目/project-bim-index.json', Buffer.from(SAMPLE_JSON, 'utf8')],
  ];
  for (const [relPath, content] of nasSampleFiles) {
    const abs = path.join(opts.externalNasRoot, relPath);
    try {
      await fsp.access(abs);
    } catch {
      await fsp.writeFile(abs, content);
    }
  }

  const pool = new Pool({ connectionString: opts.databaseUrl });
  try {
    // 2. Seed Enterprise Spaces & Locations
    const locations = [
      {
        id: 'space.personal',
        name: '我的文件',
        category: 'personal',
        mode: 'managed',
        readOnly: false,
        adapterKind: 'managed_posix',
        description: '个人私有工作空间，按登录账号严格隔离',
        order: 10,
      },
      {
        id: 'space.department',
        name: '部门空间',
        category: 'department',
        mode: 'managed',
        readOnly: false,
        adapterKind: 'managed_posix',
        description: '水工设计部与跨专业部门协作资料库',
        order: 20,
      },
      {
        id: 'space.project',
        name: '项目空间',
        category: 'project',
        mode: 'managed',
        readOnly: false,
        adapterKind: 'managed_posix',
        description: '与 S01 生产项目管理关联的工程项目资料',
        order: 30,
      },
      {
        id: 'space.knowledge',
        name: '知识库文档',
        category: 'knowledge',
        mode: 'managed',
        readOnly: false,
        adapterKind: 'managed_posix',
        description: '设计规范、标准模板与知识库原始文档来源',
        order: 40,
      },
      {
        id: 'space.chat',
        name: '聊天文件',
        category: 'chat',
        mode: 'managed',
        readOnly: false,
        adapterKind: 'managed_posix',
        description: '预留给企业消息（F08）的统一托管附件空间',
        order: 50,
      },
      {
        id: 'loc.nas.enterprise',
        name: '企业 NAS',
        category: 'location',
        mode: 'external_ro',
        readOnly: true,
        adapterKind: 'mounted_dir_ro',
        description: '公司既有共享存储（初期只读挂载，支持变化检测与 Range 流式预览）',
        order: 60,
      },
    ];

    for (const loc of locations) {
      await pool.query(
        `INSERT INTO fs_locations (id, name, category, mode, read_only, adapter_kind, root_path, description, sort_order, enabled)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description`,
        [
          loc.id,
          loc.name,
          loc.category,
          loc.mode,
          loc.readOnly,
          loc.adapterKind,
          loc.adapterKind === 'mounted_dir_ro' ? opts.externalNasRoot : opts.managedStorageRoot,
          loc.description,
          loc.order,
        ]
      );
    }

    // 3. Seed realistic multi-user memberships for RBAC/ACL verification
    const memberships: Array<[string, string, 'read' | 'write' | 'admin']> = [
      ['space.department', 'alice', 'write'],
      ['space.project', 'alice', 'write'],
      ['loc.nas.enterprise', 'alice', 'read'],
      ['space.project', 'bob', 'read'],
      ['space.knowledge', 'bob', 'write'],
      ['loc.nas.enterprise', 'bob', 'read'],
    ];
    for (const [locationId, userLogin, permission] of memberships) {
      await pool.query(
        `INSERT INTO fs_space_memberships (location_id, user_login, permission, active)
         VALUES ($1,$2,$3,true)
         ON CONFLICT (location_id, user_login) DO NOTHING`,
        [locationId, userLogin, permission]
      );
    }

    // 4. Seed managed sample folders & files idempotently
    const ensureManagedFolder = async (
      locationId: string,
      parentId: string | null,
      name: string,
      virtualPath: string,
      ownerLogin: string
    ): Promise<string> => {
      const existing = await pool.query<{ id: string }>(
        `SELECT id FROM fs_nodes WHERE location_id = $1 AND virtual_path = $2 AND owner_login = $3 LIMIT 1`,
        [locationId, virtualPath, ownerLogin]
      );
      if (existing.rows[0]) return existing.rows[0].id;
      const id = randomUUID();
      await pool.query(
        `INSERT INTO fs_nodes (id, location_id, parent_id, kind, name, virtual_path, mime_type, extension, size_bytes, owner_login, status)
         VALUES ($1,$2,$3,'folder',$4,$5,'inode/directory','',0,$6,'active')`,
        [id, locationId, parentId, name, virtualPath, ownerLogin]
      );
      return id;
    };

    const ensureManagedFile = async (
      locationId: string,
      parentId: string | null,
      name: string,
      virtualPath: string,
      ownerLogin: string,
      content: Buffer
    ): Promise<string> => {
      const existing = await pool.query<{ id: string }>(
        `SELECT id FROM fs_nodes WHERE location_id = $1 AND virtual_path = $2 AND owner_login = $3 LIMIT 1`,
        [locationId, virtualPath, ownerLogin]
      );
      if (existing.rows[0]) return existing.rows[0].id;
      const stored = await managed.putBuffer(content);
      const id = randomUUID();
      await pool.query(
        `INSERT INTO fs_nodes (
           id, location_id, parent_id, kind, name, virtual_path,
           storage_key, mime_type, extension, size_bytes, sha256, etag,
           version, owner_login, status
         ) VALUES ($1,$2,$3,'file',$4,$5,$6,$7,$8,$9,$10,$11,1,$12,'active')`,
        [
          id,
          locationId,
          parentId,
          name,
          virtualPath,
          stored.storageKey,
          inferMimeType(name),
          extractExtension(name),
          stored.sizeBytes,
          stored.sha256,
          stored.etag,
          ownerLogin,
        ]
      );
      return id;
    };

    // Admin personal files
    const adminDocsDir = await ensureManagedFolder('space.personal', null, '个人设计草稿', '/个人设计草稿', 'admin');
    const adminPdfId = await ensureManagedFile(
      'space.personal',
      null,
      '工程设计报告.pdf',
      '/工程设计报告.pdf',
      'admin',
      buildSampleEngineeringPdf(
        'Engineering Design Report (SWHI-Managed)',
        'InupediaOS Files - Personal Space Authoritative Resource'
      )
    );
    await ensureManagedFile(
      'space.personal',
      null,
      '清源水库初步设计说明.md',
      '/清源水库初步设计说明.md',
      'admin',
      Buffer.from(SAMPLE_MD, 'utf8')
    );
    await ensureManagedFile(
      'space.personal',
      null,
      '水利工程进度台账.csv',
      '/水利工程进度台账.csv',
      'admin',
      Buffer.from(SAMPLE_CSV, 'utf8')
    );
    await ensureManagedFile(
      'space.personal',
      adminDocsDir,
      '水库枢纽布置示意图.svg',
      '/个人设计草稿/水库枢纽布置示意图.svg',
      'admin',
      Buffer.from(SAMPLE_SCHEMATIC_SVG, 'utf8')
    );

    // Mark admin's main PDF as favorite so 收藏 view is immediately populated
    await pool.query(
      `INSERT INTO fs_favorites (user_login, node_id) VALUES ('admin', $1) ON CONFLICT DO NOTHING`,
      [adminPdfId]
    );

    // Project space files
    const projDir = await ensureManagedFolder(
      'space.project',
      null,
      '清源水库除险加固工程',
      '/清源水库除险加固工程',
      'admin'
    );
    await ensureManagedFile(
      'space.project',
      projDir,
      '溢洪道水力学计算说明.pdf',
      '/清源水库除险加固工程/溢洪道水力学计算说明.pdf',
      'admin',
      buildSampleEngineeringPdf(
        'Spillway Hydraulics Calculation Brief',
        'Linked to S01 Project DEMO-2026-001'
      )
    );
    await ensureManagedFile(
      'space.project',
      projDir,
      'project-bim-index.json',
      '/清源水库除险加固工程/project-bim-index.json',
      'admin',
      Buffer.from(SAMPLE_JSON, 'utf8')
    );

    // Knowledge space sample
    await ensureManagedFile(
      'space.knowledge',
      null,
      '设计院资源管理规范.md',
      '/设计院资源管理规范.md',
      'admin',
      Buffer.from(SAMPLE_MD, 'utf8')
    );

    // Alice personal private file + a shared file shared with admin (for 与我共享 & isolation test)
    await ensureManagedFile(
      'space.personal',
      null,
      'alice-private-notes.md',
      '/alice-private-notes.md',
      'alice',
      Buffer.from('# Alice Private Notes\nOnly visible to alice.', 'utf8')
    );
    const aliceSharedId = await ensureManagedFile(
      'space.personal',
      null,
      '南溪河校核意见单.md',
      '/南溪河校核意见单.md',
      'alice',
      Buffer.from('# 南溪河综合治理工程校核意见单\n\n共享人：林晓 (alice)\n\n- 堤防断面坡比已核对通过。\n- 请设总复核消能池长度。\n', 'utf8')
    );
    await pool.query(
      `INSERT INTO fs_shares (id, node_id, shared_by_login, shared_with_login, permission)
       VALUES ($1, $2, 'alice', 'admin', 'read')
       ON CONFLICT (node_id, shared_with_login) DO NOTHING`,
      [randomUUID(), aliceSharedId]
    );

    // 5. Sync read-only Enterprise NAS mount into PostgreSQL metadata index
    const syncRes = await syncExternalMountToDb(pool, 'loc.nas.enterprise', externalNas);
    return { locations: locations.length, nasEntries: syncRes.scanned };
  } finally {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  const dataBase = process.env.FILE_STORAGE_BASE?.trim() || '/tmp/swhi-files-data';
  const managedStorageRoot = path.resolve(
    process.env.FILE_MANAGED_ROOT?.trim() || path.join(dataBase, 'SWHI-Managed')
  );
  const externalNasRoot = path.resolve(
    process.env.FILE_EXTERNAL_NAS_ROOT?.trim() || path.join(dataBase, 'Enterprise-Shared')
  );

  seedFilesData({ databaseUrl, managedStorageRoot, externalNasRoot })
    .then((res) => {
      console.log(
        `Seeded Files service (${res.locations} locations, ${res.nasEntries} NAS read-only entries indexed).`
      );
    })
    .catch((err) => {
      console.error('Files seed failed:', err);
      process.exit(1);
    });
}
