import { useState } from 'react'
import { Check, Plus, Settings2, ShieldCheck } from '@swhi/system-ui/icons'
import { Link, useSearchParams } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import {
  AppPage,
  Button,
  PageHeader,
  PageToolbar,
  Panel,
  ScrollableTabsContent,
  Tabs,
  TabsList,
  TabsTrigger,
  ToneBadge,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty, useConfirm } from '@swhi/system-ui/patterns'
import { useSystemHostStatus } from '@/integration/host-status'
import { useCloseoutAdmin } from '@/stores/closeout-admin'
import { useProduction } from '@/stores/production'
import type { ApprovalRouteConfig, DictionaryConfig } from '@/types/domain'
import {
  AdminApprovalsTab,
  AdminDictionariesTab,
} from './administration/AdminApprovalsAndDictsTabs'
import { AdminBackupDrillTab } from './administration/AdminBackupDrillTab'
import {
  AdminAuditTab,
  AdminInterfacesTab,
} from './administration/AdminInterfacesAndAuditTabs'
import { AdminPeopleAndScopesTab } from './administration/AdminPeopleAndScopesTab'

const ADMIN_TABS = [
  ['overview', '组织与人员'],
  ['approvals', '岗位与审批链'],
  ['dictionaries', '字典与模板'],
  ['interfaces', '接口任务'],
  ['audit', '审计日志'],
  ['backup', '快照与恢复演练'],
] as const

