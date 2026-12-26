import {
  hasPermission,
  isAllowedFileActionAppId,
  isAppAiToolId,
  type GrantedApp,
  type SdkUserSummary,
  type UserSummary,
} from '@swhi/system-contracts';

export function buildIframeSrc(entry: string, route: string, cacheBust?: string): string {
  const url = new URL(entry);
  if (route && route !== '/') {
    url.searchParams.set('swhi_route', route);
  }
  if (cacheBust) {
    url.searchParams.set('_swhi_v', cacheBust);
  }
  return url.toString();
}

export function buildSandboxAttribute(grantedApp: GrantedApp): string {
  const tokens = ['allow-scripts'];
  if (grantedApp.manifest.sandbox.allowForms) {
    tokens.push('allow-forms');
  }
  // P0-03: allow-same-origin is permitted ONLY for audited `trusted_internal` cross-origin apps
  // (browser SOP still isolates cross-origin iframe from Host cookies/DOM).
  const entryOrigin = new URL(grantedApp.manifest.entry).origin;
  const hostOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  if (
    grantedApp.manifest.trustMode === 'trusted_internal' &&
    grantedApp.manifest.sandbox.allowSameOrigin &&
    entryOrigin !== hostOrigin
  ) {
    tokens.push('allow-same-origin');
    if (
      isAllowedFileActionAppId(grantedApp.manifest.id) &&
      grantedApp.manifest.sandbox.allowFileActions
    ) {
      tokens.push('allow-downloads', 'allow-modals');
    }
  }
  return tokens.join(' ');
}

export function buildIframeAllowAttribute(grantedApp: GrantedApp): string | undefined {
  if (
    grantedApp.manifest.trustMode === 'trusted_internal' ||
    grantedApp.manifest.id.startsWith('factory.generated.') ||
    grantedApp.manifest.id.startsWith('factory.preview.')
  ) {
    return 'clipboard-write';
  }
  return undefined;
}

export function buildSdkUserUpdatedPayload(user: UserSummary): SdkUserSummary {
  return {
    id: user.id,
    displayName: user.displayName,
    login: user.login,
    ...(user.enterpriseLogin ? { enterpriseLogin: user.enterpriseLogin } : {}),
    ...(user.avatar !== undefined ? { avatar: user.avatar } : {}),
    ...(user.avatarRevision !== undefined ? { avatarRevision: user.avatarRevision } : {}),
  };
}

export function assertAuthorizedClientAiTool(
  grantedApps: readonly GrantedApp[],
  appId: string,
  toolId: string
): void {
  const targetApp = grantedApps.find((a) => a.manifest.id === appId);
  const declared = targetApp?.manifest.aiTools?.find(
    (t) => t.id === toolId && t.executionTarget === 'client'
  );
  if (
    !isAppAiToolId(appId, toolId) ||
    !targetApp ||
    !declared ||
    (declared.requiredPermission &&
      !hasPermission(targetApp.grantedPermissions ?? [], declared.requiredPermission))
  ) {
    throw new Error('目标应用未声明或未授权执行该客户端 AI 工具');
  }
}
