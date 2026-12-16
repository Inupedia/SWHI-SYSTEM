import { useCallback, useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import {
  Button,
  CommandPalette,
  LayoutEditor,
  QuickLookDialog,
  SplitPane,
} from '@swhi/system-ui';

const INSPECTOR_RATIO_KEY = 'swhi-fs-inspector-ratio';
const INSPECTOR_DEFAULT_RATIO = 0.72;

function readInspectorRatio(): number {
  try {
    const raw = localStorage.getItem(INSPECTOR_RATIO_KEY);
    if (raw == null) return INSPECTOR_DEFAULT_RATIO;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0.35 || n > 0.9) return INSPECTOR_DEFAULT_RATIO;
    return n;
  } catch {
    return INSPECTOR_DEFAULT_RATIO;
  }
}
import { WEB_FS_CAPABILITIES } from '@swhi/file-system-contracts';
import { isEnterpriseBrowse } from '../config/fsNav';
import { useFsConfirms } from '../hooks/useFsConfirms';
import { useFsLayoutPrefs } from '../hooks/useFsLayoutPrefs';
import { useFsShortcuts } from '../hooks/useFsShortcuts';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { typeLabelFor } from '../lib/format';
import { resolveFilesystemAccess, type FilesystemAccess } from '../lib/permissions';
import { menuSourceFromSection } from '../menu/buildFsMenu';
import { PreviewViewport } from '../preview/PreviewViewport';
import { findAdjacentPreviewable, useFsPreview } from '../preview/useFsPreview';
import type { Mode } from '../route';
import type { FsBrowserState } from '../state/useFsBrowser';
import { BrowserStage } from '../views/BrowserStage';
import { FsStageBody, FsStageEmpty } from '../views/FsStageBody';
import { HomeDashboard } from '../views/HomeDashboard';
import { FsAppHeader } from './FsAppHeader';
import { FsBrowseToolbar } from './FsBrowseToolbar';
import { FsInspectorPanel } from './FsInspectorPanel';
import { FsMainPane } from './FsMainPane';
import { FsRightPane } from './FsRightPane';
import { FsSidebarHost } from './FsSidebarHost';

export interface FsChromeProps {
  mode: Mode;
  browser: FsBrowserState;
  access?: FilesystemAccess;
  sdkReady: boolean;
  intentBusy: boolean;
  intentMessage: string | null;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  paletteQuery: string;
  setPaletteQuery: (q: string) => void;
  previewOpen: boolean;
  setPreviewOpen: (open: boolean) => void;
  onConfirmPick?: () => void;
  onCancelPick?: () => void;
}

function promptRename(browser: FsBrowserState) {
  const entry = browser.selectedEntry;
  if (!entry || browser.selectionCount !== 1) return;
  const next = window.prompt('重命名', entry.name);
  if (next == null || !next.trim() || next.trim() === entry.name) return;
  void browser.renameSelected(next.trim());
}

