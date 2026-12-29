import type { FormEvent } from 'react'
import { Plus, UserPlus, Users, X } from '@swhi/system-ui/icons'
import {
  Button,
  Checkbox,
  ControlSizeProvider,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FeedbackModal,
  IconButton,
  Input,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { FormField, Select } from '@swhi/system-ui/patterns'
import { TEAM_ROLES } from '@/services/team'
import type {
  Discipline,
  Person,
  PersonQualification,
  TeamAppointment,
  TeamRole,
} from '@/types/domain'
import { emptyCandidate, type CandidateDraft } from './demo-team-helpers'

export function ParticipatingDisciplinesDialog({
  projectId,
  stageId,
  open,
  onOpenChange,
  configuredDisciplineIds,
  allDisciplines,
  appointments,
  people,
  selectedParticipatingIds,
  setSelectedParticipatingIds,
  busy,
  setBusy,
  onUpdateParticipatingDisciplines,
}: {
  projectId: string
  stageId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  configuredDisciplineIds: string[]
  allDisciplines: Discipline[]
  appointments: TeamAppointment[]
  people: Person[]
  selectedParticipatingIds: string[]
  setSelectedParticipatingIds: (next: string[] | ((current: string[]) => string[])) => void
  busy: boolean
  setBusy: (busy: boolean) => void
  onUpdateParticipatingDisciplines: (
    projectId: string,
    stageId: string,
    disciplineIds: string[],
  ) => Promise<unknown>
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setSelectedParticipatingIds(configuredDisciplineIds)
        onOpenChange(nextOpen)
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-1.5" type="button">
          <Users size={14} />
          配置参与专业
        </Button>
      </DialogTrigger>
      <ControlSizeProvider value="default">
        <DialogContent
          className="sm:max-w-lg"
          footer={
            <DialogFooter>
              <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>
                取消
              </Button>
              <Button
                type="button"
                disabled={busy || !selectedParticipatingIds.length}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await onUpdateParticipatingDisciplines(projectId, stageId, selectedParticipatingIds)
                    onOpenChange(false)
                    notify.success(`已更新本项目参与专业（共 ${selectedParticipatingIds.length} 个）`)
                  } catch (caught) {
                    notify.error(messageOf(caught, '参与专业配置失败，请重试。'))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                保存参与专业
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>配置本项目参与专业</DialogTitle>
            <DialogDescription className="sr-only">
              勾选参与本项目策划与设计的专业。
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {allDisciplines.map((item) => {
              const checked = selectedParticipatingIds.includes(item.id)
              const lead = appointments.find(
                (a) => a.disciplineId === item.id && a.role === '专业负责人' && a.active,
              )
              const leadName = lead ? people.find((p) => p.id === lead.personId)?.name : undefined
              return (
                <label
                  key={item.id}
                  className={cn(
                    'flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 transition-colors',
                    checked
                      ? 'border-primary/40 bg-accent/40'
                      : 'border-border bg-card hover:bg-muted/30',
                  )}
                >
                  <span className="flex items-center gap-2 text-control font-medium text-foreground">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(value) => {
                        setSelectedParticipatingIds((current) =>
                          value === true
                            ? [...new Set([...current, item.id])]
                            : current.filter((id) => id !== item.id),
                        )
                      }}
                    />
                    {item.name}
                  </span>
                  <span className="text-supporting text-muted-foreground">
                    {leadName ? `负责人：${leadName}` : '待配负责人'}
                  </span>
                </label>
              )
            })}
          </div>
        </DialogContent>
      </ControlSizeProvider>
    </Dialog>
  )
}

export function TeamCandidatesDialog({
  open,
  onOpenChange,
  disciplineName,
  people,
  candidateRows,
  setCandidateRows,
  qualificationsFor,
  updateCandidate,
  removeCandidate,
  busy,
  formError,
  setFormError,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  disciplineName: string
  people: Person[]
  candidateRows: CandidateDraft[]
  setCandidateRows: (updater: (rows: CandidateDraft[]) => CandidateDraft[]) => void
  qualificationsFor: (row: CandidateDraft) => PersonQualification[]
  updateCandidate: (key: string, patch: Partial<CandidateDraft>) => void
  removeCandidate: (key: string) => void
  busy: boolean
  formError: string
  setFormError: (err: string) => void
  onSave: (event: FormEvent) => Promise<void>
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen)
        setFormError('')
        if (!nextOpen) setCandidateRows(() => [emptyCandidate()])
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" size="sm" className="gap-1.5">
          <UserPlus size={14} aria-hidden="true" />
          配置本专业候选人
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[85vh] sm:max-w-3xl"
        footer={
          <DialogFooter>
            <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" form="team-candidates-form" disabled={busy} className="gap-1.5">
              <UserPlus size={15} />
              {busy ? '正在保存…' : `保存 ${candidateRows.length} 项任命`}
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>配置本专业人员与候选人</DialogTitle>
          <DialogDescription className="sr-only">
            配置本专业岗位负责人与候选人。
          </DialogDescription>
        </DialogHeader>
        <form
          id="team-candidates-form"
          onSubmit={(event) => void onSave(event)}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-supporting text-muted-foreground">
              {disciplineName} · 岗位与人员为必填项，整批校验后一次保存
            </p>
            <Button
              variant="outline"
              size="xs"
              type="button"
              onClick={() => setCandidateRows((rows) => [...rows, emptyCandidate()])}
            >
              <Plus size={14} />
              添加一行
            </Button>
          </div>

          <div className="space-y-3">
            {candidateRows.map((row, index) => {
              const availableQualifications = qualificationsFor(row)
              const needsQualification = row.role === '校核' || row.role === '审查'
              return (
                <div key={row.key} className="rounded-xl border border-border bg-muted/25 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="grid size-6 place-items-center rounded-md border border-border bg-card text-supporting font-semibold tabular text-muted-foreground">
                      {index + 1}
                    </span>
                    <IconButton
                      variant="ghost"
                      size="xs"
                      type="button"
                      className="text-muted-foreground"
                      aria-label={`移除第 ${index + 1} 行`}
                      tooltip="移除本行"
                      disabled={candidateRows.length === 1}
                      onClick={() => removeCandidate(row.key)}
                    >
                      <X size={15} />
                    </IconButton>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                      label="岗位"
                      width="standard"
                      value={row.role}
                      onChange={(value) =>
                        updateCandidate(row.key, {
                          role: value as TeamRole,
                          qualificationId: '',
                        })
                      }
                      options={TEAM_ROLES.map((value) => ({ value, label: value }))}
                    />
                    <Select
                      label="人员"
                      width="wide"
                      value={row.personId}
                      onChange={(value) =>
                        updateCandidate(row.key, { personId: value, qualificationId: '' })
                      }
                      options={[
                        { value: '', label: '请选择人员' },
                        ...people.map((person) => ({
                          value: person.id,
                          label: `${person.name} · ${person.department}`,
                        })),
                      ]}
                    />
                    {needsQualification ? (
                      <Select
                        label="有效资格依据"
                        width="wide"
                        value={row.qualificationId}
                        onChange={(value) => updateCandidate(row.key, { qualificationId: value })}
                        disabled={!row.personId || !availableQualifications.length}
                        options={[
                          {
                            value: '',
                            label: availableQualifications.length
                              ? '请选择有效资格'
                              : row.personId
                                ? '暂无有效资格记录'
                                : '先选择人员',
                          },
                          ...availableQualifications.map((item) => ({
                            value: item.id,
                            label: `${item.reference} · 至 ${item.validTo}`,
                          })),
                        ]}
                      />
                    ) : (
                      <p className="self-end rounded-md border border-dashed border-border px-3 py-2 text-supporting text-muted-foreground">
                        此岗位不要求校审资格
                      </p>
                    )}
                    <FormField
                      label="岗位职责（选填）"
                      htmlFor={`candidate-responsibility-${row.key}`}
                      className="sm:col-span-2"
                    >
                      <Input
                        id={`candidate-responsibility-${row.key}`}
                        maxLength={500}
                        value={row.responsibility}
                        onChange={(event) =>
                          updateCandidate(row.key, { responsibility: event.target.value })
                        }
                        placeholder="选填，例如：水工专业成果设计"
                      />
                    </FormField>
                    <FormField
                      label="承诺说明（如适用）"
                      htmlFor={`candidate-commitment-${row.key}`}
                      className="sm:col-span-2"
                    >
                      <Input
                        id={`candidate-commitment-${row.key}`}
                        maxLength={500}
                        value={row.commitmentNote}
                        onChange={(event) =>
                          updateCandidate(row.key, { commitmentNote: event.target.value })
                        }
                        placeholder="按适用制度填写"
                      />
                    </FormField>
                  </div>
                  {needsQualification && row.personId && !availableQualifications.length ? (
                    <p className="mt-2 text-supporting leading-relaxed text-warning">
                      此人员没有当前有效的{row.role}资格。可改选人员；过期记录不能用于新增任命。
                    </p>
                  ) : null}
                </div>
              )
            })}
          </div>

          <FeedbackModal
            open={Boolean(formError)}
            tone="error"
            title="任命配置未通过校验"
            message={formError}
            onDismiss={() => setFormError('')}
          />

          <p className="text-supporting leading-relaxed text-muted-foreground">
            若任一行缺少有效资格或与现有人员重复，整批都会被拒绝。
          </p>
        </form>
      </DialogContent>
    </Dialog>
  )
}
