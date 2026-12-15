import { Pool } from 'pg';

const PROJECT_NAMES = [
  '清源水库除险加固工程',
  '南溪河综合治理工程',
  '北岸灌区续建配套工程',
  '青山水库扩建工程',
  '东湖防洪排涝工程',
  '临江堤防提升工程',
  '云溪生态修复工程',
  '西岭引水工程',
  '南湾水资源配置工程',
  '石桥河道整治工程',
  '长青灌区现代化改造工程',
  '白鹭湖水环境治理工程',
  '松林水库安全提升工程',
  '金川河防洪工程',
  '望海排涝泵站工程',
  '龙潭水库除险工程',
  '新城供水保障工程',
  '清河闸站改建工程',
  '凤山灌溉提升工程',
  '鹿鸣河生态治理工程',
  '安澜堤岸修复工程',
  '翠屏水库扩容工程',
  '江北供水管线工程',
  '绿洲节水改造工程',
];

const TASK_TITLES = [
  '溢洪道结构计算书',
  '坝体稳定分析报告',
  '工程地质勘察报告',
  '施工导流方案说明',
  '基础处理设计图纸',
  '水工布置设计说明',
  '坝址工程地质剖面',
  '专业成果汇编',
];

const TASK_STATES = ['待审查', '设计中', '待校核', '校核修改中', '已完成', '待开始', '审查中', '已完成'];

export async function seedProductionData(databaseUrl: string): Promise<number> {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    for (let i = 0; i < PROJECT_NAMES.length; i++) {
      const id = `project-${i + 1}`;
      const name = PROJECT_NAMES[i]!;
      const closed = i % 9 === 8;
      const code = `DEMO-2026-${String(i + 1).padStart(3, '0')}`;
      const type = i % 3 === 0 ? '水库工程' : i % 3 === 1 ? '河道治理' : '灌区工程';
      const region = i % 2 ? '杭州市' : '湖州市';
      const basin = i % 2 ? '钱塘江流域' : '太湖流域';
      const ownerName = i % 2 ? '南溪流域建设管理中心' : '清源水利工程管理中心';
      const contractRef = `HT-DEMO-${String(i + 1).padStart(3, '0')}`;
      const leadId = i % 3 ? 'person-li' : 'person-chen';
      const leadName = i % 3 ? '李明' : '陈文远';
      const currentStageId = `${id}-preliminary`;
      const accessible = i !== 23;
      const updatedAt = `2026-11-${String(10 - Math.floor(i / 6)).padStart(2, '0')}T09:${String(59 - i).padStart(2, '0')}:00+08:00`;

      await client.query(
        `INSERT INTO pm_projects (
           id, code, name, type, region, basin, owner_name, contract_ref,
           lead_id, lead_name, status, current_stage_id, accessible, description, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         ON CONFLICT (id) DO NOTHING`,
        [
          id,
          code,
          name,
          type,
          region,
          basin,
          ownerName,
          contractRef,
          leadId,
          leadName,
          closed ? '已关闭' : '进行中',
          currentStageId,
          accessible,
          '围绕防洪安全、水资源利用和工程运行需求，开展工程勘测、专业设计与成果编审。',
          updatedAt,
        ]
      );

      const stages = [
        {
          sid: `${id}-feasibility`,
          name: '可行性研究',
          status: closed ? '已关闭' : i === 2 ? '未开始' : '已关闭',
          start: '2026-03-01',
          end: '2026-08-15',
          hours: 420,
          order: 1,
        },
        {
          sid: `${id}-preliminary`,
          name: '初步设计',
          status: closed ? '已关闭' : '进行中',
          start: '2026-09-01',
          end: '2026-12-25',
          hours: 680,
          order: 2,
        },
      ];

      for (const st of stages) {
        await client.query(
          `INSERT INTO pm_stages (id, project_id, name, status, start_date, end_date, approved_hours, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (id) DO NOTHING`,
          [st.sid, id, st.name, st.status, st.start, st.end, st.hours, st.order]
        );
      }

      const taskCount = i === 0 ? 8 : i < 3 ? 6 : 3;
      for (let t = 0; t < taskCount; t++) {
        const taskId = `${id}-task-${t + 1}`;
        const title = TASK_TITLES[(i + t) % TASK_TITLES.length]!;
        const state = closed ? '已完成' : TASK_STATES[(i + t) % TASK_STATES.length]!;
        const discipline = t % 3 === 0 ? '水工' : t % 3 === 1 ? '地质' : '机电';
        const roleLabel = state.includes('审查')
          ? '审查主办'
          : state.includes('校核')
            ? '校核主办'
            : '设计主办';
        const day = 9 + ((i + t * 2) % 18);
        const dueDate = `2026-11-${String(day).padStart(2, '0')}T18:00:00+08:00`;
        const assigneeLogin =
          i < 2 ? (t % 2 === 0 ? 'alice' : 'admin') : i < 4 ? 'bob' : 'admin';

        await client.query(
          `INSERT INTO pm_tasks (id, project_id, stage_id, title, discipline, state, role_label, assignee_name, assignee_login, due_date)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (id) DO UPDATE SET assignee_login = COALESCE(pm_tasks.assignee_login, EXCLUDED.assignee_login)`,
          [taskId, id, currentStageId, title, discipline, state, roleLabel, leadName, assigneeLogin, dueDate]
        );
      }

      await client.query(
        `INSERT INTO pm_milestones (id, project_id, stage_id, title, target_date, done)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO NOTHING`,
        [`${id}-ms-delivery`, id, currentStageId, '成果交付', '2026-12-20', closed]
      );
    }

    // Seed explicit per-user project memberships for RBAC/ABAC verification & non-admin employee scoping
    const memberships: Array<[string, string, string]> = [
      ['project-1', 'alice', 'designer'],
      ['project-2', 'alice', 'designer'],
      ['project-3', 'bob', 'reviewer'],
      ['project-4', 'bob', 'reviewer'],
      ['project-1', 'admin', 'lead'],
      ['project-2', 'admin', 'lead'],
      ['project-3', 'admin', 'lead'],
    ];
    for (const [projectId, userLogin, roleCode] of memberships) {
      await client.query(
        `INSERT INTO pm_project_memberships (project_id, user_login, role_code, active)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (project_id, user_login, role_code) DO NOTHING`,
        [projectId, userLogin, roleCode]
      );
    }

    await client.query('COMMIT');
    return PROJECT_NAMES.length;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  seedProductionData(url)
    .then((count) => {
      console.log(`Seeded Production Management dataset (${count} projects idempotently verified).`);
    })
    .catch((err) => {
      console.error('Production Management seed failed:', err);
      process.exit(1);
    });
}
