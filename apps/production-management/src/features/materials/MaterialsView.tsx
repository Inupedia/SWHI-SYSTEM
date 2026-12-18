import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, FilePlus2, FileText, Files, Folder, FolderPlus, ListFilter, LockKeyhole, X } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  ControlSizeProvider,
  DatePicker,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  PageHeader,
  PageToolbar,
  Panel,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  SelectControl,
  Skeleton,
  ToneBadge,
  ToolbarFilterPopover,
  ToolbarGroup,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  Empty,
  Failure,
  FilterPanel,
  FormField,
  KeyValue,
  SectionHeading,
  Select,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  WorkspaceSplit,
  useConfirm,
} from '@swhi/system-ui/patterns'
import { WorkspaceSkeleton } from '@/app/DataGate'
import {
  createMaterialFolder,
  listAggregatedMaterials,
  listMaterialFolders,
  type MaterialDetailResult,
  type MaterialDirectoryEntry,
  type MaterialDraftInput,
} from '@/services/materials'
import {
  MATERIAL_BUSINESS_USAGES,
  MATERIAL_FILE_FORMATS,
  MATERIAL_ROOT_CATEGORIES,
  type MaterialRootCategory,
} from '@/types/dictionaries'
import { ServiceError } from '@/services/production'
import { useProduction } from '@/stores/production'
import { useProjectSetup } from '@/stores/project-setup'
import type { MaterialRight, MaterialType } from '@/types/domain'
import { AccessRecords, RestrictedMaterial } from './MaterialAccessSection'
import { MaterialDocumentsSection } from './MaterialDocumentsSection'
import { MaterialRegistrationPanel } from './MaterialRegistrationPanel'
import { VerificationForm, VerificationHistory } from './MaterialVerificationSection'
import {
  errorMessage,
  initialDraft,
  materialTypes,
  noMaterials,
  readable,
  type MaterialPreviewState,
} from './shared'

function MaterialDetailSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="正在加载材料详情">
      <div className="space-y-2 border-b border-border/80 pb-4">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
      </div>
      <Skeleton className="h-40 rounded-xl" />
      <span className="sr-only">正在加载材料详情</span>
    </div>
  )
}

