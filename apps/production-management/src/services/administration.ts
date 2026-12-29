import { mockDatabase, ServiceError } from '@/services/production'
import type {
  ApprovalRouteConfig, DictionaryConfig, MockBackupManifest, MockBackupManifestKey, Scenario, SystemConfigRelease,
} from '@/types/domain'

const now = () => new Date().toISOString()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function latestPublished() {
  return mockDatabase.systemConfigReleases.filter((item) => item.status === '已发布').sort((a, b) => b.version - a.version)[0]
}

function requireAdmin(actorId: string) {
  if (!latestPublished()?.adminIds.includes(actorId)) throw new ServiceError('FORBIDDEN', '当前演示身份没有系统技术配置权限。')
}

function requireDraft(actorId: string, versionId: string) {
  requireAdmin(actorId)
  const version = mockDatabase.systemConfigReleases.find((item) => item.id === versionId && item.status === '草稿')
  if (!version) throw new ServiceError('CONFLICT', '配置草稿已失效或不存在，请重新加载最新版本。')
  return version
}

function audit(actorId: string, objectId: string, action: string, detail: string) {
  mockDatabase.businessAuditEvents.unshift({ id: makeId('audit'), actorId, module: '配置', objectId, action, detail, createdAt: now() })
}

function newestDraft() {
  return mockDatabase.systemConfigReleases.filter((item) => item.status === '草稿').sort((a, b) => b.version - a.version)[0]
}

const backupManifestLabels: Record<MockBackupManifestKey, string> = {
  businessRecords: '项目、阶段与设计任务',
  approvalRecords: '任务提交、校审与流程记录',
  attachmentMetadata: '附件元数据（不含文件正文）',
  fileVersionHistory: '附件、计划与配置版本记录',
  permissionBindings: '人员任命与权限关系',
  templateAndConfigVersions: '表单模板与系统配置版本',
}

function captureMockBackupManifest(): MockBackupManifest {
  const published = latestPublished()
  const submittedFiles = mockDatabase.taskSubmissions.reduce((total, submission) => total + submission.files.length, 0)
  const materialFileVersions = mockDatabase.materialDocuments.reduce((total, document) => total + document.versions.length, 0)
  return {
    businessRecords: mockDatabase.projects.length + mockDatabase.stages.length + mockDatabase.tasks.length,
    approvalRecords: mockDatabase.taskSubmissions.length + mockDatabase.taskReviewOpinions.length + mockDatabase.taskWorkflowEvents.length + mockDatabase.closeouts.length + mockDatabase.archiveTransfers.length,
    attachmentMetadata: mockDatabase.taskDraftArtifacts.length + submittedFiles + mockDatabase.materialDocuments.length,
    fileVersionHistory: mockDatabase.taskSubmissions.length + submittedFiles + materialFileVersions + mockDatabase.planVersions.length + mockDatabase.systemConfigReleases.length,
    permissionBindings: mockDatabase.assignments.filter((item) => item.confirmed).length + mockDatabase.materialGrants.length + (published?.adminIds.length ?? 0) + (published?.auditorIds.length ?? 0) + (published?.spatialMaintainerIds.length ?? 0),
    templateAndConfigVersions: mockDatabase.systemConfigReleases.length + mockDatabase.standardFormDrafts.length + mockDatabase.standardFormExports.length,
  }
}

function parseCsvRows(source: string) {
  const text = source.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index += 1 }
      else if (char === '"') quoted = false
      else field += char
      continue
    }
    if (char === '"' && !field.length) quoted = true
    else if (char === ',') { row.push(field.trim()); field = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      row.push(field.trim()); field = ''
      if (row.some((value) => value)) rows.push(row)
      row = []
    } else field += char
  }
  if (quoted) throw new ServiceError('VALIDATION', '人员 CSV 包含未闭合的双引号。')
  row.push(field.trim())
  if (row.some((value) => value)) rows.push(row)
  return rows
}

