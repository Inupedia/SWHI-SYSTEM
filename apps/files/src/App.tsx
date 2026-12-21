import React from 'react';
import {
  AppPage,
  AppShell,
  Button,
  ContentSurface,
  DropOverlay,
  FeedbackModal,
  FloatingActionBar,
  PageBody,
  PageHeader,
  PageToolbar,
  SearchInput,
  SegmentedControl,
  SelectControl,
  SideInspectorPanel,
  StageTransition,
  ToneBadge,
  ToolbarGroup,
  cn,
} from '@swhi/system-ui';
import { Empty } from '@swhi/system-ui/patterns';
import {
  Columns,
  FolderOpen,
  HardDrive,
  Info,
  LayoutGrid,
  List,
  RefreshCw,
  Upload,
} from '@swhi/system-ui/icons';
import {
  getFileVersionContentUrl,
  updateFolderShortcut,
  type FileVersion,
} from './api';
import {
  triggerDirectDownload,
  useFilesWorkspace,
  type FilesSortOrder,
  type FilesViewMode as ViewMode,
} from './app/useFilesWorkspace';
import { FilesLoadingSkeleton } from './features/browser/FilesLoadingSkeleton';
import { NodesBrowser } from './features/browser/NodesBrowser';
import { FileContextMenu } from './features/file-operations/FileContextMenu';
import { FileInspector } from './features/inspector/FileInspector';
import { buildPreviewTargetFromVersion } from './features/intents/files-intent';
import { FilesPickerBanner, FilesPickerFooter } from './features/intents/FilesPickerBar';
import { LocalLocationsView } from './features/local-files/LocalLocationsView';
import { FilesBreadcrumb } from './features/navigator/FilesBreadcrumb';
import { FilesSidebar } from './features/navigator/FilesSidebar';
import { personalRoot, smartViewLabels } from './features/navigator/useFilesNavigation';
import { readDroppedUploads } from './features/transfers/directoryUploads';
import { FilesHeaderActions } from './features/workspace/FilesHeaderActions';
import { FilesModalsHost } from './features/workspace/FilesModalsHost';
import { FilesPreviewHost } from './features/workspace/FilesPreviewHost';
import { FilesReferenceStage } from './features/workspace/FilesReferenceStage';
import { FilesSelectionActions } from './features/workspace/FilesSelectionActions';

