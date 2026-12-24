import { Button, LogDialog, ToneBadge } from '@swhi/system-ui'
import { Eye } from '@swhi/system-ui/icons'
import { useState } from 'react'

export interface AuditLogRecord {
  id: string
  createdAt: string
  module: string
  objectId: string
  action: string
  actorId: string
  detail: string
}

export function AuditLogDetailTrigger({
  event,
  actorName,
}: {
  event: AuditLogRecord
  actorName: string
}) {
  const [open, setOpen] = useState(false)
  const timestamp = event.createdAt.slice(0, 19).replace('T', ' ')
  const rawReport = [
    `时间: ${timestamp}`,
    `模块: ${event.module}`,
    `对象 ID: ${event.objectId}`,
    `操作: ${event.action}`,
    `操作者: ${actorName} (${event.actorId})`,
    `摘要:\n${event.detail}`,
  ].join('\n')

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="md"
        onClick={() => setOpen(true)}
        aria-label={`查看审计日志详情：${event.action}`}
      >
        <Eye size={13} aria-hidden="true" />
        日志详情
      </Button>
      <LogDialog
        open={open}
        onOpenChange={setOpen}
        title={`审计日志 · ${event.action}`}
        description={`${event.module} · ${timestamp}`}
        badge={<ToneBadge tone="brand">{event.module}</ToneBadge>}
        entries={[
          {
            id: event.id,
            timestamp,
            level: 'info',
            levelLabel: event.action,
            tag: `${event.objectId} · ${actorName}`,
            message: event.detail,
          },
        ]}
        copyText={rawReport}
        copyLabel="复制审计记录"
        testId={`audit-log-dialog-${event.id}`}
      />
    </>
  )
}
