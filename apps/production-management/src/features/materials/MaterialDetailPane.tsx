import type { FormEvent } from 'react'
import { ScrollArea, Skeleton } from '@swhi/system-ui'
import { Empty, Failure, KeyValue, SectionHeading, Status } from '@swhi/system-ui/patterns'
import type { MaterialDetailResult, MaterialDirectoryEntry } from '@/services/materials'
import { ServiceError } from '@/services/production'
import type { Discipline, MaterialRight, Person } from '@/types/domain'
import { AccessRecords, RestrictedMaterial } from './MaterialAccessSection'
import { MaterialDocumentsSection } from './MaterialDocumentsSection'
import { VerificationForm, VerificationHistory } from './MaterialVerificationSection'
import { readable, type MaterialPreviewState } from './shared'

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

export function MaterialDetailPane({
  selectedMaterialId,
  detail,
  detailError,
  visibleDetail,
  visibleEntry,
  actorId,
  actorIsOwner,
  canUpload,
  people,
  disciplines,
  busy,
  preview,
  previewIsCurrent,
  onClosePreview,
  onOpenPreview,
  onDownloadVersion,
  uploadTargetId,
  setUploadTargetId,
  uploadFile,
  setUploadFile,
  uploadInputVersion,
  changeNote,
  setChangeNote,
  onUpload,
  onCompleteRegistration,
  requestRights,
  setRequestRights,
  requestReason,
  setRequestReason,
  onRequestAccess,
  onWithdrawAccess,
  onDecideAccess,
  onRevokeGrant,
  verificationContent,
  setVerificationContent,
  verificationResult,
  setVerificationResult,
  verificationDisposition,
  setVerificationDisposition,
  verificationPeople,
  setVerificationPeople,
  onVerify,
  onRetry,
}: {
  selectedMaterialId: string
  detail: MaterialDetailResult | null
  detailError: string
  visibleDetail: MaterialDetailResult | null
  visibleEntry: (MaterialDirectoryEntry & { restricted: false }) | null
  actorId: string
  actorIsOwner: boolean
  canUpload: boolean
  people: Person[]
  disciplines: Discipline[]
  busy: boolean
  preview: MaterialPreviewState | null
  previewIsCurrent: boolean
  onClosePreview: () => void
  onOpenPreview: (docId: string, verId: string, filename: string, mediaType: string) => void
  onDownloadVersion: (docId: string, verId: string, filename: string) => void
  uploadTargetId: string
  setUploadTargetId: (id: string) => void
  uploadFile: File | null
  setUploadFile: (f: File | null) => void
  uploadInputVersion: number
  changeNote: string
  setChangeNote: (val: string) => void
  onUpload: (event: FormEvent) => void
  onCompleteRegistration: () => void
  requestRights: MaterialRight[]
  setRequestRights: (rights: MaterialRight[]) => void
  requestReason: string
  setRequestReason: (reason: string) => void
  onRequestAccess: () => void
  onWithdrawAccess: (id: string) => void
  onDecideAccess: (id: string, decision: '同意' | '驳回', note: string) => Promise<boolean>
  onRevokeGrant: (id: string, reason: string) => Promise<boolean>
  verificationContent: string
  setVerificationContent: (val: string) => void
  verificationResult: '合格' | '不合格'
  setVerificationResult: (val: '合格' | '不合格') => void
  verificationDisposition: '退回' | '待补充' | '其他'
  setVerificationDisposition: (val: '退回' | '待补充' | '其他') => void
  verificationPeople: string[]
  setVerificationPeople: (ids: string[]) => void
  onVerify: () => void
  onRetry: () => void
}) {
  return (
    <ScrollArea
      key={selectedMaterialId ?? 'empty'}
      className="app-detail-view min-h-0 flex-1 bg-card"
      contentClassName="p-4"
    >
      {detailError && !detail && (
        <Failure error={new ServiceError('SERVICE_ERROR', detailError)} retry={onRetry} />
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
              onSubmit={onRequestAccess}
              onWithdraw={onWithdrawAccess}
            />
          ) : visibleDetail && visibleEntry ? (
            <>
              <dl className="grid gap-3 rounded-xl bg-surface-secondary p-4 sm:grid-cols-2">
                <KeyValue label="收发日期／方向">
                  {visibleDetail.material!.receivedDate} · {visibleDetail.material!.direction}
                </KeyValue>
                <KeyValue label="专业">
                  {disciplines.find((item) => item.id === visibleDetail.material!.disciplineId)
                    ?.name ?? '项目级'}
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
                onClosePreview={onClosePreview}
                onOpenPreview={onOpenPreview}
                onDownloadVersion={onDownloadVersion}
                uploadTargetId={uploadTargetId}
                setUploadTargetId={setUploadTargetId}
                uploadFile={uploadFile}
                setUploadFile={setUploadFile}
                uploadInputVersion={uploadInputVersion}
                changeNote={changeNote}
                setChangeNote={setChangeNote}
                onUpload={onUpload}
                onCompleteRegistration={onCompleteRegistration}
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
                  onSubmit={onVerify}
                />
              )}

              <AccessRecords
                detail={visibleDetail}
                actorId={actorId}
                people={people}
                busy={busy}
                onDecide={onDecideAccess}
                onWithdraw={onWithdrawAccess}
                onRevoke={onRevokeGrant}
              />

              {visibleDetail.verifications.length > 0 && (
                <VerificationHistory detail={visibleDetail} people={people} />
              )}
            </>
          ) : null}
        </div>
      )}
    </ScrollArea>
  )
}