export const App: React.FC = () => {
  const ws = useFilesWorkspace();

  if (ws.authState === 'connecting') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-canvas text-foreground">
        <RefreshCw className="h-5 w-5 animate-spin text-primary" />
        <p className="text-caption text-muted-foreground">{ws.authMessage}</p>
      </div>
    );
  }

  if (ws.authState === 'error') {
    return (
      <div className="flex h-full w-full items-center justify-center bg-canvas p-6 text-foreground">
        <Empty
          fill
          variant="locked"
          title="无法连接企业文件服务"
          detail={ws.authMessage}
        />
        <FeedbackModal
          open
          tone="error"
          title="无法连接企业文件服务"
          message={ws.authMessage}
          testId="files-auth-error-dialog"
        />
      </div>
    );
  }

  return (
    <>
      <input
        ref={ws.uploadInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            ws.handleUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={ws.directoryUploadRef}
        type="file"
        multiple
        {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(event) => {
          if (event.target.files?.length) ws.handleUploadFiles(event.target.files, true);
          else ws.showToast('目录选择器只能读取文件。可以将整个文件夹拖入可写目录以保留空文件夹。');
          event.target.value = '';
        }}
      />
      <input
        ref={ws.localFallbackInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          ws.handleFallbackDirectoryChange(e.target.files);
          e.target.value = '';
        }}
      />

      <AppShell
        testId="files-app-root"
        scrollStage={false}
        appTitle="文件资源"
        appSubtitle="统一资源与存储"
        appIcon={<FolderOpen size={18} strokeWidth={2} aria-hidden="true" />}
        storageKey="swhi-files-sidebar-collapsed"
        onBrandClick={() => ws.navigate(personalRoot)}
        user={
          ws.userSummary
            ? {
                id: ws.userSummary.id,
                displayName: ws.userSummary.displayName,
                login: ws.userSummary.enterpriseLogin ?? ws.userSummary.login,
                avatar: ws.userSummary.avatar,
              }
            : null
        }
        breadcrumb={
          <FilesBreadcrumb
            section={ws.section}
            localMount={ws.localMount}
            localFolderPath={ws.localFolderPath}
            breadcrumbs={ws.breadcrumbs}
            canGoBack={ws.canGoBack}
            canGoForward={ws.canGoForward}
            canWriteLocation={Boolean(ws.currentLocation?.canCreate)}
            dropHandlers={ws.fileDrag.dropHandlers}
            onStepNavigation={ws.stepNavigation}
            onNavigate={ws.navigate}
            onNavigateLocal={ws.navigateLocal}
          />
        }
        onDragOver={(e) => {
          if (!ws.canWriteHere || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          ws.setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          ws.setDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          ws.setDragOver(false);
          if (!ws.canWriteHere || ws.section.kind !== 'location' || !e.dataTransfer.types.includes('Files')) return;
          const destination = { locationId: ws.section.locationId, parentId: ws.parentId };
          void readDroppedUploads(e.dataTransfer)
            .then((sources) => {
              if (!sources.length) return;
              ws.uploads.enqueueSources(sources, destination);
              ws.showToast(`已加入上传队列，共 ${sources.length} 项`);
            })
            .catch((error: unknown) => ws.showToast(error instanceof Error ? error.message : '无法读取拖入的文件夹'));
        }}
        renderNavigation={(collapsed, closeMobile) => (
          <FilesSidebar
            collapsed={collapsed}
            closeMobile={closeMobile}
            section={ws.section}
            parentId={ws.parentId}
            shortcuts={ws.shortcuts}
            enterpriseSpaces={ws.enterpriseSpaces}
            externalLocations={ws.externalLocations}
            localMounts={ws.localLocations.mounts}
            localMount={ws.localMount}
            dropHandlers={ws.fileDrag.dropHandlers}
            pickerPurpose={ws.picker.pickerSession?.purpose}
            onNotify={ws.showToast}
            onNavigate={ws.navigate}
          />
        )}
      >
        <AppPage layout="viewport">
          <PageHeader
            title={ws.currentPageTitle}
            meta={
              <>
                <span
                  data-testid="files-item-count"
                  className="tabular shrink-0 text-supporting text-muted-foreground"
                >
                  {ws.section.kind === 'local'
                    ? `${ws.currentCount} 项`
                    : ws.nodes.length < ws.total
                      ? `${ws.nodes.length} / ${ws.total} 项`
                      : `${ws.total} 项`}
                </span>
                {ws.currentLocation?.mode === 'external_ro' && (
                  <ToneBadge
                    tone={
                      ws.currentLocation.connectionStatus === 'auth_failed' ||
                      ws.currentLocation.status === 'offline' ||
                      ws.currentLocation.status === 'degraded'
                        ? 'danger'
                        : ws.currentLocation.connectionStatus === 'needs_credentials'
                          ? 'brand'
                          : 'neutral'
                    }
                  >
                    {ws.currentLocation.connectionStatus === 'needs_credentials'
                      ? '待绑定'
                      : ws.currentLocation.connectionStatus === 'auth_failed'
                        ? '认证失效'
                        : ws.currentLocation.status === 'offline'
                          ? '离线'
                          : ws.currentLocation.status === 'degraded'
                            ? '状态异常'
                            : '只读'}
                  </ToneBadge>
                )}
              </>
            }
            actions={
              <ToolbarGroup aria-label="页面操作" wrap>
                <FilesHeaderActions
                  section={ws.section}
                  currentLocation={ws.currentLocation}
                  canWriteHere={ws.canWriteHere}
                  activeTransfers={ws.activeTransfers}
                  clipboard={ws.ops.clipboard}
                  currentDestination={ws.currentDestination}
                  hasSelectableItems={
                    (ws.section.kind === 'local' && ws.localVisibleEntries.length > 0) ||
                    (ws.section.kind !== 'local' && ws.nodes.length > 0)
                  }
                  selectingAll={ws.selectingAll}
                  syncingNas={ws.ops.syncingNas}
                  onNewFolder={() => ws.ops.setFolderDialogOpen(true)}
                  onUploadFileClick={() => ws.uploadInputRef.current?.click()}
                  onUploadDirectoryClick={() => ws.directoryUploadRef.current?.click()}
                  onOpenTransfers={() => ws.setTransfersOpen(true)}
                  onPasteClipboard={(clipboard, destination) => void ws.ops.transferFiles(clipboard, destination)}
                  onOpenSearch={() => ws.setSearchDialogOpen(true)}
                  onSelectAll={() => void ws.selectCurrentDirectory()}
                  onOpenMounts={() => ws.setMountsOpen(true)}
                  onSyncNas={(id) => void ws.ops.handleSyncNas(id)}
                  onConnectNas={ws.setConnectNasTarget}
                />
              </ToolbarGroup>
            }
          />

          {ws.picker.pickerSession && (
            <FilesPickerBanner
              picker={ws.picker.pickerSession}
              pinReferenceRevision={ws.picker.pinReferenceRevision}
              onPinReferenceRevisionChange={ws.picker.setPinReferenceRevision}
              ineligibleSectionHint={ws.pickerIneligibleSectionHint}
            />
          )}

          <FeedbackModal
            open={Boolean(ws.errorMsg)}
            tone="error"
            title="文件列表加载失败"
            message={ws.errorMsg ?? ''}
            testId="files-error-dialog"
            onRetry={() => void ws.refreshNodes()}
          />

          <ContentSurface variant="card" className="relative">
            <DropOverlay
              open={ws.dragOver}
              icon={<Upload className="size-8" aria-hidden="true" />}
              title="松开鼠标即可上传到当前目录"
              description="支持批量文件与文件夹拖入上传"
              testId="files-drop-overlay"
              className="rounded-2xl"
            />

            <PageToolbar
              variant="attached"
              data-testid="files-primary-toolbar"
              aria-label="浏览工具"
              search={
                <SearchInput
                  value={ws.searchInput}
                  onChange={ws.setSearchInput}
                  placeholder="搜索文件名…"
                  aria-label="搜索文件名"
                  clearLabel="清除搜索"
                />
              }
              filters={
                ws.section.kind !== 'local' ? (
                  <SelectControl
                    label="排序方式"
                    width="compact"
                    value={ws.sortBy === 'view-default' && !ws.defaultSortLabel ? 'name' : ws.sortBy}
                    onChange={(val) => ws.setSortBy(val as FilesSortOrder)}
                    options={ws.sortOptions}
                  />
                ) : undefined
              }
              end={
                ws.section.kind !== 'local' ? (
                  <SegmentedControl<ViewMode>
                    ariaLabel="切换文件视图"
                    value={ws.viewMode}
                    onValueChange={ws.setViewMode}
                    options={[
                      { value: 'list', label: '列表视图', iconOnly: true, icon: <List size={15} aria-hidden="true" /> },
                      { value: 'grid', label: '图标视图', iconOnly: true, icon: <LayoutGrid size={15} aria-hidden="true" /> },
                      { value: 'split', label: '分栏视图', iconOnly: true, icon: <Columns size={15} aria-hidden="true" /> },
                    ]}
                  />
                ) : undefined
              }
            />

            <PageBody>
              <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
                <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                  {ws.reference.referenceView ? (
                    <FilesReferenceStage
                      referenceView={ws.reference.referenceView}
                      locationsById={ws.locationsById}
                      onRetryIntent={(intent) => void ws.reference.runResolveReferenceIntent(intent)}
                      onOpenDirectPreview={(target, mode) => ws.preview.openDirectPreview(target, mode)}
                      onDirectDownload={(url, name) => {
                        triggerDirectDownload(url, name);
                        ws.showToast('已开始下载文件');
                      }}
                      onBackToBrowse={(goHome) => {
                        ws.reference.setReferenceView(null);
                        if (goHome) ws.navigate(personalRoot);
                      }}
                    />
                  ) : ws.section.kind === 'local' ? (
                    <LocalLocationsView
                      directoryMode={ws.directoryMode}
                      showDirectoryFallback={ws.showDirectoryFallback}
                      mounts={ws.localLocations.mounts}
                      mount={ws.localMount}
                      permissions={ws.localLocations.permissions}
                      entries={ws.localVisibleEntries}
                      loading={ws.localLocations.loading}
                      listingError={ws.localLocations.listing?.error}
                      requiresPermission={ws.localLocations.listing?.requiresPermission}
                      selectedIds={ws.selectionIds}
                      activeId={ws.selectedId}
                      focusNonce={ws.browserFocusNonce}
                      onSelectMount={(mountId) => ws.navigate({ kind: 'local', mountId })}
                      onConnectDirectory={() => void ws.handleConnectLocalDirectory()}
                      onPickFallback={() => ws.localFallbackInputRef.current?.click()}
                      onRefresh={ws.localLocations.refresh}
                      onRemoveMount={(target) => {
                        void ws.localLocations.removeMount(target).then(() => {
                          if (ws.localMount?.id === target.id) ws.navigate({ kind: 'local' });
                        });
                      }}
                      onSelectEntry={(entry, event) =>
                        ws.toggleSelection(
                          entry.id,
                          ws.localVisibleEntries.map((item) => item.id),
                          event.shiftKey,
                          event.metaKey || event.ctrlKey
                        )
                      }
                      onClearSelection={ws.clearSelection}
                      onOpenEntry={(entry) => ws.preview.openLocalPreview(entry, 'document')}
                      onNotify={ws.showToast}
                    />
                  ) : ws.needsRemoteAuth && ws.currentLocation ? (
                    <div className="mx-auto my-12 flex max-w-lg flex-col items-center rounded-2xl border border-border bg-surface-secondary/50 p-8 text-center">
                      <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
                        <HardDrive className="size-6" />
                      </div>
                      <h2 className="text-detail-title font-semibold text-foreground">
                        {ws.currentLocation.connectionStatus === 'auth_failed'
                          ? `${ws.currentLocation.name} 账号认证已失效`
                          : `连接 ${ws.currentLocation.name}`}
                      </h2>
                      <p className="mt-2 text-body leading-relaxed text-muted-foreground">
                        请使用您的个人 NAS 账号登录，以只读方式浏览授权范围内的共享目录与文件。
                        凭据将加密保存，也可选择仅本次会话有效或随时解绑。
                      </p>
                      <Button
                        type="button"
                        data-testid="btn-connect-nas"
                        className="mt-5"
                        onClick={() => ws.setConnectNasTarget(ws.currentLocation)}
                      >
                        {ws.currentLocation.connectionStatus === 'auth_failed' ? '重新输入 NAS 账号' : '输入个人 NAS 账号'}
                      </Button>
                    </div>
                  ) : ws.loading && ws.nodes.length === 0 ? (
                    <FilesLoadingSkeleton mode={ws.viewMode === 'grid' ? 'grid' : 'list'} />
                  ) : ws.nodes.length === 0 ? (
                    <Empty
                      fill
                      variant={ws.searchQuery.trim() ? 'search' : 'empty'}
                      title={ws.searchQuery.trim() ? '没有匹配的文件' : '当前目录为空'}
                      detail={
                        ws.searchQuery.trim()
                          ? '请尝试调整或清除搜索关键词'
                          : ws.canWriteHere
                            ? '点击「新建文件夹」或将文件拖入此处上传'
                            : '暂无匹配的文件资源'
                      }
                      action={
                        ws.searchQuery.trim() ? (
                          <Button type="button" variant="outline" size="sm" onClick={() => ws.setSearchInput('')}>
                            清除搜索
                          </Button>
                        ) : undefined
                      }
                    />
                  ) : (
                    <StageTransition transitionKey={ws.viewMode} className="flex min-h-0 flex-1 flex-col">
                      <NodesBrowser
                        nodes={ws.nodes}
                        mode={ws.viewMode === 'grid' ? 'grid' : 'list'}
                        selected={ws.selectionIds}
                        hasMore={ws.hasMore}
                        loadingMore={ws.loadingMore}
                        onLoadMore={ws.loadNext ? () => void ws.loadNext!() : undefined}
                        pickerItemState={ws.picker.pickerItemState}
                        activeId={ws.selectedId}
                        focusNonce={ws.browserFocusNonce}
                        total={ws.total}
                        onSelect={ws.rowSelection}
                        onClearSelection={ws.picker.pickerSession ? undefined : ws.clearSelection}
                        onColumnsChange={ws.setGridColumns}
                        onOpen={(node) => {
                          if (ws.picker.pickerSession && node.kind === 'file') {
                            ws.preview.openRemotePreview(node, 'quick');
                            return;
                          }
                          ws.preview.openRemotePreview(node, 'document');
                        }}
                        onContextSelect={(node) => {
                          if (!ws.selectionIds.includes(node.id)) ws.setSelectedId(node.id);
                        }}
                        onDragStart={ws.dragStart}
                        onDragEnd={ws.fileDrag.end}
                        dropHandlers={(node) =>
                          ws.fileDrag.dropHandlers({ locationId: node.locationId, parentId: node.id }, node.virtualPath)
                        }
                        renderMenu={(node) => (
                          <FileContextMenu
                            node={node}
                            selection={ws.selectionFor(node)}
                            shortcuts={ws.shortcuts}
                            clipboard={ws.ops.clipboard}
                            currentDestination={ws.currentDestination}
                            canWriteHere={ws.canWriteHere}
                            onQuickLook={(target) => ws.preview.openRemotePreview(target, 'quick')}
                            onOpen={(target) => ws.preview.openRemotePreview(target, 'document')}
                            onInspect={(target) => {
                              ws.setSelectedId(target.id);
                              ws.setInspectorOpen(true);
                            }}
                            onToggleFavorite={(target) => void ws.ops.handleToggleFavorite(target)}
                            onToggleShortcut={(target, enabled) => {
                              void updateFolderShortcut(target.id, enabled)
                                .then(ws.refreshLocations)
                                .catch((error: unknown) =>
                                  ws.showToast(error instanceof Error ? error.message : '无法更新快捷方式')
                                );
                            }}
                            onCopyOrCut={ws.ops.rememberFiles}
                            onMoveDialog={ws.ops.setMoveTarget}
                            onPasteInto={(destination, destinationPath) => {
                              if (ws.ops.clipboard) void ws.ops.transferFiles(ws.ops.clipboard, destination, 'fail', destinationPath);
                            }}
                            onDuplicate={(items) => {
                              if (ws.currentDestination) void ws.ops.transferFiles({ mode: 'copy', items }, ws.currentDestination, 'keepBoth');
                            }}
                            onCopyResourceRef={(target) => {
                              void navigator.clipboard
                                ?.writeText(JSON.stringify(target.resourceRef, null, 2))
                                .then(() => ws.showToast('已复制资源引用'))
                                .catch(() => {});
                            }}
                            onShare={ws.ops.setShareTarget}
                            onDownload={ws.ops.downloadFiles}
                            onCompress={ws.ops.compressFiles}
                            onExtract={ws.ops.extractFile}
                            onRename={ws.ops.startRename}
                            onTrash={(items) => void ws.ops.removeFiles(items, false)}
                            onRestore={(target) => void ws.ops.handleRestore(target)}
                            onPurge={ws.ops.setPurgeTarget}
                          />
                        )}
                        thumbnail={ws.preview.getThumbnail}
                        onPreview={ws.preview.openRemotePreview}
                        onFavorite={(node) => void ws.ops.handleToggleFavorite(node)}
                        onTrash={(node) => void ws.ops.removeFiles([node], false)}
                        onPurge={(node) => ws.ops.setPurgeTarget([node])}
                        onRestore={(node) => void ws.ops.handleRestore(node)}
                      />
                    </StageTransition>
                  )}
                </div>

                <SideInspectorPanel
                  open={ws.inspectorPanelOpen}
                  width={288}
                  ariaLabel={ws.showSplitPlaceholder ? '文件属性预览' : '文件属性'}
                  testId="files-side-inspector"
                  className={cn(
                    'max-lg:max-h-80 max-lg:w-full! max-lg:border-s-0 max-lg:border-t',
                    ws.showSplitPlaceholder && 'hidden lg:block bg-card/50'
                  )}
                  contentClassName="max-lg:w-full!"
                >
                  {ws.showSplitPlaceholder ? (
                    <div className="flex h-full flex-col items-center justify-center p-6 text-center text-supporting text-muted-foreground">
                      <Info className="mb-2 size-6 opacity-50" />
                      <p>选择一个文件或文件夹以查看属性、标签与历史版本</p>
                    </div>
                  ) : ws.inspectorNode ? (
                    <FileInspector
                      key={`${ws.transferOwner ?? 'anon'}:${ws.inspectorNode.id}`}
                      embedded
                      node={ws.inspectorNode}
                      location={ws.locations.find((l) => l.id === ws.inspectorNode!.locationId)?.name ?? ws.inspectorNode.locationId}
                      isManagedLocation={
                        ws.locations.find((l) => l.id === ws.inspectorNode!.locationId)?.mode === 'managed'
                      }
                      onPreview={() => ws.preview.openRemotePreview(ws.inspectorNode!)}
                      onChange={ws.refreshNodes}
                      onClose={ws.viewMode === 'split' ? undefined : () => ws.setInspectorOpen(false)}
                      onVersionPreview={(version: FileVersion) => {
                        const locName =
                          ws.locations.find((l) => l.id === ws.inspectorNode!.locationId)?.name ??
                          ws.inspectorNode!.locationId;
                        ws.preview.openDirectPreview(buildPreviewTargetFromVersion(ws.inspectorNode!, version, locName), 'document');
                      }}
                      onVersionDownload={(version: FileVersion) => {
                        triggerDirectDownload(
                          getFileVersionContentUrl(ws.inspectorNode!.id, version.versionId, {
                            download: true,
                            recordRecent: false,
                          }),
                          ws.inspectorNode!.name
                        );
                        ws.showToast(`已开始下载历史版本 V${version.version}`);
                      }}
                      onOpenBusinessLink={(link) => {
                        if (!link.projectId) return;
                        void ws
                          .openApp('production.management', `/collab`)
                          .then((ok) => {
                            if (!ok) ws.showToast('请在桌面宿主环境中打开以跨应用跳转');
                          })
                          .catch((err: unknown) => {
                            ws.showToast(err instanceof Error ? err.message : '无法打开生产管理');
                          });
                      }}
                      onVersionUpload={(file) => {
                        ws.uploads.enqueue(
                          [file],
                          { locationId: ws.inspectorNode!.locationId, parentId: ws.inspectorNode!.parentId },
                          false,
                          ws.inspectorNode!.id,
                          ws.inspectorNode!.etag ?? undefined
                        );
                        ws.setTransfersOpen(true);
                      }}
                    />
                  ) : null}
                </SideInspectorPanel>
              </div>

              {(ws.loadPrevious || ws.loadNext) && (
                <div className="flex shrink-0 items-center justify-center gap-2 border-t border-border/80 px-3.5 py-1.5">
                  {ws.loadPrevious && (
                    <Button type="button" variant="outline" size="xs" disabled={ws.loading} onClick={() => void ws.loadPrevious!()}>
                      上一页
                    </Button>
                  )}
                  <span className="tabular text-supporting text-muted-foreground">
                    已加载 {ws.nodes.length} / {ws.total} 项
                  </span>
                  {ws.loadNext && (
                    <Button type="button" variant="outline" size="xs" disabled={ws.loading} onClick={() => void ws.loadNext!()}>
                      {ws.loading ? '正在加载…' : '加载更多'}
                    </Button>
                  )}
                </div>
              )}

              {ws.picker.pickerSession && (
                <FilesPickerFooter
                  picker={ws.picker.pickerSession}
                  pickedNodes={ws.picker.pickedNodes}
                  submitting={ws.picker.pickerSubmitting}
                  error={ws.picker.pickerError}
                  versionConflict={ws.picker.versionConflict}
                  onRefreshConflict={() => void ws.picker.refreshConflictingNode()}
                  onRemovePicked={ws.picker.removePickedNode}
                  onClearPicked={ws.picker.clearPickedNodes}
                  onCancel={() => void ws.picker.handleCancelPicker()}
                  onConfirm={() => void ws.picker.handleConfirmPicker()}
                />
              )}

              <FloatingActionBar
                open={ws.hasSelection && !ws.picker.pickerSession && !ws.reference.referenceView}
                variant="docked"
                controlSize="sm"
                ariaLabel="选中项操作"
                testId="files-selection-bar"
                className="min-h-12 shrink-0 flex-wrap justify-start gap-1.5 border-border/80 bg-accent/35 px-3.5 py-1.5 shadow-none"
              >
                <FilesSelectionActions
                  section={ws.section}
                  selectionCount={ws.selectionCount}
                  cachedSelectionCount={ws.cachedSelectionCount}
                  selectionIds={ws.selectionIds}
                  selectedNodes={ws.selectedNodes}
                  selectedNode={ws.selectedNode}
                  localVisibleEntries={ws.localVisibleEntries}
                  canWriteHere={ws.canWriteHere}
                  currentDestination={ws.currentDestination}
                  viewMode={ws.viewMode}
                  inspectorOpen={ws.inspectorOpen}
                  onLocalUpload={ws.ops.setLocalUploadTarget}
                  onBatchRename={ws.ops.setBatchRename}
                  onDownload={ws.ops.downloadFiles}
                  onCompress={ws.ops.compressFiles}
                  onRestoreMany={(items) => void ws.ops.handleRestoreMany(items)}
                  onTrash={(items) => void ws.ops.removeFiles(items, false)}
                  onPurge={ws.ops.setPurgeTarget}
                  onQuickPreview={(node) => ws.preview.openRemotePreview(node)}
                  onToggleInspector={() => ws.setInspectorOpen((open) => !open)}
                  onClearSelection={ws.clearSelection}
                />
              </FloatingActionBar>
            </PageBody>
          </ContentSurface>
        </AppPage>
      </AppShell>

      <FilesModalsHost
        section={ws.section}
        locations={ws.locations}
        searchInput={ws.searchInput}
        searchDialogOpen={ws.searchDialogOpen}
        onSearchDialogOpenChange={ws.setSearchDialogOpen}
        onApplySearch={(text, filters) => {
          ws.navigate({ kind: 'smart', view: 'search', label: smartViewLabels.search, filters, query: text });
          ws.setSearchInput(text);
          ws.setSearchQuery(text);
          ws.setSortBy('relevance');
        }}
        mountsOpen={ws.mountsOpen}
        onMountsOpenChange={ws.setMountsOpen}
        connectNasTarget={ws.connectNasTarget}
        onConnectNasTargetChange={ws.setConnectNasTarget}
        transfersOpen={ws.transfersOpen}
        onTransfersOpenChange={ws.setTransfersOpen}
        ops={ws.ops}
        uploads={ws.uploads}
        downloads={ws.downloads}
        onSelectId={ws.setSelectedId}
        onRefreshNodes={ws.refreshNodes}
        onRefreshLocations={ws.refreshLocations}
        onNotify={ws.showToast}
      />

      <FilesPreviewHost preview={ws.preview} onDownload={ws.downloadPreview} />
    </>
  );
};
