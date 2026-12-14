import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import { onTableViewportKeyDown, TableViewport } from '@swhi/system-ui/patterns/workspace'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence } from '@swhi/system-ui/motion'
import {
  ArrowDownToLine,
  ArrowLeft,
  ChevronDown,
  Plus,
  Save,
} from '@swhi/system-ui/icons'
import { useProduction } from '@/stores/production'
import { RecordMotionItem } from '@swhi/system-ui/patterns/record-motion'
import { useStandardForms } from '@/stores/standard-forms'
import type { StandardFormDefinition } from '@/mocks/standard-forms'
import type { StandardFormDraft } from '@/types/domain'
import { buildStandardFormPrintLayout } from '@/utils/standard-form-layout'
import { cn } from '@swhi/system-ui/lib/cn'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import {
  Empty,
  Loading,
  PageCanvas,
  PageHeader,
  PageLayout,
  Panel,
  PanelBody,
  SectionHeading,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { WorkspaceSearch } from '@swhi/system-ui/patterns/workspace'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { Button } from '@swhi/system-ui/ui/button'
import { Input } from '@swhi/system-ui/ui/input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { Label } from '@swhi/system-ui/ui/label'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { Alert, AlertDescription } from '@swhi/system-ui/ui/alert'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@swhi/system-ui/ui/collapsible'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@swhi/system-ui/ui/table'

const preferredForms = new Set(['020', '022', '023', '025'])

const printTableClass =
  'w-full border-collapse text-supporting [&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top [&_th]:whitespace-nowrap [&_th]:border [&_th]:border-border [&_th]:bg-muted/50 [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:align-middle [&_th]:font-medium'
const printNoteClass = 'mt-2 text-supporting leading-relaxed text-muted-foreground'
const printMetaClass = 'mt-3 grid gap-x-4 gap-y-1 text-supporting leading-relaxed text-foreground sm:grid-cols-2'
const printTitleClass = 'text-detail-title font-semibold leading-tight tracking-[-0.01em] text-foreground'

function useDefinitions() {
  const [definitions, setDefinitions] = useState<StandardFormDefinition[]>([])
  useEffect(() => {
    let current = true
    void import('@/mocks/standard-forms').then(({ standardFormDefinitions }) => {
      if (current) setDefinitions(standardFormDefinitions)
    })
    return () => {
      current = false
    }
  }, [])
  return definitions
}

function formPath(projectId: string, stageId: string, code?: string, source?: string, query?: string) {
  const path = `/projects/${projectId}/stages/${stageId}/forms${code ? `/${code}` : ''}`
  const search = new URLSearchParams()
  if (source) search.set('source', source)
  if (query) search.set('q', query)
  const suffix = search.toString()
  return suffix ? `${path}?${suffix}` : path
}

export function StandardForms() {
  const { projectId = '', stageId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const sourceId = params.get('source') ?? undefined
  const query = params.get('q') ?? ''
  const setQuery = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('q', value)
    else next.delete('q')
    return next
  }, { replace: true })
  const directoryScrollKey = `forms-directory-scroll:${params.toString()}`
  const directorySavedTop = useMemo(() => {
    try {
      return Number(sessionStorage.getItem(directoryScrollKey)) || 0
    } catch {
      return 0
    }
  }, [directoryScrollKey])
  const directoryRestored = useRef('')
  const directoryScrollReadyAt = useRef(0)
  const getDirectoryScroller = () => {
    const viewport = document.getElementById('forms-directory-viewport')
    let element: HTMLElement | null = viewport
    while (element) {
      if (element.scrollHeight > element.clientHeight + 1) return element
      element = element.parentElement
    }
    return null
  }

  useEffect(() => {
    let persistFrame = 0
    const persist = () => {
      if (directoryRestored.current !== directoryScrollKey) return
      if (performance.now() < directoryScrollReadyAt.current) return
      const scroller = getDirectoryScroller()
      const top = scroller ? scroller.scrollTop : window.scrollY
      try {
        sessionStorage.setItem(directoryScrollKey, String(top))
      } catch {
        // Storage can be unavailable in private or restricted contexts.
      }
    }
    const onScroll = () => {
      cancelAnimationFrame(persistFrame)
      persistFrame = requestAnimationFrame(persist)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('scroll', onScroll, { capture: true })
      cancelAnimationFrame(persistFrame)
    }
  }, [directoryScrollKey])

  useLayoutEffect(() => {
    directoryRestored.current = directoryScrollKey
    directoryScrollReadyAt.current = performance.now() + 320
    const timer = window.setTimeout(() => {
      const scroller = getDirectoryScroller()
      if (scroller) scroller.scrollTop = directorySavedTop
      else window.scrollTo(0, directorySavedTop)
    }, 80)
    return () => window.clearTimeout(timer)
  }, [directoryScrollKey, directorySavedTop])
  const definitions = useDefinitions()
  const production = useProduction((state) => state.data)
  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const ordered = useMemo(
    () =>
      [...definitions].sort(
        (a, b) =>
          Number(!preferredForms.has(a.code)) - Number(!preferredForms.has(b.code)) ||
          Number(a.code) - Number(b.code),
      ),
    [definitions],
  )
  const visibleForms = ordered.filter((definition) => matchesWorkspaceSearch(
    query,
    definition.code,
    `表${definition.code}`,
    definition.title,
    definition.pages.join(' '),
    ...definition.fields.map((field) => field.label),
  ))

  if (!project || !stage) {
    return (
      <PageLayout>
        <PageCanvas>
          <Empty
            title="项目阶段不可用"
            detail="请从有权项目的阶段空间重新进入标准表单目录。"
            action={<Button asChild className="h-10"><Link to="/projects">返回全部项目</Link></Button>}
          />
        </PageCanvas>
      </PageLayout>
    )
  }
  if (!definitions.length) {
    return (
      <PageLayout>
        <PageCanvas>
          <Loading />
        </PageCanvas>
      </PageLayout>
    )
  }

  return (
    <PageLayout>
      <PageHeader
        title="标准表单"
        meta={
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-supporting tabular text-muted-foreground" aria-live="polite">
            {visibleForms.length} / {ordered.length} 张表单
          </span>
        }
      />

      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <div className="w-full max-w-sm">
          <WorkspaceSearch
            id="standard-form-search"
            label="搜索标准表单"
            placeholder="搜索表号或表名"
            value={query}
            onChange={setQuery}
          />
        </div>
      </div>

      <ScrollArea as="section" className="min-h-0 flex-1" contentClassName="relative grid content-start gap-3 p-1 md:grid-cols-2 xl:grid-cols-3" viewportProps={{ id: "forms-directory-viewport", role: "region", tabIndex: 0, onKeyDown: onTableViewportKeyDown, "aria-label": "标准表单目录" }}>
        <AnimatePresence initial={false} mode="popLayout">
        {visibleForms.map((definition) => (
          <RecordMotionItem key={definition.code} className="h-full" animateLayout={visibleForms.length <= 24}>
            <Link
              to={formPath(projectId, stageId, definition.code, sourceId, query)}
              aria-label={`打开表${definition.code} ${definition.title}`}
              className="app-lift group block h-full rounded-xl border border-border/85 bg-card outline-none transition-[box-shadow,background-color] hover:bg-surface-secondary/35 focus:outline-none focus-visible:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20"
            >
              <article className="flex h-full flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <span
                    className="grid h-10 min-w-10 shrink-0 place-items-center rounded-lg border border-border bg-muted/60 px-2 font-mono text-body font-semibold tabular text-foreground"
                    aria-hidden="true"
                  >
                    {definition.code}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-2 gap-y-1.5">
                    <h2 className="w-full text-balance text-control font-semibold leading-snug break-words text-foreground group-hover:text-primary">
                      表{definition.code} · {definition.title}
                    </h2>
                    {preferredForms.has(definition.code) && (
                      <ToneBadge tone="info" className="shrink-0">
                        重点核对
                      </ToneBadge>
                    )}
                    <p className="w-full tabular text-supporting leading-relaxed text-muted-foreground">
                      {definition.pages.join(' / ')} · {definition.fields.length} 个语义区域
                    </p>
                  </div>
                </div>
              </article>
            </Link>
          </RecordMotionItem>
        ))}
        </AnimatePresence>
        {!visibleForms.length && (
          <div className="col-span-full">
            <Empty
              title="没有匹配的表单"
              detail="换一个表号或表名关键词，或清除搜索。"
              action={<Button variant="outline" size="sm" onClick={() => setQuery('')}>清除搜索</Button>}
            />
          </div>
        )}
      </ScrollArea>

    </PageLayout>
  )
}

