import type { Database, PlanNode, Role, TaskState } from '../types/domain'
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
      urlTemplate: 'https://t{s}.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk={tk}',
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
      ...(i === 0 ? { scopeGrants: [{
        id: 'project-1-preliminary-demo-delegation',
        personId: 'person-lin',
        scope: '阶段' as const,
        stageId: stageIds[1],
        basis: '生产管理阶段委派（演示）',
        active: true,
      }, {
        id: 'project-1-deputy-demo-delegation',
        personId: 'person-li',
        scope: '项目' as const,
        permissions: ['项目修改', '团队任命', '策划草稿编辑'] as const,
        basis: '副设总项目管理委派（演示）',
        active: true,
      }, {
        id: 'project-1-spatial-demo-delegation',
        personId: 'person-tech',
        scope: '阶段' as const,
        stageId: stageIds[1],
        basis: '空间维护岗阶段查看委派（演示）',
        active: true,
      }] } : {}),
      description:
        '围绕防洪安全、水资源利用和工程运行需求，开展工程勘测、专业设计与成果编审。项目及关联记录均为演示数据。',
      ...(i === 0 ? {
        projectScope: '水库枢纽除险加固及配套设施设计（演示范围）。',
        engineeringTraits: '以现状安全鉴定和既有勘测成果为基础，具体设计依据待项目资料核验。',
        managementGoals: '质量、进度与安全目标由项目团队结合批准文件补充。',
        customerContactName: '待补充',
        customerContactPhone: '待补充',
        sourceSystem: '演示数据',
        sourceRecordId: 'DEMO-PROJECT-001',
      } : {}),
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
        const workPackageNodes: PlanNode[] = id === 'project-1' && j === 1
          ? [
              {
                id: `${sid}-hydro-work-package`, planVersionId, parentId: rootNode.id, order: milestoneRows.length,
                name: '水工结构设计', disciplineId: 'hydro', ownerId: 'person-chen', scope: '溢洪道与泄洪建筑物结构设计',
                startDate: '2026-09-10', endDate: '2026-11-10',
                inputRefs: '已批准的地形测量、地质勘察及水文计算资料',
                outputRequirement: '结构计算书、设计图纸和工程量清单', predecessorIds: [], handoffDate: '',
                isMilestone: false, note: '', done: false,
              },
              {
                id: `${sid}-geo-work-package`, planVersionId, parentId: rootNode.id, order: milestoneRows.length + 1,
                name: '坝址工程地质勘察', disciplineId: 'geo', ownerId: 'person-zhao', scope: '坝址及枢纽建筑物影响范围',
                startDate: '2026-09-10', endDate: '2026-11-10',
                inputRefs: '地形图、已有勘察资料和水文地质条件',
                outputRequirement: '工程地质勘察报告及坝址剖面图', predecessorIds: [], handoffDate: '',
                isMilestone: false, note: '', done: false,
              },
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
          handoffs: [],
          reviews: [],
          approvalSteps: [],
          publishedAt: `${j === 0 ? '2026-03-05' : '2026-09-05'}T09:00:00+08:00`,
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
            capturedAt: `${j === 0 ? '2026-03-05' : '2026-09-05'}T09:00:00+08:00`,
          },
        }
        planVersion.handoffs = ['hydro', 'geo'].map((disciplineId) => ({
          disciplineId,
          personId: disciplineId === 'hydro' ? 'person-chen' : 'person-wang',
          opinion: '已确认本专业范围、资料输入与计划交接时间（演示历史记录）。',
          confirmedAt: planVersion.publishedAt!,
        }))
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
        const people =
          i % 2
            ? ['person-zhou', 'person-chen', 'person-li']
            : ['person-zhao', 'person-wang', 'person-chen']
        roles.forEach((role, r) => {
          const aid = `${tid}-a-${r}`
          db.assignments.push({
            id: aid,
            taskId: tid,
            personId: people[r],
            role,
            confirmed: true,
            isPrimary: true,
          })
          const active =
            state === '待审查' || state === '审查中'
              ? r === 2
              : state === '待校核' || state === '校核中'
                ? r === 1
                : r === 0
          if (j === 1 && i < 3 && state !== '已完成' && active)
            db.todos.push({
              id: `${aid}-todo`,
              businessId: tid,
              assigneeId: people[r],
              assignmentId: aid,
              action: r === 2 ? '查看审查任务' : r === 1 ? '查看校核任务' : '查看设计任务',
            })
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
            files: [{
              id: `${submissionId}-file`,
              filename: `${title}-演示成果文件.pdf`,
              versionNo: 'V1.0',
              size: 256000,
              uploadedBy: people[0],
              uploadedAt: '2026-11-08T14:30:00+08:00',
              changeNote: '演示文件元数据；不代表正式提交。',
            }],
          })
        }
        if (i < 2)
          db.assignments.push({
            id: `${tid}-leader`,
            taskId: tid,
            personId: 'person-chen',
            role: i === 0 ? '设总' : '专业负责人',
            confirmed: true,
          })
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
    db.tasks.push({
      id: row.id, projectId: 'project-1', stageId: s6StageId, sourceWorkPackageId: row.packageId,
      baselineVersionId: s6BaselineId, parentTaskId: null, title: row.title, disciplineId: row.disciplineId,
      state: row.state, dispatchState: '已派工', deadline: '2026-11-25T18:00:00+08:00',
      deliverable: '计算书、设计说明及配套图纸', version: row.state === '已完成' ? 'V2' : 'V1', plannedDays: row.days.reduce((sum, value) => sum + value, 0),
      updatedAt: '2026-11-10T09:30:00+08:00', priority: index === 0 ? '紧急' : '普通',
      plannedStart: '2026-10-20', plannedEnd: '2026-11-25', estimatedDays: row.days.reduce((sum, value) => sum + value, 0), arrangementRevision: 1,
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
    ], createdAt: '2026-11-07T09:10:00+08:00', updatedAt: '2026-11-07T11:00:00+08:00',
  })
  db.todos.push({
    id: 's6-coordination-demo-todo', businessId: 's6-coordination-demo', assigneeId: 'person-wang',
    assignmentId: 'collaboration-s6-coordination-demo', action: '答复协同需求：坝基参数与水工布置接口确认',
    routeTo: `/projects/project-1/stages/${s6StageId}/collaboration?request=s6-coordination-demo`,
    projectId: 'project-1', stageId: s6StageId, dueDate: '2026-11-18',
  })
  const handoffFile = seedFile('s6-handoff-v1-file', '坝址工程地质剖面-V1.dwg', 'V1.0', 'person-zhao', '首次发送')
  db.handoffBatches.push({
    id: 's6-handoff-v1', projectId: 'project-1', stageId: s6StageId, sourceTaskId: 's6-task-geo',
    providerId: 'person-zhao', providerDisciplineId: 'geo', batchNo: 1, versionNo: 'V1.0', title: '坝址工程地质剖面提资',
    contentDepth: '初步设计阶段，主要地层界线及特征参数', effectiveObject: '坝址及溢洪道基础范围', requiredDate: '2026-11-16',
    impactNote: '', file: handoffFile, status: '有退回待补充',
    receipts: [
      { id: 's6-handoff-v1-hydro', recipientDisciplineId: 'hydro', recipientId: 'person-chen', status: '已接收', note: '版本可用于方案核对。', processedAt: '2026-11-08T14:00:00+08:00' },
      { id: 's6-handoff-v1-mech', recipientDisciplineId: 'mech', recipientId: 'person-yao', status: '已退回', note: '请补充剖面控制点坐标与版本说明。', processedAt: '2026-11-09T09:40:00+08:00' },
    ], createdAt: '2026-11-07T10:00:00+08:00', sentAt: '2026-11-07T10:20:00+08:00',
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
  db.contracts = [
    {
      id: 'contract-1',
      code: 'HT-DEMO-001',
      owner: '清源水利工程管理中心',
      name: '清源水库除险加固工程勘测设计合同',
      checked: true,
      approvalChainPersonIds: ['person-li'],
      archiveActorId: 'person-sun',
    },
    {
      id: 'contract-2',
      code: 'HT-DEMO-024',
      owner: '绿洲灌区建设管理处',
      name: '绿洲节水改造工程设计合同',
      checked: true,
      approvalChainPersonIds: [],
      archiveActorId: 'person-sun',
    },
  ]
  const appBase = {
    projectType: '水库工程',
    stageName: '可行性研究',
    leadId: 'person-chen',
    planStart: '2026-12-01',
    planEnd: '2027-06-30',
    basis: '依据已核对的合同范围和委托内容提出立项申请。',
    workContent: '开展必要的工程勘测、专业设计和成果编制。',
    resources: '水工、地质专业共同参与，人员配置以实际任命为准。',
    technicalRequirements: '执行适用的现行标准和经确认的设计依据。',
    timeRequirements: '按合同节点和批准计划组织实施。',
    safetyPoints: '进场前核对现场条件，按安全管理要求开展外业。',
    otherMatters: '无',
    distributionIds: ['person-chen', 'person-li'],
    majorDecisionApplicable: false,
    majorDecisionReference: '',
    relatedMaterialIds: [],
    revision: 1,
    submissionSnapshots: [],
    withdrawalHistory: [],
    createdAt: '2026-10-20T09:00:00+08:00',
    updatedAt: '2026-11-10T09:00:00+08:00',
  }
  const submittedSnapshot = (
    id: string,
    projectName: string,
    contractId: string,
    contractSnapshot: string,
    applicantId: string,
    submittedAt: string,
  ) => ({
    id: `${id}-submission-1`,
    round: 1,
    revision: 1,
    content: JSON.stringify({ ...appBase, id, projectName, contractId, contractSnapshot, applicantId }),
    submittedAt,
  })
  db.applications = [
    {
      ...appBase,
      id: 'application-draft-unconfigured',
      applicationNo: 'LXSQ-DEMO-001',
      contractId: 'contract-2',
      contractSnapshot: 'HT-DEMO-024 · 绿洲灌区建设管理处 · 已核对（演示）',
      projectName: '绿洲灌区节水改造工程',
      applicantId: 'person-chen',
      status: '草稿',
      approvalSteps: [],
    },
    {
      ...appBase,
      id: 'application-pending',
      applicationNo: 'LXSQ-DEMO-002',
      contractId: 'contract-1',
      contractSnapshot: 'HT-DEMO-001 · 清源水利工程管理中心 · 已核对（演示）',
      projectName: '清源水库二期勘测设计工程',
      applicantId: 'person-li',
      status: '待审批',
      submissionSnapshots: [submittedSnapshot('application-pending', '清源水库二期勘测设计工程', 'contract-1', 'HT-DEMO-001 · 清源水利工程管理中心 · 已核对（演示）', 'person-li', '2026-11-10T08:45:00+08:00')],
      approvalSteps: [
        {
          id: 'application-pending-step-1',
          round: 1,
          order: 1,
          approverId: 'person-chen',
          state: '待处理',
          opinion: '',
        },
      ],
    },
    {
      ...appBase,
      id: 'application-returned',
      applicationNo: 'LXSQ-DEMO-003',
      contractId: 'contract-1',
      contractSnapshot: 'HT-DEMO-001 · 清源水利工程管理中心 · 已核对（演示）',
      projectName: '南溪河支流整治工程',
      applicantId: 'person-chen',
      status: '退回',
      submissionSnapshots: [submittedSnapshot('application-returned', '南溪河支流整治工程', 'contract-1', 'HT-DEMO-001 · 清源水利工程管理中心 · 已核对（演示）', 'person-chen', '2026-11-08T13:30:00+08:00')],
      approvalSteps: [
        {
          id: 'application-returned-step-1',
          round: 1,
          order: 1,
          approverId: 'person-li',
          state: '已退回',
          opinion: '请补充工期依据与阶段范围。',
          processedAt: '2026-11-08T14:10:00+08:00',
        },
      ],
    },
    {
      ...appBase,
      id: 'application-to-archive',
      applicationNo: 'LXSQ-DEMO-004',
      contractId: 'contract-1',
      contractSnapshot: 'HT-DEMO-001 · 清源水利工程管理中心 · 已核对（演示）',
      projectName: '青溪水库防渗处理工程',
      applicantId: 'person-zhao',
      archiveActorId: 'person-sun',
      status: '待建档',
      submissionSnapshots: [submittedSnapshot('application-to-archive', '青溪水库防渗处理工程', 'contract-1', 'HT-DEMO-001 · 清源水利工程管理中心 · 已核对（演示）', 'person-zhao', '2026-11-09T15:50:00+08:00')],
      approvalSteps: [
        {
          id: 'application-to-archive-step-1',
          round: 1,
          order: 1,
          approverId: 'person-li',
          state: '已同意',
          opinion: '同意，按合同引用范围办理。',
          processedAt: '2026-11-09T16:20:00+08:00',
        },
      ],
    },
    {
      ...appBase,
      id: 'application-archived-project-1',
      applicationNo: 'LXSQ-DEMO-005',
      contractId: 'contract-1',
      contractSnapshot: 'HT-DEMO-001 · 清源水利工程管理中心 · 已核对（演示）',
      projectName: '清源水库除险加固工程',
      applicantId: 'person-chen',
      archiveActorId: 'person-sun',
      status: '已建档',
      projectId: 'project-1',
      archiveCode: 'DEMO-2026-001',
      submissionSnapshots: [submittedSnapshot('application-archived-project-1', '清源水库除险加固工程', 'contract-1', 'HT-DEMO-001 · 清源水利工程管理中心 · 已核对（演示）', 'person-chen', '2026-10-19T14:45:00+08:00')],
      approvalSteps: [
        {
          id: 'application-archived-project-1-step-1',
          round: 1,
          order: 1,
          approverId: 'person-li',
          state: '已同意',
          opinion: '同意。',
          processedAt: '2026-10-19T15:00:00+08:00',
        },
      ],
    },
  ]
  const receivedAt = '2026-11-04T10:30:00+08:00'
  db.materials = [
    {
      id: 'material-contract-summary',
      projectId: 'project-1',
      stageId: 'project-1-preliminary',
      materialNo: 'ZL-2026-001',
      name: '合同及委托范围摘要',
      type: '合同文件',
      disciplineId: null,
      receivedDate: '2026-09-02',
      direction: '接收',
      transferMethod: '电子文件',
      sender: '清源水利工程管理中心',
      receiver: '陈文远',
      providerUnit: '清源水利工程管理中心',
      providerDate: '2026-09-02',
      ownerId: 'person-chen',
      accessMode: '指定人员',
      verificationState: '已核对',
      verificationContent: '核对版本、委托范围及签署页。',
      verificationConclusion: '材料摘要与合同引用一致（演示）。',
      note: '仅含业务摘要，不替代合同原件。',
      documentIds: ['document-contract-summary'],
      revision: 2,
      createdAt: receivedAt,
      updatedAt: '2026-11-05T12:00:00+08:00',
    },
    {
      id: 'material-survey-log',
      projectId: 'project-1',
      stageId: 'project-1-preliminary',
      materialNo: 'ZL-2026-014',
      name: '水文站测量记录',
      type: '基础资料',
      disciplineId: 'hydro',
      receivedDate: '2026-11-04',
      direction: '接收',
      transferMethod: '邮件',
      sender: '流域水文中心',
      receiver: '李明',
      providerUnit: '流域水文中心',
      providerDate: '2026-11-03',
      ownerId: 'person-li',
      accessMode: '指定人员',
      verificationState: '待核对',
      verificationContent: '',
      verificationConclusion: '',
      note: '含站点坐标和监测摘要，按授权范围使用。',
      documentIds: ['document-survey-log'],
      revision: 1,
      createdAt: receivedAt,
      updatedAt: receivedAt,
    },
    {
      id: 'material-geology-map',
      projectId: 'project-1',
      stageId: 'project-1-preliminary',
      materialNo: 'ZL-2026-018',
      name: '工程地质勘察成果图',
      type: '基础资料',
      disciplineId: 'geo',
      receivedDate: '2026-10-18',
      direction: '接收',
      transferMethod: '电子文件',
      sender: '工程地质部',
      receiver: '王晓宁',
      providerUnit: '工程地质部',
      providerDate: '2026-10-18',
      ownerId: 'person-wang',
      accessMode: '阶段成员',
      verificationState: '已核对',
      verificationContent: '核对图号、坐标系和专业适用范围。',
      verificationConclusion: '图件内容与图签一致（演示）。',
      note: '',
      documentIds: ['document-geology-map'],
      revision: 1,
      createdAt: '2026-10-18T11:00:00+08:00',
      updatedAt: '2026-10-22T16:00:00+08:00',
    },
    {
      id: 'material-dam-inspection',
      projectId: 'project-1',
      stageId: 'project-1-feasibility',
      materialNo: 'ZL-2026-006',
      name: '坝体现场检查记录',
      type: '其他',
      disciplineId: 'hydro',
      receivedDate: '2026-05-06',
      direction: '接收',
      transferMethod: '纸质扫描件',
      sender: '项目现场组',
      receiver: '陈文远',
      providerUnit: '项目现场组',
      providerDate: '2026-05-06',
      ownerId: 'person-chen',
      accessMode: '指定人员',
      verificationState: '待补充',
      verificationContent: '待补充检查日期和缺陷位置。',
      verificationConclusion: '需补充后复验。',
      note: '',
      documentIds: ['document-dam-inspection'],
      revision: 2,
      createdAt: '2026-05-06T12:00:00+08:00',
      updatedAt: '2026-05-08T09:40:00+08:00',
    },
  ]
  db.materialDocuments = [
    {
      id: 'document-contract-summary',
      materialId: 'material-contract-summary',
      name: '合同范围摘要.pdf',
      currentVersionId: 'document-contract-summary-v2',
      versions: [
        {
          id: 'document-contract-summary-v1',
          number: 1,
          filename: '合同范围摘要-初稿.pdf',
          changeNote: '初始登记版本',
          uploadedBy: 'person-chen',
          uploadedAt: '2026-09-02T10:00:00+08:00',
          size: 388_000,
          mediaType: 'application/pdf',
        },
        {
          id: 'document-contract-summary-v2',
          number: 2,
          filename: '合同范围摘要.pdf',
          changeNote: '补充双方签署页索引',
          uploadedBy: 'person-chen',
          uploadedAt: '2026-11-05T12:00:00+08:00',
          size: 412_000,
          mediaType: 'application/pdf',
        },
      ],
    },
    {
      id: 'document-survey-log',
      materialId: 'material-survey-log',
      name: '水文站测量记录.pdf',
      currentVersionId: 'document-survey-log-v1',
      versions: [
        {
          id: 'document-survey-log-v1',
          number: 1,
          filename: '水文站测量记录.pdf',
          changeNote: '初始登记版本',
          uploadedBy: 'person-li',
          uploadedAt: receivedAt,
          size: 780_000,
          mediaType: 'application/pdf',
        },
      ],
    },
    {
      id: 'document-geology-map',
      materialId: 'material-geology-map',
      name: '工程地质勘察成果图.pdf',
      currentVersionId: 'document-geology-map-v1',
      versions: [
        {
          id: 'document-geology-map-v1',
          number: 1,
          filename: '工程地质勘察成果图.pdf',
          changeNote: '初始登记版本',
          uploadedBy: 'person-wang',
          uploadedAt: '2026-10-18T11:00:00+08:00',
          size: 1_820_000,
          mediaType: 'application/pdf',
        },
      ],
    },
    {
      id: 'document-dam-inspection',
      materialId: 'material-dam-inspection',
      name: '坝体现场检查记录.pdf',
      currentVersionId: 'document-dam-inspection-v2',
      versions: [
        {
          id: 'document-dam-inspection-v1',
          number: 1,
          filename: '坝体现场检查记录.pdf',
          changeNote: '首次提交',
          uploadedBy: 'person-chen',
          uploadedAt: '2026-05-06T12:00:00+08:00',
          size: 240_000,
          mediaType: 'application/pdf',
        },
        {
          id: 'document-dam-inspection-v2',
          number: 2,
          filename: '坝体现场检查记录-补充.pdf',
          changeNote: '补充现场照片索引',
          uploadedBy: 'person-chen',
          uploadedAt: '2026-05-08T09:40:00+08:00',
          size: 318_000,
          mediaType: 'application/pdf',
        },
      ],
    },
  ]
  db.contractMaterialReferences = [
    { contractId: 'contract-1', materialId: 'material-contract-summary' },
  ]
  db.materialGrants = [
    {
      id: 'material-geology-map-grant-chen',
      materialId: 'material-geology-map',
      personId: 'person-chen',
      rights: ['查看', '下载'],
      grantStart: '2026-10-18T00:00:00+08:00',
      grantEnd: '2026-12-31T23:59:59+08:00',
    },
  ]
  db.materialAccessRequests = [
    {
      id: 'material-survey-log-request-chen',
      materialId: 'material-survey-log',
      applicantId: 'person-chen',
      approverId: 'person-li',
      rights: ['查看', '下载'],
      reason: '核对水文数据与阶段设计依据。',
      status: '待审批',
      createdAt: '2026-11-09T10:00:00+08:00',
    },
  ]
  db.materialVerifications = [
    {
      id: 'material-dam-inspection-verification-1',
      materialId: 'material-dam-inspection',
      verifierId: 'person-chen',
      result: '不合格',
      disposition: '待补充',
      content: '缺少检查日期和缺陷位置。',
      documentVersionIds: ['document-dam-inspection-v1'],
      peopleIds: ['person-chen', 'person-wang'],
      createdAt: '2026-05-07T10:30:00+08:00',
    },
  ]
  db.qualifications = [
    { id: 'qualification-wang-check', personId: 'person-wang', role: '校核', reference: '校核岗位资格样例 QX-DEMO-001', validFrom: '2025-01-01', validTo: '2028-12-31' },
    { id: 'qualification-li-check', personId: 'person-li', role: '校核', reference: '校核岗位资格样例 QX-DEMO-002', validFrom: '2025-01-01', validTo: '2028-12-31' },
    { id: 'qualification-li-review', personId: 'person-li', role: '审查', reference: '审查岗位资格样例 QS-DEMO-001', validFrom: '2025-01-01', validTo: '2028-12-31' },
    { id: 'qualification-chen-review', personId: 'person-chen', role: '审查', reference: '审查岗位资格样例 QS-DEMO-002', validFrom: '2025-01-01', validTo: '2028-12-31' },
  ]
  db.teamAppointments = [
    { id: 'team-hydro-lead', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', personId: 'person-chen', role: '专业负责人', responsibility: '水工专业统筹与成果汇总', effectiveFrom: '2026-09-01', active: true },
    { id: 'team-hydro-design-zhao', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', personId: 'person-zhao', role: '设计', responsibility: '设计主办候选', effectiveFrom: '2026-09-01', active: true },
    { id: 'team-hydro-design-zhou', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', personId: 'person-zhou', role: '设计', responsibility: '协作设计候选', effectiveFrom: '2026-09-01', active: true },
    { id: 'team-hydro-check-wang', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', personId: 'person-wang', role: '校核', responsibility: '校核主办候选', effectiveFrom: '2026-09-01', active: true, qualificationId: 'qualification-wang-check', qualificationRef: '校核岗位资格样例 QX-DEMO-001' },
    { id: 'team-hydro-check-li', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', personId: 'person-li', role: '校核', responsibility: '协作校核候选', effectiveFrom: '2026-09-01', active: true, qualificationId: 'qualification-li-check', qualificationRef: '校核岗位资格样例 QX-DEMO-002' },
    { id: 'team-geo-lead', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'geo', personId: 'person-wang', role: '专业负责人', responsibility: '地质专业统筹', effectiveFrom: '2026-09-01', active: true },
    { id: 'team-geo-design-zhao', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'geo', personId: 'person-zhao', role: '设计', responsibility: '设计候选', effectiveFrom: '2026-09-01', active: true },
    { id: 'team-hydro-review-li', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', personId: 'person-li', role: '审查', responsibility: '审查主办候选', effectiveFrom: '2026-09-01', active: true, qualificationId: 'qualification-li-review', qualificationRef: '审查岗位资格样例 QS-DEMO-001' },
    { id: 'team-geo-check-li', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'geo', personId: 'person-li', role: '校核', responsibility: '校核主办候选', effectiveFrom: '2026-09-01', active: true, qualificationId: 'qualification-li-check', qualificationRef: '校核岗位资格样例 QX-DEMO-002' },
    { id: 'team-geo-review-chen', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'geo', personId: 'person-chen', role: '审查', responsibility: '审查主办候选', effectiveFrom: '2026-09-01', active: true, qualificationId: 'qualification-chen-review', qualificationRef: '审查岗位资格样例 QS-DEMO-002' },
    { id: 'team-mech-lead', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'mech', personId: 'person-qi', role: '专业负责人', responsibility: '机电专业统筹（演示任命）', effectiveFrom: '2026-09-01', active: true },
    { id: 'team-mech-design-yao', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'mech', personId: 'person-yao', role: '设计', responsibility: '机电专业接收主办（演示任命）', effectiveFrom: '2026-09-01', active: true },
    { id: 'team-mech-check-li', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'mech', personId: 'person-li', role: '校核', responsibility: '机电校核候选（演示任命）', effectiveFrom: '2026-09-01', active: true, qualificationId: 'qualification-li-check', qualificationRef: '校核岗位资格样例 QX-DEMO-002' },
  ]
  const hourRows = [
    { id: 's7-hour-zhao', personId: 'person-zhao', taskId: 's6-task-start', category: '设计' as const, hours: 4.5, date: '2026-11-09', content: '完成消能结构计算与构造方案比选。', batchId: 's7-hour-batch-verify' },
    { id: 's7-hour-zhao-2', personId: 'person-zhao', taskId: 's6-task-start', category: '设计' as const, hours: 3.0, date: '2026-11-10', content: '补充配筋布置及设计说明。', batchId: 's7-hour-batch-verify' },
    { id: 's7-hour-chen', personId: 'person-chen', taskId: 's6-task-geo', category: '审查' as const, hours: 2.5, date: '2026-11-09', content: '核验坝址剖面与水工基础接口。', batchId: 's7-hour-batch-own' },
    { id: 's7-hour-zhou', personId: 'person-zhou', taskId: 's6-task-collab', category: '设计' as const, hours: 5.0, date: '2026-11-06', content: '完成水工布置图协作标注。', batchId: 's7-hour-batch-approved' },
  ]
  hourRows.forEach((row) => {
    const task = db.tasks.find((item) => item.id === row.taskId)!
    db.actualHourEntries.push({
      id: row.id, personId: row.personId, projectId: 'project-1', stageId: 'project-1-preliminary',
      taskId: row.taskId, disciplineId: task.disciplineId, workDate: row.date, workCategory: row.category,
      hours: row.hours, content: row.content, batchId: row.batchId,
      createdAt: `${row.date}T16:30:00+08:00`, updatedAt: `${row.date}T16:30:00+08:00`,
    })
  })
  const snapshotHours = (ids: string[]) => ids.map((id) => {
    const { batchId: _batchId, ...entry } = db.actualHourEntries.find((item) => item.id === id)!
    return structuredClone(entry)
  })
  const batchRows: Database['actualHourBatches'] = [
    { id: 's7-hour-batch-verify', submitterId: 'person-zhao', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', verifierId: 'person-chen', approverId: 'person-lin', periodStart: '2026-11-09', periodEnd: '2026-11-10', lineIds: ['s7-hour-zhao', 's7-hour-zhao-2'], totalHours: 7.5, status: '待专业核对', revision: 1, revisions: [{ revision: 1, reason: '初次提交', savedAt: '2026-11-10T17:00:00+08:00', lines: snapshotHours(['s7-hour-zhao', 's7-hour-zhao-2']) }], verificationNote: '', approvalNote: '', createdAt: '2026-11-10T17:00:00+08:00', updatedAt: '2026-11-10T17:00:00+08:00' },
    { id: 's7-hour-batch-own', submitterId: 'person-chen', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'geo', verifierId: 'person-wang', approverId: 'person-lin', periodStart: '2026-11-09', periodEnd: '2026-11-09', lineIds: ['s7-hour-chen'], totalHours: 2.5, status: '待正式审批', revision: 1, revisions: [{ revision: 1, reason: '初次提交', savedAt: '2026-11-10T11:30:00+08:00', lines: snapshotHours(['s7-hour-chen']) }], verificationNote: '任务与成果依据一致。', approvalNote: '', createdAt: '2026-11-10T11:30:00+08:00', updatedAt: '2026-11-10T11:30:00+08:00' },
    { id: 's7-hour-batch-approved', submitterId: 'person-zhou', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', verifierId: 'person-chen', approverId: 'person-lin', periodStart: '2026-11-06', periodEnd: '2026-11-06', lineIds: ['s7-hour-zhou'], totalHours: 5, status: '已审批', revision: 1, revisions: [{ revision: 1, reason: '初次提交', savedAt: '2026-11-07T10:00:00+08:00', lines: snapshotHours(['s7-hour-zhou']) }], verificationNote: '协作成果记录核对完成。', approvalNote: '同意纳入本期工时。', approvedAt: '2026-11-07T14:00:00+08:00', createdAt: '2026-11-07T09:00:00+08:00', updatedAt: '2026-11-07T14:00:00+08:00' },
  ]
  db.actualHourBatches.push(...batchRows)
  db.hourWorkflowEvents.push(
    { id: 's7-hour-event-zhao', batchId: 's7-hour-batch-verify', actorId: 'person-zhao', action: '提交工时批次', detail: '水工 · 2 条明细 · 7.5 小时', createdAt: '2026-11-10T17:00:00+08:00' },
    { id: 's7-hour-event-approved', batchId: 's7-hour-batch-approved', actorId: 'person-lin', action: '审批通过', detail: '同意纳入本期正式工时统计。', createdAt: '2026-11-07T14:00:00+08:00' },
  )
  db.todos.push(
    { id: 's7-hour-verify-todo', businessId: 's7-hour-batch-verify', assigneeId: 'person-chen', assignmentId: 'hour-review-s7-hour-batch-verify', action: '专业核对工时：赵启航 · 7.5 小时', routeTo: '/hours-review?batch=s7-hour-batch-verify', projectId: 'project-1', stageId: 'project-1-preliminary', dueDate: '2026-11-11' },
    { id: 's7-hour-approve-todo', businessId: 's7-hour-batch-own', assigneeId: 'person-lin', assignmentId: 'hour-approval-s7-hour-batch-own', action: '审批工时批次：陈文远 · 2.5 小时', routeTo: '/hours-review?tab=approval&batch=s7-hour-batch-own', projectId: 'project-1', stageId: 'project-1-preliminary', dueDate: '2026-11-12' },
  )
  db.revenueBases.push({
    id: 's7-revenue-basis-draft', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', period: '2026-11',
    kind: '产值', taskId: 's6-task-completed', quantity: 1, unit: '项', basisNote: '溢洪洞进口段结构复核完成，待按合同计量口径核对。', evidence: [],
    submittedBy: 'person-chen', status: '草稿', reviewNote: '', createdAt: '2026-11-10T10:00:00+08:00', updatedAt: '2026-11-10T10:00:00+08:00',
  })
  db.revenueBases.push({
    id: 's7-revenue-basis-confirmed', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'hydro', period: '2026-10',
    kind: '产值', taskId: 's6-task-completed', quantity: 1, unit: '项', basisNote: '进口段结构复核成果已提交并完成本期计量依据核对。',
    evidence: [{ id: 's7-revenue-evidence', filename: '进口段结构复核成果记录.pdf', versionNo: 'V2.0', size: 0, uploadedBy: 'person-chen', uploadedAt: '2026-11-07T10:00:00+08:00', changeNote: 'Mock 依据引用。' }],
    submittedBy: 'person-chen', status: '已确认', reviewNote: '计量依据已核对；外部确认结果编号已登记。', createdAt: '2026-11-06T10:00:00+08:00', updatedAt: '2026-11-07T14:00:00+08:00',
  })
  db.revenueResults.push({
    id: 's7-revenue-result-confirmed', basisId: 's7-revenue-basis-confirmed', projectId: 'project-1', stageId: 'project-1-preliminary',
    period: '2026-10', sourceResultId: 'FIN-2026-10-0018', sourceMode: '归口登记', amountYuan: 580000, currency: 'CNY',
    confirmedBy: 'person-gao', confirmedAt: '2026-11-07T14:00:00+08:00',
    evidence: [{ id: 's7-finance-evidence', filename: '经营结果确认单.pdf', versionNo: '引用', size: 0, uploadedBy: 'person-gao', uploadedAt: '2026-11-07T14:00:00+08:00', changeNote: 'Mock 经营财务确认依据。' }],
  })
  db.costOwnershipReviews.push({
    id: 's7-cost-pending-lead', projectId: 'project-1', stageId: 'project-1-preliminary', period: '2026-10',
    costItems: [{ sourceResultId: 'COST-2026-10-0042', name: '勘测外业与试验费', amountYuan: 126000, source: '成本系统引用（Mock）' }],
    ownershipNote: '该成本归属初步关联初步设计阶段，等待设总核对生产业务归属。', status: '待设总核对', leadNote: '',
    createdAt: '2026-11-08T10:00:00+08:00', updatedAt: '2026-11-08T10:00:00+08:00',
  })
  db.todos.push({ id: 's7-cost-review-todo', businessId: 's7-cost-pending-lead', assigneeId: 'person-chen', assignmentId: 'cost-review-s7-cost-pending-lead', action: '核对成本业务归属：勘测外业与试验费', routeTo: '/projects/project-1/stages/project-1-preliminary/commercial?cost=s7-cost-pending-lead', projectId: 'project-1', stageId: 'project-1-preliminary' })
  db.outsourcingRecords.push({
    id: 's7-outsourcing-demo', projectId: 'project-1', stageId: 'project-1-preliminary', disciplineId: 'geo',
    ownerId: 'person-wang', createdBy: 'person-chen', acceptanceOwnerId: 'person-zhao', name: '坝址补充测绘与控制点复核',
    scope: '完成坝址局部地形补测、控制点复核及成果文件整理。', reason: '补充施工图阶段需用的局部地形和控制点资料。', budgetYuan: 68000,
    contact: '项目外协联络人（演示）', method: '询价', customerConsent: '不适用', customerConsentEvidence: '', dueDate: '2026-12-05',
    supplierRef: '供方结果待归口复核', contractRef: 'HT-WX-DEMO-001', procurementRef: 'CG-WX-DEMO-008', procurementSource: '采购归口人工登记（演示）', procurementCheckedAt: '2026-11-08T15:00:00+08:00',
    technicalBriefing: '成果采用统一坐标系统，控制点记录应附测量依据与复核说明。', startConditions: '现场进场时间、保密要求及成果格式已交底（演示）。', progress: 68, status: '执行中', submissions: [], acceptanceNote: '', events: [
      { id: 's7-outsourcing-event-approved', actorId: 'person-sun', action: '登记归口采购结果', detail: '采购结果与合同引用待正式系统核验；仅作为演示数据。', createdAt: '2026-11-08T15:00:00+08:00' },
      { id: 's7-outsourcing-event-start', actorId: 'person-chen', action: '下达外协执行', detail: '任务书与技术交底已记录（演示）。', createdAt: '2026-11-09T09:30:00+08:00' },
    ], createdAt: '2026-11-08T15:00:00+08:00', updatedAt: '2026-11-09T09:30:00+08:00',
  })
  db.todos.push({ id: 's7-outsourcing-acceptance-todo', businessId: 's7-outsourcing-demo', assigneeId: 'person-chen', assignmentId: 'outsourcing-acceptance-s7-outsourcing-demo', action: '复核外协执行进度：坝址补充测绘与控制点复核', routeTo: '/projects/project-1/stages/project-1-preliminary/outsourcing?record=s7-outsourcing-demo', projectId: 'project-1', stageId: 'project-1-preliminary', dueDate: '2026-12-05' })
  const s8DeliveredFile = { id: 's8-delivery-receipt-v1', filename: '客户签收回执-2026-11-04.pdf', versionNo: '引用', size: 0, uploadedBy: 'person-chen', uploadedAt: '2026-11-04T16:00:00+08:00', changeNote: 'Mock 收件凭据。' }
  db.deliveryBatches.push(
    {
      id: 's8-delivery-batch-v2', projectId: 'project-1', stageId: 'project-1-preliminary', batchNo: 1,
      items: [{ id: 's8-delivery-item-v2', taskId: 's6-task-completed', submissionId: 's6-task-completed-submission-v2', productName: '泄洪洞进口段结构复核成果', productLevel: 'A', productCode: 'XSD-001', qualityResult: '质量通过', signatureRequirements: ['设计主办', '校核主办', '审查主办'] as Role[], signatureEvidence: ['person-zhao', 'person-wang', 'person-li'].map((personId, index) => ({ requirement: (['设计主办', '校核主办', '审查主办'] as Role[])[index], file: { id: `s8-sign-v2-${index}`, filename: `产品签署依据-${index + 1}.pdf`, versionNo: 'V2.0', size: 0, uploadedBy: personId, uploadedAt: '2026-11-03T12:00:00+08:00', changeNote: 'Mock 签署证据引用，不代表电子签名。' } })) }],
      recipientUnit: '清源水利工程管理中心', recipientPerson: '建设管理处收件岗', method: '电子', status: '已交付', receipt: s8DeliveredFile, receiptDate: '2026-11-04', returnNote: '',
      events: [{ id: 's8-delivery-event-v2', actorId: 'person-li', action: '确认交付', detail: '接收回执已登记，归档移交另行办理。', createdAt: '2026-11-04T16:00:00+08:00' }],
      createdBy: 'person-chen', createdAt: '2026-11-03T10:00:00+08:00', updatedAt: '2026-11-04T16:00:00+08:00',
    },
    {
      id: 's8-delivery-batch-draft', projectId: 'project-1', stageId: 'project-1-preliminary', batchNo: 2,
      items: [{ id: 's8-delivery-item-draft', taskId: 's6-task-completed', submissionId: 's6-task-completed-submission-v2', productName: '泄洪洞进口段结构复核成果（修订版）', productLevel: 'A', productCode: 'XSD-001-R1', qualityResult: '质量通过', signatureRequirements: ['设计主办', '校核主办', '审查主办'] as Role[], signatureEvidence: [] }],
      recipientUnit: '', recipientPerson: '', method: '电子', status: '草稿', returnNote: '', events: [],
      createdBy: 'person-chen', createdAt: '2026-11-10T14:00:00+08:00', updatedAt: '2026-11-10T14:00:00+08:00',
    },
  )
  db.archiveTransfers.push({
    id: 's8-archive-pending', projectId: 'project-1', stageId: 'project-1-preliminary', deliveryBatchId: 's8-delivery-batch-v2', itemIds: ['s8-delivery-item-v2'],
    status: '待档案接收', archiveNo: '', receiverId: 'person-sun', note: '已提交档案接收，正式档号尚未回填。', createdBy: 'person-chen', createdAt: '2026-11-05T09:30:00+08:00', updatedAt: '2026-11-05T09:30:00+08:00',
  })
  db.todos.push({
    id: 's8-archive-pending-todo', businessId: 's8-archive-pending', assigneeId: 'person-sun',
    assignmentId: 'archive-s8-archive-pending', action: '接收归档移交：1 件',
    routeTo: '/projects/project-1/stages/project-1-preliminary/closeout?tab=archive&archive=s8-archive-pending',
    projectId: 'project-1', stageId: 'project-1-preliminary',
  })
  db.customerVisits.push({
    id: 's8-visit-open', projectId: 'project-1', plannedDate: '2026-11-24', ownerId: 'person-chen', focus: '阶段成果适用性及后续施工配合',
    feedback: '业主希望补充坝肩施工期监测点布置说明。', assignedDisciplineId: 'hydro', assignedPersonId: 'person-chen', response: '', confirmation: '',
    status: '处理中', createdAt: '2026-11-07T10:00:00+08:00', updatedAt: '2026-11-08T15:00:00+08:00',
  })
  db.evaluationReports.push({
    id: 's8-evaluation-draft', projectId: 'project-1', authorId: 'person-chen', reviewerId: 'person-li', status: '草稿',
    reportName: '清源水库阶段设计后评价（演示）', conclusion: '', knowledgeRef: '', evidenceName: '', reviewNote: '',
    createdAt: '2026-11-10T09:00:00+08:00', updatedAt: '2026-11-10T09:00:00+08:00',
  })
  db.spatialLayers.push(
    { id: 's8-layer-project-1', projectId: 'project-1', stageId: 'project-1-preliminary', name: '枢纽工程对象', source: '项目资料手工登记（Mock）', version: 1, ownerId: 'person-tech', crs: 'WGS84', filename: '枢纽工程对象-演示.geojson', status: '已发布', errorReason: '', featureIds: ['s8-object-reservoir', 's8-object-borehole', 's8-object-field-issue'], visible: true, order: 1, opacity: 1, updatedAt: '2026-11-08T10:00:00+08:00' },
    { id: 's8-layer-unknown-crs', projectId: 'project-1', stageId: 'project-1-preliminary', name: '待核实测绘图层', source: '资料导入（Mock）', version: 1, ownerId: 'person-tech', crs: '未知', filename: '补充测绘成果.geojson', status: '拒绝发布', errorReason: '缺少受支持的 WGS84 坐标系声明，未进入空间视图。', featureIds: [], visible: false, order: 2, opacity: 1, updatedAt: '2026-11-09T11:00:00+08:00' },
  )
  db.spatialObjects.push(
    { id: 's8-object-reservoir', projectId: 'project-1', stageId: 'project-1-preliminary', layerId: 's8-layer-project-1', type: '工程范围', name: '清源水库枢纽工程范围', geometry: { type: 'Polygon', coordinates: [[[120.11, 30.21], [120.16, 30.21], [120.16, 30.25], [120.11, 30.25], [120.11, 30.21]]] }, ownerId: 'person-chen', source: '演示位置，待 S8 底图和生产坐标复核', updatedAt: '2026-11-08T10:00:00+08:00' },
    { id: 's8-object-borehole', projectId: 'project-1', stageId: 'project-1-preliminary', layerId: 's8-layer-project-1', type: '勘探点', name: '坝肩勘探孔 ZK-06', geometry: { type: 'Point', coordinates: [120.137, 30.234] }, taskId: 's6-task-geo', ownerId: 'person-wang', source: '演示位置，坐标未作测绘精度验收', updatedAt: '2026-11-08T10:00:00+08:00' },
    { id: 's8-object-field-issue', projectId: 'project-1', stageId: 'project-1-preliminary', layerId: 's8-layer-project-1', type: '现场问题', name: '溢洪道出口现场问题', geometry: { type: 'Point', coordinates: [120.146, 30.227] }, fieldIssueId: 's6-field-issue-demo', ownerId: 'person-zhao', source: '现场问题引用；演示位置待核对', updatedAt: '2026-11-08T10:00:00+08:00' },
  )
  db.systemConfigReleases.push({
    id: 's8-config-release-v1', version: 1, status: '已发布', adminIds: ['person-tech'], auditorIds: ['person-lin'], spatialMaintainerIds: ['person-tech'],
    approvalRoutes: [
      { id: 'route-close', process: '项目关闭', approverIds: ['person-li'] },
      { id: 'route-reopen', process: '项目重开', approverIds: ['person-li'] },
      { id: 'route-evaluation', process: '后评价审议', approverIds: ['person-li'] },
      { id: 'route-plan', process: '计划审批', approverIds: ['person-li'] },
      { id: 'route-quality', process: '产品质量核对', approverIds: ['person-lin'] },
    ],
    dictionaries: [{ id: 'dict-product-level', name: '产品级别', values: [{ value: 'A', label: 'A级', active: true }, { value: 'B', label: 'B级', active: true }, { value: 'C', label: 'C级', active: true }] }],
    interfaceModes: [
      { id: 'IF06', name: '交付包', mode: '归口登记', endpoint: '', status: '未接入' },
      { id: 'IF07', name: '档案接收', mode: '归口登记', endpoint: '', status: '未接入' },
      { id: 'IF10', name: '底图与空间服务', mode: '接口', endpoint: '', status: '未接入' },
      { id: 'IF11', name: '统一身份与待办', mode: '归口登记', endpoint: '', status: '未接入' },
    ],
    templateVersion: '表022-030 / 模板V1.0', publishedBy: 'person-tech', publishedAt: '2026-11-06T10:00:00+08:00', createdAt: '2026-11-06T09:30:00+08:00',
  })
  db.interfaceJobs.push(
    { id: 's8-if10-retry', interfaceId: 'IF10', businessId: 'spatial-basemap', kind: '空间服务', status: '待重试', message: '基础底图服务尚未连接；空间清单可离线查看。', attempts: 1, createdAt: '2026-11-09T08:30:00+08:00', updatedAt: '2026-11-09T08:30:00+08:00' },
    { id: 's8-if11-notification-retry', interfaceId: 'IF11', businessId: 's7-hour-batch-own', kind: '通知补发', notificationStatus: '待补发', idempotencyKey: 'MOCK-S7-HOUR-BATCH-OWN', duplicateSubmissions: 0, businessRecordCount: 1, todoCount: 1, status: '待重试', message: '工时业务批次已记录；IF11 通知失败待补发。同一幂等键的重复提交应复用这条业务记录。', attempts: 1, createdAt: '2026-11-10T11:30:00+08:00', updatedAt: '2026-11-10T11:30:00+08:00' },
  )
  db.businessAuditEvents.push(
    { id: 's8-audit-delivery', actorId: 'person-li', module: '交付', objectId: 's8-delivery-batch-v2', action: '确认交付', detail: '演示业务摘要；不含文件正文。', createdAt: '2026-11-04T16:00:00+08:00' },
    { id: 's8-audit-config', actorId: 'person-tech', module: '配置', objectId: 's8-config-release-v1', action: '发布配置版本', detail: '发布技术配置版本 V1。', createdAt: '2026-11-06T10:00:00+08:00' },
  )
  for (const stage of db.stages) {
    const plan = db.planVersions.find((item) => item.stageId === stage.id && item.status === '已发布')
    if (!plan) continue
    const project = db.projects.find((item) => item.id === stage.projectId)!
    const closed = stage.status === '已关闭'
    db.progressReports.push({
      id: `${stage.id}-progress-stage`, projectId: project.id, stageId: stage.id,
      baselineVersionId: plan.id, nodeId: null, reporterId: project.leadId,
      reportedProgress: closed ? 100 : 62,
      progressEvidence: closed
        ? '阶段成果完成，交付接收记录已核对（演示）'
        : '专业负责人依据已提交成果与当前阶段任务反馈（演示）',
      actualStart: stage.start, ...(closed ? { actualEnd: stage.end } : {}),
      forecastStart: stage.start, forecastEnd: stage.end,
      qualityStatus: closed ? '质量通过' : '未完成', status: '已核对', reviewerId: project.leadId,
      reviewNote: '阶段进度依据已核对（演示）', revision: 1,
      reportedAt: `${closed ? stage.end : '2026-11-10'}T09:30:00+08:00`,
      reviewedAt: `${closed ? stage.end : '2026-11-10'}T10:00:00+08:00`,
    })
    if (stage.id === 'project-1-preliminary') {
      db.materialFolders.push(
        { id: 'folder-biz-contract', projectId: project.id, stageId: stage.id, rootCategory: '商务', name: '合同与委托文件', parentId: null, createdAt: '2026-08-20T09:00:00+08:00' },
        { id: 'folder-biz-bidding', projectId: project.id, stageId: stage.id, rootCategory: '商务', name: '招投标与中标材料', parentId: null, createdAt: '2026-08-20T09:05:00+08:00' },
        { id: 'folder-design-base', projectId: project.id, stageId: stage.id, rootCategory: '设计', name: '基础资料与测绘', parentId: null, createdAt: '2026-08-20T09:10:00+08:00' },
        { id: 'folder-design-owner', projectId: project.id, stageId: stage.id, rootCategory: '设计', name: '业主提供资料', parentId: null, createdAt: '2026-08-20T09:15:00+08:00' },
      )
      db.surveyAssignments.push({
        id: 'survey-p1-geo',
        projectId: project.id,
        stageId: stage.id,
        sourceWorkPackageId: `${stage.id}-geo-work-package`,
        disciplineId: 'geo',
        title: '坝址及溢洪道边坡工程地质踏勘',
        plannedStart: '2026-11-05',
        plannedEnd: '2026-11-12',
        leadId: 'person-wang',
        memberIds: ['person-wang', 'person-zhao'],
        status: '已配置待踏勘',
        notifications: [
          {
            id: 'survey-notif-1',
            round: 1,
            triggerLabel: '专业负责人配置踏勘人员（第一次通知）',
            triggeredBy: 'person-wang',
            recipientIds: ['person-wang', 'person-zhao'],
            sentAt: '2026-11-03T10:15:00+08:00',
            note: '请按初步设计踏勘提纲准备钻孔复核及边坡测绘设备。',
          },
        ],
        createdAt: '2026-11-03T10:00:00+08:00',
        updatedAt: '2026-11-03T10:15:00+08:00',
      })
      for (const node of db.planNodes.filter((item) => item.planVersionId === plan.id && item.disciplineId)) {
        const hydro = node.disciplineId === 'hydro'
        db.progressReports.push({
          id: `${node.id}-progress`, projectId: project.id, stageId: stage.id,
          baselineVersionId: plan.id, nodeId: node.id,
          reporterId: hydro ? 'person-zhou' : 'person-zhao',
          reportedProgress: hydro ? 62 : 48,
          progressEvidence: hydro
            ? '溢洪道断面图完成初稿，结构计算书正在复核。'
            : '完成坝肩 6 个钻孔编录，剖面图待补充软弱夹层说明。',
          actualStart: '2026-09-10', forecastStart: '2026-09-10',
          forecastEnd: hydro ? '2026-11-12' : '2026-11-15',
          qualityStatus: '未完成', status: '已核对', reviewerId: hydro ? 'person-chen' : 'person-wang',
          reviewNote: '本专业进度和成果依据已核对。', revision: 1,
          reportedAt: '2026-11-10T09:30:00+08:00', reviewedAt: '2026-11-10T10:00:00+08:00',
        })
      }
    }
  }
  // Seed V1.2 workbench meetings & default engineering classification metadata
  const p1 = db.projects.find((item) => item.id === 'project-1')
  if (p1) {
    p1.engineeringGrade = 'Ⅲ等'
    p1.engineeringScale = '中型'
    p1.constructionNature = '除险加固'
    p1.participatingDisciplineIds = ['hydro', 'geo', 'mech', 'env']
  }
  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
  const addDaysIso = (base: string, delta: number) => {
    const d = new Date(`${base}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + delta)
    return d.toISOString().slice(0, 10)
  }
  db.workbenchMeetings.push(
    {
      id: 'meeting-demo-1',
      title: '清源水库初步设计报告院内技术审查会',
      type: '院内审会',
      projectId: 'project-1',
      stageId: 'project-1-preliminary',
      startDate: addDaysIso(todayIso, 1),
      endDate: addDaysIso(todayIso, 1),
      startTime: '09:30',
      endTime: '11:30',
      organizerId: 'person-chen',
      participantIds: ['person-chen', 'person-li', 'person-wang', 'person-zhou'],
      location: '3号楼四层会议室',
      description: '复核溢洪道泄洪能力计算、坝肩地质参数及概算投资边界。',
      relatedMaterials: '清源水库初步设计报告（初稿）、坝址地质剖面图',
      status: '已安排',
      priority: '紧急',
      createdAt: `${todayIso}T08:30:00+08:00`,
      updatedAt: `${todayIso}T08:30:00+08:00`,
    },
    {
      id: 'meeting-demo-2',
      title: '清源水库跨专业收资提资协调例会',
      type: '项目例会',
      projectId: 'project-1',
      stageId: 'project-1-preliminary',
      startDate: addDaysIso(todayIso, 3),
      endDate: addDaysIso(todayIso, 4),
      startTime: '14:00',
      endTime: '16:00',
      organizerId: 'person-chen',
      participantIds: ['person-chen', 'person-wang', 'person-zhao'],
      location: '线上会议（水利云会议室 402）',
      onlineLink: 'https://meeting.example.local/swhi-402',
      description: '对齐地质补勘成果提资节点与水工结构计算接口。',
      status: '已安排',
      priority: '普通',
      createdAt: `${todayIso}T09:00:00+08:00`,
      updatedAt: `${todayIso}T09:00:00+08:00`,
    },
  )
  return db
}
