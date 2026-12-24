import type { FileNode } from '@swhi/system-contracts';
import { Button, ToneBadge } from '@swhi/system-ui';
import { Lock, LockOpen } from '@swhi/system-ui/icons';
import { checkinFile, checkoutFile, releaseFileLock } from '../../api';
import { formatUserDisplayName } from '../preview/permission-labels';
import { FilesUserAvatar } from '../auth/files-user-avatars';

export interface FileInspectorLockSectionProps {
  node: FileNode;
  canCheckout: boolean;
  busy: boolean;
  activeLockToken: string | null;
  onActiveLockTokenChange: (token: string | null) => void;
  onCommit: (action: () => Promise<void>) => Promise<void>;
}

export function FileInspectorLockSection({
  node,
  canCheckout,
  busy,
  activeLockToken,
  onActiveLockTokenChange,
  onCommit,
}: FileInspectorLockSectionProps) {
  if (!node.editLock && !canCheckout) return null;

  return (
    <section
      data-testid="inspector-edit-lock-section"
      className="mt-4 space-y-2 border-t border-border pt-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">协同编辑锁</h2>
        {node.editLock ? (
          <ToneBadge
            tone={node.editLock.ownedByMe ? 'brand' : 'warning'}
            data-testid="inspector-lock-badge"
          >
            <span className="inline-flex items-center gap-1">
              <Lock className="size-2.5" aria-hidden="true" />
              {!node.editLock.ownedByMe && (
                <FilesUserAvatar
                  userId={node.editLock.holderUserId}
                  login={node.editLock.holderLogin}
                  displayName={formatUserDisplayName(node.editLock.holderDisplayName, node.editLock.holderLogin)}
                  size="2xs"
                  className="size-4"
                />
              )}
              {node.editLock.ownedByMe
                ? '已由我签出'
                : `${formatUserDisplayName(node.editLock.holderDisplayName, node.editLock.holderLogin)} 编辑中`}
            </span>
          </ToneBadge>
        ) : (
          <ToneBadge tone="neutral">未锁定</ToneBadge>
        )}
      </div>
      {node.editLock && (
        <p className="text-caption text-muted-foreground">
          客户端：{node.editLock.clientApp} · 租期至{' '}
          {new Date(node.editLock.expiresAt).toLocaleTimeString('zh-CN')}
        </p>
      )}
      {canCheckout && (
        <div className="flex flex-wrap gap-1.5">
          {!node.editLock ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              data-testid="inspector-lock-checkout"
              disabled={busy}
              onClick={() =>
                void onCommit(async () => {
                  const res = await checkoutFile(
                    node.id,
                    { clientApp: 'files.workspace' },
                    { ifMatch: node.etag ?? undefined }
                  );
                  onActiveLockTokenChange(res.lockToken);
                })
              }
            >
              <Lock className="size-3" aria-hidden="true" />
              签出编辑
            </Button>
          ) : node.editLock.ownedByMe ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="md"
                data-testid="inspector-lock-checkin"
                disabled={busy}
                onClick={() =>
                  void onCommit(async () => {
                    if (activeLockToken) {
                      await checkinFile(
                        node.id,
                        { lockToken: activeLockToken },
                        { lockToken: activeLockToken }
                      );
                    } else {
                      await releaseFileLock(node.id, {});
                    }
                    onActiveLockTokenChange(null);
                  })
                }
              >
                <LockOpen className="size-3" aria-hidden="true" />
                签入并解锁
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="md"
                data-testid="inspector-lock-release"
                disabled={busy}
                onClick={() =>
                  void onCommit(async () => {
                    await releaseFileLock(
                      node.id,
                      activeLockToken ? { lockToken: activeLockToken } : {},
                      activeLockToken ? { lockToken: activeLockToken } : undefined
                    );
                    onActiveLockTokenChange(null);
                  })
                }
              >
                释放锁
              </Button>
            </>
          ) : node.capabilities.includes('manageAcl') ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              data-testid="inspector-lock-force-release"
              disabled={busy}
              onClick={() =>
                void onCommit(async () => {
                  await releaseFileLock(node.id, { force: true });
                })
              }
            >
              <LockOpen className="size-3" aria-hidden="true" />
              管理员强制解锁
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
