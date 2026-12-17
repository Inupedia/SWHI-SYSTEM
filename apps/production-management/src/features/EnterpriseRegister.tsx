import { useEffect, useRef, useState, useMemo } from 'react'
import { Button, Input, Panel, SelectControl, Textarea, notify } from '@swhi/system-ui'
import { useConfirm } from '@swhi/system-ui/patterns'
import { classifyEnterpriseApiError, enterpriseApi } from '@/integration/enterprise-api'
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import { requiredId } from '@/services/enterprise-project-operations'
import {
  type BusinessRow,
  type Register,
  type Scope,
  registers,
  nodeKey,
  registerQuery,
  loadRegister,
  registerDetail,
  formFields,
  fieldNames,
  registerMutation,
  removeRecord,
  submitWorkflow,
  downloadRegister,
  importTarget,
  excelBody,
  previewRegister,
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
  ])
    if (row[key]) return String(row[key])
  return '未命名记录'
}
function Fields({ row }: { row: BusinessRow }) {
  return (
    <dl className="grid grid-cols-1 gap-2 text-sm md:grid-cols-2">
      {Object.entries(row).map(([key, value]) =>
        fieldNames[key] && value != null && typeof value !== 'object' && value !== '' ? (
          <div key={key} className="flex gap-2 break-all">
            <dt className="shrink-0 text-muted-foreground">{fieldNames[key]}</dt>
            <dd>{String(value)}</dd>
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
  return { busy, error, run, active }
}

interface Props {
  kind: Register
  scope: Scope
  refresh: () => void
}
function Transfer({ kind, scope, refresh, search, page }: { search: string; page: number } & Props) {
  const { busy, run, error, active } = useRequest()
  const confirm = useConfirm()
  const api = enterpriseApi.pm[kind]
  const label = registers[kind]
  const [file, pick] = useState<File>()
  const [model, setModel] = useState('')
  const [bid, setBid] = useState('')
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewRegister>>>()
  const [open, toggle] = useState(false)
  const [message, setMessage] = useState('')
  const upload = async (mode: 'preview' | 'save' | 'direct') => {
    if (!file) return
    const target = importTarget(scope, model, bid)
    setMessage('')
    if (mode === 'preview') {
      setPreview(undefined)
      setPreview(await previewRegister(kind, file, target))
      return
    }
    if (mode === 'save' && !preview) return
    const accepted = await confirm({
      title: mode === 'save' ? '保存预览记录' : '直接导入文件',
      description: [
        label,
        '所属项目 ' + target.projectId,
        file.name,
        mode === 'save' ? preview!.rows.length + ' 条' : '将跳过预览，直接写入企业后端',
      ].join(' · '),
      confirmLabel: '确认导入',
      tone: 'danger',
    })
    if (!accepted || !active.current) return
    const response =
      mode === 'save' ? await preview!.save() : await api.importData({ query: target, body: excelBody(file) })
    if (!active.current) return
    setMessage(response || '已导入')
    setPreview(undefined)
    pick(undefined)
    toggle(false)
    refresh()
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy}
          variant="outline"
          onClick={() =>
            void run(async () =>
              downloadRegister(await api.export(registerQuery(kind, scope, page, search)), label + '.xlsx'),
            )
          }
        >
          按条件导出
        </Button>
        <Button
          size="sm"
          disabled={busy}
          variant="outline"
          onClick={() =>
            void run(async () => downloadRegister(await api.importTemplate(), label + '导入模板.xlsx'))
          }
        >
          下载模板
        </Button>
        {scope.projectId ? (
          <Button
            size="sm"
            disabled={busy}
            variant="outline"
            onClick={() => {
              toggle(!open)
              pick(undefined)
              setPreview(undefined)
            }}
          >
            导入 Excel
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">导入需指定所属项目，请进入项目概况操作。</span>
        )}
      </div>
      {open && (
        <Panel className="space-y-3 p-3">
          <p>
            导入{label} · 项目 {scope.projectId}
            。导入范围由模板内容确定，不能用当前列表筛选条件替代模板中的关联编号。
          </p>
          <Input
            type="file"
            accept=".xls,.xlsx"
            aria-label="选择导入文件"
            disabled={busy}
            onChange={(event) => {
              pick(event.target.files?.[0])
              setPreview(undefined)
            }}
          />
          <div className="flex gap-2">
            <Input
              aria-label="模块标识"
              placeholder="模块标识（选填）"
              disabled={busy}
              value={model}
              onChange={(e) => {
                setModel(e.target.value)
                setPreview(undefined)
              }}
            />
            <Input
              aria-label="标段编号"
              placeholder="标段编号（选填）"
              disabled={busy}
              value={bid}
              onChange={(e) => {
                setBid(e.target.value)
                setPreview(undefined)
              }}
            />
          </div>
          <div className="flex gap-2">
            <Button size="sm" disabled={!file || busy} onClick={() => void run(() => upload('preview'))}>
              预览
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!file || busy || !!preview}
              onClick={() => void run(() => upload('direct'))}
            >
              直接导入
            </Button>
          </div>
          {preview && (
            <>
              <div className="max-h-64 divide-y overflow-auto">
                {preview.rows.map((row, i) => (
                  <Fields key={i} row={row} />
                ))}
              </div>
              <Button disabled={busy} onClick={() => void run(() => upload('save'))}>
                保存预览中的 {preview.rows.length} 条记录
              </Button>
            </>
          )}
        </Panel>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

function Editor({ kind, scope, row, refresh }: { row?: BusinessRow } & Props) {
  const { busy, error, run, active } = useRequest()
  const confirm = useConfirm()
  const [attachments, setAttachments] = useState<string[]>(typeof row?.ossId === 'string' ? [row.ossId] : [])
  const fields = formFields(kind)
  if (!fields.length) return null
  const label = (row ? '修改' : '新增') + registers[kind]
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        const values: Record<string, string> = {}
        for (const f of fields) {
          const key = f.replace(/^\?/, '')
          values[key] = key === 'ossId' ? (attachments[0] ?? '') : String(data.get(key) ?? '')
        }
        void run(async () => {
          if (
            !(await confirm({
              title: label,
              description: [scope.projectId, scope.nodeId, row?.id, ...Object.values(values)]
                .filter(Boolean)
                .join(' · '),
              confirmLabel: '确认保存',
            })) ||
            !active.current
          )
            return
          await registerMutation(kind, scope, values, row)
          if (active.current) {
            notify.success('已保存')
            refresh()
          }
        })
      }}
    >
      <div className="grid gap-3 md:grid-cols-2">
        {fields.map((field) => {
          const key = field.replace(/^\?/, '')
          const required = !field.startsWith('?')
          const initial = typeof row?.[key] === 'string' ? row[key] : ''
          if (key === 'ossId')
            return (
              <EnterpriseAttachmentField
                key={key}
                ossIds={attachments}
                onChange={(ids) => setAttachments(ids.slice(-1))}
                disabled={busy}
              />
            )
          return (
            <label key={key}>
              {fieldNames[key]}
              {required ? ' *' : ''}
              <Input
                name={key}
                required={required}
                disabled={busy}
                defaultValue={initial}
                type={key === 'receiveDate' ? 'date' : 'text'}
              />
            </label>
          )
        })}
      </div>
      <Button type="submit" disabled={busy}>
        {label}
      </Button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

function RecordTools({ kind, scope, row, refresh }: { row: BusinessRow } & Props) {
  const confirm = useConfirm()
  const { busy, error, run, active } = useRequest()
  const [edit, setEdit] = useState(false)
  const [workflow, setWorkflow] = useState(false)
  const [template, setTemplate] = useState('')
  const [comments, setComments] = useState('')
  const [instance, setInstance] = useState(
    typeof row.processInstanceId === 'string' ? row.processInstanceId : '',
  )
  const api = enterpriseApi.pm[kind]
  const id = requiredId(row.id)
  const title = registers[kind] + ' · ' + nameOf(row) + ' · ' + id
  const process = async (action: '发起' | '同意' | '拒绝') => {
    if (
      !(await confirm({
        title: action + '工作流',
        description: [title, action === '发起' ? template : instance, comments].filter(Boolean).join(' · '),
        confirmLabel: '确认' + action,
      })) ||
      !active.current
    )
      return
    const response = await submitWorkflow(
      kind,
      scope,
      row,
      action === '发起' ? { action, template } : { action, instance, comments },
    )
    if (active.current) {
      setInstance(response?.processInstanceId ?? '')
      setComments('')
      notify.success('工作流已' + action)
    }
  }
  return (
    <Panel className="space-y-3 p-3">
      <Fields row={row} />
      <div className="flex flex-wrap gap-2">
        {(['PDF', 'Word'] as const).map((type) => (
          <Button
            variant="outline"
            key={type}
            size="sm"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const blob = type === 'PDF' ? await api.pdfDownload({ id }) : await api.wordDownload({ id })
                await downloadRegister(blob, registers[kind] + '-' + id + (type === 'PDF' ? '.pdf' : '.docx'))
              })
            }
          >
            下载 {type}
          </Button>
        ))}
        {kind !== 'surveyAssignee' && !!formFields(kind).length && (
          <Button size="sm" variant="outline" onClick={() => setEdit(!edit)}>
            编辑
          </Button>
        )}
        {kind !== 'surveyRecord' && kind !== 'surveyAssignee' && (
          <Button size="sm" variant="outline" onClick={() => setWorkflow(!workflow)}>
            业务工作流
          </Button>
        )}
        {kind !== 'engineering' && kind !== 'project' && (
          <Button
            size="sm"
            disabled={busy}
            variant="outline"
            onClick={() =>
              void run(async () => {
                if (
                  !(await confirm({
                    title: '删除' + registers[kind],
                    description: title,
                    tone: 'danger',
                    confirmLabel: '确认删除',
                  })) ||
                  !active.current
                )
                  return
                await removeRecord(kind, scope, row)
                if (active.current) {
                  notify.success('记录已删除')
                  refresh()
                }
              })
            }
          >
            删除
          </Button>
        )}
      </div>
      {edit && <Editor kind={kind} scope={scope} row={row} refresh={refresh} />}
      {workflow && (
        <div className="space-y-2">
          <p>{title}</p>
          {instance ? (
            <>
              <p>流程实例 {instance}</p>
              <Textarea
                aria-label="审批意见"
                placeholder="审批意见"
                value={comments}
                onChange={(e) => setComments(e.target.value)}
              />
              {(['同意', '拒绝'] as const).map((action) => (
                <Button
                  key={action}
                  disabled={busy || !comments.trim()}
                  onClick={() => void run(() => process(action))}
                >
                  {action}
                </Button>
              ))}
            </>
          ) : (
            <>
              <Input
                aria-label="流程模板编号"
                placeholder="对应此业务的流程模板编号"
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
              />
              <Button disabled={busy || !template.trim()} onClick={() => void run(() => process('发起'))}>
                发起工作流
              </Button>
            </>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </Panel>
  )
}

function RegisterList({ kind, scope }: { kind: Register; scope: Scope }) {
  const [list, setList] = useState(false)
  const [page, change] = useState(1)
  const [search, apply] = useState('')
  const [draft, type] = useState('')
  const [revision, reload] = useState(0)
  const [rows, setRows] = useState<Awaited<ReturnType<typeof loadRegister>>>()
  const [packages, setPackages] = useState<{ id?: string; nodeName?: string; nodeType?: string }[]>()
  const [problem, setProblem] = useState('')
  const [selection, select] = useState<BusinessRow>()
  const [create, setCreate] = useState(false)
  const { busy, run, error } = useRequest()
  const seq = useRef(0)
  function refresh() {
    reload((n) => n + 1)
    select(undefined)
    setCreate(false)
  }
  useEffect(() => {
    const current = ++seq.current
    setRows(undefined)
    select(undefined)
    setProblem('')
    setPackages(undefined)
    loadRegister(kind, scope, page, list, search).then(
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
  }, [kind, scope, page, list, search, revision])
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {(['分页', '列表'] as const).map((label, i) => (
          <Button
            key={label}
            variant={list === !!i ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              change(1)
              setList(!!i)
            }}
          >
            {label}
          </Button>
        ))}
        <Button variant="outline" size="sm" onClick={refresh}>
          刷新
        </Button>
        {!!formFields(kind).length && (
          <Button variant="outline" size="sm" onClick={() => setCreate(!create)}>
            新增{registers[kind]}
          </Button>
        )}
        {(kind === 'provideTask' || kind === 'collectTask') && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const version = seq.current
                const items = await enterpriseApi.pm[kind].packages({
                  pmProjectId: scope.projectId,
                })
                if (items.some((item) => item.pmProjectId != null && item.pmProjectId !== scope.projectId))
                  throw new Error('工作包与当前项目不一致')
                if (version === seq.current) setPackages(items)
              })
            }
          >
            查看对应工作包
          </Button>
        )}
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
      <Transfer kind={kind} scope={scope} refresh={refresh} search={search} page={page} />
      {packages && (
        <Panel className="space-y-2 p-3">
          <strong>对应工作包 · {packages.length}</strong>
          {packages.map((item) => (
            <p key={item.id}>{[item.nodeName, item.nodeType, item.id].filter(Boolean).join(' · ')}</p>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setPackages(undefined)}>
            收起
          </Button>
        </Panel>
      )}
      {create && <Editor kind={kind} scope={scope} refresh={refresh} />}
      {problem || error ? (
        <p role="alert">{problem || error}</p>
      ) : !rows ? (
        <p role="status">加载中…</p>
      ) : (
        <>
          <p>
            {registers[kind]} · 共 {rows.total} 条
          </p>
          {rows.rows.map((row, i) => (
            <div className="space-y-2 border-t py-3" key={row.id ?? i}>
              <div className="flex items-center justify-between">
                <strong>{nameOf(row)}</strong>
                {row.id && (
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
                    {selection?.id === row.id ? '收起' : '详情与操作'}
                  </Button>
                )}
              </div>
              {selection && row.id === selection.id ? (
                <RecordTools key={row.id} kind={kind} scope={scope} row={selection} refresh={refresh} />
              ) : (
                <Fields row={row} />
              )}
            </div>
          ))}
          {!list && (
            <div className="flex gap-2">
              <Button disabled={page <= 1} onClick={() => change(page - 1)}>
                上一页
              </Button>
              <span>第 {page} 页</span>
              <Button disabled={page * 15 >= rows.total} onClick={() => change(page + 1)}>
                下一页
              </Button>
            </div>
          )}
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
                    label: (item.nodeName || item.id) + ' · ' + (item.nodeType || '') + ' ' + item.id,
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
  const scope = useMemo(() => ({ projectId, engineeringId, nodeId }), [projectId, engineeringId, nodeId])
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
      {error && <p role="alert">{error}</p>}
      {(!field || nodes.some((node) => node.value === nodeId)) && (
        <RegisterList key={[kind, projectId, nodeId].join(':')} kind={kind} scope={scope} />
      )}
    </div>
  )
}
