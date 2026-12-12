import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import {
  WorkspaceSearch,
  WorkspaceSplit,
  WorkspaceToolbar,
} from '@swhi/system-ui/patterns/workspace'
import { SelectionList, SelectionListEmpty, SelectionRow } from '@swhi/system-ui/patterns/selection-list'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { FilePlus2, FileText, Files, LockKeyhole, Upload, X } from '@swhi/system-ui/icons'
import { useProduction } from '@/stores/production'
import { useProjectSetup } from '@/stores/project-setup'
import type {
  MaterialDetailResult,
  MaterialDirectoryEntry,
  MaterialDraftInput,
} from '@/services/materials'
import { ServiceError } from '@/services/production'
import type { MaterialAccessMode, MaterialRight, MaterialType } from '@/types/domain'
import { cn } from '@swhi/system-ui/lib/cn'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { useConfirm } from '@swhi/system-ui/patterns/confirm-context'
import {
  Empty,
  Failure,
  KeyValue,
  Loading,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  Select,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { FormField } from '@swhi/system-ui/patterns/form'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { FileInput } from '@swhi/system-ui/ui/file-input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { Label } from '@swhi/system-ui/ui/label'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemSeparator, ItemTitle } from '@swhi/system-ui/ui/item'

const materialTypes: MaterialType[] = ['中标通知', '合同文件', '委托文件', '批复文件', '基础资料', '其他']
const materialRights: MaterialRight[] = ['查看', '下载', '上传版本']
const fileAccept = '.pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx'
const noMaterials: MaterialDirectoryEntry[] = []

function initialDraft(projectId: string, stageId: string, actorId: string): MaterialDraftInput {
  const today = new Date().toISOString().slice(0, 10)
  return {
    projectId,
    stageId,
    materialNo: '',
    name: '',
    type: '基础资料',
    disciplineId: null,
    receivedDate: today,
    direction: '接收',
    transferMethod: '电子文件',
    sender: '',
    receiver: '',
    providerUnit: '',
    providerDate: today,
    ownerId: actorId,
    accessMode: '指定人员',
    note: '',
  }
}

function readable(
  entry: MaterialDirectoryEntry,
): entry is Extract<MaterialDirectoryEntry, { restricted: false }> {
  return !entry.restricted
}

function formatSize(size: number) {
  return size >= 1024 * 1024
    ? `${(size / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请稍后重试。'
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
  const completeMaterialRegistration = useProjectSetup(
    (state) => state.completeMaterialRegistration,
  )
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
  const [detailState, setDetailState] = useState<{ id: string; value: MaterialDetailResult } | null>(
    null,
  )
  const [detailError, setDetailError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [showRegistration, setShowRegistration] = useState(false)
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
  const [decisionNote, setDecisionNote] = useState('')
  const [revokeReason, setRevokeReason] = useState('')
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const setSearch = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('q', value)
    else next.delete('q')
    return next
  }, { replace: true })
  const typeFilter = params.get('type') ?? ''
  const disciplineFilter = params.get('discipline') ?? ''
  const stateFilter = params.get('state') ?? ''
  const dateFrom = params.get('from') ?? ''
  const dateTo = params.get('to') ?? ''
  const updateMaterialParam = (key: string, value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })
  const setTypeFilter = (value: string) => updateMaterialParam('type', value)
  const setDisciplineFilter = (value: string) => updateMaterialParam('discipline', value)
  const setStateFilter = (value: string) => updateMaterialParam('state', value)
  const setDateFrom = (value: string) => updateMaterialParam('from', value)
  const setDateTo = (value: string) => updateMaterialParam('to', value)
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<{
    url: string
    mediaType: string
    filename: string
    actorId: string
    materialId: string
  } | null>(null)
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
  const visibleEntry =
    visibleDetail && readable(visibleDetail.directory) ? visibleDetail.directory : null
  const actorIsOwner = visibleDetail?.material?.ownerId === actorId
  const canUpload = visibleEntry?.rights.includes('上传版本') ?? false

  /* oxlint-disable react/set-state-in-effect -- Reset detail-scoped form state when switching selected material. */
  useEffect(() => {
    setUploadFile(null)
    setUploadTargetId('')
    setChangeNote('')
    setVerificationContent('')
    setRequestReason('')
    setDecisionNote('')
    setRevokeReason('')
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

  const filteredDirectory = useMemo(
    () =>
      directory.filter((entry) => {
        const query = search.trim().toLocaleLowerCase()
        if (
          query &&
          !`${entry.name} ${entry.materialNo} ${entry.type} ${entry.ownerName}`
            .toLocaleLowerCase()
            .includes(query)
        )
          return false
        if (typeFilter && entry.type !== typeFilter) return false
        if (!readable(entry)) return !disciplineFilter && !stateFilter && !dateFrom && !dateTo
        if (disciplineFilter && entry.disciplineId !== disciplineFilter) return false
        if (stateFilter && entry.verificationState !== stateFilter) return false
        if (dateFrom && entry.receivedDate < dateFrom) return false
        if (dateTo && entry.receivedDate > dateTo) return false
        return true
      }),
    [dateFrom, dateTo, directory, disciplineFilter, search, stateFilter, typeFilter],
  )

  const filtersActive = Boolean(search.trim() || typeFilter || disciplineFilter || stateFilter || dateFrom || dateTo)
  const clearDirectoryFilters = () => setParams((current) => {
    const next = new URLSearchParams(current)
    for (const key of ['type', 'discipline', 'state', 'from', 'to']) next.delete(key)
    return next
  }, { replace: true })
  const clearFilters = () => setParams((current) => {
    const next = new URLSearchParams(current)
    for (const key of ['q', 'type', 'discipline', 'state', 'from', 'to']) next.delete(key)
    return next
  }, { replace: true })

  if (!project || !stage)
    return (
      <PageLayout>
        <Empty title="项目或阶段不可用" detail="请从有权限的项目空间重新进入来源材料。" />
      </PageLayout>
    )
  if (setupError && !setupData)
    return (
      <PageLayout>
        <Failure error={setupError} retry={() => void load()} />
      </PageLayout>
    )
  if (!setupData)
    return (
      <PageLayout>
        <Loading />
      </PageLayout>
    )
  if (directoryError && !directoryState)
    return (
      <PageLayout>
        <Failure
          error={new ServiceError('SERVICE_ERROR', directoryError)}
          retry={() => setReloadKey((key) => key + 1)}
        />
      </PageLayout>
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

  async function revokeGrant(id: string) {
    const confirmed = await confirm({
      title: '撤销这项材料授权？',
      description: '撤销后该人员将立即失去对应材料权限。',
      details: `撤销原因：${revokeReason.trim() || '未填写'}`,
      confirmLabel: '撤销授权',
      tone: 'danger',
    })
    if (!confirmed) return
    const ok = await runAction(
      () => revokeMaterialGrant(id, revokeReason),
      '授权已撤销，历史记录保留。',
    )
    if (ok) setRevokeReason('')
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
    const existingDocument = visibleDetail.documents.find(
      (document) => document.id === uploadTargetId,
    )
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

  function updateDraft<Key extends keyof MaterialDraftInput>(
    key: Key,
    value: MaterialDraftInput[Key],
  ) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  const previewIsCurrent =
    preview?.actorId === actorId &&
    preview.materialId === selectedMaterialId &&
    Boolean(visibleEntry?.rights.includes('查看'))

  return (
    <PageLayout>
      <PageHeader
        title="来源材料"
      >
        <ToneBadge tone="neutral" className="tabular">{directory.length} 条材料</ToneBadge>
        <Button
          variant={showRegistration ? 'outline' : 'default'}
          size="sm"
          className="h-9"
          type="button"
          onClick={() => setShowRegistration((value) => !value)}
        >
          {showRegistration ? <X size={15} /> : <FilePlus2 size={15} />}
          {showRegistration ? '收起登记表' : '登记材料'}
        </Button>
      </PageHeader>

      {showRegistration && (
        <div className="flex max-h-[min(42%,480px)] shrink-0 flex-col">
          <Panel className="flex min-h-0 flex-col overflow-hidden">
            <div className="shrink-0 border-b border-border p-4">
              <SectionHeading
                title="登记来源材料"
                description="实际文件可稍后补齐；没有实际文件不能完成登记"
              />
            </div>
            <form onSubmit={(event) => void createDraft(event)} className="min-h-0 flex-1 flex flex-col">
              <ScrollArea className="flex-1" contentClassName="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
              <FormField label="材料编号" htmlFor="material-no" required>
                <Input
                  id="material-no"
                  className="h-10 text-control"
                  value={draft.materialNo}
                  maxLength={50}
                  required
                  onChange={(event) => updateDraft('materialNo', event.target.value)}
                  placeholder="例如 ZL-2026-025"
                />
              </FormField>
              <FormField label="材料名称" htmlFor="material-name" required>
                <Input
                  id="material-name"
                  className="h-10 text-control"
                  value={draft.name}
                  maxLength={200}
                  required
                  onChange={(event) => updateDraft('name', event.target.value)}
                />
              </FormField>
              <Select
                label="材料类型"
                size="standard"
                value={draft.type}
                onChange={(value) => updateDraft('type', value as MaterialType)}
                options={materialTypes.map((value) => ({ value, label: value }))}
              />
              <Select
                label="专业"
                size="standard"
                value={draft.disciplineId ?? ''}
                onChange={(value) => updateDraft('disciplineId', value || null)}
                options={[
                  { value: '', label: '项目级材料' },
                  ...disciplines.map((item) => ({ value: item.id, label: item.name })),
                ]}
              />
              <FormField label="收发日期" htmlFor="material-received-date" required>
                <DatePicker
                  id="material-received-date"
                  className="h-10 text-control"
                  value={draft.receivedDate}
                  required
                  onChange={(nextDate) => updateDraft('receivedDate', nextDate)}
                />
              </FormField>
              <Select
                label="收发方向"
                size="compact"
                value={draft.direction}
                onChange={(value) =>
                  updateDraft('direction', value as MaterialDraftInput['direction'])
                }
                options={['接收', '发出'].map((value) => ({ value, label: value }))}
              />
              <FormField label="传递方式" htmlFor="material-transfer-method" required>
                <Input
                  id="material-transfer-method"
                  className="h-10 text-control"
                  value={draft.transferMethod}
                  maxLength={100}
                  required
                  onChange={(event) => updateDraft('transferMethod', event.target.value)}
                />
              </FormField>
              <FormField label="发件人／单位" htmlFor="material-sender" required>
                <Input
                  id="material-sender"
                  className="h-10 text-control"
                  value={draft.sender}
                  maxLength={200}
                  required
                  onChange={(event) => updateDraft('sender', event.target.value)}
                />
              </FormField>
              <FormField label="收件人" htmlFor="material-receiver" required>
                <Input
                  id="material-receiver"
                  className="h-10 text-control"
                  value={draft.receiver}
                  maxLength={200}
                  required
                  onChange={(event) => updateDraft('receiver', event.target.value)}
                />
              </FormField>
              <FormField label="提供单位" htmlFor="material-provider-unit">
                <Input
                  id="material-provider-unit"
                  className="h-10 text-control"
                  value={draft.providerUnit}
                  maxLength={200}
                  onChange={(event) => updateDraft('providerUnit', event.target.value)}
                />
              </FormField>
              <FormField label="提供日期" htmlFor="material-provider-date">
                <DatePicker
                  id="material-provider-date"
                  className="h-10 text-control"
                  value={draft.providerDate}
                  onChange={(nextDate) => updateDraft('providerDate', nextDate)}
                />
              </FormField>
              <Select
                label="材料负责人"
                size="wide"
                value={draft.ownerId}
                disabled={project.leadId !== actorId}
                onChange={(value) => updateDraft('ownerId', value)}
                options={people.map((person) => ({
                  value: person.id,
                  label: `${person.name} · ${person.department}`,
                }))}
              />
              <Select
                label="默认访问范围"
                size="standard"
                value={draft.accessMode}
                onChange={(value) => updateDraft('accessMode', value as MaterialAccessMode)}
                options={[
                  { value: '指定人员', label: '指定人员' },
                  { value: '阶段成员', label: '阶段成员（查看与下载）' },
                ]}
              />
              <FormField
                label="实际文件"
                htmlFor="material-file"
                className="sm:col-span-2 xl:col-span-1"
                hint={
                  registrationFile
                    ? `已选：${registrationFile.name} · ${formatSize(registrationFile.size)}`
                    : 'PDF、图片、Office；演示上限 20 MB。可先保存草稿。'
                }
              >
                <FileInput
                  id="material-file"
                  accept={fileAccept}
                  onChange={(event) => setRegistrationFile(event.target.files?.[0] ?? null)}
                />
              </FormField>
              <FormField label="备注" htmlFor="material-note" className="sm:col-span-2">
                <Textarea
                  id="material-note"
                  rows={2}
                  maxLength={2000}
                  className="min-h-16 text-control"
                  value={draft.note}
                  onChange={(event) => updateDraft('note', event.target.value)}
                />
              </FormField>
              <div className="flex flex-col gap-3 border-t border-border pt-4 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between xl:col-span-3">
                <p className="text-supporting leading-relaxed text-muted-foreground">
                  “保存草稿”不会伪造附件；选中文件后提交会自动完成登记并进入待核对。
                </p>
                <Button type="submit" className="h-10 shrink-0" disabled={busy}>
                  {busy ? '正在保存…' : registrationFile ? '保存并完成登记' : '保存材料草稿'}
                </Button>
              </div>
              </ScrollArea>
            </form>
          </Panel>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden gap-4 max-lg:overflow-visible">
        <WorkspaceToolbar
          standalone
          search={
            <WorkspaceSearch
              id="material-search"
              label="搜索材料"
              placeholder="编号、名称或负责人"
              value={search}
              onChange={setSearch}
            />
          }
          primaryFilters={
            <Select
              label="类型"
              size="standard"
              value={typeFilter}
              onChange={(value) => setTypeFilter(value as MaterialType | '')}
              options={[
                { value: '', label: '全部类型' },
                ...materialTypes.map((value) => ({ value, label: value })),
              ]}
            />
          }
          filters={
            <>
              <Select
                label="专业"
                size="compact"
                value={disciplineFilter}
                onChange={setDisciplineFilter}
                options={[
                  { value: '', label: '全部专业' },
                  ...disciplines.map((item) => ({ value: item.id, label: item.name })),
                ]}
              />
              <Select
                label="核对状态"
                size="standard"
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
                  className="h-10 text-control"
                  value={dateFrom}
                  onChange={setDateFrom}
                />
              </FormField>
              <FormField label="收发日期止" htmlFor="material-date-to" className="w-auto">
                <DatePicker
                  id="material-date-to"
                  className="h-10 text-control"
                  value={dateTo}
                  onChange={setDateTo}
                />
              </FormField>
            </>
          }
          filterCount={[typeFilter, disciplineFilter, stateFilter, dateFrom, dateTo].filter(Boolean).length}
          onResetFilters={clearDirectoryFilters}
        />

        {directoryError && (
          <div className="shrink-0 p-3">
            <Failure
              error={new ServiceError('SERVICE_ERROR', directoryError)}
              retry={() => setReloadKey((key) => key + 1)}
            />
          </div>
        )}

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
              const stateTone = entry.restricted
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
                    !entry.restricted && stateTone ? (
                      <span
                        className={cn('inline-flex items-center gap-1 text-supporting font-medium', stateTone.text)}
                        aria-label={`核对状态：${entry.verificationState}`}
                      >
                        <span className={cn('size-1.5 rounded-full', stateTone.dot)} aria-hidden="true" />
                        {entry.verificationState}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-supporting font-medium text-muted-foreground" title="受限目录，需申请查看权限">
                        <LockKeyhole size={11} aria-hidden="true" />
                        受限
                      </span>
                    )
                  }
                  meta={`${entry.materialNo} · ${entry.type}`}
                  footer={
                    <>
                      <span className="truncate">负责人 {entry.ownerName}</span>
                      {!entry.restricted && entry.currentVersions.length ? (
                        <span className="shrink-0 tabular">{entry.currentVersions.length} 个版本</span>
                      ) : null}
                    </>
                  }
                />
              )
            })}
          </SelectionList>

          <Panel as="div" className="flex min-h-0 min-w-0 flex-col overflow-hidden">
            <ScrollArea key={selectedMaterialId ?? 'empty'} className="app-detail-view min-h-0 flex-1" contentClassName="p-4">
              {detailError && !detail && (
                <Failure
                  error={new ServiceError('SERVICE_ERROR', detailError)}
                  retry={() => setReloadKey((key) => key + 1)}
                />
              )}
              {!selectedMaterialId ? (
                <Empty title="暂无来源材料" detail="登记材料后，文件版本和核对记录会显示在这里。" />
              ) : !detail ? (
                <Loading />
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
                        () =>
                          requestMaterialAccess(selectedMaterialId, requestRights, requestReason),
                        '权限申请已提交给材料负责人。',
                      ).then((ok) => {
                        if (ok) setRequestReason('')
                      })
                    }
                    onWithdraw={(id) =>
                      void runAction(
                        () => withdrawMaterialAccess(id),
                        '申请已撤回，处理历史仍保留。',
                      )
                    }
                  />
                ) : visibleDetail && visibleEntry ? (
                  <>
                    <dl className="grid gap-3 rounded-xl bg-surface-secondary p-4 sm:grid-cols-2">
                      <KeyValue label="收发日期／方向">
                        {visibleDetail.material!.receivedDate} · {visibleDetail.material!.direction}
                      </KeyValue>
                      <KeyValue label="专业">
                        {disciplines.find(
                          (item) => item.id === visibleDetail.material!.disciplineId,
                        )?.name ?? '项目级'}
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

                    <section className="space-y-3 border-t border-border pt-4">
                      <SectionHeading
                        level={3}
                        title="文件及版本"
                      />
                      {visibleDetail.documents.length ? (
                        <div className="space-y-5">
                          {visibleDetail.documents.map((document) => {
                            return (
                              <section key={document.id} className="space-y-2">
                                <div className="flex flex-wrap items-center gap-2 px-1">
                                  <FileText size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                                  <strong className="min-w-0 truncate text-control font-semibold text-foreground">
                                    {document.name}
                                  </strong>
                                  <ToneBadge tone="neutral" className="ml-auto shrink-0">
                                    {document.versions.length} 个版本
                                  </ToneBadge>
                                </div>
                                <div className="overflow-hidden rounded-xl bg-surface-secondary/65">
                                  {document.versions
                                    .slice()
                                    .sort((a, b) => b.number - a.number)
                                    .map((version, index) => {
                                      const current = version.id === document.currentVersionId
                                      return (
                                        <div key={version.id}>
                                          {index > 0 ? <ItemSeparator /> : null}
                                          <Item
                                            className={cn('rounded-none px-4 py-3', current && 'bg-accent/35')}
                                            aria-label={`版本 V${version.number}${current ? '，当前版本' : ''}`}
                                          >
                                            <ItemMedia
                                              variant="icon"
                                              className={cn(
                                                'font-mono text-supporting font-semibold tabular',
                                                current && 'border-primary/20 bg-accent text-accent-foreground',
                                              )}
                                            >
                                              V{version.number}
                                            </ItemMedia>
                                            <ItemContent className="min-w-0 gap-1">
                                              <ItemTitle className="min-w-0 flex-wrap font-medium">
                                                <span className="min-w-0 wrap-anywhere">{version.filename}</span>
                                                {current ? <ToneBadge tone="brand">当前版本</ToneBadge> : null}
                                              </ItemTitle>
                                              <ItemDescription>{version.changeNote}</ItemDescription>
                                              <span className="text-supporting tabular text-muted-foreground">
                                                {new Date(version.uploadedAt).toLocaleString('zh-CN', {
                                                  timeZone: 'Asia/Shanghai',
                                                })}{' '}
                                                · {people.find((person) => person.id === version.uploadedBy)?.name ?? '未知人员'} · {formatSize(version.size)}
                                              </span>
                                            </ItemContent>
                                            <ItemActions className="max-sm:w-full max-sm:justify-end max-sm:pt-2 sm:ml-auto">
                                              <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-8 px-2"
                                                type="button"
                                                disabled={!version.hasContent}
                                                onClick={() =>
                                                  openPreview(
                                                    document.id,
                                                    version.id,
                                                    version.filename,
                                                    version.mediaType,
                                                  )
                                                }
                                              >
                                                预览
                                              </Button>
                                              {visibleEntry.rights.includes('下载') && (
                                                <Button
                                                  variant="ghost"
                                                  size="sm"
                                                  className="h-8 px-2"
                                                  type="button"
                                                  disabled={!version.hasContent}
                                                  onClick={() =>
                                                    downloadVersion(
                                                      document.id,
                                                      version.id,
                                                      version.filename,
                                                    )
                                                  }
                                                >
                                                  下载
                                                </Button>
                                              )}
                                            </ItemActions>
                                          </Item>
                                        </div>
                                      )
                                    })}
                                </div>
                              </section>
                            )
                          })}
                        </div>
                      ) : (
                        <Empty
                          title="尚无文件"
                          detail="选中一个实际文件后可新增独立文件。"
                          className="min-h-[180px]"
                        />
                      )}

                      {previewIsCurrent && preview && (
                        <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-control font-semibold text-foreground">
                              预览：{preview.filename}
                            </h3>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 text-muted-foreground"
                              type="button"
                              onClick={() => setPreview(null)}
                            >
                              关闭预览
                            </Button>
                          </div>
                          {preview.mediaType === 'application/pdf' ? (
                            <iframe
                              title={`文件预览：${preview.filename}`}
                              src={preview.url}
                              className="h-[360px] w-full rounded-md border border-border bg-card"
                            />
                          ) : preview.mediaType.startsWith('image/') ? (
                            <img
                              src={preview.url}
                              alt={preview.filename}
                              className="max-h-[360px] w-auto rounded-md border border-border"
                            />
                          ) : (
                            <p className="text-supporting leading-relaxed text-muted-foreground">
                              此格式在浏览器中不支持内嵌预览，可使用“下载”保存到本机。
                            </p>
                          )}
                        </div>
                      )}

                      {canUpload && (
                        <form
                          className="space-y-3 rounded-lg border border-border bg-muted/20 p-3"
                          onSubmit={(event) => void uploadToMaterial(event)}
                        >
                          <SectionHeading
                            level={3}
                            title="新增文件或换版"
                          />
                          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] xl:items-end">
                            <Select
                              label="目标文件"
                              size="wide"
                              value={uploadTargetId}
                              onChange={setUploadTargetId}
                              options={[
                                { value: '', label: '新增独立文件' },
                                ...visibleDetail.documents.map((document) => ({
                                  value: document.id,
                                  label: document.name,
                                })),
                              ]}
                            />
                            <FormField label="选择实际文件" htmlFor="material-upload-file" required>
                              <FileInput
                                key={uploadInputVersion}
                                id="material-upload-file"
                                accept={fileAccept}
                                required
                                onChange={(event) =>
                                  setUploadFile(event.target.files?.[0] ?? null)
                                }
                              />
                            </FormField>
                            <FormField label="上传／换版说明" htmlFor="material-change-note" required>
                              <Input
                                id="material-change-note"
                                className="h-10 text-control"
                                required
                                maxLength={500}
                                value={changeNote}
                                onChange={(event) => setChangeNote(event.target.value)}
                              />
                            </FormField>
                            <Button
                              type="submit"
                              className="h-10"
                              disabled={busy || !uploadFile}
                            >
                              <Upload size={14} />
                              {busy ? '正在上传…' : '保存文件版本'}
                            </Button>
                          </div>
                          {visibleDetail.material!.verificationState === '草稿' && (
                            <Button
                              variant="outline"
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(
                                  () => completeMaterialRegistration(selectedMaterialId),
                                  '材料登记完成，已提交核对。',
                                )
                              }
                            >
                              完成登记并提交核对
                            </Button>
                          )}
                          <p className="text-supporting leading-relaxed text-muted-foreground">
                            文件只保存在当前浏览器演示会话，刷新或关闭页面后不保证保留；未接入服务器存储、病毒检测或真实下载鉴权。
                          </p>
                        </form>
                      )}
                    </section>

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
                      decisionNote={decisionNote}
                      setDecisionNote={setDecisionNote}
                      revokeReason={revokeReason}
                      setRevokeReason={setRevokeReason}
                      busy={busy}
                      onDecide={(id, decision) =>
                        void runAction(
                          () => decideMaterialAccess(id, decision, decisionNote),
                          decision === '同意' ? '授权已生效。' : '申请已驳回，历史记录保留。',
                        ).then((ok) => {
                          if (ok) setDecisionNote('')
                        })
                      }
                      onWithdraw={(id) =>
                        void runAction(() => withdrawMaterialAccess(id), '申请已撤回。')
                      }
                      onRevoke={(id) => void revokeGrant(id)}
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

    </PageLayout>
  )
}

function RestrictedMaterial({
  actorId,
  rights,
  setRights,
  reason,
  setReason,
  requests,
  busy,
  onSubmit,
  onWithdraw,
}: {
  actorId: string
  rights: MaterialRight[]
  setRights: (value: MaterialRight[]) => void
  reason: string
  setReason: (value: string) => void
  requests: MaterialDetailResult['requests']
  busy: boolean
  onSubmit: () => void
  onWithdraw: (id: string) => void
}) {
  function toggle(right: MaterialRight, checked: boolean) {
    setRights(checked ? [...new Set([...rights, right])] : rights.filter((item) => item !== right))
  }
  return (
    <div className="space-y-4 rounded-xl border border-warning/25 bg-warning-soft/50 p-4">
      <p className="flex items-start gap-2 text-control leading-relaxed text-warning">
        <LockKeyhole size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        当前身份没有材料查看权。目录仅显示编号、名称、类型和负责人；文件名、内容与备注不会返回。
      </p>
      <fieldset className="grid gap-2">
        <legend className="text-supporting font-medium tracking-wide text-muted-foreground">
          申请所需权限
        </legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {materialRights.map((right) => (
            <div key={right} className="flex items-center gap-2">
              <Checkbox
                id={`material-right-${right}`}
                checked={rights.includes(right)}
                onCheckedChange={(checked) => toggle(right, checked === true)}
              />
              <Label
                htmlFor={`material-right-${right}`}
                className="text-control font-normal text-foreground"
              >
                {right}
                {right === '下载' || right === '上传版本' ? '（同时申请查看）' : ''}
              </Label>
            </div>
          ))}
        </div>
      </fieldset>
      <FormField label="用途说明" htmlFor="material-access-reason" required>
        <Textarea
          id="material-access-reason"
          rows={3}
          maxLength={1000}
          className="min-h-20 text-control"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="说明项目工作需要和使用范围"
        />
      </FormField>
      <Button
        type="button"
        className="h-10"
        disabled={busy || !reason.trim() || rights.length === 0}
        onClick={onSubmit}
      >
        提交权限申请
      </Button>
      {requests.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-control font-semibold text-foreground">我的权限申请</h3>
          {requests.map((request) => (
            <div
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card p-3"
              key={request.id}
            >
              <div className="min-w-0 space-y-1">
                <Status value={request.status} />
                <small className="block text-supporting text-muted-foreground">
                  {request.rights.join('、')} ·{' '}
                  {new Date(request.createdAt).toLocaleString('zh-CN', {
                    timeZone: 'Asia/Shanghai',
                  })}
                </small>
                <p className="text-control leading-relaxed text-foreground">{request.reason}</p>
                {request.decisionNote && (
                  <small className="block text-supporting text-muted-foreground">
                    处理意见：{request.decisionNote}
                  </small>
                )}
              </div>
              {request.status === '待审批' && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 text-muted-foreground"
                  type="button"
                  disabled={busy}
                  onClick={() => onWithdraw(request.id)}
                >
                  撤回
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      <small className="block text-supporting leading-relaxed text-muted-foreground">
        申请由材料负责人处理；负责人不能审批本人申请。当前为前端演示状态。
      </small>
      <span className="sr-only">当前用户 {actorId}</span>
    </div>
  )
}

function VerificationForm({
  actorId,
  people,
  value,
  setValue,
  result,
  setResult,
  disposition,
  setDisposition,
  selectedPeople,
  setSelectedPeople,
  busy,
  onSubmit,
}: {
  actorId: string
  people: { id: string; name: string; department: string }[]
  value: string
  setValue: (value: string) => void
  result: '合格' | '不合格'
  setResult: (value: '合格' | '不合格') => void
  disposition: '退回' | '待补充' | '其他'
  setDisposition: (value: '退回' | '待补充' | '其他') => void
  selectedPeople: string[]
  setSelectedPeople: (value: string[]) => void
  busy: boolean
  onSubmit: () => void
}) {
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <SectionHeading
        level={3}
        title="提交材料验证"
      />
      <FormField label="验证内容／问题" htmlFor="material-verification-content" required>
        <Textarea
          id="material-verification-content"
          rows={3}
          maxLength={10000}
          className="min-h-20 text-control"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="记录核对范围、发现的问题或合格结论"
        />
      </FormField>
      <div className="flex flex-wrap items-end gap-2">
        <Select
          label="验证结论"
          size="compact"
          value={result}
          onChange={(next) => setResult(next as '合格' | '不合格')}
          options={['合格', '不合格'].map((option) => ({ value: option, label: option }))}
        />
        {result === '不合格' && (
          <Select
            label="处理方式"
            size="standard"
            value={disposition}
            onChange={(next) => setDisposition(next as '退回' | '待补充' | '其他')}
            options={['退回', '待补充', '其他'].map((option) => ({
              value: option,
              label: option,
            }))}
          />
        )}
        <Button
          type="button"
          className="h-10"
          disabled={busy || !value.trim() || selectedPeople.length === 0}
          onClick={onSubmit}
        >
          保存验证记录
        </Button>
      </div>
      <fieldset className="grid gap-2">
        <legend className="text-supporting font-medium tracking-wide text-muted-foreground">
          参加验证人员
          <span className="text-danger" aria-hidden="true">
            {' '}
            *
          </span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {people.map((person) => (
            <div key={person.id} className="flex items-center gap-2">
              <Checkbox
                id={`verification-person-${person.id}`}
                checked={selectedPeople.includes(person.id)}
                onCheckedChange={(checked) =>
                  setSelectedPeople(
                    checked === true
                      ? [...selectedPeople, person.id]
                      : selectedPeople.filter((id) => id !== person.id),
                  )
                }
              />
              <Label
                htmlFor={`verification-person-${person.id}`}
                className="text-control font-normal text-foreground"
              >
                {person.name} · {person.department}
              </Label>
            </div>
          ))}
        </div>
      </fieldset>
      <small className="block text-supporting leading-relaxed text-muted-foreground">
        当前模拟验证人为 {people.find((person) => person.id === actorId)?.name ?? '当前身份'}
        ；正式岗位、签名及签署证据待业务配置。
      </small>
    </section>
  )
}

function VerificationHistory({
  detail,
  people,
}: {
  detail: MaterialDetailResult
  people: { id: string; name: string }[]
}) {
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <SectionHeading
        level={3}
        title="验证历史"
      />
      <ol className="space-y-2">
        {detail.verifications.map((verification) => (
          <li className="rounded-lg border border-border bg-card p-3" key={verification.id}>
            <div className="flex flex-wrap items-center gap-2">
              <Status value={verification.result} />
              <span className="text-supporting text-muted-foreground">
                {people.find((person) => person.id === verification.verifierId)?.name ?? '未知人员'} ·{' '}
                {new Date(verification.createdAt).toLocaleString('zh-CN', {
                  timeZone: 'Asia/Shanghai',
                })}
              </span>
            </div>
            <p className="mt-1.5 text-control leading-relaxed text-foreground">
              {verification.content}
            </p>
            <small className="mt-1 block text-supporting leading-relaxed text-muted-foreground">
              处理方式：{verification.disposition} · 版本：
              {verification.documentVersionIds
                .map(
                  (id) =>
                    `V${
                      detail.documents
                        .flatMap((doc) => doc.versions)
                        .find((version) => version.id === id)?.number ?? '?'
                    }`,
                )
                .join('、')}
            </small>
            {verification.supersedesId && (
              <small className="mt-0.5 block text-supporting text-muted-foreground">
                复验记录，承接上一条验证记录
              </small>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

function AccessRecords({
  detail,
  actorId,
  people,
  decisionNote,
  setDecisionNote,
  revokeReason,
  setRevokeReason,
  busy,
  onDecide,
  onWithdraw,
  onRevoke,
}: {
  detail: MaterialDetailResult
  actorId: string
  people: { id: string; name: string }[]
  decisionNote: string
  setDecisionNote: (value: string) => void
  revokeReason: string
  setRevokeReason: (value: string) => void
  busy: boolean
  onDecide: (id: string, decision: '同意' | '驳回') => void
  onWithdraw: (id: string) => void
  onRevoke: (id: string) => void
}) {
  const isOwner = detail.material?.ownerId === actorId
  if (!detail.requests.length && !detail.grants.length) return null
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <SectionHeading
        level={3}
        title={isOwner ? '权限申请与授权' : '我的权限记录'}
      />
      {detail.requests.map((request) => (
        <div className="rounded-lg border border-border bg-card p-3" key={request.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Status value={request.status} />
                <strong className="text-control font-semibold text-foreground">
                  {people.find((person) => person.id === request.applicantId)?.name ?? '未知人员'}
                </strong>
                <span className="text-supporting text-muted-foreground">
                  {request.rights.join('、')}
                </span>
              </div>
              <small className="block text-supporting leading-relaxed text-muted-foreground">
                {new Date(request.createdAt).toLocaleString('zh-CN', {
                  timeZone: 'Asia/Shanghai',
                })}{' '}
                · 用途：{request.reason}
              </small>
              {request.decisionNote && (
                <p className="text-supporting leading-relaxed text-muted-foreground">
                  处理意见：{request.decisionNote}
                </p>
              )}
            </div>
            {isOwner && request.status === '待审批' && request.applicantId !== actorId && (
              <div className="flex flex-wrap items-end gap-2">
                <Input
                  className="h-9 w-[180px] text-control"
                  aria-label="权限审批意见"
                  value={decisionNote}
                  onChange={(event) => setDecisionNote(event.target.value)}
                  placeholder="驳回时必填"
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9"
                  type="button"
                  disabled={busy || !decisionNote.trim()}
                  onClick={() => onDecide(request.id, '驳回')}
                >
                  驳回
                </Button>
                <Button
                  size="sm"
                  className="h-9"
                  type="button"
                  disabled={busy}
                  onClick={() => onDecide(request.id, '同意')}
                >
                  同意
                </Button>
              </div>
            )}
            {!isOwner && request.applicantId === actorId && request.status === '待审批' && (
              <Button
                variant="ghost"
                size="sm"
                className="h-9 text-muted-foreground"
                type="button"
                disabled={busy}
                onClick={() => onWithdraw(request.id)}
              >
                撤回
              </Button>
            )}
          </div>
        </div>
      ))}
      {detail.grants.map((grant) => (
        <div
          className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card p-3"
          key={grant.id}
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-control font-semibold text-foreground">
                {people.find((person) => person.id === grant.personId)?.name ?? '未知人员'}
              </strong>
              <span className="text-supporting text-muted-foreground">{grant.rights.join('、')}</span>
            </div>
            <small className="block text-supporting text-muted-foreground">
              有效期至{' '}
              {new Date(grant.grantEnd).toLocaleDateString('zh-CN', {
                timeZone: 'Asia/Shanghai',
              })}
              {grant.revokedAt ? ` · 已撤销：${grant.revokeReason ?? ''}` : ''}
            </small>
          </div>
          {isOwner && !grant.revokedAt && (
            <div className="flex flex-wrap items-end gap-2">
              <Input
                className="h-9 w-[160px] text-control"
                aria-label={`${people.find((person) => person.id === grant.personId)?.name ?? '人员'}授权撤销原因`}
                value={revokeReason}
                onChange={(event) => setRevokeReason(event.target.value)}
                placeholder="撤销原因"
              />
              <Button
                variant="ghost"
                size="sm"
                className="h-9 text-danger hover:bg-danger-soft hover:text-danger"
                type="button"
                disabled={busy || !revokeReason.trim()}
                onClick={() => onRevoke(grant.id)}
              >
                撤销授权
              </Button>
            </div>
          )}
        </div>
      ))}
    </section>
  )
}

export function Materials() {
  const { projectId = '', stageId = '' } = useParams()
  return <MaterialWorkspace key={`${projectId}:${stageId}`} projectId={projectId} stageId={stageId} />
}
