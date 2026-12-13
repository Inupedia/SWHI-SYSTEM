import { TableViewport, WorkspaceSearch, WorkspaceTabs, WorkspaceToolbar } from '@swhi/system-ui/patterns/workspace'
import { useState } from 'react'
import { Check, FileUp, Plus, RefreshCw, Settings2, ShieldAlert, ShieldCheck, Trash2 } from '@swhi/system-ui/icons'
import { Link, useSearchParams } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import {
  Empty,
  KeyValue,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { useS8 } from '@/stores/s8'
import { useProduction } from '@/stores/production'
import { useSystemHostStatus } from '@/integration/host-status'
import type { ApprovalRouteConfig, DictionaryConfig, MockBackupManifestKey } from '@/types/domain'
import type { MockPermissionProbeResult } from '@/services/security-demo'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { useConfirm } from '@swhi/system-ui/patterns/confirm-context'
import { Avatar, AvatarFallback } from '@swhi/system-ui/ui/avatar'
import { Button } from '@swhi/system-ui/ui/button'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { Input } from '@swhi/system-ui/ui/input'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { ScrollableTabsContent, Tabs, TabsTrigger } from '@swhi/system-ui/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@swhi/system-ui/ui/table'

const processes: ApprovalRouteConfig['process'][] = ['项目关闭', '项目重开', '后评价审议', '产品质量核对', '计划审批']
const modules = ['交付', '归档', '关闭', '空间', '配置', '接口', '权限']
const backupManifestFields: { key: MockBackupManifestKey; label: string }[] = [
  { key: 'businessRecords', label: '项目、阶段与设计任务' },
  { key: 'approvalRecords', label: '任务提交、校审与流程记录' },
  { key: 'attachmentMetadata', label: '附件元数据（不含文件正文）' },
  { key: 'fileVersionHistory', label: '附件、计划与配置版本记录' },
  { key: 'permissionBindings', label: '人员任命与权限关系' },
  { key: 'templateAndConfigVersions', label: '表单模板与系统配置版本' },
]
const adminTabs = [
  ['overview', '组织与人员'],
  ['approvals', '岗位与审批链'],
  ['dictionaries', '字典与模板'],
  ['interfaces', '接口任务'],
  ['audit', '审计日志'],
  ['security', '权限拒绝 Mock'],
  ['backup', '备份恢复 Mock'],
] as const

function formatDateTime(value: string) {
  return value.slice(0, 16).replace('T', ' ')
}

export function SystemAdministration() {
  const actorId = useProduction((state) => state.actorId)
  const hostHosted = useSystemHostStatus((state) => state.hosted)
  const visibleAdminTabs = hostHosted
    ? adminTabs.filter(([id]) => id === 'dictionaries' || id === 'interfaces' || id === 'audit')
    : adminTabs
  const confirm = useConfirm()
  const production = useProduction((state) => state.data)
  const data = useS8((state) => state.data)
  const actions = useS8(useShallow((state) => ({
    openConfigDraft: state.openConfigDraft, setApprovalRoute: state.setApprovalRoute, setDictionary: state.setDictionary,
    setInterface: state.setInterface, setTemplateVersion: state.setTemplateVersion, setAccessScopes: state.setAccessScopes,
    publishConfig: state.publishConfig, retryInterfaceJob: state.retryInterfaceJob, importPeople: state.importPeople,
    createMockBackup: state.createMockBackup, restoreMockBackup: state.restoreMockBackup,
    simulateDuplicateNotificationSubmission: state.simulateDuplicateNotificationSubmission,
    runAuthorizationDenialDemo: state.runAuthorizationDenialDemo,
  })))
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState(() => {
    const requested = params.get('tab')
    return visibleAdminTabs.some(([id]) => id === requested) ? requested! : visibleAdminTabs[0][0]
  })
  const [versionId, setVersionId] = useState('')
  const auditModule = params.get('module') ?? ''
  const auditSearch = params.get('audit') ?? ''
  const setAuditModule = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('module', value)
    else next.delete('module')
    return next
  }, { replace: true })
  const setAuditSearch = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('audit', value)
    else next.delete('audit')
    return next
  }, { replace: true })
  const [templateValue, setTemplateValue] = useState<string | null>(null)
  const [endpointValues, setEndpointValues] = useState<Record<string, string>>({})
  const [dictionaryValues, setDictionaryValues] = useState<DictionaryConfig['values'] | null>(null)
  const [newValue, setNewValue] = useState({ value: '', label: '' })
  const [peopleFile, setPeopleFile] = useState('')
  const [peopleImporting, setPeopleImporting] = useState(false)
  const scopeSearch = params.get('scope') ?? ''
  const setScopeSearch = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('scope', value)
    else next.delete('scope')
    return next
  }, { replace: true })
  const [permissionProbeResults, setPermissionProbeResults] = useState<MockPermissionProbeResult[]>([])
  const releases = data?.releases ?? []
  const published = releases.filter((item) => item.status === '已发布').sort((a, b) => b.version - a.version)[0]
  const activeVersion = releases.find((item) => item.id === versionId) ?? releases.filter((item) => item.status === '草稿').sort((a, b) => b.version - a.version)[0] ?? published
  const isAdmin = published?.adminIds.includes(actorId) ?? false
  const canAudit = Boolean(published?.auditorIds.includes(actorId) || isAdmin)
  const scopeSearchQuery = scopeSearch.trim().toLocaleLowerCase()
  const scopePeople = (production?.people ?? []).filter((person) =>
    `${person.name} ${person.department}`.toLocaleLowerCase().includes(scopeSearchQuery),
  )
  const routeSelections = activeVersion?.approvalRoutes ?? []
  const selectedDictionary = activeVersion?.dictionaries[0]
  const auditEvents = canAudit ? (data?.auditEvents ?? []).filter((event) => {
    const search = auditSearch.trim().toLowerCase()
    return (!auditModule || event.module === auditModule) && (!search || `${event.objectId} ${event.action} ${event.detail}`.toLowerCase().includes(search))
  }) : []
  const run = (command: () => unknown, success: string) => {
    try {
      command()
      notify.success(success)
    } catch (cause) {
      notify.error(messageOf(cause, '配置操作失败。'))
    }
  }
  const runPermissionDenialDemo = () => {
    try {
      setPermissionProbeResults(actions.runAuthorizationDenialDemo(actorId))
      notify.success('权限演示已完成', { description: '请核对拒绝结果和脱敏审计记录。' })
    } catch (cause) {
      notify.error(messageOf(cause, '权限拒绝演示失败。'))
    }
  }
  const openDraft = () => run(() => { const draft = actions.openConfigDraft(actorId); setVersionId(draft.id) }, '已创建当前配置的下一版本草稿。')
  const publishActiveConfig = async () => {
    if (!activeVersion) return
    const confirmed = await confirm({
      title: `发布 V${activeVersion.version} 配置？`,
      description: '发布后，审批链、访问范围和字典将立即对全系统生效。',
      details: '已发布版本会保留为历史版本；请确认审批链与访问范围已核对。',
      confirmLabel: '校验并发布',
    })
    if (!confirmed) return
    run(() => actions.publishConfig(actorId, activeVersion.id), `V${activeVersion.version} 已发布。`)
  }
  const saveRoute = (route: ApprovalRouteConfig, approverId: string, checked: boolean) => {
    if (!activeVersion) return
    const current = routeSelections.find((item) => item.process === route.process)?.approverIds ?? []
    const approverIds = checked ? [...current, approverId] : current.filter((id) => id !== approverId)
    run(() => actions.setApprovalRoute(actorId, activeVersion.id, { ...route, approverIds }), `${route.process}审批链草稿已保存。`)
  }
  const saveScopes = (key: 'adminIds' | 'auditorIds' | 'spatialMaintainerIds', personId: string, checked: boolean) => {
    if (!activeVersion) return
    const value = { adminIds: activeVersion.adminIds, auditorIds: activeVersion.auditorIds, spatialMaintainerIds: activeVersion.spatialMaintainerIds }
    value[key] = checked ? [...value[key], personId] : value[key].filter((id) => id !== personId)
    run(() => actions.setAccessScopes(actorId, activeVersion.id, value), '配置访问范围草稿已保存。')
  }
  const saveDictionary = (values = dictionaryValues ?? selectedDictionary?.values ?? []) => {
    if (!activeVersion || !selectedDictionary) return
    run(() => actions.setDictionary(actorId, activeVersion.id, { ...selectedDictionary, values }), '字典草稿已保存。')
  }
  const changeInterface = (interfaceId: string, mode: '接口' | '归口登记') => {
    if (!activeVersion) return
    const item = activeVersion.interfaceModes.find((entry) => entry.id === interfaceId)
    if (!item) return
    run(() => actions.setInterface(actorId, activeVersion.id, interfaceId, { mode, endpoint: endpointValues[interfaceId] ?? item.endpoint }), '接口模式草稿已保存；没有改变外部接入状态。')
  }
  const importPeople = async (file?: File) => {
    if (!file) return
    setPeopleImporting(true)
    try { const content = await file.text(); const rows = actions.importPeople(actorId, file.name, content); setPeopleFile(file.name); notify.success(`已导入 ${rows.length} 人`, { description: '人员目录数据只保存在当前运行期。' }) }
    catch (cause) { notify.error(messageOf(cause, '人员 CSV 导入失败。')) }
    finally { setPeopleImporting(false) }
  }
  if (!production || !data) return (
    <PageLayout>
      <Panel className="shrink-0 p-4">
        <Empty title="配置数据正在加载" detail="请稍后重试。" />
      </Panel>
    </PageLayout>
  )

  return (
    <PageLayout>
      <PageHeader
        title={hostHosted ? '业务字典与审计' : '系统配置与审计'}
      >
        <ToneBadge tone="brand">
          <Settings2 size={11} aria-hidden="true" />
          {hostHosted ? '账号与权限已由 SWHI 系统统一托管' : '技术管理工作区'}
        </ToneBadge>
      </PageHeader>

      {!isAdmin && !canAudit ? (
        <Panel className="shrink-0 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-warning-soft text-warning">
                <ShieldCheck size={22} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="text-balance text-body font-semibold text-foreground">无配置或审计访问权限</h2>
                <p className="max-w-3xl text-balance text-control leading-relaxed text-muted-foreground">
                  当前演示身份不在已发布的技术管理员或审计人员范围。此提示只演示前端边界，真实授权必须由服务端校验。
                </p>
              </div>
            </div>
            <Button asChild variant="outline" size="sm" className="h-9 self-start">
              <Link to="/workbench">返回我的工作台</Link>
            </Button>
          </div>
        </Panel>
      ) : null}

      {isAdmin || canAudit ? (
        <>
          <Panel className="relative shrink-0 overflow-hidden p-4">
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-control font-semibold text-foreground">
                  {activeVersion ? `V${activeVersion.version} · ${activeVersion.status}` : '尚无已发布配置'}
                </p>
                <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">
                  {activeVersion?.publishedAt
                    ? `最近发布 ${activeVersion.publishedAt.slice(0, 10)} · ${production.people.find((person) => person.id === activeVersion.publishedBy)?.name}`
                    : '草稿配置仅对授权技术管理员可编辑'}
                </p>
              </div>
              {isAdmin ? (
                <div>
                  {activeVersion?.status === '草稿' ? (
                    <Button
                      size="sm"
                      className="h-9 gap-1.5"
                      type="button"
                      onClick={() => void publishActiveConfig()}
                    >
                      <Check size={14} />
                      校验并发布配置
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" className="h-9 gap-1.5" type="button" onClick={openDraft}>
                      <Plus size={14} />
                      新建配置草稿
                    </Button>
                  )}
                </div>
              ) : null}
            </div>
          </Panel>

          <Tabs
            value={tab}
            onValueChange={(value) => {
              setTab(value)
              setParams((current) => {
                const next = new URLSearchParams(current)
                if (value === 'overview') next.delete('tab')
                else next.set('tab', value)
                return next
              }, { replace: true })
            }}
            className="flex min-h-0 flex-1 flex-col gap-3"
          >
            <WorkspaceToolbar
              standalone
              compactViewsLabel={visibleAdminTabs.find(([id]) => id === tab)?.[1]}
              views={
                <WorkspaceTabs aria-label="系统设置模块">
                  {visibleAdminTabs.map(([id, label]) => (
                    <TabsTrigger key={id} value={id} className="h-8 shrink-0 px-3 text-control">
                      {label}
                    </TabsTrigger>
                  ))}
                </WorkspaceTabs>
              }
            />

            <ScrollableTabsContent value="overview" aria-label="组织与人员" className="m-0 min-h-0 flex-1">
              <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
                <Panel className="overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/80 p-4">
                    <SectionHeading
                      title="演示组织人员"
                    />
                    <ToneBadge tone="brand">{production.people.length} 人</ToneBadge>
                  </div>
                  <TableViewport
                    className="max-h-[420px] rounded-none border-0"
                    aria-label="演示组织人员"
                  >
                    <Table containerProps={null} className="min-w-[460px] text-control">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="pl-4">人员</TableHead>
                          <TableHead>部门</TableHead>
                          <TableHead>人员 ID</TableHead>
                          <TableHead className="pr-4 text-right">状态</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {production.people.map((person) => (
                          <TableRow key={person.id}>
                            <TableCell className="pl-4">
                              <span className="flex items-center gap-2">
                                <Avatar className="size-7">
                                  <AvatarFallback className="bg-accent text-supporting font-medium text-accent-foreground">
                                    {person.name.slice(0, 1)}
                                  </AvatarFallback>
                                </Avatar>
                                <strong className="text-control font-medium text-foreground">{person.name}</strong>
                              </span>
                            </TableCell>
                            <TableCell className="text-control">{person.department}</TableCell>
                            <TableCell className="font-mono text-supporting text-muted-foreground">{person.id}</TableCell>
                            <TableCell className="pr-4 text-right">
                              <Status value="有效" />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableViewport>
                  {isAdmin ? (
                    <div className="flex flex-wrap items-center gap-3 border-t border-border p-4">
                      <FileButton
                        accept=".csv,text/csv"
                        size="sm"
                        disabled={peopleImporting}
                        onSelect={(files) => void importPeople(files[0])}
                      >
                        <FileUp size={14} aria-hidden="true" />
                        {peopleImporting ? '导入中…' : '选择人员 CSV'}
                      </FileButton>
                      <small className="text-supporting leading-relaxed text-muted-foreground">
                        {peopleFile ? `最近导入：${peopleFile}` : '表头格式：id,name,department；只新增 ID，不覆盖现有人员。'}
                      </small>
                    </div>
                  ) : null}
                </Panel>

                <Panel className="overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border p-4">
                    <SectionHeading
                      title="技术角色范围"
                    />
                    <ToneBadge tone="neutral">{activeVersion?.status ?? '只读'}</ToneBadge>
                  </div>
                  <WorkspaceToolbar
                    search={
                      <WorkspaceSearch
                        id="admin-scope-search"
                        label="按姓名或部门筛选技术角色人员"
                        placeholder="按姓名或部门筛选人员"
                        value={scopeSearch}
                        onChange={setScopeSearch}
                      />
                    }
                  />
                  <div className="divide-y divide-border">
                    {(['adminIds', 'auditorIds', 'spatialMaintainerIds'] as const).map((key) => {
                      const labels = { adminIds: '技术配置管理员', auditorIds: '审计查询', spatialMaintainerIds: '空间图层维护' }
                      const selected = activeVersion?.[key] ?? []
                      return (
                        <fieldset
                          className="space-y-2 p-4"
                          key={key}
                          disabled={!isAdmin || activeVersion?.status !== '草稿'}
                        >
                          <legend className="flex w-full flex-wrap items-center justify-between gap-2 text-control font-semibold text-foreground">
                            {labels[key]}
                            <small className="tabular text-supporting font-normal text-muted-foreground">
                              {selected.length}/{production.people.length}
                            </small>
                          </legend>
                          {scopePeople.length ? (
                            <div className="grid gap-1.5 sm:grid-cols-2">
                              {scopePeople.map((person) => (
                                <label
                                  key={person.id}
                                  className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 text-control"
                                >
                                  <Checkbox
                                    checked={selected.includes(person.id)}
                                    onCheckedChange={(value) => saveScopes(key, person.id, value === true)}
                                  />
                                  <span className="truncate">
                                    {person.name} · {person.department}
                                  </span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <p className="text-supporting text-muted-foreground" role="status">
                              没有找到匹配的人员。
                            </p>
                          )}
                        </fieldset>
                      )
                    })}
                  </div>
                </Panel>
              </div>
            </ScrollableTabsContent>

            <ScrollableTabsContent value="approvals" aria-label="岗位与审批链" className="m-0 min-h-0 flex-1" contentClassName="p-4">
              <Panel className="overflow-hidden">
                <div className="border-b border-border p-4">
                  <SectionHeading
                    title="审批岗位配置"
                    description="审批人必须有效且与申请人不同；缺人审批链会阻断业务提交或配置发布。"
                  />
                </div>
                <div className="divide-y divide-border">
                  {processes.map((process) => {
                    const route = routeSelections.find((item) => item.process === process) ?? { id: `route-${process}`, process, approverIds: [] }
                    return (
                      <fieldset
                        className="space-y-3 p-4"
                        key={process}
                        disabled={!isAdmin || activeVersion?.status !== '草稿'}
                      >
                        <legend className="text-control font-semibold text-foreground">{process}</legend>
                        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                          {production.people.map((person) => (
                            <label
                              key={person.id}
                              className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 text-control"
                            >
                              <Checkbox
                                checked={route.approverIds.includes(person.id)}
                                onCheckedChange={(value) => saveRoute(route, person.id, value === true)}
                              />
                              <span className="min-w-0 flex-1 truncate text-foreground">{person.name}</span>
                              <small className="max-w-[45%] truncate text-supporting text-muted-foreground">{person.department}</small>
                            </label>
                          ))}
                        </div>
                        <small className="block text-supporting text-muted-foreground">
                          当前审批人：
                          {route.approverIds.map((id) => production.people.find((person) => person.id === id)?.name ?? id).join('、') || '未配置'}
                        </small>
                      </fieldset>
                    )
                  })}
                </div>
              </Panel>
            </ScrollableTabsContent>

            <ScrollableTabsContent value="dictionaries" aria-label="字典与模板" className="m-0 min-h-0 flex-1" contentClassName="p-4">
              <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
                <Panel className="overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border p-4">
                    <SectionHeading
                      title="业务字典"
                    />
                    <ToneBadge tone="brand">{activeVersion?.dictionaries.length ?? 0} 组</ToneBadge>
                  </div>
                  <div className="space-y-3 p-4">
                    {selectedDictionary ? (
                      <>
                        <h3 className="text-control font-semibold text-foreground">{selectedDictionary.name}</h3>
                        <div className="space-y-2">
                          {(dictionaryValues ?? selectedDictionary.values).map((item, index) => (
                            <div
                              key={index}
                              className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] sm:items-end"
                            >
                              <FormField label="值" htmlFor={`admin-dict-value-${index}`}>
                                <Input
                                  id={`admin-dict-value-${index}`}
                                  disabled={!isAdmin || activeVersion?.status !== '草稿'}
                                  value={item.value}
                                  onChange={(event) => setDictionaryValues((current) => (current ?? selectedDictionary.values).map((row, i) => i === index ? { ...row, value: event.target.value } : row))}
                                  className="h-10 text-control"
                                />
                              </FormField>
                              <FormField label="显示名称" htmlFor={`admin-dict-label-${index}`}>
                                <Input
                                  id={`admin-dict-label-${index}`}
                                  disabled={!isAdmin || activeVersion?.status !== '草稿'}
                                  value={item.label}
                                  onChange={(event) => setDictionaryValues((current) => (current ?? selectedDictionary.values).map((row, i) => i === index ? { ...row, label: event.target.value } : row))}
                                  className="h-10 text-control"
                                />
                              </FormField>
                              <label className="flex h-10 items-center gap-2 text-control text-foreground">
                                <Checkbox
                                  disabled={!isAdmin || activeVersion?.status !== '草稿'}
                                  checked={item.active}
                                  onCheckedChange={(value) => setDictionaryValues((current) => (current ?? selectedDictionary.values).map((row, i) => i === index ? { ...row, active: value === true } : row))}
                                />
                                <span>启用</span>
                              </label>
                              {isAdmin && activeVersion?.status === '草稿' ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-10 text-muted-foreground hover:bg-danger-soft hover:text-danger"
                                  aria-label={`删除字典项 ${item.label || item.value || index + 1}`}
                                  onClick={() => setDictionaryValues((current) => (current ?? selectedDictionary.values).filter((_, i) => i !== index))}
                                >
                                  <Trash2 size={15} />
                                </Button>
                              ) : null}
                            </div>
                          ))}
                        </div>
                        {isAdmin && activeVersion?.status === '草稿' ? (
                          <>
                            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-border p-3">
                              <FormField label="唯一字典值" htmlFor="admin-dict-value" className="min-w-[140px] flex-1">
                                <Input
                                  id="admin-dict-value"
                                  value={newValue.value}
                                  onChange={(event) => setNewValue((current) => ({ ...current, value: event.target.value }))}
                                  placeholder="唯一字典值"
                                  className="h-10 text-control"
                                />
                              </FormField>
                              <FormField label="显示名称" htmlFor="admin-dict-label" className="min-w-[140px] flex-1">
                                <Input
                                  id="admin-dict-label"
                                  value={newValue.label}
                                  onChange={(event) => setNewValue((current) => ({ ...current, label: event.target.value }))}
                                  placeholder="显示名称"
                                  className="h-10 text-control"
                                />
                              </FormField>
                              <Button
                                variant="outline"
                                size="sm"
                                type="button"
                                className="h-10 gap-1.5"
                                disabled={!newValue.value.trim() || !newValue.label.trim()}
                                onClick={() => {
                                  if (!newValue.value.trim() || !newValue.label.trim()) return
                                  setDictionaryValues((current) => [...(current ?? selectedDictionary.values), { value: newValue.value.trim(), label: newValue.label.trim(), active: true }])
                                  setNewValue({ value: '', label: '' })
                                }}
                              >
                                <Plus size={13} />
                                添加
                              </Button>
                            </div>
                            <Button variant="outline" size="sm" type="button" className="h-9" onClick={() => saveDictionary()}>
                              保存字典草稿
                            </Button>
                          </>
                        ) : null}
                      </>
                    ) : (
                      <Empty title="没有字典配置" detail="请先创建配置草稿或检查已发布版本。" />
                    )}
                  </div>
                </Panel>

                <Panel className="overflow-hidden">
                  <div className="border-b border-border p-4">
                    <SectionHeading
                      title="表单模板引用"
                    />
                  </div>
                  <div className="space-y-3 p-4">
                    <FormField label="模板目录 / 版本号" htmlFor="admin-template-version">
                      <Input
                        id="admin-template-version"
                        disabled={!isAdmin || activeVersion?.status !== '草稿'}
                        value={templateValue ?? activeVersion?.templateVersion ?? ''}
                        onChange={(event) => setTemplateValue(event.target.value)}
                        className="h-10 text-control"
                      />
                    </FormField>
                    {isAdmin && activeVersion?.status === '草稿' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        className="h-9"
                        onClick={() => run(() => {
                          actions.setTemplateVersion(actorId, activeVersion.id, (templateValue ?? activeVersion.templateVersion).trim())
                          setTemplateValue(null)
                        }, '模板版本引用已保存。')}
                      >
                        保存模板版本
                      </Button>
                    ) : null}
                    <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-3">
                      <KeyValue label="固定结构来源">
                        <strong className="font-medium text-foreground">prd/05_标准表单语义映射.csv</strong>
                        <small className="mt-1 block text-supporting leading-relaxed text-muted-foreground">
                          本页不生成已签署表单、不伪装 Word/PDF 正式导出。
                        </small>
                      </KeyValue>
                    </div>
                  </div>
                </Panel>
              </div>
            </ScrollableTabsContent>

            <ScrollableTabsContent value="interfaces" aria-label="接口任务" className="m-0 min-h-0 flex-1" contentClassName="p-4">
              <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
                <Panel className="overflow-hidden">
                  <div className="border-b border-border p-4">
                    <SectionHeading
                      title="接口独立运行设置"
                    />
                  </div>
                  <div className="divide-y divide-border">
                    {activeVersion?.interfaceModes.map((item) => (
                      <article className="space-y-3 p-4" key={item.id}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <strong className="block text-control font-semibold text-foreground">
                              {item.id} · {item.name}
                            </strong>
                            <small className="text-supporting text-muted-foreground">当前状态 · {item.status}</small>
                          </div>
                          <Status value={item.status} />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <FormField label="运行模式">
                            <SelectControl
                              label={`${item.name}运行模式`}
                              value={item.mode}
                              disabled={!isAdmin || activeVersion.status !== '草稿'}
                              onChange={(value) => changeInterface(item.id, value as '接口' | '归口登记')}
                              options={['接口', '归口登记'].map((value) => ({ value, label: value }))}
                              size="standard"
                            />
                          </FormField>
                          <FormField label="接口地址（可空）" htmlFor={`admin-endpoint-${item.id}`}>
                            <Input
                              id={`admin-endpoint-${item.id}`}
                              disabled={!isAdmin || activeVersion.status !== '草稿'}
                              value={endpointValues[item.id] ?? item.endpoint}
                              onChange={(event) => setEndpointValues((current) => ({ ...current, [item.id]: event.target.value }))}
                              placeholder="https://..."
                              className="h-10 text-control"
                            />
                          </FormField>
                        </div>
                        {isAdmin && activeVersion.status === '草稿' ? (
                          <Button
                            variant="outline"
                            size="sm"
                            type="button"
                            className="h-9"
                            onClick={() => changeInterface(item.id, item.mode)}
                          >
                            保存接口设置
                          </Button>
                        ) : null}
                        <small className="block text-supporting leading-relaxed text-muted-foreground">
                          连接状态由真实接口健康检查更新；当前页面不探测或调用外部地址。
                        </small>
                      </article>
                    ))}
                  </div>
                </Panel>

                <Panel className="overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border p-4">
                    <SectionHeading
                      title="接口与通知任务"
                    />
                    <ToneBadge tone="warning">
                      {data.jobs.filter((job) => job.status === '待重试').length} 待处理
                    </ToneBadge>
                  </div>
                  {data.jobs.length ? (
                    <TableViewport
                      aria-label="接口与通知任务，可横向滚动查看全部列"
                    >
                      <Table containerProps={null} className="min-w-[1080px] text-control">
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="pl-4">接口 / 业务对象</TableHead>
                            <TableHead>状态</TableHead>
                            <TableHead>尝试与更新</TableHead>
                            <TableHead>说明</TableHead>
                            <TableHead>幂等核对</TableHead>
                            <TableHead className="pr-4 text-right">
                              <span className="sr-only">操作</span>
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.jobs.map((job) => (
                            <TableRow key={job.id}>
                              <TableCell className="pl-4 align-top">
                                <strong className="block font-mono text-supporting font-medium text-foreground">
                                  {job.interfaceId} · {job.businessId}
                                </strong>
                                <span className="mt-0.5 block text-supporting text-muted-foreground">{job.kind}</span>
                              </TableCell>
                              <TableCell className="align-top">
                                <Status value={job.status} />
                              </TableCell>
                              <TableCell className="tabular align-top text-supporting text-muted-foreground">
                                {job.attempts} 次尝试
                                <span className="mt-0.5 block">{formatDateTime(job.updatedAt)}</span>
                              </TableCell>
                              <TableCell className="max-w-[320px] whitespace-normal align-top text-control leading-relaxed text-muted-foreground">
                                {job.message}
                              </TableCell>
                              <TableCell className="align-top">
                                {job.kind === '通知补发' ? (
                                  <div className="grid gap-0.5 text-supporting text-muted-foreground" aria-label="TC040 Mock 幂等核对">
                                    <span>
                                      幂等键 <strong className="font-mono text-foreground">{job.idempotencyKey}</strong>
                                    </span>
                                    <span>
                                      业务记录 <strong className="tabular text-foreground">{job.businessRecordCount ?? 1}</strong> · 关联待办{' '}
                                      <strong className="tabular text-foreground">{job.todoCount ?? 1}</strong>
                                    </span>
                                    <span>
                                      重复提交 <strong className="tabular text-foreground">{job.duplicateSubmissions ?? 0} 次</strong>
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-supporting text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell className="pr-4 text-right align-top">
                                <div className="flex flex-wrap justify-end gap-2">
                                  {isAdmin && job.kind === '通知补发' && job.notificationStatus === '待补发' && job.status === '待重试' ? (
                                    <>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        type="button"
                                        className="h-8 gap-1.5"
                                        onClick={() => run(() => actions.simulateDuplicateNotificationSubmission(actorId, job.id), '同一幂等键已复用原业务记录；没有新增业务记录或待办。')}
                                      >
                                        <RefreshCw size={13} />
                                        模拟同幂等键重复提交
                                      </Button>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        type="button"
                                        className="h-8 gap-1.5"
                                        onClick={() => run(() => actions.retryInterfaceJob(actorId, job.id), 'Mock 通知补发演练完成；业务记录和待办数量保持 1。')}
                                      >
                                        <RefreshCw size={13} />
                                        模拟通知恢复并补发
                                      </Button>
                                    </>
                                  ) : null}
                                  {isAdmin && job.kind !== '通知补发' && job.status === '待重试' ? (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      type="button"
                                      className="h-8 gap-1.5"
                                      onClick={() => run(() => actions.retryInterfaceJob(actorId, job.id), 'Mock 重试已提交，待归口确认。')}
                                    >
                                      <RefreshCw size={13} />
                                      提交 Mock 重试
                                    </Button>
                                  ) : null}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableViewport>
                  ) : (
                    <div className="p-4">
                      <Empty fill
                        title="没有失败任务"
                        detail="正式接口接入后，失败消息和重试状态会由 IF11 任务服务维护。"
                      />
                    </div>
                  )}
                </Panel>
              </div>
            </ScrollableTabsContent>

            <ScrollableTabsContent value="audit" aria-label="审计日志" className="m-0 min-h-0 flex-1" contentClassName="p-4">
              <Panel className="overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border p-4">
                  <SectionHeading
                    title="业务与配置审计"
                  />
                  <ToneBadge tone="brand">{auditEvents.length} 条</ToneBadge>
                </div>
                <WorkspaceToolbar
                  search={
                    <WorkspaceSearch
                      id="admin-audit-search"
                      label="对象 / 操作搜索"
                      placeholder="输入对象 ID、动作或摘要"
                      value={auditSearch}
                      onChange={setAuditSearch}
                    />
                  }
                  primaryFilters={
                    <SelectControl
                      label="审计模块"
                      value={auditModule}
                      onChange={setAuditModule}
                      options={[
                        { value: '', label: '全部模块' },
                        ...modules.map((value) => ({ value, label: value })),
                      ]}
                      size="standard"
                    />
                  }
                  filterCount={auditModule ? 1 : 0}
                  onResetFilters={() => setAuditModule('')}
                />
                {auditEvents.length ? (
                  <TableViewport
                    aria-label="业务与配置审计记录"
                  >
                    <Table containerProps={null} className="min-w-[920px] text-control">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="pl-4">时间</TableHead>
                          <TableHead>模块</TableHead>
                          <TableHead>对象 ID</TableHead>
                          <TableHead>操作</TableHead>
                          <TableHead>操作者</TableHead>
                          <TableHead className="pr-4">摘要</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {auditEvents.map((event) => (
                          <TableRow key={event.id}>
                            <TableCell className="tabular pl-4 text-supporting text-muted-foreground">
                              {event.createdAt.slice(0, 16).replace('T', ' ')}
                            </TableCell>
                            <TableCell>{event.module}</TableCell>
                            <TableCell className="font-mono text-supporting">{event.objectId}</TableCell>
                            <TableCell>{event.action}</TableCell>
                            <TableCell>{production.people.find((person) => person.id === event.actorId)?.name ?? event.actorId}</TableCell>
                            <TableCell className="max-w-[320px] whitespace-normal text-supporting text-muted-foreground">
                              {event.detail}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableViewport>
                ) : (
                  <div className="p-4">
                    <Empty fill title="没有匹配审计记录" detail="调整模块或对象过滤条件。" />
                  </div>
                )}
              </Panel>
            </ScrollableTabsContent>

            <ScrollableTabsContent value="security" aria-label="权限拒绝 Mock" className="m-0 min-h-0 flex-1" contentClassName="p-4">
              <Panel className="space-y-4 p-4">
                <SectionHeading
                  title="TC039 权限拒绝演示"
                  actions={<ToneBadge tone="brand">前端 Mock</ToneBadge>}
                />
                <div role="note" className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 p-3">
                  <ShieldAlert size={17} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
                  <div className="min-w-0">
                    <strong className="block text-control font-semibold text-foreground">演示边界</strong>
                    <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">
                      本页使用演示身份和内存数据；不能证明生产 API 鉴权、直链防护或管理员隔离。审计只保留对象、动作和拒绝结果，不记录文件名或正文。
                    </p>
                  </div>
                </div>
                {isAdmin ? (
                  <div className="rounded-xl border border-border bg-muted/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <strong className="block text-control font-semibold text-foreground">运行权限拒绝样例</strong>
                        <small className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                          普通用户尝试审批他人工时、下载无权材料；技术管理员尝试代替任命人员签署。
                        </small>
                      </div>
                      <Button type="button" className="h-10 gap-1.5" onClick={runPermissionDenialDemo}>
                        <ShieldCheck size={14} />
                        运行 TC039 Mock 演示
                      </Button>
                    </div>
                  </div>
                ) : null}
                {permissionProbeResults.length > 0 ? (
                  <div className="space-y-2" aria-label="TC039 拒绝结果">
                    {permissionProbeResults.map((result) => (
                      <article
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                        key={`${result.operation}:${result.actorId}`}
                      >
                        <span className="min-w-0">
                          <strong className="block text-control font-medium text-foreground">{result.operation}</strong>
                          <small className="block text-supporting text-muted-foreground">
                            {result.actorName} · {result.detail}
                          </small>
                        </span>
                        <ToneBadge tone={result.result === '拒绝（Mock）' && result.unchanged ? 'success' : 'warning'}>
                          {result.result} · {result.unchanged ? '状态未变' : '状态需核对'}
                        </ToneBadge>
                      </article>
                    ))}
                  </div>
                ) : (
                  <Empty
                    title="还没有拒绝演示记录"
                    detail={isAdmin ? '运行样例后，这里会显示 Service 返回结果；脱敏审计可在“审计日志”查看。' : '只有技术管理员可以启动 Mock 拒绝演示。'}
                  />
                )}
              </Panel>
            </ScrollableTabsContent>

            <ScrollableTabsContent value="backup" aria-label="备份恢复 Mock" className="m-0 min-h-0 flex-1" contentClassName="p-4">
              <div className="space-y-4">
                <Panel className="space-y-4 p-4">
                  <SectionHeading
                    title="备份与恢复演练"
                    actions={<ToneBadge tone="brand">TC041 · 前端 Mock</ToneBadge>}
                  />
                  <div role="note" className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 p-3">
                    <ShieldCheck size={17} className="mt-0.5 shrink-0 text-info" aria-hidden="true" />
                    <div className="min-w-0">
                      <strong className="block text-control font-semibold text-foreground">Mock 范围</strong>
                      <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">
                        本页只保存当前运行期的清单计数，并模拟比较副本；不复制数据库或真实文件，不验证权限恢复、恢复点或生产耗时。
                      </p>
                    </div>
                  </div>
                  {isAdmin ? (
                    <div className="rounded-xl border border-border bg-muted/30 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <strong className="block text-control font-semibold text-foreground">生成 Mock 快照清单</strong>
                          <small className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                            包含项目与流程记录、附件元数据、版本历史和权限关系的数量摘要。
                          </small>
                        </div>
                        <Button
                          type="button"
                          className="h-10 gap-1.5"
                          onClick={() => run(() => actions.createMockBackup(actorId), 'Mock 快照清单已生成；没有创建真实备份文件。')}
                        >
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
                      <SectionHeading
                        title="快照清单"
                        description={`${data.backups.length} 份 · 仅本次 Mock 运行期有效`}
                      />
                    </div>
                    {data.backups.length ? (
                      <div className="divide-y divide-border">
                        {data.backups.map((snapshot) => (
                          <article className="space-y-3 p-4" key={snapshot.id}>
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <strong className="block text-control font-semibold text-foreground">{snapshot.id}</strong>
                                <small className="block text-supporting text-muted-foreground">
                                  由 {production.people.find((person) => person.id === snapshot.createdBy)?.name ?? snapshot.createdBy} 生成 · {formatDateTime(snapshot.createdAt)}
                                </small>
                              </div>
                              {isAdmin ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  type="button"
                                  className="h-9 gap-1.5"
                                  onClick={() => run(() => actions.restoreMockBackup(actorId, snapshot.id), 'Mock 隔离恢复演练已完成；结果只表示清单数量一致。')}
                                >
                                  <RefreshCw size={13} />
                                  模拟恢复核对
                                </Button>
                              ) : null}
                            </div>
                            <dl className="grid gap-2 sm:grid-cols-2">
                              {backupManifestFields.map((field) => (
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
                          title="还没有 Mock 快照"
                          detail={isAdmin ? '生成一份当前数据清单后，即可启动隔离恢复演练。' : '技术管理员生成快照后，可在此查看演练依据。'}
                        />
                      </div>
                    )}
                  </Panel>

                  <Panel className="overflow-hidden">
                    <div className="border-b border-border p-4">
                      <SectionHeading
                        title="恢复核对结果"
                      />
                    </div>
                    {data.restoreRuns[0] ? (
                      <div className="space-y-3 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <strong className="block text-control font-semibold text-foreground">
                              {data.restoreRuns[0].status}
                            </strong>
                            <small className="block text-supporting text-muted-foreground">
                              隔离 Mock 演练区 · {formatDateTime(data.restoreRuns[0].finishedAt)}
                            </small>
                          </div>
                          <ToneBadge tone="brand">
                            {data.restoreRuns[0].checks.filter((item) => item.status === '一致').length}/{data.restoreRuns[0].checks.length} 项数量一致
                          </ToneBadge>
                        </div>
                        <div className="space-y-2">
                          {data.restoreRuns[0].checks.map((check) => (
                            <div
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                              key={check.key}
                            >
                              <span className="min-w-0">
                                <strong className="block text-control font-medium text-foreground">{check.label}</strong>
                                <small className="block text-supporting text-muted-foreground">
                                  快照 {check.snapshotCount} · 模拟恢复 {check.restoredCount}
                                </small>
                              </span>
                              <Status value={check.status} />
                            </div>
                          ))}
                        </div>
                        <p className="text-supporting leading-relaxed text-muted-foreground">
                          未复制实际数据库记录或文件；恢复点、权限有效性及恢复耗时仍须在真实隔离环境验收。
                        </p>
                      </div>
                    ) : (
                      <div className="p-4">
                        <Empty
                          title="还没有恢复记录"
                          detail="选择一份 Mock 快照并执行“模拟恢复核对”后，结果会显示在这里。"
                        />
                      </div>
                    )}
                  </Panel>
                </div>
              </div>
            </ScrollableTabsContent>
          </Tabs>

        </>
      ) : null}
    </PageLayout>
  )
}
