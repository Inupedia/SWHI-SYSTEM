import { createRuoYiCondition } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'

export type RecordData = Record<string, unknown>
export type FormValues = Record<string, string>
export type Action = {
  title: string
  fields: string[]
  run: (values: FormValues, page: number) => Promise<unknown>
  write: boolean
  child?: Section
}

function read(title: string, run: Action['run'], child?: Section, fields = ''): Action {
  return { title, run, child, fields: fields.split(' ').filter(Boolean), write: false }
}
function write(title: string, fields: string, run: Action['run']): Action {
  return { ...read(title, run, undefined, fields), write: true }
}

export function requiredId(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('缺少有效的业务记录 ID')
  return value
}
const detail = (id: string) => ({ conditions: [createRuoYiCondition('id', 'eq', requiredId(id))] })
function pageFor(id: string, pageNum: number, field = 'pmProjectId') {
  return { pageNum, pageSize: 15, conditions: [createRuoYiCondition(field, 'eq', requiredId(id))] }
}

export const sections = [
  '项目团队',
  '任命历史',
  '角色候选人',
  '专业字典',
  '工作日历',
  '会议',
  '策划树',
  '策划节点',
  '甘特计划',
  '时间调整',
  '来源目录',
  '来源材料',
  '资料总览',
  '提资工作包',
  '收资工作包',
  '提资记录',
  '收资记录',
  '待处理成果',
  '成果归档',
  '项目地图',
  '项目点位',
  '底图配置',
] as const
export type Section = (typeof sections)[number] | '踏勘记录' | '校审意见' | '成果版本' | '材料文件'

export function projectQueries(pmProjectId: string, page: number) {
  requiredId(pmProjectId)
  const pm = enterpriseApi.pm
  const scope = { pmProjectId }
  const query = pageFor(pmProjectId, page)
  return {
    项目团队: () => pm.projectSpecialty.current(scope),
    任命历史: () => pm.projectSpecialty.history(scope),
    角色候选人: () => pm.projectRoleCandidate.list(scope),
    专业字典: () => pm.specialty.list(),
    工作日历: () => pm.workbench.calendar(scope),
    会议: () => pm.meeting.page(query),
    策划树: () => pm.planNode.tree(scope),
    策划节点: () => pm.planNode.page(query),
    甘特计划: () => pm.planNode.taskGantt(scope),
    时间调整: () => pm.timeAdjustment.page(query),
    来源目录: () => pm.sourceFolder.tree(scope),
    来源材料: () => pm.sourceMaterial.page(query),
    资料总览: () => pm.documentOverview.page(query),
    提资工作包: () => pm.exchange.providePackages(scope),
    收资工作包: () => pm.exchange.collectPackages(scope),
    提资记录: () => pm.exchange.providePage(query),
    收资记录: () => pm.exchange.collectPage(query),
    待处理成果: () => pm.deliverable.pending(query),
    成果归档: () => pm.deliverable.archive(query),
    项目地图: () => pm.map.projectDetail({ projectId: pmProjectId }),
    项目点位: () => pm.map.projects({ projectId: pmProjectId }),
    底图配置: () => pm.map.basemapList(),
  }
}

function pairs(text: string, count: number) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => {
      const cells = line.split('|').map((cell) => cell.trim())
      if (cells.length !== count || cells.some((cell) => !cell))
        throw new Error('请按字段提示逐行填写，使用 | 分隔')
      return cells
    })
}

const meetingFields =
  'meetingName meetingType startTime endTime location organizerUserId participantUserIds constructionStage priority ?ossId ?remark'
const planFields = 'nodeName plannedStartDate plannedEndDate ?workContent ?remark ?ossId'
const exchangeFields =
  'provideNodeId collectNodeId provideSpecialty receiveSpecialty title content ?fileName ?ossId ?changeNote'
const mapFields = 'serviceName serviceType serviceUrl layerName coordSystem ?authToken ?remark'

