import {
  Panel,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
} from '@swhi/system-ui'
import {
  ApprovalTimeline,
  Notice,
  SectionHeading,
  Status,
  TableViewport,
  type ApprovalStepState,
} from '@swhi/system-ui/patterns'
import type { ProjectApplication } from '@/types/domain'

function snapshotMaterialReferences(content: string) {
  try {
    const snapshot = JSON.parse(content) as {
      relatedMaterialReferences?: {
        materialNo: string
        materialName: string
        files: { documentName: string; version: number }[]
      }[]
    }
    return (snapshot.relatedMaterialReferences ?? []).map((reference) => ({
      id: reference.materialNo,
      label: `${reference.materialNo} · ${reference.materialName}`,
      files: reference.files.map((file) => `${file.documentName} · V${file.version}`),
    }))
  } catch {
    return []
  }
}

function approvalStepState(state: ProjectApplication['approvalSteps'][number]['state']): ApprovalStepState {
  if (state === '已同意') return 'done'
  if (state === '已退回') return 'rejected'
  if (state === '待处理') return 'current'
  return 'pending'
}

export function ApprovalHistory({ application, people }: { application: ProjectApplication; people: { id: string; name: string }[] }) {
  const rounds = [...new Set([
    ...application.submissionSnapshots.map((item) => item.round),
    ...application.approvalSteps.map((item) => item.round),
  ])].sort((a, b) => a - b)
  if (!rounds.length && !application.withdrawalHistory.length) return null
  return (
    <Panel className="overflow-hidden">
      <div className="border-b border-border p-4">
        <SectionHeading
          title="审批记录"
          actions={<ToneBadge tone="neutral">{rounds.length} 轮</ToneBadge>}
        />
      </div>
      <div className="divide-y divide-border">
        {rounds.map((round) => {
          const snapshot = application.submissionSnapshots.find((item) => item.round === round)
          const references = snapshot ? snapshotMaterialReferences(snapshot.content) : []
          const steps = application.approvalSteps
            .filter((step) => step.round === round)
            .sort((a, b) => a.order - b.order)
          return (
            <section className="space-y-2.5 p-4" key={`${application.id}-round-${round}`} aria-label={`第 ${round} 轮审批记录`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-control font-semibold text-foreground">第 {round} 轮</strong>
                <span className="text-supporting text-muted-foreground">
                  {snapshot ? new Date(snapshot.submittedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) : '提交快照待补录'}
                </span>
              </div>
              {references.length > 0 && (
                <ul className="space-y-1.5 rounded-xl bg-surface-secondary p-3">
                  {references.map((reference) => (
                    <li key={`${round}-${reference.id}`}>
                      <strong className="block text-control font-medium text-foreground">{reference.label}</strong>
                      <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">{reference.files.join('；')}</span>
                    </li>
                  ))}
                </ul>
              )}
              {steps.length > 0 && (
                <ApprovalTimeline
                  label={`第 ${round} 轮审批过程`}
                  steps={steps.map((step) => ({
                    id: step.id,
                    title: people.find((person) => person.id === step.approverId)?.name ?? '未知人员',
                    detail: step.opinion || undefined,
                    at: step.processedAt
                      ? new Date(step.processedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
                      : undefined,
                    state: approvalStepState(step.state),
                  }))}
                />
              )}
              {steps.length > 0 && (
                <TableViewport aria-label={`第 ${round} 轮审批步骤`}>
                  <Table containerProps={null} className="w-full min-w-[340px] text-control">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="whitespace-nowrap px-2">审批人</TableHead>
                        <TableHead className="whitespace-nowrap px-2">状态</TableHead>
                        <TableHead className="w-full px-2">意见</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {steps.map((step) => (
                        <TableRow key={step.id}>
                          <TableCell className="whitespace-nowrap px-2 py-2 font-medium">
                            {people.find((person) => person.id === step.approverId)?.name ?? '未知人员'}
                          </TableCell>
                          <TableCell className="whitespace-nowrap px-2 py-2">
                            <Status value={step.state} />
                          </TableCell>
                          <TableCell className="px-2 py-2 text-pretty text-supporting leading-relaxed text-muted-foreground">{step.opinion}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableViewport>
              )}
            </section>
          )
        })}
        {application.withdrawalHistory.map((entry, index) => (
          <Notice
            tone="warning"
            className="rounded-none border-x-0 border-t-0 px-4 py-2.5"
            key={`${application.id}-withdrawal-${index}`}
          >
            第 {entry.round} 轮由{people.find((person) => person.id === entry.actorId)?.name ?? '申请人'}于{' '}
            {new Date(entry.withdrawnAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })} 撤回。
          </Notice>
        ))}
      </div>
    </Panel>
  )
}