export function SystemAdministration() {
  const actorId = useProduction((state) => state.actorId)
  const hostHosted = useSystemHostStatus((state) => state.hosted)
  const visibleAdminTabs = hostHosted
    ? ADMIN_TABS.filter(([id]) => id === 'dictionaries' || id === 'interfaces' || id === 'audit')
    : ADMIN_TABS
  const confirm = useConfirm()
  const production = useProduction((state) => state.data)
  const data = useCloseoutAdmin((state) => state.data)
  const actions = useCloseoutAdmin(
    useShallow((state) => ({
      openConfigDraft: state.openConfigDraft,
      setApprovalRoute: state.setApprovalRoute,
      setDictionary: state.setDictionary,
      setInterface: state.setInterface,
      setTemplateVersion: state.setTemplateVersion,
      setAccessScopes: state.setAccessScopes,
      publishConfig: state.publishConfig,
      retryInterfaceJob: state.retryInterfaceJob,
      importPeople: state.importPeople,
      createMockBackup: state.createMockBackup,
      restoreMockBackup: state.restoreMockBackup,
      simulateDuplicateNotificationSubmission: state.simulateDuplicateNotificationSubmission,
    })),
  )

  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState(() => {
    const requested = params.get('tab')
    return visibleAdminTabs.some(([id]) => id === requested) ? requested! : visibleAdminTabs[0][0]
  })
  const [versionId, setVersionId] = useState('')
  const [peopleFile, setPeopleFile] = useState('')
  const [peopleImporting, setPeopleImporting] = useState(false)

  const updateParam = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  const auditModule = params.get('module') ?? ''
  const auditSearch = params.get('audit') ?? ''
  const scopeSearch = params.get('scope') ?? ''

  const releases = data?.releases ?? []
  const published = releases
    .filter((item) => item.status === '已发布')
    .sort((a, b) => b.version - a.version)[0]
  const activeVersion =
    releases.find((item) => item.id === versionId) ??
    releases.filter((item) => item.status === '草稿').sort((a, b) => b.version - a.version)[0] ??
    published
  const isAdmin = published?.adminIds.includes(actorId) ?? false
  const canAudit = Boolean(published?.auditorIds.includes(actorId) || isAdmin)
  const scopeSearchQuery = scopeSearch.trim().toLocaleLowerCase()
  const scopePeople = (production?.people ?? []).filter((person) =>
    `${person.name} ${person.department}`.toLocaleLowerCase().includes(scopeSearchQuery),
  )
  const routeSelections = activeVersion?.approvalRoutes ?? []
  const selectedDictionary = activeVersion?.dictionaries[0]
  const auditEvents = canAudit
    ? (data?.auditEvents ?? []).filter((event) => {
        const search = auditSearch.trim().toLowerCase()
        return (
          (!auditModule || event.module === auditModule) &&
          (!search || `${event.objectId} ${event.action} ${event.detail}`.toLowerCase().includes(search))
        )
      })
    : []

  const run = (command: () => unknown, success: string) => {
    try {
      command()
      notify.success(success)
    } catch (cause) {
      notify.error(messageOf(cause, '配置操作失败。'))
    }
  }

  const openDraft = () =>
    run(() => {
      const draft = actions.openConfigDraft(actorId)
      setVersionId(draft.id)
    }, '已创建当前配置的下一版本草稿。')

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
    run(
      () => actions.setApprovalRoute(actorId, activeVersion.id, { ...route, approverIds }),
      `${route.process}审批链草稿已保存。`,
    )
  }

  const saveScopes = (
    key: 'adminIds' | 'auditorIds' | 'spatialMaintainerIds',
    personId: string,
    checked: boolean,
  ) => {
    if (!activeVersion) return
    const value = {
      adminIds: activeVersion.adminIds,
      auditorIds: activeVersion.auditorIds,
      spatialMaintainerIds: activeVersion.spatialMaintainerIds,
    }
    value[key] = checked ? [...value[key], personId] : value[key].filter((id) => id !== personId)
    run(() => actions.setAccessScopes(actorId, activeVersion.id, value), '配置访问范围草稿已保存。')
  }

  const saveDictionary = (values: DictionaryConfig['values']) => {
    if (!activeVersion || !selectedDictionary) return
    run(() => actions.setDictionary(actorId, activeVersion.id, { ...selectedDictionary, values }), '字典草稿已保存。')
  }

  const importPeople = async (file?: File) => {
    if (!file) return
    setPeopleImporting(true)
    try {
      const content = await file.text()
      const rows = actions.importPeople(actorId, file.name, content)
      setPeopleFile(file.name)
      notify.success(`已导入 ${rows.length} 人`, { description: '人员目录数据保存在当前运行期。' })
    } catch (cause) {
      notify.error(messageOf(cause, '人员 CSV 导入失败。'))
    } finally {
      setPeopleImporting(false)
    }
  }

  if (!production || !data) {
    return (
      <AppPage layout="viewport">
        <Panel className="shrink-0 p-4">
          <Empty title="配置数据正在加载" detail="请稍后重试。" />
        </Panel>
      </AppPage>
    )
  }

  const versionDescription = activeVersion?.publishedAt
    ? `最近发布 ${activeVersion.publishedAt.slice(0, 10)} · ${production.people.find((p) => p.id === activeVersion.publishedBy)?.name ?? ''}`
    : '草稿配置仅对授权技术管理员可编辑。'

  return (
    <AppPage layout="viewport">
      <PageHeader
        title={hostHosted ? '业务字典与审计' : '系统配置与审计'}
        description={isAdmin || canAudit ? versionDescription : undefined}
        meta={
          <>
            <ToneBadge tone="brand">
              <Settings2 size={11} aria-hidden="true" />
              {hostHosted ? '系统统一托管' : '技术管理工作区'}
            </ToneBadge>
            {(isAdmin || canAudit) && activeVersion ? (
              <ToneBadge tone={activeVersion.status === '已发布' ? 'success' : 'warning'}>
                V{activeVersion.version} · {activeVersion.status}
              </ToneBadge>
            ) : null}
          </>
        }
        actions={
          isAdmin ? (
            activeVersion?.status === '草稿' ? (
              <Button type="button" className="gap-1.5" onClick={() => void publishActiveConfig()}>
                <Check size={14} />
                校验并发布配置
              </Button>
            ) : (
              <Button variant="outline" type="button" className="gap-1.5" onClick={openDraft}>
                <Plus size={14} />
                新建配置草稿
              </Button>
            )
          ) : undefined
        }
      />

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
                  当前账号不在已发布的技术管理员或审计人员范围。
                </p>
              </div>
            </div>
            <Button asChild variant="outline" size="sm" className="self-start">
              <Link to="/workbench">返回我的工作台</Link>
            </Button>
          </div>
        </Panel>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(value) => {
            setTab(value)
            updateParam('tab', value === 'overview' ? '' : value)
          }}
          className="flex min-h-0 flex-1 flex-col gap-3"
        >
          <PageToolbar
            variant="standalone"
            start={
              <TabsList aria-label="系统设置模块">
                {visibleAdminTabs.map(([id, label]) => (
                  <TabsTrigger key={id} value={id} className="shrink-0 px-3">
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            }
          />

          <ScrollableTabsContent value="overview" aria-label="组织与人员" className="m-0 min-h-0 flex-1">
            <AdminPeopleAndScopesTab
              people={production.people}
              scopePeople={scopePeople}
              scopeSearch={scopeSearch}
              onScopeSearchChange={(value) => updateParam('scope', value)}
              activeVersion={activeVersion}
              isAdmin={isAdmin}
              peopleFile={peopleFile}
              peopleImporting={peopleImporting}
              onImportPeople={importPeople}
              onSaveScopes={saveScopes}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="approvals"
            aria-label="岗位与审批链"
            className="m-0 min-h-0 flex-1"
            contentClassName="p-4"
          >
            <AdminApprovalsTab
              people={production.people}
              activeVersion={activeVersion}
              isAdmin={isAdmin}
              onSaveRoute={saveRoute}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="dictionaries"
            aria-label="字典与模板"
            className="m-0 min-h-0 flex-1"
            contentClassName="p-4"
          >
            <AdminDictionariesTab
              activeVersion={activeVersion}
              isAdmin={isAdmin}
              onSaveDictionary={saveDictionary}
              onSaveTemplateVersion={(nextVersion) => {
                if (!activeVersion) return
                run(
                  () => actions.setTemplateVersion(actorId, activeVersion.id, nextVersion),
                  '模板版本引用已保存。',
                )
              }}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="interfaces"
            aria-label="接口任务"
            className="m-0 min-h-0 flex-1"
            contentClassName="p-4"
          >
            <AdminInterfacesTab
              activeVersion={activeVersion}
              jobs={data.jobs}
              isAdmin={isAdmin}
              onSaveInterface={(interfaceId, mode, endpoint) => {
                if (!activeVersion) return
                run(
                  () => actions.setInterface(actorId, activeVersion.id, interfaceId, { mode, endpoint }),
                  '接口模式草稿已保存；没有改变外部接入状态。',
                )
              }}
              onSimulateDuplicateNotification={(jobId) =>
                run(
                  () => actions.simulateDuplicateNotificationSubmission(actorId, jobId),
                  '同一幂等键已复用原业务记录；没有新增业务记录或待办。',
                )
              }
              onRetryInterfaceJob={(jobId, kind) =>
                run(
                  () => actions.retryInterfaceJob(actorId, jobId),
                  kind === '通知补发'
                    ? '通知补发已完成；业务记录和待办数量保持 1。'
                    : '重试请求已提交，待归口确认。',
                )
              }
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="audit"
            aria-label="审计日志"
            className="m-0 min-h-0 flex-1"
            contentClassName="p-4"
          >
            <AdminAuditTab
              auditEvents={auditEvents}
              people={production.people}
              auditSearch={auditSearch}
              onAuditSearchChange={(value) => updateParam('audit', value)}
              auditModule={auditModule}
              onAuditModuleChange={(value) => updateParam('module', value)}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="backup"
            aria-label="快照与恢复演练"
            className="m-0 min-h-0 flex-1"
            contentClassName="p-4"
          >
            <AdminBackupDrillTab
              backups={data.backups}
              restoreRuns={data.restoreRuns}
              people={production.people}
              isAdmin={isAdmin}
              onCreateBackup={() =>
                run(() => actions.createMockBackup(actorId), '运行期快照清单已生成。')
              }
              onRestoreBackup={(snapshotId) =>
                run(() => actions.restoreMockBackup(actorId, snapshotId), '隔离恢复演练核对已完成。')
              }
            />
          </ScrollableTabsContent>
        </Tabs>
      )}
    </AppPage>
  )
}
