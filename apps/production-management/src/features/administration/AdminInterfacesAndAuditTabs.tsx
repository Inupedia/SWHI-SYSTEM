import { useState } from 'react'
import { RefreshCw } from '@swhi/system-ui/icons'
import {
  Button,
  Input,
  PageToolbar,
  Panel,
  SearchInput,
  SelectControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
} from '@swhi/system-ui'
import { Empty, FormField, SectionHeading, Status, TableViewport } from '@swhi/system-ui/patterns'
import type {
  BusinessAuditEvent,
  InterfaceJob,
  Person,
  SystemConfigRelease,
} from '@/types/domain'
import { AuditLogDetailTrigger } from '../AuditLogModal'

const AUDIT_MODULES = ['交付', '归档', '关闭', '空间', '配置', '接口', '权限']

function formatDateTime(value: string) {
  return value.slice(0, 16).replace('T', ' ')
}

export interface AdminInterfacesTabProps {
  activeVersion?: SystemConfigRelease
  jobs: InterfaceJob[]
  isAdmin: boolean
  onSaveInterface: (interfaceId: string, mode: '接口' | '归口登记', endpoint: string) => void
  onSimulateDuplicateNotification: (jobId: string) => void
  onRetryInterfaceJob: (jobId: string, kind?: InterfaceJob['kind']) => void
}

