import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { messageOf, notify } from '@swhi/system-ui'
import { useConfirm } from '@swhi/system-ui/patterns'
import {
  createMaterialFolder,
  listAggregatedMaterials,
  listMaterialFolders,
  type MaterialDetailResult,
  type MaterialDirectoryEntry,
  type MaterialDraftInput,
} from '@/services/materials'
import { useProduction } from '@/stores/production'
import { useProjectSetup } from '@/stores/project-setup'
import type { MaterialRootCategory } from '@/types/dictionaries'
import type { MaterialRight } from '@/types/domain'
import { errorMessage, initialDraft, noMaterials, readable, type MaterialPreviewState } from './shared'
import { useMaterialsFilterState } from './useMaterialsFilterState'

export function useMaterialsWorkspace(projectId: string, stageId: string) {
  const project = useProduction((s) =>
    s.data?.projects.find((item) => item.id === projectId && item.accessible),
  )
  const stage = useProduction((s) =>
    s.data?.stages.find((item) => item.id === stageId && item.projectId === projectId),
  )
  const people = useProduction((s) => s.data?.people ?? [])
  const disciplines = useProduction((s) => s.data?.disciplines ?? [])
  const actorId = useProduction((s) => s.actorId)
  const {
    data: setupData,
    error: setupError,
    load,
    listMaterials,
    getMaterialDetail,
    saveMaterialDraft,
    uploadMaterialFile,
    completeMaterialRegistration,
    verifyMaterial,
    requestMaterialAccess,
    decideMaterialAccess,
    withdrawMaterialAccess,
    revokeMaterialGrant,
    previewMaterialFile,
    downloadMaterialFile,
  } = useProjectSetup()

  const filters = useMaterialsFilterState()
  const [directoryState, setDirectoryState] = useState<{
    key: string
    items: MaterialDirectoryEntry[]
  } | null>(null)
  const [directoryError, setDirectoryError] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [detailState, setDetailState] = useState<{ id: string; value: MaterialDetailResult } | null>(
    null,
  )
  const [detailError, setDetailError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [showRegistration, setShowRegistration] = useState(false)
  const [viewMode, setViewMode] = useState<'directory' | 'overview'>('directory')
  const [folderDialogOpen, setFolderDialogOpen] = useState(false)
  const [newFolderCategory, setNewFolderCategory] = useState<MaterialRootCategory>('设计')
  const [newFolderName, setNewFolderName] = useState('')
  const [folderVersion, setFolderVersion] = useState(0)
  const [draft, setDraft] = useState<MaterialDraftInput>(() =>
    initialDraft(projectId, stageId, actorId),
  )
  const [registrationFile, setRegistrationFile] = useState<File | null>(null)
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadInputVersion, setUploadInputVersion] = useState(0)
  const [uploadTargetId, setUploadTargetId] = useState('')
  const [changeNote, setChangeNote] = useState('')
  const [verificationContent, setVerificationContent] = useState('')
  const [verificationResult, setVerificationResult] = useState<'合格' | '不合格'>('合格')
  const [verificationDisposition, setVerificationDisposition] = useState<'退回' | '待补充' | '其他'>(
    '待补充',
  )
  const [verificationPeople, setVerificationPeople] = useState<string[]>([actorId])
  const [requestRights, setRequestRights] = useState<MaterialRight[]>(['查看', '下载'])
  const [requestReason, setRequestReason] = useState('')
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<MaterialPreviewState | null>(null)

  const listKey = `${projectId}:${stageId}:${actorId}`
  const directory = directoryState?.key === listKey ? directoryState.items : noMaterials
  const selectedMaterialId =
    (filters.materialParam && directory.some((entry) => entry.id === filters.materialParam)
      ? filters.materialParam
      : '') ||
    (selectedId && directory.some((entry) => entry.id === selectedId) ? selectedId : '') ||
    directory[0]?.id ||
    ''
  const selectMaterial = (id: string) => {
    setSelectedId(id)
    filters.updateMaterialParam('material', id)
  }
  const detail = detailState?.id === selectedMaterialId ? detailState.value : null
  const visibleDetail = detail?.material ? detail : null
  const visibleEntry =
    visibleDetail && readable(visibleDetail.directory) ? visibleDetail.directory : null
  const actorIsOwner = visibleDetail?.material?.ownerId === actorId
  const canUpload = visibleEntry?.rights.includes('上传版本') ?? false

  useEffect(() => {
    setUploadFile(null)
    setUploadTargetId('')
    setChangeNote('')
    setVerificationContent('')
    setRequestReason('')
    setPreview(null)
  }, [selectedMaterialId])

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
        const q = filters.search.trim().toLocaleLowerCase()
        if (
          q &&
          !`${item.name} ${item.sourceModule} ${item.summary} ${item.versionNo}`
            .toLocaleLowerCase()
            .includes(q)
        ) {
          return false
        }
        if (filters.overviewModuleFilter && item.sourceModule !== filters.overviewModuleFilter) return false
        if (filters.disciplineFilter && item.disciplineId !== filters.disciplineFilter) return false
        if (filters.usageFilter && item.businessUsage !== filters.usageFilter) return false
        if (filters.formatFilter && item.fileFormat !== filters.formatFilter) return false
        return true
      }),
    [aggregatedItems, filters],
  )

  const filteredDirectory = useMemo(
    () =>
      directory.filter((entry) => {
        const query = filters.search.trim().toLocaleLowerCase()
        if (
          query &&
          !`${entry.name} ${entry.materialNo} ${entry.type} ${entry.ownerName} ${entry.directoryCategory} ${entry.businessUsage} ${entry.fileFormat}`
            .toLocaleLowerCase()
            .includes(query)
        ) {
          return false
        }
        if (filters.selectedCategory && entry.directoryCategory !== filters.selectedCategory) return false
        if (filters.selectedFolderId && entry.folderId !== filters.selectedFolderId) return false
        if (filters.usageFilter && entry.businessUsage !== filters.usageFilter) return false
        if (filters.formatFilter && entry.fileFormat !== filters.formatFilter) return false
        if (filters.typeFilter && entry.type !== filters.typeFilter) return false
        if (!readable(entry)) {
          return (
            !filters.disciplineFilter && !filters.stateFilter && !filters.dateFrom && !filters.dateTo
          )
        }
        if (filters.disciplineFilter && entry.disciplineId !== filters.disciplineFilter) return false
        if (filters.stateFilter && entry.verificationState !== filters.stateFilter) return false
        if (filters.dateFrom && entry.receivedDate < filters.dateFrom) return false
        if (filters.dateTo && entry.receivedDate > filters.dateTo) return false
        return true
      }),
    [directory, filters],
  )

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
        notify.success('材料已登记', { description: '已进入待核对状态。' })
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
    const existing = visibleDetail.documents.find((doc) => doc.id === uploadTargetId)
    const saved = await runAction(
      () =>
        uploadMaterialFile(
          visibleDetail.material!.id,
          uploadFile,
          changeNote,
          existing?.id,
          existing?.currentVersionId,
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

  function saveNewFolder() {
    try {
      const created = createMaterialFolder(
        projectId,
        stageId,
        newFolderCategory,
        newFolderName,
        null,
        actorId,
      )
      setNewFolderName('')
      setFolderDialogOpen(false)
      setFolderVersion((v) => v + 1)
      filters.setSelectedCategory(created.rootCategory)
      filters.setSelectedFolderId(created.id)
      notify.success(`已新建「${created.rootCategory} / ${created.name}」子目录`)
    } catch (error) {
      notify.error(messageOf(error, '新建子目录失败'))
    }
  }

  return {
    project,
    stage,
    people,
    disciplines,
    actorId,
    setupData,
    setupError,
    load,
    directoryState,
    directoryError,
    directory,
    filteredDirectory,
    selectedMaterialId,
    selectMaterial,
    detail,
    detailError,
    visibleDetail,
    visibleEntry,
    actorIsOwner,
    canUpload,
    setReloadKey,
    showRegistration,
    setShowRegistration,
    viewMode,
    setViewMode,
    ...filters,
    folders,
    aggregatedItems,
    filteredOverview,
    folderDialogOpen,
    setFolderDialogOpen,
    newFolderCategory,
    setNewFolderCategory,
    newFolderName,
    setNewFolderName,
    saveNewFolder,
    draft,
    updateDraft,
    registrationFile,
    setRegistrationFile,
    uploadFile,
    setUploadFile,
    uploadInputVersion,
    uploadTargetId,
    setUploadTargetId,
    changeNote,
    setChangeNote,
    verificationContent,
    setVerificationContent,
    verificationResult,
    setVerificationResult,
    verificationDisposition,
    setVerificationDisposition,
    verificationPeople,
    setVerificationPeople,
    requestRights,
    setRequestRights,
    requestReason,
    setRequestReason,
    busy,
    preview,
    setPreview,
    previewIsCurrent:
      preview?.actorId === actorId &&
      preview.materialId === selectedMaterialId &&
      Boolean(visibleEntry?.rights.includes('查看')),
    runAction,
    revokeGrant,
    createDraft,
    uploadToMaterial,
    openPreview,
    downloadVersion,
    completeMaterialRegistration,
    verifyMaterial,
    requestMaterialAccess,
    decideMaterialAccess,
    withdrawMaterialAccess,
  }
}
