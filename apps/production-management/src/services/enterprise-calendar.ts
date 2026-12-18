import { createRuoYiCondition, type PmCalendarItemVo } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import { MEETING_TYPES } from '@/types/dictionaries'
import type { WorkbenchMeeting } from '@/types/domain'
import type { CalendarEventItem, MeetingInput } from './workbench-calendar'
import { toIdString } from './enterprise-archiving'

export function calendarItem(item: PmCalendarItemVo): CalendarEventItem | undefined {
  const id = toIdString(item.sourceId)
  const projectId = toIdString(item.pmProjectId)
  const start = item.startTime || item.endTime
  const end = item.endTime || start
  if (!id || !start || !end) return
  const kind = item.itemType === '设计校审' ? '校审' : item.itemType
  if (kind !== '设计' && kind !== '校审' && kind !== '踏勘' && kind !== '会议' && kind !== '出差' && kind !== '设代') return
  const status = item.handleStatus
  return {
    id: [projectId, item.sourceModule, kind, id].join('/'),
    source: kind === '会议' ? 'meeting' : kind === '踏勘' ? 'survey' : 'todo',
    title: item.title || kind, projectId, projectName: item.projectName,
    startDate: start.slice(0,10), endDate: end.slice(0,10),
    startTime: start.slice(11,16), endTime: end.slice(11,16),
    status: status === '已取消' || status === '已完成' ? status : status?.endsWith('中') ? '进行中' : '待办',
    priority: item.priority === '紧急' ? '紧急' : '普通', itemType: kind,
    subtitle: item.detailSummary || item.location, meetingId: kind === '会议' ? id : undefined,
  }
}

export async function meetingDetail(event: CalendarEventItem): Promise<WorkbenchMeeting> {
  const id = event.meetingId
  if (!id) throw new Error('会议编号缺失')
  const record = await enterpriseApi.pm.meeting.details({conditions:[createRuoYiCondition('id', 'eq', id)]})
  if (!record || toIdString(record.id) !== id || toIdString(record.pmProjectId) !== event.projectId)
    throw new Error('会议与所选记录不一致。')
  const type = MEETING_TYPES.find(t => t === record.meetingType)
  if (!type) throw new Error('当前会议类型未配置，暂不能编辑。')
  const state = record.meetingStatus
  return {
    id, type, projectId: event.projectId, title: record.meetingName || event.title,
    startDate: event.startDate, endDate: event.endDate, startTime: event.startTime, endTime: event.endTime,
    organizerId: toIdString(record.organizerUserId),
    participantIds: String(record.participantUserIds || '').split(',').map(id => id.trim()).filter(Boolean),
    status: state === '已取消' || state === '已完成' || state === '进行中' ? state : '已安排',
    priority: event.priority, createdAt: record.createTime || '', updatedAt: record.updateTime || '',
    description: record.remark ?? '', location: record.location || '', relatedMaterials: record.ossId,
  }
}

export async function saveEnterpriseMeeting(form: MeetingInput, id?: string, constructionStage?: string) {
  if (!form.projectId) throw new Error('请先选择会议所属项目。')
  if (!form.title.trim() || !form.startDate || !form.endDate || !form.startTime || !form.endTime)
    throw new Error('请填写会议名称和起止时间。')
  if (form.onlineLink?.trim()) throw new Error('会议接口暂不支持单独保存线上链接，请填入备注。')
  const body = {
    pmProjectId: form.projectId, meetingName: form.title.trim(), meetingType: form.type,
    startTime: form.startDate + ' ' + form.startTime + ':00', endTime: form.endDate + ' ' + form.endTime + ':00',
    organizerUserId: form.organizerId, participantUserIds: form.participantIds.join(','), constructionStage,
    priority: form.priority, location: form.location, remark: form.description, ossId: form.relatedMaterials || undefined,
  }
  if (body.startTime >= body.endTime) throw new Error('会议结束时间必须晚于开始时间。')
  return id ? enterpriseApi.pm.meeting.update({ ...body, id }) : enterpriseApi.pm.meeting.add(body)
}

// The calendar reports event status and schedule, not assignee roles, deadlines or completion timestamps.
export function calendarQueues(items: PmCalendarItemVo[]) {
  const projects = new Map<string, string>()
  const rows = items.flatMap((item, index) => {
    const projectId = toIdString(item.pmProjectId)
    if (projectId && item.projectName) projects.set(projectId, item.projectName)
    const state = item.handleStatus
    if (state !== '待办' && state !== '已完成') return []
    const day = item.startTime?.slice(0, 10)
    const params = new URLSearchParams({ view: 'calendar' })
    if (projectId) params.set('project', projectId)
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) params.set('day', day)
    return [{
      id: [projectId, item.sourceModule, item.sourceId, index].join('/'),
      projectId,
      projectName: item.projectName || projectId || '未关联项目',
      stageName: item.constructionStage || '未提供阶段',
      title: item.title || item.itemType || '日历事项',
      role: item.itemType || '未分类',
      state,
      action: item.detailSummary || '',
      schedule: [item.startTime, item.endTime].filter(Boolean).join(' 至 '),
      deadline: '',
      handledAt: '',
      route: '/workbench?' + params.toString(),
    }]
  })
  return {
    pending: rows.filter(row => row.state === '待办'),
    handled: rows.filter(row => row.state === '已完成'),
    projects: Array.from(projects, ([id, name]) => ({ id, name })),
  }
}
