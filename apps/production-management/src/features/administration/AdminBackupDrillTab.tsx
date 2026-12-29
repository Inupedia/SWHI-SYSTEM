import { Plus, RefreshCw, ShieldCheck } from '@swhi/system-ui/icons'
import { Button, Panel, ToneBadge } from '@swhi/system-ui'
import { Empty, KeyValue, SectionHeading, Status } from '@swhi/system-ui/patterns'
import type {
  MockBackupManifestKey,
  MockBackupRestoreRun,
  MockBackupSnapshot,
  Person,
} from '@/types/domain'

const BACKUP_MANIFEST_FIELDS: { key: MockBackupManifestKey; label: string }[] = [
  { key: 'businessRecords', label: '项目、阶段与设计任务' },
  { key: 'approvalRecords', label: '任务提交、校审与流程记录' },
  { key: 'attachmentMetadata', label: '附件元数据（不含文件正文）' },
  { key: 'fileVersionHistory', label: '附件、计划与配置版本记录' },
  { key: 'permissionBindings', label: '人员任命与权限关系' },
  { key: 'templateAndConfigVersions', label: '表单模板与系统配置版本' },
]

function formatDateTime(value: string) {
  return value.slice(0, 16).replace('T', ' ')
}

export interface AdminBackupDrillTabProps {
  backups: MockBackupSnapshot[]
  restoreRuns: MockBackupRestoreRun[]
  people: Person[]
  isAdmin: boolean
  onCreateBackup: () => void
  onRestoreBackup: (snapshotId: string) => void
}

export function AdminBackupDrillTab({
  backups,
  restoreRuns,
  people,
  isAdmin,
  onCreateBackup,
  onRestoreBackup,
}: AdminBackupDrillTabProps) {
  return (
    <div className="space-y-4">
      <Panel className="space-y-4 p-4">
        <SectionHeading
          title="快照与恢复演练"
          actions={<ToneBadge tone="brand">运行期快照核验</ToneBadge>}
        />
        <div role="note" className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 p-3">
          <ShieldCheck size={17} className="mt-0.5 shrink-0 text-info" aria-hidden="true" />
          <div className="min-w-0">
            <strong className="block text-control font-semibold text-foreground">演练范围说明</strong>
            <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">
              本页记录当前运行期的清单计数并在隔离副本中比对一致性；不复制生产数据库或真实文件，生产恢复点与恢复耗时由运维容灾演练验证。
            </p>
          </div>
        </div>
        {isAdmin ? (
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <strong className="block text-control font-semibold text-foreground">生成快照清单</strong>
                <small className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                  包含项目与流程记录、附件元数据、版本历史和权限关系的数量摘要。
                </small>
              </div>
              <Button type="button" className="gap-1.5" onClick={onCreateBackup}>
                <Plus size={14} />
                生成快照清单
              </Button>
            </div>
          </div>
        ) : null}
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <Panel className="overflow-hidden">
          <div className="border-b border-border p-4">
            <SectionHeading title="快照清单" description={`${backups.length} 份 · 当前运行期快照记录`} />
          </div>
          {backups.length ? (
            <div className="divide-y divide-border">
              {backups.map((snapshot) => (
                <article className="space-y-3 p-4" key={snapshot.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="block text-control font-semibold text-foreground">{snapshot.id}</strong>
                      <small className="block text-supporting text-muted-foreground">
                        由 {people.find((person) => person.id === snapshot.createdBy)?.name ?? snapshot.createdBy}{' '}
                        生成 · {formatDateTime(snapshot.createdAt)}
                      </small>
                    </div>
                    {isAdmin ? (
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        className="gap-1.5"
                        onClick={() => onRestoreBackup(snapshot.id)}
                      >
                        <RefreshCw size={13} />
                        执行恢复核对
                      </Button>
                    ) : null}
                  </div>
                  <dl className="grid gap-2 sm:grid-cols-2">
                    {BACKUP_MANIFEST_FIELDS.map((field) => (
                      <KeyValue key={field.key} label={field.label}>
                        <span className="tabular">{snapshot.manifest[field.key]}</span>
                      </KeyValue>
                    ))}
                  </dl>
                </article>
              ))}
            </div>
          ) : (
            <div className="p-4">
              <Empty
                title="还没有快照记录"
                detail={
                  isAdmin
                    ? '生成一份当前数据清单后，即可启动隔离恢复演练。'
                    : '技术管理员生成快照后，可在此查看演练依据。'
                }
              />
            </div>
          )}
        </Panel>

        <Panel className="overflow-hidden">
          <div className="border-b border-border p-4">
            <SectionHeading title="恢复核对结果" />
          </div>
          {restoreRuns[0] ? (
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <strong className="block text-control font-semibold text-foreground">
                    {restoreRuns[0].status}
                  </strong>
                  <small className="block text-supporting text-muted-foreground">
                    {restoreRuns[0].environment} · {formatDateTime(restoreRuns[0].finishedAt)}
                  </small>
                </div>
                <ToneBadge tone="brand">
                  {restoreRuns[0].checks.filter((item) => item.status === '一致').length}/
                  {restoreRuns[0].checks.length} 项数量一致
                </ToneBadge>
              </div>
              <div className="space-y-2">
                {restoreRuns[0].checks.map((check) => (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                    key={check.key}
                  >
                    <span className="min-w-0">
                      <strong className="block text-control font-medium text-foreground">{check.label}</strong>
                      <small className="block text-supporting text-muted-foreground">
                        快照 {check.snapshotCount} · 恢复核对 {check.restoredCount}
                      </small>
                    </span>
                    <Status value={check.status} />
                  </div>
                ))}
              </div>
              <p className="text-supporting leading-relaxed text-muted-foreground">
                未复制实际数据库记录或文件；恢复点、权限有效性及恢复耗时须在隔离生产演练环境验收。
              </p>
            </div>
          ) : (
            <div className="p-4">
              <Empty title="还没有恢复记录" detail="选择一份快照并执行“执行恢复核对”后，结果会显示在这里。" />
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
