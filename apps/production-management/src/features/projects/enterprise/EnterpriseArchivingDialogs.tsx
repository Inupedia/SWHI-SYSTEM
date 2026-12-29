import type { FormEvent } from 'react'
import {
  Button,
  Checkbox,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  SelectControl,
} from '@swhi/system-ui'
import { FormField, KeyValue } from '@swhi/system-ui/patterns'
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import type {
  EngineeringArchiveInput,
  EngineeringArchiveRecord,
  ProjectArchiveInput,
  ProjectArchiveRecord,
} from '@/services/enterprise-archiving'
import { ENGINEERING_SUB_TYPES } from '@/types/dictionaries'
import { EnterpriseProjectDetails } from './EnterpriseProjectDetails'

type SelectOption = { value: string; label: string }

export function EngineeringEditorDialog({
  open,
  onOpenChange,
  editingEngId,
  engForm,
  setEngForm,
  engSaving,
  typeOptions,
  gradeOptions,
  scaleOptions,
  natureOptions,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingEngId: string | null
  engForm: EngineeringArchiveInput
  setEngForm: React.Dispatch<React.SetStateAction<EngineeringArchiveInput>>
  engSaving: boolean
  typeOptions: SelectOption[]
  gradeOptions: SelectOption[]
  scaleOptions: SelectOption[]
  natureOptions: SelectOption[]
  onSubmit: (event: FormEvent) => void
}) {
  const isMultiTypeEng =
    engForm.engineeringType === '90' || engForm.engineeringType === '多类型组合'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-2xl"
        footer={
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" form="enterprise-engineering-form" disabled={engSaving}>
              {engSaving ? '正在提交…' : editingEngId ? '保存修改' : '确认建档'}
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>{editingEngId ? '编辑工程档案' : '新建工程档案'}</DialogTitle>
          <DialogDescription className={editingEngId ? undefined : 'sr-only'}>
            {editingEngId
              ? `正在修改工程（ID: ${editingEngId}），工程编码由服务端锁定不可修改。`
              : '填写工程档案信息后提交建档。'}
          </DialogDescription>
        </DialogHeader>
        <form id="enterprise-engineering-form" className="space-y-4" onSubmit={onSubmit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="工程名称" htmlFor="eng-form-name" required>
              <Input
                id="eng-form-name"
                required
                value={engForm.engineeringName}
                onChange={(event) =>
                  setEngForm({ ...engForm, engineeringName: event.target.value })
                }
              />
            </FormField>
            <FormField label="工程类型">
              <SelectControl
                label="工程类型"
                value={engForm.engineeringType}
                onChange={(engineeringType) =>
                  setEngForm({
                    ...engForm,
                    engineeringType,
                    engineeringSubTypes:
                      engineeringType === '90' || engineeringType === '多类型组合'
                        ? (engForm.engineeringSubTypes ?? [])
                        : [],
                  })
                }
                options={typeOptions}
              />
            </FormField>
            <FormField label="工程等别">
              <SelectControl
                label="工程等别"
                value={engForm.engineeringGrade ?? ''}
                onChange={(engineeringGrade) => setEngForm({ ...engForm, engineeringGrade })}
                options={gradeOptions}
              />
            </FormField>
            <FormField label="工程规模">
              <SelectControl
                label="工程规模"
                value={engForm.engineeringScale ?? ''}
                onChange={(engineeringScale) => setEngForm({ ...engForm, engineeringScale })}
                options={scaleOptions}
              />
            </FormField>
            <FormField label="建设性质">
              <SelectControl
                label="建设性质"
                value={engForm.constructionNature ?? ''}
                onChange={(constructionNature) => setEngForm({ ...engForm, constructionNature })}
                options={natureOptions}
              />
            </FormField>
            <FormField label="建设单位 / 业主" htmlFor="eng-form-owner">
              <Input
                id="eng-form-owner"
                value={engForm.ownerName ?? ''}
                onChange={(event) => setEngForm({ ...engForm, ownerName: event.target.value })}
              />
            </FormField>
            <FormField label="工程所在地" htmlFor="eng-form-location" className="sm:col-span-2">
              <Input
                id="eng-form-location"
                value={engForm.location ?? ''}
                onChange={(event) => setEngForm({ ...engForm, location: event.target.value })}
              />
            </FormField>
          </div>

          {isMultiTypeEng && (
            <div className="space-y-2 rounded-md border border-border/80 bg-surface-secondary/40 p-3">
              <span className="block text-control font-medium text-foreground">
                多类型组合子类型
              </span>
              <div className="grid gap-2 sm:grid-cols-3">
                {ENGINEERING_SUB_TYPES.map((item) => {
                  const checked = (engForm.engineeringSubTypes ?? []).includes(item.label)
                  return (
                    <label
                      key={item.code}
                      className="flex items-center gap-2 text-supporting text-foreground"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) => {
                          const current = engForm.engineeringSubTypes ?? []
                          setEngForm({
                            ...engForm,
                            engineeringSubTypes:
                              value === true
                                ? [...new Set([...current, item.label])]
                                : current.filter((v) => v !== item.label),
                          })
                        }}
                      />
                      <span>
                        {item.code} {item.label}
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          )}

          <EnterpriseAttachmentField
            ossIds={engForm.ossIds ?? []}
            onChange={(ossIds) => setEngForm((prev) => ({ ...prev, ossIds }))}
            category="approval"
            businessType="pm.engineering.archive"
            businessId={editingEngId ?? undefined}
            disabled={engSaving}
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ProjectEditorDialog({
  open,
  onOpenChange,
  editingProjId,
  projForm,
  setProjForm,
  projSaving,
  engineerings,
  stageOptions,
  deptFilterId,
  setDeptFilterId,
  deptOptions,
  filteredLeaderOptions,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingProjId: string | null
  projForm: ProjectArchiveInput
  setProjForm: React.Dispatch<React.SetStateAction<ProjectArchiveInput>>
  projSaving: boolean
  engineerings: EngineeringArchiveRecord[]
  stageOptions: SelectOption[]
  deptFilterId: string
  setDeptFilterId: (deptId: string) => void
  deptOptions: SelectOption[]
  filteredLeaderOptions: SelectOption[]
  onSubmit: (event: FormEvent) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-2xl"
        footer={
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" form="enterprise-project-form" disabled={projSaving}>
              {projSaving ? '正在提交…' : editingProjId ? '保存修改' : '确认建档'}
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>{editingProjId ? '编辑项目档案' : '工程下新建项目'}</DialogTitle>
          <DialogDescription className="sr-only">
            {editingProjId ? '修改当前项目档案后保存。' : '填写项目档案信息后提交建档。'}
          </DialogDescription>
        </DialogHeader>
        <form id="enterprise-project-form" className="space-y-4" onSubmit={onSubmit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="所属工程" required>
              <SelectControl
                label="所属工程"
                disabled={Boolean(editingProjId)}
                value={projForm.engineeringId}
                onChange={(engineeringId) => setProjForm({ ...projForm, engineeringId })}
                options={engineerings.map((eng) => ({
                  value: eng.id,
                  label: `${eng.engineeringCode ? `${eng.engineeringCode} · ` : ''}${eng.engineeringName}`,
                }))}
              />
            </FormField>
            <FormField label="项目名称" htmlFor="proj-form-name" required>
              <Input
                id="proj-form-name"
                required
                value={projForm.projectName}
                onChange={(event) => setProjForm({ ...projForm, projectName: event.target.value })}
              />
            </FormField>
            <FormField label="建设阶段">
              <SelectControl
                label="建设阶段"
                value={projForm.constructionStage}
                onChange={(constructionStage) => setProjForm({ ...projForm, constructionStage })}
                options={stageOptions}
              />
            </FormField>
            <FormField label="按部门筛选设总">
              <SelectControl
                label="部门筛选"
                value={deptFilterId}
                onChange={setDeptFilterId}
                options={deptOptions}
              />
            </FormField>
            <FormField label="项目设总（负责人）">
              <SelectControl
                label="项目设总"
                value={projForm.chiefUserId ?? ''}
                onChange={(chiefUserId) => setProjForm({ ...projForm, chiefUserId })}
                options={filteredLeaderOptions}
              />
            </FormField>
            <FormField label="合同编号" htmlFor="proj-form-contract">
              <Input
                id="proj-form-contract"
                value={projForm.contractNo ?? ''}
                onChange={(event) => setProjForm({ ...projForm, contractNo: event.target.value })}
              />
            </FormField>
            <FormField label="计划开始日期">
              <DatePicker
                aria-label="计划开始日期"
                value={projForm.plannedStartDate ?? ''}
                onChange={(plannedStartDate) => setProjForm({ ...projForm, plannedStartDate })}
              />
            </FormField>
            <FormField label="计划结束日期">
              <DatePicker
                aria-label="计划结束日期"
                value={projForm.plannedEndDate ?? ''}
                onChange={(plannedEndDate) => setProjForm({ ...projForm, plannedEndDate })}
              />
            </FormField>
          </div>

          <EnterpriseAttachmentField
            ossIds={projForm.ossIds ?? []}
            onChange={(ossIds) => setProjForm((prev) => ({ ...prev, ossIds }))}
            projectId={editingProjId ?? undefined}
            projectName={projForm.projectName || undefined}
            category="approval"
            businessType="pm.project.approval"
            businessId={editingProjId ?? undefined}
            disabled={projSaving}
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ArchiveDetailDialog({
  detailKind,
  onClose,
  selectedEngineering,
  selectedProject,
  isEnterpriseMode,
}: {
  detailKind: 'engineering' | 'project' | null
  onClose: () => void
  selectedEngineering: EngineeringArchiveRecord | null
  selectedProject: ProjectArchiveRecord | null
  isEnterpriseMode: boolean
}) {
  return (
    <Dialog open={detailKind !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[85vh] sm:max-w-xl"
        footer={
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              关闭
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>
            {detailKind === 'engineering'
              ? selectedEngineering?.engineeringName ?? '工程详情'
              : selectedProject?.projectName ?? '项目详情'}
          </DialogTitle>
          <DialogDescription>
            {detailKind === 'engineering'
              ? `工程 ID: ${selectedEngineering?.id ?? '—'}`
              : `项目 ID: ${selectedProject?.id ?? '—'} · 所属工程 ID: ${selectedProject?.engineeringId ?? '—'}`}
          </DialogDescription>
        </DialogHeader>
        {detailKind === 'engineering' && selectedEngineering && (
          <div className="space-y-4">
            <div className="rounded-md bg-surface-secondary/50 p-3.5">
              <dl className="grid gap-3 sm:grid-cols-2">
                <KeyValue label="工程编码">{selectedEngineering.engineeringCode || '—'}</KeyValue>
                <KeyValue label="工程类型">
                  {selectedEngineering.engineeringTypeName || '—'}
                </KeyValue>
                <KeyValue label="工程等别">{selectedEngineering.engineeringGrade || '—'}</KeyValue>
                <KeyValue label="工程规模">{selectedEngineering.engineeringScale || '—'}</KeyValue>
                <KeyValue label="建设性质">
                  {selectedEngineering.constructionNature || '—'}
                </KeyValue>
                <KeyValue label="业主单位">{selectedEngineering.ownerName || '—'}</KeyValue>
                <KeyValue label="工程所在地" className="sm:col-span-2">
                  {selectedEngineering.location || '—'}
                </KeyValue>
              </dl>
            </div>
            <EnterpriseAttachmentField ossIds={selectedEngineering.ossIds} readOnly />
          </div>
        )}
        {detailKind === 'project' && selectedProject && (
          <div className="space-y-4">
            <div className="rounded-md bg-surface-secondary/50 p-3.5">
              <dl className="grid gap-3 sm:grid-cols-2">
                <KeyValue label="项目编码">{selectedProject.projectCode || '—'}</KeyValue>
                <KeyValue label="所属工程">
                  {selectedProject.engineeringName || selectedProject.engineeringId || '—'}
                </KeyValue>
                <KeyValue label="建设阶段">{selectedProject.constructionStage || '—'}</KeyValue>
                <KeyValue label="项目设总">
                  {selectedProject.chiefUserName || selectedProject.chiefUserId || '—'}
                </KeyValue>
                <KeyValue label="合同编号">{selectedProject.contractNo || '—'}</KeyValue>
                <KeyValue label="合同金额">{selectedProject.contractAmount || '—'}</KeyValue>
                <KeyValue label="计划起止" className="sm:col-span-2">
                  {selectedProject.plannedStartDate || selectedProject.plannedEndDate
                    ? `${selectedProject.plannedStartDate || '—'} 至 ${selectedProject.plannedEndDate || '—'}`
                    : '—'}
                </KeyValue>
              </dl>
            </div>
            {isEnterpriseMode && (
              <EnterpriseProjectDetails
                key={selectedProject.id}
                projectId={selectedProject.id}
                engineeringId={selectedProject.engineeringId}
              />
            )}
            <EnterpriseAttachmentField
              ossIds={selectedProject.ossIds}
              projectId={selectedProject.id}
              projectName={selectedProject.projectName}
              projectCode={selectedProject.projectCode}
              category="approval"
              readOnly
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
