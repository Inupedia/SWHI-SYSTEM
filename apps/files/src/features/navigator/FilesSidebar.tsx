import type { FilesPickPurpose, StorageLocation } from '@swhi/system-contracts';
import { AppShellNavGroup, AppShellNavItem, ToneBadge } from '@swhi/system-ui';
import {
  BookOpen,
  Briefcase,
  Building2,
  Clock,
  Database,
  FolderOpen,
  Laptop,
  MessageSquare,
  Server,
  Star,
  Trash2,
  Users,
} from '@swhi/system-ui/icons';
import type { FolderShortcut } from '../../api';
import type { LocalMountState } from '../../local-fs';
import type { FileDropHandlers } from '../browser/useFileDrag';
import type { FileDestination } from '../file-operations/DestinationDialog';
import { scanInProgress } from '../mounts/StorageLocationsDialog';
import { smartViewLabels, type Directory } from './useFilesNavigation';

function SpaceGlyph({ category }: { category: StorageLocation['category'] }) {
  switch (category) {
    case 'personal':
      return <FolderOpen className="h-4 w-4 text-primary" />;
    case 'department':
      return <Building2 className="h-4 w-4 text-primary" />;
    case 'project':
      return <Briefcase className="h-4 w-4 text-info" />;
    case 'datahub':
      return <Database className="h-4 w-4 text-primary" />;
    case 'knowledge':
      return <BookOpen className="h-4 w-4 text-success" />;
    case 'chat':
      return <MessageSquare className="h-4 w-4 text-warning" />;
    case 'location':
      return <Server className="h-4 w-4 text-muted-foreground" />;
  }
}

function ExternalLocationBadge({ location }: { location: StorageLocation }) {
  if (location.connectionStatus === 'needs_credentials') return <ToneBadge tone="brand">需绑定</ToneBadge>;
  if (location.connectionStatus === 'auth_failed') return <ToneBadge tone="danger">重认证</ToneBadge>;
  if (location.status === 'offline') return <ToneBadge tone="danger">离线</ToneBadge>;
  if (location.status === 'degraded') return <ToneBadge tone="danger">异常</ToneBadge>;
  if (scanInProgress(location)) return <ToneBadge tone="brand">索引中</ToneBadge>;
  return <ToneBadge tone="neutral">只读</ToneBadge>;
}

export interface FilesSidebarProps {
  collapsed: boolean;
  closeMobile?: () => void;
  section: Directory;
  parentId: string | null;
  shortcuts: FolderShortcut[];
  enterpriseSpaces: StorageLocation[];
  externalLocations: StorageLocation[];
  localMounts: LocalMountState[];
  localMount?: LocalMountState;
  dropHandlers: (
    destination: FileDestination,
    parentPath?: string
  ) => FileDropHandlers;
  pickerPurpose?: FilesPickPurpose;
  onNotify?: (message: string) => void;
  onNavigate: (directory: Directory) => void;
}

