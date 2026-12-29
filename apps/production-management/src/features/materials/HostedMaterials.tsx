import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Plus } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  PageHeader,
  Panel,
  SegmentedControl,
  SelectControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty, FormField, Loading, PageCanvas, TableViewport, useConfirm } from '@swhi/system-ui/patterns'
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import { useProduction } from '@/stores/production'
import {
  addSourceFolder,
  deleteSourceFolder,
  deleteSourceMaterial,
  loadDocumentOverview,
  loadSourceFolderTree,
  loadSourceMaterialDetail,
  loadSourceMaterials,
  moveSourceFolder,
  registerSourceMaterial,
  updateSourceFolder,
  versionSourceMaterial,
  type SourceFolderRow,
} from '@/services/enterprise-source'
import type { PmDocumentOverviewVo, PmSourceMaterialVo } from '@swhi/api-client/legacy/enterprise-pm'

export function HostedMaterials() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) => state.data?.projects.find((item) => item.id === projectId))
  const confirm = useConfirm()
  const [tab, setTab] = useState<'materials' | 'overview'>('materials')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [folders, setFolders] = useState<SourceFolderRow[]>([])
  const [materials, setMaterials] = useState<PmSourceMaterialVo[]>([])
  const [overview, setOverview] = useState<PmDocumentOverviewVo[]>([])
  const [selectedFolderId, setSelectedFolderId] = useState('')
  const [folderOpen, setFolderOpen] = useState(false)
  const [folderName, setFolderName] = useState('')
  const [folderCategory, setFolderCategory] = useState('设计')
  const [renameOpen, setRenameOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [moveParentId, setMoveParentId] = useState('')
  const [registerOpen, setRegisterOpen] = useState(false)
  const [materialName, setMaterialName] = useState('')
  const [ossIds, setOssIds] = useState<string[]>([])
  const [detail, setDetail] = useState<PmSourceMaterialVo | null>(null)
  const [versionFileId, setVersionFileId] = useState('')
  const [versionOssIds, setVersionOssIds] = useState<string[]>([])
  const [changeNote, setChangeNote] = useState('')
  const [busy, setBusy] = useState(false)
  const selectedFolder = folders.find((item) => item.id === selectedFolderId) ?? folders[0]
  const visibleMaterials = materials.filter((item) => !selectedFolder?.id || item.folderId === selectedFolder.id)

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const [tree, page, docs] = await Promise.all([
        loadSourceFolderTree(projectId),
        loadSourceMaterials(projectId),
        loadDocumentOverview(projectId),
      ])
      setFolders(tree)
      setMaterials(page.rows)
      setOverview(docs.rows)
      setSelectedFolderId((current) => current || tree[0]?.id || '')
    } catch (cause) {
      setError(messageOf(cause, '来源材料加载失败，请稍后重试。'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [projectId])

  async function submitFolder(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await addSourceFolder({
        pmProjectId: projectId,
        folderName,
        folderCategory,
        parentId: selectedFolder?.id,
      })
      setFolderOpen(false)
      setFolderName('')
      notify.success('已新增材料目录')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '新增目录失败'))
    } finally {
      setBusy(false)
    }
  }

  async function submitRegister(event: FormEvent) {
    event.preventDefault()
    if (!selectedFolder?.id) return
    setBusy(true)
    try {
      await registerSourceMaterial({
        pmProjectId: projectId,
        folderId: selectedFolder.id,
        materialName,
        files: ossIds.map((ossId, index) => ({ ossId, fileName: `${materialName || '材料'}-${index + 1}` })),
      })
      setRegisterOpen(false)
      setMaterialName('')
      setOssIds([])
      notify.success('已登记来源材料')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '登记材料失败'))
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <AppPage layout="viewport">
        <PageCanvas><Loading /></PageCanvas>
      </AppPage>
    )
  }
  if (error) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="来源材料加载失败" detail={error} action={<Button size="sm" variant="outline" onClick={() => void reload()}>重试</Button>} />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="来源材料"
        description={project?.name}
        actions={
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setFolderOpen(true)}>新增目录</Button>
            <Button type="button" onClick={() => setRegisterOpen(true)} disabled={!selectedFolder?.id}>
              <Plus size={14} />
              登记材料
            </Button>
          </div>
        }
      />
      <SegmentedControl
        ariaLabel="来源材料内容"
        value={tab}
        onValueChange={(value) => setTab(value as 'materials' | 'overview')}
        options={[
          { value: 'materials', label: '来源材料' },
          { value: 'overview', label: '资料总览' },
        ]}
      />
      {tab === 'materials' ? (
        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <Panel className="overflow-auto p-3">
            {folders.length ? folders.map((folder) => (
              <Button
                key={folder.id}
                type="button"
                variant="ghost"
                className={`mb-1 flex h-auto w-full items-center justify-between px-2 py-1.5 text-left ${selectedFolder?.id === folder.id ? 'bg-accent' : ''}`}
                style={{ paddingLeft: 8 + folder.depth * 12 }}
                onClick={() => setSelectedFolderId(folder.id ?? '')}
              >
                <span>{folder.folderName || '未命名目录'}</span>
                <span className="text-supporting text-muted-foreground">{folder.materialCount ?? 0}</span>
              </Button>
            )) : <Empty title="暂无材料目录" detail="先新增一个目录，再登记材料。" />}
            {selectedFolder?.id ? (
              <div className="mt-2 flex flex-col gap-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => { setFolderName(selectedFolder.folderName ?? ''); setRenameOpen(true) }}>
                  修改目录名称
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => { setMoveParentId(selectedFolder.parentId ?? ''); setMoveOpen(true) }}>
                  移动当前目录
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    void confirm({ title: '删除这个空目录？', confirmLabel: '删除', tone: 'danger' }).then(async (ok) => {
                      if (!ok || !selectedFolder.id) return
                      try {
                        await deleteSourceFolder(selectedFolder.id, projectId)
                        notify.success('已删除目录')
                        await reload()
                      } catch (cause) {
                        notify.error(messageOf(cause, '删除目录失败'))
                      }
                    })
                  }}
                >
                  删除当前目录
                </Button>
              </div>
            ) : null}
          </Panel>
          <Panel className="min-h-0 overflow-hidden">
            <TableViewport aria-label="来源材料列表">
              {visibleMaterials.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>材料名称</TableHead>
                      <TableHead>目录</TableHead>
                      <TableHead>来源单位</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleMaterials.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>{row.materialName || '未命名材料'}</TableCell>
                        <TableCell>{row.folderName || selectedFolder?.folderName || '—'}</TableCell>
                        <TableCell>{row.sourceOrg || '—'}</TableCell>
                        <TableCell className="text-right">
                          <Button type="button" variant="ghost" size="sm" onClick={() => row.id && void loadSourceMaterialDetail(row.id).then(setDetail)}>详情</Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              void confirm({ title: '删除这份材料？', confirmLabel: '删除', tone: 'danger' }).then(async (ok) => {
                                if (!ok || !row.id) return
                                try {
                                  await deleteSourceMaterial(row.id)
                                  notify.success('已删除材料')
                                  await reload()
                                } catch (cause) {
                                  notify.error(messageOf(cause, '删除材料失败'))
                                }
                              })
                            }}
                          >
                            删除
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : <Empty title="当前目录没有材料" detail="登记材料后会显示在这里。" />}
            </TableViewport>
          </Panel>
        </div>
      ) : (
        <Panel className="min-h-0 overflow-hidden">
          <TableViewport aria-label="资料总览">
            {overview.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>资料名称</TableHead>
                    <TableHead>来源模块</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>更新时间</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview.map((row) => (
                    <TableRow key={`${row.sourceModule}-${row.sourceId}`}>
                      <TableCell>{row.documentName || '未命名资料'}</TableCell>
                      <TableCell>{row.sourceModule || '—'}</TableCell>
                      <TableCell>{row.businessStatus || '—'}</TableCell>
                      <TableCell>{row.updateTime || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : <Empty title="暂无资料总览" detail="来源材料、提资、踏勘和成果登记后会汇总到这里。" />}
          </TableViewport>
        </Panel>
      )}
      {detail ? (
        <Panel className="p-4">
          <p className="text-control font-medium">{detail.materialName}</p>
          <p className="mt-1 text-supporting text-muted-foreground">{detail.remark || detail.sourceOrg || '暂无补充说明'}</p>
          {(detail.files ?? []).map((file) => (
            <div key={file.id} className="mt-2 flex items-center justify-between gap-2">
              <span className="text-supporting">{file.fileName || file.id}</span>
              {file.id ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => { setVersionFileId(file.id ?? ''); setVersionOssIds([]); setChangeNote('') }}>
                  换版
                </Button>
              ) : null}
            </div>
          ))}
          <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setDetail(null)}>关闭详情</Button>
        </Panel>
      ) : null}
      <Dialog open={folderOpen} onOpenChange={setFolderOpen}>
        <DialogContent footer={<DialogFooter><Button type="submit" form="source-folder-form" disabled={busy}>保存目录</Button></DialogFooter>}>
          <DialogHeader>
            <DialogTitle>新增材料目录</DialogTitle>
            <DialogDescription className="sr-only">在当前项目下新增来源材料目录。</DialogDescription>
          </DialogHeader>
          <form id="source-folder-form" onSubmit={(event) => void submitFolder(event)}>
            <FormField label="目录名称" htmlFor="source-folder-name">
              <Input id="source-folder-name" value={folderName} onChange={(event) => setFolderName(event.target.value)} />
            </FormField>
            <FormField label="目录分类">
              <SelectControl
                label="目录分类"
                width="full"
                value={folderCategory}
                onChange={setFolderCategory}
                options={[
                  { value: '设计', label: '设计' },
                  { value: '商务', label: '商务' },
                ]}
              />
            </FormField>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent footer={<DialogFooter><Button type="submit" form="source-folder-move-form" disabled={busy}>移动目录</Button></DialogFooter>}>
          <DialogHeader>
            <DialogTitle>移动材料目录</DialogTitle>
            <DialogDescription className="sr-only">把当前目录移动到同一阶段的另一目录下，或移为顶级目录。</DialogDescription>
          </DialogHeader>
          <form
            id="source-folder-move-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!selectedFolder?.id) return
              setBusy(true)
              void moveSourceFolder({
                id: selectedFolder.id,
                pmProjectId: projectId,
                ...(moveParentId ? { parentId: moveParentId } : {}),
                ...(selectedFolder.projectStageId ? { projectStageId: selectedFolder.projectStageId } : {}),
              })
                .then(async () => {
                  setMoveOpen(false)
                  notify.success('已移动目录')
                  await reload()
                })
                .catch((cause) => notify.error(messageOf(cause, '移动目录失败')))
                .finally(() => setBusy(false))
            }}
          >
            <FormField label="移动到">
              <SelectControl
                label="移动到"
                width="full"
                value={moveParentId}
                onChange={setMoveParentId}
                options={[
                  { value: '', label: '顶级目录' },
                  ...folders.flatMap((folder) => {
                    if (!folder.id || folder.id === selectedFolder?.id) return []
                    if (selectedFolder?.projectStageId && folder.projectStageId && folder.projectStageId !== selectedFolder.projectStageId) return []
                    let parentId = folder.parentId
                    while (parentId) {
                      if (parentId === selectedFolder?.id) return []
                      parentId = folders.find((item) => item.id === parentId)?.parentId
                    }
                    return [{ value: folder.id, label: `${'　'.repeat(folder.depth)}${folder.folderName || '未命名目录'}` }]
                  }),
                ]}
              />
            </FormField>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent footer={<DialogFooter><Button type="submit" form="source-folder-rename-form" disabled={busy}>保存名称</Button></DialogFooter>}>
          <DialogHeader>
            <DialogTitle>修改目录名称</DialogTitle>
            <DialogDescription className="sr-only">修改当前来源材料目录名称。</DialogDescription>
          </DialogHeader>
          <form
            id="source-folder-rename-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!selectedFolder?.id) return
              setBusy(true)
              void updateSourceFolder({ id: selectedFolder.id, pmProjectId: projectId, folderName })
                .then(async () => {
                  setRenameOpen(false)
                  notify.success('已修改目录名称')
                  await reload()
                })
                .catch((cause) => notify.error(messageOf(cause, '修改目录失败')))
                .finally(() => setBusy(false))
            }}
          >
            <FormField label="目录名称" htmlFor="source-folder-rename">
              <Input id="source-folder-rename" value={folderName} onChange={(event) => setFolderName(event.target.value)} />
            </FormField>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(versionFileId)} onOpenChange={(open) => { if (!open) setVersionFileId('') }}>
        <DialogContent footer={<DialogFooter><Button type="submit" form="source-file-version-form" disabled={busy}>提交换版</Button></DialogFooter>}>
          <DialogHeader>
            <DialogTitle>来源文件换版</DialogTitle>
            <DialogDescription className="sr-only">为已有来源文件上传新版本。</DialogDescription>
          </DialogHeader>
          <form
            id="source-file-version-form"
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (!versionOssIds[0]) {
                notify.error('请先上传新版本文件')
                return
              }
              setBusy(true)
              void versionSourceMaterial({ fileId: versionFileId, ossId: versionOssIds[0], changeNote })
                .then(async () => {
                  setVersionFileId('')
                  notify.success('已提交文件新版本')
                  if (detail?.id) setDetail(await loadSourceMaterialDetail(detail.id))
                  await reload()
                })
                .catch((cause) => notify.error(messageOf(cause, '文件换版失败')))
                .finally(() => setBusy(false))
            }}
          >
            <FormField label="换版说明" htmlFor="source-file-change-note">
              <Input id="source-file-change-note" value={changeNote} onChange={(event) => setChangeNote(event.target.value)} />
            </FormField>
            <EnterpriseAttachmentField
              ossIds={versionOssIds}
              onChange={setVersionOssIds}
              projectId={projectId}
              projectName={project?.name}
              projectCode={project?.code}
              category="basic_data"
              purpose="reference"
              businessType="pm.source.material"
              businessId={detail?.id || projectId}
              multiple={false}
              label="新版本文件"
            />
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
        <DialogContent footer={<DialogFooter><Button type="submit" form="source-material-form" disabled={busy}>登记材料</Button></DialogFooter>}>
          <DialogHeader>
            <DialogTitle>登记来源材料</DialogTitle>
            <DialogDescription className="sr-only">向当前目录登记来源材料并上传文件。</DialogDescription>
          </DialogHeader>
          <form id="source-material-form" className="space-y-3" onSubmit={(event) => void submitRegister(event)}>
            <FormField label="材料名称" htmlFor="source-material-name">
              <Input id="source-material-name" value={materialName} onChange={(event) => setMaterialName(event.target.value)} />
            </FormField>
            <EnterpriseAttachmentField
              ossIds={ossIds}
              onChange={setOssIds}
              projectId={projectId}
              projectName={project?.name}
              projectCode={project?.code}
              category="basic_data"
              purpose="reference"
              businessType="pm.source.material"
              businessId={projectId}
              label="材料文件"
            />
          </form>
        </DialogContent>
      </Dialog>
    </AppPage>
  )
}
