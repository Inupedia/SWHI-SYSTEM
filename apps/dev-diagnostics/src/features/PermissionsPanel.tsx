import {
  AppPage,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  PageToolbar,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  ToolbarGroup,
} from '@swhi/system-ui';
import { RefreshCw } from '@swhi/system-ui/icons';
import type { DiagnosticsOverviewResponse } from '../api';
import { formatDateTime, VIEW_META } from '../utils';

export interface PermissionsPanelProps {
  overview: DiagnosticsOverviewResponse | null;
  loading: boolean;
  sdkCapabilities: string[];
  sdkVersion: number | null;
  onRefresh: () => void;
}

export function PermissionsPanel({
  overview,
  loading,
  sdkCapabilities,
  sdkVersion,
  onRefresh,
}: PermissionsPanelProps) {
  const meta = VIEW_META.permissions;

  return (
    <AppPage width="contained" layout="scroll">
      <PageHeader
        title={meta.title}
        description={meta.subtitle}
        actions={
          <Button variant="outline" onClick={onRefresh} disabled={loading}>
            {loading ? <Spinner /> : <RefreshCw size={15} aria-hidden="true" />}
            刷新核对信息
          </Button>
        }
      />

      <PageToolbar density="compact">
        <ToolbarGroup>
          {overview ? (
            <span className="text-supporting text-muted-foreground">
              核对时间：{formatDateTime(overview.checkedAt)} · 认证模式：{overview.authMode}
            </span>
          ) : (
            <span className="text-supporting text-muted-foreground">正在加载权限与上游摘要…</span>
          )}
        </ToolbarGroup>
      </PageToolbar>

      {overview ? (
        <div className="grid gap-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>当前账号与认证域</CardTitle>
                <CardDescription>
                  仅展示认证域摘要与上游令牌托管状态，绝不下发任何 Cookie / Bearer 明文。
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 text-supporting">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-caption text-muted-foreground">平台登录名 / 显示名</div>
                    <div className="font-medium text-foreground">
                      {overview.user.login}（{overview.user.displayName}）
                    </div>
                  </div>
                  <div>
                    <div className="text-caption text-muted-foreground">企业上游账号</div>
                    <div className="font-mono text-foreground">
                      {overview.user.enterpriseLogin ?? '未绑定（本地模式）'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-caption text-muted-foreground">平台角色</div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {overview.user.roles.map((role) => (
                      <ToneBadge
                        key={role}
                        tone={role === 'platform_admin' ? 'brand' : 'neutral'}
                        className="font-mono"
                      >
                        {role}
                      </ToneBadge>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-caption text-muted-foreground">企业令牌托管状态</div>
                    <div className="pt-1">
                      {overview.enterprise.configured ? (
                        overview.enterprise.tokenDecryptable ? (
                          <ToneBadge tone="success">已加密托管且解密校验通过</ToneBadge>
                        ) : (
                          <ToneBadge tone="danger">令牌缺失或无法解密</ToneBadge>
                        )
                      ) : (
                        <ToneBadge tone="neutral">本地模式（未启用）</ToneBadge>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-caption text-muted-foreground">会话有效期</div>
                    <div className="font-mono text-foreground">
                      {formatDateTime(overview.enterprise.sessionExpiresAt)}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-caption text-muted-foreground">认证域标识（Realm）</div>
                  <div className="font-mono text-caption text-foreground diag-pre">
                    {overview.authRealm}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>上游网关配置摘要</CardTitle>
                  <ToneBadge tone={overview.productionDiagnostics.reachable ? 'success' : 'warning'}>
                    {overview.productionDiagnostics.reachable
                      ? 'production-api 诊断已连通'
                      : 'production-api 诊断未连通'}
                  </ToneBadge>
                </div>
                <CardDescription>
                  核对平台与 production-api 当前指向的企业上游地址、头配置与超时阈值。
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 text-supporting">
                <div>
                  <div className="text-caption text-muted-foreground">Platform 认证上游</div>
                  <div className="font-mono text-foreground diag-pre">
                    {overview.enterprise.baseUrl ?? '未启用企业认证'}
                    {overview.enterprise.tenantId ? ` (Tenant: ${overview.enterprise.tenantId})` : ''}
                  </div>
                </div>

                {overview.productionDiagnostics.enterprise ? (
                  <>
                    <div>
                      <div className="text-caption text-muted-foreground">PM 业务上游（sw-pm）</div>
                      <div className="font-mono text-foreground diag-pre">
                        {overview.productionDiagnostics.enterprise.pmBaseUrl ?? '未配置'}
                      </div>
                    </div>
                    <div>
                      <div className="text-caption text-muted-foreground">System / Resource 上游</div>
                      <div className="font-mono text-caption text-foreground diag-pre">
                        system: {overview.productionDiagnostics.enterprise.systemBaseUrl ?? '未配置'}
                        {' · '}
                        resource: {overview.productionDiagnostics.enterprise.resourceBaseUrl ?? '未配置'}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <ToneBadge
                        tone={
                          overview.productionDiagnostics.enterprise.appIdConfigured
                            ? 'success'
                            : 'warning'
                        }
                      >
                        AppId: {overview.productionDiagnostics.enterprise.appIdConfigured ? '已配置' : '未配置'}
                      </ToneBadge>
                      <ToneBadge
                        tone={
                          overview.productionDiagnostics.enterprise.clientIdConfigured
                            ? 'info'
                            : 'neutral'
                        }
                      >
                        ClientId:{' '}
                        {overview.productionDiagnostics.enterprise.clientIdConfigured ? '已配置' : '未配置'}
                      </ToneBadge>
                      {overview.productionDiagnostics.enterprise.requestTimeoutMs ? (
                        <Badge variant="outline" className="font-mono">
                          普通超时 {overview.productionDiagnostics.enterprise.requestTimeoutMs} ms
                        </Badge>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <p className="text-supporting text-muted-foreground">
                    {overview.productionDiagnostics.errorMessage ?? '暂无 production-api 上游配置摘要'}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>SDK 宿主握手能力</CardTitle>
              <CardDescription>
                当前窗口从 InupediaOS 宿主通过 postMessage / MessageChannel 协商获得的 SDK 协议版本与能力集合。
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono">
                SDK v{sdkVersion ?? 1}
              </Badge>
              {sdkCapabilities.length > 0 ? (
                sdkCapabilities.map((cap) => (
                  <Badge key={cap} variant="secondary" className="font-mono">
                    {cap}
                  </Badge>
                ))
              ) : (
                <span className="text-supporting text-muted-foreground">无已授予的 SDK 能力</span>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>当前账号应用授权与同步权限（{overview.grants.length}）</CardTitle>
              <CardDescription>
                展示平台 `app_grants` 表中为当前账号生效的应用目录、信任模式与同步后的权限标识。
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>应用</TableHead>
                    <TableHead>App ID / Origin</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>已授能力</TableHead>
                    <TableHead>业务权限标识</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview.grants.map((grant) => (
                    <TableRow key={grant.appId}>
                      <TableCell className="font-medium text-foreground">{grant.appName}</TableCell>
                      <TableCell>
                        <div className="font-mono text-supporting text-foreground">{grant.appId}</div>
                        <div className="font-mono text-caption text-muted-foreground">
                          {grant.origin ?? '-'} ({grant.trustMode})
                        </div>
                      </TableCell>
                      <TableCell>
                        <ToneBadge tone={grant.enabled ? 'success' : 'neutral'}>
                          {grant.enabled ? '启用' : '停用'}
                        </ToneBadge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {grant.allowedCapabilities.map((cap) => (
                            <Badge key={cap} variant="secondary" className="font-mono">
                              {cap}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {grant.grantedPermissions.length > 0 ? (
                            grant.grantedPermissions.slice(0, 8).map((perm) => (
                              <Badge key={perm} variant="outline" className="font-mono">
                                {perm}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-caption text-muted-foreground">默认应用权限</span>
                          )}
                          {grant.grantedPermissions.length > 8 ? (
                            <Badge variant="outline">+{grant.grantedPermissions.length - 8}</Badge>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </AppPage>
  );
}
