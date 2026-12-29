import type { FormEvent } from 'react'
import {
  Button,
  Checkbox,
  ContentSurface,
  DatePicker,
  Input,
  ScrollArea,
  SelectControl,
  Textarea,
  cn,
} from '@swhi/system-ui'
import { FormField, SectionHeading } from '@swhi/system-ui/patterns'
import { usePmDataMode } from '@/adapters/data-mode'
import { ApplicationReferencesSection } from '@/features/applications/ApplicationReferencesSection'
import { NewApplicationProjectFields } from '@/features/applications/NewApplicationProjectFields'
import type {
  ApplicationDraftInput,
  ApplicationMaterialReference,
} from '@/services/applications'
import {
  CONSTRUCTION_NATURES,
  CONSTRUCTION_STAGES,
  ENGINEERING_GRADES,
  ENGINEERING_SCALES,
  ENGINEERING_SUB_TYPES,
  ENGINEERING_TYPES,
  isGradeScaleOptionalType,
} from '@/types/dictionaries'
import type { Person, ProjectApplication } from '@/types/domain'

function withCurrentOption(options: { value: string; label: string }[], value: string) {
  if (!value || options.some((option) => option.value === value)) return options
  return [{ value, label: value }, ...options]
}

export function ApplicationFormCard({
  application,
  isNew,
  editable,
  busy,
  applicantName,
  form,
  setForm,
  people,
  contractOptions,
  leadOptions,
  stageLocked,
  setLeadLabel,
  setStageLocked,
  materialReferenceKey,
  materialReferenceResult,
  materialReferences,
  onRememberProjectId,
  onSaveDraft,
  onSubmit,
}: {
  application: ProjectApplication | null
  isNew: boolean
  editable: boolean
  busy: boolean
  applicantName: string
  form: ApplicationDraftInput
  setForm: React.Dispatch<React.SetStateAction<ApplicationDraftInput>>
  people: Person[]
  contractOptions: { value: string; label: string }[]
  leadOptions: { value: string; label: string }[]
  stageLocked: boolean
  setLeadLabel: (label: string) => void
  setStageLocked: (locked: boolean) => void
  materialReferenceKey: string
  materialReferenceResult: {
    key: string
    items: ApplicationMaterialReference[]
    failed: boolean
  } | null
  materialReferences: ApplicationMaterialReference[]
  onRememberProjectId: (projectId: string) => void
  onSaveDraft: () => void
  onSubmit: (event: FormEvent) => void
}) {
  const { isEnterpriseHost } = usePmDataMode()
  const roClass = cn('text-control', !editable && 'bg-muted/40')

  return (
    <ContentSurface variant="card" className="flex min-h-0 min-w-0 flex-col">
      <div className="shrink-0 border-b border-border px-4 py-3">
        <SectionHeading title="申请内容" description={`申请人：${applicantName}`} />
      </div>
      <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
        <ScrollArea className="flex-1" contentClassName="space-y-5 p-4 sm:p-5">
          <div className="grid gap-x-5 gap-y-4 md:grid-cols-2">
            <FormField label="合同引用（已核对）">
              <SelectControl
                label="合同引用（已核对）"
                value={form.contractId}
                disabled={!editable}
                onChange={(contractId) =>
                  setForm((c) => ({ ...c, contractId, relatedMaterialIds: [] }))
                }
                options={contractOptions}
              />
            </FormField>
            {isNew && isEnterpriseHost ? (
              <NewApplicationProjectFields
                form={form}
                people={people}
                onProjectId={onRememberProjectId}
                onApply={(next, nextLeadLabel, nextStageLocked) => {
                  setLeadLabel(nextLeadLabel)
                  setStageLocked(nextStageLocked)
                  setForm(next)
                }}
              />
            ) : (
              <FormField label="项目名称" htmlFor="application-project-name" required>
                <Input
                  id="application-project-name"
                  required={editable}
                  value={form.projectName}
                  readOnly={!editable}
                  maxLength={200}
                  onChange={(e) => setForm((c) => ({ ...c, projectName: e.target.value }))}
                  className={cn(!editable && 'bg-muted/40')}
                />
              </FormField>
            )}
            <FormField label="工程类型">
              <SelectControl
                label="工程类型"
                value={form.projectType}
                disabled={!editable}
                onChange={(projectType) =>
                  setForm((c) => {
                    const optional = isGradeScaleOptionalType(projectType)
                    return {
                      ...c,
                      projectType,
                      projectSubTypes: projectType === '多类型组合' ? (c.projectSubTypes ?? []) : [],
                      engineeringGrade:
                        optional && (!c.engineeringGrade || c.engineeringGrade === '待确定')
                          ? '不适用'
                          : (c.engineeringGrade ?? '待确定'),
                      engineeringScale: c.engineeringScale ?? '',
                    }
                  })
                }
                options={withCurrentOption(
                  ENGINEERING_TYPES.map((i) => ({ value: i.label, label: `${i.code} ${i.label}` })),
                  form.projectType,
                )}
              />
            </FormField>
            <FormField label="建设阶段" required hint={stageLocked ? '已按项目建档回填，不可修改' : undefined}>
              <SelectControl
                label="建设阶段"
                value={form.stageName}
                disabled={!editable || stageLocked}
                onChange={(stageName) => setForm((c) => ({ ...c, stageName }))}
                options={withCurrentOption(
                  [{ value: '', label: '请选择建设阶段' }, ...CONSTRUCTION_STAGES.map((v) => ({ value: v, label: v }))],
                  form.stageName,
                )}
              />
            </FormField>
            {form.projectType === '多类型组合' && (
              <div className="space-y-2 rounded-md border border-border/80 bg-surface-secondary/45 p-3 md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-control font-medium text-foreground">
                    多类型组合 — 具体组成类型
                    {editable ? <b aria-hidden="true" className="ml-0.5 font-semibold text-danger">*</b> : null}
                  </span>
                  <span className="text-supporting text-muted-foreground">至少选择两项，便于分类检索</span>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {ENGINEERING_SUB_TYPES.map((item) => {
                    const checked = (form.projectSubTypes ?? []).includes(item.label)
                    return (
                      <label key={item.code} className="flex items-center gap-2 text-supporting text-foreground">
                        <Checkbox
                          checked={checked}
                          disabled={!editable}
                          onCheckedChange={(value) =>
                            setForm((c) => {
                              const list = c.projectSubTypes ?? []
                              return {
                                ...c,
                                projectSubTypes:
                                  value === true ? [...new Set([...list, item.label])] : list.filter((e) => e !== item.label),
                              }
                            })
                          }
                        />
                        <span>{item.code} {item.label}</span>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}
            <FormField
              label="工程等别"
              hint={isGradeScaleOptionalType(form.projectType) ? '规划/专题咨询等项目可选“不适用”或“待确定”' : undefined}
            >
              <SelectControl
                label="工程等别"
                value={form.engineeringGrade ?? '待确定'}
                disabled={!editable}
                onChange={(engineeringGrade) => setForm((c) => ({ ...c, engineeringGrade }))}
                options={withCurrentOption(
                  ENGINEERING_GRADES.map((v) => ({ value: v, label: v })),
                  form.engineeringGrade ?? '',
                )}
              />
            </FormField>
            <FormField label="工程规模">
              <SelectControl
                label="工程规模"
                value={form.engineeringScale ?? ''}
                disabled={!editable}
                onChange={(engineeringScale) => setForm((c) => ({ ...c, engineeringScale }))}
                options={withCurrentOption(
                  [{ value: '', label: '请选择工程规模' }, ...ENGINEERING_SCALES.map((v) => ({ value: v, label: v }))],
                  form.engineeringScale ?? '',
                )}
              />
            </FormField>
            <FormField label="建设性质">
              <SelectControl
                label="建设性质"
                value={form.constructionNature ?? '新建'}
                disabled={!editable}
                onChange={(constructionNature) => setForm((c) => ({ ...c, constructionNature }))}
                options={withCurrentOption(
                  CONSTRUCTION_NATURES.map((v) => ({ value: v, label: v })),
                  form.constructionNature ?? '',
                )}
              />
            </FormField>
            <FormField label="项目设总">
              <SelectControl
                label="项目设总"
                value={form.leadId}
                disabled={!editable}
                onChange={(leadId) => setForm((c) => ({ ...c, leadId }))}
                options={leadOptions}
              />
            </FormField>
            <FormField label="是否适用重大事项报批">
              <SelectControl
                label="是否适用重大事项报批"
                value={form.majorDecisionApplicable === null ? '' : String(form.majorDecisionApplicable)}
                disabled={!editable}
                onChange={(value) =>
                  setForm((c) => ({
                    ...c,
                    majorDecisionApplicable: value === '' ? null : value === 'true',
                    ...(value !== 'true' ? { majorDecisionReference: '' } : {}),
                  }))
                }
                options={[
                  { value: '', label: '请选择' },
                  { value: 'false', label: '不适用' },
                  { value: 'true', label: '适用' },
                ]}
              />
            </FormField>
            <FormField label="计划开始" htmlFor="application-plan-start" required>
              <DatePicker
                id="application-plan-start"
                required={editable}
                value={form.planStart}
                readOnly={!editable}
                onChange={(planStart) => setForm((c) => ({ ...c, planStart }))}
                className={cn(!editable && 'bg-muted/40')}
              />
            </FormField>
            <FormField label="计划结束" htmlFor="application-plan-end" required>
              <DatePicker
                id="application-plan-end"
                required={editable}
                value={form.planEnd}
                min={form.planStart || undefined}
                readOnly={!editable}
                onChange={(planEnd) => setForm((c) => ({ ...c, planEnd }))}
                className={cn(!editable && 'bg-muted/40')}
              />
            </FormField>
            <FormField label="立项依据" htmlFor="application-basis" required className="md:col-span-2">
              <Textarea id="application-basis" required={editable} value={form.basis} readOnly={!editable} maxLength={10000} rows={3} onChange={(e) => setForm((c) => ({ ...c, basis: e.target.value }))} className={roClass} />
            </FormField>
            <FormField label="工作内容" htmlFor="application-work-content" required className="md:col-span-2">
              <Textarea id="application-work-content" required={editable} value={form.workContent} readOnly={!editable} maxLength={10000} rows={3} onChange={(e) => setForm((c) => ({ ...c, workContent: e.target.value }))} className={roClass} />
            </FormField>
            <FormField label="资源分工" htmlFor="application-resources" required className="md:col-span-2">
              <Textarea id="application-resources" required={editable} value={form.resources} readOnly={!editable} maxLength={10000} rows={3} onChange={(e) => setForm((c) => ({ ...c, resources: e.target.value }))} className={roClass} />
            </FormField>
            <FormField label="技术要求" htmlFor="application-technical" required className="md:col-span-2">
              <Textarea id="application-technical" required={editable} value={form.technicalRequirements} readOnly={!editable} maxLength={10000} rows={3} onChange={(e) => setForm((c) => ({ ...c, technicalRequirements: e.target.value }))} className={roClass} />
            </FormField>
            <FormField label="时间要求" htmlFor="application-time" required className="md:col-span-2">
              <Textarea id="application-time" required={editable} value={form.timeRequirements} readOnly={!editable} maxLength={10000} rows={2} onChange={(e) => setForm((c) => ({ ...c, timeRequirements: e.target.value }))} className={roClass} />
            </FormField>
            <FormField label="安全要点" htmlFor="application-safety" required className="md:col-span-2">
              <Textarea id="application-safety" required={editable} value={form.safetyPoints} readOnly={!editable} maxLength={10000} rows={2} onChange={(e) => setForm((c) => ({ ...c, safetyPoints: e.target.value }))} className={roClass} />
            </FormField>
            <FormField label="其他事项" htmlFor="application-other" required className="md:col-span-2">
              <Textarea id="application-other" required={editable} value={form.otherMatters} readOnly={!editable} maxLength={5000} rows={2} onChange={(e) => setForm((c) => ({ ...c, otherMatters: e.target.value }))} className={roClass} />
            </FormField>
            {form.majorDecisionApplicable && (
              <FormField label="报批结论引用" htmlFor="application-major-decision" required className="md:col-span-2">
                <Input id="application-major-decision" required={editable} value={form.majorDecisionReference} readOnly={!editable} maxLength={1000} onChange={(e) => setForm((c) => ({ ...c, majorDecisionReference: e.target.value }))} className={cn(!editable && 'bg-muted/40')} />
              </FormField>
            )}

            <ApplicationReferencesSection
              editable={editable}
              form={form}
              setForm={setForm}
              people={people}
              materialReferenceKey={materialReferenceKey}
              materialReferenceResult={materialReferenceResult}
              materialReferences={materialReferences}
            />
          </div>
        </ScrollArea>

        {editable && (
          <div className="z-30 flex shrink-0 flex-wrap justify-end gap-2 border-t border-border bg-card/95 px-4 py-3 backdrop-blur-sm max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:shadow-float print:hidden">
            <Button type="button" variant="outline" disabled={busy} onClick={onSaveDraft}>
              保存草稿
            </Button>
            <Button type="submit" disabled={busy} className="gap-2 px-4">
              {busy ? '正在提交…' : application?.status === '退回' ? '修改并重提' : '提交审批'}
            </Button>
          </div>
        )}
      </form>
    </ContentSurface>
  )
}
