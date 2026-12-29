import { Link } from 'react-router-dom'
import { ArrowRight } from '@swhi/system-ui/icons'
import { Button, ContentSurface, Input, ScrollArea, Textarea } from '@swhi/system-ui'
import { FormField, SectionHeading, Status } from '@swhi/system-ui/patterns'
import { ApprovalHistory } from '@/features/applications/ApprovalHistory'
import type { Person, Project, ProjectApplication } from '@/types/domain'

export function ApplicationActionSidebar({
  application,
  actorId,
  round,
  editable,
  canDecide,
  canArchive,
  busy,
  opinion,
  setOpinion,
  archiveCodeValue,
  setArchiveCode,
  projects,
  people,
  onDecide,
  onArchive,
  onWithdraw,
}: {
  application: ProjectApplication | null
  actorId: string
  round: number
  editable: boolean
  canDecide: boolean
  canArchive: boolean
  busy: boolean
  opinion: string
  setOpinion: (val: string) => void
  archiveCodeValue: string
  setArchiveCode: (val: string) => void
  projects: Project[]
  people: Person[]
  onDecide: (decision: '同意' | '退回') => void
  onArchive: () => void
  onWithdraw: () => void
}) {
  const archivedProjectStageId = application?.projectId
    ? projects.find((project) => project.id === application.projectId)?.currentStageId
    : undefined

  return (
    <ScrollArea
      as="aside"
      className="min-w-0 xl:min-h-0 max-xl:[&>[data-orientation=vertical]]:hidden"
      contentClassName="flex flex-col gap-4"
      viewportProps={{ className: 'max-xl:overflow-y-visible!' }}
    >
      <ContentSurface variant="card" className="relative shrink-0">
        <div className="border-b border-border px-4 py-3">
          <SectionHeading title="当前处理" />
        </div>
        <div className="space-y-3 p-4">
          <Status value={application?.status ?? '草稿'} />
          <p className="break-words text-supporting leading-relaxed text-muted-foreground">
            {application?.contractSnapshot ??
              '选择已核对的合同来源后，保存时会记录合同摘要快照。'}
          </p>

          {canDecide && (
            <div className="space-y-2.5 border-t border-border pt-3">
              <FormField label="审批意见" htmlFor="application-opinion">
                <Textarea
                  id="application-opinion"
                  value={opinion}
                  rows={3}
                  maxLength={2000}
                  onChange={(event) => setOpinion(event.target.value)}
                  placeholder="退回时必须填写意见"
                  className="text-control"
                />
              </FormField>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !opinion.trim()}
                  onClick={() => onDecide('退回')}
                >
                  退回申请
                </Button>
                <Button type="button" disabled={busy} onClick={() => onDecide('同意')}>
                  同意
                </Button>
              </div>
            </div>
          )}

          {canArchive && (
            <div className="space-y-2.5 border-t border-border pt-3">
              <FormField label="统一工程编码" htmlFor="application-archive-code">
                <Input
                  id="application-archive-code"
                  value={archiveCodeValue}
                  onChange={(event) => setArchiveCode(event.target.value)}
                  maxLength={50}
                />
              </FormField>
              <p className="text-supporting leading-relaxed text-muted-foreground">
                正式工程编号以经营合同岗位确认为准。
              </p>
              <Button
                type="button"
                disabled={busy || !archiveCodeValue.trim()}
                onClick={onArchive}
              >
                确认建档
              </Button>
            </div>
          )}

          {application?.status === '待审批' && application.applicantId === actorId && (
            <Button
              type="button"
              variant="outline"
              disabled={
                busy ||
                application.approvalSteps.some(
                  (step) => step.round === round && step.state !== '待处理',
                )
              }
              onClick={onWithdraw}
            >
              撤回未处理申请
            </Button>
          )}

          {application?.projectId && archivedProjectStageId && (
            <Button
              asChild
              variant="link"
              size="sm"
              className="h-auto justify-start p-0 text-control"
            >
              <Link
                to={`/projects/${application.projectId}/stages/${archivedProjectStageId}/overview`}
              >
                查看已建档项目
                <ArrowRight size={14} />
              </Link>
            </Button>
          )}

          {application &&
            !canDecide &&
            !canArchive &&
            !editable &&
            application.status !== '已建档' && (
              <p className="text-supporting leading-relaxed text-muted-foreground">
                当前环节由对应审批人或编码确认人办理，您可查看申请详情与审批记录。
              </p>
            )}
        </div>
      </ContentSurface>

      {application && <ApprovalHistory application={application} people={people} />}
    </ScrollArea>
  )
}
