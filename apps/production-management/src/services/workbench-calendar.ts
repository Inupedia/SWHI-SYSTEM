import { mockDatabase, ServiceError } from './production'
import type { WorkbenchMeeting } from '../types/domain'
import type { MeetingType } from '../types/dictionaries'

export interface CalendarSourceTodo {
  id: string
  projectId?: string
  projectName: string
  stageName?: string
  role: string
  title: string
  action: string
  state: string
  deadline: string
  handledAt?: string
  route: string
}

export type CalendarItemStatus = '待办' | '进行中' | '已完成' | '已取消'
export type CalendarItemPriority = '普通' | '紧急'
export type CalendarItemType = '设计' | '校审' | '踏勘' | '出差' | '设代' | '会议' | '审批' | '协同'

export interface CalendarEventItem {
  id: string
  source: 'todo' | 'meeting' | 'survey'
  title: string
  startDate: string
  endDate: string
  startTime?: string
  endTime?: string
  /** Orthogonal dimension 1: processing status */
  status: CalendarItemStatus
  /** Orthogonal dimension 2: priority */
  priority: CalendarItemPriority
  /** Orthogonal dimension 3: business item type */
  itemType: CalendarItemType
  projectId?: string
  projectName?: string
  stageId?: string
  routeTo?: string
  meetingId?: string
  meeting?: WorkbenchMeeting
  subtitle?: string
}

let meetingSeq = 0
function makeMeetingId() {
  return `meeting-${Date.now().toString(36)}-${(++meetingSeq).toString(36)}`
}

function nowIso() {
  return new Date().toISOString()
}

export function listWorkbenchMeetings(): WorkbenchMeeting[] {
  return structuredClone(mockDatabase.workbenchMeetings)
}

export interface MeetingInput {
  title: string
  type: MeetingType
  projectId?: string
  stageId?: string
  startDate: string
  endDate: string
  startTime?: string
  endTime?: string
  organizerId: string
  participantIds: string[]
  location: string
  onlineLink?: string
  description: string
  relatedMaterials?: string
  priority?: '普通' | '紧急'
}

