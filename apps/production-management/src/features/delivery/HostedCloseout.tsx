import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import {
  AppPage,
  Button,
  Input,
  PageHeader,
  Panel,
  SegmentedControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty, FormField, Loading, PageCanvas, TableViewport } from '@swhi/system-ui/patterns'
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
import { loadPlanTree, isPlanPackage } from '@/services/enterprise-planning'
import type { PmDeliverableBatchVo, PmDeliverableVersionVo, PmDeliverableVo } from '@swhi/api-client/legacy/enterprise-pm'
import type { PlanTreeRow } from '@/services/enterprise-planning'

export function HostedCloseout() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) => state.data?.projects.find((item) => item.id === projectId))
  const [tab, setTab] = useState<'pending' | 'archive'>('pending')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<PmDeliverableVo[]>([])
  const [archived, setArchived] = useState<PmDeliverableVo[]>([])
  const [packages, setPackages] = useState<PlanTreeRow[]>([])
  const [planNodeId, setPlanNodeId] = useState('')
  const [deliverableName, setDeliverableName] = useState('')
  const [ossIds, setOssIds] = useState<string[]>([])
  const [versions, setVersions] = useState<PmDeliverableVersionVo[]>([])
  const [batches, setBatches] = useState<PmDeliverableBatchVo[]>([])
  const [busy, setBusy] = useState(false)
  const rows = tab === 'pending' ? pending : archived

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
      notify.success('已提交成果新版本')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '提交成果失败'))
    } finally {
      setBusy(false)
    }
  }

  async function showVersions(id?: string) {
    if (!id) return
    try {
      setVersions(await loadDeliverableVersions(id))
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
    return <AppPage layout="viewport"><PageCanvas><Loading /></PageCanvas></AppPage>
  }
  if (error) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="成果交付加载失败" detail={error} action={<Button size="sm" variant="outline" onClick={() => void reload()}>重试</Button>} />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader title="成果交付与项目收尾" description={project?.name} />
      <Panel className="space-y-3 p-4">
        <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => void submit(event)}>
          <FormField label="工作包编号" htmlFor="deliverable-node">
            <Input id="deliverable-node" value={planNodeId} onChange={(event) => setPlanNodeId(event.target.value)} />
          </FormField>
          <FormField label="成果名称" htmlFor="deliverable-name">
            <Input id="deliverable-name" value={deliverableName} onChange={(event) => setDeliverableName(event.target.value)} />
          </FormField>
          <div className="md:col-span-2">
            <EnterpriseAttachmentField
              ossIds={ossIds}
              onChange={setOssIds}
              projectId={projectId}
              projectName={project?.name}
              projectCode={project?.code}
              category="deliverable"
              purpose="submission"
              businessType="pm.deliverable"
              businessId={projectId}
              multiple={false}
              label="成果文件"
            />
          </div>
          <Button type="submit" disabled={busy}>提交成果版本</Button>
        </form>
      </Panel>
      <SegmentedControl
        ariaLabel="成果交付内容"
        value={tab}
        onValueChange={(value) => setTab(value as 'pending' | 'archive')}
        options={[
          { value: 'pending', label: '待处理成果' },
          { value: 'archive', label: '成果归档' },
        ]}
      />
      <Panel className="min-h-0 overflow-hidden">
        <TableViewport aria-label="成果列表">
          {rows.length ? (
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
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{row.deliverableName || '未命名成果'}</TableCell>
                    <TableCell>{row.specialtyValue || '—'}</TableCell>
                    <TableCell>{row.deliverStatus || '—'}</TableCell>
                    <TableCell className="space-x-1 text-right">
                      <Button type="button" variant="ghost" size="sm" onClick={() => void showVersions(row.id)}>版本</Button>
                      {row.versionId ? (
                        <>
                          <Button type="button" variant="ghost" size="sm" onClick={() => void operate('deliver', row.versionId)}>交付</Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => void operate('archive', row.versionId)}>归档</Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              void printDeliverableVersion({ id: row.id, versionId: row.versionId!, pmProjectId: projectId })
                                .then((printed) => notify.success(printed?.ossId ? `已读取打印版本 ${printed.ossId}` : '已读取打印版本'))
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
          ) : <Empty title="暂无成果记录" detail="提交成果版本后会显示在这里。" />}
        </TableViewport>
      </Panel>
      {versions.length ? (
        <Panel className="p-4">
          <p className="mb-2 text-control font-medium">成果版本</p>
          {versions.map((item) => (
            <p key={item.id} className="text-supporting text-muted-foreground">
              第 {item.versionNo ?? '—'} 版 · {item.uploadTime || '时间未知'}
            </p>
          ))}
        </Panel>
      ) : null}
      {batches.length ? (
        <Panel className="p-4">
          <p className="mb-2 text-control font-medium">交付/归档批次明细</p>
          {batches.map((item) => (
            <p key={item.id || `${item.batchNo}-${item.versionId}`} className="text-supporting text-muted-foreground">
              {item.batchNo || '未编号批次'} · {item.deliverableName || '未命名成果'} · 第 {item.versionNo ?? '—'} 版
            </p>
          ))}
        </Panel>
      ) : null}
    </AppPage>
  )
}
