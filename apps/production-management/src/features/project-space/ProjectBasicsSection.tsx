import type { FormEvent, RefObject } from 'react'
import { MapPin, Pencil, Save } from '@swhi/system-ui/icons'
import {
  Button,
  Checkbox,
  Input,
  Panel,
  SelectControl,
  Textarea,
} from '@swhi/system-ui'
import { FormField, KeyValue, SectionHeading } from '@swhi/system-ui/patterns'
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import { ENTERPRISE_DICT_TYPES, parseOssIdList, type EnterpriseDictOption } from '@/services/enterprise-archiving'
import type { ProjectBasicsInput } from '@/services/projects'
import {
  CONSTRUCTION_NATURES,
  ENGINEERING_GRADES,
  ENGINEERING_SCALES,
  ENGINEERING_SUB_TYPES,
  ENGINEERING_TYPES,
} from '@/types/dictionaries'
import type { Person, PlanNode, Project, Stage } from '@/types/domain'

export function ProjectBasicsSection({
  project,
  stage,
  people,
  planRoot,
  canEditProject,
  editingBasics,
  setEditingBasics,
  basicsForm,
  setBasicsForm,
  basicsFormRef,
  enterpriseDicts,
  actionBusy,
  onBeginEdit,
  onSaveBasics,
}: {
  project: Project
  stage: Stage
  people: Person[]
  planRoot?: PlanNode
  canEditProject: boolean
  editingBasics: boolean
  setEditingBasics: (open: boolean) => void
  basicsForm: ProjectBasicsInput
  setBasicsForm: (next: ProjectBasicsInput) => void
  basicsFormRef: RefObject<HTMLFormElement | null>
  enterpriseDicts: Record<string, EnterpriseDictOption[] | undefined>
  actionBusy: boolean
  onBeginEdit: () => void
  onSaveBasics: (event: FormEvent) => Promise<void>
}) {
  const fact = (value: string | undefined) => value?.trim() || '待补充'
  const ossIds = parseOssIdList(project.ossId)

  return (
    <Panel className="p-4 sm:p-5">
      <SectionHeading
        title="项目概况"
        actions={
          canEditProject ? (
            <Button variant="outline" size="sm" type="button" onClick={onBeginEdit}>
              <Pencil size={14} />
              编辑基础属性
            </Button>
          ) : undefined
        }
      />
      <p className="mt-3 text-control leading-relaxed text-muted-foreground">{project.description}</p>
      <dl className="mt-4 grid gap-x-6 gap-y-4 border-t border-border pt-4 sm:grid-cols-2 xl:grid-cols-3">
        <KeyValue label="工程类型">
          {project.type}
          {project.type === '多类型组合' && project.subTypes?.length
            ? `（${project.subTypes.join('、')}）`
            : ''}
        </KeyValue>
        <KeyValue label="建设阶段">{stage.name}</KeyValue>
        <KeyValue label="工程等别">{fact(project.engineeringGrade)}</KeyValue>
        <KeyValue label="工程规模">{fact(project.engineeringScale)}</KeyValue>
        <KeyValue label="建设性质">{fact(project.constructionNature)}</KeyValue>
        <KeyValue label="项目设总">{people.find((p) => p.id === project.leadId)?.name ?? '待指定'}</KeyValue>
        <KeyValue label="顾客名称">{project.owner}</KeyValue>
        <KeyValue label="顾客联系人">
          {fact(project.customerContactName)} · {fact(project.customerContactPhone)}
        </KeyValue>
        <KeyValue label="合同引用">{project.contract || '待补充'}</KeyValue>
        <KeyValue label="工程区域">
          {project.region} · {project.basin || '流域待核实'}
        </KeyValue>
        <KeyValue label="阶段计划起止">
          <span className="tabular">
            {planRoot ? `${planRoot.startDate} 至 ${planRoot.endDate}` : `${stage.start} 至 ${stage.end}`}
          </span>
        </KeyValue>
        <KeyValue label="工程定位">
          <span className="inline-flex items-center gap-1.5">
            <MapPin size={14} aria-hidden="true" />
            {project.location ?? '待补充定位'}
          </span>
        </KeyValue>
        <KeyValue label="工程及承接范围" className="sm:col-span-2 xl:col-span-3">
          {fact(project.projectScope)}
        </KeyValue>
        <KeyValue label="工程特征与设计依据" className="sm:col-span-2 xl:col-span-3">
          {fact(project.engineeringTraits)}
        </KeyValue>
        <KeyValue label="项目管理目标" className="sm:col-span-2 xl:col-span-3">
          {fact(project.managementGoals)}
        </KeyValue>
        <KeyValue label="立项与业务来源" className="sm:col-span-2 xl:col-span-3">
          {project.contract ? `合同 / 委托依据：${project.contract}` : '立项审批建档'}
          {project.owner ? ` · 委托单位：${project.owner}` : ''}
        </KeyValue>
      </dl>

      {ossIds.length > 0 && (
        <div className="mt-4 border-t border-border pt-4">
          <EnterpriseAttachmentField
            ossIds={ossIds}
            projectId={project.id}
            projectName={project.name}
            projectCode={project.code}
            category="approval"
            readOnly
          />
        </div>
      )}

      {editingBasics && (
        <form
          className="mt-5 border-t border-border pt-5"
          ref={basicsFormRef}
          onSubmit={(event) => void onSaveBasics(event)}
        >
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <FormField label="项目名称" htmlFor="project-basics-name" required>
              <Input
                id="project-basics-name"
                required
                maxLength={200}
                value={basicsForm.name}
                onChange={(event) => setBasicsForm({ ...basicsForm, name: event.target.value })}
              />
            </FormField>
            <FormField label="工程类型">
              <SelectControl
                label="工程类型"
                value={basicsForm.type}
                onChange={(type) =>
                  setBasicsForm({
                    ...basicsForm,
                    type,
                    subTypes: type === '多类型组合' ? (basicsForm.subTypes ?? []) : [],
                  })
                }
                options={
                  (enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringType]?.length ?? 0) > 0
                    ? enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringType]!.map((item) => ({
                        value: item.value,
                        label: item.label,
                      }))
                    : ENGINEERING_TYPES.map((item) => ({
                        value: item.label,
                        label: `${item.code} ${item.label}`,
                      }))
                }
              />
            </FormField>
            <FormField label="工程等别">
              <SelectControl
                label="工程等别"
                value={basicsForm.engineeringGrade ?? '待确定'}
                onChange={(engineeringGrade) => setBasicsForm({ ...basicsForm, engineeringGrade })}
                options={
                  (enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringGrade]?.length ?? 0) > 0
                    ? enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringGrade]!.map((item) => ({
                        value: item.value,
                        label: item.label,
                      }))
                    : ENGINEERING_GRADES.map((value) => ({ value, label: value }))
                }
              />
            </FormField>
            <FormField label="工程规模">
              <SelectControl
                label="工程规模"
                value={basicsForm.engineeringScale ?? ''}
                onChange={(engineeringScale) => setBasicsForm({ ...basicsForm, engineeringScale })}
                options={
                  (enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringScale]?.length ?? 0) > 0
                    ? enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringScale]!.map((item) => ({
                        value: item.value,
                        label: item.label,
                      }))
                    : ENGINEERING_SCALES.map((value) => ({ value, label: value }))
                }
              />
            </FormField>
            <FormField label="建设性质">
              <SelectControl
                label="建设性质"
                value={basicsForm.constructionNature ?? '新建'}
                onChange={(constructionNature) => setBasicsForm({ ...basicsForm, constructionNature })}
                options={
                  (enterpriseDicts[ENTERPRISE_DICT_TYPES.constructionNature]?.length ?? 0) > 0
                    ? enterpriseDicts[ENTERPRISE_DICT_TYPES.constructionNature]!.map((item) => ({
                        value: item.value,
                        label: item.label,
                      }))
                    : CONSTRUCTION_NATURES.map((value) => ({ value, label: value }))
                }
              />
            </FormField>
            <FormField label="建设阶段（只读）">
              <Input value={stage.name} readOnly className="bg-muted/40" />
            </FormField>
            {basicsForm.type === '多类型组合' && (
              <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3 sm:col-span-2 xl:col-span-3">
                <span className="block text-control font-medium text-foreground">
                  多类型组合 — 具体组成类型
                </span>
                <div className="grid gap-2 sm:grid-cols-3">
                  {ENGINEERING_SUB_TYPES.map((item) => {
                    const checked = (basicsForm.subTypes ?? []).includes(item.label)
                    return (
                      <label key={item.code} className="flex items-center gap-2 text-supporting text-foreground">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(value) => {
                            const list = basicsForm.subTypes ?? []
                            setBasicsForm({
                              ...basicsForm,
                              subTypes:
                                value === true
                                  ? [...new Set([...list, item.label])]
                                  : list.filter((e) => e !== item.label),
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
            <FormField label="行政区域" htmlFor="project-basics-region" required>
              <Input
                id="project-basics-region"
                required
                maxLength={100}
                value={basicsForm.region}
                onChange={(event) => setBasicsForm({ ...basicsForm, region: event.target.value })}
              />
            </FormField>
            <FormField label="流域" htmlFor="project-basics-basin">
              <Input
                id="project-basics-basin"
                maxLength={100}
                value={basicsForm.basin}
                onChange={(event) => setBasicsForm({ ...basicsForm, basin: event.target.value })}
              />
            </FormField>
            <FormField label="工程所在地" htmlFor="project-basics-location" required>
              <Input
                id="project-basics-location"
                required
                maxLength={200}
                value={basicsForm.location}
                onChange={(event) => setBasicsForm({ ...basicsForm, location: event.target.value })}
              />
            </FormField>
            <FormField label="顾客联系人" htmlFor="project-basics-contact-name" required>
              <Input
                id="project-basics-contact-name"
                required
                maxLength={100}
                value={basicsForm.customerContactName}
                onChange={(event) =>
                  setBasicsForm({ ...basicsForm, customerContactName: event.target.value })
                }
              />
            </FormField>
            <FormField label="联系电话" htmlFor="project-basics-contact-phone" required>
              <Input
                id="project-basics-contact-phone"
                required
                maxLength={50}
                value={basicsForm.customerContactPhone}
                onChange={(event) =>
                  setBasicsForm({ ...basicsForm, customerContactPhone: event.target.value })
                }
              />
            </FormField>
            <FormField label="工程及承接范围" htmlFor="project-basics-scope" required>
              <Textarea
                id="project-basics-scope"
                required
                maxLength={10000}
                value={basicsForm.projectScope}
                onChange={(event) => setBasicsForm({ ...basicsForm, projectScope: event.target.value })}
              />
            </FormField>
            <FormField label="工程特征与设计依据" htmlFor="project-basics-traits">
              <Textarea
                id="project-basics-traits"
                maxLength={10000}
                value={basicsForm.engineeringTraits}
                onChange={(event) =>
                  setBasicsForm({ ...basicsForm, engineeringTraits: event.target.value })
                }
              />
            </FormField>
            <FormField
              label="项目管理目标"
              htmlFor="project-basics-goals"
              required
              className="sm:col-span-2 xl:col-span-3"
            >
              <Textarea
                id="project-basics-goals"
                required
                maxLength={10000}
                value={basicsForm.managementGoals}
                onChange={(event) => setBasicsForm({ ...basicsForm, managementGoals: event.target.value })}
              />
            </FormField>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="max-w-xl text-supporting leading-relaxed text-muted-foreground">
              合同、顾客名称及财务来源只读。修改范围属性需要作为新阶段的计划依据另行维护。
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" type="button" onClick={() => setEditingBasics(false)}>
                取消
              </Button>
              <Button type="submit" disabled={actionBusy}>
                <Save size={15} />
                {actionBusy ? '正在保存…' : '保存基础属性'}
              </Button>
            </div>
          </div>
        </form>
      )}
    </Panel>
  )
}
