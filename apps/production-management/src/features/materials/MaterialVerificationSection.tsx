import { FormField } from '@swhi/system-ui/patterns/form'
import { SectionHeading, Select, Status } from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { Label } from '@swhi/system-ui/ui/label'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import type { MaterialDetailResult } from '@/services/materials'

export function VerificationForm({
  actorId,
  people,
  value,
  setValue,
  result,
  setResult,
  disposition,
  setDisposition,
  selectedPeople,
  setSelectedPeople,
  busy,
  onSubmit,
}: {
  actorId: string
  people: { id: string; name: string; department: string }[]
  value: string
  setValue: (value: string) => void
  result: '合格' | '不合格'
  setResult: (value: '合格' | '不合格') => void
  disposition: '退回' | '待补充' | '其他'
  setDisposition: (value: '退回' | '待补充' | '其他') => void
  selectedPeople: string[]
  setSelectedPeople: (value: string[]) => void
  busy: boolean
  onSubmit: () => void
}) {
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <SectionHeading level={3} title="提交材料验证" />
      <FormField label="验证内容／问题" htmlFor="material-verification-content" required>
        <Textarea
          id="material-verification-content"
          rows={3}
          maxLength={10000}
          className="min-h-20 text-control"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="记录核对范围、发现的问题或合格结论"
        />
      </FormField>
      <div className="flex flex-wrap items-end gap-2">
        <Select
          label="验证结论"
          size="compact"
          value={result}
          onChange={(next) => setResult(next as '合格' | '不合格')}
          options={['合格', '不合格'].map((option) => ({ value: option, label: option }))}
        />
        {result === '不合格' && (
          <Select
            label="处理方式"
            size="standard"
            value={disposition}
            onChange={(next) => setDisposition(next as '退回' | '待补充' | '其他')}
            options={['退回', '待补充', '其他'].map((option) => ({
              value: option,
              label: option,
            }))}
          />
        )}
        <Button
          type="button"
          className="h-10"
          disabled={busy || !value.trim() || selectedPeople.length === 0}
          onClick={onSubmit}
        >
          保存验证记录
        </Button>
      </div>
      <fieldset className="grid gap-2">
        <legend className="text-supporting font-medium tracking-wide text-muted-foreground">
          参加验证人员
          <span className="text-danger" aria-hidden="true">
            {' '}
            *
          </span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {people.map((person) => (
            <div key={person.id} className="flex items-center gap-2">
              <Checkbox
                id={`verification-person-${person.id}`}
                checked={selectedPeople.includes(person.id)}
                onCheckedChange={(checked) =>
                  setSelectedPeople(
                    checked === true
                      ? [...selectedPeople, person.id]
                      : selectedPeople.filter((id) => id !== person.id),
                  )
                }
              />
              <Label htmlFor={`verification-person-${person.id}`} className="text-control font-normal text-foreground">
                {person.name} · {person.department}
              </Label>
            </div>
          ))}
        </div>
      </fieldset>
      <small className="block text-supporting leading-relaxed text-muted-foreground">
        当前模拟验证人为 {people.find((person) => person.id === actorId)?.name ?? '当前身份'}
        ；正式岗位、签名及签署证据待业务配置。
      </small>
    </section>
  )
}

export function VerificationHistory({
  detail,
  people,
}: {
  detail: MaterialDetailResult
  people: { id: string; name: string }[]
}) {
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <SectionHeading level={3} title="验证历史" />
      <ol className="space-y-2">
        {detail.verifications.map((verification) => (
          <li className="rounded-lg border border-border bg-card p-3" key={verification.id}>
            <div className="flex flex-wrap items-center gap-2">
              <Status value={verification.result} />
              <span className="text-supporting text-muted-foreground">
                {people.find((person) => person.id === verification.verifierId)?.name ?? '未知人员'} ·{' '}
                {new Date(verification.createdAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}
              </span>
            </div>
            <p className="mt-1.5 text-control leading-relaxed text-foreground">{verification.content}</p>
            <small className="mt-1 block text-supporting leading-relaxed text-muted-foreground">
              处理方式：{verification.disposition} · 版本：
              {verification.documentVersionIds
                .map(
                  (id) =>
                    `V${
                      detail.documents
                        .flatMap((doc) => doc.versions)
                        .find((version) => version.id === id)?.number ?? '?'
                    }`,
                )
                .join('、')}
            </small>
            {verification.supersedesId && (
              <small className="mt-0.5 block text-supporting text-muted-foreground">
                复验记录，承接上一条验证记录
              </small>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
