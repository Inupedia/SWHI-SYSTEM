/* eslint-disable */
/**
 * Auto-generated from contracts/openapi/platform-api.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
export interface paths {
    "/api/v1/admin/apps": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List all registered applications in the platform catalog */
        get: operations["listAdminApps"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/apps/{appId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Register or update an application manifest in the platform catalog */
        put: operations["upsertAdminApp"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/grants": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Grant or update an application capability grant for a user */
        post: operations["upsertAdminGrant"];
        /** Revoke an application grant from a user */
        delete: operations["revokeAdminGrant"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/backend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Switch active managed storage backend (wg_oss / s3 / posix) and persist S3 settings */
        put: operations["updateAdminStorageBackend"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/backend/test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Test connectivity for a candidate managed storage backend before or after switching */
        post: operations["testAdminStorageBackend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/backends/s3": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Provision (if missing) and register an active domain S3/MinIO bucket for space or folder subtree storage routing */
        post: operations["registerAdminDomainS3Backend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/blobs/{blobId}/destroy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Permanently destroy a content-addressed physical blob across all versions (platform_admin only) */
        post: operations["destroyAdminStorageBlob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/blobs/locate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Batch-locate registered storage backend ownership for historical unlocated physical blobs (platform_admin only) */
        post: operations["locateAdminStorageBlobs"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/blobs/lookup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Search managed physical blobs by file node UUID, file name, SHA-256 prefix, or blob UUID for compliance destruction (platform_admin only) */
        get: operations["lookupAdminStorageBlobs"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/blobs/reconcile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Scan or clean up untracked physical orphan objects older than grace window across POSIX/S3 backends (platform_admin only) */
        post: operations["reconcileAdminStorageOrphans"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/locations/{locationId}/policy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Bind a managed VFS space (e.g. space.project, space.personal) to a domain storage bucket and optional quota */
        put: operations["updateAdminLocationStoragePolicy"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/nodes/{nodeId}/policy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Bind a folder subtree (e.g. 项目空间/数据中台) to a dedicated domain storage bucket and optional directory quota */
        put: operations["updateAdminNodeStoragePolicy"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/overview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Inspect unified Files storage backend mode, configured NAS servers, location capacity/health, project spaces, and retention metrics (platform_admin only) */
        get: operations["getAdminStorageOverview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/remote-locations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Register a new external NAS server (Synology DSM or SMB) for per-user login in Files */
        post: operations["createAdminNasLocation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/remote-locations/{locationId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Update an existing external NAS server configuration or enabled status */
        put: operations["updateAdminNasLocation"];
        post?: never;
        /** Remove an external NAS server configuration and purge cached bindings */
        delete: operations["deleteAdminNasLocation"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/storage/remote-locations/test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Test connectivity (and optional credentials without storing them) against a NAS server */
        post: operations["testAdminNasLocation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List all platform user accounts */
        get: operations["listAdminUsers"];
        put?: never;
        /** Create a new local platform user account */
        post: operations["createAdminUser"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/users/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update user profile, roles, status, or reset local password */
        patch: operations["updateAdminUser"];
        trace?: never;
    };
    "/api/v1/apps/{appId}/launch-ticket": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Mint a single-use launch assertion ticket for a granted trusted_internal application */
        post: operations["createAppLaunchTicket"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/avatar-lookup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Look up a custom avatar spec for the login screen without exposing user identity metadata */
        post: operations["lookupLoginAvatar"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/change-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Change the current local user password */
        post: operations["changePassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/lock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Lock the current active platform session */
        post: operations["lockAuthSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Authenticate with local or enterprise credentials and establish a session cookie */
        post: operations["loginAuthSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Revoke the current session family and clear the session cookie */
        post: operations["logoutAuthSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get current platform session status, user summary, and CSRF token */
        get: operations["getAuthSession"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/unlock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Re-authenticate to unlock a locked session and rotate session credentials */
        post: operations["unlockAuthSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/collaboration/relations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List cross-app resource relations */
        get: operations["listCollaborationRelations"];
        put?: never;
        /** Create a directed relation between two BusinessResourceRef objects */
        post: operations["createCollaborationRelation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/collaboration/relations/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a resource relation created by the current user or admin */
        delete: operations["deleteCollaborationRelation"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/collaboration/resources/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Batch resolve canonical BusinessResourceRef objects into display metadata */
        post: operations["resolveCollaborationResources"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/collaboration/resources/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Search unified business resources across users, apps, and collaboration tasks */
        post: operations["searchCollaborationResources"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/collaboration/tasks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List cross-app collaboration tasks visible to the authenticated user */
        get: operations["listCollaborationTasks"];
        put?: never;
        /** Create a collaboration task (optionally derived from a message or linked resources) */
        post: operations["createCollaborationTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/collaboration/tasks/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update a collaboration task status, priority, or assignee (creator/assignee/admin only) */
        patch: operations["updateCollaborationTask"];
        trace?: never;
    };
    "/api/v1/diagnostics/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Sign out of the diagnostics app session */
        post: operations["logoutDiagnosticsSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/diagnostics/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get current authenticated diagnostics session status */
        get: operations["getDiagnosticsSession"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/diagnostics/auth/redeem-ticket": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Redeem a one-time SWHI Launch Assertion Ticket for a diagnostics app session cookie */
        post: operations["redeemDiagnosticsLaunchTicket"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/diagnostics/connectivity-check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Run layered connectivity and authentication chain diagnostics across platform, enterprise identity, and production-api BFF */
        post: operations["runDiagnosticsConnectivityCheck"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/diagnostics/overview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get diagnostics overview including auth realm, grants, upstream summary, and safe probe catalog */
        get: operations["getDiagnosticsOverview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/diagnostics/probes/run": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Execute an allowlisted read-only enterprise BFF diagnostic probe */
        post: operations["runDiagnosticsProbe"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/diagnostics/traces": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List recent sanitized BFF proxy trace entries from production-api */
        get: operations["listDiagnosticsTraces"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/ai-tools/commit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm and commit a signed two-phase cross-app AI mutation plan */
        post: operations["commitMeAiMutationPlan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/ai-tools/plans/{planId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Inspect the execution status, lease state, and persisted receipt of a two-phase AI mutation plan */
        get: operations["getMeAiMutationPlanStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/ai/availability": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Query centralized AI Center availability and policy status for Spotlight or a granted app */
        get: operations["getMeAiAvailability"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/app-factory/previews/{previewId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resolve an App Factory preview descriptor for the current user */
        post: operations["resolveAppFactoryPreview"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/apps": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List enabled applications granted to the current user */
        get: operations["listMyApps"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/apps/{appId}/access-ticket": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Issue a gateway access ticket for a granted generated application */
        post: operations["createGeneratedAppAccessTicket"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/avatar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update the current signed-in user avatar configuration */
        patch: operations["updateMyAvatar"];
        trace?: never;
    };
    "/api/v1/me/clipboard": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get current user clipboard pinboards and pinned items */
        get: operations["getMyClipboardState"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/clipboard/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Record or bump a copied item in persistent user clipboard history */
        post: operations["recordMyClipboardHistoryItem"];
        /** Clear all persisted clipboard history items for current user */
        delete: operations["clearMyClipboardHistory"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/clipboard/history/{historyId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a single persisted clipboard history item */
        delete: operations["deleteMyClipboardHistoryItem"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/clipboard/pinboards": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create a new clipboard pinboard for current user */
        post: operations["createMyClipboardPinboard"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/clipboard/pinboards/{pinboardId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a clipboard pinboard and its pinned items */
        delete: operations["deleteMyClipboardPinboard"];
        options?: never;
        head?: never;
        /** Rename, recolor, or reorder a clipboard pinboard */
        patch: operations["updateMyClipboardPinboard"];
        trace?: never;
    };
    "/api/v1/me/clipboard/pins": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Pin a clipboard item into a user pinboard (auto-creates default board if none exists) */
        post: operations["createMyClipboardPin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/clipboard/pins/{pinId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove a pinned clipboard item */
        delete: operations["deleteMyClipboardPin"];
        options?: never;
        head?: never;
        /** Update a pinned clipboard item title, target pinboard, or sort order */
        patch: operations["updateMyClipboardPin"];
        trace?: never;
    };
    "/api/v1/me/clipboard/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update clipboard history retention duration for current user (0 to 30 days) */
        patch: operations["updateMyClipboardSettings"];
        trace?: never;
    };
    "/api/v1/me/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Subscribe to user-scoped real-time invalidation and session lifecycle SSE stream */
        get: operations["streamMyPlatformEvents"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List current user notifications with cursor pagination */
        get: operations["listMyNotifications"];
        put?: never;
        /** Create a notification for the current user */
        post: operations["createMyNotification"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/notifications/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a single notification for the current user */
        delete: operations["deleteMyNotification"];
        options?: never;
        head?: never;
        /** Mark a notification as read or unread */
        patch: operations["patchMyNotification"];
        trace?: never;
    };
    "/api/v1/me/notifications/read-all": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Mark all unread notifications for the current user as read */
        post: operations["markAllMyNotificationsRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/preferences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get current user desktop preferences and revision */
        get: operations["getMyPreferences"];
        /** Update current user desktop preferences with optimistic revision concurrency */
        put: operations["updateMyPreferences"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/spotlight/ai-intent": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resolve a natural-language Spotlight query into an authorized app action preview */
        post: operations["resolveMeSpotlightAiIntent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/spotlight/ai-run": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Execute a context-aware cross-app Spotlight AI query, statistics analysis, or dry-run mutation plan */
        post: operations["runMeSpotlightAi"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/todos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List aggregated actionable business todos across granted applications */
        get: operations["listMyTodos"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/widgets/{widgetId}/data": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Fetch controlled live data for an authorized desktop widget */
        get: operations["getMyWidgetData"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/widgets/catalog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List system and authorized app widgets for the current user */
        get: operations["listMyWidgetsCatalog"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health/live": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Liveness probe */
        get: operations["getHealthLive"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health/ready": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Readiness probe verifying PostgreSQL connectivity */
        get: operations["getHealthReady"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: never;
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listAdminApps: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        apps: {
                            enabled: boolean;
                            id: string;
                            manifest: {
                                accentColor?: string;
                                aiTools?: {
                                    description: string;
                                    examples?: string[];
                                    /**
                                     * @default backend
                                     * @enum {string}
                                     */
                                    executionTarget: "backend" | "client";
                                    id: string;
                                    inputSchema: {
                                        properties: {
                                            [key: string]: {
                                                default?: string | number | boolean;
                                                description: string;
                                                enum?: string[];
                                                maximum?: number;
                                                maxItems?: number;
                                                maxLength?: number;
                                                minimum?: number;
                                                minLength?: number;
                                                /** @enum {string} */
                                                type: "string" | "number" | "integer" | "boolean" | "string_array";
                                            };
                                        };
                                        /** @default [] */
                                        required: string[];
                                    };
                                    /** @enum {string} */
                                    kind: "query" | "mutation" | "ui_action";
                                    requiredPermission?: string;
                                    /**
                                     * @default markdown
                                     * @enum {string}
                                     */
                                    resultRenderer: "file-list" | "stats" | "mutation-plan" | "resource-list" | "markdown";
                                    title: string;
                                }[];
                                /** @default [] */
                                aliases: string[];
                                allowedOrigins: string[];
                                appearance: {
                                    /**
                                     * @default full
                                     * @enum {string}
                                     */
                                    support: "full" | "color" | "mode" | "none";
                                    /**
                                     * @default [
                                     *       "light",
                                     *       "dark"
                                     *     ]
                                     */
                                    supportedModes: ("light" | "dark")[];
                                    /** @default true */
                                    supportsDensity: boolean;
                                    /** @default 3 */
                                    tokenVersion: number;
                                };
                                /** @default [] */
                                capabilities: ("window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist")[];
                                /**
                                 * @default productivity
                                 * @enum {string}
                                 */
                                category: "productivity" | "engineering" | "operations" | "analytics" | "communication" | "utilities" | "testing";
                                /** @default / */
                                defaultRoute: string;
                                /** @default  */
                                description: string;
                                entry: string;
                                icon: string;
                                id: string;
                                name: string;
                                sandbox: {
                                    allowFileActions?: boolean;
                                    /** @default true */
                                    allowForms: boolean;
                                    /** @default true */
                                    allowSameOrigin: boolean;
                                };
                                /** @enum {number} */
                                schemaVersion: 1;
                                sdkVersion: {
                                    max: number;
                                    min: number;
                                };
                                spotlightCommands?: {
                                    description?: string;
                                    group?: string;
                                    id: string;
                                    input?: {
                                        maxLength?: number;
                                        placeholder?: string;
                                        required?: boolean;
                                        submitLabel?: string;
                                    };
                                    /** @default [] */
                                    keywords: string[];
                                    /** @enum {string} */
                                    mode?: "navigate" | "draft";
                                    paramsSchema?: {
                                        [key: string]: {
                                            description?: string;
                                            enumValues?: string[];
                                            required?: boolean;
                                            /**
                                             * @default string
                                             * @enum {string}
                                             */
                                            type: "string" | "number" | "boolean" | "enum";
                                        };
                                    };
                                    /** @enum {string} */
                                    requiredCapability?: "window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist";
                                    requiredPermission?: string;
                                    route: string;
                                    subtitle?: string;
                                    title: string;
                                }[];
                                /**
                                 * @default trusted_internal
                                 * @enum {string}
                                 */
                                trustMode: "trusted_internal" | "restricted_external" | "external_link";
                                version: string;
                                /** @default [] */
                                widgets: {
                                    allowedSizes: ("sm" | "md" | "lg")[];
                                    allowMultiple?: boolean;
                                    configFields?: {
                                        defaultValue?: string | number | boolean;
                                        description?: string;
                                        key: string;
                                        label: string;
                                        options?: {
                                            label: string;
                                            value: string;
                                        }[];
                                        placeholder?: string;
                                        required?: boolean;
                                        /** @enum {string} */
                                        type: "text" | "select" | "boolean" | "number";
                                    }[];
                                    dataProviderKey: string;
                                    /** @enum {string} */
                                    defaultSize: "sm" | "md" | "lg";
                                    /** @default  */
                                    description: string;
                                    id: string;
                                    /** @default 60000 */
                                    refreshIntervalMs: number;
                                    /** @enum {string} */
                                    rendererKind: "metric" | "list" | "timeline" | "progress" | "chart" | "calendar" | "file-list" | "activity" | "quick-actions";
                                    title: string;
                                    views?: {
                                        lg?: {
                                            maxItems?: number;
                                            /** @enum {string} */
                                            renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                            showBreakdown?: boolean;
                                            showDetails?: boolean;
                                            showLocation?: boolean;
                                            showMilestones?: boolean;
                                            showModifiedTime?: boolean;
                                            showOwner?: boolean;
                                        };
                                        md?: {
                                            maxItems?: number;
                                            /** @enum {string} */
                                            renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                            showBreakdown?: boolean;
                                            showDetails?: boolean;
                                            showLocation?: boolean;
                                            showMilestones?: boolean;
                                            showModifiedTime?: boolean;
                                            showOwner?: boolean;
                                        };
                                        sm?: {
                                            maxItems?: number;
                                            /** @enum {string} */
                                            renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                            showBreakdown?: boolean;
                                            showDetails?: boolean;
                                            showLocation?: boolean;
                                            showMilestones?: boolean;
                                            showModifiedTime?: boolean;
                                            showOwner?: boolean;
                                        };
                                    };
                                }[];
                                window: {
                                    /** @default 640 */
                                    defaultHeight: number;
                                    /**
                                     * @default normal
                                     * @enum {string}
                                     */
                                    defaultMode: "normal" | "maximized";
                                    /** @default 960 */
                                    defaultWidth: number;
                                    /** @default true */
                                    maximizable: boolean;
                                    /** @default 320 */
                                    minHeight: number;
                                    /** @default 480 */
                                    minWidth: number;
                                    /** @default true */
                                    resizable: boolean;
                                    /** @default true */
                                    singleton: boolean;
                                };
                            };
                            revision: number;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    upsertAdminApp: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                appId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @default true */
                    enabled?: boolean;
                    manifest: {
                        accentColor?: string;
                        aiTools?: {
                            description: string;
                            examples?: string[];
                            /**
                             * @default backend
                             * @enum {string}
                             */
                            executionTarget?: "backend" | "client";
                            id: string;
                            inputSchema: {
                                properties: {
                                    [key: string]: {
                                        default?: string | number | boolean;
                                        description: string;
                                        enum?: string[];
                                        maximum?: number;
                                        maxItems?: number;
                                        maxLength?: number;
                                        minimum?: number;
                                        minLength?: number;
                                        /** @enum {string} */
                                        type: "string" | "number" | "integer" | "boolean" | "string_array";
                                    };
                                };
                                /** @default [] */
                                required?: string[];
                            };
                            /** @enum {string} */
                            kind: "query" | "mutation" | "ui_action";
                            requiredPermission?: string;
                            /**
                             * @default markdown
                             * @enum {string}
                             */
                            resultRenderer?: "file-list" | "stats" | "mutation-plan" | "resource-list" | "markdown";
                            title: string;
                        }[];
                        /** @default [] */
                        aliases?: string[];
                        allowedOrigins: string[];
                        /** @default {} */
                        appearance?: {
                            /**
                             * @default full
                             * @enum {string}
                             */
                            support?: "full" | "color" | "mode" | "none";
                            /**
                             * @default [
                             *       "light",
                             *       "dark"
                             *     ]
                             */
                            supportedModes?: ("light" | "dark")[];
                            /** @default true */
                            supportsDensity?: boolean;
                            /** @default 3 */
                            tokenVersion?: number;
                        };
                        /** @default [] */
                        capabilities?: ("window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist")[];
                        /**
                         * @default productivity
                         * @enum {string}
                         */
                        category?: "productivity" | "engineering" | "operations" | "analytics" | "communication" | "utilities" | "testing";
                        /** @default / */
                        defaultRoute?: string;
                        /** @default  */
                        description?: string;
                        entry: string;
                        icon: string;
                        id: string;
                        name: string;
                        /** @default {} */
                        sandbox?: {
                            allowFileActions?: boolean;
                            /** @default true */
                            allowForms?: boolean;
                            /** @default true */
                            allowSameOrigin?: boolean;
                        };
                        /** @enum {number} */
                        schemaVersion: 1;
                        sdkVersion: {
                            max: number;
                            min: number;
                        };
                        spotlightCommands?: {
                            description?: string;
                            group?: string;
                            id: string;
                            input?: {
                                maxLength?: number;
                                placeholder?: string;
                                required?: boolean;
                                submitLabel?: string;
                            };
                            /** @default [] */
                            keywords?: string[];
                            /** @enum {string} */
                            mode?: "navigate" | "draft";
                            paramsSchema?: {
                                [key: string]: {
                                    description?: string;
                                    enumValues?: string[];
                                    required?: boolean;
                                    /**
                                     * @default string
                                     * @enum {string}
                                     */
                                    type?: "string" | "number" | "boolean" | "enum";
                                };
                            };
                            /** @enum {string} */
                            requiredCapability?: "window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist";
                            requiredPermission?: string;
                            route: string;
                            subtitle?: string;
                            title: string;
                        }[];
                        /**
                         * @default trusted_internal
                         * @enum {string}
                         */
                        trustMode?: "trusted_internal" | "restricted_external" | "external_link";
                        version: string;
                        /** @default [] */
                        widgets?: {
                            allowedSizes: ("sm" | "md" | "lg")[];
                            allowMultiple?: boolean;
                            configFields?: {
                                defaultValue?: string | number | boolean;
                                description?: string;
                                key: string;
                                label: string;
                                options?: {
                                    label: string;
                                    value: string;
                                }[];
                                placeholder?: string;
                                required?: boolean;
                                /** @enum {string} */
                                type: "text" | "select" | "boolean" | "number";
                            }[];
                            dataProviderKey: string;
                            /** @enum {string} */
                            defaultSize: "sm" | "md" | "lg";
                            /** @default  */
                            description?: string;
                            id: string;
                            /** @default 60000 */
                            refreshIntervalMs?: number;
                            /** @enum {string} */
                            rendererKind: "metric" | "list" | "timeline" | "progress" | "chart" | "calendar" | "file-list" | "activity" | "quick-actions";
                            title: string;
                            views?: {
                                lg?: {
                                    maxItems?: number;
                                    /** @enum {string} */
                                    renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                    showBreakdown?: boolean;
                                    showDetails?: boolean;
                                    showLocation?: boolean;
                                    showMilestones?: boolean;
                                    showModifiedTime?: boolean;
                                    showOwner?: boolean;
                                };
                                md?: {
                                    maxItems?: number;
                                    /** @enum {string} */
                                    renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                    showBreakdown?: boolean;
                                    showDetails?: boolean;
                                    showLocation?: boolean;
                                    showMilestones?: boolean;
                                    showModifiedTime?: boolean;
                                    showOwner?: boolean;
                                };
                                sm?: {
                                    maxItems?: number;
                                    /** @enum {string} */
                                    renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                    showBreakdown?: boolean;
                                    showDetails?: boolean;
                                    showLocation?: boolean;
                                    showMilestones?: boolean;
                                    showModifiedTime?: boolean;
                                    showOwner?: boolean;
                                };
                            };
                        }[];
                        /** @default {} */
                        window?: {
                            /** @default 640 */
                            defaultHeight?: number;
                            /**
                             * @default normal
                             * @enum {string}
                             */
                            defaultMode?: "normal" | "maximized";
                            /** @default 960 */
                            defaultWidth?: number;
                            /** @default true */
                            maximizable?: boolean;
                            /** @default 320 */
                            minHeight?: number;
                            /** @default 480 */
                            minWidth?: number;
                            /** @default true */
                            resizable?: boolean;
                            /** @default true */
                            singleton?: boolean;
                        };
                    };
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        enabled: boolean;
                        id: string;
                        manifest: {
                            accentColor?: string;
                            aiTools?: {
                                description: string;
                                examples?: string[];
                                /**
                                 * @default backend
                                 * @enum {string}
                                 */
                                executionTarget: "backend" | "client";
                                id: string;
                                inputSchema: {
                                    properties: {
                                        [key: string]: {
                                            default?: string | number | boolean;
                                            description: string;
                                            enum?: string[];
                                            maximum?: number;
                                            maxItems?: number;
                                            maxLength?: number;
                                            minimum?: number;
                                            minLength?: number;
                                            /** @enum {string} */
                                            type: "string" | "number" | "integer" | "boolean" | "string_array";
                                        };
                                    };
                                    /** @default [] */
                                    required: string[];
                                };
                                /** @enum {string} */
                                kind: "query" | "mutation" | "ui_action";
                                requiredPermission?: string;
                                /**
                                 * @default markdown
                                 * @enum {string}
                                 */
                                resultRenderer: "file-list" | "stats" | "mutation-plan" | "resource-list" | "markdown";
                                title: string;
                            }[];
                            /** @default [] */
                            aliases: string[];
                            allowedOrigins: string[];
                            appearance: {
                                /**
                                 * @default full
                                 * @enum {string}
                                 */
                                support: "full" | "color" | "mode" | "none";
                                /**
                                 * @default [
                                 *       "light",
                                 *       "dark"
                                 *     ]
                                 */
                                supportedModes: ("light" | "dark")[];
                                /** @default true */
                                supportsDensity: boolean;
                                /** @default 3 */
                                tokenVersion: number;
                            };
                            /** @default [] */
                            capabilities: ("window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist")[];
                            /**
                             * @default productivity
                             * @enum {string}
                             */
                            category: "productivity" | "engineering" | "operations" | "analytics" | "communication" | "utilities" | "testing";
                            /** @default / */
                            defaultRoute: string;
                            /** @default  */
                            description: string;
                            entry: string;
                            icon: string;
                            id: string;
                            name: string;
                            sandbox: {
                                allowFileActions?: boolean;
                                /** @default true */
                                allowForms: boolean;
                                /** @default true */
                                allowSameOrigin: boolean;
                            };
                            /** @enum {number} */
                            schemaVersion: 1;
                            sdkVersion: {
                                max: number;
                                min: number;
                            };
                            spotlightCommands?: {
                                description?: string;
                                group?: string;
                                id: string;
                                input?: {
                                    maxLength?: number;
                                    placeholder?: string;
                                    required?: boolean;
                                    submitLabel?: string;
                                };
                                /** @default [] */
                                keywords: string[];
                                /** @enum {string} */
                                mode?: "navigate" | "draft";
                                paramsSchema?: {
                                    [key: string]: {
                                        description?: string;
                                        enumValues?: string[];
                                        required?: boolean;
                                        /**
                                         * @default string
                                         * @enum {string}
                                         */
                                        type: "string" | "number" | "boolean" | "enum";
                                    };
                                };
                                /** @enum {string} */
                                requiredCapability?: "window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist";
                                requiredPermission?: string;
                                route: string;
                                subtitle?: string;
                                title: string;
                            }[];
                            /**
                             * @default trusted_internal
                             * @enum {string}
                             */
                            trustMode: "trusted_internal" | "restricted_external" | "external_link";
                            version: string;
                            /** @default [] */
                            widgets: {
                                allowedSizes: ("sm" | "md" | "lg")[];
                                allowMultiple?: boolean;
                                configFields?: {
                                    defaultValue?: string | number | boolean;
                                    description?: string;
                                    key: string;
                                    label: string;
                                    options?: {
                                        label: string;
                                        value: string;
                                    }[];
                                    placeholder?: string;
                                    required?: boolean;
                                    /** @enum {string} */
                                    type: "text" | "select" | "boolean" | "number";
                                }[];
                                dataProviderKey: string;
                                /** @enum {string} */
                                defaultSize: "sm" | "md" | "lg";
                                /** @default  */
                                description: string;
                                id: string;
                                /** @default 60000 */
                                refreshIntervalMs: number;
                                /** @enum {string} */
                                rendererKind: "metric" | "list" | "timeline" | "progress" | "chart" | "calendar" | "file-list" | "activity" | "quick-actions";
                                title: string;
                                views?: {
                                    lg?: {
                                        maxItems?: number;
                                        /** @enum {string} */
                                        renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                        showBreakdown?: boolean;
                                        showDetails?: boolean;
                                        showLocation?: boolean;
                                        showMilestones?: boolean;
                                        showModifiedTime?: boolean;
                                        showOwner?: boolean;
                                    };
                                    md?: {
                                        maxItems?: number;
                                        /** @enum {string} */
                                        renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                        showBreakdown?: boolean;
                                        showDetails?: boolean;
                                        showLocation?: boolean;
                                        showMilestones?: boolean;
                                        showModifiedTime?: boolean;
                                        showOwner?: boolean;
                                    };
                                    sm?: {
                                        maxItems?: number;
                                        /** @enum {string} */
                                        renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                        showBreakdown?: boolean;
                                        showDetails?: boolean;
                                        showLocation?: boolean;
                                        showMilestones?: boolean;
                                        showModifiedTime?: boolean;
                                        showOwner?: boolean;
                                    };
                                };
                            }[];
                            window: {
                                /** @default 640 */
                                defaultHeight: number;
                                /**
                                 * @default normal
                                 * @enum {string}
                                 */
                                defaultMode: "normal" | "maximized";
                                /** @default 960 */
                                defaultWidth: number;
                                /** @default true */
                                maximizable: boolean;
                                /** @default 320 */
                                minHeight: number;
                                /** @default 480 */
                                minWidth: number;
                                /** @default true */
                                resizable: boolean;
                                /** @default true */
                                singleton: boolean;
                            };
                        };
                        revision: number;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    upsertAdminGrant: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @default [] */
                    allowedCapabilities?: ("window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist")[];
                    appId: string;
                    /** Format: uuid */
                    userId: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        ok: true;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    revokeAdminGrant: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    appId: string;
                    /** Format: uuid */
                    userId: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        ok: true;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateAdminStorageBackend: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    activeBackend: "wg_oss" | "s3" | "posix";
                    /** Format: uuid */
                    backendId?: string;
                    s3?: {
                        accessKeyId: string;
                        bucket: string;
                        /** Format: uri */
                        endpoint: string;
                        /** @default true */
                        forcePathStyle?: boolean;
                        /** @default us-east-1 */
                        region?: string;
                        secretAccessKey?: string;
                    };
                    /** @enum {string} */
                    s3Profile?: "primary" | "custom";
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        activeEditLocks: number;
                        activeResourceLinks: number;
                        backendConfig?: {
                            /** @enum {string} */
                            activeBackend: "wg_oss" | "s3" | "posix";
                            /** @enum {string} */
                            activeS3Profile?: "primary" | "custom";
                            primaryS3Bucket?: string | null;
                            primaryS3Configured?: boolean;
                            primaryS3EndpointHost?: string | null;
                            s3AccessKeyId: string | null;
                            s3Bucket: string | null;
                            s3Configured: boolean;
                            s3Endpoint: string | null;
                            s3ForcePathStyle: boolean;
                            s3HasSecretAccessKey: boolean;
                            s3Region: string | null;
                            wgOssConfigured: boolean;
                            wgOssEndpointHost: string | null;
                        };
                        backendRuntime?: {
                            availableBytes?: number;
                            backendType?: string | null;
                            /** @enum {string} */
                            backing: "directory" | "mount" | "s3" | "wg_oss";
                            capacityBytes?: number;
                            clusterObjectBytes?: number;
                            offlineDisks?: number;
                            onlineDisks?: number;
                            serverVersion?: string | null;
                            /** @enum {string} */
                            status: "online" | "degraded" | "offline";
                            totalBuckets?: number;
                            totalObjects?: number;
                            usagePercent?: number;
                            usedBytes?: number;
                        };
                        blobMetrics?: {
                            activeBlobBytes: number;
                            activeBlobs: number;
                            destroyedBlobs: number;
                            detachedNodes: number;
                            orphanedBlobBytes: number;
                            orphanedBlobs: number;
                            unhashedBlobs: number;
                            unlocatedBlobs: number;
                        };
                        checkedAt: string;
                        errorMessage?: string | null;
                        locations: {
                            activeBytes: number;
                            activeFileCount: number;
                            adapterKind: string;
                            availableBytes?: number;
                            /** @enum {string} */
                            backing: "directory" | "mount" | "s3" | "wg_oss";
                            capacityBytes?: number;
                            category: string;
                            enabled: boolean;
                            id: string;
                            mode: string;
                            name: string;
                            quotaBytes?: number | null;
                            readOnly: boolean;
                            /** @enum {string} */
                            status: "online" | "degraded" | "offline";
                            storageBackendId?: string | null;
                            storageBackendLabel?: string | null;
                            storageBucket?: string | null;
                        }[];
                        /** @enum {string} */
                        managedBackend: "wg_oss" | "s3" | "posix";
                        maxUploadBytes: number;
                        projectSpaceCount: number;
                        registeredBackends?: {
                            activeBlobBytes: number;
                            activeBlobCount: number;
                            bucket?: string | null;
                            endpointHost?: string | null;
                            /** Format: uuid */
                            id: string;
                            identityKey: string;
                            isDefault?: boolean;
                            /** @enum {string} */
                            kind: "wg_oss" | "s3" | "posix";
                            label: string;
                            orphanedBlobCount: number;
                            /** @enum {string} */
                            state: "active" | "readonly" | "retired";
                        }[];
                        /** @default [] */
                        remoteLocations: {
                            /**
                             * @default per_user
                             * @enum {string}
                             */
                            authMode: "per_user" | "guest";
                            /** @default  */
                            basePath: string;
                            baseUrl?: string | null;
                            connectedUsers?: number;
                            /** @default  */
                            defaultDomain: string;
                            /** @default  */
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            host?: string | null;
                            id: string;
                            name: string;
                            port?: number | null;
                            /** @enum {string} */
                            protocol: "synology" | "smb";
                            share?: string | null;
                            /** @default 50 */
                            sortOrder: number;
                            /** @enum {string} */
                            status?: "online" | "degraded" | "offline";
                            updatedAt?: string;
                        }[];
                        retentionCounts: {
                            archived: number;
                            pendingSubmission: number;
                            pinnedSubmission: number;
                            standard: number;
                        };
                        routedSubtrees?: {
                            activeFileCount: number;
                            locationId: string;
                            name: string;
                            /** Format: uuid */
                            nodeId: string;
                            quotaBytes: number | null;
                            storageBackendId: string | null;
                            storageBackendLabel: string | null;
                            storageBucket: string | null;
                            usedBytes: number;
                            virtualPath: string;
                        }[];
                        s3Bucket?: string | null;
                        s3EndpointHost?: string | null;
                        serviceAvailable: boolean;
                        totalActiveFiles: number;
                        totalManagedBytes: number;
                        trashedFiles: number;
                        wgOssEndpointHost?: string | null;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    testAdminStorageBackend: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    activeBackend: "wg_oss" | "s3" | "posix";
                    /** Format: uuid */
                    backendId?: string;
                    s3?: {
                        accessKeyId: string;
                        bucket: string;
                        /** Format: uri */
                        endpoint: string;
                        /** @default true */
                        forcePathStyle?: boolean;
                        /** @default us-east-1 */
                        region?: string;
                        secretAccessKey?: string;
                    };
                    /** @enum {string} */
                    s3Profile?: "primary" | "custom";
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        availableBytes?: number;
                        capacityBytes?: number;
                        message: string;
                        offlineDisks?: number;
                        ok: boolean;
                        onlineDisks?: number;
                        serverVersion?: string | null;
                        /** @enum {string} */
                        status: "online" | "degraded" | "offline";
                        usagePercent?: number;
                        usedBytes?: number;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    registerAdminDomainS3Backend: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @default true */
                    applyLifecycleRule?: boolean;
                    bucket: string;
                    /** @default true */
                    createBucketIfMissing?: boolean;
                    label?: string;
                    s3?: {
                        accessKeyId: string;
                        /** Format: uri */
                        endpoint: string;
                        /** @default true */
                        forcePathStyle?: boolean;
                        /** @default us-east-1 */
                        region?: string;
                        secretAccessKey?: string;
                    };
                    /** @default false */
                    setAsDefault?: boolean;
                    /** @default true */
                    usePrimaryCredentials?: boolean;
                };
            };
        };
        responses: {
            /** @description Default Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        activeEditLocks: number;
                        activeResourceLinks: number;
                        backendConfig?: {
                            /** @enum {string} */
                            activeBackend: "wg_oss" | "s3" | "posix";
                            /** @enum {string} */
                            activeS3Profile?: "primary" | "custom";
                            primaryS3Bucket?: string | null;
                            primaryS3Configured?: boolean;
                            primaryS3EndpointHost?: string | null;
                            s3AccessKeyId: string | null;
                            s3Bucket: string | null;
                            s3Configured: boolean;
                            s3Endpoint: string | null;
                            s3ForcePathStyle: boolean;
                            s3HasSecretAccessKey: boolean;
                            s3Region: string | null;
                            wgOssConfigured: boolean;
                            wgOssEndpointHost: string | null;
                        };
                        backendRuntime?: {
                            availableBytes?: number;
                            backendType?: string | null;
                            /** @enum {string} */
                            backing: "directory" | "mount" | "s3" | "wg_oss";
                            capacityBytes?: number;
                            clusterObjectBytes?: number;
                            offlineDisks?: number;
                            onlineDisks?: number;
                            serverVersion?: string | null;
                            /** @enum {string} */
                            status: "online" | "degraded" | "offline";
                            totalBuckets?: number;
                            totalObjects?: number;
                            usagePercent?: number;
                            usedBytes?: number;
                        };
                        blobMetrics?: {
                            activeBlobBytes: number;
                            activeBlobs: number;
                            destroyedBlobs: number;
                            detachedNodes: number;
                            orphanedBlobBytes: number;
                            orphanedBlobs: number;
                            unhashedBlobs: number;
                            unlocatedBlobs: number;
                        };
                        checkedAt: string;
                        errorMessage?: string | null;
                        locations: {
                            activeBytes: number;
                            activeFileCount: number;
                            adapterKind: string;
                            availableBytes?: number;
                            /** @enum {string} */
                            backing: "directory" | "mount" | "s3" | "wg_oss";
                            capacityBytes?: number;
                            category: string;
                            enabled: boolean;
                            id: string;
                            mode: string;
                            name: string;
                            quotaBytes?: number | null;
                            readOnly: boolean;
                            /** @enum {string} */
                            status: "online" | "degraded" | "offline";
                            storageBackendId?: string | null;
                            storageBackendLabel?: string | null;
                            storageBucket?: string | null;
                        }[];
                        /** @enum {string} */
                        managedBackend: "wg_oss" | "s3" | "posix";
                        maxUploadBytes: number;
                        projectSpaceCount: number;
                        registeredBackends?: {
                            activeBlobBytes: number;
                            activeBlobCount: number;
                            bucket?: string | null;
                            endpointHost?: string | null;
                            /** Format: uuid */
                            id: string;
                            identityKey: string;
                            isDefault?: boolean;
                            /** @enum {string} */
                            kind: "wg_oss" | "s3" | "posix";
                            label: string;
                            orphanedBlobCount: number;
                            /** @enum {string} */
                            state: "active" | "readonly" | "retired";
                        }[];
                        /** @default [] */
                        remoteLocations: {
                            /**
                             * @default per_user
                             * @enum {string}
                             */
                            authMode: "per_user" | "guest";
                            /** @default  */
                            basePath: string;
                            baseUrl?: string | null;
                            connectedUsers?: number;
                            /** @default  */
                            defaultDomain: string;
                            /** @default  */
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            host?: string | null;
                            id: string;
                            name: string;
                            port?: number | null;
                            /** @enum {string} */
                            protocol: "synology" | "smb";
                            share?: string | null;
                            /** @default 50 */
                            sortOrder: number;
                            /** @enum {string} */
                            status?: "online" | "degraded" | "offline";
                            updatedAt?: string;
                        }[];
                        retentionCounts: {
                            archived: number;
                            pendingSubmission: number;
                            pinnedSubmission: number;
                            standard: number;
                        };
                        routedSubtrees?: {
                            activeFileCount: number;
                            locationId: string;
                            name: string;
                            /** Format: uuid */
                            nodeId: string;
                            quotaBytes: number | null;
                            storageBackendId: string | null;
                            storageBackendLabel: string | null;
                            storageBucket: string | null;
                            usedBytes: number;
                            virtualPath: string;
                        }[];
                        s3Bucket?: string | null;
                        s3EndpointHost?: string | null;
                        serviceAvailable: boolean;
                        totalActiveFiles: number;
                        totalManagedBytes: number;
                        trashedFiles: number;
                        wgOssEndpointHost?: string | null;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    destroyAdminStorageBlob: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                blobId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {boolean} */
                    confirmDestroy: true;
                    /** @default false */
                    overrideRetention?: boolean;
                    reason: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        affectedVersions: number;
                        /** Format: uuid */
                        blobId: string;
                        externalRefs: {
                            externalId: string;
                            system: string;
                            upstreamDeleted: boolean;
                        }[];
                        physicalDeleted: boolean;
                        queuedForRetry: boolean;
                        /** @enum {string} */
                        state: "destroyed";
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    locateAdminStorageBlobs: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    cursor?: {
                        afterCreatedAt: string;
                        /** Format: uuid */
                        afterId: string;
                    } | null;
                    /** @default false */
                    dryRun?: boolean;
                    /** @default 200 */
                    limit?: number;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ambiguousCount: number;
                        ambiguousKeys: string[];
                        dryRun: boolean;
                        locatedCount: number;
                        missingCount: number;
                        missingKeys: string[];
                        nextCursor: {
                            afterCreatedAt: string;
                            /** Format: uuid */
                            afterId: string;
                        } | null;
                        scannedCount: number;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    lookupAdminStorageBlobs: {
        parameters: {
            query: {
                query: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            backendLabel: string | null;
                            /** Format: uuid */
                            blobId: string;
                            protectedVersionCount: number;
                            sampleFileNames: string[];
                            sha256: string | null;
                            sizeBytes: number;
                            /** @enum {string} */
                            state: "active" | "orphaned" | "deleting" | "deleted" | "destroyed";
                            versionCount: number;
                        }[];
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    reconcileAdminStorageOrphans: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    backendIdentityKey?: string;
                    /** @default true */
                    dryRun?: boolean;
                    maxDeletes?: number;
                    minAgeMs?: number;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        backends: {
                            /** Format: uuid */
                            backendId: string;
                            deletedCount: number;
                            failedKeys: string[];
                            identityKey: string;
                            inflightSkippedCount: number;
                            /** @enum {string} */
                            kind: "posix" | "s3";
                            orphanKeys: string[];
                            recentSkippedCount: number;
                            totalPhysicalObjects: number;
                        }[];
                        dryRun: boolean;
                        minAgeMs: number;
                        totalDeleted: number;
                        totalOrphansFound: number;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateAdminLocationStoragePolicy: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                locationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    quotaBytes?: number | null;
                    storageBackendId: string | null;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        activeEditLocks: number;
                        activeResourceLinks: number;
                        backendConfig?: {
                            /** @enum {string} */
                            activeBackend: "wg_oss" | "s3" | "posix";
                            /** @enum {string} */
                            activeS3Profile?: "primary" | "custom";
                            primaryS3Bucket?: string | null;
                            primaryS3Configured?: boolean;
                            primaryS3EndpointHost?: string | null;
                            s3AccessKeyId: string | null;
                            s3Bucket: string | null;
                            s3Configured: boolean;
                            s3Endpoint: string | null;
                            s3ForcePathStyle: boolean;
                            s3HasSecretAccessKey: boolean;
                            s3Region: string | null;
                            wgOssConfigured: boolean;
                            wgOssEndpointHost: string | null;
                        };
                        backendRuntime?: {
                            availableBytes?: number;
                            backendType?: string | null;
                            /** @enum {string} */
                            backing: "directory" | "mount" | "s3" | "wg_oss";
                            capacityBytes?: number;
                            clusterObjectBytes?: number;
                            offlineDisks?: number;
                            onlineDisks?: number;
                            serverVersion?: string | null;
                            /** @enum {string} */
                            status: "online" | "degraded" | "offline";
                            totalBuckets?: number;
                            totalObjects?: number;
                            usagePercent?: number;
                            usedBytes?: number;
                        };
                        blobMetrics?: {
                            activeBlobBytes: number;
                            activeBlobs: number;
                            destroyedBlobs: number;
                            detachedNodes: number;
                            orphanedBlobBytes: number;
                            orphanedBlobs: number;
                            unhashedBlobs: number;
                            unlocatedBlobs: number;
                        };
                        checkedAt: string;
                        errorMessage?: string | null;
                        locations: {
                            activeBytes: number;
                            activeFileCount: number;
                            adapterKind: string;
                            availableBytes?: number;
                            /** @enum {string} */
                            backing: "directory" | "mount" | "s3" | "wg_oss";
                            capacityBytes?: number;
                            category: string;
                            enabled: boolean;
                            id: string;
                            mode: string;
                            name: string;
                            quotaBytes?: number | null;
                            readOnly: boolean;
                            /** @enum {string} */
                            status: "online" | "degraded" | "offline";
                            storageBackendId?: string | null;
                            storageBackendLabel?: string | null;
                            storageBucket?: string | null;
                        }[];
                        /** @enum {string} */
                        managedBackend: "wg_oss" | "s3" | "posix";
                        maxUploadBytes: number;
                        projectSpaceCount: number;
                        registeredBackends?: {
                            activeBlobBytes: number;
                            activeBlobCount: number;
                            bucket?: string | null;
                            endpointHost?: string | null;
                            /** Format: uuid */
                            id: string;
                            identityKey: string;
                            isDefault?: boolean;
                            /** @enum {string} */
                            kind: "wg_oss" | "s3" | "posix";
                            label: string;
                            orphanedBlobCount: number;
                            /** @enum {string} */
                            state: "active" | "readonly" | "retired";
                        }[];
                        /** @default [] */
                        remoteLocations: {
                            /**
                             * @default per_user
                             * @enum {string}
                             */
                            authMode: "per_user" | "guest";
                            /** @default  */
                            basePath: string;
                            baseUrl?: string | null;
                            connectedUsers?: number;
                            /** @default  */
                            defaultDomain: string;
                            /** @default  */
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            host?: string | null;
                            id: string;
                            name: string;
                            port?: number | null;
                            /** @enum {string} */
                            protocol: "synology" | "smb";
                            share?: string | null;
                            /** @default 50 */
                            sortOrder: number;
                            /** @enum {string} */
                            status?: "online" | "degraded" | "offline";
                            updatedAt?: string;
                        }[];
                        retentionCounts: {
                            archived: number;
                            pendingSubmission: number;
                            pinnedSubmission: number;
                            standard: number;
                        };
                        routedSubtrees?: {
                            activeFileCount: number;
                            locationId: string;
                            name: string;
                            /** Format: uuid */
                            nodeId: string;
                            quotaBytes: number | null;
                            storageBackendId: string | null;
                            storageBackendLabel: string | null;
                            storageBucket: string | null;
                            usedBytes: number;
                            virtualPath: string;
                        }[];
                        s3Bucket?: string | null;
                        s3EndpointHost?: string | null;
                        serviceAvailable: boolean;
                        totalActiveFiles: number;
                        totalManagedBytes: number;
                        trashedFiles: number;
                        wgOssEndpointHost?: string | null;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateAdminNodeStoragePolicy: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                nodeId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    quotaBytes?: number | null;
                    storageBackendId?: string | null;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        effectiveBackendId: string | null;
                        effectiveBackendLabel: string | null;
                        effectiveBucket: string | null;
                        effectiveQuotaBytes: number | null;
                        explicitBackendId: string | null;
                        explicitQuotaBytes: number | null;
                        subtreeUsedBytes?: number;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    getAdminStorageOverview: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        activeEditLocks: number;
                        activeResourceLinks: number;
                        backendConfig?: {
                            /** @enum {string} */
                            activeBackend: "wg_oss" | "s3" | "posix";
                            /** @enum {string} */
                            activeS3Profile?: "primary" | "custom";
                            primaryS3Bucket?: string | null;
                            primaryS3Configured?: boolean;
                            primaryS3EndpointHost?: string | null;
                            s3AccessKeyId: string | null;
                            s3Bucket: string | null;
                            s3Configured: boolean;
                            s3Endpoint: string | null;
                            s3ForcePathStyle: boolean;
                            s3HasSecretAccessKey: boolean;
                            s3Region: string | null;
                            wgOssConfigured: boolean;
                            wgOssEndpointHost: string | null;
                        };
                        backendRuntime?: {
                            availableBytes?: number;
                            backendType?: string | null;
                            /** @enum {string} */
                            backing: "directory" | "mount" | "s3" | "wg_oss";
                            capacityBytes?: number;
                            clusterObjectBytes?: number;
                            offlineDisks?: number;
                            onlineDisks?: number;
                            serverVersion?: string | null;
                            /** @enum {string} */
                            status: "online" | "degraded" | "offline";
                            totalBuckets?: number;
                            totalObjects?: number;
                            usagePercent?: number;
                            usedBytes?: number;
                        };
                        blobMetrics?: {
                            activeBlobBytes: number;
                            activeBlobs: number;
                            destroyedBlobs: number;
                            detachedNodes: number;
                            orphanedBlobBytes: number;
                            orphanedBlobs: number;
                            unhashedBlobs: number;
                            unlocatedBlobs: number;
                        };
                        checkedAt: string;
                        errorMessage?: string | null;
                        locations: {
                            activeBytes: number;
                            activeFileCount: number;
                            adapterKind: string;
                            availableBytes?: number;
                            /** @enum {string} */
                            backing: "directory" | "mount" | "s3" | "wg_oss";
                            capacityBytes?: number;
                            category: string;
                            enabled: boolean;
                            id: string;
                            mode: string;
                            name: string;
                            quotaBytes?: number | null;
                            readOnly: boolean;
                            /** @enum {string} */
                            status: "online" | "degraded" | "offline";
                            storageBackendId?: string | null;
                            storageBackendLabel?: string | null;
                            storageBucket?: string | null;
                        }[];
                        /** @enum {string} */
                        managedBackend: "wg_oss" | "s3" | "posix";
                        maxUploadBytes: number;
                        projectSpaceCount: number;
                        registeredBackends?: {
                            activeBlobBytes: number;
                            activeBlobCount: number;
                            bucket?: string | null;
                            endpointHost?: string | null;
                            /** Format: uuid */
                            id: string;
                            identityKey: string;
                            isDefault?: boolean;
                            /** @enum {string} */
                            kind: "wg_oss" | "s3" | "posix";
                            label: string;
                            orphanedBlobCount: number;
                            /** @enum {string} */
                            state: "active" | "readonly" | "retired";
                        }[];
                        /** @default [] */
                        remoteLocations: {
                            /**
                             * @default per_user
                             * @enum {string}
                             */
                            authMode: "per_user" | "guest";
                            /** @default  */
                            basePath: string;
                            baseUrl?: string | null;
                            connectedUsers?: number;
                            /** @default  */
                            defaultDomain: string;
                            /** @default  */
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            host?: string | null;
                            id: string;
                            name: string;
                            port?: number | null;
                            /** @enum {string} */
                            protocol: "synology" | "smb";
                            share?: string | null;
                            /** @default 50 */
                            sortOrder: number;
                            /** @enum {string} */
                            status?: "online" | "degraded" | "offline";
                            updatedAt?: string;
                        }[];
                        retentionCounts: {
                            archived: number;
                            pendingSubmission: number;
                            pinnedSubmission: number;
                            standard: number;
                        };
                        routedSubtrees?: {
                            activeFileCount: number;
                            locationId: string;
                            name: string;
                            /** Format: uuid */
                            nodeId: string;
                            quotaBytes: number | null;
                            storageBackendId: string | null;
                            storageBackendLabel: string | null;
                            storageBucket: string | null;
                            usedBytes: number;
                            virtualPath: string;
                        }[];
                        s3Bucket?: string | null;
                        s3EndpointHost?: string | null;
                        serviceAvailable: boolean;
                        totalActiveFiles: number;
                        totalManagedBytes: number;
                        trashedFiles: number;
                        wgOssEndpointHost?: string | null;
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    createAdminNasLocation: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: uri */
                    baseUrl: string;
                    /** @default  */
                    description?: string;
                    /** @default true */
                    enabled?: boolean;
                    id?: string;
                    name: string;
                    /** @enum {string} */
                    protocol: "synology";
                    /** @default 50 */
                    sortOrder?: number;
                } | {
                    /**
                     * @default per_user
                     * @enum {string}
                     */
                    authMode?: "per_user" | "guest";
                    /** @default  */
                    basePath?: string;
                    /** @default  */
                    defaultDomain?: string;
                    /** @default  */
                    description?: string;
                    /** @default true */
                    enabled?: boolean;
                    host: string;
                    id?: string;
                    name: string;
                    /** @default 445 */
                    port?: number;
                    /** @enum {string} */
                    protocol: "smb";
                    share: string;
                    /** @default 50 */
                    sortOrder?: number;
                };
            };
        };
        responses: {
            /** @description Default Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        location: {
                            /**
                             * @default per_user
                             * @enum {string}
                             */
                            authMode: "per_user" | "guest";
                            /** @default  */
                            basePath: string;
                            baseUrl?: string | null;
                            connectedUsers?: number;
                            /** @default  */
                            defaultDomain: string;
                            /** @default  */
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            host?: string | null;
                            id: string;
                            name: string;
                            port?: number | null;
                            /** @enum {string} */
                            protocol: "synology" | "smb";
                            share?: string | null;
                            /** @default 50 */
                            sortOrder: number;
                            /** @enum {string} */
                            status?: "online" | "degraded" | "offline";
                            updatedAt?: string;
                        };
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateAdminNasLocation: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                locationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: uri */
                    baseUrl: string;
                    /** @default  */
                    description?: string;
                    /** @default true */
                    enabled?: boolean;
                    id?: string;
                    name: string;
                    /** @enum {string} */
                    protocol: "synology";
                    /** @default 50 */
                    sortOrder?: number;
                } | {
                    /**
                     * @default per_user
                     * @enum {string}
                     */
                    authMode?: "per_user" | "guest";
                    /** @default  */
                    basePath?: string;
                    /** @default  */
                    defaultDomain?: string;
                    /** @default  */
                    description?: string;
                    /** @default true */
                    enabled?: boolean;
                    host: string;
                    id?: string;
                    name: string;
                    /** @default 445 */
                    port?: number;
                    /** @enum {string} */
                    protocol: "smb";
                    share: string;
                    /** @default 50 */
                    sortOrder?: number;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        location: {
                            /**
                             * @default per_user
                             * @enum {string}
                             */
                            authMode: "per_user" | "guest";
                            /** @default  */
                            basePath: string;
                            baseUrl?: string | null;
                            connectedUsers?: number;
                            /** @default  */
                            defaultDomain: string;
                            /** @default  */
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            host?: string | null;
                            id: string;
                            name: string;
                            port?: number | null;
                            /** @enum {string} */
                            protocol: "synology" | "smb";
                            share?: string | null;
                            /** @default 50 */
                            sortOrder: number;
                            /** @enum {string} */
                            status?: "online" | "degraded" | "offline";
                            updatedAt?: string;
                        };
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    deleteAdminNasLocation: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                locationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        deleted: boolean;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    testAdminNasLocation: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    credentials?: {
                        domain?: string;
                        password: string;
                        username: string;
                    };
                    location: {
                        /** Format: uri */
                        baseUrl: string;
                        /** @default  */
                        description?: string;
                        /** @default true */
                        enabled?: boolean;
                        id?: string;
                        name: string;
                        /** @enum {string} */
                        protocol: "synology";
                        /** @default 50 */
                        sortOrder?: number;
                    } | {
                        /**
                         * @default per_user
                         * @enum {string}
                         */
                        authMode?: "per_user" | "guest";
                        /** @default  */
                        basePath?: string;
                        /** @default  */
                        defaultDomain?: string;
                        /** @default  */
                        description?: string;
                        /** @default true */
                        enabled?: boolean;
                        host: string;
                        id?: string;
                        name: string;
                        /** @default 445 */
                        port?: number;
                        /** @enum {string} */
                        protocol: "smb";
                        share: string;
                        /** @default 50 */
                        sortOrder?: number;
                    };
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        availableBytes?: number;
                        capacityBytes?: number;
                        message: string;
                        offlineDisks?: number;
                        ok: boolean;
                        onlineDisks?: number;
                        serverVersion?: string | null;
                        /** @enum {string} */
                        status: "online" | "degraded" | "offline";
                        usagePercent?: number;
                        usedBytes?: number;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    listAdminUsers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        users: {
                            avatar?: ({
                                /** @enum {string} */
                                kind: "monogram";
                            } | {
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                accessory: "none" | "squareGlasses" | "roundGlasses" | "goldGlasses" | "sunglasses" | "earrings" | "bandaid" | "whiskers";
                                /**
                                 * @default sky
                                 * @enum {string}
                                 */
                                background: "sky" | "mint" | "peach" | "lavender" | "butter" | "rose" | "slate" | "ice" | "sage" | "dusk";
                                /** @enum {string} */
                                backHair: "bob" | "shortNeat" | "shortFluffy" | "buzzCrop" | "wavyMedium" | "shoulder" | "ponytail" | "twinBuns";
                                /**
                                 * @default soft
                                 * @enum {string}
                                 */
                                blush: "soft" | "subtle" | "none";
                                /**
                                 * @default navy
                                 * @enum {string}
                                 */
                                eyeColor: "navy" | "charcoal" | "espresso" | "cobalt" | "emerald" | "amber" | "plum" | "rose" | "teal" | "slate";
                                /**
                                 * @default classic
                                 * @enum {string}
                                 */
                                eyeStyle: "classic" | "bright" | "gentle" | "cool";
                                /** @enum {string} */
                                frontHair: "straightBob" | "centerPart" | "airyBangs" | "sideSweep" | "commaBangs" | "shortFringe" | "sweptBack" | "ahoge";
                                /** @enum {string} */
                                hairColor: "slate" | "midnight" | "espresso" | "chestnut" | "honey" | "cobalt" | "sage" | "coral" | "plum" | "silver";
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                headwear: "none" | "hardHat" | "cap" | "beanie" | "beret" | "headphones" | "catEars" | "bearEars" | "waterClip" | "ribbon";
                                /** @enum {string} */
                                kind: "bot";
                                /**
                                 * @default ivory
                                 * @enum {string}
                                 */
                                skinTone: "ivory" | "porcelain" | "peach" | "warmBeige" | "tan" | "deepBrown";
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                version: 1;
                            } | {
                                /** @enum {string} */
                                kind: "waterline";
                                /** @enum {string} */
                                portrait: "current" | "spring" | "summit" | "sunset" | "survey" | "iris" | "forest" | "tide";
                                /** @enum {number} */
                                version: 1;
                            }) | null;
                            avatarRevision?: number;
                            displayName: string;
                            enterpriseLogin?: string;
                            /** Format: uuid */
                            id: string;
                            login: string;
                            roles: ("platform_admin" | "employee")[];
                            /** @enum {string} */
                            status: "active" | "disabled";
                            systemPermissions?: string[];
                        }[];
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    createAdminUser: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    displayName: string;
                    login: string;
                    password: string;
                    /**
                     * @default [
                     *       "employee"
                     *     ]
                     */
                    roles?: ("platform_admin" | "employee")[];
                };
            };
        };
        responses: {
            /** @description Default Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        avatar?: ({
                            /** @enum {string} */
                            kind: "monogram";
                        } | {
                            /**
                             * @default none
                             * @enum {string}
                             */
                            accessory: "none" | "squareGlasses" | "roundGlasses" | "goldGlasses" | "sunglasses" | "earrings" | "bandaid" | "whiskers";
                            /**
                             * @default sky
                             * @enum {string}
                             */
                            background: "sky" | "mint" | "peach" | "lavender" | "butter" | "rose" | "slate" | "ice" | "sage" | "dusk";
                            /** @enum {string} */
                            backHair: "bob" | "shortNeat" | "shortFluffy" | "buzzCrop" | "wavyMedium" | "shoulder" | "ponytail" | "twinBuns";
                            /**
                             * @default soft
                             * @enum {string}
                             */
                            blush: "soft" | "subtle" | "none";
                            /**
                             * @default navy
                             * @enum {string}
                             */
                            eyeColor: "navy" | "charcoal" | "espresso" | "cobalt" | "emerald" | "amber" | "plum" | "rose" | "teal" | "slate";
                            /**
                             * @default classic
                             * @enum {string}
                             */
                            eyeStyle: "classic" | "bright" | "gentle" | "cool";
                            /** @enum {string} */
                            frontHair: "straightBob" | "centerPart" | "airyBangs" | "sideSweep" | "commaBangs" | "shortFringe" | "sweptBack" | "ahoge";
                            /** @enum {string} */
                            hairColor: "slate" | "midnight" | "espresso" | "chestnut" | "honey" | "cobalt" | "sage" | "coral" | "plum" | "silver";
                            /**
                             * @default none
                             * @enum {string}
                             */
                            headwear: "none" | "hardHat" | "cap" | "beanie" | "beret" | "headphones" | "catEars" | "bearEars" | "waterClip" | "ribbon";
                            /** @enum {string} */
                            kind: "bot";
                            /**
                             * @default ivory
                             * @enum {string}
                             */
                            skinTone: "ivory" | "porcelain" | "peach" | "warmBeige" | "tan" | "deepBrown";
                            /**
                             * @default 1
                             * @enum {number}
                             */
                            version: 1;
                        } | {
                            /** @enum {string} */
                            kind: "waterline";
                            /** @enum {string} */
                            portrait: "current" | "spring" | "summit" | "sunset" | "survey" | "iris" | "forest" | "tide";
                            /** @enum {number} */
                            version: 1;
                        }) | null;
                        avatarRevision?: number;
                        displayName: string;
                        enterpriseLogin?: string;
                        /** Format: uuid */
                        id: string;
                        login: string;
                        roles: ("platform_admin" | "employee")[];
                        /** @enum {string} */
                        status: "active" | "disabled";
                        systemPermissions?: string[];
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateAdminUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    displayName?: string;
                    password?: string;
                    roles?: ("platform_admin" | "employee")[];
                    /** @enum {string} */
                    status?: "active" | "disabled";
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        ok: true;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    createAppLaunchTicket: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                appId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        appId: string;
                        audienceOrigin: string;
                        /** Format: date-time */
                        expiresAt: string;
                        ticket: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    lookupLoginAvatar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    login: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        avatar: ({
                            /** @enum {string} */
                            kind: "monogram";
                        } | {
                            /**
                             * @default none
                             * @enum {string}
                             */
                            accessory: "none" | "squareGlasses" | "roundGlasses" | "goldGlasses" | "sunglasses" | "earrings" | "bandaid" | "whiskers";
                            /**
                             * @default sky
                             * @enum {string}
                             */
                            background: "sky" | "mint" | "peach" | "lavender" | "butter" | "rose" | "slate" | "ice" | "sage" | "dusk";
                            /** @enum {string} */
                            backHair: "bob" | "shortNeat" | "shortFluffy" | "buzzCrop" | "wavyMedium" | "shoulder" | "ponytail" | "twinBuns";
                            /**
                             * @default soft
                             * @enum {string}
                             */
                            blush: "soft" | "subtle" | "none";
                            /**
                             * @default navy
                             * @enum {string}
                             */
                            eyeColor: "navy" | "charcoal" | "espresso" | "cobalt" | "emerald" | "amber" | "plum" | "rose" | "teal" | "slate";
                            /**
                             * @default classic
                             * @enum {string}
                             */
                            eyeStyle: "classic" | "bright" | "gentle" | "cool";
                            /** @enum {string} */
                            frontHair: "straightBob" | "centerPart" | "airyBangs" | "sideSweep" | "commaBangs" | "shortFringe" | "sweptBack" | "ahoge";
                            /** @enum {string} */
                            hairColor: "slate" | "midnight" | "espresso" | "chestnut" | "honey" | "cobalt" | "sage" | "coral" | "plum" | "silver";
                            /**
                             * @default none
                             * @enum {string}
                             */
                            headwear: "none" | "hardHat" | "cap" | "beanie" | "beret" | "headphones" | "catEars" | "bearEars" | "waterClip" | "ribbon";
                            /** @enum {string} */
                            kind: "bot";
                            /**
                             * @default ivory
                             * @enum {string}
                             */
                            skinTone: "ivory" | "porcelain" | "peach" | "warmBeige" | "tan" | "deepBrown";
                            /**
                             * @default 1
                             * @enum {number}
                             */
                            version: 1;
                        } | {
                            /** @enum {string} */
                            kind: "waterline";
                            /** @enum {string} */
                            portrait: "current" | "spring" | "summit" | "sunset" | "survey" | "iris" | "forest" | "tide";
                            /** @enum {number} */
                            version: 1;
                        }) | null;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    changePassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    currentPassword: string;
                    newPassword: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        ok: true;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    lockAuthSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        csrfToken: string | null;
                        expiresAt: string | null;
                        lockedAt: string | null;
                        /** Format: date-time */
                        serverTime: string;
                        /** @enum {string} */
                        status: "authenticated" | "locked" | "unauthenticated";
                        /** @default Asia/Shanghai */
                        timezone: string;
                        user: {
                            avatar?: ({
                                /** @enum {string} */
                                kind: "monogram";
                            } | {
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                accessory: "none" | "squareGlasses" | "roundGlasses" | "goldGlasses" | "sunglasses" | "earrings" | "bandaid" | "whiskers";
                                /**
                                 * @default sky
                                 * @enum {string}
                                 */
                                background: "sky" | "mint" | "peach" | "lavender" | "butter" | "rose" | "slate" | "ice" | "sage" | "dusk";
                                /** @enum {string} */
                                backHair: "bob" | "shortNeat" | "shortFluffy" | "buzzCrop" | "wavyMedium" | "shoulder" | "ponytail" | "twinBuns";
                                /**
                                 * @default soft
                                 * @enum {string}
                                 */
                                blush: "soft" | "subtle" | "none";
                                /**
                                 * @default navy
                                 * @enum {string}
                                 */
                                eyeColor: "navy" | "charcoal" | "espresso" | "cobalt" | "emerald" | "amber" | "plum" | "rose" | "teal" | "slate";
                                /**
                                 * @default classic
                                 * @enum {string}
                                 */
                                eyeStyle: "classic" | "bright" | "gentle" | "cool";
                                /** @enum {string} */
                                frontHair: "straightBob" | "centerPart" | "airyBangs" | "sideSweep" | "commaBangs" | "shortFringe" | "sweptBack" | "ahoge";
                                /** @enum {string} */
                                hairColor: "slate" | "midnight" | "espresso" | "chestnut" | "honey" | "cobalt" | "sage" | "coral" | "plum" | "silver";
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                headwear: "none" | "hardHat" | "cap" | "beanie" | "beret" | "headphones" | "catEars" | "bearEars" | "waterClip" | "ribbon";
                                /** @enum {string} */
                                kind: "bot";
                                /**
                                 * @default ivory
                                 * @enum {string}
                                 */
                                skinTone: "ivory" | "porcelain" | "peach" | "warmBeige" | "tan" | "deepBrown";
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                version: 1;
                            } | {
                                /** @enum {string} */
                                kind: "waterline";
                                /** @enum {string} */
                                portrait: "current" | "spring" | "summit" | "sunset" | "survey" | "iris" | "forest" | "tide";
                                /** @enum {number} */
                                version: 1;
                            }) | null;
                            avatarRevision?: number;
                            displayName: string;
                            enterpriseLogin?: string;
                            /** Format: uuid */
                            id: string;
                            login: string;
                            roles: ("platform_admin" | "employee")[];
                            /** @enum {string} */
                            status: "active" | "disabled";
                            systemPermissions?: string[];
                        } | null;
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    loginAuthSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    login: string;
                    password: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        csrfToken: string | null;
                        expiresAt: string | null;
                        lockedAt: string | null;
                        /** Format: date-time */
                        serverTime: string;
                        /** @enum {string} */
                        status: "authenticated" | "locked" | "unauthenticated";
                        /** @default Asia/Shanghai */
                        timezone: string;
                        user: {
                            avatar?: ({
                                /** @enum {string} */
                                kind: "monogram";
                            } | {
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                accessory: "none" | "squareGlasses" | "roundGlasses" | "goldGlasses" | "sunglasses" | "earrings" | "bandaid" | "whiskers";
                                /**
                                 * @default sky
                                 * @enum {string}
                                 */
                                background: "sky" | "mint" | "peach" | "lavender" | "butter" | "rose" | "slate" | "ice" | "sage" | "dusk";
                                /** @enum {string} */
                                backHair: "bob" | "shortNeat" | "shortFluffy" | "buzzCrop" | "wavyMedium" | "shoulder" | "ponytail" | "twinBuns";
                                /**
                                 * @default soft
                                 * @enum {string}
                                 */
                                blush: "soft" | "subtle" | "none";
                                /**
                                 * @default navy
                                 * @enum {string}
                                 */
                                eyeColor: "navy" | "charcoal" | "espresso" | "cobalt" | "emerald" | "amber" | "plum" | "rose" | "teal" | "slate";
                                /**
                                 * @default classic
                                 * @enum {string}
                                 */
                                eyeStyle: "classic" | "bright" | "gentle" | "cool";
                                /** @enum {string} */
                                frontHair: "straightBob" | "centerPart" | "airyBangs" | "sideSweep" | "commaBangs" | "shortFringe" | "sweptBack" | "ahoge";
                                /** @enum {string} */
                                hairColor: "slate" | "midnight" | "espresso" | "chestnut" | "honey" | "cobalt" | "sage" | "coral" | "plum" | "silver";
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                headwear: "none" | "hardHat" | "cap" | "beanie" | "beret" | "headphones" | "catEars" | "bearEars" | "waterClip" | "ribbon";
                                /** @enum {string} */
                                kind: "bot";
                                /**
                                 * @default ivory
                                 * @enum {string}
                                 */
                                skinTone: "ivory" | "porcelain" | "peach" | "warmBeige" | "tan" | "deepBrown";
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                version: 1;
                            } | {
                                /** @enum {string} */
                                kind: "waterline";
                                /** @enum {string} */
                                portrait: "current" | "spring" | "summit" | "sunset" | "survey" | "iris" | "forest" | "tide";
                                /** @enum {number} */
                                version: 1;
                            }) | null;
                            avatarRevision?: number;
                            displayName: string;
                            enterpriseLogin?: string;
                            /** Format: uuid */
                            id: string;
                            login: string;
                            roles: ("platform_admin" | "employee")[];
                            /** @enum {string} */
                            status: "active" | "disabled";
                            systemPermissions?: string[];
                        } | null;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    logoutAuthSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        ok: true;
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    getAuthSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        csrfToken: string | null;
                        expiresAt: string | null;
                        lockedAt: string | null;
                        /** Format: date-time */
                        serverTime: string;
                        /** @enum {string} */
                        status: "authenticated" | "locked" | "unauthenticated";
                        /** @default Asia/Shanghai */
                        timezone: string;
                        user: {
                            avatar?: ({
                                /** @enum {string} */
                                kind: "monogram";
                            } | {
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                accessory: "none" | "squareGlasses" | "roundGlasses" | "goldGlasses" | "sunglasses" | "earrings" | "bandaid" | "whiskers";
                                /**
                                 * @default sky
                                 * @enum {string}
                                 */
                                background: "sky" | "mint" | "peach" | "lavender" | "butter" | "rose" | "slate" | "ice" | "sage" | "dusk";
                                /** @enum {string} */
                                backHair: "bob" | "shortNeat" | "shortFluffy" | "buzzCrop" | "wavyMedium" | "shoulder" | "ponytail" | "twinBuns";
                                /**
                                 * @default soft
                                 * @enum {string}
                                 */
                                blush: "soft" | "subtle" | "none";
                                /**
                                 * @default navy
                                 * @enum {string}
                                 */
                                eyeColor: "navy" | "charcoal" | "espresso" | "cobalt" | "emerald" | "amber" | "plum" | "rose" | "teal" | "slate";
                                /**
                                 * @default classic
                                 * @enum {string}
                                 */
                                eyeStyle: "classic" | "bright" | "gentle" | "cool";
                                /** @enum {string} */
                                frontHair: "straightBob" | "centerPart" | "airyBangs" | "sideSweep" | "commaBangs" | "shortFringe" | "sweptBack" | "ahoge";
                                /** @enum {string} */
                                hairColor: "slate" | "midnight" | "espresso" | "chestnut" | "honey" | "cobalt" | "sage" | "coral" | "plum" | "silver";
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                headwear: "none" | "hardHat" | "cap" | "beanie" | "beret" | "headphones" | "catEars" | "bearEars" | "waterClip" | "ribbon";
                                /** @enum {string} */
                                kind: "bot";
                                /**
                                 * @default ivory
                                 * @enum {string}
                                 */
                                skinTone: "ivory" | "porcelain" | "peach" | "warmBeige" | "tan" | "deepBrown";
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                version: 1;
                            } | {
                                /** @enum {string} */
                                kind: "waterline";
                                /** @enum {string} */
                                portrait: "current" | "spring" | "summit" | "sunset" | "survey" | "iris" | "forest" | "tide";
                                /** @enum {number} */
                                version: 1;
                            }) | null;
                            avatarRevision?: number;
                            displayName: string;
                            enterpriseLogin?: string;
                            /** Format: uuid */
                            id: string;
                            login: string;
                            roles: ("platform_admin" | "employee")[];
                            /** @enum {string} */
                            status: "active" | "disabled";
                            systemPermissions?: string[];
                        } | null;
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    unlockAuthSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    password: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        csrfToken: string | null;
                        expiresAt: string | null;
                        lockedAt: string | null;
                        /** Format: date-time */
                        serverTime: string;
                        /** @enum {string} */
                        status: "authenticated" | "locked" | "unauthenticated";
                        /** @default Asia/Shanghai */
                        timezone: string;
                        user: {
                            avatar?: ({
                                /** @enum {string} */
                                kind: "monogram";
                            } | {
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                accessory: "none" | "squareGlasses" | "roundGlasses" | "goldGlasses" | "sunglasses" | "earrings" | "bandaid" | "whiskers";
                                /**
                                 * @default sky
                                 * @enum {string}
                                 */
                                background: "sky" | "mint" | "peach" | "lavender" | "butter" | "rose" | "slate" | "ice" | "sage" | "dusk";
                                /** @enum {string} */
                                backHair: "bob" | "shortNeat" | "shortFluffy" | "buzzCrop" | "wavyMedium" | "shoulder" | "ponytail" | "twinBuns";
                                /**
                                 * @default soft
                                 * @enum {string}
                                 */
                                blush: "soft" | "subtle" | "none";
                                /**
                                 * @default navy
                                 * @enum {string}
                                 */
                                eyeColor: "navy" | "charcoal" | "espresso" | "cobalt" | "emerald" | "amber" | "plum" | "rose" | "teal" | "slate";
                                /**
                                 * @default classic
                                 * @enum {string}
                                 */
                                eyeStyle: "classic" | "bright" | "gentle" | "cool";
                                /** @enum {string} */
                                frontHair: "straightBob" | "centerPart" | "airyBangs" | "sideSweep" | "commaBangs" | "shortFringe" | "sweptBack" | "ahoge";
                                /** @enum {string} */
                                hairColor: "slate" | "midnight" | "espresso" | "chestnut" | "honey" | "cobalt" | "sage" | "coral" | "plum" | "silver";
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                headwear: "none" | "hardHat" | "cap" | "beanie" | "beret" | "headphones" | "catEars" | "bearEars" | "waterClip" | "ribbon";
                                /** @enum {string} */
                                kind: "bot";
                                /**
                                 * @default ivory
                                 * @enum {string}
                                 */
                                skinTone: "ivory" | "porcelain" | "peach" | "warmBeige" | "tan" | "deepBrown";
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                version: 1;
                            } | {
                                /** @enum {string} */
                                kind: "waterline";
                                /** @enum {string} */
                                portrait: "current" | "spring" | "summit" | "sunset" | "survey" | "iris" | "forest" | "tide";
                                /** @enum {number} */
                                version: 1;
                            }) | null;
                            avatarRevision?: number;
                            displayName: string;
                            enterpriseLogin?: string;
                            /** Format: uuid */
                            id: string;
                            login: string;
                            roles: ("platform_admin" | "employee")[];
                            /** @enum {string} */
                            status: "active" | "disabled";
                            systemPermissions?: string[];
                        } | null;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    listCollaborationRelations: {
        parameters: {
            query?: {
                projectId?: string;
                resourceId?: string;
                resourceType?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            createdByUserId: string;
                            /** Format: uuid */
                            id: string;
                            /** @default {} */
                            metadata: {
                                [key: string]: unknown;
                            };
                            projectId?: string | null;
                            /** @enum {string} */
                            relationType: "mentions" | "derived_from" | "attaches" | "tracks" | "references" | "blocks";
                            source: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            };
                            target: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            };
                        }[];
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    createCollaborationRelation: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    metadata?: {
                        [key: string]: unknown;
                    };
                    projectId?: string;
                    /** @enum {string} */
                    relationType: "mentions" | "derived_from" | "attaches" | "tracks" | "references" | "blocks";
                    source: {
                        id: string;
                        label?: string;
                        projectId?: string;
                        provider: string;
                        route?: string;
                        type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                        /**
                         * @default 1
                         * @enum {number}
                         */
                        v?: 1;
                        versionId?: string;
                    };
                    target: {
                        id: string;
                        label?: string;
                        projectId?: string;
                        provider: string;
                        route?: string;
                        type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                        /**
                         * @default 1
                         * @enum {number}
                         */
                        v?: 1;
                        versionId?: string;
                    };
                };
            };
        };
        responses: {
            /** @description Default Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        item: {
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            createdByUserId: string;
                            /** Format: uuid */
                            id: string;
                            /** @default {} */
                            metadata: {
                                [key: string]: unknown;
                            };
                            projectId?: string | null;
                            /** @enum {string} */
                            relationType: "mentions" | "derived_from" | "attaches" | "tracks" | "references" | "blocks";
                            source: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            };
                            target: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            };
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    deleteCollaborationRelation: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    resolveCollaborationResources: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    refs: {
                        id: string;
                        label?: string;
                        projectId?: string;
                        provider: string;
                        route?: string;
                        type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                        /**
                         * @default 1
                         * @enum {number}
                         */
                        v?: 1;
                        versionId?: string;
                    }[];
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @default [] */
                            actions: {
                                disabled?: boolean;
                                id: string;
                                /** @enum {string} */
                                kind: "open" | "preview" | "download" | "reveal" | "mention" | "inspect" | "custom";
                                label: string;
                            }[];
                            icon?: string;
                            metadata?: {
                                [key: string]: unknown;
                            };
                            mimeType?: string;
                            ref: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            };
                            /**
                             * @default available
                             * @enum {string}
                             */
                            status: "available" | "forbidden" | "not_found" | "unavailable";
                            subtitle?: string;
                            title: string;
                            /** Format: date-time */
                            updatedAt?: string;
                        }[];
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    searchCollaborationResources: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    cursor?: string;
                    /** @default 20 */
                    limit?: number;
                    projectId?: string;
                    /** @default  */
                    query?: string;
                    types?: (("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string)[];
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        failedProviders?: string[];
                        items: {
                            /** @default [] */
                            actions: {
                                disabled?: boolean;
                                id: string;
                                /** @enum {string} */
                                kind: "open" | "preview" | "download" | "reveal" | "mention" | "inspect" | "custom";
                                label: string;
                            }[];
                            icon?: string;
                            metadata?: {
                                [key: string]: unknown;
                            };
                            mimeType?: string;
                            ref: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            };
                            /**
                             * @default available
                             * @enum {string}
                             */
                            status: "available" | "forbidden" | "not_found" | "unavailable";
                            subtitle?: string;
                            title: string;
                            /** Format: date-time */
                            updatedAt?: string;
                        }[];
                        nextCursor?: string | null;
                        partial?: boolean;
                        total?: number;
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    listCollaborationTasks: {
        parameters: {
            query?: {
                assigneeUserId?: string;
                projectId?: string;
                status?: "open" | "in_progress" | "done" | "cancelled";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            assigneeDisplayName?: string | null;
                            assigneeUserId?: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            creatorUserId: string;
                            /** @default  */
                            description: string;
                            dueAt?: string | null;
                            /** Format: uuid */
                            id: string;
                            /** @default [] */
                            linkedResources: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            }[];
                            /** @enum {string} */
                            priority: "low" | "normal" | "high" | "urgent";
                            projectId?: string | null;
                            sourceRef?: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            } | null;
                            /** @enum {string} */
                            status: "open" | "in_progress" | "done" | "cancelled";
                            title: string;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    createCollaborationTask: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: uuid */
                    assigneeUserId?: string;
                    description?: string;
                    /** Format: date-time */
                    dueAt?: string;
                    linkedResources?: {
                        id: string;
                        label?: string;
                        projectId?: string;
                        provider: string;
                        route?: string;
                        type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                        /**
                         * @default 1
                         * @enum {number}
                         */
                        v?: 1;
                        versionId?: string;
                    }[];
                    /**
                     * @default normal
                     * @enum {string}
                     */
                    priority?: "low" | "normal" | "high" | "urgent";
                    projectId?: string;
                    sourceRef?: {
                        id: string;
                        label?: string;
                        projectId?: string;
                        provider: string;
                        route?: string;
                        type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                        /**
                         * @default 1
                         * @enum {number}
                         */
                        v?: 1;
                        versionId?: string;
                    };
                    title: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        item: {
                            assigneeDisplayName?: string | null;
                            assigneeUserId?: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            creatorUserId: string;
                            /** @default  */
                            description: string;
                            dueAt?: string | null;
                            /** Format: uuid */
                            id: string;
                            /** @default [] */
                            linkedResources: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            }[];
                            /** @enum {string} */
                            priority: "low" | "normal" | "high" | "urgent";
                            projectId?: string | null;
                            sourceRef?: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            } | null;
                            /** @enum {string} */
                            status: "open" | "in_progress" | "done" | "cancelled";
                            title: string;
                            /** Format: date-time */
                            updatedAt: string;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateCollaborationTask: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    assigneeUserId?: string | null;
                    description?: string;
                    dueAt?: string | null;
                    /** @enum {string} */
                    priority?: "low" | "normal" | "high" | "urgent";
                    /** @enum {string} */
                    status?: "open" | "in_progress" | "done" | "cancelled";
                    title?: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        item: {
                            assigneeDisplayName?: string | null;
                            assigneeUserId?: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            creatorUserId: string;
                            /** @default  */
                            description: string;
                            dueAt?: string | null;
                            /** Format: uuid */
                            id: string;
                            /** @default [] */
                            linkedResources: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            }[];
                            /** @enum {string} */
                            priority: "low" | "normal" | "high" | "urgent";
                            projectId?: string | null;
                            sourceRef?: {
                                id: string;
                                label?: string;
                                projectId?: string;
                                provider: string;
                                route?: string;
                                type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                v: 1;
                                versionId?: string;
                            } | null;
                            /** @enum {string} */
                            status: "open" | "in_progress" | "done" | "cancelled";
                            title: string;
                            /** Format: date-time */
                            updatedAt: string;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    logoutDiagnosticsSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        ok: true;
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    getDiagnosticsSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        authenticated: true;
                        csrfToken: string;
                        expiresAt: string;
                        grantedCapabilities: string[];
                        grantedPermissions: string[];
                        user: {
                            displayName: string;
                            enterpriseLogin?: string;
                            id: string;
                            isPlatformAdmin: boolean;
                            login: string;
                            roles: string[];
                        };
                    } | {
                        /** @enum {boolean} */
                        authenticated: false;
                        locked: boolean;
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    redeemDiagnosticsLaunchTicket: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    ticket: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        authenticated: true;
                        csrfToken: string;
                        expiresAt: string;
                        grantedCapabilities: string[];
                        grantedPermissions: string[];
                        user: {
                            displayName: string;
                            enterpriseLogin?: string;
                            id: string;
                            isPlatformAdmin: boolean;
                            login: string;
                            roles: string[];
                        };
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    runDiagnosticsConnectivityCheck: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        checkedAt: string;
                        diagnosis: string;
                        /** @enum {string} */
                        overallStatus: "healthy" | "degraded" | "broken";
                        stages: {
                            durationMs: number;
                            errorCode: string | null;
                            forwardedHeaderNames: string[];
                            hint: string | null;
                            httpStatus: number | null;
                            /** @enum {string} */
                            id: "platform_session" | "upstream_token_bridge" | "enterprise_identity_api" | "upstream_openapi_docs" | "production_bff_hello" | "production_bff_calendar";
                            label: string;
                            /** @enum {string} */
                            layer: "platform" | "bridge" | "enterprise_identity" | "upstream_docs" | "production_bff";
                            requestId: string | null;
                            /** @enum {string} */
                            status: "pass" | "warn" | "fail" | "skip";
                            summary: string;
                            upstreamCode: number | null;
                        }[];
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    getDiagnosticsOverview: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        authMode: "local" | "enterprise";
                        authRealm: string;
                        checkedAt: string;
                        enterprise: {
                            appIdConfigured: boolean;
                            baseUrl: string | null;
                            configured: boolean;
                            hasUpstreamToken: boolean;
                            sessionExpiresAt: string;
                            tenantId: string | null;
                            tokenDecryptable: boolean;
                        };
                        grants: {
                            allowedCapabilities: string[];
                            appId: string;
                            appName: string;
                            enabled: boolean;
                            grantedPermissions: string[];
                            origin: string | null;
                            trustMode: string;
                        }[];
                        probeCatalog: {
                            defaultBody: {
                                [key: string]: unknown;
                            } | null;
                            description: string;
                            /** @enum {string} */
                            domain: "pm" | "system" | "resource";
                            extPath: string;
                            id: string;
                            label: string;
                            /** @enum {string} */
                            method: "GET" | "POST";
                            upstreamPath: string;
                        }[];
                        productionDiagnostics: {
                            configured: boolean;
                            enterprise: {
                                appIdConfigured: boolean;
                                clientIdConfigured: boolean;
                                configured: boolean;
                                pmBaseUrl: string | null;
                                requestTimeoutMs: number | null;
                                resourceBaseUrl: string | null;
                                streamTimeoutMs: number | null;
                                systemBaseUrl: string | null;
                            } | null;
                            errorMessage: string | null;
                            reachable: boolean;
                            totalBufferedTraces: number;
                        };
                        user: {
                            displayName: string;
                            enterpriseLogin?: string;
                            id: string;
                            isPlatformAdmin: boolean;
                            login: string;
                            roles: string[];
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    runDiagnosticsProbe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    body?: {
                        [key: string]: unknown;
                    };
                    extPath: string;
                    /** @enum {string} */
                    method: "GET" | "POST";
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        appIdConfigured: boolean;
                        clientIdConfigured: boolean;
                        /** @enum {string} */
                        domain: "pm" | "system" | "resource" | "unknown";
                        durationMs: number;
                        errorCode: string | null;
                        extPath: string;
                        forwardedHeaderNames: string[];
                        method: string;
                        ok: boolean;
                        requestId: string;
                        responsePreview: string | null;
                        statusCode: number;
                        upstreamCode: number | null;
                        upstreamMessage: string | null;
                        upstreamPath: string | null;
                        upstreamStatus: number | null;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    listDiagnosticsTraces: {
        parameters: {
            query?: {
                domain?: "pm" | "system" | "resource";
                limit?: number;
                outcome?: "success" | "client_error" | "upstream_error" | "timeout" | "auth_error";
                scope?: "self" | "all";
                search?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        canViewAll: boolean;
                        /** @enum {string} */
                        effectiveScope: "self" | "all";
                        totalBuffered: number;
                        traces: {
                            actorLogin: string;
                            appIdConfigured: boolean;
                            clientIdConfigured: boolean;
                            /** @enum {string} */
                            domain: "pm" | "system" | "resource" | "unknown";
                            durationMs: number;
                            errorCode: string | null;
                            extPath: string;
                            forwardedHeaderNames: string[];
                            id: string;
                            method: string;
                            /** @enum {string} */
                            outcome: "success" | "client_error" | "upstream_error" | "timeout" | "auth_error";
                            requestBodyBytes: number;
                            requestId: string;
                            /** @enum {string} */
                            source: "proxy" | "probe";
                            statusCode: number;
                            timestamp: string;
                            upstreamCode: number | null;
                            upstreamMessage: string | null;
                            upstreamPath: string | null;
                            upstreamStatus: number | null;
                        }[];
                        upstreamConfigured: boolean;
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    commitMeAiMutationPlan: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    planToken: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        appId: string | "system";
                        /** @default [] */
                        clientActions: ({
                            fileRef: {
                                /** Format: uuid */
                                resourceId: string;
                                revision: {
                                    /** @enum {string} */
                                    mode: "latest";
                                } | {
                                    /** @enum {string} */
                                    mode: "pinned";
                                    /** Format: uuid */
                                    versionId: string;
                                };
                                /** @enum {number} */
                                v: 1;
                            };
                            title?: string;
                            /** @enum {string} */
                            type: "files.preview";
                        } | {
                            fileRef: {
                                /** Format: uuid */
                                resourceId: string;
                                revision: {
                                    /** @enum {string} */
                                    mode: "latest";
                                } | {
                                    /** @enum {string} */
                                    mode: "pinned";
                                    /** Format: uuid */
                                    versionId: string;
                                };
                                /** @enum {number} */
                                v: 1;
                            };
                            title?: string;
                            /** @enum {string} */
                            type: "files.reveal";
                        } | {
                            folderId?: string | null;
                            locationId: string;
                            title?: string;
                            /** @enum {string} */
                            type: "files.open_directory";
                        } | {
                            appId: string;
                            route?: string;
                            title?: string;
                            /** @enum {string} */
                            type: "app.open";
                        } | {
                            appId: string;
                            args: {
                                [key: string]: unknown;
                            };
                            title?: string;
                            toolId: string;
                            /** @enum {string} */
                            type: "client.tool";
                        })[];
                        /** @enum {string} */
                        executionStatus?: "pending_confirmation" | "executing" | "succeeded" | "partially_succeeded" | "failed" | "unverified";
                        ok: boolean;
                        output?: {
                            items: {
                                extension?: string;
                                fileRef?: {
                                    /** Format: uuid */
                                    resourceId: string;
                                    revision: {
                                        /** @enum {string} */
                                        mode: "latest";
                                    } | {
                                        /** @enum {string} */
                                        mode: "pinned";
                                        /** Format: uuid */
                                        versionId: string;
                                    };
                                    /** @enum {number} */
                                    v: 1;
                                };
                                /** @enum {string} */
                                kind: "file" | "folder";
                                locationId: string;
                                locationName?: string;
                                name: string;
                                /** Format: uuid */
                                nodeId: string;
                                sizeBytes: number;
                                updatedAt?: string;
                                virtualPath?: string;
                            }[];
                            omittedPrivateCount?: number;
                            /** @enum {string} */
                            renderer: "file-list";
                            summary?: string;
                            title: string;
                            totalCount: number;
                        } | {
                            asOf?: string;
                            breakdown?: {
                                count: number;
                                label: string;
                                percent: number;
                                sizeBytes?: number;
                                sizeLabel?: string;
                            }[];
                            /** @enum {string} */
                            completeness?: "exact" | "sampled";
                            metrics: {
                                hint?: string;
                                label: string;
                                /** @enum {string} */
                                tone?: "neutral" | "brand" | "success" | "warning" | "danger";
                                value: string;
                            }[];
                            note?: string;
                            /** @enum {string} */
                            renderer: "stats";
                            sampledCount?: number;
                            scopeLabel?: string;
                            summary?: string;
                            title: string;
                            topFiles?: {
                                extension?: string;
                                fileRef?: {
                                    /** Format: uuid */
                                    resourceId: string;
                                    revision: {
                                        /** @enum {string} */
                                        mode: "latest";
                                    } | {
                                        /** @enum {string} */
                                        mode: "pinned";
                                        /** Format: uuid */
                                        versionId: string;
                                    };
                                    /** @enum {number} */
                                    v: 1;
                                };
                                /** @enum {string} */
                                kind: "file" | "folder";
                                locationId: string;
                                locationName?: string;
                                name: string;
                                /** Format: uuid */
                                nodeId: string;
                                sizeBytes: number;
                                updatedAt?: string;
                                virtualPath?: string;
                            }[];
                            totalCount?: number;
                        } | {
                            appId: string;
                            changes: {
                                action: string;
                                detail?: string;
                                sourceLabel: string;
                                targetLabel?: string;
                            }[];
                            commitPayload?: {
                                [key: string]: unknown;
                            };
                            /** @default 确认执行 */
                            confirmLabel: string;
                            /** Format: date-time */
                            expiresAt?: string;
                            planToken?: string;
                            /** @enum {string} */
                            renderer: "mutation-plan";
                            /**
                             * @default warning
                             * @enum {string}
                             */
                            riskTone: "neutral" | "warning" | "danger";
                            summary: string;
                            title: string;
                            toolId: string;
                            totalAffected: number;
                        } | {
                            items: {
                                appId: string;
                                badge?: string;
                                fileRef?: {
                                    /** Format: uuid */
                                    resourceId: string;
                                    revision: {
                                        /** @enum {string} */
                                        mode: "latest";
                                    } | {
                                        /** @enum {string} */
                                        mode: "pinned";
                                        /** Format: uuid */
                                        versionId: string;
                                    };
                                    /** @enum {number} */
                                    v: 1;
                                };
                                id: string;
                                route?: string;
                                /** @enum {string} */
                                statusTone?: "neutral" | "brand" | "success" | "warning" | "danger";
                                subtitle?: string;
                                title: string;
                            }[];
                            omittedPrivateCount?: number;
                            /** @enum {string} */
                            renderer: "resource-list";
                            summary?: string;
                            title: string;
                            totalCount: number;
                        } | {
                            markdown: string;
                            /** @enum {string} */
                            renderer: "markdown";
                            title?: string;
                        };
                        /** Format: uuid */
                        planId?: string;
                        summary: string;
                        toolId: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    getMeAiMutationPlanStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                planId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        appId: string | "system";
                        attemptCount: number;
                        /** Format: date-time */
                        expiresAt: string;
                        lastSummary: string | null;
                        leaseExpiresAt?: string | null;
                        /** Format: uuid */
                        planId: string;
                        receipt?: {
                            /** Format: date-time */
                            completedAt: string;
                            ok: boolean;
                            output?: {
                                items: {
                                    extension?: string;
                                    fileRef?: {
                                        /** Format: uuid */
                                        resourceId: string;
                                        revision: {
                                            /** @enum {string} */
                                            mode: "latest";
                                        } | {
                                            /** @enum {string} */
                                            mode: "pinned";
                                            /** Format: uuid */
                                            versionId: string;
                                        };
                                        /** @enum {number} */
                                        v: 1;
                                    };
                                    /** @enum {string} */
                                    kind: "file" | "folder";
                                    locationId: string;
                                    locationName?: string;
                                    name: string;
                                    /** Format: uuid */
                                    nodeId: string;
                                    sizeBytes: number;
                                    updatedAt?: string;
                                    virtualPath?: string;
                                }[];
                                omittedPrivateCount?: number;
                                /** @enum {string} */
                                renderer: "file-list";
                                summary?: string;
                                title: string;
                                totalCount: number;
                            } | {
                                asOf?: string;
                                breakdown?: {
                                    count: number;
                                    label: string;
                                    percent: number;
                                    sizeBytes?: number;
                                    sizeLabel?: string;
                                }[];
                                /** @enum {string} */
                                completeness?: "exact" | "sampled";
                                metrics: {
                                    hint?: string;
                                    label: string;
                                    /** @enum {string} */
                                    tone?: "neutral" | "brand" | "success" | "warning" | "danger";
                                    value: string;
                                }[];
                                note?: string;
                                /** @enum {string} */
                                renderer: "stats";
                                sampledCount?: number;
                                scopeLabel?: string;
                                summary?: string;
                                title: string;
                                topFiles?: {
                                    extension?: string;
                                    fileRef?: {
                                        /** Format: uuid */
                                        resourceId: string;
                                        revision: {
                                            /** @enum {string} */
                                            mode: "latest";
                                        } | {
                                            /** @enum {string} */
                                            mode: "pinned";
                                            /** Format: uuid */
                                            versionId: string;
                                        };
                                        /** @enum {number} */
                                        v: 1;
                                    };
                                    /** @enum {string} */
                                    kind: "file" | "folder";
                                    locationId: string;
                                    locationName?: string;
                                    name: string;
                                    /** Format: uuid */
                                    nodeId: string;
                                    sizeBytes: number;
                                    updatedAt?: string;
                                    virtualPath?: string;
                                }[];
                                totalCount?: number;
                            } | {
                                appId: string;
                                changes: {
                                    action: string;
                                    detail?: string;
                                    sourceLabel: string;
                                    targetLabel?: string;
                                }[];
                                commitPayload?: {
                                    [key: string]: unknown;
                                };
                                /** @default 确认执行 */
                                confirmLabel: string;
                                /** Format: date-time */
                                expiresAt?: string;
                                planToken?: string;
                                /** @enum {string} */
                                renderer: "mutation-plan";
                                /**
                                 * @default warning
                                 * @enum {string}
                                 */
                                riskTone: "neutral" | "warning" | "danger";
                                summary: string;
                                title: string;
                                toolId: string;
                                totalAffected: number;
                            } | {
                                items: {
                                    appId: string;
                                    badge?: string;
                                    fileRef?: {
                                        /** Format: uuid */
                                        resourceId: string;
                                        revision: {
                                            /** @enum {string} */
                                            mode: "latest";
                                        } | {
                                            /** @enum {string} */
                                            mode: "pinned";
                                            /** Format: uuid */
                                            versionId: string;
                                        };
                                        /** @enum {number} */
                                        v: 1;
                                    };
                                    id: string;
                                    route?: string;
                                    /** @enum {string} */
                                    statusTone?: "neutral" | "brand" | "success" | "warning" | "danger";
                                    subtitle?: string;
                                    title: string;
                                }[];
                                omittedPrivateCount?: number;
                                /** @enum {string} */
                                renderer: "resource-list";
                                summary?: string;
                                title: string;
                                totalCount: number;
                            } | {
                                markdown: string;
                                /** @enum {string} */
                                renderer: "markdown";
                                title?: string;
                            };
                            /** @enum {string} */
                            status: "pending_confirmation" | "executing" | "succeeded" | "partially_succeeded" | "failed" | "unverified";
                            summary: string;
                        };
                        /** @enum {string} */
                        status: "pending_confirmation" | "executing" | "succeeded" | "partially_succeeded" | "failed" | "unverified";
                        title: string;
                        toolId: string;
                        /** Format: date-time */
                        updatedAt: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    getMeAiAvailability: {
        parameters: {
            query?: {
                callerAppId?: string | "system.spotlight";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        appEnabled: boolean;
                        configured: boolean;
                        /** @default null */
                        defaultModel: string | null;
                        /** @default null */
                        provider: ("deepseek" | "qwen" | "kimi" | "glm" | "custom") | null;
                        /** @default null */
                        providerLabel: string | null;
                        supportsReasoning: boolean;
                        supportsVision: boolean;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    resolveAppFactoryPreview: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                previewId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        appId: string;
                        artifactSha256: string;
                        capabilities: ("window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist")[];
                        /** Format: uuid */
                        creationId: string;
                        entry: string;
                        /** Format: date-time */
                        expiresAt: string;
                        origin: string;
                        /** Format: uuid */
                        previewId: string;
                        /** @enum {string} */
                        stage?: "prototype" | "release";
                        /** @enum {string} */
                        status: "ready" | "expired" | "revoked";
                        title: string;
                        /** @enum {string} */
                        trustMode: "trusted_internal";
                        version: string;
                        /** Format: uuid */
                        versionId: string;
                        window: {
                            /** @default 640 */
                            defaultHeight: number;
                            /**
                             * @default normal
                             * @enum {string}
                             */
                            defaultMode: "normal" | "maximized";
                            /** @default 960 */
                            defaultWidth: number;
                            /** @default true */
                            maximizable: boolean;
                            /** @default 320 */
                            minHeight: number;
                            /** @default 480 */
                            minWidth: number;
                            /** @default true */
                            resizable: boolean;
                            /** @default true */
                            singleton: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    listMyApps: {
        parameters: {
            query?: {
                refresh?: "0" | "1";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        apps: {
                            enabled: boolean;
                            grantedCapabilities: ("window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist")[];
                            grantedPermissions?: string[];
                            manifest: {
                                accentColor?: string;
                                aiTools?: {
                                    description: string;
                                    examples?: string[];
                                    /**
                                     * @default backend
                                     * @enum {string}
                                     */
                                    executionTarget: "backend" | "client";
                                    id: string;
                                    inputSchema: {
                                        properties: {
                                            [key: string]: {
                                                default?: string | number | boolean;
                                                description: string;
                                                enum?: string[];
                                                maximum?: number;
                                                maxItems?: number;
                                                maxLength?: number;
                                                minimum?: number;
                                                minLength?: number;
                                                /** @enum {string} */
                                                type: "string" | "number" | "integer" | "boolean" | "string_array";
                                            };
                                        };
                                        /** @default [] */
                                        required: string[];
                                    };
                                    /** @enum {string} */
                                    kind: "query" | "mutation" | "ui_action";
                                    requiredPermission?: string;
                                    /**
                                     * @default markdown
                                     * @enum {string}
                                     */
                                    resultRenderer: "file-list" | "stats" | "mutation-plan" | "resource-list" | "markdown";
                                    title: string;
                                }[];
                                /** @default [] */
                                aliases: string[];
                                allowedOrigins: string[];
                                appearance: {
                                    /**
                                     * @default full
                                     * @enum {string}
                                     */
                                    support: "full" | "color" | "mode" | "none";
                                    /**
                                     * @default [
                                     *       "light",
                                     *       "dark"
                                     *     ]
                                     */
                                    supportedModes: ("light" | "dark")[];
                                    /** @default true */
                                    supportsDensity: boolean;
                                    /** @default 3 */
                                    tokenVersion: number;
                                };
                                /** @default [] */
                                capabilities: ("window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist")[];
                                /**
                                 * @default productivity
                                 * @enum {string}
                                 */
                                category: "productivity" | "engineering" | "operations" | "analytics" | "communication" | "utilities" | "testing";
                                /** @default / */
                                defaultRoute: string;
                                /** @default  */
                                description: string;
                                entry: string;
                                icon: string;
                                id: string;
                                name: string;
                                sandbox: {
                                    allowFileActions?: boolean;
                                    /** @default true */
                                    allowForms: boolean;
                                    /** @default true */
                                    allowSameOrigin: boolean;
                                };
                                /** @enum {number} */
                                schemaVersion: 1;
                                sdkVersion: {
                                    max: number;
                                    min: number;
                                };
                                spotlightCommands?: {
                                    description?: string;
                                    group?: string;
                                    id: string;
                                    input?: {
                                        maxLength?: number;
                                        placeholder?: string;
                                        required?: boolean;
                                        submitLabel?: string;
                                    };
                                    /** @default [] */
                                    keywords: string[];
                                    /** @enum {string} */
                                    mode?: "navigate" | "draft";
                                    paramsSchema?: {
                                        [key: string]: {
                                            description?: string;
                                            enumValues?: string[];
                                            required?: boolean;
                                            /**
                                             * @default string
                                             * @enum {string}
                                             */
                                            type: "string" | "number" | "boolean" | "enum";
                                        };
                                    };
                                    /** @enum {string} */
                                    requiredCapability?: "window:title" | "window:control" | "theme:read" | "notification:create" | "context:write" | "context:read" | "navigation:receive" | "navigation:open-app" | "session:summary" | "files:pick" | "files:open" | "files:preview" | "files:reveal" | "ai:invoke" | "ai:assist";
                                    requiredPermission?: string;
                                    route: string;
                                    subtitle?: string;
                                    title: string;
                                }[];
                                /**
                                 * @default trusted_internal
                                 * @enum {string}
                                 */
                                trustMode: "trusted_internal" | "restricted_external" | "external_link";
                                version: string;
                                /** @default [] */
                                widgets: {
                                    allowedSizes: ("sm" | "md" | "lg")[];
                                    allowMultiple?: boolean;
                                    configFields?: {
                                        defaultValue?: string | number | boolean;
                                        description?: string;
                                        key: string;
                                        label: string;
                                        options?: {
                                            label: string;
                                            value: string;
                                        }[];
                                        placeholder?: string;
                                        required?: boolean;
                                        /** @enum {string} */
                                        type: "text" | "select" | "boolean" | "number";
                                    }[];
                                    dataProviderKey: string;
                                    /** @enum {string} */
                                    defaultSize: "sm" | "md" | "lg";
                                    /** @default  */
                                    description: string;
                                    id: string;
                                    /** @default 60000 */
                                    refreshIntervalMs: number;
                                    /** @enum {string} */
                                    rendererKind: "metric" | "list" | "timeline" | "progress" | "chart" | "calendar" | "file-list" | "activity" | "quick-actions";
                                    title: string;
                                    views?: {
                                        lg?: {
                                            maxItems?: number;
                                            /** @enum {string} */
                                            renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                            showBreakdown?: boolean;
                                            showDetails?: boolean;
                                            showLocation?: boolean;
                                            showMilestones?: boolean;
                                            showModifiedTime?: boolean;
                                            showOwner?: boolean;
                                        };
                                        md?: {
                                            maxItems?: number;
                                            /** @enum {string} */
                                            renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                            showBreakdown?: boolean;
                                            showDetails?: boolean;
                                            showLocation?: boolean;
                                            showMilestones?: boolean;
                                            showModifiedTime?: boolean;
                                            showOwner?: boolean;
                                        };
                                        sm?: {
                                            maxItems?: number;
                                            /** @enum {string} */
                                            renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                            showBreakdown?: boolean;
                                            showDetails?: boolean;
                                            showLocation?: boolean;
                                            showMilestones?: boolean;
                                            showModifiedTime?: boolean;
                                            showOwner?: boolean;
                                        };
                                    };
                                }[];
                                window: {
                                    /** @default 640 */
                                    defaultHeight: number;
                                    /**
                                     * @default normal
                                     * @enum {string}
                                     */
                                    defaultMode: "normal" | "maximized";
                                    /** @default 960 */
                                    defaultWidth: number;
                                    /** @default true */
                                    maximizable: boolean;
                                    /** @default 320 */
                                    minHeight: number;
                                    /** @default 480 */
                                    minWidth: number;
                                    /** @default true */
                                    resizable: boolean;
                                    /** @default true */
                                    singleton: boolean;
                                };
                            };
                            revision: number;
                        }[];
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    createGeneratedAppAccessTicket: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                appId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        entry: string;
                        ticket: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateMyAvatar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    avatar: {
                        /** @enum {string} */
                        kind: "monogram";
                    } | {
                        /**
                         * @default none
                         * @enum {string}
                         */
                        accessory?: "none" | "squareGlasses" | "roundGlasses" | "goldGlasses" | "sunglasses" | "earrings" | "bandaid" | "whiskers";
                        /**
                         * @default sky
                         * @enum {string}
                         */
                        background?: "sky" | "mint" | "peach" | "lavender" | "butter" | "rose" | "slate" | "ice" | "sage" | "dusk";
                        /** @enum {string} */
                        backHair: "bob" | "shortNeat" | "shortFluffy" | "buzzCrop" | "wavyMedium" | "shoulder" | "ponytail" | "twinBuns";
                        /**
                         * @default soft
                         * @enum {string}
                         */
                        blush?: "soft" | "subtle" | "none";
                        /**
                         * @default navy
                         * @enum {string}
                         */
                        eyeColor?: "navy" | "charcoal" | "espresso" | "cobalt" | "emerald" | "amber" | "plum" | "rose" | "teal" | "slate";
                        /**
                         * @default classic
                         * @enum {string}
                         */
                        eyeStyle?: "classic" | "bright" | "gentle" | "cool";
                        /** @enum {string} */
                        frontHair: "straightBob" | "centerPart" | "airyBangs" | "sideSweep" | "commaBangs" | "shortFringe" | "sweptBack" | "ahoge";
                        /** @enum {string} */
                        hairColor: "slate" | "midnight" | "espresso" | "chestnut" | "honey" | "cobalt" | "sage" | "coral" | "plum" | "silver";
                        /**
                         * @default none
                         * @enum {string}
                         */
                        headwear?: "none" | "hardHat" | "cap" | "beanie" | "beret" | "headphones" | "catEars" | "bearEars" | "waterClip" | "ribbon";
                        /** @enum {string} */
                        kind: "bot";
                        /**
                         * @default ivory
                         * @enum {string}
                         */
                        skinTone?: "ivory" | "porcelain" | "peach" | "warmBeige" | "tan" | "deepBrown";
                        /**
                         * @default 1
                         * @enum {number}
                         */
                        version?: 1;
                    } | {
                        /** @enum {string} */
                        kind: "waterline";
                        /** @enum {string} */
                        portrait: "current" | "spring" | "summit" | "sunset" | "survey" | "iris" | "forest" | "tide";
                        /** @enum {number} */
                        version: 1;
                    };
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        user: {
                            avatar?: ({
                                /** @enum {string} */
                                kind: "monogram";
                            } | {
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                accessory: "none" | "squareGlasses" | "roundGlasses" | "goldGlasses" | "sunglasses" | "earrings" | "bandaid" | "whiskers";
                                /**
                                 * @default sky
                                 * @enum {string}
                                 */
                                background: "sky" | "mint" | "peach" | "lavender" | "butter" | "rose" | "slate" | "ice" | "sage" | "dusk";
                                /** @enum {string} */
                                backHair: "bob" | "shortNeat" | "shortFluffy" | "buzzCrop" | "wavyMedium" | "shoulder" | "ponytail" | "twinBuns";
                                /**
                                 * @default soft
                                 * @enum {string}
                                 */
                                blush: "soft" | "subtle" | "none";
                                /**
                                 * @default navy
                                 * @enum {string}
                                 */
                                eyeColor: "navy" | "charcoal" | "espresso" | "cobalt" | "emerald" | "amber" | "plum" | "rose" | "teal" | "slate";
                                /**
                                 * @default classic
                                 * @enum {string}
                                 */
                                eyeStyle: "classic" | "bright" | "gentle" | "cool";
                                /** @enum {string} */
                                frontHair: "straightBob" | "centerPart" | "airyBangs" | "sideSweep" | "commaBangs" | "shortFringe" | "sweptBack" | "ahoge";
                                /** @enum {string} */
                                hairColor: "slate" | "midnight" | "espresso" | "chestnut" | "honey" | "cobalt" | "sage" | "coral" | "plum" | "silver";
                                /**
                                 * @default none
                                 * @enum {string}
                                 */
                                headwear: "none" | "hardHat" | "cap" | "beanie" | "beret" | "headphones" | "catEars" | "bearEars" | "waterClip" | "ribbon";
                                /** @enum {string} */
                                kind: "bot";
                                /**
                                 * @default ivory
                                 * @enum {string}
                                 */
                                skinTone: "ivory" | "porcelain" | "peach" | "warmBeige" | "tan" | "deepBrown";
                                /**
                                 * @default 1
                                 * @enum {number}
                                 */
                                version: 1;
                            } | {
                                /** @enum {string} */
                                kind: "waterline";
                                /** @enum {string} */
                                portrait: "current" | "spring" | "summit" | "sunset" | "survey" | "iris" | "forest" | "tide";
                                /** @enum {number} */
                                version: 1;
                            }) | null;
                            avatarRevision?: number;
                            displayName: string;
                            enterpriseLogin?: string;
                            /** Format: uuid */
                            id: string;
                            login: string;
                            roles: ("platform_admin" | "employee")[];
                            /** @enum {string} */
                            status: "active" | "disabled";
                            systemPermissions?: string[];
                        };
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    getMyClipboardState: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        history: {
                            /** @enum {string} */
                            contentKind: "text" | "code" | "link" | "color" | "file-ref";
                            contentText: string;
                            /** Format: date-time */
                            copiedAt: string;
                            /** Format: date-time */
                            expiresAt: string;
                            /** Format: uuid */
                            id: string;
                            sourceAppId: string | null;
                            sourceIcon: string | null;
                            sourceLabel: string;
                        }[];
                        pinboards: {
                            /** @enum {string} */
                            color: "blue" | "indigo" | "emerald" | "amber" | "rose" | "slate";
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            name: string;
                            sortOrder: number;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        pins: {
                            /** @enum {string} */
                            contentKind: "text" | "code" | "link" | "color" | "file-ref";
                            contentText: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            /** Format: uuid */
                            pinboardId: string;
                            sortOrder: number;
                            sourceAppId: string | null;
                            sourceLabel: string;
                            title: string | null;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        settings: {
                            retentionDays: number;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    recordMyClipboardHistoryItem: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    contentText: string;
                    sourceAppId?: string | null;
                    sourceIcon?: string | null;
                    sourceLabel?: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        item: {
                            /** @enum {string} */
                            contentKind: "text" | "code" | "link" | "color" | "file-ref";
                            contentText: string;
                            /** Format: date-time */
                            copiedAt: string;
                            /** Format: date-time */
                            expiresAt: string;
                            /** Format: uuid */
                            id: string;
                            sourceAppId: string | null;
                            sourceIcon: string | null;
                            sourceLabel: string;
                        } | null;
                        persisted: boolean;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    clearMyClipboardHistory: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        deletedCount: number;
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    deleteMyClipboardHistoryItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                historyId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        deleted: true;
                        /** Format: uuid */
                        id: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    createMyClipboardPinboard: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    color?: "blue" | "indigo" | "emerald" | "amber" | "rose" | "slate";
                    name: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        color: "blue" | "indigo" | "emerald" | "amber" | "rose" | "slate";
                        /** Format: date-time */
                        createdAt: string;
                        /** Format: uuid */
                        id: string;
                        name: string;
                        sortOrder: number;
                        /** Format: date-time */
                        updatedAt: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    deleteMyClipboardPinboard: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                pinboardId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        deleted: true;
                        /** Format: uuid */
                        id: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateMyClipboardPinboard: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                pinboardId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    color?: "blue" | "indigo" | "emerald" | "amber" | "rose" | "slate";
                    name?: string;
                    sortOrder?: number;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        color: "blue" | "indigo" | "emerald" | "amber" | "rose" | "slate";
                        /** Format: date-time */
                        createdAt: string;
                        /** Format: uuid */
                        id: string;
                        name: string;
                        sortOrder: number;
                        /** Format: date-time */
                        updatedAt: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    createMyClipboardPin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    contentText: string;
                    /** Format: uuid */
                    pinboardId?: string;
                    sourceAppId?: string | null;
                    sourceLabel?: string;
                    title?: string | null;
                };
            };
        };
        responses: {
            /** @description Default Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        pin: {
                            /** @enum {string} */
                            contentKind: "text" | "code" | "link" | "color" | "file-ref";
                            contentText: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            /** Format: uuid */
                            pinboardId: string;
                            sortOrder: number;
                            sourceAppId: string | null;
                            sourceLabel: string;
                            title: string | null;
                            /** Format: date-time */
                            updatedAt: string;
                        };
                        pinboard: {
                            /** @enum {string} */
                            color: "blue" | "indigo" | "emerald" | "amber" | "rose" | "slate";
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            name: string;
                            sortOrder: number;
                            /** Format: date-time */
                            updatedAt: string;
                        };
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    deleteMyClipboardPin: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                pinId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        deleted: true;
                        /** Format: uuid */
                        id: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateMyClipboardPin: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                pinId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: uuid */
                    pinboardId?: string;
                    sortOrder?: number;
                    title?: string | null;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        contentKind: "text" | "code" | "link" | "color" | "file-ref";
                        contentText: string;
                        /** Format: date-time */
                        createdAt: string;
                        /** Format: uuid */
                        id: string;
                        /** Format: uuid */
                        pinboardId: string;
                        sortOrder: number;
                        sourceAppId: string | null;
                        sourceLabel: string;
                        title: string | null;
                        /** Format: date-time */
                        updatedAt: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateMyClipboardSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    retentionDays: number;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        retentionDays: number;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    streamMyPlatformEvents: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Server-Sent Events stream delivering user-scoped domain invalidation signals and session lock/expiry notifications */
            200: {
                headers: {
                    /** @description Disables proxy and browser caching for the live event stream */
                    "Cache-Control"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "text/event-stream": string;
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    listMyNotifications: {
        parameters: {
            query?: {
                cursor?: string;
                limit?: number;
                unreadOnly?: "true" | "false";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            action: {
                                appId: string;
                                /** @enum {string} */
                                kind: "open-app";
                                /** @default 打开 */
                                label: string;
                                /** @default / */
                                route: string;
                            } | null;
                            body: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            readAt: string | null;
                            sourceAppId: string | null;
                            sourceLabel: string;
                            /** @enum {string} */
                            sourceType: "system" | "app" | "user";
                            title: string;
                        }[];
                        nextCursor: string | null;
                        unreadCount: number;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    createMyNotification: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    action?: {
                        appId: string;
                        /** @enum {string} */
                        kind: "open-app";
                        /** @default 打开 */
                        label?: string;
                        /** @default / */
                        route?: string;
                    };
                    body: string;
                    sourceAppId?: string;
                    title: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        action: {
                            appId: string;
                            /** @enum {string} */
                            kind: "open-app";
                            /** @default 打开 */
                            label: string;
                            /** @default / */
                            route: string;
                        } | null;
                        body: string;
                        /** Format: date-time */
                        createdAt: string;
                        /** Format: uuid */
                        id: string;
                        readAt: string | null;
                        sourceAppId: string | null;
                        sourceLabel: string;
                        /** @enum {string} */
                        sourceType: "system" | "app" | "user";
                        title: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    deleteMyNotification: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        deleted: true;
                        /** Format: uuid */
                        id: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    patchMyNotification: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    read: boolean;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        id: string;
                        readAt: string | null;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    markAllMyNotificationsRead: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        updatedCount: number;
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    getMyPreferences: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        preferences: {
                            /**
                             * @default theme
                             * @enum {string}
                             */
                            accentColor: "theme" | "blue" | "emerald" | "violet" | "amber" | "crimson" | "custom";
                            accessibility: {
                                /** @default false */
                                highContrast: boolean;
                                /** @default false */
                                reduceMotion: boolean;
                                /** @default false */
                                reduceTransparency: boolean;
                            };
                            /** @default null */
                            customAccentHex: string | null;
                            /**
                             * @default regular
                             * @enum {string}
                             */
                            density: "compact" | "regular" | "comfortable";
                            dock: {
                                /** @default false */
                                autoHide: boolean;
                                /** @default 56 */
                                iconSize: number;
                                /** @default true */
                                magnification: boolean;
                                /**
                                 * @default scale
                                 * @enum {string}
                                 */
                                minimizeEffect: "scale" | "genie";
                                /** @default [] */
                                pinnedAppIds: string[];
                                /**
                                 * @default bottom
                                 * @enum {string}
                                 */
                                position: "bottom" | "left" | "right";
                            };
                            /**
                             * @default default
                             * @enum {string}
                             */
                            fontScale: "compact" | "default" | "large";
                            immersion: {
                                /** @default true */
                                cursorEnabled: boolean;
                                /** @default true */
                                frameMascotEnabled: boolean;
                                /** @default true */
                                themedEmojiEnabled: boolean;
                            };
                            launchpad: {
                                /** @default [] */
                                appOrder: string[];
                            };
                            /**
                             * @default liquid-glass
                             * @enum {string}
                             */
                            material: "liquid-glass" | "frosted" | "solid";
                            /**
                             * @default dark
                             * @enum {string}
                             */
                            theme: "light" | "dark" | "system";
                            /** @default default */
                            themeId: string;
                            widgets: {
                                /**
                                 * @default [
                                 *       {
                                 *         "config": {},
                                 *         "instanceId": "w-clock",
                                 *         "order": 0,
                                 *         "position": {
                                 *           "x": 0,
                                 *           "y": 0
                                 *         },
                                 *         "size": "sm",
                                 *         "widgetId": "system.clock"
                                 *       },
                                 *       {
                                 *         "config": {},
                                 *         "instanceId": "w-calendar",
                                 *         "order": 1,
                                 *         "position": {
                                 *           "x": 1,
                                 *           "y": 0
                                 *         },
                                 *         "size": "sm",
                                 *         "widgetId": "system.calendar"
                                 *       }
                                 *     ]
                                 */
                                items: {
                                    /** @default {} */
                                    config: {
                                        [key: string]: string | number | boolean;
                                    };
                                    instanceId: string;
                                    /** @default 0 */
                                    order: number;
                                    position?: {
                                        x: number;
                                        y: number;
                                    };
                                    /**
                                     * @default sm
                                     * @enum {string}
                                     */
                                    size: "sm" | "md" | "lg";
                                    widgetId: string;
                                }[];
                            };
                            /** @default [] */
                            windowRestore: {
                                appId: string;
                                bounds: {
                                    height: number;
                                    width: number;
                                    x: number;
                                    y: number;
                                };
                                /**
                                 * @default normal
                                 * @enum {string}
                                 */
                                mode: "normal" | "maximized";
                                restoreBounds?: {
                                    height: number;
                                    width: number;
                                    x: number;
                                    y: number;
                                };
                                /** @default / */
                                route: string;
                                /** @enum {string} */
                                snapZone?: "left" | "right" | "top" | "bottom" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
                            }[];
                            windows: {
                                /** @default true */
                                edgeSnap: boolean;
                                /** @default true */
                                tileGap: boolean;
                            };
                        };
                        revision: number;
                        /** @enum {number} */
                        schemaVersion: 1;
                        /** Format: date-time */
                        updatedAt: string;
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    updateMyPreferences: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    expectedRevision: number;
                    preferences: {
                        /**
                         * @default theme
                         * @enum {string}
                         */
                        accentColor?: "theme" | "blue" | "emerald" | "violet" | "amber" | "crimson" | "custom";
                        /** @default {} */
                        accessibility?: {
                            /** @default false */
                            highContrast?: boolean;
                            /** @default false */
                            reduceMotion?: boolean;
                            /** @default false */
                            reduceTransparency?: boolean;
                        };
                        /** @default null */
                        customAccentHex?: string | null;
                        /**
                         * @default regular
                         * @enum {string}
                         */
                        density?: "compact" | "regular" | "comfortable";
                        /** @default {} */
                        dock?: {
                            /** @default false */
                            autoHide?: boolean;
                            /** @default 56 */
                            iconSize?: number;
                            /** @default true */
                            magnification?: boolean;
                            /**
                             * @default scale
                             * @enum {string}
                             */
                            minimizeEffect?: "scale" | "genie";
                            /** @default [] */
                            pinnedAppIds?: string[];
                            /**
                             * @default bottom
                             * @enum {string}
                             */
                            position?: "bottom" | "left" | "right";
                        };
                        /**
                         * @default default
                         * @enum {string}
                         */
                        fontScale?: "compact" | "default" | "large";
                        /** @default {} */
                        immersion?: {
                            /** @default true */
                            cursorEnabled?: boolean;
                            /** @default true */
                            frameMascotEnabled?: boolean;
                            /** @default true */
                            themedEmojiEnabled?: boolean;
                        };
                        /** @default {} */
                        launchpad?: {
                            /** @default [] */
                            appOrder?: string[];
                        };
                        /**
                         * @default liquid-glass
                         * @enum {string}
                         */
                        material?: "liquid-glass" | "frosted" | "solid";
                        /**
                         * @default dark
                         * @enum {string}
                         */
                        theme?: "light" | "dark" | "system";
                        /** @default default */
                        themeId?: string;
                        /** @default {} */
                        widgets?: {
                            /**
                             * @default [
                             *       {
                             *         "config": {},
                             *         "instanceId": "w-clock",
                             *         "order": 0,
                             *         "position": {
                             *           "x": 0,
                             *           "y": 0
                             *         },
                             *         "size": "sm",
                             *         "widgetId": "system.clock"
                             *       },
                             *       {
                             *         "config": {},
                             *         "instanceId": "w-calendar",
                             *         "order": 1,
                             *         "position": {
                             *           "x": 1,
                             *           "y": 0
                             *         },
                             *         "size": "sm",
                             *         "widgetId": "system.calendar"
                             *       }
                             *     ]
                             */
                            items?: {
                                /** @default {} */
                                config?: {
                                    [key: string]: string | number | boolean;
                                };
                                instanceId: string;
                                /** @default 0 */
                                order?: number;
                                position?: {
                                    x: number;
                                    y: number;
                                };
                                /**
                                 * @default sm
                                 * @enum {string}
                                 */
                                size?: "sm" | "md" | "lg";
                                widgetId: string;
                            }[];
                        };
                        /** @default [] */
                        windowRestore?: {
                            appId: string;
                            bounds: {
                                height: number;
                                width: number;
                                x: number;
                                y: number;
                            };
                            /**
                             * @default normal
                             * @enum {string}
                             */
                            mode?: "normal" | "maximized";
                            restoreBounds?: {
                                height: number;
                                width: number;
                                x: number;
                                y: number;
                            };
                            /** @default / */
                            route?: string;
                            /** @enum {string} */
                            snapZone?: "left" | "right" | "top" | "bottom" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
                        }[];
                        /** @default {} */
                        windows?: {
                            /** @default true */
                            edgeSnap?: boolean;
                            /** @default true */
                            tileGap?: boolean;
                        };
                    };
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        preferences: {
                            /**
                             * @default theme
                             * @enum {string}
                             */
                            accentColor: "theme" | "blue" | "emerald" | "violet" | "amber" | "crimson" | "custom";
                            accessibility: {
                                /** @default false */
                                highContrast: boolean;
                                /** @default false */
                                reduceMotion: boolean;
                                /** @default false */
                                reduceTransparency: boolean;
                            };
                            /** @default null */
                            customAccentHex: string | null;
                            /**
                             * @default regular
                             * @enum {string}
                             */
                            density: "compact" | "regular" | "comfortable";
                            dock: {
                                /** @default false */
                                autoHide: boolean;
                                /** @default 56 */
                                iconSize: number;
                                /** @default true */
                                magnification: boolean;
                                /**
                                 * @default scale
                                 * @enum {string}
                                 */
                                minimizeEffect: "scale" | "genie";
                                /** @default [] */
                                pinnedAppIds: string[];
                                /**
                                 * @default bottom
                                 * @enum {string}
                                 */
                                position: "bottom" | "left" | "right";
                            };
                            /**
                             * @default default
                             * @enum {string}
                             */
                            fontScale: "compact" | "default" | "large";
                            immersion: {
                                /** @default true */
                                cursorEnabled: boolean;
                                /** @default true */
                                frameMascotEnabled: boolean;
                                /** @default true */
                                themedEmojiEnabled: boolean;
                            };
                            launchpad: {
                                /** @default [] */
                                appOrder: string[];
                            };
                            /**
                             * @default liquid-glass
                             * @enum {string}
                             */
                            material: "liquid-glass" | "frosted" | "solid";
                            /**
                             * @default dark
                             * @enum {string}
                             */
                            theme: "light" | "dark" | "system";
                            /** @default default */
                            themeId: string;
                            widgets: {
                                /**
                                 * @default [
                                 *       {
                                 *         "config": {},
                                 *         "instanceId": "w-clock",
                                 *         "order": 0,
                                 *         "position": {
                                 *           "x": 0,
                                 *           "y": 0
                                 *         },
                                 *         "size": "sm",
                                 *         "widgetId": "system.clock"
                                 *       },
                                 *       {
                                 *         "config": {},
                                 *         "instanceId": "w-calendar",
                                 *         "order": 1,
                                 *         "position": {
                                 *           "x": 1,
                                 *           "y": 0
                                 *         },
                                 *         "size": "sm",
                                 *         "widgetId": "system.calendar"
                                 *       }
                                 *     ]
                                 */
                                items: {
                                    /** @default {} */
                                    config: {
                                        [key: string]: string | number | boolean;
                                    };
                                    instanceId: string;
                                    /** @default 0 */
                                    order: number;
                                    position?: {
                                        x: number;
                                        y: number;
                                    };
                                    /**
                                     * @default sm
                                     * @enum {string}
                                     */
                                    size: "sm" | "md" | "lg";
                                    widgetId: string;
                                }[];
                            };
                            /** @default [] */
                            windowRestore: {
                                appId: string;
                                bounds: {
                                    height: number;
                                    width: number;
                                    x: number;
                                    y: number;
                                };
                                /**
                                 * @default normal
                                 * @enum {string}
                                 */
                                mode: "normal" | "maximized";
                                restoreBounds?: {
                                    height: number;
                                    width: number;
                                    x: number;
                                    y: number;
                                };
                                /** @default / */
                                route: string;
                                /** @enum {string} */
                                snapZone?: "left" | "right" | "top" | "bottom" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
                            }[];
                            windows: {
                                /** @default true */
                                edgeSnap: boolean;
                                /** @default true */
                                tileGap: boolean;
                            };
                        };
                        revision: number;
                        /** @enum {number} */
                        schemaVersion: 1;
                        /** Format: date-time */
                        updatedAt: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        currentRevision: number;
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    resolveMeSpotlightAiIntent: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    activeContext?: {
                        appId: string;
                        context: {
                            attributes?: {
                                [key: string]: string | number | boolean;
                            };
                            id: string;
                            label?: string;
                            selectionIds?: string[];
                            selectionTruncated?: boolean;
                            type: string;
                        };
                    } | null;
                    availableActions: {
                        appId: string;
                        appName: string;
                        commandId: string;
                        description?: string;
                        instanceId?: string;
                        /** @enum {string} */
                        mode: "navigate" | "draft";
                        paramsSchema?: {
                            [key: string]: {
                                description?: string;
                                enumValues?: string[];
                                required?: boolean;
                                /**
                                 * @default string
                                 * @enum {string}
                                 */
                                type?: "string" | "number" | "boolean" | "enum";
                            };
                        };
                        route?: string;
                        /** @enum {string} */
                        source: "manifest" | "instance" | "system" | "provider";
                        subtitle?: string;
                        title: string;
                        windowId?: string;
                    }[];
                    query: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @default null */
                        action: {
                            appId: string;
                            appName: string;
                            commandId: string;
                            inputText?: string;
                            instanceId?: string;
                            /** @enum {string} */
                            mode: "navigate" | "draft";
                            params?: {
                                [key: string]: string | number | boolean;
                            };
                            route?: string;
                            /** @enum {string} */
                            source: "manifest" | "instance" | "system" | "provider";
                            title: string;
                            windowId?: string;
                        } | null;
                        /**
                         * @default medium
                         * @enum {string}
                         */
                        confidence: "high" | "medium" | "low";
                        matched: boolean;
                        summary: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    runMeSpotlightAi: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    activeContext?: {
                        appId: string;
                        context: {
                            attributes?: {
                                [key: string]: string | number | boolean;
                            };
                            id: string;
                            label?: string;
                            selectionIds?: string[];
                            selectionTruncated?: boolean;
                            type: string;
                        };
                        pinnedFiles?: {
                            /** Format: uuid */
                            resourceId: string;
                            revision: {
                                /** @enum {string} */
                                mode: "latest";
                            } | {
                                /** @enum {string} */
                                mode: "pinned";
                                /** Format: uuid */
                                versionId: string;
                            };
                            /** @enum {number} */
                            v: 1;
                        }[];
                        referencedObjects?: {
                            id: string;
                            label?: string;
                            projectId?: string;
                            provider: string;
                            route?: string;
                            type: ("user" | "agent" | "department" | "project" | "discipline" | "engineering_object" | "task" | "file" | "drawing" | "model" | "message" | "conversation" | "submission" | "review" | "app") | string;
                            /**
                             * @default 1
                             * @enum {number}
                             */
                            v?: 1;
                            versionId?: string;
                        }[];
                    } | null;
                    /** @default [] */
                    availableActions?: {
                        appId: string;
                        appName: string;
                        commandId: string;
                        description?: string;
                        instanceId?: string;
                        /** @enum {string} */
                        mode: "navigate" | "draft";
                        paramsSchema?: {
                            [key: string]: {
                                description?: string;
                                enumValues?: string[];
                                required?: boolean;
                                /**
                                 * @default string
                                 * @enum {string}
                                 */
                                type?: "string" | "number" | "boolean" | "enum";
                            };
                        };
                        route?: string;
                        /** @enum {string} */
                        source: "manifest" | "instance" | "system" | "provider";
                        subtitle?: string;
                        title: string;
                        windowId?: string;
                    }[];
                    /** @default [] */
                    history?: {
                        content: string;
                        /** @enum {string} */
                        role: "user" | "assistant";
                        toolContext?: string;
                    }[];
                    query: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        budgetNotice?: string;
                        budgetTruncated?: boolean;
                        /** @default [] */
                        clientActions: ({
                            fileRef: {
                                /** Format: uuid */
                                resourceId: string;
                                revision: {
                                    /** @enum {string} */
                                    mode: "latest";
                                } | {
                                    /** @enum {string} */
                                    mode: "pinned";
                                    /** Format: uuid */
                                    versionId: string;
                                };
                                /** @enum {number} */
                                v: 1;
                            };
                            title?: string;
                            /** @enum {string} */
                            type: "files.preview";
                        } | {
                            fileRef: {
                                /** Format: uuid */
                                resourceId: string;
                                revision: {
                                    /** @enum {string} */
                                    mode: "latest";
                                } | {
                                    /** @enum {string} */
                                    mode: "pinned";
                                    /** Format: uuid */
                                    versionId: string;
                                };
                                /** @enum {number} */
                                v: 1;
                            };
                            title?: string;
                            /** @enum {string} */
                            type: "files.reveal";
                        } | {
                            folderId?: string | null;
                            locationId: string;
                            title?: string;
                            /** @enum {string} */
                            type: "files.open_directory";
                        } | {
                            appId: string;
                            route?: string;
                            title?: string;
                            /** @enum {string} */
                            type: "app.open";
                        } | {
                            appId: string;
                            args: {
                                [key: string]: unknown;
                            };
                            title?: string;
                            toolId: string;
                            /** @enum {string} */
                            type: "client.tool";
                        })[];
                        content: string;
                        /** @default [] */
                        evidence: {
                            cellRange?: string;
                            coverage: {
                                /** @default 0 */
                                charOffset: number;
                                complete: boolean;
                                deliveredSections?: number;
                                deliveredToModel: number;
                                extracted: number;
                                nextCharOffset?: number | null;
                                total: number;
                                totalSections?: number;
                                truncationReason?: string;
                                /**
                                 * @default chars
                                 * @enum {string}
                                 */
                                unit: "chars" | "sections" | "rows";
                            };
                            evidenceId: string;
                            sectionLabel?: string;
                            sheetName?: string;
                            sourceId: string;
                            /**
                             * @default file_document
                             * @enum {string}
                             */
                            sourceType: "file_document" | "spreadsheet" | "business_record";
                            title: string;
                            versionId?: string | null;
                            versionLabel?: string;
                        }[];
                        legacyAction?: {
                            appId: string;
                            appName: string;
                            commandId: string;
                            inputText?: string;
                            instanceId?: string;
                            /** @enum {string} */
                            mode: "navigate" | "draft";
                            params?: {
                                [key: string]: string | number | boolean;
                            };
                            route?: string;
                            /** @enum {string} */
                            source: "manifest" | "instance" | "system" | "provider";
                            title: string;
                            windowId?: string;
                        } | null;
                        model: string;
                        /** @default [] */
                        outputs: ({
                            items: {
                                extension?: string;
                                fileRef?: {
                                    /** Format: uuid */
                                    resourceId: string;
                                    revision: {
                                        /** @enum {string} */
                                        mode: "latest";
                                    } | {
                                        /** @enum {string} */
                                        mode: "pinned";
                                        /** Format: uuid */
                                        versionId: string;
                                    };
                                    /** @enum {number} */
                                    v: 1;
                                };
                                /** @enum {string} */
                                kind: "file" | "folder";
                                locationId: string;
                                locationName?: string;
                                name: string;
                                /** Format: uuid */
                                nodeId: string;
                                sizeBytes: number;
                                updatedAt?: string;
                                virtualPath?: string;
                            }[];
                            omittedPrivateCount?: number;
                            /** @enum {string} */
                            renderer: "file-list";
                            summary?: string;
                            title: string;
                            totalCount: number;
                        } | {
                            asOf?: string;
                            breakdown?: {
                                count: number;
                                label: string;
                                percent: number;
                                sizeBytes?: number;
                                sizeLabel?: string;
                            }[];
                            /** @enum {string} */
                            completeness?: "exact" | "sampled";
                            metrics: {
                                hint?: string;
                                label: string;
                                /** @enum {string} */
                                tone?: "neutral" | "brand" | "success" | "warning" | "danger";
                                value: string;
                            }[];
                            note?: string;
                            /** @enum {string} */
                            renderer: "stats";
                            sampledCount?: number;
                            scopeLabel?: string;
                            summary?: string;
                            title: string;
                            topFiles?: {
                                extension?: string;
                                fileRef?: {
                                    /** Format: uuid */
                                    resourceId: string;
                                    revision: {
                                        /** @enum {string} */
                                        mode: "latest";
                                    } | {
                                        /** @enum {string} */
                                        mode: "pinned";
                                        /** Format: uuid */
                                        versionId: string;
                                    };
                                    /** @enum {number} */
                                    v: 1;
                                };
                                /** @enum {string} */
                                kind: "file" | "folder";
                                locationId: string;
                                locationName?: string;
                                name: string;
                                /** Format: uuid */
                                nodeId: string;
                                sizeBytes: number;
                                updatedAt?: string;
                                virtualPath?: string;
                            }[];
                            totalCount?: number;
                        } | {
                            appId: string;
                            changes: {
                                action: string;
                                detail?: string;
                                sourceLabel: string;
                                targetLabel?: string;
                            }[];
                            commitPayload?: {
                                [key: string]: unknown;
                            };
                            /** @default 确认执行 */
                            confirmLabel: string;
                            /** Format: date-time */
                            expiresAt?: string;
                            planToken?: string;
                            /** @enum {string} */
                            renderer: "mutation-plan";
                            /**
                             * @default warning
                             * @enum {string}
                             */
                            riskTone: "neutral" | "warning" | "danger";
                            summary: string;
                            title: string;
                            toolId: string;
                            totalAffected: number;
                        } | {
                            items: {
                                appId: string;
                                badge?: string;
                                fileRef?: {
                                    /** Format: uuid */
                                    resourceId: string;
                                    revision: {
                                        /** @enum {string} */
                                        mode: "latest";
                                    } | {
                                        /** @enum {string} */
                                        mode: "pinned";
                                        /** Format: uuid */
                                        versionId: string;
                                    };
                                    /** @enum {number} */
                                    v: 1;
                                };
                                id: string;
                                route?: string;
                                /** @enum {string} */
                                statusTone?: "neutral" | "brand" | "success" | "warning" | "danger";
                                subtitle?: string;
                                title: string;
                            }[];
                            omittedPrivateCount?: number;
                            /** @enum {string} */
                            renderer: "resource-list";
                            summary?: string;
                            title: string;
                            totalCount: number;
                        } | {
                            markdown: string;
                            /** @enum {string} */
                            renderer: "markdown";
                            title?: string;
                        })[];
                        reasoningContent?: string;
                        requestId: string;
                        runId?: string;
                        /** @default [] */
                        steps: {
                            appId: string | "system";
                            appName: string;
                            callId: string;
                            /** @enum {string} */
                            kind: "query" | "mutation" | "ui_action";
                            /** @enum {string} */
                            status: "running" | "completed" | "awaiting_confirmation" | "error";
                            summary?: string;
                            title: string;
                            toolId: string;
                        }[];
                        /** Format: uuid */
                        taskId?: string;
                        usage: {
                            /** @default 0 */
                            inputTokens: number;
                            /** @default 0 */
                            modelCalls: number;
                            /** @default 0 */
                            outputTokens: number;
                            /** @default 0 */
                            totalTokens: number;
                        };
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    listMyTodos: {
        parameters: {
            query?: {
                appId?: string;
                limit?: number;
                status?: "open" | "all";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        fetchedAt: string;
                        items: {
                            appId: string;
                            deepLink: {
                                appId: string;
                                route: string;
                            };
                            /** @default null */
                            dueAt: string | null;
                            externalId: string;
                            id: string;
                            /**
                             * @default normal
                             * @enum {string}
                             */
                            priority: "low" | "normal" | "high" | "urgent";
                            providerId: string;
                            sourceLabel: string;
                            /** @enum {string} */
                            status: "pending" | "in_progress" | "completed" | "cancelled";
                            summary?: string;
                            title: string;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        providers: {
                            appId: string;
                            errorMessage?: string;
                            id: string;
                            label: string;
                            /** @enum {string} */
                            status: "ok" | "degraded";
                        }[];
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    getMyWidgetData: {
        parameters: {
            query?: {
                config?: string;
            };
            header?: never;
            path: {
                widgetId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        data: {
                            action?: {
                                appId: string;
                                route: string;
                            };
                            delta?: string;
                            headline: string;
                            /** @enum {string} */
                            kind: "metric";
                            secondaryMetrics?: {
                                label: string;
                                /** @enum {string} */
                                tone?: "neutral" | "positive" | "warning" | "danger";
                                value: string;
                            }[];
                            /**
                             * @default neutral
                             * @enum {string}
                             */
                            status: "neutral" | "positive" | "warning" | "danger";
                            unit?: string;
                            /** Format: date-time */
                            updatedAt: string;
                            value: string;
                        } | {
                            /** @default 暂无条目 */
                            emptyText: string;
                            heading: string;
                            items: {
                                action?: {
                                    appId: string;
                                    route: string;
                                };
                                badge?: string;
                                id: string;
                                meta?: string;
                                subtitle?: string;
                                title: string;
                                /** @enum {string} */
                                tone?: "neutral" | "positive" | "warning" | "danger";
                            }[];
                            /** @enum {string} */
                            kind: "list";
                            primaryAction?: {
                                appId: string;
                                route: string;
                            };
                            summary?: string;
                            totalCount?: number;
                            /** Format: date-time */
                            updatedAt: string;
                        } | {
                            events: {
                                action?: {
                                    appId: string;
                                    route: string;
                                };
                                detail?: string;
                                id: string;
                                /**
                                 * @default upcoming
                                 * @enum {string}
                                 */
                                state: "done" | "active" | "upcoming";
                                timeLabel: string;
                                title: string;
                            }[];
                            heading: string;
                            /** @enum {string} */
                            kind: "timeline";
                            summary?: string;
                            /** Format: date-time */
                            updatedAt: string;
                        } | {
                            action?: {
                                appId: string;
                                route: string;
                            };
                            /** @default [] */
                            breakdown: {
                                detail?: string;
                                id: string;
                                label: string;
                                percent: number;
                                /**
                                 * @default neutral
                                 * @enum {string}
                                 */
                                status: "neutral" | "positive" | "warning" | "danger";
                            }[];
                            heading: string;
                            /** @enum {string} */
                            kind: "progress";
                            /** @default [] */
                            milestones: {
                                dateLabel: string;
                                /** @default false */
                                done: boolean;
                                id: string;
                                /** @default false */
                                overdue: boolean;
                                title: string;
                            }[];
                            /** @default 0 */
                            overdueCount: number;
                            percent: number;
                            stage?: string;
                            /**
                             * @default neutral
                             * @enum {string}
                             */
                            status: "neutral" | "positive" | "warning" | "danger";
                            subject?: string;
                            summary?: string;
                            /** Format: date-time */
                            updatedAt: string;
                        } | {
                            /** @default 暂无最近文件 */
                            emptyText: string;
                            files: {
                                action?: {
                                    appId: string;
                                    route: string;
                                };
                                /** @default  */
                                extension: string;
                                id: string;
                                locationLabel?: string;
                                modifiedLabel?: string;
                                name: string;
                                ownerLabel?: string;
                                sizeLabel?: string;
                            }[];
                            heading: string;
                            /** @enum {string} */
                            kind: "file-list";
                            primaryAction?: {
                                appId: string;
                                route: string;
                            };
                            summary?: string;
                            totalCount: number;
                            /** Format: date-time */
                            updatedAt: string;
                        } | {
                            action?: {
                                appId: string;
                                route: string;
                            };
                            /**
                             * @default line
                             * @enum {string}
                             */
                            chartType: "line" | "bar";
                            delta?: string;
                            heading: string;
                            /** @enum {string} */
                            kind: "chart";
                            points: {
                                label: string;
                                value: number;
                            }[];
                            /**
                             * @default neutral
                             * @enum {string}
                             */
                            status: "neutral" | "positive" | "warning" | "danger";
                            unit?: string;
                            /** Format: date-time */
                            updatedAt: string;
                            value: string;
                        } | {
                            /** @default 暂无动态 */
                            emptyText: string;
                            heading: string;
                            items: {
                                action?: {
                                    appId: string;
                                    route: string;
                                };
                                actor: string;
                                detail?: string;
                                id: string;
                                tag?: string;
                                timeLabel: string;
                                title: string;
                                /** @enum {string} */
                                tone?: "neutral" | "positive" | "warning" | "danger";
                            }[];
                            /** @enum {string} */
                            kind: "activity";
                            primaryAction?: {
                                appId: string;
                                route: string;
                            };
                            totalCount?: number;
                            /** Format: date-time */
                            updatedAt: string;
                        } | {
                            actions: {
                                action: {
                                    appId: string;
                                    route: string;
                                };
                                badge?: string;
                                description?: string;
                                id: string;
                                label: string;
                            }[];
                            heading: string;
                            /** @enum {string} */
                            kind: "quick-actions";
                            summary?: string;
                            /** Format: date-time */
                            updatedAt: string;
                        };
                        source: "system" | string;
                        widgetId: string;
                    };
                };
            };
            /** @description Default Response */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            504: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    listMyWidgetsCatalog: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        widgets: {
                            allowedSizes: ("sm" | "md" | "lg")[];
                            allowMultiple?: boolean;
                            configFields?: {
                                defaultValue?: string | number | boolean;
                                description?: string;
                                key: string;
                                label: string;
                                options?: {
                                    label: string;
                                    value: string;
                                }[];
                                placeholder?: string;
                                required?: boolean;
                                /** @enum {string} */
                                type: "text" | "select" | "boolean" | "number";
                            }[];
                            dataProviderKey?: string;
                            /** @enum {number} */
                            dataVersion: 1;
                            /** @enum {string} */
                            defaultSize: "sm" | "md" | "lg";
                            /** @default  */
                            description: string;
                            id: string;
                            refreshIntervalMs?: number;
                            /** @enum {string} */
                            rendererKind: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                            source: "system" | string;
                            title: string;
                            views?: {
                                lg?: {
                                    maxItems?: number;
                                    /** @enum {string} */
                                    renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                    showBreakdown?: boolean;
                                    showDetails?: boolean;
                                    showLocation?: boolean;
                                    showMilestones?: boolean;
                                    showModifiedTime?: boolean;
                                    showOwner?: boolean;
                                };
                                md?: {
                                    maxItems?: number;
                                    /** @enum {string} */
                                    renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                    showBreakdown?: boolean;
                                    showDetails?: boolean;
                                    showLocation?: boolean;
                                    showMilestones?: boolean;
                                    showModifiedTime?: boolean;
                                    showOwner?: boolean;
                                };
                                sm?: {
                                    maxItems?: number;
                                    /** @enum {string} */
                                    renderer?: "clock" | "calendar" | "metric" | "list" | "timeline" | "progress" | "chart" | "file-list" | "activity" | "quick-actions";
                                    showBreakdown?: boolean;
                                    showDetails?: boolean;
                                    showLocation?: boolean;
                                    showMilestones?: boolean;
                                    showModifiedTime?: boolean;
                                    showOwner?: boolean;
                                };
                            };
                        }[];
                    };
                };
            };
            /** @description Default Response */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
            /** @description Default Response */
            423: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
                            };
                            message: string;
                            requestId: string;
                            retryable?: boolean;
                        };
                    };
                };
            };
        };
    };
    getHealthLive: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        status: "ok" | "degraded" | "error";
                        /** Format: date-time */
                        timestamp: string;
                    };
                };
            };
        };
    };
    getHealthReady: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Default Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        status: "ok" | "degraded" | "error";
                        /** Format: date-time */
                        timestamp: string;
                    };
                };
            };
            /** @description Default Response */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        status: "ok" | "degraded" | "error";
                        /** Format: date-time */
                        timestamp: string;
                    };
                };
            };
        };
    };
}