export function FilesSidebar({
  collapsed,
  closeMobile,
  section,
  parentId,
  shortcuts,
  enterpriseSpaces,
  externalLocations,
  localMounts,
  localMount,
  dropHandlers,
  pickerPurpose,
  onNotify,
  onNavigate,
}: FilesSidebarProps) {
  const isSubmissionPicker = pickerPurpose === 'submission';
  const isPicker = Boolean(pickerPurpose);
  const indicatorGroup = `files-nav-${closeMobile ? 'mobile' : 'desktop'}`;
  const writableLocationIds = new Set(enterpriseSpaces.filter((loc) => loc.canCreate).map((loc) => loc.id));
  const activeShortcutLocationId =
    section.kind === 'location' && parentId
      ? shortcuts.find((shortcut) => shortcut.id === parentId && shortcut.locationId === section.locationId)?.locationId
      : undefined;

  return (
    <>
      <AppShellNavGroup label="常用位置" collapsed={collapsed} first>
        {(
          [
            { view: 'recent', label: '最近使用', Icon: Clock },
            { view: 'favorites', label: '收藏', Icon: Star },
            { view: 'shared', label: '共享', Icon: Users },
            { view: 'trash', label: '回收站', Icon: Trash2 },
          ] as const
        ).map(({ view, label, Icon }) => {
          const disabledInPicker = isPicker && view === 'trash';
          return (
            <AppShellNavItem
              key={view}
              testId={`sidebar-smart-${view}`}
              active={section.kind === 'smart' && section.view === view}
              collapsed={collapsed}
              indicatorGroup={indicatorGroup}
              icon={<Icon size={16} aria-hidden="true" />}
              label={label}
              badge={disabledInPicker ? <ToneBadge tone="neutral">不可选</ToneBadge> : undefined}
              className={disabledInPicker ? 'opacity-50 cursor-not-allowed' : undefined}
              onClick={() => {
                if (disabledInPicker) {
                  onNotify?.(
                    isSubmissionPicker
                      ? '正式提资不支持选择回收站中的文件，请从企业托管空间选择。'
                      : '回收站中的文件不可用于跨应用选择，请从企业托管空间选择。'
                  );
                  return;
                }
                onNavigate({ kind: 'smart', view, label: smartViewLabels[view] });
                closeMobile?.();
              }}
            />
          );
        })}
      </AppShellNavGroup>

      {shortcuts.length > 0 && (
        <AppShellNavGroup label="文件夹快捷方式" collapsed={collapsed}>
          {shortcuts.map((shortcut) => (
            <div
              key={shortcut.id}
              className="rounded-lg transition-[background-color,box-shadow] duration-(--motion-feedback) data-[drop-target=true]:bg-accent/75 data-[drop-target=true]:ring-2 data-[drop-target=true]:ring-primary/40"
              {...(writableLocationIds.has(shortcut.locationId)
                ? dropHandlers({ locationId: shortcut.locationId, parentId: shortcut.id }, shortcut.virtualPath)
                : {})}
            >
              <AppShellNavItem
                testId={`sidebar-shortcut-${shortcut.id}`}
                active={section.kind === 'location' && section.locationId === shortcut.locationId && parentId === shortcut.id}
                collapsed={collapsed}
                indicatorGroup={indicatorGroup}
                icon={<FolderOpen className="size-4" />}
                label={shortcut.name}
                onClick={() => {
                  onNavigate({ kind: 'location', locationId: shortcut.locationId, parentId: shortcut.id });
                  closeMobile?.();
                }}
              />
            </div>
          ))}
        </AppShellNavGroup>
      )}

      <AppShellNavGroup label="企业空间" collapsed={collapsed}>
        {enterpriseSpaces.map((loc) => (
          <div
            key={loc.id}
            className="rounded-lg transition-[background-color,box-shadow] duration-(--motion-feedback) data-[drop-target=true]:bg-accent/75 data-[drop-target=true]:ring-2 data-[drop-target=true]:ring-primary/40"
            {...(loc.canCreate ? dropHandlers({ locationId: loc.id, parentId: null }) : {})}
          >
            <AppShellNavItem
              testId={`sidebar-loc-${loc.id}`}
              active={section.kind === 'location' && section.locationId === loc.id && activeShortcutLocationId !== loc.id}
              collapsed={collapsed}
              indicatorGroup={indicatorGroup}
              icon={<SpaceGlyph category={loc.category} />}
              label={loc.name}
              count={loc.itemCount}
              onClick={() => {
                onNavigate({ kind: 'location', locationId: loc.id });
                closeMobile?.();
              }}
            />
          </div>
        ))}
      </AppShellNavGroup>

      <AppShellNavGroup label="存储位置" collapsed={collapsed}>
        {externalLocations.map((loc) => {
          const disabledInPicker = isSubmissionPicker || (isPicker && loc.mode === 'external_ro');
          return (
            <AppShellNavItem
              key={loc.id}
              testId={`sidebar-loc-${loc.id}`}
              active={section.kind === 'location' && section.locationId === loc.id}
              collapsed={collapsed}
              indicatorGroup={indicatorGroup}
              icon={<SpaceGlyph category={loc.category} />}
              label={loc.name}
              badge={
                disabledInPicker ? (
                  <ToneBadge tone="neutral">{isSubmissionPicker ? '提资禁选' : '不可选'}</ToneBadge>
                ) : (
                  <ExternalLocationBadge location={loc} />
                )
              }
              className={disabledInPicker ? 'opacity-50 cursor-not-allowed' : undefined}
              onClick={() => {
                if (disabledInPicker) {
                  onNotify?.(
                    isSubmissionPicker
                      ? '正式提资仅支持企业托管空间活跃文件，不支持 NAS 只读来源。'
                      : 'NAS 只读来源暂不支持生成跨应用引用，请从企业托管空间选择。'
                  );
                  return;
                }
                onNavigate({ kind: 'location', locationId: loc.id });
                closeMobile?.();
              }}
            />
          );
        })}

        <AppShellNavItem
          testId="sidebar-local-computer"
          active={section.kind === 'local'}
          collapsed={collapsed}
          indicatorGroup={indicatorGroup}
          icon={<Laptop size={16} className="text-muted-foreground" aria-hidden="true" />}
          label="本地电脑"
          count={localMounts.length > 0 ? localMounts.length : undefined}
          badge={
            isPicker ? (
              <ToneBadge tone="neutral">{isSubmissionPicker ? '提资禁选' : '不可选'}</ToneBadge>
            ) : localMount ? (
              <span className="size-2 rounded-full bg-success" title="已打开本地目录" />
            ) : undefined
          }
          className={isPicker ? 'opacity-50 cursor-not-allowed' : undefined}
          onClick={() => {
            if (isPicker) {
              onNotify?.(
                isSubmissionPicker
                  ? '正式提资不支持本地电脑未托管文件，请从企业托管空间选择。'
                  : '本地电脑目录未托管，请从企业托管空间选择文件。'
              );
              return;
            }
            onNavigate({ kind: 'local' });
            closeMobile?.();
          }}
        />
      </AppShellNavGroup>
    </>
  );
}
