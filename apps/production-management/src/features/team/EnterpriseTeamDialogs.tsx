import type { FormEvent } from 'react'
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  SelectControl,
} from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import type { EnterpriseUserOption } from '@/services/enterprise-archiving'
import { TEAM_ROLE_TYPES, type SpecialtyOption } from '@/services/enterprise-team'

export interface TeamDraftItem {
  specialtyValue: string
  leadUserId: string
}

export function EnterpriseTeamDialogs({
  configOpen,
  setConfigOpen,
  draft,
  setDraft,
  specialties,
  users,
  userOptions,
  busy,
  onSaveConfig,
  candidateOpen,
  setCandidateOpen,
  candidateRole,
  setCandidateRole,
  candidateUserId,
  setCandidateUserId,
  onSaveCandidate,
}: {
  configOpen: boolean
  setConfigOpen: (open: boolean) => void
  draft: TeamDraftItem[]
  setDraft: (updater: (rows: TeamDraftItem[]) => TeamDraftItem[]) => void
  specialties: SpecialtyOption[]
  users: EnterpriseUserOption[]
  userOptions: { value: string; label: string }[]
  busy: boolean
  onSaveConfig: (event: FormEvent) => Promise<void>
  candidateOpen: boolean
  setCandidateOpen: (open: boolean) => void
  candidateRole: (typeof TEAM_ROLE_TYPES)[number]
  setCandidateRole: (role: (typeof TEAM_ROLE_TYPES)[number]) => void
  candidateUserId: string
  setCandidateUserId: (id: string) => void
  onSaveCandidate: (event: FormEvent) => Promise<void>
}) {
  return (
    <>
      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent
          className="sm:max-w-lg"
          footer={
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConfigOpen(false)}>
                取消
              </Button>
              <Button type="submit" form="enterprise-team-config-form" disabled={busy}>
                保存团队
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>配置专业与负责人</DialogTitle>
            <DialogDescription>勾选专业后必须指定负责人。保存会覆盖当前完整名单。</DialogDescription>
          </DialogHeader>
          <form
            id="enterprise-team-config-form"
            className="grid gap-2"
            onSubmit={(event) => void onSaveConfig(event)}
          >
            {draft.map((item, index) => {
              const option = specialties.find((row) => row.value === item.specialtyValue)
              const checked = Boolean(item.leadUserId)
              return (
                <div
                  key={item.specialtyValue}
                  className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
                >
                  <label className="flex items-center gap-2 text-control">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(value) => {
                        setDraft((rows) =>
                          rows.map((row, rowIndex) =>
                            rowIndex === index
                              ? {
                                  ...row,
                                  leadUserId:
                                    value === true ? row.leadUserId || users[0]?.userId || '' : '',
                                }
                              : row,
                          ),
                        )
                      }}
                    />
                    {option?.label || item.specialtyValue}
                  </label>
                  <SelectControl
                    label="专业负责人"
                    width="full"
                    value={item.leadUserId}
                    options={[{ value: '', label: '请选择负责人' }, ...userOptions]}
                    onChange={(leadUserId) => {
                      setDraft((rows) =>
                        rows.map((row, rowIndex) => (rowIndex === index ? { ...row, leadUserId } : row)),
                      )
                    }}
                  />
                </div>
              )
            })}
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={candidateOpen} onOpenChange={setCandidateOpen}>
        <DialogContent
          footer={
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCandidateOpen(false)}>
                取消
              </Button>
              <Button
                type="submit"
                form="enterprise-team-candidate-form"
                disabled={busy || !candidateUserId}
              >
                保存候选人
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>添加岗位候选人</DialogTitle>
            <DialogDescription>为当前专业配置设计、校核或审查候选人。</DialogDescription>
          </DialogHeader>
          <form
            id="enterprise-team-candidate-form"
            className="space-y-3"
            onSubmit={(event) => void onSaveCandidate(event)}
          >
            <FormField label="岗位" required>
              <SelectControl
                label="岗位"
                width="full"
                value={candidateRole}
                options={TEAM_ROLE_TYPES.map((value) => ({ value, label: value }))}
                onChange={(value) => setCandidateRole(value as (typeof TEAM_ROLE_TYPES)[number])}
              />
            </FormField>
            <FormField label="人员" required>
              <SelectControl
                label="人员"
                width="full"
                value={candidateUserId}
                options={[{ value: '', label: '请选择人员' }, ...userOptions]}
                onChange={setCandidateUserId}
              />
            </FormField>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
