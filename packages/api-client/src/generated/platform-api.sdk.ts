/* eslint-disable */
/**
 * Auto-generated callable SDK from contracts/openapi/platform-api.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
import type { components, operations, paths } from "./platform-api.js";
import { createSwhiTransport, type SwhiCallOptions, type SwhiTransport, type SwhiTransportOptions } from "../transport.js";

export type { components, operations, paths };

export function createPlatformSdk(
  transportOrOptions: SwhiTransport<paths> | SwhiTransportOptions = {}
) {
  const transport: SwhiTransport<paths> =
    'client' in transportOrOptions && 'request' in transportOrOptions
      ? transportOrOptions
      : createSwhiTransport<paths>(transportOrOptions);

  return {
    /** Underlying SWHI transport (access `.client` or `.csrf` as escape hatch). */
    transport,
    admin: {
      /** Register a new external NAS server (Synology DSM or SMB) for per-user login in Files (POST /api/v1/admin/storage/remote-locations) */
      createAdminNasLocation: (body: NonNullable<paths["/api/v1/admin/storage/remote-locations"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/remote-locations"]["post"]['responses'][201]['content']["application/json"]>("post", "/api/v1/admin/storage/remote-locations", { body }, options),
      /** Create a new local platform user account (POST /api/v1/admin/users) */
      createAdminUser: (body: NonNullable<paths["/api/v1/admin/users"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/users"]["post"]['responses'][201]['content']["application/json"]>("post", "/api/v1/admin/users", { body }, options),
      /** Remove an external NAS server configuration and purge cached bindings (DELETE /api/v1/admin/storage/remote-locations/{locationId}) */
      deleteAdminNasLocation: (params: NonNullable<paths["/api/v1/admin/storage/remote-locations/{locationId}"]["delete"]['parameters']['path']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/remote-locations/{locationId}"]["delete"]['responses'][200]['content']["application/json"]>("delete", "/api/v1/admin/storage/remote-locations/{locationId}", { params: { path: params } }, options),
      /** Permanently destroy a content-addressed physical blob across all versions (platform_admin only) (POST /api/v1/admin/storage/blobs/{blobId}/destroy) */
      destroyAdminStorageBlob: (input: { path: NonNullable<paths["/api/v1/admin/storage/blobs/{blobId}/destroy"]["post"]['parameters']['path']>; body: NonNullable<paths["/api/v1/admin/storage/blobs/{blobId}/destroy"]["post"]['requestBody']>['content']["application/json"] }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/blobs/{blobId}/destroy"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/admin/storage/blobs/{blobId}/destroy", { params: { ...(input?.path !== undefined ? { path: input.path } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** Inspect unified Files storage backend mode, configured NAS servers, location capacity/health, project spaces, and retention metrics (platform_admin only) (GET /api/v1/admin/storage/overview) */
      getAdminStorageOverview: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/overview"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/admin/storage/overview", undefined, options),
      /** List all registered applications in the platform catalog (GET /api/v1/admin/apps) */
      listAdminApps: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/apps"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/admin/apps", undefined, options),
      /** List all platform user accounts (GET /api/v1/admin/users) */
      listAdminUsers: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/users"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/admin/users", undefined, options),
      /** Batch-locate registered storage backend ownership for historical unlocated physical blobs (platform_admin only) (POST /api/v1/admin/storage/blobs/locate) */
      locateAdminStorageBlobs: (body: NonNullable<paths["/api/v1/admin/storage/blobs/locate"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/blobs/locate"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/admin/storage/blobs/locate", { body }, options),
      /** Search managed physical blobs by file node UUID, file name, SHA-256 prefix, or blob UUID for compliance destruction (platform_admin only) (GET /api/v1/admin/storage/blobs/lookup) */
      lookupAdminStorageBlobs: (query: NonNullable<paths["/api/v1/admin/storage/blobs/lookup"]["get"]['parameters']['query']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/blobs/lookup"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/admin/storage/blobs/lookup", { params: { query } }, options),
      /** Scan or clean up untracked physical orphan objects older than grace window across POSIX/S3 backends (platform_admin only) (POST /api/v1/admin/storage/blobs/reconcile) */
      reconcileAdminStorageOrphans: (body: NonNullable<paths["/api/v1/admin/storage/blobs/reconcile"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/blobs/reconcile"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/admin/storage/blobs/reconcile", { body }, options),
      /** Provision (if missing) and register an active domain S3/MinIO bucket for space or folder subtree storage routing (POST /api/v1/admin/storage/backends/s3) */
      registerAdminDomainS3Backend: (body: NonNullable<paths["/api/v1/admin/storage/backends/s3"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/backends/s3"]["post"]['responses'][201]['content']["application/json"]>("post", "/api/v1/admin/storage/backends/s3", { body }, options),
      /** Revoke an application grant from a user (DELETE /api/v1/admin/grants) */
      revokeAdminGrant: (body: NonNullable<paths["/api/v1/admin/grants"]["delete"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/grants"]["delete"]['responses'][200]['content']["application/json"]>("delete", "/api/v1/admin/grants", { body }, options),
      /** Test connectivity (and optional credentials without storing them) against a NAS server (POST /api/v1/admin/storage/remote-locations/test) */
      testAdminNasLocation: (body: NonNullable<paths["/api/v1/admin/storage/remote-locations/test"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/remote-locations/test"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/admin/storage/remote-locations/test", { body }, options),
      /** Test connectivity for a candidate managed storage backend before or after switching (POST /api/v1/admin/storage/backend/test) */
      testAdminStorageBackend: (body: NonNullable<paths["/api/v1/admin/storage/backend/test"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/backend/test"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/admin/storage/backend/test", { body }, options),
      /** Bind a managed VFS space (e.g. space.project, space.personal) to a domain storage bucket and optional quota (PUT /api/v1/admin/storage/locations/{locationId}/policy) */
      updateAdminLocationStoragePolicy: (input: { path: NonNullable<paths["/api/v1/admin/storage/locations/{locationId}/policy"]["put"]['parameters']['path']>; body: NonNullable<paths["/api/v1/admin/storage/locations/{locationId}/policy"]["put"]['requestBody']>['content']["application/json"] }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/locations/{locationId}/policy"]["put"]['responses'][200]['content']["application/json"]>("put", "/api/v1/admin/storage/locations/{locationId}/policy", { params: { ...(input?.path !== undefined ? { path: input.path } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** Update an existing external NAS server configuration or enabled status (PUT /api/v1/admin/storage/remote-locations/{locationId}) */
      updateAdminNasLocation: (input: { path: NonNullable<paths["/api/v1/admin/storage/remote-locations/{locationId}"]["put"]['parameters']['path']>; body: NonNullable<paths["/api/v1/admin/storage/remote-locations/{locationId}"]["put"]['requestBody']>['content']["application/json"] }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/remote-locations/{locationId}"]["put"]['responses'][200]['content']["application/json"]>("put", "/api/v1/admin/storage/remote-locations/{locationId}", { params: { ...(input?.path !== undefined ? { path: input.path } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** Bind a folder subtree (e.g. 项目空间/数据中台) to a dedicated domain storage bucket and optional directory quota (PUT /api/v1/admin/storage/nodes/{nodeId}/policy) */
      updateAdminNodeStoragePolicy: (input: { path: NonNullable<paths["/api/v1/admin/storage/nodes/{nodeId}/policy"]["put"]['parameters']['path']>; body: NonNullable<paths["/api/v1/admin/storage/nodes/{nodeId}/policy"]["put"]['requestBody']>['content']["application/json"] }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/nodes/{nodeId}/policy"]["put"]['responses'][200]['content']["application/json"]>("put", "/api/v1/admin/storage/nodes/{nodeId}/policy", { params: { ...(input?.path !== undefined ? { path: input.path } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** Switch active managed storage backend (wg_oss / s3 / posix) and persist S3 settings (PUT /api/v1/admin/storage/backend) */
      updateAdminStorageBackend: (body: NonNullable<paths["/api/v1/admin/storage/backend"]["put"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/storage/backend"]["put"]['responses'][200]['content']["application/json"]>("put", "/api/v1/admin/storage/backend", { body }, options),
      /** Update user profile, roles, status, or reset local password (PATCH /api/v1/admin/users/{id}) */
      updateAdminUser: (input: { path: NonNullable<paths["/api/v1/admin/users/{id}"]["patch"]['parameters']['path']>; body: NonNullable<paths["/api/v1/admin/users/{id}"]["patch"]['requestBody']>['content']["application/json"] }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/users/{id}"]["patch"]['responses'][200]['content']["application/json"]>("patch", "/api/v1/admin/users/{id}", { params: { ...(input?.path !== undefined ? { path: input.path } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** Register or update an application manifest in the platform catalog (PUT /api/v1/admin/apps/{appId}) */
      upsertAdminApp: (input: { path: NonNullable<paths["/api/v1/admin/apps/{appId}"]["put"]['parameters']['path']>; body: NonNullable<paths["/api/v1/admin/apps/{appId}"]["put"]['requestBody']>['content']["application/json"] }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/apps/{appId}"]["put"]['responses'][200]['content']["application/json"]>("put", "/api/v1/admin/apps/{appId}", { params: { ...(input?.path !== undefined ? { path: input.path } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** Grant or update an application capability grant for a user (POST /api/v1/admin/grants) */
      upsertAdminGrant: (body: NonNullable<paths["/api/v1/admin/grants"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/admin/grants"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/admin/grants", { body }, options),
    },
    apps: {
      /** Mint a single-use launch assertion ticket for a granted trusted_internal application (POST /api/v1/apps/{appId}/launch-ticket) */
      createAppLaunchTicket: (params: NonNullable<paths["/api/v1/apps/{appId}/launch-ticket"]["post"]['parameters']['path']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/apps/{appId}/launch-ticket"]["post"]['responses'][201]['content']["application/json"]>("post", "/api/v1/apps/{appId}/launch-ticket", { params: { path: params } }, options),
    },
    auth: {
      /** Change the current local user password (POST /api/v1/auth/change-password) */
      changePassword: (body: NonNullable<paths["/api/v1/auth/change-password"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/auth/change-password"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/auth/change-password", { body }, options),
      /** Get current platform session status, user summary, and CSRF token (GET /api/v1/auth/session) */
      getAuthSession: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/auth/session"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/auth/session", undefined, options),
      /** Lock the current active platform session (POST /api/v1/auth/lock) */
      lockAuthSession: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/auth/lock"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/auth/lock", undefined, options),
      /** Authenticate with local or enterprise credentials and establish a session cookie (POST /api/v1/auth/login) */
      loginAuthSession: (body: NonNullable<paths["/api/v1/auth/login"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/auth/login"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/auth/login", { body }, options),
      /** Revoke the current session family and clear the session cookie (POST /api/v1/auth/logout) */
      logoutAuthSession: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/auth/logout"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/auth/logout", undefined, options),
      /** Look up a custom avatar spec for the login screen without exposing user identity metadata (POST /api/v1/auth/avatar-lookup) */
      lookupLoginAvatar: (body: NonNullable<paths["/api/v1/auth/avatar-lookup"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/auth/avatar-lookup"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/auth/avatar-lookup", { body }, options),
      /** Re-authenticate to unlock a locked session and rotate session credentials (POST /api/v1/auth/unlock) */
      unlockAuthSession: (body: NonNullable<paths["/api/v1/auth/unlock"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/auth/unlock"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/auth/unlock", { body }, options),
    },
    collaboration: {
      /** Create a directed relation between two BusinessResourceRef objects (POST /api/v1/collaboration/relations) */
      createCollaborationRelation: (body: NonNullable<paths["/api/v1/collaboration/relations"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/collaboration/relations"]["post"]['responses'][201]['content']["application/json"]>("post", "/api/v1/collaboration/relations", { body }, options),
      /** Create a collaboration task (optionally derived from a message or linked resources) (POST /api/v1/collaboration/tasks) */
      createCollaborationTask: (body: NonNullable<paths["/api/v1/collaboration/tasks"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/collaboration/tasks"]["post"]['responses'][201]['content']["application/json"]>("post", "/api/v1/collaboration/tasks", { body }, options),
      /** Delete a resource relation created by the current user or admin (DELETE /api/v1/collaboration/relations/{id}) */
      deleteCollaborationRelation: (params: NonNullable<paths["/api/v1/collaboration/relations/{id}"]["delete"]['parameters']['path']>, options?: SwhiCallOptions) =>
        transport.request<void>("delete", "/api/v1/collaboration/relations/{id}", { params: { path: params } }, options),
      /** List cross-app resource relations (GET /api/v1/collaboration/relations) */
      listCollaborationRelations: (query?: NonNullable<paths["/api/v1/collaboration/relations"]["get"]['parameters']['query']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/collaboration/relations"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/collaboration/relations", query !== undefined ? { params: { query } } : undefined, options),
      /** List cross-app collaboration tasks visible to the authenticated user (GET /api/v1/collaboration/tasks) */
      listCollaborationTasks: (query?: NonNullable<paths["/api/v1/collaboration/tasks"]["get"]['parameters']['query']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/collaboration/tasks"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/collaboration/tasks", query !== undefined ? { params: { query } } : undefined, options),
      /** Batch resolve canonical BusinessResourceRef objects into display metadata (POST /api/v1/collaboration/resources/resolve) */
      resolveCollaborationResources: (body: NonNullable<paths["/api/v1/collaboration/resources/resolve"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/collaboration/resources/resolve"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/collaboration/resources/resolve", { body }, options),
      /** Search unified business resources across users, apps, and collaboration tasks (POST /api/v1/collaboration/resources/search) */
      searchCollaborationResources: (body: NonNullable<paths["/api/v1/collaboration/resources/search"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/collaboration/resources/search"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/collaboration/resources/search", { body }, options),
      /** Update a collaboration task status, priority, or assignee (creator/assignee/admin only) (PATCH /api/v1/collaboration/tasks/{id}) */
      updateCollaborationTask: (input: { path: NonNullable<paths["/api/v1/collaboration/tasks/{id}"]["patch"]['parameters']['path']>; body: NonNullable<paths["/api/v1/collaboration/tasks/{id}"]["patch"]['requestBody']>['content']["application/json"] }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/collaboration/tasks/{id}"]["patch"]['responses'][200]['content']["application/json"]>("patch", "/api/v1/collaboration/tasks/{id}", { params: { ...(input?.path !== undefined ? { path: input.path } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
    },
    diagnostics: {
      /** Get diagnostics overview including auth realm, grants, upstream summary, and safe probe catalog (GET /api/v1/diagnostics/overview) */
      getDiagnosticsOverview: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/diagnostics/overview"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/diagnostics/overview", undefined, options),
      /** Get current authenticated diagnostics session status (GET /api/v1/diagnostics/auth/me) */
      getDiagnosticsSession: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/diagnostics/auth/me"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/diagnostics/auth/me", undefined, options),
      /** List recent sanitized BFF proxy trace entries from production-api (GET /api/v1/diagnostics/traces) */
      listDiagnosticsTraces: (query?: NonNullable<paths["/api/v1/diagnostics/traces"]["get"]['parameters']['query']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/diagnostics/traces"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/diagnostics/traces", query !== undefined ? { params: { query } } : undefined, options),
      /** Sign out of the diagnostics app session (POST /api/v1/diagnostics/auth/logout) */
      logoutDiagnosticsSession: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/diagnostics/auth/logout"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/diagnostics/auth/logout", undefined, options),
      /** Redeem a one-time SWHI Launch Assertion Ticket for a diagnostics app session cookie (POST /api/v1/diagnostics/auth/redeem-ticket) */
      redeemDiagnosticsLaunchTicket: (body: NonNullable<paths["/api/v1/diagnostics/auth/redeem-ticket"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/diagnostics/auth/redeem-ticket"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/diagnostics/auth/redeem-ticket", { body }, options),
      /** Run layered connectivity and authentication chain diagnostics across platform, enterprise identity, and production-api BFF (POST /api/v1/diagnostics/connectivity-check) */
      runDiagnosticsConnectivityCheck: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/diagnostics/connectivity-check"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/diagnostics/connectivity-check", undefined, options),
      /** Execute an allowlisted read-only enterprise BFF diagnostic probe (POST /api/v1/diagnostics/probes/run) */
      runDiagnosticsProbe: (body: NonNullable<paths["/api/v1/diagnostics/probes/run"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/diagnostics/probes/run"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/diagnostics/probes/run", { body }, options),
    },
    health: {
      /** Liveness probe (GET /health/live) */
      getHealthLive: (options?: SwhiCallOptions) =>
        transport.request<paths["/health/live"]["get"]['responses'][200]['content']["application/json"]>("get", "/health/live", undefined, options),
      /** Readiness probe verifying PostgreSQL connectivity (GET /health/ready) */
      getHealthReady: (options?: SwhiCallOptions) =>
        transport.request<paths["/health/ready"]["get"]['responses'][200]['content']["application/json"]>("get", "/health/ready", undefined, options),
    },
    me: {
      /** Clear all persisted clipboard history items for current user (DELETE /api/v1/me/clipboard/history) */
      clearMyClipboardHistory: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard/history"]["delete"]['responses'][200]['content']["application/json"]>("delete", "/api/v1/me/clipboard/history", undefined, options),
      /** Confirm and commit a signed two-phase cross-app AI mutation plan (POST /api/v1/me/ai-tools/commit) */
      commitMeAiMutationPlan: (body: NonNullable<paths["/api/v1/me/ai-tools/commit"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/ai-tools/commit"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/me/ai-tools/commit", { body }, options),
      /** Issue a gateway access ticket for a granted generated application (POST /api/v1/me/apps/{appId}/access-ticket) */
      createGeneratedAppAccessTicket: (params: NonNullable<paths["/api/v1/me/apps/{appId}/access-ticket"]["post"]['parameters']['path']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/apps/{appId}/access-ticket"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/me/apps/{appId}/access-ticket", { params: { path: params } }, options),
      /** Pin a clipboard item into a user pinboard (auto-creates default board if none exists) (POST /api/v1/me/clipboard/pins) */
      createMyClipboardPin: (body: NonNullable<paths["/api/v1/me/clipboard/pins"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard/pins"]["post"]['responses'][201]['content']["application/json"]>("post", "/api/v1/me/clipboard/pins", { body }, options),
      /** Create a new clipboard pinboard for current user (POST /api/v1/me/clipboard/pinboards) */
      createMyClipboardPinboard: (body: NonNullable<paths["/api/v1/me/clipboard/pinboards"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard/pinboards"]["post"]['responses'][201]['content']["application/json"]>("post", "/api/v1/me/clipboard/pinboards", { body }, options),
      /** Create a notification for the current user (POST /api/v1/me/notifications) */
      createMyNotification: (body: NonNullable<paths["/api/v1/me/notifications"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/notifications"]["post"]['responses'][201]['content']["application/json"]>("post", "/api/v1/me/notifications", { body }, options),
      /** Delete a single persisted clipboard history item (DELETE /api/v1/me/clipboard/history/{historyId}) */
      deleteMyClipboardHistoryItem: (params: NonNullable<paths["/api/v1/me/clipboard/history/{historyId}"]["delete"]['parameters']['path']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard/history/{historyId}"]["delete"]['responses'][200]['content']["application/json"]>("delete", "/api/v1/me/clipboard/history/{historyId}", { params: { path: params } }, options),
      /** Remove a pinned clipboard item (DELETE /api/v1/me/clipboard/pins/{pinId}) */
      deleteMyClipboardPin: (params: NonNullable<paths["/api/v1/me/clipboard/pins/{pinId}"]["delete"]['parameters']['path']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard/pins/{pinId}"]["delete"]['responses'][200]['content']["application/json"]>("delete", "/api/v1/me/clipboard/pins/{pinId}", { params: { path: params } }, options),
      /** Delete a clipboard pinboard and its pinned items (DELETE /api/v1/me/clipboard/pinboards/{pinboardId}) */
      deleteMyClipboardPinboard: (params: NonNullable<paths["/api/v1/me/clipboard/pinboards/{pinboardId}"]["delete"]['parameters']['path']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard/pinboards/{pinboardId}"]["delete"]['responses'][200]['content']["application/json"]>("delete", "/api/v1/me/clipboard/pinboards/{pinboardId}", { params: { path: params } }, options),
      /** Delete a single notification for the current user (DELETE /api/v1/me/notifications/{id}) */
      deleteMyNotification: (params: NonNullable<paths["/api/v1/me/notifications/{id}"]["delete"]['parameters']['path']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/notifications/{id}"]["delete"]['responses'][200]['content']["application/json"]>("delete", "/api/v1/me/notifications/{id}", { params: { path: params } }, options),
      /** Query centralized AI Center availability and policy status for Spotlight or a granted app (GET /api/v1/me/ai/availability) */
      getMeAiAvailability: (query?: NonNullable<paths["/api/v1/me/ai/availability"]["get"]['parameters']['query']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/ai/availability"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/me/ai/availability", query !== undefined ? { params: { query } } : undefined, options),
      /** Inspect the execution status, lease state, and persisted receipt of a two-phase AI mutation plan (GET /api/v1/me/ai-tools/plans/{planId}) */
      getMeAiMutationPlanStatus: (params: NonNullable<paths["/api/v1/me/ai-tools/plans/{planId}"]["get"]['parameters']['path']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/ai-tools/plans/{planId}"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/me/ai-tools/plans/{planId}", { params: { path: params } }, options),
      /** Get current user clipboard pinboards and pinned items (GET /api/v1/me/clipboard) */
      getMyClipboardState: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/me/clipboard", undefined, options),
      /** Get current user desktop preferences and revision (GET /api/v1/me/preferences) */
      getMyPreferences: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/preferences"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/me/preferences", undefined, options),
      /** Fetch controlled live data for an authorized desktop widget (GET /api/v1/me/widgets/{widgetId}/data) */
      getMyWidgetData: (input: { path: NonNullable<paths["/api/v1/me/widgets/{widgetId}/data"]["get"]['parameters']['path']>; query?: NonNullable<paths["/api/v1/me/widgets/{widgetId}/data"]["get"]['parameters']['query']> }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/widgets/{widgetId}/data"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/me/widgets/{widgetId}/data", { params: { ...(input?.path !== undefined ? { path: input.path } : {}), ...(input?.query !== undefined ? { query: input.query } : {}) } }, options),
      /** List enabled applications granted to the current user (GET /api/v1/me/apps) */
      listMyApps: (query?: NonNullable<paths["/api/v1/me/apps"]["get"]['parameters']['query']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/apps"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/me/apps", query !== undefined ? { params: { query } } : undefined, options),
      /** List current user notifications with cursor pagination (GET /api/v1/me/notifications) */
      listMyNotifications: (query?: NonNullable<paths["/api/v1/me/notifications"]["get"]['parameters']['query']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/notifications"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/me/notifications", query !== undefined ? { params: { query } } : undefined, options),
      /** List aggregated actionable business todos across granted applications (GET /api/v1/me/todos) */
      listMyTodos: (query?: NonNullable<paths["/api/v1/me/todos"]["get"]['parameters']['query']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/todos"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/me/todos", query !== undefined ? { params: { query } } : undefined, options),
      /** List system and authorized app widgets for the current user (GET /api/v1/me/widgets/catalog) */
      listMyWidgetsCatalog: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/widgets/catalog"]["get"]['responses'][200]['content']["application/json"]>("get", "/api/v1/me/widgets/catalog", undefined, options),
      /** Mark all unread notifications for the current user as read (POST /api/v1/me/notifications/read-all) */
      markAllMyNotificationsRead: (options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/notifications/read-all"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/me/notifications/read-all", undefined, options),
      /** Mark a notification as read or unread (PATCH /api/v1/me/notifications/{id}) */
      patchMyNotification: (input: { path: NonNullable<paths["/api/v1/me/notifications/{id}"]["patch"]['parameters']['path']>; body: NonNullable<paths["/api/v1/me/notifications/{id}"]["patch"]['requestBody']>['content']["application/json"] }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/notifications/{id}"]["patch"]['responses'][200]['content']["application/json"]>("patch", "/api/v1/me/notifications/{id}", { params: { ...(input?.path !== undefined ? { path: input.path } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** Record or bump a copied item in persistent user clipboard history (POST /api/v1/me/clipboard/history) */
      recordMyClipboardHistoryItem: (body: NonNullable<paths["/api/v1/me/clipboard/history"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard/history"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/me/clipboard/history", { body }, options),
      /** Resolve an App Factory preview descriptor for the current user (POST /api/v1/me/app-factory/previews/{previewId}) */
      resolveAppFactoryPreview: (params: NonNullable<paths["/api/v1/me/app-factory/previews/{previewId}"]["post"]['parameters']['path']>, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/app-factory/previews/{previewId}"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/me/app-factory/previews/{previewId}", { params: { path: params } }, options),
      /** Resolve a natural-language Spotlight query into an authorized app action preview (POST /api/v1/me/spotlight/ai-intent) */
      resolveMeSpotlightAiIntent: (body: NonNullable<paths["/api/v1/me/spotlight/ai-intent"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/spotlight/ai-intent"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/me/spotlight/ai-intent", { body }, options),
      /** Execute a context-aware cross-app Spotlight AI query, statistics analysis, or dry-run mutation plan (POST /api/v1/me/spotlight/ai-run) */
      runMeSpotlightAi: (body: NonNullable<paths["/api/v1/me/spotlight/ai-run"]["post"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/spotlight/ai-run"]["post"]['responses'][200]['content']["application/json"]>("post", "/api/v1/me/spotlight/ai-run", { body }, options),
      /** Update the current signed-in user avatar configuration (PATCH /api/v1/me/avatar) */
      updateMyAvatar: (body: NonNullable<paths["/api/v1/me/avatar"]["patch"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/avatar"]["patch"]['responses'][200]['content']["application/json"]>("patch", "/api/v1/me/avatar", { body }, options),
      /** Update a pinned clipboard item title, target pinboard, or sort order (PATCH /api/v1/me/clipboard/pins/{pinId}) */
      updateMyClipboardPin: (input: { path: NonNullable<paths["/api/v1/me/clipboard/pins/{pinId}"]["patch"]['parameters']['path']>; body: NonNullable<paths["/api/v1/me/clipboard/pins/{pinId}"]["patch"]['requestBody']>['content']["application/json"] }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard/pins/{pinId}"]["patch"]['responses'][200]['content']["application/json"]>("patch", "/api/v1/me/clipboard/pins/{pinId}", { params: { ...(input?.path !== undefined ? { path: input.path } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** Rename, recolor, or reorder a clipboard pinboard (PATCH /api/v1/me/clipboard/pinboards/{pinboardId}) */
      updateMyClipboardPinboard: (input: { path: NonNullable<paths["/api/v1/me/clipboard/pinboards/{pinboardId}"]["patch"]['parameters']['path']>; body: NonNullable<paths["/api/v1/me/clipboard/pinboards/{pinboardId}"]["patch"]['requestBody']>['content']["application/json"] }, options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard/pinboards/{pinboardId}"]["patch"]['responses'][200]['content']["application/json"]>("patch", "/api/v1/me/clipboard/pinboards/{pinboardId}", { params: { ...(input?.path !== undefined ? { path: input.path } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** Update clipboard history retention duration for current user (0 to 30 days) (PATCH /api/v1/me/clipboard/settings) */
      updateMyClipboardSettings: (body: NonNullable<paths["/api/v1/me/clipboard/settings"]["patch"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/clipboard/settings"]["patch"]['responses'][200]['content']["application/json"]>("patch", "/api/v1/me/clipboard/settings", { body }, options),
      /** Update current user desktop preferences with optimistic revision concurrency (PUT /api/v1/me/preferences) */
      updateMyPreferences: (body: NonNullable<paths["/api/v1/me/preferences"]["put"]['requestBody']>['content']["application/json"], options?: SwhiCallOptions) =>
        transport.request<paths["/api/v1/me/preferences"]["put"]['responses'][200]['content']["application/json"]>("put", "/api/v1/me/preferences", { body }, options),
    },
  };
}

export type PlatformSdk = ReturnType<typeof createPlatformSdk>;