/** Thin chrome orchestrator — layout modules own section JSX. */
export function FsChrome({
  mode,
  browser,
  access: providedAccess,
  sdkReady,
  intentBusy,
  intentMessage,
  paletteOpen,
  setPaletteOpen,
  paletteQuery,
  setPaletteQuery,
  previewOpen,
  setPreviewOpen,
  onConfirmPick,
  onCancelPick,
}: FsChromeProps) {
  const title = mode === 'picker' ? '选择文件' : mode === 'save' ? '另存为' : '文件系统';
  const capabilitiesNote = WEB_FS_CAPABILITIES.localDisks ? '本机磁盘' : 'Web · 本地只读';
  const narrowInspector = useMediaQuery('(max-width: 1119px)');
  const narrowSidebar = useMediaQuery('(max-width: 1023px)');
  const showInspector = browser.inspectorOpen && !narrowInspector && !browser.splitLocal;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [opsOpen, setOpsOpen] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [inspectorRatio, setInspectorRatio] = useState(readInspectorRatio);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const localCompatInputRef = useRef<HTMLInputElement>(null);
  const access = providedAccess ?? resolveFilesystemAccess(null);
  const enterpriseBrowse = isEnterpriseBrowse(browser.section);
  const canUploadHere = enterpriseBrowse && access.canUpload;
  const sectionAllowed = access.canViewSection(browser.section);

  const onInspectorRatioChange = useCallback((next: number) => {
    setInspectorRatio(next);
    try {
      localStorage.setItem(INSPECTOR_RATIO_KEY, String(next));
    } catch {
      /* ignore quota / private mode */
    }
  }, []);
  const layout = useFsLayoutPrefs();
  const { confirmTrash, confirmRestore, confirmPurge, confirmUpload, alertUploadFailed } =
    useFsConfirms(browser);

  useFsShortcuts({
    browser,
    onQuickLook: () => setPreviewOpen(true),
    onRename: () => {
      if (access.canEdit) promptRename(browser);
    },
    onToggleSidebar: () => setSidebarOpen((v) => !v),
    onOpenPalette: () => setPaletteOpen(true),
  });

  const onPickUpload = async (fileList: FileList | null) => {
    if (!access.canUpload) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    const file = fileList?.[0];
    if (!file) return;
    const ok = await confirmUpload(file);
    if (!ok) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    try {
      await browser.uploadConfirmedFile(file);
      setOpsOpen(true);
    } catch (err) {
      await alertUploadFailed(err);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const singleFile =
    browser.selectionCount === 1 && browser.selectedEntry?.kind === 'file'
      ? browser.selectedEntry
      : null;

  const menuSource = menuSourceFromSection(browser.section) ?? 'enterprise';
  const canWrite = isEnterpriseBrowse(browser.section) && access.canEdit;

  const stageProps = {
    viewMode: browser.viewMode,
    entries: browser.entries,
    selectedIds: browser.selectedIds,
    selectionCount: browser.selectionCount,
    listLoading: browser.listLoading,
    listError: browser.listError,
    photoSrcById: browser.photoSrcById,
    menuSource,
    canWrite,
    hasClipboard: Boolean(browser.clipboard),
    hasLocalMount: browser.localMounts.length > 0,
    hasActiveLocalMount: Boolean(browser.localMount),
    localMounts: browser.localMounts,
    splitActive: browser.splitLocal,
    peerCanWrite: isEnterpriseBrowse(browser.rightSection),
    dragSection: browser.section,
    shelfDragEnabled: browser.section !== 'trash' && browser.section !== 'home',
    compareMarks: browser.compareMarks,
    millerColumns: browser.millerColumns,
    onMillerSelect: browser.millerSelect,
    onActivate: browser.activateEntry,
    onOpen: (entry: (typeof browser.entries)[number]) => {
      if (browser.section === 'trash') return;
      if (entry.kind === 'folder') browser.openFolder(entry);
      else setPreviewOpen(true);
    },
    onPreview: () => setPreviewOpen(true),
    onOpenTab: (entry: (typeof browser.entries)[number]) => browser.openFolderInNewTab(entry),
    onOpenSplit: (entry: (typeof browser.entries)[number]) => browser.openFolderInSplit(entry),
    onCopyPeer: () => browser.copyToPeer(),
    onMovePeer: () => browser.moveToPeer(),
    onAddToShelf: () => browser.addSelectedToShelf(),
    onInspect: () => browser.setInspectorOpen(true),
    onCopyRef: () => void browser.copySelectedResourceRef(),
    onDownload: () => {
      if (access.canDownload) void browser.downloadSelected();
    },
    onTrash: () => {
      if (access.canDelete) void confirmTrash();
    },
    onRestore: () => {
      if (access.canDelete) void confirmRestore();
    },
    onPurge: () => {
      if (access.canDelete) void confirmPurge();
    },
    onCut: () => {
      if (access.canEdit) browser.cutSelected();
    },
    onCopy: () => browser.copySelected(),
    onRename: () => {
      if (access.canEdit) promptRename(browser);
    },
    onBatchRename: () => {
      if (access.canEdit) void browser.batchRenameSelected();
    },
    onClearSelection: () => browser.setSelectedId(null),
    onPaste: () => {
      if (access.canEdit) void browser.pasteClipboard();
    },
    onRefresh: () => void browser.loadDir(browser.currentParentId),
    onSelectAll: () => browser.selectAllEntries(),
    onAuthorizeLocal: () => {
      if (
        browser.localDirectoryMode === 'compatibility' ||
        browser.localDirectoryMode === 'embedded' ||
        browser.localDirectoryMode === 'unsupported'
      ) {
        localCompatInputRef.current?.click();
        return;
      }
      void browser.authorizeLocalNative();
    },
    onRemoveLocalMount: (mountId?: string) => {
      const id = mountId ?? browser.localMount?.id;
      if (id) void browser.removeLocalMount(id);
    },
    onViewMode: browser.setViewMode,
  };

  const localCopy = browser.localAuthorizeUi;
  const useCompatPicker =
    browser.localDirectoryMode === 'compatibility' ||
    browser.localDirectoryMode === 'embedded' ||
    browser.localDirectoryMode === 'unsupported';

  const listBody = !sectionAllowed ? (
    <FsStageBody>
      <FsStageEmpty
        title="暂无此区域访问权限"
        detail="当前企业角色未授权访问该文件空间，如需使用请联系平台管理员在企业权限中心配置。"
      />
    </FsStageBody>
  ) : browser.section === 'home' || browser.section === 'favorites' ? (
      <FsStageBody>
        <HomeDashboard browser={browser} access={access} />
      </FsStageBody>
    ) : browser.section === 'local' && browser.localMounts.length === 0 ? (
      <FsStageBody>
        <FsStageEmpty
          title={localCopy.title}
          detail={localCopy.detail}
          action={
            localCopy.primaryLabel ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={browser.localAuthorizeBusy}
                  onClick={() => {
                    if (useCompatPicker || browser.localDirectoryMode === 'embedded') {
                      localCompatInputRef.current?.click();
                      return;
                    }
                    void browser.authorizeLocalNative();
                  }}
                >
                  {browser.localAuthorizeBusy ? '授权中…' : localCopy.primaryLabel}
                </Button>
                {browser.localDirectoryMode === 'native' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => localCompatInputRef.current?.click()}
                  >
                    兼容模式
                  </Button>
                ) : null}
              </div>
            ) : null
          }
        />
      </FsStageBody>
    ) : browser.section === 'nas' ? (
      <FsStageBody>
        <FsStageEmpty title="企业 NAS（只读）" detail="挂载与只读浏览待接入。" />
      </FsStageBody>
    ) : (
      <BrowserStage {...stageProps} />
    );

  const mainPane = (
    <FsMainPane
      browser={browser}
      enterpriseBrowse={canUploadHere}
      narrowInspector={narrowInspector}
      fileInputRef={fileInputRef}
      onPickUpload={(files) => void onPickUpload(files)}
      hiddenToolbarButtons={layout.hiddenToolbarButtons}
    >
      {listBody}
    </FsMainPane>
  );

  const rightPane = (
    <FsRightPane browser={browser} hiddenToolbarButtons={layout.hiddenToolbarButtons} />
  );

  /* Inspector open: one surface, toolbar 拉通 across list + preview (Arke). */
  const inspectorStage = (
    <div className="fs-pane-surface flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <FsBrowseToolbar
        browser={browser}
        enterpriseBrowse={canUploadHere}
        narrowInspector={narrowInspector}
        fileInputRef={fileInputRef}
        onPickUpload={(files) => void onPickUpload(files)}
        hiddenToolbarButtons={layout.hiddenToolbarButtons}
      />
      <SplitPane
        className="min-h-0 flex-1"
        ratio={inspectorRatio}
        onRatioChange={onInspectorRatioChange}
        defaultRatio={INSPECTOR_DEFAULT_RATIO}
        minLeftWidth={280}
        minRightWidth={220}
        dividerLabel="调整检查器宽度"
        left={
          <FsMainPane
            browser={browser}
            enterpriseBrowse={canUploadHere}
            narrowInspector={narrowInspector}
            fileInputRef={fileInputRef}
            onPickUpload={(files) => void onPickUpload(files)}
            hiddenToolbarButtons={layout.hiddenToolbarButtons}
            showToolbar={false}
          >
            {listBody}
          </FsMainPane>
        }
        right={<FsInspectorPanel browser={browser} onPreview={() => setPreviewOpen(true)} />}
      />
    </div>
  );

  const stage = browser.splitLocal ? (
    <SplitPane className="min-h-0 flex-1" defaultRatio={0.5} left={mainPane} right={rightPane} />
  ) : showInspector ? (
    inspectorStage
  ) : (
    mainPane
  );

  const quickLookEntry = singleFile;
  const quickLookSource = useFsPreview({
    entry: previewOpen ? quickLookEntry : null,
    localMounts: browser.localMounts,
    openEnterprise: browser.openEnterprisePreview,
    enabled: previewOpen && Boolean(quickLookEntry),
  });
  const prevPreviewable = findAdjacentPreviewable(
    browser.entries,
    quickLookEntry?.id ?? null,
    -1
  );
  const nextPreviewable = findAdjacentPreviewable(
    browser.entries,
    quickLookEntry?.id ?? null,
    1
  );

  useEffect(() => {
    setPreviewZoom(1);
  }, [quickLookEntry?.id, previewOpen]);

  const authorizeLocal = () => {
    if (
      browser.localDirectoryMode === 'compatibility' ||
      browser.localDirectoryMode === 'embedded' ||
      browser.localDirectoryMode === 'unsupported'
    ) {
      localCompatInputRef.current?.click();
      return;
    }
    void browser.authorizeLocalNative();
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-transparent text-foreground"
      data-testid="file-system-app"
      id="file-system-app"
      tabIndex={-1}
    >
      <input
        ref={localCompatInputRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        {...({ webkitdirectory: '', directory: '' } as InputHTMLAttributes<HTMLInputElement>)}
        onChange={(e) => {
          browser.authorizeLocalFromFileList(e.target.files);
          e.target.value = '';
        }}
      />

      <FsAppHeader
        title={title}
        mode={mode}
        browser={browser}
        narrowSidebar={narrowSidebar}
        onOpenSidebar={() => setSidebarOpen(true)}
        opsOpen={opsOpen}
        onOpsOpenChange={setOpsOpen}
        enterpriseBrowse={canUploadHere}
        onUploadClick={() => fileInputRef.current?.click()}
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenLayoutEditor={() => layout.setLayoutEditorOpen(true)}
        intentBusy={intentBusy}
        sdkReady={sdkReady}
        capabilitiesNote={capabilitiesNote}
        onConfirmPick={onConfirmPick}
        onCancelPick={onCancelPick}
      />

      {intentMessage ? (
        <div className="border-b border-border bg-muted/40 px-4 py-2 text-supporting" role="status">
          {intentMessage}
        </div>
      ) : null}

      {browser.clipboard ? (
        <div className="border-b border-border/50 px-2.5 py-1 text-caption text-muted-foreground" role="status">
          剪贴板 · {browser.clipboard.mode === 'cut' ? '剪切' : '复制'} {browser.clipboard.ids.length}{' '}
          项 · Ctrl+V 粘贴
          <Button className="ml-2" size="sm" variant="ghost" onClick={() => void browser.pasteClipboard()}>
            粘贴此处
          </Button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <FsSidebarHost
          browser={browser}
          access={access}
          narrow={narrowSidebar}
          open={sidebarOpen}
          onOpenChange={setSidebarOpen}
          blockOrder={layout.blockOrder}
          hiddenBlocks={layout.hiddenBlocks}
          compact={browser.splitLocal}
          onAddLocalMount={access.canViewSection('local') ? authorizeLocal : undefined}
          onToggleSplit={() => browser.setSplitLocal((v) => !v)}
        />
        <main className="macos-stage-surface flex min-h-0 min-w-0 flex-1 flex-col gap-1 p-1">
          {stage}
        </main>
      </div>

      <LayoutEditor
        open={layout.layoutEditorOpen}
        onOpenChange={layout.setLayoutEditorOpen}
        sidebarBlocks={layout.sidebarBlocks}
        toolbarButtons={layout.toolbarButtons}
        onChangeSidebar={layout.setSidebarBlocks}
        onChangeToolbar={layout.setToolbarButtons}
        onReset={layout.reset}
      />

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        query={paletteQuery}
        onQueryChange={setPaletteQuery}
        commands={[
          {
            id: 'refresh',
            label: '刷新',
            onSelect: () => {
              void browser.loadDir(browser.currentParentId);
              setPaletteOpen(false);
            },
          },
          {
            id: 'layout',
            label: '编辑布局',
            onSelect: () => {
              layout.setLayoutEditorOpen(true);
              setPaletteOpen(false);
            },
          },
          {
            id: 'new-tab',
            label: '新建标签',
            onSelect: () => {
              browser.openNewTab();
              setPaletteOpen(false);
            },
          },
          {
            id: 'columns',
            label: '分栏视图',
            onSelect: () => {
              browser.setViewMode('columns');
              setPaletteOpen(false);
            },
          },
          {
            id: 'details',
            label: '详细信息视图',
            onSelect: () => {
              browser.setViewMode('details');
              setPaletteOpen(false);
            },
          },
        ]}
      />
      <QuickLookDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        title={singleFile?.name ?? '预览'}
        subtitle={singleFile ? typeLabelFor(singleFile) : undefined}
        meta={
          quickLookSource?.kind === 'image' || quickLookSource?.kind === 'pdf' ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPreviewZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              >
                −
              </Button>
              <span className="tabular text-caption">{Math.round(previewZoom * 100)}%</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPreviewZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              >
                +
              </Button>
            </div>
          ) : undefined
        }
        hasPrevious={Boolean(prevPreviewable)}
        hasNext={Boolean(nextPreviewable)}
        onPrevious={() => {
          if (!prevPreviewable) return;
          browser.activateEntry(prevPreviewable.id, 'replace');
        }}
        onNext={() => {
          if (!nextPreviewable) return;
          browser.activateEntry(nextPreviewable.id, 'replace');
        }}
      >
        <div
          className="flex max-h-[min(75vh,40rem)] min-h-[16rem] flex-col overflow-auto"
          style={
            quickLookSource?.kind === 'image'
              ? { transform: `scale(${previewZoom})`, transformOrigin: 'center top' }
              : undefined
          }
        >
          <PreviewViewport
            source={quickLookSource}
            pdfScale={1.15 * previewZoom}
            pdfMaxPages={12}
          />
        </div>
      </QuickLookDialog>
    </div>
  );
}
