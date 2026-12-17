import { useEffect, useState, useRef } from 'react'
import { Button, Input, SelectControl, Textarea, notify } from '@swhi/system-ui'
import { useConfirm } from '@swhi/system-ui/patterns'
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import { classifyEnterpriseApiError } from '@/integration/enterprise-api'
import {
  projectActions,
  recordActions,
  projectQueries,
  sections,
  type RecordData,
  type Action,
  type Section,
  type FormValues,
} from '@/services/enterprise-project-operations'

const names: Record<string, string> = {
  items: '完整专业名单，每行 专业值|负责人ID',
  stages: '阶段计划，每行 阶段|人员ID|开始日期|结束日期',
  files: '文件，每行 文件名|OSS文件ID',
  id: '编号',
  pmProjectId: '项目编号',
  chiefUserName: '设总',
  chiefUserId: '设总ID',
  specialties: '专业名单',
  specialtyLabel: '专业',
  specialtyValue: '专业值',
  leadUserName: '专业负责人',
  leadUserId: '专业负责人ID',
  roleType: '岗位类型',
  userId: '人员ID',
  userName: '姓名',
  dutyDesc: '职责',
  qualificationNo: '资格证号',
  validUntil: '有效期至',
  dictLabel: '专业名称',
  dictValue: '专业值',
  meetingName: '会议名称',
  meetingType: '会议类型',
  startTime: '开始时间',
  endTime: '结束时间',
  location: '地点',
  organizerUserId: '组织人ID',
  participantUserIds: '参会人员ID',
  constructionStage: '建设阶段',
  priority: '优先级',
  ossId: 'OSS文件ID',
  remark: '备注',
  startDate: '开始日期',
  endDate: '结束日期',
  nodeName: '节点名称',
  nodePath: '节点路径',
  nodeUsage: '节点用途',
  nodeType: '节点类型',
  plannedStartDate: '计划开始',
  plannedEndDate: '计划结束',
  workContent: '工作内容',
  parentId: '父级ID',
  specialtyValues: '专业值列表',
  taskType: '任务类型',
  resultRequirement: '成果要求',
  planNodeId: '策划节点ID',
  taskNodeId: '子任务ID',
  designUserId: '设计人ID',
  checkUserId: '校核人ID',
  reviewUserId: '审查人ID',
  action: '办理动作',
  reviewStage: '校审阶段',
  opinion: '意见',
  reply: '整改回复',
  handleStatus: '办理状态',
  proposedStartDate: '建议开始',
  proposedEndDate: '建议结束',
  reason: '原因',
  impactDesc: '影响说明',
  handleRemark: '处理意见',
  folderName: '目录名',
  folderCategory: '目录分类',
  materialName: '材料名称',
  materialType: '材料类型',
  ownerUserId: '责任人ID',
  receiveDate: '接收日期',
  materialCode: '材料编号',
  sourceOrg: '来源单位',
  sourceDocNo: '来源文号',
  businessUsage: '业务用途',
  fileFormat: '文件格式',
  changeNote: '变更说明',
  fileName: '文件名',
  documentName: '资料名称',
  title: '标题',
  content: '内容',
  detailSummary: '摘要',
  itemType: '事项类型',
  userIds: '踏勘人员ID，逗号分隔',
  surveyTime: '踏勘时间',
  latitude: '纬度',
  longitude: '经度',
  notifyTime: '通知时间',
  message: '消息',
  provideNodeId: '提资工作包ID',
  collectNodeId: '收资工作包ID',
  provideSpecialty: '提资专业',
  receiveSpecialty: '收资专业',
  currentVersionNo: '当前版本',
  status: '状态',
  deliverableName: '成果名称',
  versionNo: '版本号',
  versionId: '版本ID',
  batchNo: '批次号',
  deliverStatus: '交付状态',
  serviceName: '底图服务名称',
  serviceType: '服务类型',
  serviceUrl: '服务地址',
  layerName: '图层名',
  coordSystem: '坐标系',
  authToken: '服务授权参数',
  projectName: '项目名称',
  project: '项目',
  projects: '项目点位',
  surveyPoints: '踏勘点位',
  totalCount: '项目数',
  locatedCount: '已定位',
  unlocatedCount: '未定位',
  createTime: '创建时间',
  updateTime: '更新时间',
  versions: '历史版本',
  children: '子目录',
  meetingStatus: '会议状态',
  organizerUserName: '组织人',
  stageType: '阶段',
  assigneeUserName: '办理人',
  stageStatus: '阶段状态',
}
function isRecord(v: unknown): v is RecordData {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function describe(value: unknown): string {
  if (Array.isArray(value)) return value.map(describe).join('、')
  if (isRecord(value))
    return Object.entries(value)
      .filter(([k, v]) => names[k] && v != null && k !== 'authToken' && k !== 'children')
      .map(([k, v]) => names[k] + ' ' + describe(v))
      .join(' · ')
  return String(value ?? '')
}
function summary(row: RecordData) {
  return String(
    row.meetingName ??
      row.materialName ??
      row.nodeName ??
      row.folderName ??
      row.title ??
      row.fileName ??
      row.userName ??
      row.deliverableName ??
      row.specialtyLabel ??
      row.projectName ??
      row.id ??
      '',
  )
}
function errorText(error: unknown) {
  return classifyEnterpriseApiError(error).message || '请求失败'
}

function Choice({ field, options, initial }: { field: string; options: string[]; initial: string }) {
  const [value, setValue] = useState(options.includes(initial) ? initial : '')
  return (
    <div>
      <span>{names[field]} *</span>
      <SelectControl
        label={names[field]!}
        width="full"
        value={value}
        onChange={setValue}
        options={[
          { value: '', label: '请选择' },
          ...options.map((option) => ({ value: option, label: option })),
        ]}
      />
      <input type="hidden" name={field} value={value} />
    </div>
  )
}

function AttachmentInput({ field, initial }: { field: string; initial: string }) {
  const [ids, setIds] = useState<string[]>(initial ? [initial] : [])
  const metadata = useEnterpriseArchiving((state) => state.attachmentsByOssId)
  const multiple = field === 'files'
  const value = multiple
    ? ids.map((id) => [metadata[id]?.fileName ?? '', id].join('|')).join('\n')
    : (ids[0] ?? '')
  return (
    <>
      <EnterpriseAttachmentField
        label={multiple ? '来源文件' : '关联文件'}
        ossIds={ids}
        onChange={(next) => setIds(multiple ? next : next.slice(-1))}
      />
      <input type="hidden" name={field} value={value} />
    </>
  )
}

function Actions({
  actions,
  projectId,
  row = {},
  refresh,
}: {
  actions: Action[]
  projectId: string
  row?: RecordData
  refresh: () => void
}) {
  const confirm = useConfirm()
  const [action, select] = useState<Action>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<unknown>()
  const uploading = useEnterpriseArchiving((state) => state.uploadingAttachment)
  const [page, setPage] = useState(1)
  const mounted = useRef(true)
  const lock = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  async function run(op: Action, values: FormValues, next = 1) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    setResult(undefined)
    try {
      for (const [start, end] of [
        ['startTime', 'endTime'],
        ['plannedStartDate', 'plannedEndDate'],
        ['proposedStartDate', 'proposedEndDate'],
        ['startDate', 'endDate'],
      ] as const) {
        if (values[start] && values[end] && values[start] > values[end])
          throw new Error('结束日期不能早于开始日期')
      }
      if (op.write) {
        const accepted = await confirm({
          title: '确认' + op.title,
          description: [
            op.title.includes('底图') ? '此操作涉及全局底图配置' : '项目 ' + projectId,
            summary(row),
            row.id ? 'ID ' + String(row.id) : '',
            ...Object.entries(values)
              .filter(([k]) => k !== 'authToken')
              .map(([k, v]) => names[k] + ' ' + v),
          ]
            .filter(Boolean)
            .join(' · '),
          confirmLabel: '确认提交',
          tone: 'danger',
        })
        if (!accepted || !mounted.current) return
      }
      const response = await op.run(values, next)
      if (!mounted.current) return
      if (op.write) {
        notify.success(op.title + '成功')
        refresh()
      } else {
        setResult(response)
        setPage(next)
      }
    } catch (e) {
      if (mounted.current) setError(errorText(e))
    } finally {
      lock.current = false
      if (mounted.current) setBusy(false)
    }
  }
  if (!actions.length) return null
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {actions.map((op) => (
          <Button
            type="button"
            key={op.title}
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              select(op)
              setResult(undefined)
              setError('')
              setPage(1)
              if (!op.write && !op.fields.length) void run(op, {})
            }}
          >
            {op.title}
          </Button>
        ))}
      </div>
      {action && (
        <div className="rounded-md border p-3 space-y-2">
          <div className="flex justify-between">
            <strong>{action.title}</strong>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => select(undefined)}>
              收起
            </Button>
          </div>
          {(action.write || action.fields.length > 0) && (
            <form
              key={action.title}
              className="grid gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                if (uploading || busy) return
                const data = new FormData(event.currentTarget)
                const values: FormValues = {}
                for (const field of action.fields) {
                  const key = field.replace(/^\?/, '')
                  const value = String(data.get(key) ?? '').trim()
                  if (!field.startsWith('?') && !value) {
                    setError('请填写' + names[key])
                    return
                  }
                  if (
                    key === 'files' &&
                    value.split('\n').some((line) => line.split('|').length !== 2 || line.startsWith('|'))
                  ) {
                    setError('请确认文件已上传且文件名不含竖线')
                    return
                  }
                  if (value) values[key] = value
                }
                void run(action, values)
              }}
            >
              {action.fields.map((field) => {
                const key = field.replace(/^\?/, '')
                const date = /Date$|^validUntil$/.test(key)
                if (key === 'ossId' || key === 'files')
                  return (
                    <AttachmentInput
                      key={key}
                      field={key}
                      initial={
                        key === 'ossId' && typeof row.ossId === 'string' && !action.title.includes('版本')
                          ? row.ossId
                          : ''
                      }
                    />
                  )
                const props = {
                  name: key,
                  required: !field.startsWith('?'),
                  disabled: busy,
                  defaultValue: typeof row[key] === 'string' && key !== 'authToken' ? row[key] : '',
                }
                const choices =
                  key === 'nodeUsage'
                    ? ['TIME_CONTROL', 'SUMMARY', 'MILESTONE']
                    : key === 'priority'
                      ? ['普通', '紧急']
                      : key === 'action' && action.title === '处理时间调整'
                        ? ['采纳', '退回', '转计划变更', '生效']
                        : key === 'action' && action.title === '办理设计任务'
                          ? ['submit', 'return']
                          : null
                if (choices)
                  return <Choice key={key} field={key} initial={props.defaultValue} options={choices} />
                return (
                  <label key={key} className="grid gap-1">
                    {names[key]}
                    {props.required ? ' *' : '（选填）'}
                    {['items', 'stages', 'files', 'content', 'remark', 'opinion', 'reply'].includes(key) ? (
                      <Textarea {...props} />
                    ) : (
                      <Input
                        {...props}
                        type={key === 'authToken' ? 'password' : date ? 'date' : 'text'}
                        placeholder={key.endsWith('Time') ? 'YYYY-MM-DD HH:mm:ss' : ''}
                      />
                    )}
                  </label>
                )
              })}
              <Button type="submit" disabled={busy || uploading}>
                {action.write ? '核对并提交' : '查询'}
              </Button>
            </form>
          )}
          {busy && <p role="status">处理中…</p>}
          {error && <p role="alert">{error}</p>}
          {result !== undefined && (
            <Results
              data={result}
              section={action.child}
              parentId={row.id}
              projectId={projectId}
              refresh={refresh}
              page={page}
              change={(n) => void run(action, {}, n)}
            />
          )}
        </div>
      )}
    </div>
  )
}

