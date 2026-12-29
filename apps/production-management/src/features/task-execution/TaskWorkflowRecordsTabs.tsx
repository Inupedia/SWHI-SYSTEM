import { FileText } from '@swhi/system-ui/icons'
import { ToneBadge } from '@swhi/system-ui'
import { Empty, SectionHeading, Status } from '@swhi/system-ui/patterns'
import { dateText } from '@/app/utils'
import type { TaskReviewOpinion, TaskSubmission, TaskWorkflowEvent } from '@/types/domain'
import { bytes } from './execution-helpers'

export function TaskWorkflowFilesTab({
  submissions,
  opinions,
  peopleById,
}: {
  submissions: TaskSubmission[]
  opinions: TaskReviewOpinion[]
  peopleById: Map<string, string>
}) {
  return (
    <>
      <SectionHeading title="成果版本" actions={<ToneBadge tone="neutral">{submissions.length} 个批次</ToneBadge>} />
      {submissions.length ? (
        submissions.map((submission) => (
          <article key={submission.id} className="rounded-lg border border-border p-3">
            <header className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2">
              <div className="min-w-0">
                <strong className="text-control font-semibold text-foreground">{submission.versionNo}</strong>
                <span className="ml-2 text-supporting text-muted-foreground">{submission.purpose}</span>
              </div>
              <small className="text-supporting text-muted-foreground">
                {peopleById.get(submission.submitterId) ?? '项目成员'} · {dateText(submission.submittedAt)}
              </small>
            </header>
            <p className="py-2 text-control leading-relaxed text-muted-foreground">{submission.summary}</p>
            <ul className="divide-y divide-border rounded-md border border-border">
              {submission.files.map((file) => (
                <li key={file.id} className="flex items-center gap-2 px-3 py-2 text-control">
                  <FileText size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block break-all">{file.filename}</span>
                    <small className="block text-supporting text-muted-foreground">{file.changeNote || '无版本说明'}</small>
                  </span>
                  <em className="text-supporting not-italic tabular text-muted-foreground">{bytes(file.size)}</em>
                </li>
              ))}
            </ul>
          </article>
        ))
      ) : (
        <Empty title="尚无正式成果提交" detail="开始设计后可上传首轮成果，协作草稿不会显示为正式版本。" />
      )}
      <div className="border-t border-border pt-4">
        <SectionHeading title="校审意见与处理记录" actions={<ToneBadge tone="neutral">{opinions.length} 条</ToneBadge>} />
      </div>
      {opinions.length ? (
        opinions.map((item) => (
          <article key={item.id} className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center gap-2 text-supporting text-muted-foreground">
              <Status value={item.status} />
              <span>
                {item.reviewerRole} · {peopleById.get(item.reviewerId) ?? '项目成员'}
              </span>
            </div>
            <strong className="block text-control font-semibold leading-relaxed text-foreground">{item.content}</strong>
            <small className="block text-supporting text-muted-foreground">
              {item.location || '未标位置'} · {dateText(item.createdAt)}
            </small>
            {item.response && (
              <p className="rounded-md bg-muted/50 px-3 py-2 text-control leading-relaxed">
                <b className="font-medium text-foreground">设计回复：</b>
                {item.response}
              </p>
            )}
            {item.verifiedBy && (
              <p className="text-supporting text-muted-foreground">
                审查核验：{peopleById.get(item.verifiedBy) ?? '审查主办'}
                {item.verifiedAt ? ` · ${dateText(item.verifiedAt)}` : ''}
              </p>
            )}
          </article>
        ))
      ) : (
        <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-supporting text-muted-foreground">
          暂无校审意见；校核或审查意见保存后会在此留痕。
        </p>
      )}
    </>
  )
}

export function TaskWorkflowHistoryTab({
  events,
  peopleById,
}: {
  events: TaskWorkflowEvent[]
  peopleById: Map<string, string>
}) {
  return (
    <>
      <SectionHeading title="任务流转" actions={<ToneBadge tone="neutral">{events.length} 条</ToneBadge>} />
      {events.length ? (
        <ol className="space-y-3">
          {events.map((event) => (
            <li key={event.id} className="flex gap-3">
              <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary/70" aria-hidden="true" />
              <div className="min-w-0 border-b border-border pb-3 last:border-b-0 last:pb-0">
                <strong className="block text-control font-semibold text-foreground">{event.action}</strong>
                <p className="mt-0.5 text-control leading-relaxed text-muted-foreground">{event.detail}</p>
                <small className="mt-1 block text-supporting text-muted-foreground">
                  {peopleById.get(event.actorId) ?? '系统记录'} · {dateText(event.createdAt)}
                </small>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <Empty title="暂无流转记录" detail="任务状态推进后，操作人与时间会记录在这里。" />
      )}
    </>
  )
}
