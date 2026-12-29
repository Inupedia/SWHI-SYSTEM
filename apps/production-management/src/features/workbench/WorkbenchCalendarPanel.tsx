import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Plus } from '@swhi/system-ui/icons'
import {
  Button,
  Checkbox,
  IconButton,
  PageToolbar,
  SegmentedControl,
  ToolbarButtonGroup,
  ToolbarFilterPopover,
  ToolbarGroup,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Failure, Select } from '@swhi/system-ui/patterns'
import { usePmDataMode } from '@/adapters/data-mode'
import { classifyEnterpriseApiError, enterpriseApi } from '@/integration/enterprise-api'
import { calendarItem, meetingDetail, saveEnterpriseMeeting } from '@/services/enterprise-calendar'
import { ServiceError } from '@/services/production'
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
import type { Person, Project, Stage, WorkbenchMeeting } from '@/types/domain'
import {
  CalendarEventDetailDialog,
  CalendarMeetingEditorDialog,
  getMonthGrid,
  getWeekGrid,
  isoDate,
  ITEM_TYPES,
  parseIso,
  type MeetingFormState,
} from './WorkbenchCalendarDialogs'
import { WorkbenchCalendarGrid } from './WorkbenchCalendarGrid'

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
  const { enterpriseSessionReady: enterprise } = usePmDataMode()
  const todayIso = isoDate(new Date())
  const [calView, setCalView] = useState<'month' | 'week'>('month')
  const [anchorIso, setAnchorIso] = useState(() =>
    initialDay && /^\d{4}-\d{2}-\d{2}$/.test(initialDay) && isoDate(parseIso(initialDay)) === initialDay
      ? initialDay
      : todayIso,
  )
  const [typeFilter, setTypeFilter] = useState<'' | CalendarItemType>('')
  const [urgentOnly, setUrgentOnly] = useState(false)
  const [expandedDay, setExpandedDay] = useState<string | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventItem | null>(null)
  const [meetingDialogOpen, setMeetingDialogOpen] = useState(false)
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null)
  const [rev, setRev] = useState(0)

  const [meetingForm, setMeetingForm] = useState<MeetingFormState>({
    title: '',
    type: '院内审会',
    projectId: projectIdFilter || '',
    stageId: '',
    startDate: todayIso,
    endDate: todayIso,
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

  const anchorDate = parseIso(anchorIso)
  const projectNameById = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects])
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people])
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
      enterpriseApi.pm.workbench
        .calendar({ startDate, endDate, pmProjectId: projectIdFilter || undefined }, { signal: controller.signal })
        .then((items) => {
          if (active) {
            setEvents((items ?? []).map(calendarItem).filter((item) => item != null))
            setCalendarError(null)
          }
        })
        .catch((error) => {
          if (!active || controller.signal.aborted) return
          const classified = classifyEnterpriseApiError(error)
          setEvents([])
          setCalendarError(
            new ServiceError(classified.kind === 'forbidden' ? 'FORBIDDEN' : 'SERVICE_ERROR', classified.message),
          )
        })
        .finally(() => {
          if (inflightKey.current === queryKey) inflightKey.current = null
        })
    }, 0)
    const sequence = request
    return () => {
      active = false
      window.clearTimeout(timer)
      controller.abort()
      if (inflightKey.current === queryKey) inflightKey.current = null
      sequence.current++
    }
  }, [enterprise, startDate, endDate, projectIdFilter, rev])

  const meetings = useMemo(() => {
    void rev
    return listWorkbenchMeetings()
  }, [rev])

  const allEvents = useMemo(
    () => (enterprise ? events : buildWorkbenchCalendarEvents(pendingItems, handledItems, meetings, projectNameById)),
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
        const stage = stages.find(
          (s) => s.projectId === meetingForm.projectId && (!meetingForm.stageId || s.id === meetingForm.stageId),
        )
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
      meetingDetail(evt)
        .then((meeting) => {
          if (version === request.current) setSelectedEvent((current) => (current === evt ? { ...evt, meeting } : current))
        })
        .catch((error) => {
          if (version === request.current) notify.error(classifyEnterpriseApiError(error).message)
        })
    }
  }

  const handleCancelMeeting = async (meeting: WorkbenchMeeting) => {
    if (enterprise) {
      try {
        if (!meeting.projectId) throw new Error('缺少会议所属项目。')
        await enterpriseApi.pm.meeting.cancel({ id: meeting.id, pmProjectId: meeting.projectId })
      } catch (error) {
        notify.error(classifyEnterpriseApiError(error).message)
        return
      }
    } else {
      cancelWorkbenchMeeting(meeting.id)
    }
    setSelectedEvent(null)
    if (enterprise) onMeetingChanged?.()
    setRev((v) => v + 1)
    notify.info('会议已标记为取消并同步更新日历')
  }

  const projectStages = stages.filter((s) => s.projectId === meetingForm.projectId)
  const accessibleProjectOptions = useMemo(() => {
    const names = new Map(projects.filter((p) => p.accessible).map((p) => [p.id, p.name]))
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
  const activeFilterCount = (projectIdFilter ? 1 : 0) + (typeFilter ? 1 : 0) + (urgentOnly ? 1 : 0)

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <PageToolbar
        variant="attached"
        collapseBelow={980}
        aria-label="工作日历导航与筛选"
        start={
          <ToolbarGroup className="gap-1.5">
            <strong className="whitespace-nowrap text-control font-semibold tracking-[-0.01em] tabular text-foreground">
              {anchorDate.getFullYear()}年{anchorDate.getMonth() + 1}月
              {calView === 'week' ? `·第${Math.ceil(anchorDate.getDate() / 7)}周` : ''}
            </strong>
            <ToolbarButtonGroup aria-label="切换周期">
              <IconButton type="button" variant="outline" aria-label="上一周期" onClick={() => stepPeriod(-1)}>
                <ChevronLeft size={14} aria-hidden="true" />
              </IconButton>
              <Button type="button" variant="outline" className="px-2" onClick={() => setAnchorIso(todayIso)}>
                今天
              </Button>
              <IconButton type="button" variant="outline" aria-label="下一周期" onClick={() => stepPeriod(1)}>
                <ChevronRight size={14} aria-hidden="true" />
              </IconButton>
            </ToolbarButtonGroup>
            <SegmentedControl
              ariaLabel="日历视图"
              value={calView}
              onValueChange={(value) => (value === 'month' || value === 'week') && setCalView(value)}
              options={[
                { value: 'month', label: '月', icon: <CalendarDays size={13} aria-hidden="true" /> },
                { value: 'week', label: '周', icon: <Clock3 size={13} aria-hidden="true" /> },
              ]}
            />
          </ToolbarGroup>
        }
        end={
          <ToolbarGroup className="gap-1.5">
            <ToolbarFilterPopover
              label="筛选"
              title="筛选日历事项"
              activeCount={activeFilterCount}
              onReset={() => {
                onProjectFilterChange('')
                setTypeFilter('')
                setUrgentOnly(false)
              }}
            >
              <Select label="关联项目" value={projectIdFilter} onChange={onProjectFilterChange} options={accessibleProjectOptions} />
              <Select
                label="事项类型"
                value={typeFilter}
                onChange={(v) => setTypeFilter(v as '' | CalendarItemType)}
                options={itemTypeOptions}
              />
              <label className="flex items-center gap-2 pt-1 text-control text-foreground">
                <Checkbox checked={urgentOnly} onCheckedChange={(val) => setUrgentOnly(val === true)} />
                <span>仅看紧急事项</span>
              </label>
            </ToolbarFilterPopover>
            <Button type="button" className="gap-1 px-2.5" onClick={() => openNewMeeting()}>
              <Plus size={14} aria-hidden="true" />
              会议
            </Button>
            {viewSwitcher}
          </ToolbarGroup>
        }
      />

      {calendarError ? (
        <Failure testId="workbench-calendar-error" error={calendarError} retry={() => setRev((v) => v + 1)} />
      ) : null}

      <WorkbenchCalendarGrid
        cells={cells}
        anchorMonth={anchorDate.getMonth()}
        todayIso={todayIso}
        calView={calView}
        filteredEvents={filteredEvents}
        expandedDay={expandedDay}
        setExpandedDay={setExpandedDay}
        onOpenNewMeeting={openNewMeeting}
        onEventClick={handleEventClick}
      />

      <CalendarEventDetailDialog
        selectedEvent={selectedEvent}
        peopleById={peopleById}
        onClose={() => setSelectedEvent(null)}
        onCancelMeeting={(meeting) => void handleCancelMeeting(meeting)}
        onEditMeeting={openEditMeeting}
        onNavigateRoute={(target) => {
          setSelectedEvent(null)
          navigate(target)
        }}
      />

      <CalendarMeetingEditorDialog
        open={meetingDialogOpen}
        onOpenChange={setMeetingDialogOpen}
        editingMeetingId={editingMeetingId}
        meetingForm={meetingForm}
        setMeetingForm={setMeetingForm}
        enterprise={enterprise}
        accessibleProjectOptions={accessibleProjectOptions}
        projectStages={projectStages}
        people={people}
        onSubmit={saveMeeting}
      />
    </div>
  )
}
