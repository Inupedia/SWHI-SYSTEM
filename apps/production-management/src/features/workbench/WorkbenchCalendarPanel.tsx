import { enterpriseApi, classifyEnterpriseApiError } from '@/integration/enterprise-api'
import { useSystemHostStatus } from '@/integration/host-status'
import { calendarItem, meetingDetail, saveEnterpriseMeeting } from '@/services/enterprise-calendar'
import { useEffect, useRef, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  Plus,
  Users,
} from '@swhi/system-ui/icons'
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
  IconButton,
  Input,
  PageToolbar,
  ScrollArea,
  SegmentedControl,
  SelectControl,
  Textarea,
  ToneBadge,
  ToolbarButtonGroup,
  ToolbarFilterPopover,
  ToolbarGroup,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty, Failure, FormField, KeyValue, Select, Status } from '@swhi/system-ui/patterns'
import { ServiceError } from '@/services/production'
import { MEETING_TYPES, type MeetingType } from '@/types/dictionaries'
import type { Person, Project, Stage, WorkbenchMeeting } from '@/types/domain'
import {
  buildWorkbenchCalendarEvents,
  cancelWorkbenchMeeting,
  createWorkbenchMeeting,
  listWorkbenchMeetings,
  updateWorkbenchMeeting,
  type CalendarEventItem,
  type CalendarItemType,
  type CalendarSourceTodo,
} from '@/services/workbench-calendar'

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const ITEM_TYPES: CalendarItemType[] = ['设计', '校审', '踏勘', '出差', '设代', '会议', '审批', '协同']

function isoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function parseIso(str: string): Date {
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

function getMonthGrid(anchor: Date): Date[] {
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const gridStart = startOfWeekMonday(firstOfMonth)
  return Array.from({ length: 42 }, (_, idx) => addDays(gridStart, idx))
}

function getWeekGrid(anchor: Date): Date[] {
  const start = startOfWeekMonday(anchor)
  return Array.from({ length: 7 }, (_, idx) => addDays(start, idx))
}

function typeBadgeClass(type: CalendarItemType, cancelled: boolean): string {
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

export function WorkbenchCalendarPanel({
  pendingItems,
  handledItems,
  projects,
  stages,
  people,
  actorId,
  projectIdFilter,
  onProjectFilterChange,
  viewSwitcher,
  onMeetingChanged,
  initialDay,
  calendarProjects,
}: {
  onMeetingChanged?: () => void
  initialDay?: string | null
  calendarProjects?: { id: string; name: string }[]
  pendingItems: CalendarSourceTodo[]
  handledItems: CalendarSourceTodo[]
  projects: Project[]
  stages: Stage[]
  people: Person[]
  actorId: string
  projectIdFilter: string
  onProjectFilterChange: (projectId: string) => void
  viewSwitcher?: ReactNode
}) {
  const navigate = useNavigate()
  const today = new Date()
  const todayIso = isoDate(today)
  const [calView, setCalView] = useState<'month' | 'week'>('month')
  const [anchorIso, setAnchorIso] = useState(() =>
    initialDay && /^\d{4}-\d{2}-\d{2}$/.test(initialDay) && isoDate(parseIso(initialDay)) === initialDay
      ? initialDay : todayIso,
  )
  const [typeFilter, setTypeFilter] = useState<'' | CalendarItemType>('')
  const [urgentOnly, setUrgentOnly] = useState(false)
  const [expandedDay, setExpandedDay] = useState<string | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventItem | null>(null)
  const [meetingDialogOpen, setMeetingDialogOpen] = useState(false)
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null)
  const [rev, setRev] = useState(0)

  const [meetingForm, setMeetingForm] = useState({
    title: '',
    type: '院内审会' as MeetingType,
    projectId: projectIdFilter || '',
    stageId: '',
    startDate: todayIso,
    endDate: todayIso,
    startTime: '09:30',
    endTime: '11:30',
    organizerId: actorId,
    participantIds: [actorId] as string[],
    location: '',
    onlineLink: '',
    description: '',
    relatedMaterials: '',
    priority: '普通' as '普通' | '紧急',
  })

  const anchorDate = parseIso(anchorIso)
  const projectNameById = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects])
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people])
  const enterprise = useSystemHostStatus(s => s.hosted && s.businessAuth === 'authenticated')
  const [events, setEvents] = useState<CalendarEventItem[]>([])
  const [calendarError, setCalendarError] = useState<ServiceError | null>(null)
  const cells = calView === 'month' ? getMonthGrid(anchorDate) : getWeekGrid(anchorDate)
  const startDate = isoDate(cells[0]!)
  const endDate = isoDate(cells[cells.length - 1]!)
  const request = useRef(0)
  const inflightKey = useRef<string | null>(null)
  useEffect(() => {
    if (!enterprise) {
      setCalendarError(null)
      return
    }
    const queryKey = `${startDate}:${endDate}:${projectIdFilter}:${rev}`
    if (inflightKey.current === queryKey) return
    inflightKey.current = queryKey
    const controller = new AbortController()
    let active = true
    setCalendarError(null)
    const timer = window.setTimeout(() => {
      if (!active) return
      enterpriseApi.pm.workbench.calendar(
        { startDate, endDate, pmProjectId: projectIdFilter || undefined },
        { signal: controller.signal },
      )
        .then(items => {
          if (active) {
            setEvents((items ?? []).map(calendarItem).filter(item => item != null))
            setCalendarError(null)
          }
        })
        .catch(error => {
          if (!active || controller.signal.aborted) return
          const classified = classifyEnterpriseApiError(error)
          setEvents([])
          setCalendarError(
            new ServiceError(classified.kind === 'forbidden' ? 'FORBIDDEN' : 'SERVICE_ERROR', classified.message),
          )
          notify.error(classified.message)
        })
        .finally(() => {
          if (inflightKey.current === queryKey) {
            inflightKey.current = null
          }
        })
    }, 0)
    const sequence = request
    return () => {
      active = false
      window.clearTimeout(timer)
      controller.abort()
      if (inflightKey.current === queryKey) {
        inflightKey.current = null
      }
      sequence.current++
    }
  }, [enterprise, startDate, endDate, projectIdFilter, rev])
  const meetings = useMemo(() => {
    void rev
    return listWorkbenchMeetings()
  }, [rev])

  const allEvents = useMemo(
    () => enterprise ? events : buildWorkbenchCalendarEvents(pendingItems, handledItems, meetings, projectNameById),
    [enterprise, events, pendingItems, handledItems, meetings, projectNameById],
  )

  const filteredEvents = useMemo(
    () =>
      allEvents.filter((evt) => {
        if (projectIdFilter && evt.projectId !== projectIdFilter) return false
        if (typeFilter && evt.itemType !== typeFilter) return false
        if (urgentOnly && evt.priority !== '紧急') return false
        return true
      }),
    [allEvents, projectIdFilter, typeFilter, urgentOnly],
  )

  const stepPeriod = (delta: -1 | 1) => {
    const next = new Date(anchorDate)
    if (calView === 'month') next.setMonth(next.getMonth() + delta)
    else next.setDate(next.getDate() + delta * 7)
    setAnchorIso(isoDate(next))
  }

  const openNewMeeting = (presetDate?: string) => {
    setEditingMeetingId(null)
    const d = presetDate || todayIso
    setMeetingForm({
      title: '',
      type: '院内审会',
      projectId: projectIdFilter || projects[0]?.id || '',
      stageId: '',
      startDate: d,
      endDate: d,
      startTime: '09:30',
      endTime: '11:30',
      organizerId: actorId,
      participantIds: [actorId],
      location: '',
      onlineLink: '',
      description: '',
      relatedMaterials: '',
      priority: '普通',
    })
    setMeetingDialogOpen(true)
  }

  const openEditMeeting = (meeting: WorkbenchMeeting) => {
    setEditingMeetingId(meeting.id)
    setMeetingForm({
      title: meeting.title,
      type: meeting.type,
      projectId: meeting.projectId ?? '',
      stageId: meeting.stageId ?? '',
      startDate: meeting.startDate,
      endDate: meeting.endDate,
      startTime: meeting.startTime ?? '09:30',
      endTime: meeting.endTime ?? '11:30',
      organizerId: meeting.organizerId,
      participantIds: meeting.participantIds,
      location: meeting.location,
      onlineLink: meeting.onlineLink ?? '',
      description: meeting.description,
      relatedMaterials: meeting.relatedMaterials ?? '',
      priority: meeting.priority ?? '普通',
    })
    setSelectedEvent(null)
    setMeetingDialogOpen(true)
  }

  const saving = useRef(false)
  const saveMeeting = async (event: FormEvent) => {
    event.preventDefault()
    if (saving.current) return
    saving.current = true
    try {
      if (enterprise) {
        const stage = stages.find(s => s.projectId === meetingForm.projectId && (!meetingForm.stageId || s.id === meetingForm.stageId))
        await saveEnterpriseMeeting(meetingForm, editingMeetingId ?? undefined, stage?.name)
        notify.success('会议事项已同步至工作日历')
      } else if (editingMeetingId) {
        updateWorkbenchMeeting(editingMeetingId, meetingForm)
        notify.success('会议事项已更新并同步至工作日历')
      } else {
        createWorkbenchMeeting(meetingForm, actorId)
        notify.success('会议事项已创建并同步至工作日历')
      }
      setMeetingDialogOpen(false)
      if (enterprise) onMeetingChanged?.()
      setRev((v) => v + 1)
    } catch (error) {
      notify.error(messageOf(error, '保存会议失败'))
    } finally {
      saving.current = false
    }
  }

  const handleEventClick = (evt: CalendarEventItem) => {
    if (evt.source === 'todo' && evt.routeTo) {
      navigate(evt.routeTo)
      return
    }
    const version = ++request.current
    setSelectedEvent(evt)
    if (enterprise && evt.meetingId) {
      meetingDetail(evt).then(meeting => {
        if (version === request.current) setSelectedEvent(current => current === evt ? {...evt, meeting} : current)
      }).catch(error => { if (version === request.current) notify.error(classifyEnterpriseApiError(error).message) })
    }
  }

  const projectStages = stages.filter((s) => s.projectId === meetingForm.projectId)
  const accessibleProjectOptions = useMemo(() => {
    const names = new Map(projects.filter(p => p.accessible).map(p => [p.id, p.name]))
    if (enterprise) {
      for (const project of calendarProjects ?? []) names.set(project.id, project.name)
      for (const event of events) {
        if (event.projectId && event.projectName) names.set(event.projectId, event.projectName)
      }
    }
    return [{ value: '', label: '全部项目' }, ...Array.from(names, ([value, label]) => ({ value, label }))]
  }, [projects, enterprise, calendarProjects, events])
  const itemTypeOptions = useMemo(
    () => [{ value: '', label: '全部类型' }, ...ITEM_TYPES.map((t) => ({ value: t, label: t }))],
    [],
  )
  const popoverFilterCount = (projectIdFilter ? 1 : 0) + (typeFilter ? 1 : 0)
  const resetCalendarFilters = () => {
    onProjectFilterChange('')
    setTypeFilter('')
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Row 1: Unified Card Header (Period Navigation + Workbench View Switcher) */}
      <PageToolbar
        variant="attached"
        aria-label="工作日历导航"
        start={
          <ToolbarGroup className="gap-2.5">
            <strong className="whitespace-nowrap text-section-title font-semibold tracking-[-0.01em] tabular text-foreground">
              {anchorDate.getFullYear()} 年 {anchorDate.getMonth() + 1} 月
              {calView === 'week' ? ` · 第 ${Math.ceil(anchorDate.getDate() / 7)} 周` : ''}
            </strong>
            <ToolbarButtonGroup aria-label="切换周期">
              <IconButton type="button" variant="outline" aria-label="上一周期" onClick={() => stepPeriod(-1)}>
                <ChevronLeft size={14} aria-hidden="true" />
              </IconButton>
              <Button
                type="button"
                variant="outline"
                className="px-2.5"
                onClick={() => setAnchorIso(todayIso)}
              >
                今天
              </Button>
              <IconButton type="button" variant="outline" aria-label="下一周期" onClick={() => stepPeriod(1)}>
                <ChevronRight size={14} aria-hidden="true" />
              </IconButton>
            </ToolbarButtonGroup>
          </ToolbarGroup>
        }
        end={viewSwitcher}
      />

      {/* Row 2: Single-Row Calendar Control Strip (View Mode + Progressive Filters + Primary CTA) */}
      <PageToolbar
        variant="attached"
        density="compact"
        collapseBelow={860}
        aria-label="日历筛选与操作"
        className="bg-surface-secondary/35 py-2"
        start={
          <SegmentedControl
            ariaLabel="日历视图"
            value={calView}
            onValueChange={(value) => {
              if (value === 'month' || value === 'week') setCalView(value)
            }}
            options={[
              { value: 'month', label: '月', icon: <CalendarDays size={14} aria-hidden="true" /> },
              { value: 'week', label: '周', icon: <Clock3 size={14} aria-hidden="true" /> },
            ]}
          />
        }
        end={({ isCompact }) => (
          <ToolbarGroup>
            {!isCompact ? (
              <>
                <SelectControl
                  label="按项目筛选"
                  width="compact"
                  value={projectIdFilter}
                  onChange={onProjectFilterChange}
                  options={accessibleProjectOptions}
                />
                <SelectControl
                  label="事项类型"
                  width="narrow"
                  value={typeFilter}
                  onChange={(v) => setTypeFilter(v as '' | CalendarItemType)}
                  options={itemTypeOptions}
                />
              </>
            ) : (
              <ToolbarFilterPopover
                label="筛选"
                title="筛选日历事项"
                activeCount={popoverFilterCount}
                onReset={resetCalendarFilters}
              >
                <Select
                  label="关联项目"
                  value={projectIdFilter}
                  onChange={onProjectFilterChange}
                  options={accessibleProjectOptions}
                />
                <Select
                  label="事项类型"
                  value={typeFilter}
                  onChange={(v) => setTypeFilter(v as '' | CalendarItemType)}
                  options={itemTypeOptions}
                />
              </ToolbarFilterPopover>
            )}
            <Button
              type="button"
              variant="outline"
              aria-pressed={urgentOnly}
              className={cn(
                'gap-1.5',
                urgentOnly && 'border-danger/35 bg-danger-soft text-danger hover:bg-danger/15 hover:text-danger',
              )}
              onClick={() => setUrgentOnly((v) => !v)}
            >
              <i
                className={cn('inline-block size-1.5 rounded-full', urgentOnly ? 'bg-danger' : 'bg-danger/60')}
                aria-hidden="true"
              />
              仅看紧急
            </Button>
            <Button type="button" className="gap-1" onClick={() => openNewMeeting()}>
              <Plus size={14} aria-hidden="true" />
              安排会议
            </Button>
          </ToolbarGroup>
        )}
      />

      {/* Calendar Grid */}
      {calendarError ? (
        <div className="shrink-0 border-b border-border/80 px-3 py-2" data-testid="workbench-calendar-error">
          <Failure error={calendarError} retry={() => setRev((v) => v + 1)} />
        </div>
      ) : null}
      <ScrollArea className="min-h-0 flex-1" contentClassName="p-3">
        <div className="grid grid-cols-7 gap-1 pb-1.5 text-center text-supporting font-medium text-muted-foreground">
          {WEEKDAYS.map((day) => (
            <div key={day}>{day}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const key = isoDate(cell)
            const inMonth = cell.getMonth() === anchorDate.getMonth()
            const isToday = key === todayIso
            const dayEvents = filteredEvents.filter((evt) => evt.startDate <= key && evt.endDate >= key)
            const isExpanded = expandedDay === key
            const visibleLimit = calView === 'week' ? 8 : isExpanded ? 12 : 3
            const hiddenCount = Math.max(0, dayEvents.length - visibleLimit)
            return (
              <div
                key={key}
                className={cn(
                  'flex flex-col rounded-xl border p-1.5 transition-colors',
                  calView === 'week' ? 'min-h-[16rem]' : 'min-h-[6.25rem]',
                  isToday ? 'border-primary/50 bg-accent/25' : 'border-border/75 bg-card',
                  !inMonth && calView === 'month' && 'opacity-55 bg-muted/20',
                )}
              >
                <div className="mb-1 flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      'inline-grid size-6 place-items-center rounded-full text-supporting tabular',
                      isToday ? 'bg-primary font-semibold text-primary-foreground' : 'text-foreground',
                    )}
                  >
                    {cell.getDate()}
                  </span>
                  <button
                    type="button"
                    data-ui-surface="custom-trigger"
                    aria-label={`在 ${key} 新增会议`}
                    title="安排会议"
                    onClick={() => openNewMeeting(key)}
                    className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 [div:hover>&]:opacity-100"
                  >
                    <Plus size={12} />
                  </button>
                </div>
                <div className="space-y-1">
                  {dayEvents.slice(0, visibleLimit).map((evt) => {
                    const isSpan = evt.startDate !== evt.endDate
                    const isStart = evt.startDate === key
                    return (
                      <button
                        key={`${evt.id}-${key}`}
                        type="button"
                        data-ui-surface="custom-trigger"
                        onClick={() => handleEventClick(evt)}
                        className={cn(
                          'flex w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-left text-caption leading-snug transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          typeBadgeClass(evt.itemType, evt.status === '已取消'),
                          isSpan && !isStart && 'border-l-0 rounded-l-none opacity-90',
                        )}
                        title={`${evt.itemType} · ${evt.status}${evt.priority === '紧急' ? ' · 紧急' : ''} · ${evt.title}`}
                      >
                        {evt.priority === '紧急' && (
                          <span className="size-1.5 shrink-0 rounded-full bg-danger" aria-label="紧急" />
                        )}
                        <span className="shrink-0 font-medium">[{evt.itemType}]</span>
                        <span className="min-w-0 flex-1 truncate">{evt.title}</span>
                      </button>
                    )
                  })}
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      data-ui-surface="custom-trigger"
                      onClick={() => setExpandedDay(isExpanded ? null : key)}
                      className="w-full rounded px-1 py-0.5 text-left text-caption font-medium text-primary hover:bg-accent/50"
                    >
                      +{hiddenCount} 项，展开查看
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        {!filteredEvents.length && (
          <div className="mt-4">
            <Empty title="当前筛选下暂无日历事项" detail="清除筛选条件或点击「安排会议」新增日程。" className="min-h-[140px]" />
          </div>
        )}
      </ScrollArea>

      {/* Quiet Legend & Count Footer */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border/80 bg-card px-4 py-2 text-supporting text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1" aria-label="日历图例">
          <span className="inline-flex items-center gap-1.5"><i className="inline-block size-2 rounded-full bg-primary" aria-hidden="true" />会议</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block size-2 rounded-full bg-info" aria-hidden="true" />校审</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block size-2 rounded-full bg-warning" aria-hidden="true" />外业</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block size-2 rounded-full bg-danger" aria-hidden="true" />紧急</span>
        </div>
        <span className="whitespace-nowrap tabular">共 {filteredEvents.length} 项</span>
      </div>

      {/* Event / Meeting Detail Dialog */}
      <Dialog open={Boolean(selectedEvent)} onOpenChange={(open) => { if (!open) setSelectedEvent(null) }}>
        <DialogContent
          className="sm:max-w-lg"
          footer={
            selectedEvent?.meeting ? (
              selectedEvent.meeting.status !== '已取消' ? (
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={async () => {
                      const meeting = selectedEvent.meeting!
                      if (enterprise) {
                        try {
                          if (!meeting.projectId) throw new Error('缺少会议所属项目。')
                          await enterpriseApi.pm.meeting.cancel({ id: meeting.id, pmProjectId: meeting.projectId })
                        } catch (error) {
                          notify.error(classifyEnterpriseApiError(error).message)
                          return
                        }
                      } else cancelWorkbenchMeeting(meeting.id)
                      setSelectedEvent(null)
                      if (enterprise) onMeetingChanged?.()
                      setRev((v) => v + 1)
                      notify.info('会议已标记为取消并同步更新日历')
                    }}
                  >
                    取消会议
                  </Button>
                  <Button type="button" onClick={() => openEditMeeting(selectedEvent.meeting!)}>
                    编辑会议
                  </Button>
                </DialogFooter>
              ) : undefined
            ) : selectedEvent?.routeTo ? (
              <DialogFooter>
                <Button
                  type="button"
                  onClick={() => {
                    const target = selectedEvent.routeTo!
                    setSelectedEvent(null)
                    navigate(target)
                  }}
                >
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
                    {selectedEvent.startTime ? ` ${selectedEvent.startTime}-${selectedEvent.endTime ?? ''}` : ''}
                  </span>
                </KeyValue>
                <KeyValue label="关联项目">{selectedEvent.projectName ?? '院级 / 跨项目事项'}</KeyValue>
                {selectedEvent.meeting && (
                  <>
                    <KeyValue label="会议类型">{selectedEvent.meeting.type}</KeyValue>
                    <KeyValue label="组织人">{peopleById.get(selectedEvent.meeting.organizerId) ?? selectedEvent.meeting.organizerId}</KeyValue>
                    <KeyValue label="地点 / 线上方式" className="sm:col-span-2">
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={13} aria-hidden="true" />
                        {selectedEvent.meeting.location || '线上会议'}
                        {selectedEvent.meeting.onlineLink ? ` · ${selectedEvent.meeting.onlineLink}` : ''}
                      </span>
                    </KeyValue>
                    <KeyValue label="参会人员" className="sm:col-span-2">
                      <span className="inline-flex items-center gap-1">
                        <Users size={13} aria-hidden="true" />
                        {selectedEvent.meeting.participantIds.map((id) => peopleById.get(id) ?? id).join('、')}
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

      {/* Create / Edit Meeting Dialog */}
      <Dialog open={meetingDialogOpen} onOpenChange={setMeetingDialogOpen}>
        <DialogContent
          className="max-h-[85vh] sm:max-w-2xl"
          footer={
            <DialogFooter>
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
          <form id="workbench-meeting-form" className="space-y-3" onSubmit={saveMeeting}>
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
            <fieldset className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-3">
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
    </div>
  )
}