export function createWorkbenchMeeting(input: MeetingInput, actorId: string): WorkbenchMeeting {
  if (!input.title.trim()) throw new ServiceError('VALIDATION', '请填写会议名称。')
  if (!input.startDate || !input.endDate || input.startDate > input.endDate) {
    throw new ServiceError('VALIDATION', '会议开始与结束日期不完整或顺序不正确。')
  }
  if (!input.location.trim() && !input.onlineLink?.trim()) {
    throw new ServiceError('VALIDATION', '请填写会议地点或线上会议方式。')
  }
  const timestamp = nowIso()
  const meeting: WorkbenchMeeting = {
    id: makeMeetingId(),
    title: input.title.trim(),
    type: input.type,
    projectId: input.projectId || undefined,
    stageId: input.stageId || undefined,
    startDate: input.startDate,
    endDate: input.endDate,
    startTime: input.startTime || '09:30',
    endTime: input.endTime || '11:30',
    organizerId: input.organizerId || actorId,
    participantIds: [...new Set(input.participantIds.length ? input.participantIds : [actorId])],
    location: input.location.trim(),
    onlineLink: input.onlineLink?.trim() || undefined,
    description: input.description.trim(),
    relatedMaterials: input.relatedMaterials?.trim() || undefined,
    status: '已安排',
    priority: input.priority ?? '普通',
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  mockDatabase.workbenchMeetings.unshift(meeting)
  return structuredClone(meeting)
}

export function updateWorkbenchMeeting(
  meetingId: string,
  patch: Partial<MeetingInput> & { status?: WorkbenchMeeting['status'] },
): WorkbenchMeeting {
  const existing = mockDatabase.workbenchMeetings.find((item) => item.id === meetingId)
  if (!existing) throw new ServiceError('NOT_FOUND', '未找到对应会议记录。')
  if (patch.startDate && patch.endDate && patch.startDate > patch.endDate) {
    throw new ServiceError('VALIDATION', '会议结束日期不能早于开始日期。')
  }
  Object.assign(existing, {
    ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
    ...(patch.type !== undefined ? { type: patch.type } : {}),
    ...(patch.projectId !== undefined ? { projectId: patch.projectId || undefined } : {}),
    ...(patch.stageId !== undefined ? { stageId: patch.stageId || undefined } : {}),
    ...(patch.startDate !== undefined ? { startDate: patch.startDate } : {}),
    ...(patch.endDate !== undefined ? { endDate: patch.endDate } : {}),
    ...(patch.startTime !== undefined ? { startTime: patch.startTime } : {}),
    ...(patch.endTime !== undefined ? { endTime: patch.endTime } : {}),
    ...(patch.organizerId !== undefined ? { organizerId: patch.organizerId } : {}),
    ...(patch.participantIds !== undefined ? { participantIds: [...new Set(patch.participantIds)] } : {}),
    ...(patch.location !== undefined ? { location: patch.location.trim() } : {}),
    ...(patch.onlineLink !== undefined ? { onlineLink: patch.onlineLink.trim() || undefined } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
    ...(patch.relatedMaterials !== undefined ? { relatedMaterials: patch.relatedMaterials.trim() || undefined } : {}),
    ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    updatedAt: nowIso(),
  })
  return structuredClone(existing)
}

export function cancelWorkbenchMeeting(meetingId: string): WorkbenchMeeting {
  return updateWorkbenchMeeting(meetingId, { status: '已取消' })
}

function classifyTodoItemType(item: CalendarSourceTodo): CalendarItemType {
  const text = `${item.role} ${item.title} ${item.action} ${item.state}`
  if (text.includes('校核') || text.includes('审查') || text.includes('校审')) return '校审'
  if (text.includes('踏勘')) return '踏勘'
  if (text.includes('出差')) return '出差'
  if (text.includes('现场') || text.includes('设代')) return '设代'
  if (text.includes('提资') || text.includes('收资') || text.includes('协同')) return '协同'
  if (text.includes('审批') || text.includes('立项') || text.includes('评审')) return '审批'
  return '设计'
}

export function buildWorkbenchCalendarEvents(
  pendingItems: CalendarSourceTodo[],
  handledItems: CalendarSourceTodo[],
  meetings: WorkbenchMeeting[],
  projectNameById: Map<string, string>,
): CalendarEventItem[] {
  const events: CalendarEventItem[] = []
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())

  const pushTodo = (item: CalendarSourceTodo, status: CalendarItemStatus) => {
    const rawDate = (item.deadline || item.handledAt || todayStr).slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return
    const isUrgent = Boolean(item.deadline && item.deadline.slice(0, 10) < todayStr && status === '待办')
    events.push({
      id: `cal-todo-${item.id}`,
      source: 'todo',
      title: item.title,
      startDate: rawDate,
      endDate: rawDate,
      status,
      priority: isUrgent ? '紧急' : '普通',
      itemType: classifyTodoItemType(item),
      projectId: item.projectId,
      projectName: item.projectName || (item.projectId ? projectNameById.get(item.projectId) : undefined),
      routeTo: item.route,
      subtitle: `${item.role} · ${item.action}`,
    })
  }

  for (const item of pendingItems) pushTodo(item, '待办')
  for (const item of handledItems.slice(0, 20)) pushTodo(item, '已完成')

  for (const meeting of meetings) {
    events.push({
      id: `cal-meeting-${meeting.id}`,
      source: 'meeting',
      title: meeting.title,
      startDate: meeting.startDate,
      endDate: meeting.endDate,
      startTime: meeting.startTime,
      endTime: meeting.endTime,
      status:
        meeting.status === '已取消'
          ? '已取消'
          : meeting.status === '已完成'
            ? '已完成'
            : meeting.status === '进行中'
              ? '进行中'
              : '待办',
      priority: meeting.priority ?? '普通',
      itemType: '会议',
      projectId: meeting.projectId,
      projectName: meeting.projectId ? projectNameById.get(meeting.projectId) : undefined,
      stageId: meeting.stageId,
      meeting,
      subtitle: `${meeting.type} · ${meeting.location || '线上会议'}`,
    })
  }

  for (const survey of mockDatabase.surveyAssignments) {
    const start = survey.plannedStart || todayStr
    const end = survey.plannedEnd || start
    events.push({
      id: `cal-survey-${survey.id}`,
      source: 'survey',
      title: survey.title,
      startDate: start,
      endDate: end,
      status: survey.status === '已提交记录' ? '已完成' : survey.status === '踏勘中' ? '进行中' : '待办',
      priority: '普通',
      itemType: '踏勘',
      projectId: survey.projectId,
      projectName: projectNameById.get(survey.projectId),
      stageId: survey.stageId,
      routeTo: `/projects/${survey.projectId}/stages/${survey.stageId}/field-service?tab=survey`,
      subtitle: `外业踏勘 · ${survey.status}`,
    })
  }

  return events
}
