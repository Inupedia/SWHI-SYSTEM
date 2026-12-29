import type { Database, PlanNode, Role, TaskState } from '../types/domain'
import { seedApplicationsMaterialsAndTeam } from './seed-applications-materials-team'
import { seedOperationsCloseoutAndProgress } from './seed-operations-closeout-progress'

const names = [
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
]

export function createDatabase(): Database {
  const db: Database = {
    projects: [],
    stages: [],
    tasks: [],
    assignments: [],
    workloadReviews: [],
    resourceRevision: 1,
    todos: [],
    taskDraftArtifacts: [],
    taskSubmissions: [],
    taskReviewOpinions: [],
    taskWorkflowEvents: [],
    coordinationRequests: [],
    handoffBatches: [],
    fieldIssues: [],
    designChanges: [],
    fieldServiceLogs: [],
    designMemos: [],
    actualHourEntries: [],
    actualHourBatches: [],
    hourWorkflowEvents: [],
    revenueBases: [],
    revenueResults: [],
    revenueAllocations: [],
    costOwnershipReviews: [],
    improvementActions: [],
    outsourcingRecords: [],
    deliveryBatches: [],
    archiveTransfers: [],
    closeouts: [],
    customerVisits: [],
    evaluationReports: [],
    spatialObjects: [],
    spatialLayers: [],
    spatialViewPreferences: [],
    systemConfigReleases: [],
    interfaceJobs: [],
    mockBackupSnapshots: [],
    mockBackupRestoreRuns: [],
    businessAuditEvents: [],
    standardFormDrafts: [],
    standardFormExports: [],
    contracts: [],
    contractMaterialReferences: [],
    applications: [],
    materials: [],
    materialFolders: [],
    materialDocuments: [],
    materialGrants: [],
    materialAccessRequests: [],
    materialVerifications: [],
    teamAppointments: [],
    qualifications: [],
    planVersions: [],
    planNodes: [],
    progressReports: [],
    progressCorrections: [],
    planChanges: [],
    timeAdjustmentSuggestions: [],
    surveyAssignments: [],
    deliverableWorkPackages: [],
    workPackageExecutions: [],
    workbenchMeetings: [],
    basemapConfig: {
      serviceType: '演示底图',
      serviceName: '天地图矢量底图（待配置授权）',
      urlTemplate:
        'https://t{s}.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk={tk}',
      layerName: 'vec_w + cva_w',
      crs: 'EPSG:3857',
      token: '',
      isDefault: true,
      status: '未配置',
      statusMessage: '尚未配置天地图 API 授权参数，当前使用演示底图维持交互。',
    },
    people: [
      { id: 'person-chen', name: '陈文远', department: '水工设计一部' },
      { id: 'person-li', name: '李明', department: '水工设计二部' },
      { id: 'person-wang', name: '王晓宁', department: '工程地质部' },
      { id: 'person-zhou', name: '周雨晴', department: '水工设计一部' },
      { id: 'person-zhao', name: '赵启航', department: '工程地质部' },
      { id: 'person-sun', name: '孙悦', department: '经营合同部' },
      { id: 'person-gao', name: '高岚', department: '财务部' },
      { id: 'person-lin', name: '刘敏', department: '生产管理部' },
      { id: 'person-qi', name: '祁工', department: '机电设计部（演示）' },
      { id: 'person-yao', name: '姚工', department: '机电设计部（演示）' },
      { id: 'person-tech', name: '何工', department: '信息中心（技术管理员）' },
    ],
    disciplines: [
      { id: 'hydro', name: '水工' },
      { id: 'geo', name: '地质' },
      { id: 'mech', name: '机电' },
    ],
  }

  const states: TaskState[] = [
    '待审查',
    '设计中',
    '待校核',
    '校核修改中',
    '已完成',
    '待开始',
    '审查中',
    '已完成',
  ]
  const titles = [
    '溢洪道结构计算书',
    '坝体稳定分析报告',
    '工程地质勘察报告',
    '施工导流方案说明',
    '基础处理设计图纸',
    '水工布置设计说明',
    '坝址工程地质剖面',
    '专业成果汇编',
  ]

  names.forEach((name, i) => {
    const id = `project-${i + 1}`
    const stageIds = [`${id}-feasibility`, `${id}-preliminary`]
    const closed = i % 9 === 8
    db.projects.push({
      id,
      code: `DEMO-2026-${String(i + 1).padStart(3, '0')}`,
      name,
      type: i % 3 === 0 ? '水库工程' : i % 3 === 1 ? '河道治理' : '灌区工程',
      region: i % 2 ? '杭州市' : '湖州市',
      basin: i % 2 ? '钱塘江流域' : '太湖流域',
      owner: i % 2 ? '南溪流域建设管理中心' : '清源水利工程管理中心',
      contract: `HT-DEMO-${String(i + 1).padStart(3, '0')}`,
      leadId: i % 3 ? 'person-li' : 'person-chen',
      status: closed ? '已关闭' : '进行中',
      updatedAt: `2026-11-${String(10 - Math.floor(i / 6)).padStart(2, '0')}T09:${String(59 - i).padStart(2, '0')}:00+08:00`,
      location: i % 5 === 0 ? undefined : '浙江省',
      stageIds,
      currentStageId: stageIds[1],
      accessible: i !== 23,
      ...(i === 0
        ? {
            scopeGrants: [
              { id: 'project-1-preliminary-demo-delegation', personId: 'person-lin', scope: '阶段' as const, stageId: stageIds[1], basis: '生产管理阶段委派（演示）', active: true },
              { id: 'project-1-deputy-demo-delegation', personId: 'person-li', scope: '项目' as const, permissions: ['项目修改', '团队任命', '策划草稿编辑'] as const, basis: '副设总项目管理委派（演示）', active: true },
              { id: 'project-1-spatial-demo-delegation', personId: 'person-tech', scope: '阶段' as const, stageId: stageIds[1], basis: '空间维护岗阶段查看委派（演示）', active: true },
            ],
            projectScope: '水库枢纽除险加固及配套设施设计（演示范围）。',
            engineeringTraits: '以现状安全鉴定和既有勘测成果为基础，具体设计依据待项目资料核验。',
            managementGoals: '质量、进度与安全目标由项目团队结合批准文件补充。',
            customerContactName: '待补充',
            customerContactPhone: '待补充',
            sourceSystem: '演示数据',
            sourceRecordId: 'DEMO-PROJECT-001',
          }
        : {}),
      description:
        '围绕防洪安全、水资源利用和工程运行需求，开展工程勘测、专业设计与成果编审。项目及关联记录均为演示数据。',
    })

    stageIds.forEach((sid, j) => {
      const empty = i === 2 && j === 0
      db.stages.push({
        id: sid,
        projectId: id,
        name: j === 0 ? '可行性研究' : '初步设计',
        status: closed ? '已关闭' : empty ? '未开始' : j === 0 ? '已关闭' : '进行中',
        start: j === 0 ? '2026-03-01' : '2026-09-01',
        end: j === 0 ? '2026-07-31' : closed ? '2026-10-31' : '2026-12-25',
        approvedHours: empty ? 0 : (i + 1) * 128 + j * 360,
      })
      const milestoneRows = empty
        ? []
        : [
            { id: `${sid}-m1`, title: '策划与计划发布', date: j === 0 ? '2026-03-05' : '2026-09-05', done: true },
            { id: `${sid}-m2`, title: '专业成果汇总', date: j === 0 ? '2026-06-12' : closed ? '2026-09-20' : '2026-11-12', done: j === 0 || closed },
            { id: `${sid}-m3`, title: '阶段成果审查', date: j === 0 ? '2026-07-15' : closed ? '2026-10-15' : '2026-11-25', done: j === 0 || closed },
            { id: `${sid}-m4`, title: '成果交付', date: j === 0 ? '2026-07-25' : closed ? '2026-10-25' : '2026-12-20', done: j === 0 || closed },
          ]
      if (!empty) {
        const planVersionId = `${sid}-plan-${j === 0 ? 'v1' : 'v2'}`
        const versionNo = j === 0 ? 'V1.0' : 'V2.0'
        const rootNode: Database['planNodes'][number] = {
          id: `${sid}-plan-root`,
          planVersionId,
          parentId: null,
          order: 0,
          name: `${j === 0 ? '可行性研究' : '初步设计'}阶段计划`,
          disciplineId: null,
          ownerId: null,
          scope: '',
          startDate: j === 0 ? '2026-03-01' : '2026-09-01',
          endDate: j === 0 ? '2026-07-31' : closed ? '2026-10-31' : '2026-12-25',
          inputRefs: '',
          outputRequirement: '',
          predecessorIds: [],
          handoffDate: '',
          isMilestone: false,
          note: '',
          done: false,
        }
        const workPackageNodes: PlanNode[] =
          id === 'project-1' && j === 1
            ? [
                { id: `${sid}-hydro-work-package`, planVersionId, parentId: rootNode.id, order: milestoneRows.length, name: '水工结构设计', disciplineId: 'hydro', ownerId: 'person-chen', scope: '溢洪道与泄洪建筑物结构设计', startDate: '2026-09-10', endDate: '2026-11-10', inputRefs: '已批准的地形测量、地质勘察及水文计算资料', outputRequirement: '结构计算书、设计图纸和工程量清单', predecessorIds: [], handoffDate: '', isMilestone: false, note: '', done: false },
                { id: `${sid}-geo-work-package`, planVersionId, parentId: rootNode.id, order: milestoneRows.length + 1, name: '坝址工程地质勘察', disciplineId: 'geo', ownerId: 'person-zhao', scope: '坝址及枢纽建筑物影响范围', startDate: '2026-09-10', endDate: '2026-11-10', inputRefs: '地形图、已有勘察资料和水文地质条件', outputRequirement: '工程地质勘察报告及坝址剖面图', predecessorIds: [], handoffDate: '', isMilestone: false, note: '', done: false },
              ]
            : []
        const planNodes = [
          rootNode,
          ...milestoneRows.map((milestone, index) => ({
            id: milestone.id,
            planVersionId,
            parentId: rootNode.id,
            order: index,
            name: milestone.title,
            disciplineId: null,
            ownerId: null,
            scope: '',
            startDate: milestone.date,
            endDate: milestone.date,
            inputRefs: '',
            outputRequirement: milestone.title,
            predecessorIds: [],
            handoffDate: '',
            isMilestone: true,
            note: '',
            done: milestone.done,
          })),
          ...workPackageNodes,
        ]
        const publishedAt = `${j === 0 ? '2026-03-05' : '2026-09-05'}T09:00:00+08:00`
        const planVersion: Database['planVersions'][number] = {
          id: planVersionId,
          projectId: id,
          stageId: sid,
          versionNo,
          status: '已发布',
          revision: 1,
          basedOnVersionId: null,
          designScheme: '沿用已确认的工程总体布置方案（演示历史版本）。',
          reviewScope: '阶段主要设计成果及专业接口。',
          riskAssessment: '按既有设计依据持续核对勘测成果和阶段交接条件。',
          distributionIds: ['person-chen', 'person-li'],
          handoffs: ['hydro', 'geo'].map((disciplineId) => ({
            disciplineId,
            personId: disciplineId === 'hydro' ? 'person-chen' : 'person-wang',
            opinion: '已确认本专业范围、资料输入与计划交接时间（演示历史记录）。',
            confirmedAt: publishedAt,
          })),
          reviews: [],
          approvalSteps: [],
          publishedAt,
          publishedBy: 'person-chen',
          signInFiles: [],
          snapshotRevision: 1,
          workPackageSourceIds: workPackageNodes.map((node) => node.id),
          publishedSnapshot: {
            revision: 1,
            nodes: structuredClone(planNodes),
            designScheme: '沿用已确认的工程总体布置方案（演示历史版本）。',
            reviewScope: '阶段主要设计成果及专业接口。',
            riskAssessment: '按既有设计依据持续核对勘测成果和阶段交接条件。',
            distributionIds: ['person-chen', 'person-li'],
            capturedAt: publishedAt,
          },
        }
        db.planVersions.push(planVersion)
        db.planNodes.push(...planNodes)
      }
      if (empty) return
      titles.slice(0, i < 3 ? 8 : 3).forEach((title, k) => {
        const tid = `${sid}-task-${k + 1}`
        const state = j === 0 || closed ? '已完成' : states[(k + i) % states.length]
        db.tasks.push({
          id: tid,
          projectId: id,
          stageId: sid,
          title,
          disciplineId: k % 3 === 2 ? 'geo' : 'hydro',
          state,
          deadline: `2026-${j === 0 ? '07' : closed ? '10' : '11'}-${String(9 + k + (i % 4)).padStart(2, '0')}T18:00:00+08:00`,
          deliverable: k % 3 === 2 ? '工程地质报告及附图' : '设计说明、计算书及配套图纸',
          version: k % 2 ? 'V1' : 'V2',
          plannedDays: 3 + k,
          updatedAt: '2026-11-10T09:30:00+08:00',
        })
        const roles: Role[] = ['设计主办', '校核主办', '审查主办']
        const people = i % 2 ? ['person-zhou', 'person-chen', 'person-li'] : ['person-zhao', 'person-wang', 'person-chen']
        roles.forEach((role, r) => {
          const aid = `${tid}-a-${r}`
          db.assignments.push({ id: aid, taskId: tid, personId: people[r], role, confirmed: true, isPrimary: true })
          const active = state === '待审查' || state === '审查中' ? r === 2 : state === '待校核' || state === '校核中' ? r === 1 : r === 0
          if (j === 1 && i < 3 && state !== '已完成' && active) {
            db.todos.push({
              id: `${aid}-todo`,
              businessId: tid,
              assigneeId: people[r],
              assignmentId: aid,
              action: r === 2 ? '查看审查任务' : r === 1 ? '查看校核任务' : '查看设计任务',
            })
          }
        })
        if (['待校核', '校核中', '待审查', '审查中'].includes(state)) {
          const submissionId = `${tid}-submission-v1`
          db.taskSubmissions.push({
            id: submissionId,
            taskId: tid,
            revisionNo: 1,
            versionNo: 'V1.0',
            purpose: '首次提交',
            submitterId: people[0],
            submittedAt: '2026-11-08T14:30:00+08:00',
            summary: '演示成果批次，用于校审办理流程预览，不代表正式生产文件。',
            files: [{ id: `${submissionId}-file`, filename: `${title}-演示成果文件.pdf`, versionNo: 'V1.0', size: 256000, uploadedBy: people[0], uploadedAt: '2026-11-08T14:30:00+08:00', changeNote: '演示文件元数据；不代表正式提交。' }],
          })
        }
        if (i < 2) {
          db.assignments.push({ id: `${tid}-leader`, taskId: tid, personId: 'person-chen', role: i === 0 ? '设总' : '专业负责人', confirmed: true })
        }
      })
    })
  })

  const s6StageId = 'project-1-preliminary'
  const s6HydroPackageId = `${s6StageId}-hydro-work-package`
  const s6GeoPackageId = `${s6StageId}-geo-work-package`
  const s6BaselineId = `${s6StageId}-plan-v2`
  const s6TaskRows = [
    { id: 's6-task-start', title: '溢洪道消能结构设计', disciplineId: 'hydro', packageId: s6HydroPackageId, state: '待开始' as const, days: [4, 2, 1] },
    { id: 's6-task-check', title: '坝体稳定计算书校核', disciplineId: 'hydro', packageId: s6HydroPackageId, state: '校核中' as const, days: [3, 2, 1] },
    { id: 's6-task-review', title: '泄洪建筑物设计说明审查', disciplineId: 'hydro', packageId: s6HydroPackageId, state: '审查中' as const, days: [3, 2, 1] },
    { id: 's6-task-collab', title: '水工布置图更新', disciplineId: 'hydro', packageId: s6HydroPackageId, state: '设计中' as const, days: [2, 1, 1] },
    { id: 's6-task-geo', title: '坝址地质剖面成果', disciplineId: 'geo', packageId: s6GeoPackageId, state: '设计中' as const, days: [3, 2, 1] },
    { id: 's6-task-completed', title: '泄洪洞进口段结构复核', disciplineId: 'hydro', packageId: s6HydroPackageId, state: '已完成' as const, days: [2, 1, 1] },
  ]
  for (const [index, row] of s6TaskRows.entries()) {
    const designers = row.id === 's6-task-collab' ? ['person-zhao', 'person-zhou'] : ['person-zhao']
    const assignments = [
      ...designers.map((personId, designerIndex) => ({
        id: `${row.id}-assignment-design-${designerIndex + 1}`, taskId: row.id, personId,
        role: '设计主办' as const, confirmed: true, isPrimary: designerIndex === 0,
        plannedDays: row.days[0], plannedStart: '2026-10-20', plannedEnd: '2026-11-12',
      })),
      { id: `${row.id}-assignment-check`, taskId: row.id, personId: row.disciplineId === 'geo' ? 'person-li' : 'person-wang', role: '校核主办' as const, confirmed: true, isPrimary: true, plannedDays: row.days[1], plannedStart: '2026-11-12', plannedEnd: '2026-11-19' },
      { id: `${row.id}-assignment-review`, taskId: row.id, personId: row.disciplineId === 'geo' ? 'person-chen' : 'person-li', role: '审查主办' as const, confirmed: true, isPrimary: true, plannedDays: row.days[2], plannedStart: '2026-11-19', plannedEnd: '2026-11-25' },
    ]
    const totalDays = row.days.reduce((sum, value) => sum + value, 0)
    db.tasks.push({
      id: row.id, projectId: 'project-1', stageId: s6StageId, sourceWorkPackageId: row.packageId,
      baselineVersionId: s6BaselineId, parentTaskId: null, title: row.title, disciplineId: row.disciplineId,
      state: row.state, dispatchState: '已派工', deadline: '2026-11-25T18:00:00+08:00',
      deliverable: '计算书、设计说明及配套图纸', version: row.state === '已完成' ? 'V2' : 'V1', plannedDays: totalDays,
      updatedAt: '2026-11-10T09:30:00+08:00', priority: index === 0 ? '紧急' : '普通',
      plannedStart: '2026-10-20', plannedEnd: '2026-11-25', estimatedDays: totalDays, arrangementRevision: 1,
      actualStart: row.state === '待开始' ? undefined : '2026-10-21', actualEnd: row.state === '已完成' ? '2026-11-08' : undefined,
      description: '依据已发布工作包办理，演示任务用于校审、提资与现场服务流程核对。',
      objectRef: row.packageId,
    })
    db.assignments.push(...assignments)
    if (row.state !== '已完成') {
      const role = row.state === '校核中' ? '校核主办' : row.state === '审查中' ? '审查主办' : '设计主办'
      const assignment = assignments.find((item) => item.role === role && item.isPrimary)!
      db.todos.push({ id: `${row.id}-todo-active`, businessId: row.id, assigneeId: assignment.personId, assignmentId: assignment.id, action: row.state === '待开始' ? '确认并开始设计' : row.state === '校核中' ? '办理校核意见' : row.state === '审查中' ? '办理审查' : '继续设计' })
    }
  }

  const seedFile = (id: string, filename: string, versionNo: string, uploadedBy: string, changeNote: string) => ({
    id, filename, versionNo, size: 256000, uploadedBy, uploadedAt: '2026-11-09T15:20:00+08:00', changeNote,
  })
  for (const taskId of ['s6-task-check', 's6-task-review', 's6-task-completed']) {
    const taskTitle = s6TaskRows.find((row) => row.id === taskId)?.title ?? '任务成果'
    const submissionId = `${taskId}-submission-v1`
    const file = seedFile(`${submissionId}-file`, `${taskTitle}.pdf`, 'V1.0', 'person-zhao', '首轮成果提交（演示）')
    db.taskSubmissions.push({
      id: submissionId, taskId, revisionNo: 1, versionNo: 'V1.0', purpose: '首次提交', submitterId: 'person-zhao',
      submittedAt: '2026-11-08T14:30:00+08:00', summary: '成果已按批准工作包要求编制，提交校审。', files: [file],
    })
    if (taskId === 's6-task-review' || taskId === 's6-task-completed') {
      const checkSubmission = { ...file, id: `${submissionId}-check-file`, filename: `${taskTitle}-校核记录.pdf`, uploadedBy: 'person-wang' }
      db.taskSubmissions.push({
        id: `${taskId}-submission-v2`, taskId, revisionNo: 2, versionNo: 'V2.0', purpose: '校核整改', submitterId: 'person-zhao',
        submittedAt: '2026-11-09T10:30:00+08:00', summary: '根据校核核验记录完善成果，送审查。', files: [checkSubmission],
      })
    }
  }
  if (db.tasks.some((task) => task.id === 's6-task-completed')) {
    const completeSubmissionId = 's6-task-completed-submission-v2'
    db.taskSubmissions.push({
      id: completeSubmissionId, taskId: 's6-task-completed', revisionNo: 3, versionNo: 'V3.0', purpose: '审查整改', submitterId: 'person-zhao',
      submittedAt: '2026-11-10T08:45:00+08:00', summary: '审查意见已处理，作为质量通过的成果版本。',
      files: [seedFile(`${completeSubmissionId}-file`, '泄洪洞进口段结构复核-V3.pdf', 'V3.0', 'person-zhao', '审查整改完成')],
    })
  }

  db.taskWorkflowEvents.push(...s6TaskRows.map((row, index) => ({
    id: `${row.id}-event-dispatched`, taskId: row.id, actorId: 'person-chen', action: '正式派工',
    detail: `已从${row.disciplineId === 'geo' ? '地质' : '水工'}专业批准工作包派发（演示）。`, createdAt: `2026-11-${String(4 + index).padStart(2, '0')}T09:00:00+08:00`,
  })))
  db.coordinationRequests.push({
    id: 's6-coordination-demo', projectId: 'project-1', stageId: s6StageId, sourceTaskId: 's6-task-start',
    title: '坝基参数与水工布置接口确认', description: '当前剖面中的覆盖层厚度与结构基础边界存在差异，需要明确采用依据。',
    neededCondition: '请核对勘察剖面并说明参数适用范围。', raisedBy: 'person-zhao', leadId: 'person-chen',
    responseDisciplineId: 'geo', responsePersonId: 'person-wang', dueDate: '2026-11-18', status: '待答复', revision: 1,
    entries: [
      { id: 's6-coordination-entry-1', actorId: 'person-zhao', kind: '发起', content: '已关联任务和待确认的地质边界条件。', createdAt: '2026-11-07T09:10:00+08:00', files: [] },
      { id: 's6-coordination-entry-2', actorId: 'person-chen', kind: '分派', content: '请地质专业核对剖面，按适用范围答复。', createdAt: '2026-11-07T11:00:00+08:00', files: [] },
    ],
    createdAt: '2026-11-07T09:10:00+08:00', updatedAt: '2026-11-07T11:00:00+08:00',
  })
  db.todos.push({
    id: 's6-coordination-demo-todo', businessId: 's6-coordination-demo', assigneeId: 'person-wang',
    assignmentId: 'collaboration-s6-coordination-demo', action: '答复协同需求：坝基参数与水工布置接口确认',
    routeTo: `/projects/project-1/stages/${s6StageId}/collaboration?request=s6-coordination-demo`,
    projectId: 'project-1', stageId: s6StageId, dueDate: '2026-11-18',
  })
  db.handoffBatches.push({
    id: 's6-handoff-v1', projectId: 'project-1', stageId: s6StageId, sourceTaskId: 's6-task-geo',
    providerId: 'person-zhao', providerDisciplineId: 'geo', batchNo: 1, versionNo: 'V1.0', title: '坝址工程地质剖面提资',
    contentDepth: '初步设计阶段，主要地层界线及特征参数', effectiveObject: '坝址及溢洪道基础范围', requiredDate: '2026-11-16',
    impactNote: '', file: seedFile('s6-handoff-v1-file', '坝址工程地质剖面-V1.dwg', 'V1.0', 'person-zhao', '首次发送'), status: '有退回待补充',
    receipts: [
      { id: 's6-handoff-v1-hydro', recipientDisciplineId: 'hydro', recipientId: 'person-chen', status: '已接收', note: '版本可用于方案核对。', processedAt: '2026-11-08T14:00:00+08:00' },
      { id: 's6-handoff-v1-mech', recipientDisciplineId: 'mech', recipientId: 'person-yao', status: '已退回', note: '请补充剖面控制点坐标与版本说明。', processedAt: '2026-11-09T09:40:00+08:00' },
    ],
    createdAt: '2026-11-07T10:00:00+08:00', sentAt: '2026-11-07T10:20:00+08:00',
  })
  db.fieldIssues.push({
    id: 's6-field-issue-demo', projectId: 'project-1', stageId: s6StageId, sourceTaskId: 's6-task-start', issueNo: 'XC-2026-001',
    title: '溢洪道出口施工面与设计边界不一致', category: '现场问题', disciplineId: 'hydro', raisedBy: 'person-zhao',
    representativeId: 'person-chen', location: '', description: '现场复核发现出口边坡实际揭露范围与设计图示存在偏差，请核查并提出处理意见。',
    dueDate: '2026-11-20', status: '专业处理中', needsDesignChange: false, response: '', fieldFeedback: '', files: [],
    createdAt: '2026-11-06T08:30:00+08:00', updatedAt: '2026-11-06T08:30:00+08:00',
  })
  db.todos.push({
    id: 's6-field-issue-demo-todo', businessId: 's6-field-issue-demo', assigneeId: 'person-chen',
    assignmentId: 'collaboration-s6-field-issue-demo', action: '处理现场问题：溢洪道出口施工面与设计边界不一致',
    routeTo: `/projects/project-1/stages/${s6StageId}/field-service?issue=s6-field-issue-demo`,
    projectId: 'project-1', stageId: s6StageId, dueDate: '2026-11-20',
  })
  db.fieldServiceLogs.push({
    id: 's6-field-log-demo', projectId: 'project-1', stageId: s6StageId, authorId: 'person-chen', date: '2026-11-06',
    weather: '晴', content: '完成溢洪道出口施工面核查，现场照片已关联问题记录。', issueIds: ['s6-field-issue-demo'], createdAt: '2026-11-06T16:40:00+08:00',
  })

  seedApplicationsMaterialsAndTeam(db)
  seedOperationsCloseoutAndProgress(db)
  return db
}
