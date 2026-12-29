import { Checkbox, Input, SelectControl } from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import { useEffect, useMemo, useState } from 'react'
import type { PmApproverCandidateVo, PmProjectVo } from '@swhi/api-client/legacy/enterprise-pm'
import { useSystemHostStatus } from '@/integration/host-status'
import {
  applicationProjectFacts,
  clearApplicationProjectFields,
  fillApplicationDraft,
  projectCatalogChoices,
} from '@/services/application-project'
import type { ApplicationDraftInput } from '@/services/applications'
import { loadApproverCandidates, loadDesignStageOptions } from '@/services/enterprise-applications'
import { loadEveryEnterpriseProject } from '@/services/enterprise-directory'
import { toIdString } from '@/services/enterprise-archiving'

const emptyFacts = {
  engineeringName: '',
  projectCode: '',
  contractNo: '',
  contractAmount: '',
  ownerName: '',
  location: '',
}

export function NewApplicationProjectFields({
  form,
  people,
  onApply,
  onProjectId,
}: {
  form: ApplicationDraftInput
  people: readonly { id: string; name: string }[]
  onApply: (next: ApplicationDraftInput, leadLabel: string, stageLocked: boolean) => void
  onProjectId?: (projectId: string) => void
}) {
  const hosted = useSystemHostStatus((state) => state.hosted)
  const businessAuth = useSystemHostStatus((state) => state.businessAuth)
  const canLoad = hosted && businessAuth === 'authenticated'
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [leadLabel, setLeadLabel] = useState('')
  const [stageLocked, setStageLocked] = useState(false)
  const [designStageOptions, setDesignStageOptions] = useState<string[]>([])
  const [approverCandidates, setApproverCandidates] = useState<PmApproverCandidateVo[]>([])
  const [catalog, setCatalog] = useState<{ status: 'idle' | 'ready' | 'error'; projects: PmProjectVo[] }>({
    status: 'idle',
    projects: [],
  })

  useEffect(() => {
    if (!canLoad) return
    let active = true
    void loadEveryEnterpriseProject(() => active)
      .then((projects) => {
        if (active) setCatalog({ status: 'ready', projects })
      })
      .catch(() => {
        if (active) setCatalog({ status: 'error', projects: [] })
      })
    void loadDesignStageOptions()
      .then((options) => {
        if (active) setDesignStageOptions(options)
      })
      .catch(() => {
        if (active) setDesignStageOptions([])
      })
    return () => {
      active = false
    }
  }, [canLoad])

  useEffect(() => {
    if (!canLoad) return
    let active = true
    void loadApproverCandidates(selectedProjectId || undefined)
      .then((rows) => {
        if (active) setApproverCandidates(rows)
      })
      .catch(() => {
        if (active) setApproverCandidates([])
      })
    return () => {
      active = false
    }
  }, [canLoad, selectedProjectId])

  const choices = useMemo(() => projectCatalogChoices(catalog.projects), [catalog.projects])
  const selected = catalog.projects.find((project) => toIdString(project.id) === selectedProjectId) ?? null
  const facts = selected ? applicationProjectFacts(selected) : emptyFacts
  const pending = canLoad && catalog.status === 'idle'
  const hint = !canLoad
    ? '请从系统桌面进入后再选择项目。'
    : catalog.status === 'error'
      ? '项目列表加载失败，请稍后重试。'
      : pending
        ? '正在读取项目列表…'
        : '只显示项目名称。选择后回填该项目已有信息。'
  const selectedDesignStages = form.designStages ?? []
  const approverOptions = [
    { value: '', label: '请选择自定义负责审批人' },
    ...approverCandidates.flatMap((candidate) => {
      const id = toIdString(candidate.userId)
      if (!id) return []
      const name = candidate.nickname?.trim() || id
      const dept = candidate.deptName?.trim()
      return [{ value: id, label: dept ? `${name} · ${dept}` : name }]
    }),
  ]

  function applyDraft(next: ApplicationDraftInput, nextLeadLabel = leadLabel, nextStageLocked = stageLocked) {
    setLeadLabel(nextLeadLabel)
    setStageLocked(nextStageLocked)
    onApply(next, nextLeadLabel, nextStageLocked)
  }

  function chooseProject(projectId: string) {
    setSelectedProjectId(projectId)
    onProjectId?.(projectId)
    const project = catalog.projects.find((item) => toIdString(item.id) === projectId)
    if (!project) {
      applyDraft(clearApplicationProjectFields(form), '', false)
      return
    }
    const next = fillApplicationDraft(form, project, people)
    const chiefId = toIdString(project.chiefUserId)
    const chiefName = project.chiefUserName?.trim() ?? ''
    const nextLeadLabel = next.leadId === chiefId && chiefName
      ? chiefName
      : people.find((person) => person.id === next.leadId)?.name ?? next.leadId
    applyDraft(next, nextLeadLabel, Boolean(next.stageName))
  }

  const extras = [
    ['application-project-code', '项目编码', facts.projectCode],
    ['application-contract-no', '合同编号', facts.contractNo],
    ['application-contract-amount', '合同金额', facts.contractAmount],
    ['application-owner', '建设单位', facts.ownerName],
    ['application-location', '项目所在地', facts.location],
  ] as const

  return (
    <>
      <FormField label="项目名称" required hint={hint}>
        <SelectControl
          label="请选择项目"
          value={selectedProjectId}
          disabled={pending}
          onChange={chooseProject}
          options={[{ value: '', label: '请选择项目' }, ...choices.map((choice) => ({ value: choice.id, label: choice.name }))]}
        />
      </FormField>
      <FormField label="所属工程" htmlFor="application-engineering-name" hint={facts.engineeringName ? '新建项目时的必填项，不能修改' : undefined}>
        <Input id="application-engineering-name" value={facts.engineeringName} readOnly className="bg-muted/40" />
      </FormField>
      {extras.flatMap(([id, label, value]) => value ? [(
        <FormField key={id} label={label} htmlFor={id}>
          <Input id={id} value={value} readOnly className="bg-muted/40" />
        </FormField>
      )] : [])}
      <FormField label="设计阶段" hint="来自任务单设计阶段选项，可多选。">
        <div className="grid gap-2 sm:grid-cols-2">
          {designStageOptions.length ? designStageOptions.map((option) => {
            const checked = selectedDesignStages.includes(option)
            return (
              <label key={option} className="flex items-center gap-2 text-supporting text-foreground">
                <Checkbox
                  checked={checked}
                  disabled={!canLoad}
                  onCheckedChange={(value) => {
                    const next = value === true
                      ? [...new Set([...selectedDesignStages, option])]
                      : selectedDesignStages.filter((item) => item !== option)
                    applyDraft({ ...form, designStages: next })
                  }}
                />
                <span>{option}</span>
              </label>
            )
          }) : <p className="text-supporting text-muted-foreground">暂无设计阶段选项。</p>}
        </div>
      </FormField>
      <FormField label="自定义负责审批人">
        <SelectControl
          label="自定义负责审批人"
          value={form.customApproverUserId ?? ''}
          disabled={!canLoad}
          onChange={(customApproverUserId) => applyDraft({ ...form, customApproverUserId })}
          options={approverOptions}
        />
      </FormField>
    </>
  )
}