function Results({
  data,
  pageTitle,
  parentId,
  section,
  projectId,
  refresh,
  page,
  change,
}: {
  data: unknown
  pageTitle?: string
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
  if (relation && rows.some((row) => !parentId || row[relation] !== parentId))
    return <p role="alert">返回记录不属于当前选择，已停止展示。</p>
  if (rows.some((row) => row.pmProjectId != null && row.pmProjectId !== projectId))
    return <p role="alert">返回数据与当前项目不一致，已停止展示。</p>
  return (
    <div className="space-y-2">
      {paged && (
        <div className="flex items-center gap-2">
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
      {!rows.length && <p>暂无记录</p>}
      {rows.map((row, i) => (
        <div key={String(row.id ?? i)} className="space-y-2 border-t py-2 break-words">
          <strong>{summary(row)}</strong>
          <p>{describe(row)}</p>
          {section && (
            <Actions
              projectId={projectId}
              row={row}
              actions={recordActions(section, projectId, row).filter((action) => {
                if (section === '策划树' && pageTitle) return pageTitle === '现场服务'
                if (section !== '甘特计划' || !pageTitle) return true
                switch (pageTitle) {
                  case '任务分解与派工':
                    return action.title === '指定设计、校核和审查人'
                  case '任务办理':
                    return action.title === '办理设计任务' || action.child === '校审意见'
                  case '进度与变更':
                  case '项目策划':
                    return action.title === '保存阶段计划'
                  default:
                    return false
                }
              })}
              refresh={refresh}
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

export type MainSection = (typeof sections)[number]
export function ProjectSection({
  pageTitle,
  taskId,
  projectId,
  section,
  page,
  refresh,
  change,
}: {
  projectId: string
  section: MainSection
  pageTitle?: string
  taskId?: string
  page: number
  refresh: () => void
  change: (n: number) => void
}) {
  const [data, setData] = useState<unknown>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    projectQueries(projectId, page)
      [section]()
      .then(
        (value) => {
          if (!active) return
          if (taskId) {
            const selected = Array.isArray(value)
              ? value.filter((row) => isRecord(row) && 'id' in row && row.id === taskId)
              : []
            if (selected.length !== 1) setError('任务不存在或不属于当前项目。')
            else setData(selected)
          } else setData(value ?? [])
        },
        (reason) => {
          if (active) setError(errorText(reason))
        },
      )
    return () => {
      active = false
    }
  }, [projectId, section, page, taskId])
  if (error)
    return (
      <div role="alert">
        {error}{' '}
        <Button type="button" size="sm" onClick={refresh}>
          重试
        </Button>
      </div>
    )
  if (data === undefined) return <p role="status">正在加载{section}…</p>
  return (
    <>
      {pageTitle !== '现场服务' && pageTitle !== '项目概况' && (
        <Actions actions={projectActions(section, projectId)} projectId={projectId} refresh={refresh} />
      )}
      <Results
        section={section}
        pageTitle={pageTitle}
        data={data}
        page={page}
        change={change}
        projectId={projectId}
        refresh={refresh}
      />
    </>
  )
}

export function EnterpriseProjectDetails({ projectId }: { projectId: string }) {
  const [section, setSection] = useState<MainSection>()
  const [page, change] = useState(1)
  const [revision, reload] = useState(0)
  if (!projectId.trim()) return null
  return (
    <section className="space-y-2 text-sm" aria-label="关联项目资料">
      <SelectControl
        label="关联项目资料"
        width="full"
        value={section ?? ''}
        options={[
          { label: '选择项目业务', value: '' },
          ...sections.map((value) => ({ label: value, value })),
        ]}
        onChange={(value) => {
          setSection(sections.find((s) => s === value))
          change(1)
        }}
      />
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
