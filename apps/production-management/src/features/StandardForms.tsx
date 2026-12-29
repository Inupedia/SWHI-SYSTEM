import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence } from '@swhi/system-ui/motion'
import {
  AppPage,
  Button,
  PageHeader,
  PageToolbar,
  Panel,
  ScrollArea,
  SearchInput,
  ToneBadge,
} from '@swhi/system-ui'
import {
  Empty,
  Loading,
  RecordMotionItem,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useProduction } from '@/stores/production'
import { formPath, preferredForms, useStandardFormDefinitions } from './standard-forms/shared'

export { StandardFormDetail } from './standard-forms/StandardFormDetailView'

export function StandardForms() {
  const { projectId = '', stageId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const sourceId = params.get('source') ?? undefined
  const query = params.get('q') ?? ''
  const setQuery = (value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set('q', value)
        else next.delete('q')
        return next
      },
      { replace: true },
    )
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

  const definitions = useStandardFormDefinitions()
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
  const visibleForms = ordered.filter((definition) =>
    matchesWorkspaceSearch(
      query,
      definition.code,
      `表${definition.code}`,
      definition.title,
      definition.pages.join(' '),
      ...definition.fields.map((field) => field.label),
    ),
  )

  if (!project || !stage) {
    return (
      <AppPage layout="viewport">
        <Panel className="p-4">
          <Empty
            title="项目阶段不可用"
            detail="请从有权项目的阶段空间重新进入标准表单目录。"
            action={
              <Button asChild>
                <Link to="/projects">返回全部项目</Link>
              </Button>
            }
          />
        </Panel>
      </AppPage>
    )
  }
  if (!definitions.length) {
    return (
      <AppPage layout="viewport">
        <Panel className="p-4">
          <Loading />
        </Panel>
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="标准表单"
        meta={
          <ToneBadge tone="neutral">
            {visibleForms.length} / {ordered.length} 张表单
          </ToneBadge>
        }
      />

      <PageToolbar
        variant="standalone"
        search={
          <SearchInput
            id="standard-form-search"
            aria-label="搜索标准表单"
            placeholder="搜索表号或表名"
            value={query}
            onValueChange={setQuery}
          />
        }
      />

      <ScrollArea
        as="section"
        className="min-h-0 flex-1"
        contentClassName="relative grid content-start gap-3 p-1 md:grid-cols-2 xl:grid-cols-3"
        viewportProps={{
          id: 'forms-directory-viewport',
          role: 'region',
          tabIndex: 0,
          onKeyDown: onTableViewportKeyDown,
          "aria-label": "标准表单目录",
        }}
      >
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
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery('')}>
                  清除搜索
                </Button>
              }
            />
          </div>
        )}
      </ScrollArea>
    </AppPage>
  )
}
