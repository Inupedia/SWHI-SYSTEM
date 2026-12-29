import { useState, type FormEvent } from 'react'
import { FileText } from '@swhi/system-ui/icons'
import { Button, DatePicker, Input, ScrollArea, SelectControl, Textarea, ToneBadge } from '@swhi/system-ui'
import { Empty, FormField, SectionHeading, Select } from '@swhi/system-ui/patterns'
import type { DesignMemo, FieldIssue, FieldServiceLog } from '@/types/domain'

interface FieldLogsAndMemosPanelProps {
  search: string
  issues: FieldIssue[]
  logs: FieldServiceLog[]
  visibleLogs: FieldServiceLog[]
  memos: DesignMemo[]
  visibleMemos: DesignMemo[]
  peopleById: Map<string, string>
  onAddLog: (input: { date: string; weather: string; content: string; issueId: string }) => void
  onAddMemo: (input: {
    issueId: string
    recipient: string
    content: string
    checkedBy: string
    issuedBy: string
  }) => void
}

export function FieldLogsAndMemosPanel({
  search,
  issues,
  logs,
  visibleLogs,
  memos,
  visibleMemos,
  peopleById,
  onAddLog,
  onAddMemo,
}: FieldLogsAndMemosPanelProps) {
  const [logForm, setLogForm] = useState({ date: '', weather: '晴', content: '', issueId: '' })
  const [memoForm, setMemoForm] = useState({ issueId: '', recipient: '', content: '', checkedBy: '', issuedBy: '' })

  const saveLog = (event: FormEvent) => {
    event.preventDefault()
    onAddLog(logForm)
    setLogForm({ date: '', weather: '晴', content: '', issueId: '' })
  }

  const saveMemo = (event: FormEvent) => {
    event.preventDefault()
    onAddMemo(memoForm)
    setMemoForm({ issueId: '', recipient: '', content: '', checkedBy: '', issuedBy: '' })
  }

  return (
    <ScrollArea className="h-full min-h-0" contentClassName="grid items-start gap-5 p-4 lg:grid-cols-2">
      <section aria-label="工程设代日志" className="min-w-0 space-y-4">
        <SectionHeading title="工程设代日志" badge={<ToneBadge tone="brand">{logs.length} 条</ToneBadge>} />
        <form className="space-y-4 rounded-xl border border-border bg-card p-4" onSubmit={saveLog}>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="记录日期" htmlFor="field-log-date" required>
              <DatePicker
                id="field-log-date"
                value={logForm.date}
                onChange={(nextDate) => setLogForm((current) => ({ ...current, date: nextDate }))}
                required
                className="w-full"
              />
            </FormField>
            <Select
              label="天气"
              value={logForm.weather}
              onChange={(value) => setLogForm((current) => ({ ...current, weather: value }))}
              options={['晴', '阴', '雨', '雪', '雾', '风'].map((value) => ({ value, label: value }))}
            />
          </div>
          <FormField label="工作日志正文" htmlFor="field-log-content" required>
            <Textarea
              id="field-log-content"
              value={logForm.content}
              onChange={(event) => setLogForm((current) => ({ ...current, content: event.target.value }))}
              required
              className="min-h-24 text-control"
            />
          </FormField>
          <Select
            label="关联问题"
            className="w-full"
            value={logForm.issueId}
            onChange={(value) => setLogForm((current) => ({ ...current, issueId: value }))}
            options={[
              { value: '', label: '不关联具体问题' },
              ...issues.map((item) => ({ value: item.id, label: `${item.issueNo} · ${item.title}` })),
            ]}
          />
          <Button type="submit">保存设代日志</Button>
        </form>

        <div className="space-y-2.5">
          {visibleLogs.map((log) => (
            <article key={log.id} className="rounded-xl border border-border bg-card p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-control font-semibold text-foreground">
                  {log.date} · {log.weather}
                </strong>
                <small className="text-supporting text-muted-foreground">
                  {peopleById.get(log.authorId)} · {log.issueIds.length} 个关联问题
                </small>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap break-words text-control leading-relaxed text-muted-foreground">
                {log.content}
              </p>
              <span className="mt-1.5 block text-supporting text-muted-foreground">
                {log.issueIds
                  .map((id) => issues.find((item) => item.id === id)?.issueNo)
                  .filter(Boolean)
                  .join('、') || '未关联问题'}
              </span>
            </article>
          ))}
          {!visibleLogs.length ? (
            <Empty
              title={search.trim() ? '没有匹配的设代日志' : '暂无设代日志'}
              detail="记录日期、天气、工作内容和关联问题。"
              className="min-h-[200px]"
            />
          ) : null}
        </div>
      </section>

      <aside aria-label="工程设代备忘录" className="min-w-0 space-y-4">
        <SectionHeading
          title="工程设代备忘录"
          badge={<ToneBadge tone="neutral">{memos.length} 份</ToneBadge>}
          icon={FileText}
        />
        <form className="space-y-4 rounded-xl border border-border bg-card p-4" onSubmit={saveMemo}>
          <FormField label="关联问题">
            <SelectControl
              label="备忘录关联问题"
              width="full"
              value={memoForm.issueId}
              onChange={(value) => setMemoForm((current) => ({ ...current, issueId: value }))}
              options={[
                { value: '', label: '选择问题记录' },
                ...issues.map((item) => ({ value: item.id, label: `${item.issueNo} · ${item.title}` })),
              ]}
            />
          </FormField>
          <FormField label="收件单位" htmlFor="field-memo-recipient" required>
            <Input
              id="field-memo-recipient"
              value={memoForm.recipient}
              onChange={(event) => setMemoForm((current) => ({ ...current, recipient: event.target.value }))}
              required
            />
          </FormField>
          <FormField label="备忘录正文" htmlFor="field-memo-content" required>
            <Textarea
              id="field-memo-content"
              value={memoForm.content}
              onChange={(event) => setMemoForm((current) => ({ ...current, content: event.target.value }))}
              required
              className="min-h-24 text-control"
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="校核记录" htmlFor="field-memo-checked" required>
              <Input
                id="field-memo-checked"
                value={memoForm.checkedBy}
                onChange={(event) => setMemoForm((current) => ({ ...current, checkedBy: event.target.value }))}
                required
              />
            </FormField>
            <FormField label="签发记录" htmlFor="field-memo-issued" required>
              <Input
                id="field-memo-issued"
                value={memoForm.issuedBy}
                onChange={(event) => setMemoForm((current) => ({ ...current, issuedBy: event.target.value }))}
                required
              />
            </FormField>
          </div>
          <Button variant="outline" type="submit">
            保存备忘录
          </Button>
        </form>

        <div className="space-y-2.5">
          {visibleMemos.map((memo) => (
            <article key={memo.id} className="rounded-xl border border-border bg-muted/30 p-3.5">
              <strong className="block break-words text-control font-semibold text-foreground">
                {memo.recipient}
              </strong>
              <p className="mt-1.5 whitespace-pre-wrap break-words text-control leading-relaxed text-muted-foreground">
                {memo.content}
              </p>
              <small className="mt-1.5 block text-supporting text-muted-foreground">
                拟稿 {peopleById.get(memo.preparedBy) ?? memo.preparedBy} · 校核 {memo.checkedBy} · 签发 {memo.issuedBy}
              </small>
            </article>
          ))}
          {!visibleMemos.length ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-supporting leading-relaxed text-muted-foreground">
              备忘录需关联现场问题，固定保留拟稿、校核与签发信息。
            </p>
          ) : null}
        </div>
      </aside>
    </ScrollArea>
  )
}
