import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Archive, FileText, PackageCheck, Printer, Upload } from '@swhi/system-ui/icons'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Empty, Panel, SectionHeading, Select, Status, ToneBadge } from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { FileInput } from '@swhi/system-ui/ui/file-input'
import { Input } from '@swhi/system-ui/ui/input'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import {
  listDeliverableWorkPackages,
  operateDeliverableWorkPackage,
  submitDeliverableWorkPackage,
} from '@/services/v12-workflows'
import type { Discipline, Person } from '@/types/domain'

const SAMPLE_DELIVERABLE_FILES = [
  { filename: '初步设计成果报告_送审稿.pdf', size: 4_820_000, changeNote: '预置样例成果文件' },
  { filename: '主要水工建筑物设计图纸汇编.dwg', size: 12_400_000, changeNote: '预置样例图纸' },
]

export function DeliverableWorkPackagesPanel({
  projectId,
  stageId,
  actorId,
  disciplines,
  people,
  onMutated,
}: {
  projectId: string
  stageId: string
  actorId: string
  disciplines: Discipline[]
  people: Person[]
  onMutated?: () => void
}) {
  const [version, setVersion] = useState(0)
  const items = listDeliverableWorkPackages(projectId, stageId)
  const [title, setTitle] = useState('')
  const [disciplineId, setDisciplineId] = useState(disciplines[0]?.id ?? 'hydro')
  const [targetItemId, setTargetItemId] = useState('')
  const [pickedFiles, setPickedFiles] = useState<Array<{ filename: string; size: number; changeNote?: string }>>([])

  void version
  const refresh = () => {
    setVersion((v) => v + 1)
    onMutated?.()
  }

  const discById = new Map(disciplines.map((d) => [d.id, d.name]))
  const peopleById = new Map(people.map((p) => [p.id, p.name]))

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    try {
      submitDeliverableWorkPackage(
        projectId,
        stageId,
        {
          itemId: targetItemId || undefined,
          disciplineId,
          title: title || items.find((i) => i.id === targetItemId)?.title || '专业成果工作包',
          files: pickedFiles,
        },
        actorId,
      )
      setTitle('')
      setTargetItemId('')
      setPickedFiles([])
      refresh()
      notify.success('成果已提交至待交付列表', {
        description: '提交成果不直接标记已交付或已归档；后续请分别办理交付与归档，修订会自动新增版本。',
      })
    } catch (error) {
      notify.error(messageOf(error, '成果提交失败'))
    }
  }

  const handleOperate = (id: string, op: '交付' | '归档') => {
    try {
      const updated = operateDeliverableWorkPackage(id, op, actorId)
      refresh()
      notify.success(
        op === '交付'
          ? `已完成交付（引用版本 ${updated.versionNo}）`
          : `已完成归档（引用版本 ${updated.versionNo}，档号 ${updated.linkedArchiveId}）`,
      )
    } catch (error) {
      notify.error(messageOf(error, `${op}操作失败`))
    }
  }

  return (
    <Panel className="space-y-4 p-4">
      <SectionHeading
        level={3}
        title="成果工作包提交与分步交付／归档"
        icon={PackageCheck}
        badge={<ToneBadge tone="brand">{items.length} 项</ToneBadge>}
        description="专业负责人上传并提交成果进入待处理列表；交付与归档分别操作并锁定具体版本，修订新增版本不覆盖历史引用。"
      />

      <form onSubmit={handleSubmit} className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3.5 sm:grid-cols-2">
        <Select
          label="目标工作包（新增或修订提交）"
          value={targetItemId}
          onChange={(val) => {
            setTargetItemId(val)
            const matched = items.find((i) => i.id === val)
            if (matched) {
              setTitle(matched.title)
              setDisciplineId(matched.disciplineId)
            }
          }}
          options={[
            { value: '', label: '新建成果提交记录' },
            ...items.map((item) => ({
              value: item.id,
              label: `${item.title}（当前 ${item.versionNo} · ${item.status}）`,
            })),
          ]}
        />
        <Select
          label="专业"
          value={disciplineId}
          onChange={setDisciplineId}
          options={disciplines.map((d) => ({ value: d.id, label: d.name }))}
        />
        <FormField label="成果名称" htmlFor="deliv-wp-title" className="sm:col-span-2">
          <Input
            id="deliv-wp-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：溢洪道初步设计计算书及施工图汇编"
          />
        </FormField>
        <div className="space-y-2 sm:col-span-2">
          <FormField label="选择成果文件或预置样例" htmlFor="deliv-wp-files">
            <FileInput
              id="deliv-wp-files"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []).map((f) => ({
                  filename: f.name,
                  size: f.size,
                  changeNote: '本地成果文件',
                }))
                if (files.length) setPickedFiles((prev) => [...prev, ...files])
              }}
            />
          </FormField>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-supporting text-muted-foreground">预置样例：</span>
            {SAMPLE_DELIVERABLE_FILES.map((sample) => (
              <Button
                key={sample.filename}
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  setPickedFiles((prev) =>
                    prev.some((f) => f.filename === sample.filename) ? prev : [...prev, sample],
                  )
                }
              >
                + {sample.filename}
              </Button>
            ))}
          </div>
          {pickedFiles.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {pickedFiles.map((f) => (
                <ToneBadge key={f.filename}>
                  <FileText size={11} aria-hidden="true" />
                  {f.filename}
                </ToneBadge>
              ))}
            </div>
          )}
        </div>
        <div className="sm:col-span-2 flex justify-end">
          <Button type="submit" size="sm" className="gap-1.5">
            <Upload size={14} />
            {targetItemId ? '提交修订新版本' : '模拟提交成果'}
          </Button>
        </div>
      </form>

      {items.length ? (
        <div className="space-y-2.5">
          {items.map((item) => (
            <article key={item.id} className="space-y-2 rounded-xl border border-border bg-card p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-control font-semibold text-foreground">{item.title}</strong>
                  <ToneBadge tone="info">{item.versionNo}</ToneBadge>
                  <Status value={item.status} />
                  <ToneBadge tone="neutral">{discById.get(item.disciplineId) ?? item.disciplineId}</ToneBadge>
                </div>
                <span className="text-supporting text-muted-foreground">
                  负责人：{peopleById.get(item.leadId) ?? item.leadId}
                </span>
              </div>
              {item.files.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {item.files.map((f) => (
                    <ToneBadge key={f.id}>
                      {f.versionNo} · {f.filename}
                    </ToneBadge>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={item.status === '待提交'}
                  onClick={() => handleOperate(item.id, '交付')}
                  className="gap-1"
                >
                  <PackageCheck size={13} />
                  办理交付（锁定 {item.versionNo}）
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={item.status === '待提交'}
                  onClick={() => handleOperate(item.id, '归档')}
                  className="gap-1"
                >
                  <Archive size={13} />
                  办理归档（锁定 {item.versionNo}）
                </Button>
                <Button asChild size="xs" variant="ghost" className="gap-1">
                  <Link to={`/projects/${projectId}/stages/${stageId}/forms/025${item.linkedDeliveryBatchId ? `?source=${item.linkedDeliveryBatchId}` : ''}`}>
                    <Printer size={13} />
                    打印成果清单（表025）
                  </Link>
                </Button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title="尚无成果工作包提交记录"
          detail="策划发布「成果」类型工作包后自动汇入，也可由专业负责人在此直接选择成果文件模拟提交。"
          className="min-h-[120px]"
        />
      )}
    </Panel>
  )
}
