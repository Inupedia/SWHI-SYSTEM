import { useEffect, useId, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import { CircleHelp, Plus } from '@swhi/system-ui/icons'
import {
  Button,
  ContentSurface,
  DatePicker,
  IconButton,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SelectControl,
  Textarea,
} from '@swhi/system-ui'
import { FormField, SectionHeading } from '@swhi/system-ui/patterns'
import { today } from '@/app/utils'
import type { Project, Stage, Task, WorkCategory } from '@/types/domain'

export const WORK_CATEGORIES: WorkCategory[] = ['设计', '校核', '审查', '外业', '协调', '其他']

export type HourEntryFieldError = {
  field: 'task' | 'date' | 'hours' | 'content'
  message: string
}

export function PersonalHourFormCard({
  accessibleProjects,
  stages,
  assignedTasks,
  projectId,
  stageId,
  taskId,
  workDate,
  workCategory,
  hours,
  content,
  draftEditId,
  entryError,
  onChangeProject,
  onChangeStage,
  onChangeTask,
  onChangeWorkDate,
  onChangeCategory,
  onChangeHours,
  onChangeContent,
  onClearError,
  onCancelDraftEdit,
  onSubmit,
}: {
  accessibleProjects: Project[]
  stages: Stage[]
  assignedTasks: Task[]
  projectId: string
  stageId: string
  taskId: string
  workDate: string
  workCategory: WorkCategory
  hours: string
  content: string
  draftEditId: string
  entryError: HourEntryFieldError | null
  onChangeProject: (id: string) => void
  onChangeStage: (id: string) => void
  onChangeTask: (id: string) => void
  onChangeWorkDate: (date: string) => void
  onChangeCategory: (category: WorkCategory) => void
  onChangeHours: (hours: string) => void
  onChangeContent: (content: string) => void
  onClearError: (field: HourEntryFieldError['field']) => void
  onCancelDraftEdit: () => void
  onSubmit: (event: FormEvent) => void
}) {
  const [chainMode, setChainMode] = useState<'hover' | 'pinned' | null>(null)
  const chainTitleId = useId()
  const chainCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const chainOpenedByHover = useRef(false)

  const cancelChainClose = () => {
    if (chainCloseTimer.current !== null) {
      clearTimeout(chainCloseTimer.current)
      chainCloseTimer.current = null
    }
  }

  const openChainOnHover = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return
    cancelChainClose()
    if (chainMode !== null) return
    chainOpenedByHover.current = true
    setChainMode('hover')
  }

  const closeChainOnHover = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse' || chainMode !== 'hover') return
    cancelChainClose()
    chainCloseTimer.current = setTimeout(() => {
      chainCloseTimer.current = null
      setChainMode((mode) => (mode === 'hover' ? null : mode))
    }, 150)
  }

  const changeChainOpen = (open: boolean) => {
    cancelChainClose()
    if (open) chainOpenedByHover.current = false
    setChainMode(open ? 'pinned' : null)
  }

  useEffect(
    () => () => {
      if (chainCloseTimer.current !== null) clearTimeout(chainCloseTimer.current)
    },
    [],
  )

  return (
    <ContentSurface variant="card" className="xl:sticky xl:top-5">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
        <SectionHeading title="新增实际工时" />
        <Popover open={chainMode !== null} onOpenChange={changeChainOpen}>
          <PopoverTrigger asChild>
            <IconButton
              type="button"
              variant="ghost"
              size="xs"
              className="shrink-0 text-muted-foreground"
              aria-label="查看工时审批链"
              onPointerEnter={openChainOnHover}
              onPointerLeave={closeChainOnHover}
              onClick={(event) => {
                if (chainMode !== 'hover') return
                event.preventDefault()
                changeChainOpen(true)
              }}
            >
              <CircleHelp size={16} aria-hidden="true" />
            </IconButton>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            sideOffset={8}
            className="w-80 p-4"
            aria-labelledby={chainTitleId}
            onPointerEnter={openChainOnHover}
            onPointerLeave={closeChainOnHover}
            onOpenAutoFocus={(event) => {
              if (chainOpenedByHover.current) event.preventDefault()
            }}
            onCloseAutoFocus={(event) => {
              if (chainOpenedByHover.current) event.preventDefault()
            }}
          >
            <p id={chainTitleId} className="text-control font-semibold text-foreground">
              工时审批链
            </p>
            <ol className="mt-3 space-y-3">
              {[
                ['填报人保存并提交', '提交批次按项目阶段、专业和负责人自动拆批。'],
                ['专业负责人核对', '本人不得核对自己的工时；退回后整批修改并重新核对。'],
                ['生产管理正式审批', '审批通过后计入正式统计；已审批更正走同一审批链。'],
              ].map(([title, description], index) => (
                <li className="flex gap-2.5" key={title}>
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold tabular text-accent-foreground">
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-control font-medium text-foreground">
                      {title}
                    </strong>
                    <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                      {description}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </PopoverContent>
        </Popover>
      </div>

      <form id="hour-entry-form" onSubmit={onSubmit} noValidate>
        <div className="grid gap-3.5 p-4 *:min-w-0 sm:grid-cols-2">
          <FormField label="项目" required>
            <SelectControl
              label="项目"
              value={projectId}
              onChange={onChangeProject}
              options={accessibleProjects.map((item) => ({ value: item.id, label: item.name }))}
            />
          </FormField>
          <FormField label="项目阶段" required>
            <SelectControl
              label="项目阶段"
              value={stageId}
              onChange={onChangeStage}
              options={stages.map((item) => ({ value: item.id, label: item.name }))}
              disabled={!stages.length}
            />
          </FormField>
          <FormField
            label="任务"
            required
            error={entryError?.field === 'task' ? entryError.message : undefined}
          >
            <SelectControl
              label="本人任命任务"
              value={taskId}
              onChange={(value) => {
                onChangeTask(value)
                onClearError('task')
              }}
              options={[
                { value: '', label: '选择本人任命的任务' },
                ...assignedTasks.map((item) => ({ value: item.id, label: item.title })),
              ]}
              disabled={!assignedTasks.length}
            />
          </FormField>
          <FormField
            label="工作日期"
            htmlFor="hour-entry-date"
            required
            error={entryError?.field === 'date' ? entryError.message : undefined}
          >
            <DatePicker
              id="hour-entry-date"
              value={workDate}
              max={today()}
              onChange={(value) => {
                onChangeWorkDate(value)
                onClearError('date')
              }}
              required
            />
          </FormField>
          <FormField label="工作类别" required>
            <SelectControl
              label="工作类别"
              value={workCategory}
              onChange={(value) => onChangeCategory(value as WorkCategory)}
              options={WORK_CATEGORIES.map((value) => ({ value, label: value }))}
            />
          </FormField>
          <FormField
            label="实际小时"
            htmlFor="hour-entry-hours"
            required
            error={entryError?.field === 'hours' ? entryError.message : undefined}
          >
            <Input
              id="hour-entry-hours"
              aria-invalid={entryError?.field === 'hours' || undefined}
              type="number"
              min="0.01"
              max="24"
              step="0.01"
              value={hours}
              onChange={(event) => {
                onChangeHours(event.target.value)
                onClearError('hours')
              }}
              className="tabular"
              required
            />
          </FormField>
          <FormField
            label="实际工作内容"
            htmlFor="hour-entry-content"
            required
            className="sm:col-span-2"
            error={entryError?.field === 'content' ? entryError.message : undefined}
          >
            <Textarea
              id="hour-entry-content"
              aria-invalid={entryError?.field === 'content' || undefined}
              rows={3}
              maxLength={2000}
              value={content}
              onChange={(event) => {
                onChangeContent(event.target.value)
                onClearError('content')
              }}
              placeholder="描述当天实际完成的工作与对应成果"
              className="min-h-24 text-control"
              required
            />
          </FormField>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/80 bg-surface-secondary/45 px-4 py-2.5 print:hidden">
          <span className="text-supporting text-muted-foreground">
            单日跨项目不超过 24 小时
          </span>
          <div className="ml-auto flex items-center gap-2">
            {draftEditId ? (
              <Button type="button" variant="outline" size="sm" onClick={onCancelDraftEdit}>
                取消编辑
              </Button>
            ) : null}
            <Button type="submit" size="sm">
              <Plus size={14} aria-hidden="true" />
              {draftEditId ? '保存草稿修改' : '保存工时草稿'}
            </Button>
          </div>
        </div>
      </form>
    </ContentSurface>
  )
}