export function StandardFormDetail() {
  const { projectId = '', stageId = '', formNo = '' } = useParams()
  const [params] = useSearchParams()
  const sourceId = params.get('source') ?? undefined
  const query = params.get('q') ?? ''
  const definitions = useDefinitions()
  const definition = definitions.find((item) => item.code === formNo)
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const openDraft = useStandardForms((state) => state.openDraft)
  const saveDraft = useStandardForms((state) => state.saveDraft)
  const recordPrint = useStandardForms((state) => state.recordPrint)
  const [reloadToken, setReloadToken] = useState(0)
  const requestKey = `${formNo}:${projectId}:${stageId}:${sourceId ?? ''}:${reloadToken}`
  const [openedDraft, setOpenedDraft] = useState<{ key: string; value: StandardFormDraft } | null>(null)
  const [loadFailure, setLoadFailure] = useState<{ key: string; error: string } | null>(null)
  const draft = openedDraft?.key === requestKey ? openedDraft.value : null
  const error = loadFailure?.key === requestKey ? loadFailure.error : ''
  const [values, setValues] = useState<Record<string, string>>({})
  const [stashedValues, setStashedValues] = useState<Record<string, string>>({})
  const [notApplicableReasons, setNotApplicableReasons] = useState<Record<string, string>>({})
  const [rows, setRows] = useState<string[][]>([])
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const isReadOnly = formNo === '022'
  const repeatedStart = formNo === '020' ? 5 : formNo === '025' ? 7 : Number.POSITIVE_INFINITY
  const repeatedEnd = formNo === '020' ? 11 : formNo === '025' ? 11 : 0
  const isFixedField = (field: StandardFormDefinition['fields'][number]) => {
    const sequence = field.id.split('-').at(-1)
    return (
      field.writingMethod.includes('固定原文') ||
      field.required.includes('固定原文') ||
      (formNo === '020' && ['01', '03'].includes(sequence ?? '')) ||
      (formNo === '023' &&
        Boolean(draft?.sourceRecordId) &&
        ['01', '03', '04', '05', '07', '08'].includes(sequence ?? '')) ||
      (formNo === '025' &&
        Boolean(draft?.sourceRecordId) &&
        ['01', '02', '03', '04', '12'].includes(sequence ?? ''))
    )
  }
  const editableFields =
    definition?.fields.filter((field) => {
      const number = Number(field.id.split('-').at(-1))
      return !isReadOnly && !(number >= repeatedStart && number <= repeatedEnd)
    }) ?? []
  const repeatedRowsLocked = draft?.repeatedRowsSource !== 'manual'

  useEffect(() => {
    if (!project || !stage || !formNo || !definition) return
    let current = true
    void openDraft(formNo, projectId, stageId, actorId, sourceId)
      .then((value) => {
        if (!current) return
        setOpenedDraft({ key: requestKey, value })
        setLoadFailure(null)
        setValues(value.values)
        setStashedValues({})
        setNotApplicableReasons(value.notApplicableReasons ?? {})
        setRows(value.repeatedRows)
      })
      .catch((cause: unknown) => {
        if (!current) return
        setLoadFailure({
          key: requestKey,
          error: cause instanceof Error ? cause.message : '标准表单草稿加载失败。',
        })
      })
    return () => {
      current = false
    }
  }, [actorId, definition, formNo, openDraft, project, projectId, requestKey, sourceId, stage, stageId])

  if (!project || !stage) {
    return (
      <PageLayout>
        <PageCanvas>
          <Empty
            title="项目阶段不可用"
            detail="请从有权项目的阶段空间重新打开标准表单。"
            action={<Button asChild className="h-10"><Link to="/projects">返回全部项目</Link></Button>}
          />
        </PageCanvas>
      </PageLayout>
    )
  }
  if (!definitions.length) {
    return (
      <PageLayout>
        <PageCanvas>
          <Loading />
        </PageCanvas>
      </PageLayout>
    )
  }
  if (!definition) {
    return (
      <PageLayout>
        <PageCanvas>
          <Empty
            title="没有这张标准表单"
            detail={`表单目录中不存在表号 ${formNo}。`}
            action={
              <Button asChild variant="outline" size="sm">
                <Link to={formPath(projectId, stageId, undefined, undefined, query)}>返回表单目录</Link>
              </Button>
            }
          />
        </PageCanvas>
      </PageLayout>
    )
  }
  if (error && !draft) {
    return (
      <PageLayout>
        <PageCanvas>
          <Empty
            title="标准表单草稿加载失败"
            detail={error}
            action={
              <Button
                variant="outline"
                size="sm"
                type="button"
                onClick={() => setReloadToken((value) => value + 1)}
              >
                重试
              </Button>
            }
          />
        </PageCanvas>
      </PageLayout>
    )
  }
  if (!draft) {
    return (
      <PageLayout>
        <PageCanvas>
          <Loading />
        </PageCanvas>
      </PageLayout>
    )
  }

  const changeField = (id: string, value: string) =>
    setValues((current) => ({ ...current, [id]: value }))
  const changeCell = (rowIndex: number, columnIndex: number, value: string) =>
    setRows((current) =>
      current.map((row, index) =>
        index === rowIndex
          ? row.map((cell, cellIndex) => (cellIndex === columnIndex ? value : cell))
          : row,
      ),
    )
  const setNotApplicable = (id: string, enabled: boolean) => {
    setNotApplicableReasons((current) => {
      const next = { ...current }
      if (enabled) next[id] = ''
      else delete next[id]
      return next
    })
    if (enabled) {
      if (values[id]) {
        setStashedValues((current) => ({ ...current, [id]: values[id] }))
      }
      changeField(id, '')
    } else if (stashedValues[id] !== undefined) {
      changeField(id, stashedValues[id])
      setStashedValues((current) => {
        const next = { ...current }
        delete next[id]
        return next
      })
    }
  }
  const hasMissingNotApplicableReason = Object.entries(notApplicableReasons).some(
    ([id, reason]) => editableFields.some((field) => field.id === id) && !reason.trim(),
  )
  const showActionError = (message: string) => {
    setActionError(message)
    notify.error(message, { description: '请补齐表单中标记为不适用的区域原因后再保存或打印。' })
    window.requestAnimationFrame(() => {
      const alert = document.getElementById('standard-form-action-error')
      alert?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      })
      alert?.focus({ preventScroll: true })
    })
  }
  const validateApplicability = () => {
    if (!hasMissingNotApplicableReason) return true
    showActionError('请为每个标记为不适用的区域填写原因，再保存或打印。')
    return false
  }
  const addRow = () => setRows((current) => [...current, Array(formNo === '020' ? 6 : 4).fill('')])
  const removeRow = (rowIndex: number) => setRows((current) => current.filter((_, index) => index !== rowIndex))

  const save = () => {
    if (!draft || isReadOnly) return
    if (!validateApplicability()) return
    setBusy(true)
    setActionError('')
    try {
      setOpenedDraft({
        key: requestKey,
        value: saveDraft(draft.id, actorId, values, rows, notApplicableReasons),
      })
      notify.success('表单草稿已保存')
    } catch (cause) {
      notify.error(messageOf(cause, '表单保存失败。'))
    } finally {
      setBusy(false)
    }
  }

  const print = () => {
    if (!draft) return
    if (!isReadOnly && !validateApplicability()) return
    setBusy(true)
    setActionError('')
    try {
      if (!isReadOnly)
        setOpenedDraft({
          key: requestKey,
          value: saveDraft(draft.id, actorId, values, rows, notApplicableReasons),
        })
      const event = recordPrint(draft.id, actorId)
      notify.info(`已生成 ${event.filename} 打印预览记录`, {
        description: '浏览器打印窗口中可选择“保存为 PDF”；不代表已签署或归档。',
      })
      window.setTimeout(() => window.print(), 80)
    } catch (cause) {
      notify.error(messageOf(cause, '打印预览生成失败。'))
    } finally {
      setBusy(false)
    }
  }

  const repeatedColumns =
    formNo === '020'
      ? ['收发日期', '文件及资料名称', '传递方式', '发件人', '收件人', '备注']
      : formNo === '025'
        ? ['产品名称', '数量', '单位（张、本）', '电子编码']
        : []
  const repeatedColumnClass =
    formNo === '020'
      ? ['min-w-[9.5rem]', 'min-w-[14rem]', 'min-w-[8.5rem]', 'min-w-[14rem]', 'min-w-[8.5rem]', 'min-w-[22rem]']
      : ['min-w-[14rem]', 'min-w-[6rem]', 'min-w-[8.5rem]', 'min-w-[12rem]']
  const repeatedColumnCount = formNo === '020' ? 6 : 4

  return (
    <PageLayout contentClassName="max-lg:pb-24">
      <PageHeader
        className="print:hidden"
        title={`表${definition.code} · ${definition.title}`}
      >
        <Button asChild variant="outline" size="sm" className="h-9">
          <Link to={formPath(projectId, stageId, undefined, sourceId, query)}>
            <ArrowLeft size={14} />
            表单目录
          </Link>
        </Button>
        {!isReadOnly && (
          <Button
            variant="outline"
            size="sm"
            className="h-9 max-lg:hidden"
            type="button"
            disabled={busy || !draft}
            onClick={save}
          >
            <Save size={14} />
            保存草稿
          </Button>
        )}
        <Button
          size="sm"
          className="h-9 max-lg:hidden"
          type="button"
          disabled={busy || !draft}
          onClick={print}
        >
          <ArrowDownToLine size={14} />
          打印 / 保存 PDF
        </Button>
      </PageHeader>

      {actionError ? (
        <Alert id="standard-form-action-error" tabIndex={-1} variant="destructive" className="shrink-0 rounded-xl bg-danger-soft py-2.5 focus:outline-none print:hidden">
          <AlertDescription className="text-control text-danger">{actionError}</AlertDescription>
        </Alert>
      ) : null}

      <ScrollArea className="min-h-0 flex-1 print:overflow-visible xl:[&>[data-orientation=vertical]]:hidden" contentClassName="grid grid-cols-1 gap-4 xl:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] print:block xl:h-full" viewportProps={{ className: "xl:overflow-y-hidden! print:overflow-visible!" }}>
        <div className="flex min-h-0 flex-col print:hidden">
          <section aria-label="表单字段编辑" className="flex min-h-0 flex-1 flex-col">
            <Panel as="div" className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="shrink-0 border-b border-border p-4">
                <SectionHeading
                  title={isReadOnly ? '固定原表结构' : '表单字段'}
                  description={
                    isReadOnly
                      ? '本表是只读产品分级及签署规则，不从示例推导适用等级。'
                      : '按来源记录自动带入可确认字段；缺少的签署、档号和日期保持空白。'
                  }
                  actions={
                    <ToneBadge tone={isReadOnly ? 'neutral' : 'brand'}>
                      {isReadOnly ? '只读规则' : draft?.id ? 'Mock 草稿' : '加载中'}
                    </ToneBadge>
                  }
                />
              </div>

              <PanelBody>
                {!isReadOnly ? (
                  <div className="grid gap-4 p-4 sm:grid-cols-2">
                    {editableFields.map((field) => {
                      const fieldValue =
                        field.id === 'FM020-12'
                          ? definition.notes
                              .filter((note) => /^(注[:：]|\d+[.．、])/.test(note))
                              .join('\n')
                          : (values[field.id] ?? '')
                      const disabled = isFixedField(field)
                      const notApplicable = Object.hasOwn(notApplicableReasons, field.id)
                      const reasonId = `${field.id}-not-applicable-reason`
                      const longText = field.valueType.includes('长文本')
                      return (
                        <div
                          className={cn('grid gap-1.5', longText && 'sm:col-span-2')}
                          key={field.id}
                        >
                          <Label
                            htmlFor={field.id}
                            className="text-control font-medium leading-snug text-foreground"
                          >
                            {field.label}
                            {field.required.startsWith('适用该表') && (
                              <span className="text-danger" aria-hidden="true">
                                {' '}
                                *
                              </span>
                            )}
                          </Label>
                          <p className="text-supporting text-muted-foreground">
                            {field.id} · 来源 {field.source}
                          </p>
                          {longText ? (
                            <Textarea
                              id={field.id}
                              rows={disabled ? 1 : 2}
                              className={cn(
                                'text-control',
                                disabled ? 'min-h-10 bg-muted/40' : 'min-h-16',
                                notApplicable && !disabled && 'bg-muted/40',
                              )}
                              disabled={!disabled && notApplicable}
                              readOnly={disabled}
                              value={fieldValue}
                              onChange={(event) => changeField(field.id, event.target.value)}
                            />
                          ) : (
                            <Input
                              id={field.id}
                              className={cn('h-10 text-control', (disabled || notApplicable) && 'bg-muted/40')}
                              disabled={!disabled && notApplicable}
                              readOnly={disabled}
                              value={fieldValue}
                              onChange={(event) => changeField(field.id, event.target.value)}
                            />
                          )}
                          <div className="flex items-center gap-2">
                            <Checkbox
                              id={`${field.id}-not-applicable`}
                              disabled={disabled}
                              checked={notApplicable}
                              onCheckedChange={(value) => setNotApplicable(field.id, value === true)}
                            />
                            <Label
                              htmlFor={`${field.id}-not-applicable`}
                              className="text-control font-normal text-foreground"
                            >
                              本区域不适用
                            </Label>
                          </div>
                          {notApplicable && (
                            <div className="grid gap-1.5">
                              <Label
                                htmlFor={reasonId}
                                className="text-control font-medium text-foreground"
                              >
                                不适用原因（必填）
                              </Label>
                              <Textarea
                                id={reasonId}
                                rows={2}
                                required
                                aria-invalid={!notApplicableReasons[field.id]?.trim()}
                                className="min-h-16 text-control"
                                value={notApplicableReasons[field.id] ?? ''}
                                onChange={(event) =>
                                  setNotApplicableReasons((current) => ({
                                    ...current,
                                    [field.id]: event.target.value,
                                  }))
                                }
                              />
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : null}

                {(formNo === '020' || formNo === '025') && (
                  <section className="border-t border-border" aria-label={formNo === '020' ? '收发登记明细' : '产品发送明细'}>
                    <div className="p-4 pb-3">
                      <SectionHeading
                        level={3}
                        title={formNo === '020' ? '收发登记明细' : '产品发送明细'}
                        description={
                          repeatedRowsLocked
                            ? '明细来自当前业务记录；请在来源材料或交付批次中修改。'
                            : '编号按本次导出顺序生成，不作为业务主键。'
                        }
                        actions={
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-9"
                            type="button"
                            disabled={repeatedRowsLocked}
                            onClick={addRow}
                          >
                            <Plus size={14} />
                            新增一行
                          </Button>
                        }
                      />
                    </div>
                    <TableViewport
                      aria-label={formNo === '020' ? '收发登记明细表' : '产品发送明细表'}
                    >
                      <Table containerProps={null} className="min-w-full">
                        <TableHeader>
                          <TableRow>
                            {repeatedColumns.map((label, columnIndex) => (
                              <TableHead key={label} className={repeatedColumnClass[columnIndex]}>
                                <span className="block text-control font-medium text-foreground">{label}</span>
                                <span className="mt-0.5 block font-mono text-supporting text-muted-foreground">
                                  {formNo === '020'
                                    ? `FM020-${String(columnIndex + 6).padStart(2, '0')}`
                                    : `FM025-${String(columnIndex + 8).padStart(2, '0')}`}
                                </span>
                              </TableHead>
                            ))}
                            <TableHead className="w-16 pr-3 text-right">
                              <span className="sr-only">操作</span>
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {rows.map((row, rowIndex) => (
                            <TableRow key={`${draft?.id}-${rowIndex}`}>
                              {Array.from({ length: repeatedColumnCount }, (_, columnIndex) => (
                                <TableCell key={columnIndex} className={cn('p-1.5', repeatedColumnClass[columnIndex])}>
                                  <Input
                                    className="h-9 text-control"
                                    disabled={repeatedRowsLocked}
                                    aria-label={`${formNo === '020' ? '收发登记' : '产品发送'}第 ${rowIndex + 1} 行 ${columnIndex + 1} 列`}
                                    value={row[columnIndex] ?? ''}
                                    onChange={(event) =>
                                      changeCell(rowIndex, columnIndex, event.target.value)
                                    }
                                  />
                                </TableCell>
                              ))}
                              <TableCell className="p-1.5 pr-3 text-right">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-9 text-danger hover:bg-danger-soft hover:text-danger"
                                  type="button"
                                  disabled={repeatedRowsLocked}
                                  aria-label={`移除第 ${rowIndex + 1} 行`}
                                  onClick={() => removeRow(rowIndex)}
                                >
                                  移除
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                      {!rows.length && (
                        <div className="p-4">
                          <Empty
                            title="没有明细"
                            detail="保存或打印前可新增行。"
                            className="min-h-[180px]"
                          />
                        </div>
                      )}
                    </TableViewport>
                  </section>
                )}

                <Collapsible className="border-t border-border">
                  <CollapsibleTrigger asChild>
                    <Button
                      variant="ghost"
                      className="group flex h-10 w-full items-center justify-between rounded-none px-4 text-control font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    >
                      查看导出与填写规则
                      <ChevronDown
                        size={15}
                        className="transition-transform group-data-[state=open]:rotate-180"
                        aria-hidden="true"
                      />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <ul className="space-y-2 px-4 pb-4">
                      {definition.fields.map((field) => (
                        <li key={field.id} className="text-supporting leading-relaxed text-muted-foreground">
                          <strong className="font-medium text-foreground">
                            {field.id} · {field.label}
                          </strong>
                          <span className="ml-1">
                            {field.writingMethod} {field.exportRule}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </CollapsibleContent>
                </Collapsible>
              </PanelBody>
            </Panel>
          </section>
        </div>

        <div className="flex min-h-0 flex-col print:block">
          <section aria-label="标准表单打印预览" className="flex min-h-0 flex-1 flex-col print:block">
            <Panel as="div" className="relative flex min-h-0 flex-1 flex-col overflow-hidden print:block print:border-0 print:shadow-none">
              <div className="relative shrink-0 border-b border-border p-4 print:hidden">
                <SectionHeading
                  title="打印预览"
                  actions={<ToneBadge tone="info">表{definition.code}</ToneBadge>}
                />
              </div>
              <PanelBody className="relative bg-surface-secondary/75 p-4 print:overflow-visible print:bg-transparent print:p-0">
                <div className="mb-4 rounded-xl bg-warning-soft px-3.5 py-2.5 text-supporting leading-relaxed text-warning">
                  <strong className="block font-semibold">Mock 草稿 · 未签署 · 未归档</strong>
                  <span className="mt-0.5 block">
                    不适用区域应列明原因；未配置的业务制度与签署规则请由归口确认。
                  </span>
                </div>
                <ScrollArea axis="horizontal" className="rounded-xl bg-card shadow-card print:overflow-visible print:bg-transparent print:shadow-none" contentClassName="p-4 sm:p-5 print:p-0" viewportProps={{ className: "print:overflow-visible!" }} data-form-code={definition.code} id="standard-form-paper">
                  <FormPrintPreview
                    definition={definition}
                    projectName={project.name}
                    projectCode={project.code}
                    stageName={stage.name}
                    values={values}
                    rows={rows}
                    notApplicableReasons={notApplicableReasons}
                  />
                </ScrollArea>
              </PanelBody>
            </Panel>
          </section>
        </div>
      </ScrollArea>

      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-end gap-2 border-t border-border bg-card/95 p-3 shadow-float backdrop-blur-sm lg:hidden print:hidden">
        {!isReadOnly && (
          <Button variant="outline" size="sm" className="h-10" type="button" disabled={busy || !draft} onClick={save}>
            <Save size={14} />
            保存草稿
          </Button>
        )}
        <Button size="sm" className="h-10" type="button" disabled={busy || !draft} onClick={print}>
          <ArrowDownToLine size={14} />
          打印 / 保存 PDF
        </Button>
      </div>

    </PageLayout>
  )
}

function FormPrintPreview({
  definition,
  projectName,
  projectCode,
  stageName,
  values,
  rows,
  notApplicableReasons,
}: {
  definition: StandardFormDefinition
  projectName: string
  projectCode: string
  stageName: string
  values: Record<string, string>
  rows: string[][]
  notApplicableReasons: Record<string, string>
}) {
  const field = (code: string) => {
    const id = `FM${definition.code}-${code.padStart(2, '0')}`
    return Object.hasOwn(notApplicableReasons, id) ? `不适用：${notApplicableReasons[id]}` : (values[id] ?? '')
  }
  const originalRows = definition.tables.flatMap((table) => table.rows)
  const notes = definition.notes.filter((note) => /^(注[:：]|\d+[.．、])/.test(note))

  if (definition.code === '022')
    return (
      <>
        <h1 className={printTitleClass}>{definition.title}</h1>
        <p className={cn(printNoteClass, 'text-muted-foreground')}>
          产品分级及签署规则 · 原表分类只读
        </p>
        <table className={cn(printTableClass, 'mt-3')}>
          <tbody>
            {originalRows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {notes.map((note, index) => (
          <p className={printNoteClass} key={index}>
            {note}
          </p>
        ))}
      </>
    )

  if (definition.code === '020') {
    const fixedRows = originalRows.length > 1 ? originalRows.length - 1 : 20
    return (
      <>
        <h1 className={printTitleClass}>{definition.title}</h1>
        <p className={cn(printNoteClass, 'text-foreground')}>（适用于顾客及协作单位）</p>
        <div className={printMetaClass}>
          <span>项目名称：{field('01') || projectName}</span>
          <span>专业：{field('02')}</span>
          <span>设计阶段：{field('03') || stageName}</span>
          <span>编号：{field('04')}</span>
        </div>
        <table className={cn(printTableClass, 'mt-3')}>
          <thead>
            <tr>
              {(
                originalRows[0] ?? [
                  '序号',
                  '收发日期',
                  '文件及资料名称',
                  '传递方式',
                  '发件人',
                  '收件人',
                  '备注',
                ]
              ).map((cell, index) => (
                <th key={index}>{cell || ' '}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.max(fixedRows, rows.length) }, (_, index) => (
              <tr key={index}>
                <td>{index < rows.length ? index + 1 : ''}</td>
                {Array.from({ length: 6 }, (_, columnIndex) => (
                  <td key={columnIndex}>{rows[index]?.[columnIndex] ?? ''}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {notes.map((note, index) => (
          <p className={printNoteClass} key={index}>
            {note}
          </p>
        ))}
      </>
    )
  }

  if (definition.code === '025') {
    const pages = Array.from({ length: Math.max(1, Math.ceil(rows.length / 12)) }, (_, pageIndex) =>
      rows.slice(pageIndex * 12, pageIndex * 12 + 12),
    )
    const hasQuantity = rows.some((row) => row[1]?.trim())
    const totalQuantity = hasQuantity ? rows.reduce((sum, row) => sum + (Number(row[1]) || 0), 0) : ''
    return (
      <>
        {pages.map((pageRows, pageIndex) => (
          <section className="mt-4 first:mt-0" key={pageIndex}>
            <h1 className={printTitleClass}>{definition.title}</h1>
            <div className={printMetaClass}>
              <span>顾客（收件）单位：{field('01')}</span>
              <span>工程编号：{field('02') || projectCode}</span>
              <span>第 {field('03')} 次发送</span>
              <span>合同编号：{field('04')}</span>
            </div>
            <table className={cn(printTableClass, 'mt-3')}>
              <thead>
                <tr>
                  {(
                    originalRows[0] ?? ['序号', '产品名称', '数量', '单位（张、本）', '电子编码']
                  ).map((cell, index) => (
                    <th key={index}>{cell || ' '}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 12 }, (_, index) => {
                  const row = pageRows[index]
                  return (
                    <tr key={index}>
                      <td>{row ? pageIndex * 12 + index + 1 : ''}</td>
                      {Array.from({ length: 4 }, (_, columnIndex) => (
                        <td key={columnIndex}>{row?.[columnIndex] ?? ''}</td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {pageIndex === pages.length - 1 && (
              <>
                <p className="mt-3 text-supporting font-medium text-foreground">
                  以上合计产品共 {totalQuantity} 张（本）
                </p>
                <div className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-supporting text-foreground">
                  <span>发送部门（章）</span>
                  <span>经办人：{field('05')}</span>
                  <span>日期：{field('06')}</span>
                </div>
                <h2 className="mt-4 text-center text-control font-semibold tracking-[0.3em] text-foreground">
                  发 送 回 执
                </h2>
                <p className="mt-2 text-supporting leading-relaxed text-foreground">
                  四川省水利水电勘测设计研究院有限公司：
                </p>
                <p className="mt-1 text-supporting leading-relaxed text-foreground">
                  你公司 {projectName} 工程合同编号 {field('04')} 的产品共 {totalQuantity} 张（本）已如数收到。
                </p>
                <p className="mt-1 text-supporting leading-relaxed text-foreground">此致</p>
                <div className="mt-2 grid gap-x-4 gap-y-1 text-supporting leading-relaxed text-foreground sm:grid-cols-2">
                  <span>顾客（收件）单位：{field('12') || field('01')}</span>
                  <span>顾客（收件）盖章：{field('13')}</span>
                  <span>收件人：{field('14')}</span>
                  <span>日期：</span>
                </div>
              </>
            )}
            {pageIndex < pages.length - 1 && (
              <small className="mt-2 block text-supporting text-muted-foreground">
                续页 {pageIndex + 1} / {pages.length}
              </small>
            )}
          </section>
        ))}
      </>
    )
  }

  if (definition.code === '023')
    return (
      <>
        <h1 className={printTitleClass}>{stageName} 工程阶段产品运行卡</h1>
        <div className={printMetaClass}>
          <span>产品级别：{field('01')}</span>
          <span>记录编号：{field('02')}</span>
          <span>项目名称：{projectName}</span>
        </div>
        <table className={cn(printTableClass, 'mt-3')}>
          <tbody>
            <tr>
              <th>产品名称</th>
              <td>{field('03')}</td>
              <th>图号或页数</th>
              <td>{field('04')}</td>
            </tr>
            <tr>
              <th>电子文件档案号</th>
              <td>{field('05')}</td>
              <th>设计（作业）人</th>
              <td>{field('06')}</td>
            </tr>
            <tr>
              <th>产品内容</th>
              <td colSpan={3}>{field('07')}</td>
            </tr>
            <tr>
              <th>校核意见</th>
              <td colSpan={3}>
                已校核：{field('08')}
                <br />
                其它较大意见：{field('09')}
                <br />
                收件时间：________　第一次收件产品质量等级：________　签名：________　出手日期：________
                <br />
                {field('10') || '签署区待核实；请依据有效签署证据填写。'}
              </td>
            </tr>
            <tr>
              <th>审查意见</th>
              <td colSpan={3}>
                {field('11')}
                <br />
                收件时间：________　质量评定：________　签名：________　出手日期：________
              </td>
            </tr>
            <tr>
              <th>审定意见</th>
              <td colSpan={3}>
                {field('12') || '不适用原因待质量归口确认'}
                <br />
                收件时间：________　质量评定：________　签名：________　出手日期：________
              </td>
            </tr>
            <tr>
              <th>批准意见</th>
              <td colSpan={3}>
                {field('13') || '不适用原因待质量归口确认'}
                <br />
                签名：____________________　出手日期：________
              </td>
            </tr>
          </tbody>
        </table>
        {notes.map((note, index) => (
          <p className={printNoteClass} key={index}>
            {note}
          </p>
        ))}
        <p className={printNoteClass}>签署栏只显示已有 Mock 字段引用，不自动推断岗位、签名或日期。</p>
      </>
    )

  const layout = buildStandardFormPrintLayout(definition, values, notApplicableReasons)
  return (
    <>
      <h1 className={printTitleClass}>{definition.title}</h1>
      <div className={printMetaClass}>
        <span>项目名称：{projectName}</span>
        <span>工程编号：{projectCode}</span>
        <span>设计阶段：{stageName}</span>
        <span>表号：{definition.code}</span>
      </div>
      {layout.tables.map((table, tableIndex) => {
        const columnCount = Math.max(1, ...table.rows.map((row) => row.length))
        return (
          <table
            className={cn(printTableClass, 'mt-3')}
            key={table.sourceElement || tableIndex}
          >
            <tbody>
              {table.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td
                      colSpan={row.length === 1 && columnCount > 1 ? columnCount : undefined}
                      key={cellIndex}
                    >
                      {cell.source}
                      {cell.entries.map((entry) => (
                        <span
                          className={cn(
                            'mt-0.5 block text-supporting',
                            entry.status === 'unsigned'
                              ? 'italic text-muted-foreground'
                              : entry.status === 'not-applicable'
                                ? 'text-warning'
                                : 'text-foreground',
                          )}
                          key={entry.id}
                        >
                          {entry.showLabel && <strong className="font-medium">{entry.label}：</strong>}
                          {entry.text || '未填写'}
                        </span>
                      ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )
      })}
      {layout.supplementalFields.length > 0 && (
        <section className="mt-4">
          <h2 className="text-control font-semibold text-foreground">补充语义字段</h2>
          <p className="mt-1 text-supporting leading-relaxed text-muted-foreground">
            原表结构中没有可唯一对应的单元格，字段值集中列示以避免遗漏。
          </p>
          <table className={cn(printTableClass, 'mt-2')}>
            <tbody>
              {layout.supplementalFields.map((entry) => (
                <tr key={entry.id}>
                  <th>{entry.label}</th>
                  <td
                    className={cn(
                      entry.status === 'unsigned'
                        ? 'italic text-muted-foreground'
                        : entry.status === 'not-applicable'
                          ? 'text-warning'
                          : '',
                    )}
                  >
                    {entry.text || '未填写'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {notes.map((note, index) => (
        <p className={printNoteClass} key={index}>
          {note}
        </p>
      ))}
    </>
  )
}