export const administrationService = {
  snapshot(actorId: string) {
    const published = latestPublished()
    const authorized = Boolean(published?.adminIds.includes(actorId) || published?.auditorIds.includes(actorId))
    return authorized ? {
      releases: structuredClone(mockDatabase.systemConfigReleases),
      jobs: structuredClone(mockDatabase.interfaceJobs),
      backups: structuredClone(mockDatabase.mockBackupSnapshots),
      restoreRuns: structuredClone(mockDatabase.mockBackupRestoreRuns),
      auditEvents: structuredClone(mockDatabase.businessAuditEvents),
    } : { releases: [], jobs: [], backups: [], restoreRuns: [], auditEvents: [] }
  },

  async listAll(actorId: string, scenario: Scenario) {
    if (scenario === 'error') throw new ServiceError('SERVICE_ERROR', '配置与审计数据加载失败，请重试。')
    if (scenario === 'slow') await new Promise((resolve) => setTimeout(resolve, 700))
    if (scenario === 'forbidden') throw new ServiceError('FORBIDDEN', '当前演示场景无配置或审计访问权。')
    if (scenario === 'empty') return { releases: [], jobs: [], backups: [], restoreRuns: [], auditEvents: [] }
    return this.snapshot(actorId)
  },

  openDraft(actorId: string) {
    requireAdmin(actorId)
    const current = newestDraft()
    if (current) return structuredClone(current)
    const source = latestPublished()
    if (!source) throw new ServiceError('CONFLICT', '没有可复制的已发布系统配置基线。')
    const draft: SystemConfigRelease = {
      ...structuredClone(source), id: makeId('config'), version: Math.max(...mockDatabase.systemConfigReleases.map((item) => item.version)) + 1,
      status: '草稿', publishedBy: undefined, publishedAt: undefined, createdAt: now(),
    }
    mockDatabase.systemConfigReleases.unshift(draft)
    audit(actorId, draft.id, '创建配置草稿', `基于已发布版本 V${source.version}。`)
    return structuredClone(draft)
  },

  setApprovalRoute(actorId: string, versionId: string, route: ApprovalRouteConfig) {
    const draft = requireDraft(actorId, versionId)
    const existing = draft.approvalRoutes.find((item) => item.process === route.process)
    const clean = [...new Set(route.approverIds.filter(Boolean))]
    if (clean.some((id) => !mockDatabase.people.some((person) => person.id === id))) throw new ServiceError('VALIDATION', '审批链包含当前组织中不存在的人员。')
    if (existing) existing.approverIds = clean
    else draft.approvalRoutes.push({ ...route, approverIds: clean })
    audit(actorId, versionId, '编辑审批链草稿', route.process)
    return structuredClone(draft)
  },

  setDictionary(actorId: string, versionId: string, dictionary: DictionaryConfig) {
    const draft = requireDraft(actorId, versionId)
    if (!dictionary.name.trim() || !dictionary.values.length) throw new ServiceError('VALIDATION', '字典名称和选项不能为空。')
    const values = dictionary.values.map((item) => ({ ...item, value: item.value.trim(), label: item.label.trim() }))
    if (values.some((item) => !item.value || !item.label) || new Set(values.map((item) => item.value)).size !== values.length) throw new ServiceError('VALIDATION', '字典值必须非空、唯一，并提供显示名称。')
    const existing = draft.dictionaries.find((item) => item.id === dictionary.id)
    if (existing) Object.assign(existing, { name: dictionary.name.trim(), values })
    else draft.dictionaries.push({ ...dictionary, name: dictionary.name.trim(), values })
    audit(actorId, versionId, '编辑业务字典草稿', dictionary.name.trim())
    return structuredClone(draft)
  },

  setInterface(actorId: string, versionId: string, interfaceId: string, input: Pick<SystemConfigRelease['interfaceModes'][number], 'mode' | 'endpoint'>) {
    const draft = requireDraft(actorId, versionId)
    const item = draft.interfaceModes.find((entry) => entry.id === interfaceId)
    if (!item) throw new ServiceError('NOT_FOUND', '接口配置项不存在。')
    if (input.mode === '接口' && input.endpoint.trim() && !/^https?:\/\//i.test(input.endpoint.trim())) throw new ServiceError('VALIDATION', '接口地址应为 http 或 https URL；留空表示尚未接入。')
    Object.assign(item, { mode: input.mode, endpoint: input.endpoint.trim(), status: '未接入' as const })
    audit(actorId, versionId, '编辑接口模式草稿', `${item.id} · ${item.mode} · 未接入`)
    return structuredClone(draft)
  },

  setTemplateVersion(actorId: string, versionId: string, templateVersion: string) {
    const draft = requireDraft(actorId, versionId)
    if (!templateVersion.trim()) throw new ServiceError('VALIDATION', '请填写模板目录及版本引用。')
    draft.templateVersion = templateVersion.trim()
    audit(actorId, versionId, '更新模板版本引用', draft.templateVersion)
    return structuredClone(draft)
  },

  setAccessScopes(actorId: string, versionId: string, input: { adminIds: string[]; auditorIds: string[]; spatialMaintainerIds: string[] }) {
    const draft = requireDraft(actorId, versionId)
    const clean = {
      adminIds: [...new Set(input.adminIds)], auditorIds: [...new Set(input.auditorIds)], spatialMaintainerIds: [...new Set(input.spatialMaintainerIds)],
    }
    if (!clean.adminIds.includes(actorId) || !clean.adminIds.length || [...clean.adminIds, ...clean.auditorIds, ...clean.spatialMaintainerIds].some((id) => !mockDatabase.people.some((person) => person.id === id))) {
      throw new ServiceError('VALIDATION', '技术管理员列表必须包含当前发布人且所有权限引用人员必须存在。')
    }
    Object.assign(draft, clean)
    audit(actorId, versionId, '编辑管理权限草稿', `管理员 ${clean.adminIds.length} 人；审计 ${clean.auditorIds.length} 人；空间维护 ${clean.spatialMaintainerIds.length} 人。`)
    return structuredClone(draft)
  },

  importPeople(actorId: string, filename: string, csvText: string) {
    requireAdmin(actorId)
    if (!filename.trim() || !csvText.trim()) throw new ServiceError('VALIDATION', '请选择人员 CSV 并填写有效内容。')
    const rows = parseCsvRows(csvText)
    if (rows.length < 2) throw new ServiceError('VALIDATION', 'CSV 至少需要表头和一行人员数据。')
    const header = rows[0].map((item) => item.toLowerCase())
    const idIndex = header.indexOf('id'); const nameIndex = header.indexOf('name'); const departmentIndex = header.indexOf('department')
    if ([idIndex, nameIndex, departmentIndex].some((index) => index < 0)) throw new ServiceError('VALIDATION', '人员 CSV 表头必须包含 id,name,department 三列。')
    const people = rows.slice(1).map((values) => {
      return { id: values[idIndex], name: values[nameIndex], department: values[departmentIndex] }
    })
    if (people.some((item) => !item.id || !item.name || !item.department)) throw new ServiceError('VALIDATION', '人员 CSV 存在 ID、姓名或部门为空的行。')
    if (new Set(people.map((item) => item.id)).size !== people.length || people.some((item) => mockDatabase.people.some((person) => person.id === item.id))) throw new ServiceError('CONFLICT', '人员 CSV 存在重复 ID；未导入任何记录。')
    mockDatabase.people.push(...people)
    audit(actorId, filename, '导入演示人员目录', `${people.length} 人；数据保存在当前 Mock 运行期。`)
    return structuredClone(people)
  },

  publish(actorId: string, versionId: string) {
    const draft = requireDraft(actorId, versionId)
    if (!draft.adminIds.includes(actorId)) throw new ServiceError('FORBIDDEN', '发布人必须在当前有效技术管理员范围。')
    const errors: string[] = []
    for (const process of ['项目关闭', '项目重开', '后评价审议', '产品质量核对'] as const) {
      const route = draft.approvalRoutes.find((item) => item.process === process)
      if (!route?.approverIds.some((id) => mockDatabase.people.some((person) => person.id === id))) errors.push(`${process}审批链无人`)
    }
    if (!draft.templateVersion.trim()) errors.push('表单模板版本未配置')
    for (const dictionary of draft.dictionaries) {
      if (!dictionary.values.some((item) => item.active)) errors.push(`${dictionary.name}没有有效选项`)
      if (new Set(dictionary.values.map((item) => item.value)).size !== dictionary.values.length) errors.push(`${dictionary.name}存在重复值`)
    }
    const invalidMembers = [...draft.adminIds, ...draft.auditorIds, ...draft.spatialMaintainerIds].filter((id) => !mockDatabase.people.some((person) => person.id === id))
    if (invalidMembers.length) errors.push('授权人员引用不存在')
    if (errors.length) throw new ServiceError('VALIDATION', `配置发布检查未通过：${errors.join('；')}`)
    draft.status = '已发布'; draft.publishedBy = actorId; draft.publishedAt = now()
    audit(actorId, draft.id, '发布系统配置版本', `V${draft.version}；未连接接口仍保持未接入状态。`)
    return structuredClone(draft)
  },

  retryInterfaceJob(actorId: string, jobId: string) {
    requireAdmin(actorId)
    const job = mockDatabase.interfaceJobs.find((item) => item.id === jobId)
    if (!job || job.status !== '待重试') throw new ServiceError('CONFLICT', '接口任务不在可重试状态。')
    if (job.kind === '通知补发') {
      const businessRecordCount = mockDatabase.actualHourBatches.filter((batch) => batch.id === job.businessId).length
      const todoCount = mockDatabase.todos.filter((todo) => todo.businessId === job.businessId).length
      if (businessRecordCount !== 1 || todoCount !== 1) throw new ServiceError('CONFLICT', 'Mock 通知补发前置核对未通过：业务记录或待办数量不是 1。')
      job.attempts += 1; job.status = '已确认'; job.notificationStatus = '已补发'; job.businessRecordCount = businessRecordCount; job.todoCount = todoCount; job.updatedAt = now()
      job.message = `Mock 演练完成：IF11 通知已标记为补发；业务记录 ${businessRecordCount} 条，关联待办 ${todoCount} 项。未调用外部服务。`
      audit(actorId, job.id, '完成 Mock 通知补发', `幂等键 ${job.idempotencyKey}；业务记录 ${businessRecordCount} 条；关联待办 ${todoCount} 项。`)
      return structuredClone(job)
    }
    job.attempts += 1; job.status = '重试已提交'; job.updatedAt = now()
    job.message = 'Mock 重试已提交，等待归口确认；没有外部服务连接，不能据此声称同步成功。'
    audit(actorId, job.id, '提交 Mock 重试', `${job.interfaceId} · 第 ${job.attempts} 次`)
    return structuredClone(job)
  },

  simulateDuplicateNotificationSubmission(actorId: string, jobId: string) {
    requireAdmin(actorId)
    const job = mockDatabase.interfaceJobs.find((item) => item.id === jobId)
    if (!job || job.kind !== '通知补发' || job.notificationStatus !== '待补发' || job.status !== '待重试' || !job.idempotencyKey) {
      throw new ServiceError('CONFLICT', '当前接口任务不是可演示的通知失败样例。')
    }
    const businessRecordCount = mockDatabase.actualHourBatches.filter((batch) => batch.id === job.businessId).length
    const todoCount = mockDatabase.todos.filter((todo) => todo.businessId === job.businessId).length
    if (businessRecordCount !== 1 || todoCount !== 1) throw new ServiceError('CONFLICT', '幂等演示前置核对未通过：业务记录或待办数量不是 1。')
    job.duplicateSubmissions = (job.duplicateSubmissions ?? 0) + 1
    job.businessRecordCount = businessRecordCount; job.todoCount = todoCount; job.updatedAt = now()
    job.message = `已模拟 ${job.duplicateSubmissions} 次同幂等键重复提交；复用原业务记录 1 条，待办保持 1 项，通知仍待补发。`
    audit(actorId, job.id, '模拟同幂等键重复提交', `业务记录 ${businessRecordCount} 条；关联待办 ${todoCount} 项；通知仍待补发。`)
    return structuredClone(job)
  },

  createMockBackup(actorId: string) {
    requireAdmin(actorId)
    const snapshot = {
      id: makeId('mock-backup'), createdBy: actorId, createdAt: now(), manifest: captureMockBackupManifest(),
    }
    mockDatabase.mockBackupSnapshots.unshift(snapshot)
    audit(actorId, snapshot.id, '生成 Mock 备份清单', `记录 ${snapshot.manifest.businessRecords} 项；附件元数据 ${snapshot.manifest.attachmentMetadata} 项；不含文件正文。`)
    return structuredClone(snapshot)
  },

  restoreMockBackup(actorId: string, snapshotId: string) {
    requireAdmin(actorId)
    const snapshot = mockDatabase.mockBackupSnapshots.find((item) => item.id === snapshotId)
    if (!snapshot) throw new ServiceError('NOT_FOUND', 'Mock 快照不存在，请先生成快照清单。')
    const startedAt = now()
    const restoredManifest = structuredClone(snapshot.manifest)
    const checks = (Object.keys(backupManifestLabels) as MockBackupManifestKey[]).map((key) => ({
      key,
      label: backupManifestLabels[key],
      snapshotCount: snapshot.manifest[key],
      restoredCount: restoredManifest[key],
      status: snapshot.manifest[key] === restoredManifest[key] ? '一致' as const : '不一致' as const,
    }))
    const run = {
      id: makeId('mock-restore'), snapshotId, startedBy: actorId, startedAt, finishedAt: now(),
      environment: '隔离 Mock 演练区' as const,
      status: checks.every((item) => item.status === '一致') ? 'Mock 演练完成' as const : 'Mock 核对异常' as const,
      checks,
    }
    mockDatabase.mockBackupRestoreRuns.unshift(run)
    audit(actorId, run.id, '完成 Mock 隔离恢复演练', `快照 ${snapshotId}；${checks.filter((item) => item.status === '一致').length}/${checks.length} 项清单数量一致；未执行真实数据恢复。`)
    return structuredClone(run)
  },

  queryAudit(actorId: string, filter: { module?: string; search?: string }) {
    const current = latestPublished()
    if (!current?.auditorIds.includes(actorId) && !current?.adminIds.includes(actorId)) throw new ServiceError('FORBIDDEN', '当前身份没有配置审计查询范围。')
    const search = filter.search?.trim().toLowerCase() ?? ''
    return structuredClone(mockDatabase.businessAuditEvents.filter((event) => (!filter.module || event.module === filter.module) && (!search || `${event.objectId} ${event.action} ${event.detail}`.toLowerCase().includes(search))))
  },
}
