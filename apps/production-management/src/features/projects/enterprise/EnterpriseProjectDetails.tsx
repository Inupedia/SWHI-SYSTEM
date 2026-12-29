import { useEffect, useState } from 'react'
import { Button, FeedbackModal, SelectControl } from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import {
  projectActions,
  projectQueries,
  recordActions,
  sections,
  type Section,
} from '@/services/enterprise-project-operations'
import { registers, type Register } from '@/services/enterprise-registers'
import {
  describeRecord,
  EnterpriseOperationActions,
  formatEnterpriseError,
  isRecord,
  summarizeRecord,
} from './EnterpriseOperationActions'
import { EnterpriseRegister } from './EnterpriseRegister'

function Results({
  data,
  parentId,
  section,
  projectId,
  refresh,
  page,
  change,
}: {
  data: unknown
  parentId?: unknown
  section?: Section
  projectId: string
  refresh: () => void
  page: number
  change: (page: number) => void
}) {
  const paged = isRecord(data) && Array.isArray(data.rows) ? data : null
  const entries: unknown[] = paged
    ? (paged.rows as unknown[])
    : Array.isArray(data)
      ? data
      : data == null
        ? []
        : [data]
  const rows = entries.filter(isRecord)
  const relation =
    section === '校审意见'
      ? 'taskNodeId'
      : section === '踏勘记录'
        ? 'planNodeId'
        : section === '材料文件'
          ? 'materialId'
          : section === '成果版本'
            ? 'deliverableId'
            : undefined

  if (relation && rows.some((row) => !parentId || row[relation] !== parentId)) {
    return (
      <>
        <Empty title="返回记录校验异常" detail="返回记录不属于当前选择，已停止展示。" />
        <FeedbackModal
          open
          tone="error"
          title="数据归属校验异常"
          message="返回记录不属于当前选择，已停止展示。"
        />
      </>
    )
  }

  if (rows.some((row) => row.pmProjectId != null && row.pmProjectId !== projectId)) {
    return (
      <>
        <Empty title="返回数据校验异常" detail="返回数据与当前项目不一致，已停止展示。" />
        <FeedbackModal
          open
          tone="error"
          title="数据归属校验异常"
          message="返回数据与当前项目不一致，已停止展示。"
        />
      </>
    )
  }

  return (
    <div className="space-y-2">
      {paged && (
        <div className="flex items-center gap-2 text-supporting tabular">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => change(page - 1)}
          >
            上一页
          </Button>
          <span>
            第 {page} 页，共 {String(paged.total)} 条
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!rows.length || page * Number(paged.size || 15) >= Number(paged.total)}
            onClick={() => change(page + 1)}
          >
            下一页
          </Button>
        </div>
      )}
      {!rows.length && <p className="text-supporting text-muted-foreground">暂无记录</p>}
      {rows.map((row, i) => (
        <div
          key={String(row.id ?? i)}
          className="space-y-2 border-t border-border/80 py-2.5 break-words"
        >
          <strong className="text-control font-semibold text-foreground">
            {summarizeRecord(row)}
          </strong>
          <p className="text-supporting text-muted-foreground">{describeRecord(row)}</p>
          {section && (
            <EnterpriseOperationActions
              projectId={projectId}
              row={row}
              actions={recordActions(section, projectId, row)}
              refresh={refresh}
              renderResults={(sub) => (
                <Results
                  data={sub.data}
                  section={sub.section}
                  parentId={sub.parentId}
                  projectId={projectId}
                  refresh={refresh}
                  page={sub.page}
                  change={sub.change}
                />
              )}
            />
          )}
          {section === '来源目录' && Array.isArray(row.children) && row.children.length > 0 && (
            <div className="pl-3">
              <Results
                data={row.children}
                section={section}
                projectId={projectId}
                refresh={refresh}
                page={1}
                change={change}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

type MainSection = (typeof sections)[number]

function ProjectSection({
  projectId,
  section,
  page,
  refresh,
  change,
}: {
  projectId: string
  section: MainSection
  page: number
  refresh: () => void
  change: (n: number) => void
}) {
  const [data, setData] = useState<unknown>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    projectQueries(projectId, page)[section]()
      .then(
        (value) => {
          if (active) setData(value ?? [])
        },
        (reason) => {
          if (active) setError(formatEnterpriseError(reason))
        },
      )
    return () => {
      active = false
    }
  }, [projectId, section, page])

  if (error) {
    return (
      <>
        <Empty
          title={`无法加载${section}`}
          detail="点击重试以重新获取企业项目数据。"
          action={
            <Button type="button" size="sm" variant="outline" onClick={refresh}>
              重试
            </Button>
          }
        />
        <FeedbackModal open tone="error" title={`无法加载${section}`} message={error} onRetry={refresh} />
      </>
    )
  }

  if (data === undefined) {
    return (
      <p role="status" className="text-supporting text-muted-foreground">
        正在加载{section}…
      </p>
    )
  }

  return (
    <>
      <EnterpriseOperationActions
        actions={projectActions(section, projectId)}
        projectId={projectId}
        refresh={refresh}
        renderResults={(sub) => (
          <Results
            data={sub.data}
            section={sub.section}
            parentId={sub.parentId}
            projectId={projectId}
            refresh={refresh}
            page={sub.page}
            change={sub.change}
          />
        )}
      />
      <Results
        section={section}
        data={data}
        page={page}
        change={change}
        projectId={projectId}
        refresh={refresh}
      />
    </>
  )
}

export function EnterpriseProjectDetails({
  projectId,
  engineeringId,
}: {
  projectId: string
  engineeringId: string
}) {
  const [register, setRegister] = useState<Register>()
  const keys = Object.keys(registers) as Register[]
  const [section, setSection] = useState<MainSection>()
  const [page, change] = useState(1)
  const [revision, reload] = useState(0)
  if (!projectId.trim()) return null

  return (
    <section className="space-y-2.5 text-control" aria-label="关联项目资料">
      <SelectControl
        label="关联项目资料"
        width="full"
        value={register ?? section ?? ''}
        options={[
          { label: '选择项目业务', value: '' },
          ...sections.map((value) => ({ label: value, value })),
          ...keys.map((value) => ({ label: registers[value] + '台账', value })),
        ]}
        onChange={(value) => {
          setRegister(keys.find((key) => key === value))
          setSection(sections.find((s) => s === value))
          change(1)
        }}
      />
      {register && (
        <EnterpriseRegister
          key={register}
          kind={register}
          projectId={projectId}
          engineeringId={engineeringId}
        />
      )}
      {section && (
        <ProjectSection
          key={[projectId, section, page, revision].join('/')}
          projectId={projectId}
          section={section}
          page={page}
          change={change}
          refresh={() => reload((n) => n + 1)}
        />
      )}
    </section>
  )
}