export function AdminInterfacesTab({
  activeVersion,
  jobs,
  isAdmin,
  onSaveInterface,
  onSimulateDuplicateNotification,
  onRetryInterfaceJob,
}: AdminInterfacesTabProps) {
  const [endpointValues, setEndpointValues] = useState<Record<string, string>>({})
  const editable = isAdmin && activeVersion?.status === '草稿'

  return (
    <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
      <Panel className="overflow-hidden">
        <div className="border-b border-border p-4">
          <SectionHeading title="接口独立运行设置" />
        </div>
        <div className="divide-y divide-border">
          {activeVersion?.interfaceModes.map((item) => {
            const currentEndpoint = endpointValues[item.id] ?? item.endpoint
            return (
              <article className="space-y-3 p-4" key={item.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <strong className="block text-control font-semibold text-foreground">
                      {item.id} · {item.name}
                    </strong>
                    <small className="text-supporting text-muted-foreground">当前状态 · {item.status}</small>
                  </div>
                  <Status value={item.status} />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="运行模式">
                    <SelectControl
                      label={`${item.name}运行模式`}
                      value={item.mode}
                      disabled={!editable}
                      onChange={(value) =>
                        onSaveInterface(item.id, value as '接口' | '归口登记', currentEndpoint)
                      }
                      options={['接口', '归口登记'].map((value) => ({ value, label: value }))}
                      width="full"
                    />
                  </FormField>
                  <FormField label="接口地址（可空）" htmlFor={`admin-endpoint-${item.id}`}>
                    <Input
                      id={`admin-endpoint-${item.id}`}
                      disabled={!editable}
                      value={currentEndpoint}
                      onChange={(event) =>
                        setEndpointValues((current) => ({ ...current, [item.id]: event.target.value }))
                      }
                      placeholder="https://..."
                    />
                  </FormField>
                </div>
                {editable ? (
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => onSaveInterface(item.id, item.mode, currentEndpoint)}
                  >
                    保存接口设置
                  </Button>
                ) : null}
                <small className="block text-supporting leading-relaxed text-muted-foreground">
                  连接状态由真实接口健康检查更新；当前页面不探测或调用外部地址。
                </small>
              </article>
            )
          })}
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border p-4">
          <SectionHeading title="接口与通知任务" />
          <ToneBadge tone="warning">{jobs.filter((job) => job.status === '待重试').length} 待处理</ToneBadge>
        </div>
        {jobs.length ? (
          <TableViewport aria-label="接口与通知任务，可横向滚动查看全部列">
            <Table containerProps={null} className="min-w-[1080px] text-control">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">接口 / 业务对象</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>尝试与更新</TableHead>
                  <TableHead>说明</TableHead>
                  <TableHead>幂等核对</TableHead>
                  <TableHead className="pr-4 text-right">
                    <span className="sr-only">操作</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell className="pl-4 align-top">
                      <strong className="block font-mono text-supporting font-medium text-foreground">
                        {job.interfaceId} · {job.businessId}
                      </strong>
                      <span className="mt-0.5 block text-supporting text-muted-foreground">{job.kind}</span>
                    </TableCell>
                    <TableCell className="align-top">
                      <Status value={job.status} />
                    </TableCell>
                    <TableCell className="tabular align-top text-supporting text-muted-foreground">
                      {job.attempts} 次尝试
                      <span className="mt-0.5 block">{formatDateTime(job.updatedAt)}</span>
                    </TableCell>
                    <TableCell className="max-w-[320px] whitespace-normal align-top text-control leading-relaxed text-muted-foreground">
                      {job.message}
                    </TableCell>
                    <TableCell className="align-top">
                      {job.kind === '通知补发' ? (
                        <div className="grid gap-0.5 text-supporting text-muted-foreground" aria-label="幂等核对">
                          <span>
                            幂等键 <strong className="font-mono text-foreground">{job.idempotencyKey}</strong>
                          </span>
                          <span>
                            业务记录 <strong className="tabular text-foreground">{job.businessRecordCount ?? 1}</strong>{' '}
                            · 关联待办 <strong className="tabular text-foreground">{job.todoCount ?? 1}</strong>
                          </span>
                          <span>
                            重复提交 <strong className="tabular text-foreground">{job.duplicateSubmissions ?? 0} 次</strong>
                          </span>
                        </div>
                      ) : (
                        <span className="text-supporting text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="pr-4 text-right align-top">
                      <div className="flex flex-wrap justify-end gap-2">
                        {isAdmin &&
                        job.kind === '通知补发' &&
                        job.notificationStatus === '待补发' &&
                        job.status === '待重试' ? (
                          <>
                            <Button
                              variant="outline"
                              size="xs"
                              type="button"
                              className="gap-1.5"
                              onClick={() => onSimulateDuplicateNotification(job.id)}
                            >
                              <RefreshCw size={13} />
                              校验同幂等键重复提交
                            </Button>
                            <Button
                              variant="outline"
                              size="xs"
                              type="button"
                              className="gap-1.5"
                              onClick={() => onRetryInterfaceJob(job.id, job.kind)}
                            >
                              <RefreshCw size={13} />
                              执行通知补发
                            </Button>
                          </>
                        ) : null}
                        {isAdmin && job.kind !== '通知补发' && job.status === '待重试' ? (
                          <Button
                            variant="outline"
                            size="xs"
                            type="button"
                            className="gap-1.5"
                            onClick={() => onRetryInterfaceJob(job.id, job.kind)}
                          >
                            <RefreshCw size={13} />
                            提交重试请求
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableViewport>
        ) : (
          <div className="p-4">
            <Empty
              fill
              title="没有失败任务"
              detail="正式接口接入后，失败消息和重试状态会由任务服务维护。"
            />
          </div>
        )}
      </Panel>
    </div>
  )
}

export interface AdminAuditTabProps {
  auditEvents: BusinessAuditEvent[]
  people: Person[]
  auditSearch: string
  onAuditSearchChange: (value: string) => void
  auditModule: string
  onAuditModuleChange: (value: string) => void
}

export function AdminAuditTab({
  auditEvents,
  people,
  auditSearch,
  onAuditSearchChange,
  auditModule,
  onAuditModuleChange,
}: AdminAuditTabProps) {
  return (
    <Panel className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border p-4">
        <SectionHeading title="业务与配置审计" />
        <ToneBadge tone="brand">{auditEvents.length} 条</ToneBadge>
      </div>
      <PageToolbar
        variant="attached"
        search={
          <SearchInput
            id="admin-audit-search"
            aria-label="对象 / 操作搜索"
            placeholder="输入对象 ID、动作或摘要"
            value={auditSearch}
            onValueChange={onAuditSearchChange}
          />
        }
        filters={
          <>
            <SelectControl
              label="审计模块"
              value={auditModule}
              onChange={onAuditModuleChange}
              options={[
                { value: '', label: '全部模块' },
                ...AUDIT_MODULES.map((value) => ({ value, label: value })),
              ]}
              width="standard"
            />
            {auditModule ? (
              <Button type="button" variant="ghost" onClick={() => onAuditModuleChange('')}>
                重置
              </Button>
            ) : null}
          </>
        }
      />
      {auditEvents.length ? (
        <TableViewport aria-label="业务与配置审计记录">
          <Table containerProps={null} className="min-w-[920px] text-control">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">时间</TableHead>
                <TableHead>模块</TableHead>
                <TableHead>对象 ID</TableHead>
                <TableHead>操作</TableHead>
                <TableHead>操作者</TableHead>
                <TableHead>摘要</TableHead>
                <TableHead className="pr-4 text-right">详情</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {auditEvents.map((event) => {
                const actorName = people.find((p) => p.id === event.actorId)?.name ?? event.actorId
                return (
                  <TableRow key={event.id}>
                    <TableCell className="tabular pl-4 text-supporting text-muted-foreground">
                      {formatDateTime(event.createdAt)}
                    </TableCell>
                    <TableCell>{event.module}</TableCell>
                    <TableCell className="font-mono text-supporting">{event.objectId}</TableCell>
                    <TableCell>{event.action}</TableCell>
                    <TableCell>{actorName}</TableCell>
                    <TableCell className="max-w-[280px] truncate text-supporting text-muted-foreground">
                      {event.detail}
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      <AuditLogDetailTrigger event={event} actorName={actorName} />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableViewport>
      ) : (
        <div className="p-4">
          <Empty fill title="没有匹配审计记录" detail="调整模块或对象过滤条件。" />
        </div>
      )}
    </Panel>
  )
}
