import { useState } from 'react'
import { LockKeyhole } from '@swhi/system-ui/icons'
import { FormField } from '@swhi/system-ui/patterns/form'
import { SectionHeading, Status } from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { Input } from '@swhi/system-ui/ui/input'
import { Label } from '@swhi/system-ui/ui/label'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import type { MaterialDetailResult } from '@/services/materials'
import type { MaterialRight } from '@/types/domain'
import { materialRights } from './shared'

export function RestrictedMaterial({
  actorId,
  rights,
  setRights,
  reason,
  setReason,
  requests,
  busy,
  onSubmit,
  onWithdraw,
}: {
  actorId: string
  rights: MaterialRight[]
  setRights: (value: MaterialRight[]) => void
  reason: string
  setReason: (value: string) => void
  requests: MaterialDetailResult['requests']
  busy: boolean
  onSubmit: () => void
  onWithdraw: (id: string) => void
}) {
  function toggle(right: MaterialRight, checked: boolean) {
    setRights(checked ? [...new Set([...rights, right])] : rights.filter((item) => item !== right))
  }

  return (
    <div className="space-y-4 rounded-xl border border-warning/25 bg-warning-soft/50 p-4">
      <p className="flex items-start gap-2 text-control leading-relaxed text-warning">
        <LockKeyhole size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        当前身份没有材料查看权。目录仅显示编号、名称、类型和负责人；文件名、内容与备注不会返回。
      </p>
      <fieldset className="grid gap-2">
        <legend className="text-supporting font-medium tracking-wide text-muted-foreground">申请所需权限</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {materialRights.map((right) => (
            <div key={right} className="flex items-center gap-2">
              <Checkbox
                id={`material-right-${right}`}
                checked={rights.includes(right)}
                onCheckedChange={(checked) => toggle(right, checked === true)}
              />
              <Label htmlFor={`material-right-${right}`} className="text-control font-normal text-foreground">
                {right}
                {right === '下载' || right === '上传版本' ? '（同时申请查看）' : ''}
              </Label>
            </div>
          ))}
        </div>
      </fieldset>
      <FormField label="用途说明" htmlFor="material-access-reason" required>
        <Textarea
          id="material-access-reason"
          rows={3}
          maxLength={1000}
          className="min-h-20 text-control"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="说明项目工作需要和使用范围"
        />
      </FormField>
      <Button
        type="button"
        className="h-10"
        disabled={busy || !reason.trim() || rights.length === 0}
        onClick={onSubmit}
      >
        提交权限申请
      </Button>
      {requests.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-control font-semibold text-foreground">我的权限申请</h3>
          {requests.map((request) => (
            <div
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card p-3"
              key={request.id}
            >
              <div className="min-w-0 space-y-1">
                <Status value={request.status} />
                <small className="block text-supporting text-muted-foreground">
                  {request.rights.join('、')} ·{' '}
                  {new Date(request.createdAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}
                </small>
                <p className="text-control leading-relaxed text-foreground">{request.reason}</p>
                {request.decisionNote && (
                  <small className="block text-supporting text-muted-foreground">
                    处理意见：{request.decisionNote}
                  </small>
                )}
              </div>
              {request.status === '待审批' && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 text-muted-foreground"
                  type="button"
                  disabled={busy}
                  onClick={() => onWithdraw(request.id)}
                >
                  撤回
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      <small className="block text-supporting leading-relaxed text-muted-foreground">
        申请由材料负责人处理；负责人不能审批本人申请。当前为前端演示状态。
      </small>
      <span className="sr-only">当前用户 {actorId}</span>
    </div>
  )
}

export function AccessRecords({
  detail,
  actorId,
  people,
  busy,
  onDecide,
  onWithdraw,
  onRevoke,
}: {
  detail: MaterialDetailResult
  actorId: string
  people: { id: string; name: string }[]
  busy: boolean
  onDecide: (id: string, decision: '同意' | '驳回', note: string) => Promise<boolean>
  onWithdraw: (id: string) => void
  onRevoke: (id: string, reason: string) => Promise<boolean>
}) {
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({})
  const [revokeReasons, setRevokeReasons] = useState<Record<string, string>>({})

  const isOwner = detail.material?.ownerId === actorId
  if (!detail.requests.length && !detail.grants.length) return null

  return (
    <section className="space-y-3 border-t border-border pt-4">
      <SectionHeading level={3} title={isOwner ? '权限申请与授权' : '我的权限记录'} />
      {detail.requests.map((request) => {
        const note = decisionNotes[request.id] ?? ''
        return (
          <div className="rounded-lg border border-border bg-card p-3" key={request.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Status value={request.status} />
                  <strong className="text-control font-semibold text-foreground">
                    {people.find((person) => person.id === request.applicantId)?.name ?? '未知人员'}
                  </strong>
                  <span className="text-supporting text-muted-foreground">{request.rights.join('、')}</span>
                </div>
                <small className="block text-supporting leading-relaxed text-muted-foreground">
                  {new Date(request.createdAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })} · 用途：
                  {request.reason}
                </small>
                {request.decisionNote && (
                  <p className="text-supporting leading-relaxed text-muted-foreground">
                    处理意见：{request.decisionNote}
                  </p>
                )}
              </div>
              {isOwner && request.status === '待审批' && request.applicantId !== actorId && (
                <div className="flex flex-wrap items-end gap-2">
                  <Input
                    className="h-9 w-[180px] text-control"
                    aria-label="权限审批意见"
                    value={note}
                    onChange={(event) =>
                      setDecisionNotes((current) => ({ ...current, [request.id]: event.target.value }))
                    }
                    placeholder="驳回时必填"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9"
                    type="button"
                    disabled={busy || !note.trim()}
                    onClick={() =>
                      void onDecide(request.id, '驳回', note).then((ok) => {
                        if (ok) setDecisionNotes((current) => ({ ...current, [request.id]: '' }))
                      })
                    }
                  >
                    驳回
                  </Button>
                  <Button
                    size="sm"
                    className="h-9"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onDecide(request.id, '同意', note).then((ok) => {
                        if (ok) setDecisionNotes((current) => ({ ...current, [request.id]: '' }))
                      })
                    }
                  >
                    同意
                  </Button>
                </div>
              )}
              {!isOwner && request.applicantId === actorId && request.status === '待审批' && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 text-muted-foreground"
                  type="button"
                  disabled={busy}
                  onClick={() => onWithdraw(request.id)}
                >
                  撤回
                </Button>
              )}
            </div>
          </div>
        )
      })}
      {detail.grants.map((grant) => {
        const reason = revokeReasons[grant.id] ?? ''
        return (
          <div
            className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card p-3"
            key={grant.id}
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-control font-semibold text-foreground">
                  {people.find((person) => person.id === grant.personId)?.name ?? '未知人员'}
                </strong>
                <span className="text-supporting text-muted-foreground">{grant.rights.join('、')}</span>
              </div>
              <small className="block text-supporting text-muted-foreground">
                有效期至{' '}
                {new Date(grant.grantEnd).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })}
                {grant.revokedAt ? ` · 已撤销：${grant.revokeReason ?? ''}` : ''}
              </small>
            </div>
            {isOwner && !grant.revokedAt && (
              <div className="flex flex-wrap items-end gap-2">
                <Input
                  className="h-9 w-[160px] text-control"
                  aria-label={`${people.find((person) => person.id === grant.personId)?.name ?? '人员'}授权撤销原因`}
                  value={reason}
                  onChange={(event) =>
                    setRevokeReasons((current) => ({ ...current, [grant.id]: event.target.value }))
                  }
                  placeholder="撤销原因"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 text-danger hover:bg-danger-soft hover:text-danger"
                  type="button"
                  disabled={busy || !reason.trim()}
                  onClick={() =>
                    void onRevoke(grant.id, reason).then((ok) => {
                      if (ok) setRevokeReasons((current) => ({ ...current, [grant.id]: '' }))
                    })
                  }
                >
                  撤销授权
                </Button>
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