function MaterialWorkspace({ projectId, stageId }: { projectId: string; stageId: string }) {
  const project = useProduction((state) =>
    state.data?.projects.find((item) => item.id === projectId && item.accessible),
  )
  const stage = useProduction((state) =>
    state.data?.stages.find((item) => item.id === stageId && item.projectId === projectId),
  )
  const people = useProduction((state) => state.data?.people ?? [])
  const disciplines = useProduction((state) => state.data?.disciplines ?? [])
  const actorId = useProduction((state) => state.actorId)
  const setupData = useProjectSetup((state) => state.data)
  const setupError = useProjectSetup((state) => state.error)
  const load = useProjectSetup((state) => state.load)
  const listMaterials = useProjectSetup((state) => state.listMaterials)
  const getMaterialDetail = useProjectSetup((state) => state.getMaterialDetail)
  const saveMaterialDraft = useProjectSetup((state) => state.saveMaterialDraft)
  const uploadMaterialFile = useProjectSetup((state) => state.uploadMaterialFile)
  const completeMaterialRegistration = useProjectSetup((state) => state.completeMaterialRegistration)
  const verifyMaterial = useProjectSetup((state) => state.verifyMaterial)
  const requestMaterialAccess = useProjectSetup((state) => state.requestMaterialAccess)
  const decideMaterialAccess = useProjectSetup((state) => state.decideMaterialAccess)
  const withdrawMaterialAccess = useProjectSetup((state) => state.withdrawMaterialAccess)
  const revokeMaterialGrant = useProjectSetup((state) => state.revokeMaterialGrant)
  const previewMaterialFile = useProjectSetup((state) => state.previewMaterialFile)
  const downloadMaterialFile = useProjectSetup((state) => state.downloadMaterialFile)

  const [directoryState, setDirectoryState] = useState<{
    key: string
    items: MaterialDirectoryEntry[]
  } | null>(null)
  const [directoryError, setDirectoryError] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [detailState, setDetailState] = useState<{ id: string; value: MaterialDetailResult } | null>(null)
  const [detailError, setDetailError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [showRegistration, setShowRegistration] = useState(false)
  const [viewMode, setViewMode] = useState<'directory' | 'overview'>('directory')
  const [selectedCategory, setSelectedCategory] = useState<'' | MaterialRootCategory>('')
  const [selectedFolderId, setSelectedFolderId] = useState('')
  const [usageFilter, setUsageFilter] = useState('')
  const [formatFilter, setFormatFilter] = useState('')
  const [overviewModuleFilter, setOverviewModuleFilter] = useState('')
  const [folderDialogOpen, setFolderDialogOpen] = useState(false)
  const [newFolderCategory, setNewFolderCategory] = useState<MaterialRootCategory>('设计')
  const [newFolderName, setNewFolderName] = useState('')
  const [folderVersion, setFolderVersion] = useState(0)
  const [draft, setDraft] = useState<MaterialDraftInput>(() => initialDraft(projectId, stageId, actorId))
  const [registrationFile, setRegistrationFile] = useState<File | null>(null)
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadInputVersion, setUploadInputVersion] = useState(0)
  const [uploadTargetId, setUploadTargetId] = useState('')
  const [changeNote, setChangeNote] = useState('')
  const [verificationContent, setVerificationContent] = useState('')
  const [verificationResult, setVerificationResult] = useState<'合格' | '不合格'>('合格')
  const [verificationDisposition, setVerificationDisposition] = useState<'退回' | '待补充' | '其他'>('待补充')
  const [verificationPeople, setVerificationPeople] = useState<string[]>([actorId])
  const [requestRights, setRequestRights] = useState<MaterialRight[]>(['查看', '下载'])
  const [requestReason, setRequestReason] = useState('')
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const setSearch = (value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set('q', value)
        else next.delete('q')
        return next
      },
      { replace: true },
    )
  const typeFilter = params.get('type') ?? ''
  const disciplineFilter = params.get('discipline') ?? ''
  const stateFilter = params.get('state') ?? ''
  const dateFrom = params.get('from') ?? ''
  const dateTo = params.get('to') ?? ''
  const updateMaterialParam = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  const setTypeFilter = (value: string) => updateMaterialParam('type', value)
  const setDisciplineFilter = (value: string) => updateMaterialParam('discipline', value)
  const setStateFilter = (value: string) => updateMaterialParam('state', value)
  const setDateFrom = (value: string) => updateMaterialParam('from', value)
  const setDateTo = (value: string) => updateMaterialParam('to', value)

  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<MaterialPreviewState | null>(null)
  const materialParam = params.get('material') ?? ''
  const listKey = `${projectId}:${stageId}:${actorId}`
  const directory = directoryState?.key === listKey ? directoryState.items : noMaterials
  const selectedMaterialId =
    (materialParam && directory.some((entry) => entry.id === materialParam) ? materialParam : '') ||
    (selectedId && directory.some((entry) => entry.id === selectedId) ? selectedId : '') ||
    directory[0]?.id ||
    ''
  const selectMaterial = (id: string) => {
    setSelectedId(id)
    updateMaterialParam('material', id)
  }
  const detail = detailState?.id === selectedMaterialId ? detailState.value : null
  const visibleDetail = detail?.material ? detail : null
  const visibleEntry = visibleDetail && readable(visibleDetail.directory) ? visibleDetail.directory : null
  const actorIsOwner = visibleDetail?.material?.ownerId === actorId
  const canUpload = visibleEntry?.rights.includes('上传版本') ?? false

  /* oxlint-disable react/set-state-in-effect -- Reset detail-scoped form state when switching selected material. */
  useEffect(() => {
    setUploadFile(null)
    setUploadTargetId('')
    setChangeNote('')
    setVerificationContent('')
    setRequestReason('')
    setPreview(null)
  }, [selectedMaterialId])
  /* oxlint-enable react/set-state-in-effect */

  useEffect(() => {
    if (!setupData) void load()
  }, [load, setupData])

  useEffect(() => {
    if (!project || !stage) return
    let current = true
    void listMaterials(projectId, stageId)
      .then((items) => {
        if (!current) return
        setDirectoryState({ key: listKey, items })
        setDirectoryError('')
      })
      .catch((error: unknown) => {
        if (current) setDirectoryError(errorMessage(error))
      })
    return () => {
      current = false
    }
  }, [actorId, listKey, listMaterials, project, setupData, stage, reloadKey, projectId, stageId])

  useEffect(() => {
    if (!selectedMaterialId) return
    let current = true
    void getMaterialDetail(selectedMaterialId)
      .then((value) => {
        if (current) {
          setDetailState({ id: selectedMaterialId, value })
          setDetailError('')
        }
      })
      .catch((error: unknown) => {
        if (current) setDetailError(errorMessage(error))
      })
    return () => {
      current = false
    }
  }, [actorId, getMaterialDetail, selectedMaterialId, setupData, reloadKey])

  const folders = useMemo(
    () => (project && stage ? listMaterialFolders(projectId, stageId) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, stage, projectId, stageId, folderVersion, reloadKey],
  )

  const aggregatedItems = useMemo(
    () => (project && stage ? listAggregatedMaterials(projectId, stageId, actorId) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, stage, projectId, stageId, actorId, setupData, reloadKey],
  )

  const filteredOverview = useMemo(
    () =>
      aggregatedItems.filter((item) => {
        const q = search.trim().toLocaleLowerCase()
        if (q && !`${item.name} ${item.sourceModule} ${item.summary} ${item.versionNo}`.toLocaleLowerCase().includes(q)) return false
        if (overviewModuleFilter && item.sourceModule !== overviewModuleFilter) return false
        if (disciplineFilter && item.disciplineId !== disciplineFilter) return false
        if (usageFilter && item.businessUsage !== usageFilter) return false
        if (formatFilter && item.fileFormat !== formatFilter) return false
        return true
      }),
    [aggregatedItems, disciplineFilter, formatFilter, overviewModuleFilter, search, usageFilter],
  )

  const filteredDirectory = useMemo(
    () =>
      directory.filter((entry) => {
        const query = search.trim().toLocaleLowerCase()
        if (
          query &&
          !`${entry.name} ${entry.materialNo} ${entry.type} ${entry.ownerName} ${entry.directoryCategory} ${entry.businessUsage} ${entry.fileFormat}`
            .toLocaleLowerCase()
            .includes(query)
        ) {
          return false
        }
        if (selectedCategory && entry.directoryCategory !== selectedCategory) return false
        if (selectedFolderId && entry.folderId !== selectedFolderId) return false
        if (usageFilter && entry.businessUsage !== usageFilter) return false
        if (formatFilter && entry.fileFormat !== formatFilter) return false
        if (typeFilter && entry.type !== typeFilter) return false
        if (!readable(entry)) return !disciplineFilter && !stateFilter && !dateFrom && !dateTo
        if (disciplineFilter && entry.disciplineId !== disciplineFilter) return false
        if (stateFilter && entry.verificationState !== stateFilter) return false
        if (dateFrom && entry.receivedDate < dateFrom) return false
        if (dateTo && entry.receivedDate > dateTo) return false
        return true
      }),
    [dateFrom, dateTo, directory, disciplineFilter, formatFilter, search, selectedCategory, selectedFolderId, stateFilter, typeFilter, usageFilter],
  )

  const filtersActive = Boolean(
    search.trim() || selectedCategory || selectedFolderId || usageFilter || formatFilter || typeFilter || disciplineFilter || stateFilter || dateFrom || dateTo,
  )
  const clearDirectoryFilters = () => {
    setSelectedCategory('')
    setSelectedFolderId('')
    setUsageFilter('')
    setFormatFilter('')
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const key of ['type', 'discipline', 'state', 'from', 'to']) next.delete(key)
        return next
      },
      { replace: true },
    )
  }
  const clearFilters = () => {
    setSelectedCategory('')
    setSelectedFolderId('')
    setUsageFilter('')
    setFormatFilter('')
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const key of ['q', 'type', 'discipline', 'state', 'from', 'to']) next.delete(key)
        return next
      },
      { replace: true },
    )
  }

  if (!project || !stage) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="项目或阶段不可用" detail="请从有权限的项目空间重新进入来源材料。" />
      </AppPage>
    )
  }
  if (setupError && !setupData) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="来源材料暂不可用" detail={setupError.message} action={<Button size="sm" variant="outline" onClick={() => void load()}>重试</Button>} />
        <Failure error={setupError} retry={() => void load()} />
      </AppPage>
    )
  }
  if (!setupData) {
    return (
      <AppPage layout="viewport">
        <WorkspaceSkeleton label="正在加载来源材料" testId="materials-loading-skeleton" />
      </AppPage>
    )
  }
  if (directoryError && !directoryState) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="材料目录加载失败" detail={directoryError} action={<Button size="sm" variant="outline" onClick={() => setReloadKey((key) => key + 1)}>重试</Button>} />
        <Failure error={new ServiceError('SERVICE_ERROR', directoryError)} retry={() => setReloadKey((key) => key + 1)} />
      </AppPage>
    )
  }

  async function runAction(action: () => Promise<unknown>, success: string) {
    setBusy(true)
    try {
      await action()
      notify.success(success)
      setReloadKey((key) => key + 1)
      return true
    } catch (error) {
      notify.error(messageOf(error, '材料操作失败，请稍后重试。'))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function revokeGrant(id: string, reason: string) {
    const confirmed = await confirm({
      title: '撤销这项材料授权？',
      description: '撤销后该人员将立即失去对应材料权限。',
      details: `撤销原因：${reason.trim() || '未填写'}`,
      confirmLabel: '撤销授权',
      tone: 'danger',
    })
    if (!confirmed) return false
    return runAction(() => revokeMaterialGrant(id, reason), '授权已撤销，历史记录保留。')
  }

  async function createDraft(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      const material = await saveMaterialDraft(draft)
      if (registrationFile) {
        await uploadMaterialFile(material.id, registrationFile, '初始登记文件')
        await completeMaterialRegistration(material.id)
        notify.success('材料已登记', {
          description: '已进入待核对；文件仅保存在当前浏览器演示会话中。',
        })
      } else {
        notify.info('材料草稿已保存', { description: '完成登记前仍需选择至少一个实际文件。' })
      }
      selectMaterial(material.id)
      setDraft(initialDraft(projectId, stageId, actorId))
      setRegistrationFile(null)
      setShowRegistration(false)
      setReloadKey((key) => key + 1)
    } catch (error) {
      notify.error(messageOf(error, '材料登记失败，请稍后重试。'))
      setReloadKey((key) => key + 1)
    } finally {
      setBusy(false)
    }
  }

  async function uploadToMaterial(event: FormEvent) {
    event.preventDefault()
    if (!visibleDetail || !uploadFile) return
    const existingDocument = visibleDetail.documents.find((document) => document.id === uploadTargetId)
    const saved = await runAction(
      () =>
        uploadMaterialFile(
          visibleDetail.material!.id,
          uploadFile,
          changeNote,
          existingDocument?.id,
          existingDocument?.currentVersionId,
        ),
      '文件已保存为新版本；材料状态回到待核对。',
    )
    if (saved) {
      setUploadFile(null)
      setChangeNote('')
      setUploadInputVersion((version) => version + 1)
    }
  }

  function openPreview(documentId: string, versionId: string, filename: string, mediaType: string) {
    try {
      const url = previewMaterialFile(selectedMaterialId, documentId, versionId)
      setPreview({ url, mediaType, filename, actorId, materialId: selectedMaterialId })
    } catch (error) {
      notify.error(messageOf(error, '文件无法预览。'))
    }
  }

  function downloadVersion(documentId: string, versionId: string, filename: string) {
    try {
      const url = downloadMaterialFile(selectedMaterialId, documentId, versionId)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.click()
    } catch (error) {
      notify.error(messageOf(error, '文件无法下载。'))
    }
  }

  function updateDraft<Key extends keyof MaterialDraftInput>(key: Key, value: MaterialDraftInput[Key]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  const previewIsCurrent =
    preview?.actorId === actorId &&
    preview.materialId === selectedMaterialId &&
    Boolean(visibleEntry?.rights.includes('查看'))

  const overviewFilterCount = [overviewModuleFilter, usageFilter, formatFilter, disciplineFilter].filter(Boolean).length
  const directoryAdvancedFilterCount = [typeFilter, disciplineFilter, stateFilter, dateFrom, dateTo].filter(Boolean).length

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="来源材料与资料管理"
        meta={
          <ToneBadge tone="neutral" className="tabular">
            {viewMode === 'directory' ? `${directory.length} 条来源材料` : `${aggregatedItems.length} 条引用资料`}
          </ToneBadge>
        }
        actions={
          <>
            <SegmentedControl
              ariaLabel="资料视图"
              value={viewMode}
              onValueChange={(value) => {
                if (value === 'directory' || value === 'overview') setViewMode(value)
              }}
              options={[
                { value: 'directory', label: '来源材料目录', icon: <Folder size={14} aria-hidden="true" /> },
                { value: 'overview', label: '资料总览', icon: <Files size={14} aria-hidden="true" /> },
              ]}
            />
            {viewMode === 'directory' ? (
              <>
                <Dialog open={folderDialogOpen} onOpenChange={setFolderDialogOpen}>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="gap-1.5" type="button">
                      <FolderPlus size={14} />
                      新建子目录
                    </Button>
                  </DialogTrigger>
                  <ControlSizeProvider value="default">
                    <DialogContent
                      className="sm:max-w-md"
                      footer={
                        <DialogFooter>
                          <Button
                            type="button"
                            disabled={!newFolderName.trim()}
                            onClick={() => {
                              try {
                                const created = createMaterialFolder(projectId, stageId, newFolderCategory, newFolderName, null, actorId)
                                setNewFolderName('')
                                setFolderDialogOpen(false)
                                setFolderVersion((v) => v + 1)
                                setSelectedCategory(created.rootCategory)
                                setSelectedFolderId(created.id)
                                notify.success(`已新建「${created.rootCategory} / ${created.name}」子目录`)
                              } catch (error) {
                                notify.error(messageOf(error, '新建子目录失败'))
                              }
                            }}
                          >
                            保存目录
                          </Button>
                        </DialogFooter>
                      }
                    >
                      <DialogHeader>
                        <DialogTitle>新建来源材料子目录</DialogTitle>
                        <DialogDescription className="sr-only">在「商务」或「设计」分类下建立项目所需子目录。</DialogDescription>
                      </DialogHeader>
                      <div className="space-y-3">
                        <Select
                          label="所属根目录"
                          width="standard"
                          value={newFolderCategory}
                          onChange={(value) => setNewFolderCategory(value as MaterialRootCategory)}
                          options={MATERIAL_ROOT_CATEGORIES.map((value) => ({ value, label: `${value}类` }))}
                        />
                        <FormField label="子目录名称" htmlFor="new-material-folder-name" required>
                          <Input
                            id="new-material-folder-name"
                            value={newFolderName}
                            onChange={(event) => setNewFolderName(event.target.value)}
                            placeholder="例如：地勘基础资料、水文测验成果"
                            maxLength={60}
                          />
                        </FormField>
                      </div>
                    </DialogContent>
                  </ControlSizeProvider>
                </Dialog>
                <Button
                  variant={showRegistration ? 'outline' : 'default'}
                  type="button"
                  onClick={() => setShowRegistration((value) => !value)}
                >
                  {showRegistration ? <X size={15} /> : <FilePlus2 size={15} />}
                  {showRegistration ? '收起登记表' : '登记材料'}
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {viewMode === 'directory' && showRegistration && (
        <MaterialRegistrationPanel
          draft={draft}
          folders={folders}
          registrationFile={registrationFile}
          setRegistrationFile={setRegistrationFile}
          disciplines={disciplines}
          people={people}
          isProjectLead={project.leadId === actorId}
          busy={busy}
          updateDraft={updateDraft}
          onSubmit={(event) => void createDraft(event)}
        />
      )}

      {viewMode === 'overview' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <div className="rounded-xl border border-border/80 bg-muted/25 px-3.5 py-2 text-supporting text-muted-foreground">
            资料总览直接引用来源材料、跨专业协同、任务成果、交付归档与标准表单的原业务记录，不另建文件副本，确保单一版本来源。
          </div>
          <ContentSurface variant="card">
            <PageToolbar
              variant="attached"
              collapseBelow={860}
              aria-label="资料总览筛选"
              search={
                <SearchInput
                  id="materials-overview-search"
                  aria-label="搜索资料总览"
                  shortcut="/"
                  placeholder="资料名称、来源模块或版本号"
                  value={search}
                  onChange={setSearch}
                />
              }
              filters={({ isCompact }) =>
                !isCompact ? (
                  <ToolbarGroup>
                    <SelectControl
                      label="来源模块"
                      width="narrow"
                      value={overviewModuleFilter}
                      onChange={setOverviewModuleFilter}
                      options={[
                        { value: '', label: '全部来源' },
                        ...['来源材料', '跨专业协同', '任务成果', '成果交付归档', '标准表单'].map((v) => ({ value: v, label: v })),
                      ]}
                    />
                    <SelectControl
                      label="业务用途"
                      width="narrow"
                      value={usageFilter}
                      onChange={setUsageFilter}
                      options={[
                        { value: '', label: '全部用途' },
                        ...MATERIAL_BUSINESS_USAGES.map((v) => ({ value: v, label: v })),
                      ]}
                    />
                    <SelectControl
                      label="文件形式"
                      width="narrow"
                      value={formatFilter}
                      onChange={setFormatFilter}
                      options={[
                        { value: '', label: '全部形式' },
                        ...MATERIAL_FILE_FORMATS.map((v) => ({ value: v, label: v })),
                      ]}
                    />
                  </ToolbarGroup>
                ) : (
                  <ToolbarFilterPopover
                    label="筛选"
                    title="筛选资料总览"
                    activeCount={overviewFilterCount}
                    onReset={() => {
                      setOverviewModuleFilter('')
                      setUsageFilter('')
                      setFormatFilter('')
                      setDisciplineFilter('')
                    }}
                  >
                    <Select
                      label="来源模块"
                      value={overviewModuleFilter}
                      onChange={setOverviewModuleFilter}
                      options={[
                        { value: '', label: '全部来源' },
                        ...['来源材料', '跨专业协同', '任务成果', '成果交付归档', '标准表单'].map((v) => ({ value: v, label: v })),
                      ]}
                    />
                    <Select
                      label="业务用途"
                      value={usageFilter}
                      onChange={setUsageFilter}
                      options={[
                        { value: '', label: '全部用途' },
                        ...MATERIAL_BUSINESS_USAGES.map((v) => ({ value: v, label: v })),
                      ]}
                    />
                    <Select
                      label="文件形式"
                      value={formatFilter}
                      onChange={setFormatFilter}
                      options={[
                        { value: '', label: '全部形式' },
                        ...MATERIAL_FILE_FORMATS.map((v) => ({ value: v, label: v })),
                      ]}
                    />
                  </ToolbarFilterPopover>
                )
              }
              end={({ isCompact }) =>
                !isCompact && overviewFilterCount > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setOverviewModuleFilter('')
                      setUsageFilter('')
                      setFormatFilter('')
                      setDisciplineFilter('')
                    }}
                  >
                    清除筛选
                  </Button>
                ) : undefined
              }
            />
            <ScrollArea className="min-h-0 flex-1" contentClassName="divide-y divide-border/80">
              {filteredOverview.length ? (
                filteredOverview.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-muted/30">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <ToneBadge tone="brand">{item.sourceModule}</ToneBadge>
                        <strong className="text-control font-semibold break-words text-foreground">{item.name}</strong>
                        <ToneBadge tone="neutral">{item.versionNo}</ToneBadge>
                        <Status value={item.status} />
                      </div>
                      <p className="text-supporting text-muted-foreground">
                        {item.summary} · 用途：{item.businessUsage} · 形式：{item.fileFormat}
                        {item.disciplineId ? ` · 专业：${disciplines.find((d) => d.id === item.disciplineId)?.name ?? item.disciplineId}` : ''}
                      </p>
                    </div>
                    <Button asChild variant="outline" size="xs" className="shrink-0 gap-1">
                      <Link to={item.routeTo}>
                        前往原业务
                        <ArrowRight size={13} />
                      </Link>
                    </Button>
                  </div>
                ))
              ) : (
                <Empty fill title="没有匹配的引用资料" detail="调整筛选条件，或在对应业务模块登记资料与成果后会自动汇入。" />
              )}
            </ScrollArea>
          </ContentSurface>
        </div>
      ) : (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden max-lg:overflow-visible">
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3 py-2" role="navigation" aria-label="来源材料目录树">
          <Button
            type="button"
            variant={!selectedCategory && !selectedFolderId ? 'secondary' : 'ghost'}
            size="xs"
            onClick={() => {
              setSelectedCategory('')
              setSelectedFolderId('')
            }}
          >
            全部目录（{directory.length}）
          </Button>
          {MATERIAL_ROOT_CATEGORIES.map((category) => {
            const catCount = directory.filter((entry) => entry.directoryCategory === category).length
            const subFolders = folders.filter((f) => f.rootCategory === category)
            const catActive = selectedCategory === category && !selectedFolderId
            return (
              <div key={category} className="flex flex-wrap items-center gap-1 border-l border-border/70 pl-2">
                <Button
                  type="button"
                  variant={catActive ? 'secondary' : 'ghost'}
                  size="xs"
                  className="gap-1 font-medium"
                  onClick={() => {
                    setSelectedCategory(category)
                    setSelectedFolderId('')
                  }}
                >
                  <Folder size={13} aria-hidden="true" />
                  {category}（{catCount}）
                </Button>
                {subFolders.map((folder) => {
                  const subCount = directory.filter((entry) => entry.folderId === folder.id).length
                  return (
                    <Button
                      key={folder.id}
                      type="button"
                      variant={selectedFolderId === folder.id ? 'secondary' : 'ghost'}
                      size="xs"
                      className="text-muted-foreground data-[active=true]:text-foreground"
                      data-active={selectedFolderId === folder.id}
                      onClick={() => {
                        setSelectedCategory(category)
                        setSelectedFolderId(folder.id)
                      }}
                    >
                      {folder.name}{subCount > 0 ? ` (${subCount})` : ''}
                    </Button>
                  )
                })}
              </div>
            )
          })}
        </div>
        <PageToolbar
          variant="standalone"
          collapseBelow={820}
          aria-label="材料目录筛选"
          search={
            <SearchInput
              id="material-search"
              aria-label="搜索材料"
              shortcut="/"
              placeholder="编号、名称、用途或负责人"
              value={search}
              onChange={setSearch}
            />
          }
          filters={({ isCompact }) => {
            const foldedCount = directoryAdvancedFilterCount + (usageFilter ? 1 : 0) + (formatFilter ? 1 : 0)
            const badgeCount = isCompact ? foldedCount : directoryAdvancedFilterCount
            return (
              <ToolbarGroup>
                {!isCompact ? (
                  <>
                    <SelectControl
                      label="业务用途"
                      width="narrow"
                      value={usageFilter}
                      onChange={setUsageFilter}
                      options={[
                        { value: '', label: '全部用途' },
                        ...MATERIAL_BUSINESS_USAGES.map((value) => ({ value, label: value })),
                      ]}
                    />
                    <SelectControl
                      label="文件形式"
                      width="narrow"
                      value={formatFilter}
                      onChange={setFormatFilter}
                      options={[
                        { value: '', label: '全部形式' },
                        ...MATERIAL_FILE_FORMATS.map((value) => ({ value, label: value })),
                      ]}
                    />
                  </>
                ) : null}
                <Dialog>
                  <DialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="relative shrink-0"
                      aria-label={badgeCount ? `更多筛选，已启用 ${badgeCount} 项` : '更多筛选'}
                    >
                      <ListFilter size={16} aria-hidden="true" />
                      {isCompact ? '筛选' : '更多筛选'}
                      {badgeCount > 0 && (
                        <span
                          key={badgeCount}
                          className="app-view grid size-5 place-items-center rounded-full bg-primary text-caption text-primary-foreground"
                          aria-hidden="true"
                        >
                          {badgeCount}
                        </span>
                      )}
                    </Button>
                  </DialogTrigger>
                  <ControlSizeProvider value="default">
                    <DialogContent
                      className="sm:max-w-xl"
                      footer={
                        <DialogFooter>
                          <Button type="button" variant="outline" onClick={clearDirectoryFilters}>
                            清除筛选
                          </Button>
                          <DialogClose asChild>
                            <Button type="button">完成</Button>
                          </DialogClose>
                        </DialogFooter>
                      }
                    >
                      <DialogHeader>
                        <DialogTitle>更多筛选</DialogTitle>
                        <DialogDescription className="sr-only">
                          调整筛选条件，结果会随选择更新。
                        </DialogDescription>
                      </DialogHeader>
                      <FilterPanel>
                        {isCompact ? (
                          <>
                            <Select
                              label="业务用途"
                              width="standard"
                              value={usageFilter}
                              onChange={setUsageFilter}
                              options={[
                                { value: '', label: '全部用途' },
                                ...MATERIAL_BUSINESS_USAGES.map((value) => ({ value, label: value })),
                              ]}
                            />
                            <Select
                              label="文件形式"
                              width="standard"
                              value={formatFilter}
                              onChange={setFormatFilter}
                              options={[
                                { value: '', label: '全部形式' },
                                ...MATERIAL_FILE_FORMATS.map((value) => ({ value, label: value })),
                              ]}
                            />
                          </>
                        ) : null}
                        <Select
                          label="材料类型"
                          width="standard"
                          value={typeFilter}
                          onChange={(value) => setTypeFilter(value as MaterialType | '')}
                          options={[
                            { value: '', label: '全部类型' },
                            ...materialTypes.map((value) => ({ value, label: value })),
                          ]}
                        />
                        <Select
                          label="专业"
                          width="compact"
                          value={disciplineFilter}
                          onChange={setDisciplineFilter}
                          options={[
                            { value: '', label: '全部专业' },
                            ...disciplines.map((item) => ({ value: item.id, label: item.name })),
                          ]}
                        />
                        <Select
                          label="核对状态"
                          width="standard"
                          value={stateFilter}
                          onChange={setStateFilter}
                          options={[
                            { value: '', label: '全部状态' },
                            ...['草稿', '待核对', '已核对', '待补充'].map((value) => ({ value, label: value })),
                          ]}
                        />
                        <FormField label="收发日期起" htmlFor="material-date-from" className="w-auto">
                          <DatePicker
                            id="material-date-from"
                            value={dateFrom}
                            onChange={setDateFrom}
                          />
                        </FormField>
                        <FormField label="收发日期止" htmlFor="material-date-to" className="w-auto">
                          <DatePicker
                            id="material-date-to"
                            value={dateTo}
                            onChange={setDateTo}
                          />
                        </FormField>
                      </FilterPanel>
                    </DialogContent>
                  </ControlSizeProvider>
                </Dialog>
              </ToolbarGroup>
            )
          }}
        />

        {directoryError ? (
          <Failure error={new ServiceError('SERVICE_ERROR', directoryError)} retry={() => setReloadKey((key) => key + 1)} />
        ) : null}

        <WorkspaceSplit>
          <SelectionList
            title="材料目录"
            count={
              filteredDirectory.length === directory.length
                ? `${directory.length} 项`
                : `${filteredDirectory.length} / ${directory.length} 项`
            }
            icon={<Files size={14} aria-hidden="true" />}
            ariaLabel="来源材料清单"
            empty={
              filteredDirectory.length ? undefined : (
                <SelectionListEmpty
                  title="没有匹配的材料"
                  detail={filtersActive ? '调整搜索或筛选条件后再试。' : '登记材料后会显示在这里。'}
                  action={
                    filtersActive ? (
                      <Button variant="outline" size="sm" onClick={clearFilters}>
                        清除筛选
                      </Button>
                    ) : undefined
                  }
                />
              )
            }
          >
            {filteredDirectory.map((entry) => {
              const selected = selectedMaterialId === entry.id
              const stateTone = entry.restricted === true
                ? null
                : entry.verificationState === '已核对'
                  ? { text: 'text-success', dot: 'bg-success' }
                  : entry.verificationState === '待核对'
                    ? { text: 'text-info', dot: 'bg-info' }
                    : entry.verificationState === '待补充'
                      ? { text: 'text-warning', dot: 'bg-warning' }
                      : { text: 'text-muted-foreground', dot: 'bg-muted-foreground/45' }
              return (
                <SelectionRow
                  key={entry.id}
                  selected={selected}
                  onClick={() => selectMaterial(entry.id)}
                  leading={
                    <span
                      className={cn(
                        'grid size-9 place-items-center rounded-lg transition-colors',
                        selected
                          ? 'bg-accent text-accent-foreground'
                          : 'bg-surface-secondary text-muted-foreground group-hover:bg-card',
                      )}
                    >
                      <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  }
                  title={entry.name}
                  status={
                    entry.restricted === false && stateTone ? (
                      <span
                        className={cn('inline-flex items-center gap-1 text-supporting font-medium', stateTone.text)}
                        aria-label={`核对状态：${entry.verificationState}`}
                      >
                        <span className={cn('size-1.5 rounded-full', stateTone.dot)} aria-hidden="true" />
                        {entry.verificationState}
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 text-supporting font-medium text-muted-foreground"
                        title="受限目录，需申请查看权限"
                      >
                        <LockKeyhole size={11} aria-hidden="true" />
                        受限
                      </span>
                    )
                  }
                  meta={`${entry.materialNo} · ${entry.type}`}
                  footer={
                    <>
                      <span className="truncate">负责人 {entry.ownerName}</span>
                      {entry.restricted === false && entry.currentVersions.length ? (
                        <span className="shrink-0 tabular">{entry.currentVersions.length} 个版本</span>
                      ) : null}
                    </>
                  }
                />
              )
            })}
          </SelectionList>

          <Panel as="div" className="flex min-h-0 min-w-0 flex-col overflow-hidden">
            <ScrollArea
              key={selectedMaterialId ?? 'empty'}
              className="app-detail-view min-h-0 flex-1"
              contentClassName="p-4"
            >
              {detailError && !detail && (
                <Failure
                  error={new ServiceError('SERVICE_ERROR', detailError)}
                  retry={() => setReloadKey((key) => key + 1)}
                />
              )}
              {!selectedMaterialId ? (
                <Empty title="暂无来源材料" detail="登记材料后，文件版本和核对记录会显示在这里。" />
              ) : !detail ? (
                <MaterialDetailSkeleton />
              ) : (
                <div className="space-y-5">
                  <div className="border-b border-border/80 pb-4">
                    <SectionHeading
                      title={detail.directory.name}
                      description={`${detail.directory.materialNo} · ${detail.directory.type} · 负责人：${detail.directory.ownerName}`}
                      actions={
                        readable(detail.directory) ? (
                          <Status value={detail.directory.verificationState} />
                        ) : undefined
                      }
                    />
                  </div>

                  {detail.directory.restricted ? (
                    <RestrictedMaterial
                      actorId={actorId}
                      rights={requestRights}
                      setRights={setRequestRights}
                      reason={requestReason}
                      setReason={setRequestReason}
                      requests={detail.requests}
                      busy={busy}
                      onSubmit={() =>
                        void runAction(
                          () => requestMaterialAccess(selectedMaterialId, requestRights, requestReason),
                          '权限申请已提交给材料负责人。',
                        ).then((ok) => {
                          if (ok) setRequestReason('')
                        })
                      }
                      onWithdraw={(id) =>
                        void runAction(() => withdrawMaterialAccess(id), '申请已撤回，处理历史仍保留。')
                      }
                    />
                  ) : visibleDetail && visibleEntry ? (
                    <>
                      <dl className="grid gap-3 rounded-xl bg-surface-secondary p-4 sm:grid-cols-2">
                        <KeyValue label="收发日期／方向">
                          {visibleDetail.material!.receivedDate} · {visibleDetail.material!.direction}
                        </KeyValue>
                        <KeyValue label="专业">
                          {disciplines.find((item) => item.id === visibleDetail.material!.disciplineId)?.name ??
                            '项目级'}
                        </KeyValue>
                        <KeyValue label="本人权限">{visibleEntry.rights.join('、')}</KeyValue>
                        <KeyValue label="默认访问范围">
                          {visibleDetail.material!.accessMode === '阶段成员'
                            ? '阶段成员可查看、下载'
                            : '指定人员'}
                        </KeyValue>
                        {visibleDetail.material!.providerUnit && (
                          <KeyValue label="提供单位／日期">
                            {visibleDetail.material!.providerUnit} ·{' '}
                            {visibleDetail.material!.providerDate || '待补充'}
                          </KeyValue>
                        )}
                        {visibleDetail.material!.note && (
                          <KeyValue label="备注" className="sm:col-span-2">
                            {visibleDetail.material!.note}
                          </KeyValue>
                        )}
                      </dl>

                      <MaterialDocumentsSection
                        detail={visibleDetail}
                        visibleEntry={visibleEntry}
                        people={people}
                        canUpload={canUpload}
                        busy={busy}
                        preview={preview}
                        previewIsCurrent={previewIsCurrent}
                        onClosePreview={() => setPreview(null)}
                        onOpenPreview={openPreview}
                        onDownloadVersion={downloadVersion}
                        uploadTargetId={uploadTargetId}
                        setUploadTargetId={setUploadTargetId}
                        uploadFile={uploadFile}
                        setUploadFile={setUploadFile}
                        uploadInputVersion={uploadInputVersion}
                        changeNote={changeNote}
                        setChangeNote={setChangeNote}
                        onUpload={(event) => void uploadToMaterial(event)}
                        onCompleteRegistration={() =>
                          void runAction(
                            () => completeMaterialRegistration(selectedMaterialId),
                            '材料登记完成，已提交核对。',
                          )
                        }
                      />

                      {actorIsOwner && visibleDetail.material!.verificationState !== '草稿' && (
                        <VerificationForm
                          actorId={actorId}
                          people={people}
                          value={verificationContent}
                          setValue={setVerificationContent}
                          result={verificationResult}
                          setResult={setVerificationResult}
                          disposition={verificationDisposition}
                          setDisposition={setVerificationDisposition}
                          selectedPeople={verificationPeople}
                          setSelectedPeople={setVerificationPeople}
                          busy={busy}
                          onSubmit={() =>
                            void runAction(
                              () =>
                                verifyMaterial(selectedMaterialId, {
                                  result: verificationResult,
                                  disposition: verificationDisposition,
                                  content: verificationContent,
                                  peopleIds: verificationPeople,
                                }),
                              '验证记录已追加；新的文件版本须重新核对。',
                            ).then((ok) => {
                              if (ok) setVerificationContent('')
                            })
                          }
                        />
                      )}

                      <AccessRecords
                        detail={visibleDetail}
                        actorId={actorId}
                        people={people}
                        busy={busy}
                        onDecide={(id, decision, note) =>
                          runAction(
                            () => decideMaterialAccess(id, decision, note),
                            decision === '同意' ? '授权已生效。' : '申请已驳回，历史记录保留。',
                          )
                        }
                        onWithdraw={(id) =>
                          void runAction(() => withdrawMaterialAccess(id), '申请已撤回。')
                        }
                        onRevoke={(id, reason) => revokeGrant(id, reason)}
                      />

                      {visibleDetail.verifications.length > 0 && (
                        <VerificationHistory detail={visibleDetail} people={people} />
                      )}
                    </>
                  ) : null}
                </div>
              )}
            </ScrollArea>
          </Panel>
        </WorkspaceSplit>
      </div>
      )}
    </AppPage>
  )
}

export function Materials() {
  const { projectId = '', stageId = '' } = useParams()
  return <MaterialWorkspace key={`${projectId}:${stageId}`} projectId={projectId} stageId={stageId} />
}