export function projectActions(section: Section, pmProjectId: string): Action[] {
  const pm = enterpriseApi.pm
  requiredId(pmProjectId)
  switch (section) {
    case '项目团队':
      return [
        write('保存完整专业名单', 'items', (v) => {
          const items = pairs(v.items!, 2).map(([specialtyValue, leadUserId]) => ({
            specialtyValue,
            leadUserId,
          }))
          if (!items.length || new Set(items.map((i) => i.specialtyValue)).size !== items.length)
            throw new Error('每个专业必须指定唯一负责人')
          return pm.projectSpecialty.save({ pmProjectId, items })
        }),
      ]
    case '角色候选人':
      return [
        write('添加候选人', 'specialtyValue roleType userId ?dutyDesc ?qualificationNo ?validUntil', (v) =>
          pm.projectRoleCandidate.save({ ...v, pmProjectId }),
        ),
      ]
    case '工作日历':
      return [
        read(
          '按日期查询',
          (v) => pm.workbench.calendar({ ...v, pmProjectId }),
          undefined,
          'startDate endDate',
        ),
      ]
    case '会议':
      return [write('新增会议', meetingFields, (v) => pm.meeting.add({ ...v, pmProjectId }))]
    case '策划树':
    case '策划节点':
      return [
        write('新增策划节点', planFields + ' nodeUsage ?parentId', (v) =>
          pm.planNode.add({ ...v, pmProjectId }),
        ),
        write('保存工作包', planFields + ' parentId specialtyValues taskType ?resultRequirement', (v) =>
          pm.planNode.package({ ...v, pmProjectId }),
        ),
        write('保存设计子任务', planFields + ' parentId ?resultRequirement', (v) =>
          pm.planNode.task({ ...v, pmProjectId }),
        ),
      ]
    case '来源目录':
      return [
        write('新增目录', 'folderName folderCategory ?parentId', (v) =>
          pm.sourceFolder.add({ ...v, pmProjectId }),
        ),
      ]
    case '提资记录':
      return [
        write('保存提资草稿', exchangeFields, (v) => pm.exchange.provideSaveDraft({ ...v, pmProjectId })),
      ]
    case '成果归档':
      return [
        read(
          '查询批次',
          (v) => pm.deliverable.batchDetails({ pmProjectId, batchNo: v.batchNo }),
          undefined,
          'batchNo',
        ),
      ]
    case '底图配置':
      return [
        write('检测底图服务', mapFields, (v) => pm.map.basemapTest({ ...v, serviceName: v.serviceName })),
        write('保存底图服务', mapFields, (v) => pm.map.basemapSave({ ...v, serviceName: v.serviceName })),
        write('恢复全局默认底图', '', () => pm.map.basemapResetDefault()),
      ]
    default:
      return []
  }
}

// These two array fields are integer[] in the exported contract, without int64 metadata.
// Reject values that cannot be encoded losslessly. Scalar business IDs always remain strings.
export function integerList(input: string) {
  return input.split(/[,，]/).map((text) => {
    const value = text.trim()
    if (!/^[1-9]\d*$/.test(value) || BigInt(value) > BigInt(Number.MAX_SAFE_INTEGER))
      throw new Error('接口要求整数数组，当前 ID 无法无损传输，请确认后端长整型数组约定')
    return parseInt(value, 10)
  })
}

