import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, FeedbackModal, Input, SelectControl } from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import { classifyEnterpriseApiError, enterpriseApi } from '@/integration/enterprise-api'
import { requiredId } from '@/services/enterprise-project-operations'
import {
  fieldNames,
  loadRegister,
  nodeKey,
  registerDetail,
  registers,
  type BusinessRow,
  type Register,
  type Scope,
} from '@/services/enterprise-registers'

function nameOf(row: BusinessRow) {
  for (const key of [
    'projectName',
    'engineeringName',
    'nodeName',
    'taskName',
    'materialName',
    'deliverableName',
    'specialtyLabel',
    'location',
    'opinion',
    'userId',
    'id',
  ]) {
    if (row[key]) return String(row[key])
  }
  return '未命名记录'
}

function Fields({ row }: { row: BusinessRow }) {
  return (
    <dl className="grid grid-cols-1 gap-2 text-supporting md:grid-cols-2">
      {Object.entries(row).map(([key, value]) =>
        fieldNames[key] && value != null && typeof value !== 'object' && value !== '' ? (
          <div key={key} className="flex gap-2 break-all">
            <dt className="shrink-0 text-muted-foreground">{fieldNames[key]}</dt>
            <dd className="text-foreground">{String(value)}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}

function useRequest() {
  const active = useRef(true)
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  async function run(operation: () => Promise<void>) {
    if (lock.current || !active.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await operation()
    } catch (reason) {
      if (active.current) setError(classifyEnterpriseApiError(reason).message)
    } finally {
      lock.current = false
      if (active.current) setBusy(false)
    }
  }
  return { busy, error, clearError: () => setError(''), run, active }
}

function RegisterList({ kind, scope }: { kind: Register; scope: Scope }) {
  const [page, change] = useState(1)
  const [search, apply] = useState('')
  const [draft, type] = useState('')
  const [revision, reload] = useState(0)
  const [rows, setRows] = useState<Awaited<ReturnType<typeof loadRegister>>>()
  const [problem, setProblem] = useState('')
  const [selection, select] = useState<BusinessRow>()
  const { busy, run, error, clearError } = useRequest()
  const seq = useRef(0)

  function refresh() {
    reload((n) => n + 1)
    select(undefined)
  }

  useEffect(() => {
    const current = ++seq.current
    setRows(undefined)
    select(undefined)
    setProblem('')
    loadRegister(kind, scope, page, search).then(
      (value) => {
        if (current === seq.current) setRows(value)
      },
      (e) => {
        if (current === seq.current) setProblem(classifyEnterpriseApiError(e).message)
      },
    )
    return () => {
      seq.current++
    }
  }, [kind, scope, page, search, revision])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={refresh}>
          刷新
        </Button>
      </div>
      {(kind === 'project' || kind === 'engineering') && !scope.projectId && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            change(1)
            apply(draft.trim())
          }}
        >
          <Input aria-label="名称筛选" value={draft} onChange={(e) => type(e.target.value)} />
          <Button>查询</Button>
        </form>
      )}
      {problem || error ? (
        <>
          <Empty title={`${registers[kind]}暂不可用`} detail="数据校验或接口请求异常，请稍后重试。" />
          <FeedbackModal
            open
            tone="error"
            title={`${registers[kind]}加载失败`}
            message={problem || error}
            onDismiss={() => {
              setProblem('')
              clearError()
            }}
          />
        </>
      ) : !rows ? (
        <p role="status" className="text-supporting text-muted-foreground">
          加载中…
        </p>
      ) : (
        <>
          <p className="text-supporting text-muted-foreground tabular">
            {registers[kind]} · 共 {rows.total} 条
          </p>
          {rows.rows.map((row, i) => (
            <div className="space-y-2 border-t border-border/80 py-3" key={row.id ?? i}>
              <div className="flex items-center justify-between gap-2">
                <strong className="text-control font-semibold text-foreground">{nameOf(row)}</strong>
                {kind !== 'surveyRecord' && row.id && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        if (selection?.id === row.id) {
                          select(undefined)
                          return
                        }
                        const version = seq.current
                        const record = await registerDetail(kind, scope, requiredId(row.id))
                        if (seq.current === version) select(record)
                      })
                    }
                  >
                    {selection?.id === row.id ? '收起' : '详情'}
                  </Button>
                )}
              </div>
              <Fields row={selection && row.id === selection.id ? selection : row} />
            </div>
          ))}
          <div className="flex items-center gap-2 text-supporting tabular">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => change(page - 1)}>
              上一页
            </Button>
            <span>第 {page} 页</span>
            <Button
              size="sm"
              variant="outline"
              disabled={page * 15 >= rows.total}
              onClick={() => change(page + 1)}
            >
              下一页
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

export function EnterpriseRegister({
  kind,
  projectId,
  engineeringId,
}: {
  kind: Register
  projectId?: string
  engineeringId?: string
}) {
  const [nodeId, choose] = useState('')
  const [nodes, setNodes] = useState<{ value: string; label: string }[]>([])
  const [error, setError] = useState('')
  const field = nodeKey(kind)

  useEffect(() => {
    if (!field || !projectId) return
    let active = true
    const pm = enterpriseApi.pm
    const request =
      field === 'taskNodeId'
        ? pm.planNode.taskGantt({ pmProjectId: projectId })
        : pm.planNode.tree({ pmProjectId: projectId })
    request
      .then((items) => {
        if (!active) return
        setNodes(
          items.flatMap((item) =>
            item.id && (!('pmProjectId' in item) || item.pmProjectId === projectId)
              ? [
                  {
                    value: item.id,
                    label:
                      (item.nodeName || item.id) + ' · ' + (item.nodeType || '') + ' ' + item.id,
                  },
                ]
              : [],
          ),
        )
      })
      .catch((e) => {
        if (active) setError(classifyEnterpriseApiError(e).message)
      })
    return () => {
      active = false
    }
  }, [field, projectId])

  const scope = useMemo(
    () => ({ projectId, engineeringId, nodeId }),
    [projectId, engineeringId, nodeId],
  )

  return (
    <div className="space-y-3">
      {field && (
        <SelectControl
          width="full"
          label={field === 'taskNodeId' ? '选择校审子任务' : '选择踏勘节点'}
          value={nodeId}
          options={[
            {
              value: '',
              label: field === 'taskNodeId' ? '选择校审子任务' : '选择踏勘节点',
            },
            ...nodes,
          ]}
          onChange={choose}
        />
      )}
      <FeedbackModal
        open={Boolean(error)}
        tone="error"
        title="节点列表加载失败"
        message={error}
        onDismiss={() => setError('')}
      />
      {(!field || nodes.some((node) => node.value === nodeId)) && (
        <RegisterList key={[kind, projectId, nodeId].join(':')} kind={kind} scope={scope} />
      )}
    </div>
  )
}
