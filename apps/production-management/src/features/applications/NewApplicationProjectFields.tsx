import { Input, SelectControl } from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import { useEffect, useMemo, useState } from 'react'
import type { PmProjectVo } from '@swhi/api-client/legacy/enterprise-pm'
import { useSystemHostStatus } from '@/integration/host-status'
import {
  applicationProjectFacts,
  clearApplicationProjectFields,
  fillApplicationDraft,
  projectCatalogChoices,
} from '@/services/application-project'
import type { ApplicationDraftInput } from '@/services/applications'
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
    return () => {
      active = false
    }
  }, [canLoad])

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

  function chooseProject(projectId: string) {
    setSelectedProjectId(projectId)
    onProjectId?.(projectId)
    const project = catalog.projects.find((item) => toIdString(item.id) === projectId)
    if (!project) {
      onApply(clearApplicationProjectFields(form), '', false)
      return
    }
    const next = fillApplicationDraft(form, project, people)
    const chiefId = toIdString(project.chiefUserId)
    const chiefName = project.chiefUserName?.trim() ?? ''
    const leadLabel = next.leadId === chiefId && chiefName
      ? chiefName
      : people.find((person) => person.id === next.leadId)?.name ?? next.leadId
    onApply(next, leadLabel, Boolean(next.stageName))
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
    </>
  )
}
