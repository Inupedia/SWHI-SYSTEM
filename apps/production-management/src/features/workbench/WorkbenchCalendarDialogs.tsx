import type { FormEvent } from 'react'
import { MapPin, Users } from '@swhi/system-ui/icons'
import {
  Button,
  Checkbox,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui'
import { FormField, KeyValue, Select, Status } from '@swhi/system-ui/patterns'
import { MEETING_TYPES, type MeetingType } from '@/types/dictionaries'
import type { Person, Stage, WorkbenchMeeting } from '@/types/domain'
import type { CalendarEventItem, CalendarItemType } from '@/services/workbench-calendar'

export const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
export const ITEM_TYPES: CalendarItemType[] = [
  '设计',
  '校审',
  '踏勘',
  '出差',
  '设代',
  '会议',
  '审批',
  '协同',
]

export interface MeetingFormState {
  title: string
  type: MeetingType
  projectId: string
  stageId: string
  startDate: string
  endDate: string
  startTime: string
  endTime: string
  organizerId: string
  participantIds: string[]
  location: string
  onlineLink: string
  description: string
  relatedMaterials: string
  priority: '普通' | '紧急'
}

export function isoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseIso(str: string): Date {
  const [y, m, d] = str.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

function addDays(base: Date, delta: number): Date {
  const next = new Date(base)
  next.setDate(next.getDate() + delta)
  return next
}

function startOfWeekMonday(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  return addDays(d, diff)
}

export function getMonthGrid(anchor: Date): Date[] {
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const gridStart = startOfWeekMonday(firstOfMonth)
  return Array.from({ length: 42 }, (_, idx) => addDays(gridStart, idx))
}

export function getWeekGrid(anchor: Date): Date[] {
  const start = startOfWeekMonday(anchor)
  return Array.from({ length: 7 }, (_, idx) => addDays(start, idx))
}

export function typeBadgeClass(type: CalendarItemType, cancelled: boolean): string {
  if (cancelled) return 'bg-muted text-muted-foreground line-through'
  switch (type) {
    case '会议':
      return 'bg-primary/15 text-primary border-primary/25'
    case '校审':
      return 'bg-info-soft text-info border-info/25'
    case '踏勘':
    case '出差':
    case '设代':
      return 'bg-warning-soft text-warning border-warning/25'
    case '审批':
      return 'bg-accent text-accent-foreground border-primary/20'
    default:
      return 'bg-surface-secondary text-foreground border-border'
  }
}

export function CalendarEventDetailDialog({
  selectedEvent,
  peopleById,
  onClose,
  onCancelMeeting,
  onEditMeeting,
  onNavigateRoute,
}: {
  selectedEvent: CalendarEventItem | null
  peopleById: Map<string, string>
  onClose: () => void
  onCancelMeeting: (meeting: WorkbenchMeeting) => void
  onEditMeeting: (meeting: WorkbenchMeeting) => void
  onNavigateRoute: (route: string) => void
}) {
  return (
    <Dialog open={Boolean(selectedEvent)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-lg"
        footer={
          selectedEvent?.meeting ? (
            selectedEvent.meeting.status !== '已取消' ? (
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onCancelMeeting(selectedEvent.meeting!)}
                >
                  取消会议
                </Button>
                <Button type="button" onClick={() => onEditMeeting(selectedEvent.meeting!)}>
                  编辑会议
                </Button>
              </DialogFooter>
            ) : undefined
          ) : selectedEvent?.routeTo ? (
            <DialogFooter>
              <Button type="button" onClick={() => onNavigateRoute(selectedEvent.routeTo!)}>
                前往办理详情
              </Button>
            </DialogFooter>
          ) : undefined
        }
      >
        {selectedEvent && (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                <span>{selectedEvent.title}</span>
                <ToneBadge tone="brand">{selectedEvent.itemType}</ToneBadge>
                <Status value={selectedEvent.status} />
                {selectedEvent.priority === '紧急' && <ToneBadge tone="danger">紧急</ToneBadge>}
              </DialogTitle>
              <DialogDescription>{selectedEvent.subtitle}</DialogDescription>
            </DialogHeader>
            <dl className="grid gap-3 sm:grid-cols-2">
              <KeyValue label="日期">
                <span className="tabular">
                  {selectedEvent.startDate === selectedEvent.endDate
                    ? selectedEvent.startDate
                    : `${selectedEvent.startDate} 至 ${selectedEvent.endDate}`}
                  {selectedEvent.startTime
                    ? ` ${selectedEvent.startTime}-${selectedEvent.endTime ?? ''}`
                    : ''}
                </span>
              </KeyValue>
              <KeyValue label="关联项目">{selectedEvent.projectName ?? '院级 / 跨项目事项'}</KeyValue>
              {selectedEvent.meeting && (
                <>
                  <KeyValue label="会议类型">{selectedEvent.meeting.type}</KeyValue>
                  <KeyValue label="组织人">
                    {peopleById.get(selectedEvent.meeting.organizerId) ??
                      selectedEvent.meeting.organizerId}
                  </KeyValue>
                  <KeyValue label="地点 / 线上方式" className="sm:col-span-2">
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={13} aria-hidden="true" />
                      {selectedEvent.meeting.location || '线上会议'}
                      {selectedEvent.meeting.onlineLink
                        ? ` · ${selectedEvent.meeting.onlineLink}`
                        : ''}
                    </span>
                  </KeyValue>
                  <KeyValue label="参会人员" className="sm:col-span-2">
                    <span className="inline-flex items-center gap-1">
                      <Users size={13} aria-hidden="true" />
                      {selectedEvent.meeting.participantIds
                        .map((id) => peopleById.get(id) ?? id)
                        .join('、')}
                    </span>
                  </KeyValue>
                  {selectedEvent.meeting.description && (
                    <KeyValue label="会议议题与说明" className="sm:col-span-2">
                      {selectedEvent.meeting.description}
                    </KeyValue>
                  )}
                  {selectedEvent.meeting.relatedMaterials && (
                    <KeyValue label="相关资料" className="sm:col-span-2">
                      {selectedEvent.meeting.relatedMaterials}
                    </KeyValue>
                  )}
                </>
              )}
            </dl>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function CalendarMeetingEditorDialog({
  open,
  onOpenChange,
  editingMeetingId,
  meetingForm,
  setMeetingForm,
  enterprise,
  accessibleProjectOptions,
  projectStages,
  people,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingMeetingId: string | null
  meetingForm: MeetingFormState
  setMeetingForm: React.Dispatch<React.SetStateAction<MeetingFormState>>
  enterprise: boolean
  accessibleProjectOptions: { value: string; label: string }[]
  projectStages: Stage[]
  people: Person[]
  onSubmit: (event: FormEvent) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[85vh] sm:max-w-2xl"
        footer={
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" form="workbench-meeting-form">
              {editingMeetingId ? '保存修改' : '保存会议安排'}
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>{editingMeetingId ? '编辑会议事项' : '新建会议事项'}</DialogTitle>
          <DialogDescription className="sr-only">填写会议时间、类型与参会信息。</DialogDescription>
        </DialogHeader>
        <form id="workbench-meeting-form" className="space-y-3" onSubmit={onSubmit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="会议名称" htmlFor="meeting-title" required className="sm:col-span-2">
              <Input
                id="meeting-title"
                required
                value={meetingForm.title}
                onChange={(e) => setMeetingForm((c) => ({ ...c, title: e.target.value }))}
                placeholder="例如：清源水库初步设计技术审查会"
              />
            </FormField>
            <Select
              label="会议类型"
              width="full"
              value={meetingForm.type}
              onChange={(v) => setMeetingForm((c) => ({ ...c, type: v as MeetingType }))}
              options={MEETING_TYPES.map((v) => ({ value: v, label: v }))}
            />
            <Select
              label="优先级"
              width="full"
              value={meetingForm.priority}
              onChange={(v) => setMeetingForm((c) => ({ ...c, priority: v as '普通' | '紧急' }))}
              options={[
                { value: '普通', label: '普通' },
                { value: '紧急', label: '紧急' },
              ]}
            />
            <Select
              label="关联项目"
              width="full"
              value={meetingForm.projectId}
              onChange={(projectId) => setMeetingForm((c) => ({ ...c, projectId, stageId: '' }))}
              options={[
                { value: '', label: enterprise ? '请选择所属项目' : '不限 / 院级会议' },
                ...accessibleProjectOptions.slice(1),
              ]}
            />
            <Select
              label="关联建设阶段"
              width="full"
              value={meetingForm.stageId}
              disabled={!projectStages.length}
              onChange={(stageId) => setMeetingForm((c) => ({ ...c, stageId }))}
              options={[
                { value: '', label: projectStages.length ? '选择建设阶段' : '先选择项目' },
                ...projectStages.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
            <FormField label="开始日期" htmlFor="meeting-start-date" required>
              <DatePicker
                id="meeting-start-date"
                required
                value={meetingForm.startDate}
                onChange={(startDate) =>
                  setMeetingForm((c) => ({
                    ...c,
                    startDate,
                    endDate: c.endDate < startDate ? startDate : c.endDate,
                  }))
                }
              />
            </FormField>
            <FormField label="结束日期" htmlFor="meeting-end-date" required>
              <DatePicker
                id="meeting-end-date"
                required
                value={meetingForm.endDate}
                min={meetingForm.startDate}
                onChange={(endDate) => setMeetingForm((c) => ({ ...c, endDate }))}
              />
            </FormField>
            <FormField label="开始时间" htmlFor="meeting-start-time">
              <Input
                id="meeting-start-time"
                value={meetingForm.startTime}
                onChange={(e) => setMeetingForm((c) => ({ ...c, startTime: e.target.value }))}
                placeholder="09:30"
              />
            </FormField>
            <FormField label="结束时间" htmlFor="meeting-end-time">
              <Input
                id="meeting-end-time"
                value={meetingForm.endTime}
                onChange={(e) => setMeetingForm((c) => ({ ...c, endTime: e.target.value }))}
                placeholder="11:30"
              />
            </FormField>
            <FormField label="会议地点" htmlFor="meeting-location">
              <Input
                id="meeting-location"
                value={meetingForm.location}
                onChange={(e) => setMeetingForm((c) => ({ ...c, location: e.target.value }))}
                placeholder="例如：3号楼四层会议室"
              />
            </FormField>
            <FormField label="线上会议方式／链接" htmlFor="meeting-online">
              <Input
                id="meeting-online"
                value={meetingForm.onlineLink}
                onChange={(e) => setMeetingForm((c) => ({ ...c, onlineLink: e.target.value }))}
                placeholder="选填线上会议号或链接"
              />
            </FormField>
          </div>
          <fieldset className="space-y-1.5 rounded-md border border-border/80 bg-surface-secondary/40 p-3">
            <legend className="px-1 text-supporting font-medium text-muted-foreground">参会人员</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {people.map((person) => {
                const checked = meetingForm.participantIds.includes(person.id)
                return (
                  <label key={person.id} className="flex items-center gap-2 text-supporting text-foreground">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(val) => {
                        setMeetingForm((c) => ({
                          ...c,
                          participantIds:
                            val === true
                              ? [...new Set([...c.participantIds, person.id])]
                              : c.participantIds.filter((id) => id !== person.id),
                        }))
                      }}
                    />
                    <span className="truncate">{person.name}</span>
                  </label>
                )
              })}
            </div>
          </fieldset>
          <FormField label="说明与议题" htmlFor="meeting-desc">
            <Textarea
              id="meeting-desc"
              value={meetingForm.description}
              onChange={(e) => setMeetingForm((c) => ({ ...c, description: e.target.value }))}
              placeholder="写明会议主要议题及准备要求"
            />
          </FormField>
          <FormField label="相关资料（选填）" htmlFor="meeting-materials">
            <Input
              id="meeting-materials"
              value={meetingForm.relatedMaterials}
              onChange={(e) => setMeetingForm((c) => ({ ...c, relatedMaterials: e.target.value }))}
              placeholder="例如：初步设计报告初稿、专家审查意见表"
            />
          </FormField>
        </form>
      </DialogContent>
    </Dialog>
  )
}
