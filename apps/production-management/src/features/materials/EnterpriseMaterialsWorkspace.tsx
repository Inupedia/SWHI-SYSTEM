import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Files, Folder, FolderPlus, Plus } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  PageHeader,
  PageToolbar,
  ScrollArea,
  SearchInput,
  SegmentedControl,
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
import {
  Empty,
  Loading,
  TableViewport,
  useConfirm,
} from '@swhi/system-ui/patterns'
import {
  addSourceFolder,
  deleteSourceFolder,
  deleteSourceMaterial,
  loadDocumentOverview,
  loadSourceFolderTree,
  loadSourceMaterialDetail,
  loadSourceMaterials,
  registerSourceMaterial,
  type SourceFolderRow,
} from '@/services/enterprise-source'
import { useProduction } from '@/stores/production'
import type {
  PmDocumentOverviewVo,
  PmSourceMaterialVo,
} from '@swhi/api-client/legacy/enterprise-pm'
import { EnterpriseMaterialsDialogs } from './EnterpriseMaterialsDialogs'

export function EnterpriseMaterialsWorkspace() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) =>
    state.data?.projects.find((item) => item.id === projectId),
  )
  const confirm = useConfirm()
  const [tab, setTab] = useState<'materials' | 'overview'>('materials')
  const [search, setSearch] = useState('')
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
  const visibleMaterials = useMemo(
    () =>
      materials.filter(
        (item) =>
          (!selectedFolder?.id || item.folderId === selectedFolder.id) &&
          matchesWorkspaceSearch(search, item.materialName ?? '', item.sourceOrg ?? ''),
      ),
    [materials, search, selectedFolder?.id],
  )
  const visibleOverview = useMemo(
    () =>
      overview.filter((item) =>
        matchesWorkspaceSearch(
          search,
          item.documentName ?? '',
          item.sourceModule ?? '',
          item.businessStatus ?? '',
        ),
      ),
    [overview, search],
  )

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        files: ossIds.map((ossId, index) => ({
          ossId,
          fileName: `${materialName || '材料'}-${index + 1}`,
        })),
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
        <Loading />
      </AppPage>
    )
  }
  if (error) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="来源材料加载失败"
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
        title="来源材料与资料管理"
        meta={
          <ToneBadge tone="neutral" className="tabular">
            {tab === 'materials' ? `${materials.length} 条来源材料` : `${overview.length} 条资料总览`}
          </ToneBadge>
        }
        description={project?.name}
        actions={
          <>
            <SegmentedControl
              ariaLabel="来源材料内容"
              value={tab}
              onValueChange={(value) => setTab(value as 'materials' | 'overview')}
              options={[
                { value: 'materials', label: '来源材料目录', icon: <Folder size={14} /> },
                { value: 'overview', label: '资料总览', icon: <Files size={14} /> },
              ]}
            />
            {tab === 'materials' ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setFolderName('')
                    setFolderOpen(true)
                  }}
                >
                  <FolderPlus size={14} />
                  新增目录
                </Button>
                <Button
                  type="button"
                  onClick={() => setRegisterOpen(true)}
                  disabled={!selectedFolder?.id}
                >
                  <Plus size={14} />
                  登记材料
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <ContentSurface variant="card" className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <PageToolbar
          variant="attached"
          search={
            <SearchInput
              id="enterprise-materials-search"
              aria-label="搜索资料或来源单位"
              placeholder="名称、来源单位或模块"
              value={search}
              onChange={setSearch}
            />
          }
        />

        {tab === 'materials' ? (
          <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[260px_minmax(0,1fr)]">
            <div className="flex min-h-0 flex-col border-b border-border lg:border-b-0 lg:border-r">
              <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-1 p-3">
                {folders.length ? (
                  folders.map((folder) => (
                    <Button
                      key={folder.id}
                      type="button"
                      variant={selectedFolder?.id === folder.id ? 'secondary' : 'ghost'}
                      size="sm"
                      className="flex w-full items-center justify-between text-left"
                      style={{ paddingLeft: 10 + folder.depth * 12 }}
                      onClick={() => setSelectedFolderId(folder.id ?? '')}
                    >
                      <span className="truncate">{folder.folderName || '未命名目录'}</span>
                      <span className="tabular text-supporting text-muted-foreground">
                        {folder.materialCount ?? 0}
                      </span>
                    </Button>
                  ))
                ) : (
                  <Empty title="暂无材料目录" detail="先新增一个目录，再登记材料。" />
                )}
              </ScrollArea>
              {selectedFolder?.id ? (
                <div className="flex flex-wrap gap-1 border-t border-border p-2.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setFolderName(selectedFolder.folderName ?? '')
                      setRenameOpen(true)
                    }}
                  >
                    重命名
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setMoveParentId(selectedFolder.parentId ?? '')
                      setMoveOpen(true)
                    }}
                  >
                    移动
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="text-danger hover:bg-danger-soft hover:text-danger"
                    onClick={() => {
                      void confirm({
                        title: '删除这个空目录？',
                        confirmLabel: '删除',
                        tone: 'danger',
                      }).then(async (ok) => {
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
                    删除
                  </Button>
                </div>
              ) : null}
            </div>

            <TableViewport
              className="min-h-0 flex-1 rounded-none border-0"
              aria-label="来源材料列表"
            >
              {visibleMaterials.length ? (
                <Table containerProps={null}>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-4">材料名称</TableHead>
                      <TableHead>目录</TableHead>
                      <TableHead>来源单位</TableHead>
                      <TableHead className="pr-4 text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleMaterials.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="pl-4 font-medium">
                          {row.materialName || '未命名材料'}
                        </TableCell>
                        <TableCell>
                          {row.folderName || selectedFolder?.folderName || '—'}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {row.sourceOrg || '—'}
                        </TableCell>
                        <TableCell className="pr-4 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              if (!row.id) return
                              void loadSourceMaterialDetail(row.id)
                                .then(setDetail)
                                .catch((cause) => notify.error(messageOf(cause, '加载材料详情失败')))
                            }}
                          >
                            详情
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              void confirm({
                                title: '删除这份材料？',
                                confirmLabel: '删除',
                                tone: 'danger',
                              }).then(async (ok) => {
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
              ) : (
                <Empty fill title="当前目录没有材料" detail="登记材料后会显示在这里。" />
              )}
            </TableViewport>
          </div>
        ) : (
          <TableViewport className="min-h-0 flex-1 rounded-none border-0" aria-label="资料总览">
            {visibleOverview.length ? (
              <Table containerProps={null}>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">资料名称</TableHead>
                    <TableHead>来源模块</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead className="pr-4">更新时间</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleOverview.map((row) => (
                    <TableRow key={`${row.sourceModule}-${row.sourceId}`}>
                      <TableCell className="pl-4 font-medium">
                        {row.documentName || '未命名资料'}
                      </TableCell>
                      <TableCell>{row.sourceModule || '—'}</TableCell>
                      <TableCell>{row.businessStatus || '—'}</TableCell>
                      <TableCell className="pr-4 tabular">{row.updateTime || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Empty
                fill
                title="暂无资料总览"
                detail="来源材料、提资、踏勘和成果登记后会汇总到这里。"
              />
            )}
          </TableViewport>
        )}
      </ContentSurface>

      <EnterpriseMaterialsDialogs
        projectId={projectId}
        project={project}
        folders={folders}
        selectedFolder={selectedFolder}
        folderOpen={folderOpen}
        setFolderOpen={setFolderOpen}
        folderName={folderName}
        setFolderName={setFolderName}
        folderCategory={folderCategory}
        setFolderCategory={setFolderCategory}
        onSubmitFolder={submitFolder}
        moveOpen={moveOpen}
        setMoveOpen={setMoveOpen}
        moveParentId={moveParentId}
        setMoveParentId={setMoveParentId}
        renameOpen={renameOpen}
        setRenameOpen={setRenameOpen}
        registerOpen={registerOpen}
        setRegisterOpen={setRegisterOpen}
        materialName={materialName}
        setMaterialName={setMaterialName}
        ossIds={ossIds}
        setOssIds={setOssIds}
        onSubmitRegister={submitRegister}
        detail={detail}
        setDetail={setDetail}
        versionFileId={versionFileId}
        setVersionFileId={setVersionFileId}
        versionOssIds={versionOssIds}
        setVersionOssIds={setVersionOssIds}
        changeNote={changeNote}
        setChangeNote={setChangeNote}
        busy={busy}
        setBusy={setBusy}
        reload={reload}
      />
    </AppPage>
  )
}