export function recordActions(section: Section, pmProjectId: string, row: RecordData): Action[] {
  requiredId(pmProjectId)
  if (row.pmProjectId != null && row.pmProjectId !== pmProjectId) return []
  if (typeof row.id !== 'string' || !row.id.trim()) return []
  const id = row.id
  const pm = enterpriseApi.pm
  const scope = { pmProjectId, id }
  switch (section) {
    case '角色候选人':
      return [write('移除候选人', '', () => pm.projectRoleCandidate.delete(scope))]
    case '会议':
      return [
        read('会议详情', () => pm.meeting.details(detail(id))),
        write('编辑会议', meetingFields, (v) => pm.meeting.update({ ...v, ...scope })),
        write('取消会议', '', () => pm.meeting.cancel(scope)),
      ]
    case '策划树':
      // A tree also contains milestones and groups. Only expose field work on identified survey packages.
      if (
        ![row.taskType, row.nodeUsage, row.nodeType].some(
          (value) => value === '踏勘' || value === '踏勘工作包',
        )
      )
        return []
      return [
        read('踏勘记录', (_, page) => pm.surveyRecord.page(pageFor(id, page, 'planNodeId')), '踏勘记录'),
        read(
          '踏勘通知记录',
          (v) => pm.surveyAssignee.notifyLogs({ planNodeId: id, specialtyValue: v.specialtyValue }),
          undefined,
          'specialtyValue',
        ),
        write('指定踏勘人员并首次通知', 'specialtyValue userIds', (v) =>
          pm.surveyAssignee.save({
            planNodeId: id,
            specialtyValue: v.specialtyValue,
            userIds: integerList(v.userIds!),
          }),
        ),
        write('再次通知踏勘人员', 'specialtyValue', (v) =>
          pm.surveyAssignee.notify({ planNodeId: id, specialtyValue: v.specialtyValue }),
        ),
        write(
          '填写踏勘记录',
          'specialtyValue surveyTime location content ?ossId ?latitude ?longitude',
          (v) => {
            const latitude = v.latitude ? Number(v.latitude) : undefined
            const longitude = v.longitude ? Number(v.longitude) : undefined
            if (
              (latitude === undefined) !== (longitude === undefined) ||
              (latitude !== undefined &&
                longitude !== undefined &&
                (!Number.isFinite(latitude) ||
                  !Number.isFinite(longitude) ||
                  Math.abs(latitude) > 90 ||
                  Math.abs(longitude) > 180))
            )
              throw new Error('请同时填写有效的经度和纬度')
            return pm.surveyRecord.add({ ...v, planNodeId: id, latitude, longitude })
          },
        ),
      ]
    case '策划节点':
      if (!['TIME_CONTROL', 'SUMMARY', 'MILESTONE'].includes(String(row.nodeUsage)))
        return [read('节点详情', () => pm.planNode.details(detail(id)))]
      return [
        read('节点详情', () => pm.planNode.details(detail(id))),
        write('修改节点', planFields + ' nodeUsage ?parentId', (v) => pm.planNode.update({ ...v, ...scope })),
        write('删除节点', '', () => pm.planNode.delete(detail(id))),
        write('提出时间调整', 'proposedStartDate proposedEndDate reason impactDesc', (v) =>
          pm.timeAdjustment.submit({ ...v, planNodeId: id }),
        ),
      ]
    case '甘特计划':
      if (
        !['设计子任务', '子任务', '设计任务'].includes(String(row.nodeType)) &&
        row.stageConfigured !== true &&
        !(Array.isArray(row.stages) && row.stages.length)
      )
        return []
      return [
        read('校审记录', (_, page) => pm.taskReview.page(pageFor(id, page, 'taskNodeId')), '校审意见'),
        write('指定设计、校核和审查人', 'designUserId checkUserId reviewUserId', (v) =>
          pm.planNode.taskAssignees({ ...v, taskNodeId: id }),
        ),
        write('办理设计任务', 'action reviewStage ?opinion', (v) =>
          pm.planNode.taskHandle({ ...v, taskNodeId: id }),
        ),
        write('保存阶段计划', 'stages', (v) =>
          pm.planNode.taskStagePlansSave({
            taskNodeId: id,
            stages: pairs(v.stages!, 4).map(
              ([stageType, assigneeUserId, plannedStartDate, plannedEndDate]) => {
                if (!plannedStartDate || !plannedEndDate || plannedStartDate > plannedEndDate)
                  throw new Error('阶段计划日期无效')
                return { stageType, assigneeUserId, plannedStartDate, plannedEndDate }
              },
            ),
          }),
        ),
      ]
    case '校审意见':
      return [
        read('意见详情', () => pm.taskReview.details(detail(id))),
        write('回复整改意见', 'reply', (v) => pm.taskReview.reply({ id, reply: v.reply })),
      ]
    case '时间调整':
      return [
        write('处理时间调整', 'action handleRemark', (v) => pm.timeAdjustment.handle({ ...v, id })),
        write('确认时间调整', '?handleRemark', (v) => pm.timeAdjustment.confirm({ ...v, id })),
      ]
    case '来源目录':
      return [
        write('修改目录', 'folderName folderCategory ?parentId', (v) =>
          pm.sourceFolder.update({ ...v, ...scope }),
        ),
        write('删除空目录', '', () => pm.sourceFolder.delete(scope)),
        write(
          '登记来源材料',
          'materialName materialType ownerUserId receiveDate files ?materialCode ?sourceOrg ?sourceDocNo ?businessUsage ?fileFormat ?remark',
          (v) =>
            pm.sourceMaterial.register({
              ...v,
              pmProjectId,
              folderId: id,
              folderCategory: typeof row.folderCategory === 'string' ? row.folderCategory : undefined,
              files: pairs(v.files!, 2).map(([fileName, ossId]) => ({ fileName, ossId })),
            }),
        ),
      ]
    case '来源材料':
      return [
        read('材料详情', () => pm.sourceMaterial.details(detail(id))),
        read('材料文件', async () => (await pm.sourceMaterial.details(detail(id)))?.files ?? [], '材料文件'),
        write('删除来源材料', '', () => pm.sourceMaterial.delete(detail(id))),
      ]
    case '材料文件':
      return [write('上传新版本', 'ossId changeNote', (v) => pm.sourceMaterial.version({ ...v, fileId: id }))]
    case '提资工作包':
      return [
        write(
          '保存提资草稿',
          'collectNodeId provideSpecialty receiveSpecialty title content ?fileName ?ossId',
          (v) => pm.exchange.provideSaveDraft({ ...v, pmProjectId, provideNodeId: id }),
        ),
      ]
    case '提资记录':
    case '收资记录': {
      const actions = [read('交接详情', () => pm.exchange.details(scope))]
      if (section === '提资记录')
        actions.push(
          write('正式发送提资', exchangeFields, (v) => pm.exchange.provideSend({ ...v, ...scope })),
        )
      else if (typeof row.currentVersionNo === 'number' && Number.isSafeInteger(row.currentVersionNo)) {
        const versionNo = row.currentVersionNo
        for (const action of ['签收', '退回'])
          actions.push(
            write(action + '第 ' + versionNo + ' 版', action === '退回' ? 'opinion' : '?opinion', (v) =>
              pm.exchange.collectSign({ action, opinion: v.opinion, versionNo, handoverId: id }),
            ),
          )
      }
      return actions
    }
    case '待处理成果':
    case '成果归档':
      return [
        read('成果版本', () => pm.deliverable.versions(scope), '成果版本'),
        write('修订成果版本', 'deliverableName planNodeId specialtyValue ossId', (v) =>
          pm.deliverable.version({ ...v, ...scope }),
        ),
      ]
    case '成果版本': {
      const deliverableId = row.deliverableId
      if (typeof deliverableId !== 'string' || !deliverableId) return []
      return [
        read('打印版本信息', () => pm.deliverable.print({ pmProjectId, id: deliverableId, versionId: id })),
        write('交付此版本', '?remark', (v) =>
          pm.deliverable.deliver({ pmProjectId, versionIds: integerList(id), remark: v.remark }),
        ),
        write('归档此版本', '?remark', (v) =>
          pm.deliverable.archiveAction({ pmProjectId, versionIds: integerList(id), remark: v.remark }),
        ),
      ]
    }
    default:
      return []
  }
}
