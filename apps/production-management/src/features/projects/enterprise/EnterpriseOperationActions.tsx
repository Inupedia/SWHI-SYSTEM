import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, FeedbackModal, Input, SelectControl, Textarea, notify } from '@swhi/system-ui'
import { useConfirm } from '@swhi/system-ui/patterns'
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import { classifyEnterpriseApiError } from '@/integration/enterprise-api'
import {
  type Action,
  type FormValues,
  type RecordData,
  type Section,
} from '@/services/enterprise-project-operations'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'

export const FIELD_NAMES: Record<string, string> = {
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

export function isRecord(v: unknown): v is RecordData {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

export function describeRecord(value: unknown): string {
  if (Array.isArray(value)) return value.map(describeRecord).join('、')
  if (isRecord(value)) {
    return Object.entries(value)
      .filter(([k, v]) => FIELD_NAMES[k] && v != null && k !== 'authToken' && k !== 'children')
      .map(([k, v]) => FIELD_NAMES[k] + ' ' + describeRecord(v))
      .join(' · ')
  }
  return String(value ?? '')
}

export function summarizeRecord(row: RecordData) {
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

export function formatEnterpriseError(error: unknown) {
  return classifyEnterpriseApiError(error).message || '请求失败'
}

function ChoiceField({
  field,
  options,
  initial,
}: {
  field: string
  options: string[]
  initial: string
}) {
  const [value, setValue] = useState(options.includes(initial) ? initial : '')
  return (
    <div className="grid gap-1 text-supporting">
      <span className="font-medium text-foreground">{FIELD_NAMES[field]} *</span>
      <SelectControl
        label={FIELD_NAMES[field]!}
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

export function EnterpriseOperationActions({
  actions,
  projectId,
  row = {},
  refresh,
  renderResults,
}: {
  actions: Action[]
  projectId: string
  row?: RecordData
  refresh: () => void
  renderResults: (params: {
    data: unknown
    section?: Section
    parentId?: unknown
    page: number
    change: (next: number) => void
  }) => ReactNode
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
        if (values[start] && values[end] && values[start] > values[end]) {
          throw new Error('结束日期不能早于开始日期')
        }
      }
      if (op.write) {
        const accepted = await confirm({
          title: '确认' + op.title,
          description: [
            op.title.includes('底图') ? '此操作涉及全局底图配置' : '项目 ' + projectId,
            summarizeRecord(row),
            row.id ? 'ID ' + String(row.id) : '',
            ...Object.entries(values)
              .filter(([k]) => k !== 'authToken')
              .map(([k, v]) => FIELD_NAMES[k] + ' ' + v),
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
      if (mounted.current) setError(formatEnterpriseError(e))
    } finally {
      lock.current = false
      if (mounted.current) setBusy(false)
    }
  }

  if (!actions.length) return null

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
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
        <div className="space-y-2 rounded-md bg-surface-secondary/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-control font-semibold text-foreground">{action.title}</strong>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={() => select(undefined)}
            >
              收起
            </Button>
          </div>
          {(action.write || action.fields.length > 0) && (
            <form
              key={action.title}
              className="grid gap-2.5"
              onSubmit={(event) => {
                event.preventDefault()
                if (uploading || busy) return
                const data = new FormData(event.currentTarget)
                const values: FormValues = {}
                for (const field of action.fields) {
                  const key = field.replace(/^\?/, '')
                  const value = String(data.get(key) ?? '').trim()
                  if (!field.startsWith('?') && !value) {
                    setError('请填写' + FIELD_NAMES[key])
                    return
                  }
                  if (
                    key === 'files' &&
                    value
                      .split('\n')
                      .some((line) => line.split('|').length !== 2 || line.startsWith('|'))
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
                if (key === 'ossId' || key === 'files') {
                  return (
                    <AttachmentInput
                      key={key}
                      field={key}
                      initial={
                        key === 'ossId' &&
                        typeof row.ossId === 'string' &&
                        !action.title.includes('版本')
                          ? row.ossId
                          : ''
                      }
                    />
                  )
                }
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
                        : null
                if (choices) {
                  return (
                    <ChoiceField
                      key={key}
                      field={key}
                      initial={props.defaultValue}
                      options={choices}
                    />
                  )
                }
                return (
                  <label key={key} className="grid gap-1 text-supporting text-foreground">
                    <span className="font-medium">
                      {FIELD_NAMES[key]}
                      {props.required ? ' *' : '（选填）'}
                    </span>
                    {['items', 'stages', 'files', 'content', 'remark', 'opinion', 'reply'].includes(
                      key,
                    ) ? (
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
              <Button type="submit" size="sm" disabled={busy || uploading}>
                {action.write ? '核对并提交' : '查询'}
              </Button>
            </form>
          )}
          {busy && (
            <p role="status" className="text-supporting text-muted-foreground">
              处理中…
            </p>
          )}
          <FeedbackModal
            open={Boolean(error)}
            tone="error"
            title="操作未完成"
            message={error}
            onDismiss={() => setError('')}
          />
          {result !== undefined &&
            renderResults({
              data: result,
              section: action.child,
              parentId: row.id,
              page,
              change: (n) => void run(action, {}, n),
            })}
        </div>
      )}
    </div>
  )
}
