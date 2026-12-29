import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { History, Layers, Plus } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  PageHeader,
  PageToolbar,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  SelectControl,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty, FormField, Loading, Status, TableViewport } from '@swhi/system-ui/patterns'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import { useProduction } from '@/stores/production'
import {
  archiveVersions,
  deliverVersions,
  loadArchivedDeliverables,
  loadDeliverableBatchDetails,
  loadDeliverableVersions,
  loadPendingDeliverables,
  printDeliverableVersion,
  submitDeliverableVersion,
} from '@/services/enterprise-deliverable'
import { isPlanPackage, loadPlanTree, type PlanTreeRow } from '@/services/enterprise-planning'
import type {
  PmDeliverableBatchVo,
  PmDeliverableVersionVo,
  PmDeliverableVo,
} from '@swhi/api-client/legacy/enterprise-pm'

export function EnterpriseCloseoutWorkspace() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) => state.data?.projects.find((item) => item.id === projectId))
  const [tab, setTab] = useState<'pending' | 'archive'>('pending')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<PmDeliverableVo[]>([])
  const [archived, setArchived] = useState<PmDeliverableVo[]>([])
  const [packages, setPackages] = useState<PlanTreeRow[]>([])
  const [submitOpen, setSubmitOpen] = useState(false)
  const [batchesOpen, setBatchesOpen] = useState(false)
  const [versionsTarget, setVersionsTarget] = useState<PmDeliverableVo | null>(null)
  const [planNodeId, setPlanNodeId] = useState('')
  const [deliverableName, setDeliverableName] = useState('')
  const [ossIds, setOssIds] = useState<string[]>([])
  const [versions, setVersions] = useState<PmDeliverableVersionVo[]>([])
  const [batches, setBatches] = useState<PmDeliverableBatchVo[]>([])
  const [busy, setBusy] = useState(false)

  const rows = tab === 'pending' ? pending : archived
  const visibleRows = useMemo(
    () => rows.filter((row) => matchesWorkspaceSearch(search, row.deliverableName, row.specialtyValue, row.deliverStatus)),
    [rows, search],
  )

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const [pendingPage, archivePage, tree, batchRows] = await Promise.all([
        loadPendingDeliverables(projectId),
        loadArchivedDeliverables(projectId),
        loadPlanTree(projectId),
        loadDeliverableBatchDetails(projectId),
      ])
      setPending(pendingPage.rows)
      setArchived(archivePage.rows)
      setBatches(batchRows)
      const packageRows = tree.filter(isPlanPackage)
      setPackages(packageRows)
      setPlanNodeId((current) => current || packageRows[0]?.id || '')
    } catch (cause) {
      setError(messageOf(cause, '成果交付加载失败，请稍后重试。'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [projectId])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ossIds[0]) {
      notify.error('请先上传成果文件')
      return
    }
    const selected = packages.find((item) => item.id === planNodeId)
    setBusy(true)
    try {
      await submitDeliverableVersion({
        pmProjectId: projectId,
        planNodeId,
        specialtyValue: selected?.specialtyValues || '',
        deliverableName,
        ossId: ossIds[0],
      })
      setDeliverableName('')
      setOssIds([])
      setSubmitOpen(false)
      notify.success('已提交成果新版本')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '提交成果失败'))
    } finally {
      setBusy(false)
    }
  }

  async function showVersions(row: PmDeliverableVo) {
    if (!row.id) return
    try {
      setVersions(await loadDeliverableVersions(row.id))
      setVersionsTarget(row)
    } catch (cause) {
      notify.error(messageOf(cause, '读取成果版本失败'))
    }
  }

  async function operate(kind: 'deliver' | 'archive', versionId?: string) {
    if (!versionId) return
    try {
      if (kind === 'deliver') await deliverVersions(projectId, [versionId])
      else await archiveVersions(projectId, [versionId])
      notify.success(kind === 'deliver' ? '已交付成果' : '已归档成果')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '成果操作失败'))
    }
  }

  if (loading) {
    return (
      <AppPage layout="viewport">
        <Loading />
      </AppPage>
    )
  }
  if (error) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="成果交付加载失败"
          detail={error}
          action={
            <Button size="sm" variant="outline" onClick={() => void reload()}>
              重试
            </Button>
          }
        />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="成果交付与项目收尾"
        description={project?.name ?? '受控成果版本提交、分步交付与档案归档'}
        meta={
          <>
            <ToneBadge tone="brand">待处理 {pending.length}</ToneBadge>
            <ToneBadge tone="success">已归档 {archived.length}</ToneBadge>
          </>
        }
        actions={
          <>
            <Button type="button" variant="outline" onClick={() => setBatchesOpen(true)}>
              <Layers size={14} />
              批次明细 ({batches.length})
            </Button>
            <Button type="button" onClick={() => setSubmitOpen(true)}>
              <Plus size={14} />
              提交成果版本
            </Button>
          </>
        }
      />

      <ContentSurface variant="card">
        <PageToolbar
          variant="attached"
          aria-label="成果交付筛选"
          start={
            <SegmentedControl
              ariaLabel="成果交付内容"
              value={tab}
              onValueChange={(value) => setTab(value as 'pending' | 'archive')}
              options={[
                { value: 'pending', label: `待处理成果 (${pending.length})` },
                { value: 'archive', label: `成果归档 (${archived.length})` },
              ]}
            />
          }
          search={
            <SearchInput
              id="enterprise-closeout-search"
              aria-label="搜索成果记录"
              placeholder="成果名称、专业或状态"
              value={search}
              onValueChange={setSearch}
            />
          }
        />

        <TableViewport className="flex-1 rounded-none border-0" aria-label="成果列表">
          {visibleRows.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>成果名称</TableHead>
                  <TableHead>专业</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium text-foreground">{row.deliverableName || '未命名成果'}</TableCell>
                    <TableCell>{row.specialtyValue || '—'}</TableCell>
                    <TableCell>
                      <Status value={row.deliverStatus || '待处理'} />
                    </TableCell>
                    <TableCell className="space-x-1 text-right">
                      <Button type="button" variant="ghost" size="xs" onClick={() => void showVersions(row)}>
                        <History size={13} />
                        版本
                      </Button>
                      {row.versionId ? (
                        <>
                          <Button type="button" variant="outline" size="xs" onClick={() => void operate('deliver', row.versionId)}>
                            交付
                          </Button>
                          <Button type="button" variant="outline" size="xs" onClick={() => void operate('archive', row.versionId)}>
                            归档
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => {
                              void printDeliverableVersion({
                                id: row.id,
                                versionId: row.versionId!,
                                pmProjectId: projectId,
                              })
                                .then((printed) =>
                                  notify.success(printed?.ossId ? `已读取打印版本 ${printed.ossId}` : '已读取打印版本'),
                                )
                                .catch((cause) => notify.error(messageOf(cause, '读取打印版本失败')))
                            }}
                          >
                            打印
                          </Button>
                        </>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Empty
              fill
              title={search.trim() ? '没有匹配的成果记录' : '暂无成果记录'}
              detail={search.trim() ? '请调整搜索关键词后再试。' : '点击右上角「提交成果版本」登记受控成果版本。'}
            />
          )}
        </TableViewport>
      </ContentSurface>

      <Dialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <DialogContent
          className="sm:max-w-lg"
          footer={
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSubmitOpen(false)}>
                取消
              </Button>
              <Button type="submit" form="enterprise-deliverable-form" disabled={busy}>
                提交成果版本
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>提交成果版本</DialogTitle>
            <DialogDescription>上传受控成果文件并绑定对应工作包；交付与归档将分别基于指定版本办理。</DialogDescription>
          </DialogHeader>
          <form id="enterprise-deliverable-form" className="space-y-3" onSubmit={(event) => void submit(event)}>
            {packages.length ? (
              <FormField label="关联工作包" required>
                <SelectControl
                  label="关联工作包"
                  width="full"
                  value={planNodeId}
                  onChange={setPlanNodeId}
                  options={packages.map((pkg) => ({
                    value: pkg.id ?? '',
                    label: pkg.nodeName ? `${pkg.nodeName}（${pkg.id}）` : (pkg.id ?? '工作包'),
                  }))}
                />
              </FormField>
            ) : (
              <FormField label="工作包编号" htmlFor="deliverable-node" required>
                <Input
                  id="deliverable-node"
                  required
                  value={planNodeId}
                  onChange={(event) => setPlanNodeId(event.target.value)}
                />
              </FormField>
            )}
            <FormField label="成果名称" htmlFor="deliverable-name" required>
              <Input
                id="deliverable-name"
                required
                value={deliverableName}
                onChange={(event) => setDeliverableName(event.target.value)}
                placeholder="如：初步设计报告及主要水工图纸"
              />
            </FormField>
            <EnterpriseAttachmentField
              ossIds={ossIds}
              onChange={setOssIds}
              projectId={projectId}
              projectName={project?.name}
              projectCode={project?.code}
              category="delivery"
              purpose="submission"
              businessType="pm.deliverable"
              businessId={projectId}
              multiple={false}
              label="成果文件"
            />
          </form>
        </DialogContent>
      </Dialog>

      <Sheet
        open={Boolean(versionsTarget)}
        onOpenChange={(open) => {
          if (!open) setVersionsTarget(null)
        }}
      >
        <SheetContent side="right" className="w-[min(400px,calc(100vw-1rem))] gap-0 p-0">
          <SheetHeader className="border-b border-border px-5 py-4 pr-14">
            <SheetTitle>{versionsTarget?.deliverableName || '成果版本记录'}</SheetTitle>
            <SheetDescription>查看当前成果的历史上传版本与时间留痕。</SheetDescription>
          </SheetHeader>
          <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-2.5 p-5">
            {versions.length ? (
              versions.map((item) => (
                <div key={item.id} className="rounded-xl border border-border bg-card p-3">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-control font-semibold text-foreground">第 {item.versionNo ?? '—'} 版</strong>
                    <span className="tabular text-supporting text-muted-foreground">
                      {item.uploadTime || '时间未知'}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <Empty title="暂无版本记录" />
            )}
          </ScrollArea>
        </SheetContent>
      </Sheet>

      <Sheet open={batchesOpen} onOpenChange={setBatchesOpen}>
        <SheetContent side="right" className="w-[min(440px,calc(100vw-1rem))] gap-0 p-0">
          <SheetHeader className="border-b border-border px-5 py-4 pr-14">
            <SheetTitle>交付与归档批次明细</SheetTitle>
            <SheetDescription>查看项目阶段已办理的交付与归档批次锁定版本。</SheetDescription>
          </SheetHeader>
          <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-2.5 p-5">
            {batches.length ? (
              batches.map((item) => (
                <div
                  key={item.id || `${item.batchNo}-${item.versionId}`}
                  className="rounded-xl border border-border bg-card p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-control font-semibold text-foreground">
                      {item.deliverableName || '未命名成果'}
                    </strong>
                    <ToneBadge tone="info">第 {item.versionNo ?? '—'} 版</ToneBadge>
                  </div>
                  <p className="mt-1 text-supporting text-muted-foreground">{item.batchNo || '未编号批次'}</p>
                </div>
              ))
            ) : (
              <Empty title="暂无交付或归档批次" detail="办理交付或归档操作后会在此展示批次明细。" />
            )}
          </ScrollArea>
        </SheetContent>
      </Sheet>
    </AppPage>
  )
}
