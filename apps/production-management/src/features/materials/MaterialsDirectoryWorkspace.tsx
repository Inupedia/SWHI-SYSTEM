import { FilePlus2, FileText, Files, Folder, LockKeyhole, X } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  PageHeader,
  SegmentedControl,
  ToneBadge,
  cn,
} from '@swhi/system-ui'
import {
  Empty,
  Failure,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
} from '@swhi/system-ui/patterns'
import { WorkspaceSkeleton } from '@/app/DataGate'
import { ServiceError } from '@/services/production'
import { MaterialDetailPane } from './MaterialDetailPane'
import { MaterialRegistrationPanel } from './MaterialRegistrationPanel'
import { MaterialsDirectoryToolbar } from './MaterialsDirectoryToolbar'
import { MaterialsOverviewPanel, NewMaterialFolderDialog } from './MaterialsOverviewPanel'
import { useMaterialsWorkspace } from './useMaterialsWorkspace'

export function PreviewMaterialsWorkspace({
  projectId,
  stageId,
}: {
  projectId: string
  stageId: string
}) {
  const vm = useMaterialsWorkspace(projectId, stageId)

  if (!vm.project || !vm.stage) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="项目或阶段不可用" detail="请从有权限的项目空间重新进入来源材料。" />
      </AppPage>
    )
  }
  if (vm.setupError && !vm.setupData) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="来源材料暂不可用"
          detail={vm.setupError.message}
          action={
            <Button size="sm" variant="outline" onClick={() => void vm.load()}>
              重试
            </Button>
          }
        />
        <Failure error={vm.setupError} retry={() => void vm.load()} />
      </AppPage>
    )
  }
  if (!vm.setupData) {
    return (
      <AppPage layout="viewport">
        <WorkspaceSkeleton label="正在加载来源材料" testId="materials-loading-skeleton" />
      </AppPage>
    )
  }
  if (vm.directoryError && !vm.directoryState) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="材料目录加载失败"
          detail={vm.directoryError}
          action={
            <Button size="sm" variant="outline" onClick={() => vm.setReloadKey((key) => key + 1)}>
              重试
            </Button>
          }
        />
        <Failure
          error={new ServiceError('SERVICE_ERROR', vm.directoryError)}
          retry={() => vm.setReloadKey((key) => key + 1)}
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
            {vm.viewMode === 'directory'
              ? `${vm.directory.length} 条来源材料`
              : `${vm.aggregatedItems.length} 条引用资料`}
          </ToneBadge>
        }
        actions={
          <>
            <SegmentedControl
              ariaLabel="资料视图"
              value={vm.viewMode}
              onValueChange={(value) => {
                if (value === 'directory' || value === 'overview') vm.setViewMode(value)
              }}
              options={[
                {
                  value: 'directory',
                  label: '来源材料目录',
                  icon: <Folder size={14} aria-hidden="true" />,
                },
                {
                  value: 'overview',
                  label: '资料总览',
                  icon: <Files size={14} aria-hidden="true" />,
                },
              ]}
            />
            {vm.viewMode === 'directory' ? (
              <>
                <NewMaterialFolderDialog
                  open={vm.folderDialogOpen}
                  onOpenChange={vm.setFolderDialogOpen}
                  category={vm.newFolderCategory}
                  setCategory={vm.setNewFolderCategory}
                  name={vm.newFolderName}
                  setName={vm.setNewFolderName}
                  onSave={vm.saveNewFolder}
                />
                <Button
                  variant={vm.showRegistration ? 'outline' : 'default'}
                  type="button"
                  onClick={() => vm.setShowRegistration((value) => !value)}
                >
                  {vm.showRegistration ? <X size={15} /> : <FilePlus2 size={15} />}
                  {vm.showRegistration ? '收起登记表' : '登记材料'}
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {vm.viewMode === 'directory' && vm.showRegistration && (
        <MaterialRegistrationPanel
          draft={vm.draft}
          folders={vm.folders}
          registrationFile={vm.registrationFile}
          setRegistrationFile={vm.setRegistrationFile}
          disciplines={vm.disciplines}
          people={vm.people}
          isProjectLead={vm.project.leadId === vm.actorId}
          busy={vm.busy}
          updateDraft={vm.updateDraft}
          onSubmit={(event) => void vm.createDraft(event)}
        />
      )}

      {vm.viewMode === 'overview' ? (
        <MaterialsOverviewPanel
          items={vm.filteredOverview}
          disciplines={vm.disciplines}
          search={vm.search}
          setSearch={vm.setSearch}
          overviewModuleFilter={vm.overviewModuleFilter}
          setOverviewModuleFilter={vm.setOverviewModuleFilter}
          usageFilter={vm.usageFilter}
          setUsageFilter={vm.setUsageFilter}
          formatFilter={vm.formatFilter}
          setFormatFilter={vm.setFormatFilter}
          setDisciplineFilter={vm.setDisciplineFilter}
          overviewFilterCount={vm.overviewFilterCount}
        />
      ) : (
        <ContentSurface variant="card" className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <MaterialsDirectoryToolbar
            directory={vm.directory}
            folders={vm.folders}
            disciplines={vm.disciplines}
            selectedCategory={vm.selectedCategory}
            setSelectedCategory={vm.setSelectedCategory}
            selectedFolderId={vm.selectedFolderId}
            setSelectedFolderId={vm.setSelectedFolderId}
            search={vm.search}
            setSearch={vm.setSearch}
            usageFilter={vm.usageFilter}
            setUsageFilter={vm.setUsageFilter}
            formatFilter={vm.formatFilter}
            setFormatFilter={vm.setFormatFilter}
            typeFilter={vm.typeFilter}
            setTypeFilter={vm.setTypeFilter}
            disciplineFilter={vm.disciplineFilter}
            setDisciplineFilter={vm.setDisciplineFilter}
            stateFilter={vm.stateFilter}
            setStateFilter={vm.setStateFilter}
            dateFrom={vm.dateFrom}
            setDateFrom={vm.setDateFrom}
            dateTo={vm.dateTo}
            setDateTo={vm.setDateTo}
            directoryAdvancedFilterCount={vm.directoryAdvancedFilterCount}
            onClearDirectoryFilters={vm.clearDirectoryFilters}
          />

          {vm.directoryError ? (
            <Failure
              error={new ServiceError('SERVICE_ERROR', vm.directoryError)}
              retry={() => vm.setReloadKey((key) => key + 1)}
            />
          ) : null}

          <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[300px_minmax(0,1fr)]">
            <SelectionList
              title="材料目录"
              count={
                vm.filteredDirectory.length === vm.directory.length
                  ? `${vm.directory.length} 项`
                  : `${vm.filteredDirectory.length} / ${vm.directory.length} 项`
              }
              icon={<Files size={14} aria-hidden="true" />}
              ariaLabel="来源材料清单"
              className="rounded-none border-0 border-b border-border lg:border-b-0 lg:border-r"
              empty={
                vm.filteredDirectory.length ? undefined : (
                  <SelectionListEmpty
                    title="没有匹配的材料"
                    detail={
                      vm.filtersActive ? '调整搜索或筛选条件后再试。' : '登记材料后会显示在这里。'
                    }
                    action={
                      vm.filtersActive ? (
                        <Button variant="outline" size="sm" onClick={vm.clearFilters}>
                          清除筛选
                        </Button>
                      ) : undefined
                    }
                  />
                )
              }
            >
              {vm.filteredDirectory.map((entry) => {
                const selected = vm.selectedMaterialId === entry.id
                const stateTone =
                  entry.restricted === true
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
                    onClick={() => vm.selectMaterial(entry.id)}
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
                          className={cn(
                            'inline-flex items-center gap-1 text-supporting font-medium',
                            stateTone.text,
                          )}
                          aria-label={`核对状态：${entry.verificationState}`}
                        >
                          <span className={cn('size-1.5 rounded-full', stateTone.dot)} aria-hidden="true" />
                          {entry.verificationState}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-supporting font-medium text-muted-foreground">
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
                          <span className="shrink-0 tabular">
                            {entry.currentVersions.length} 个版本
                          </span>
                        ) : null}
                      </>
                    }
                  />
                )
              })}
            </SelectionList>

            <MaterialDetailPane
              selectedMaterialId={vm.selectedMaterialId}
              detail={vm.detail}
              detailError={vm.detailError}
              visibleDetail={vm.visibleDetail}
              visibleEntry={vm.visibleEntry}
              actorId={vm.actorId}
              actorIsOwner={vm.actorIsOwner}
              canUpload={vm.canUpload}
              people={vm.people}
              disciplines={vm.disciplines}
              busy={vm.busy}
              preview={vm.preview}
              previewIsCurrent={vm.previewIsCurrent}
              onClosePreview={() => vm.setPreview(null)}
              onOpenPreview={vm.openPreview}
              onDownloadVersion={vm.downloadVersion}
              uploadTargetId={vm.uploadTargetId}
              setUploadTargetId={vm.setUploadTargetId}
              uploadFile={vm.uploadFile}
              setUploadFile={vm.setUploadFile}
              uploadInputVersion={vm.uploadInputVersion}
              changeNote={vm.changeNote}
              setChangeNote={vm.setChangeNote}
              onUpload={(event) => void vm.uploadToMaterial(event)}
              onCompleteRegistration={() =>
                void vm.runAction(
                  () => vm.completeMaterialRegistration(vm.selectedMaterialId),
                  '材料登记完成，已提交核对。',
                )
              }
              requestRights={vm.requestRights}
              setRequestRights={vm.setRequestRights}
              requestReason={vm.requestReason}
              setRequestReason={vm.setRequestReason}
              onRequestAccess={() =>
                void vm
                  .runAction(
                    () =>
                      vm.requestMaterialAccess(
                        vm.selectedMaterialId,
                        vm.requestRights,
                        vm.requestReason,
                      ),
                    '权限申请已提交给材料负责人。',
                  )
                  .then((ok) => {
                    if (ok) vm.setRequestReason('')
                  })
              }
              onWithdrawAccess={(id) =>
                void vm.runAction(() => vm.withdrawMaterialAccess(id), '申请已撤回，处理历史仍保留。')
              }
              onDecideAccess={(id, decision, note) =>
                vm.runAction(
                  () => vm.decideMaterialAccess(id, decision, note),
                  decision === '同意' ? '授权已生效。' : '申请已驳回，历史记录保留。',
                )
              }
              onRevokeGrant={(id, reason) => vm.revokeGrant(id, reason)}
              verificationContent={vm.verificationContent}
              setVerificationContent={vm.setVerificationContent}
              verificationResult={vm.verificationResult}
              setVerificationResult={vm.setVerificationResult}
              verificationDisposition={vm.verificationDisposition}
              setVerificationDisposition={vm.setVerificationDisposition}
              verificationPeople={vm.verificationPeople}
              setVerificationPeople={vm.setVerificationPeople}
              onVerify={() =>
                void vm
                  .runAction(
                    () =>
                      vm.verifyMaterial(vm.selectedMaterialId, {
                        result: vm.verificationResult,
                        disposition: vm.verificationDisposition,
                        content: vm.verificationContent,
                        peopleIds: vm.verificationPeople,
                      }),
                    '验证记录已追加；新的文件版本须重新核对。',
                  )
                  .then((ok) => {
                    if (ok) vm.setVerificationContent('')
                  })
              }
              onRetry={() => vm.setReloadKey((key) => key + 1)}
            />
          </div>
        </ContentSurface>
      )}
    </AppPage>
  )
}
