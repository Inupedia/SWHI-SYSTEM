/* eslint-disable */
/**
 * Auto-generated from contracts/openapi/app-factory.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
export interface paths {
    "/api/v1/app-factory/auth/exchange": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Exchange a one-time SWHI Launch Assertion Ticket for a Factory business session cookie */
        post: operations["exchangeFactoryLaunchTicket"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Revoke the current App Factory business session and clear the session cookie */
        post: operations["logoutFactorySession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/budget-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get the active generation budget policy and its configuration source */
        get: operations["getBudgetSettings"];
        put?: never;
        /** Update the persistent generation budget policy */
        post: operations["saveBudgetSettings"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/creations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List generated app creations owned by the current user with cursor pagination */
        get: operations["listCreations"];
        put?: never;
        /** Create a new generated application and enqueue its initial generation job */
        post: operations["createCreation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/creations/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get full detail, versions, latest operation, and refinement history for a creation */
        get: operations["getCreation"];
        put?: never;
        post?: never;
        /** Delete an uninstalled creation and clean up its previews and artifacts */
        delete: operations["deleteCreation"];
        options?: never;
        head?: never;
        /** Rename a generated application creation */
        patch: operations["renameCreation"];
        trace?: never;
    };
    "/api/v1/app-factory/creations/{id}/refinements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Enqueue a refinement job against an approved base version of a creation */
        post: operations["createCreationRefinement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/creations/{id}/releases/{version}/install": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Start an asynchronous install or update operation for an approved creation version */
        post: operations["installCreationRelease"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/creations/{id}/rollback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Start an asynchronous rollback operation to a previously approved creation version */
        post: operations["rollbackCreationRelease"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/creations/{id}/uninstall": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Start an asynchronous uninstall operation removing an installed generated app from the catalog */
        post: operations["uninstallCreation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/creations/{id}/versions/{versionId}/acceptance": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get sanitized release gates, QA reports, and visual verification summary for a creation version */
        get: operations["getCreationVersionAcceptance"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/jobs/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get current snapshot, progress, usage, and preview state for a generation job */
        get: operations["getJob"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/jobs/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Request transactional cancellation of an active generation job */
        post: operations["cancelJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/jobs/{id}/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Poll incremental job timeline events after a given sequence cursor */
        get: operations["listJobEvents"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/jobs/{id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Allocate or reuse an isolated preview descriptor reference for a job candidate version */
        post: operations["requestJobPreview"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/jobs/{id}/resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resume a blocked generation job from its last checkpoint, optionally with admin budget top-up or provider migration */
        post: operations["resumeJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/model-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get configured model provider settings and Runner readiness */
        get: operations["getModelSettings"];
        put?: never;
        /** Probe and persist model provider credentials and model selections */
        post: operations["saveModelSettings"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/model-settings/models": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Discover available models from a configured or candidate provider endpoint */
        post: operations["discoverProviderModels"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/operations/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get status and outcome of an asynchronous release lifecycle operation */
        get: operations["getReleaseOperation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/app-factory/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get current App Factory business session status and CSRF token */
        get: operations["getFactorySession"];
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
        /** Readiness probe verifying PostgreSQL and Runner connectivity */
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
    exchangeFactoryLaunchTicket: {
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
                        authenticated: boolean;
                        /** @default null */
                        businessSessionId: string | null;
                        csrfToken?: string;
                        /** @default true */
                        enabled: boolean;
                        /** @default [] */
                        grantedCapabilities: string[];
                        /** @default null */
                        sessionExpiresAt: string | null;
                        /** @default null */
                        user: {
                            displayName: string;
                            id: string;
                            login: string;
                            /** @default [] */
                            roles: string[];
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
    logoutFactorySession: {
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
    getBudgetSettings: {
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
                        policy: {
                            deadlineMinutes: number;
                            maxModelCalls: number;
                            maxTokens: number;
                            /**
                             * @default pause_for_approval
                             * @enum {string}
                             */
                            onBudgetExceeded: "pause_for_approval" | "fail";
                            /** @default 0 */
                            softTokens: number;
                            updatedAt?: string | null;
                        };
                        /** @enum {string} */
                        source: "database" | "env";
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
    saveBudgetSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    deadlineMinutes: number;
                    maxModelCalls: number;
                    maxTokens: number;
                    /**
                     * @default pause_for_approval
                     * @enum {string}
                     */
                    onBudgetExceeded?: "pause_for_approval" | "fail";
                    /** @default 0 */
                    softTokens?: number;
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
                        policy: {
                            deadlineMinutes: number;
                            maxModelCalls: number;
                            maxTokens: number;
                            /**
                             * @default pause_for_approval
                             * @enum {string}
                             */
                            onBudgetExceeded: "pause_for_approval" | "fail";
                            /** @default 0 */
                            softTokens: number;
                            updatedAt?: string | null;
                        };
                        /** @enum {string} */
                        source: "database" | "env";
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
    listCreations: {
        parameters: {
            query?: {
                cursor?: string;
                limit?: number;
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
                        creations: {
                            /** @default null */
                            activeJob: {
                                attempt: number;
                                /** @default null */
                                baseVersionId: string | null;
                                budget: {
                                    deadlineAt: string | null;
                                    maxModelCalls: number;
                                    maxSubagents: number;
                                    maxTokens: number;
                                    /** @enum {string} */
                                    onBudgetExceeded?: "pause_for_approval" | "fail";
                                    softTokens?: number;
                                };
                                /** @default null */
                                candidateVersion: string | null;
                                /** Format: date-time */
                                createdAt: string;
                                /** Format: uuid */
                                creationId: string;
                                /** @default null */
                                error: {
                                    /** @enum {string} */
                                    code: "invalid_requirement" | "provider_auth_failed" | "provider_unavailable" | "budget_exhausted" | "deadline_exceeded" | "design_gate_failed" | "build_gate_failed" | "test_gate_failed" | "visual_gate_failed" | "artifact_missing" | "runner_lost" | "no_progress" | "workspace_violation" | "model_migration_required" | "corrupted_checkpoint" | "cancelled" | "internal";
                                    evidenceRef?: string;
                                    message: string;
                                    /** @default false */
                                    retryable: boolean;
                                } | null;
                                /** @default null */
                                feedback: string | null;
                                /** @default null */
                                finishedAt: string | null;
                                /** Format: uuid */
                                id: string;
                                /** @enum {string} */
                                kind: "create" | "refine";
                                preview: {
                                    available: boolean;
                                    expiresAt?: string | null;
                                    /** @default null */
                                    previewId: string | null;
                                    /** @default null */
                                    status: ("prototype" | "pending" | "ready" | "expired" | "revoked") | null;
                                    /** @default null */
                                    version: string | null;
                                };
                                /** @default null */
                                progress: {
                                    message: string;
                                    percent: number;
                                    /** @enum {string} */
                                    stage: "design" | "build" | "ship";
                                } | null;
                                requirement: string;
                                /** @enum {string} */
                                stage: "design" | "build" | "ship";
                                /** @default null */
                                startedAt: string | null;
                                /** @enum {string} */
                                status: "queued" | "running" | "cancelling" | "cancelled" | "failed" | "blocked" | "succeeded";
                                /** Format: date-time */
                                updatedAt: string;
                                usage: {
                                    /** @default null */
                                    durationMs: number | null;
                                    /** @default null */
                                    finishedAt: string | null;
                                    /** @default 0 */
                                    inputTokens: number;
                                    /** @default 0 */
                                    modelCalls: number;
                                    /** @default 0 */
                                    outputTokens: number;
                                    /** @default null */
                                    startedAt: string | null;
                                    /** @default 0 */
                                    subagents: number;
                                    totalTokens?: number;
                                };
                            } | null;
                            appId: string;
                            /** @default 0 */
                            catalogRevision: number;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            installedVersion: string | null;
                            /** @default null */
                            latestVersion: {
                                /** @default null */
                                approvedAt: string | null;
                                /** @default null */
                                artifactSha256: string | null;
                                /** Format: date-time */
                                createdAt: string;
                                /** @default null */
                                gates: {
                                    /** @enum {string} */
                                    build: "pass" | "fail" | "blocked" | "not_run";
                                    /** @enum {string} */
                                    design: "pass" | "fail" | "blocked" | "not_run";
                                    /** @enum {string} */
                                    ship: "pass" | "fail" | "blocked" | "not_run";
                                } | null;
                                /** Format: uuid */
                                id: string;
                                /** @default null */
                                installedAt: string | null;
                                /** @default null */
                                origin: string | null;
                                /** @default false */
                                rollbackEligible: boolean;
                                /** @default null */
                                sourceSha256: string | null;
                                /** @enum {string} */
                                status: "candidate" | "approved" | "installed" | "superseded" | "revoked" | "failed";
                                version: string;
                            } | null;
                            /** @enum {string} */
                            state: "active" | "uninstalled";
                            title: string;
                            /** Format: date-time */
                            updatedAt: string;
                            versionCount: number;
                        }[];
                        /** @default null */
                        nextCursor: string | null;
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
    createCreation: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    idempotencyKey: string;
                    requirement: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        creationId: string;
                        /** Format: uuid */
                        jobId: string;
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
    getCreation: {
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
                        /** @default null */
                        activeJob: {
                            attempt: number;
                            /** @default null */
                            baseVersionId: string | null;
                            budget: {
                                deadlineAt: string | null;
                                maxModelCalls: number;
                                maxSubagents: number;
                                maxTokens: number;
                                /** @enum {string} */
                                onBudgetExceeded?: "pause_for_approval" | "fail";
                                softTokens?: number;
                            };
                            /** @default null */
                            candidateVersion: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            creationId: string;
                            /** @default null */
                            error: {
                                /** @enum {string} */
                                code: "invalid_requirement" | "provider_auth_failed" | "provider_unavailable" | "budget_exhausted" | "deadline_exceeded" | "design_gate_failed" | "build_gate_failed" | "test_gate_failed" | "visual_gate_failed" | "artifact_missing" | "runner_lost" | "no_progress" | "workspace_violation" | "model_migration_required" | "corrupted_checkpoint" | "cancelled" | "internal";
                                evidenceRef?: string;
                                message: string;
                                /** @default false */
                                retryable: boolean;
                            } | null;
                            /** @default null */
                            feedback: string | null;
                            /** @default null */
                            finishedAt: string | null;
                            /** Format: uuid */
                            id: string;
                            /** @enum {string} */
                            kind: "create" | "refine";
                            preview: {
                                available: boolean;
                                expiresAt?: string | null;
                                /** @default null */
                                previewId: string | null;
                                /** @default null */
                                status: ("prototype" | "pending" | "ready" | "expired" | "revoked") | null;
                                /** @default null */
                                version: string | null;
                            };
                            /** @default null */
                            progress: {
                                message: string;
                                percent: number;
                                /** @enum {string} */
                                stage: "design" | "build" | "ship";
                            } | null;
                            requirement: string;
                            /** @enum {string} */
                            stage: "design" | "build" | "ship";
                            /** @default null */
                            startedAt: string | null;
                            /** @enum {string} */
                            status: "queued" | "running" | "cancelling" | "cancelled" | "failed" | "blocked" | "succeeded";
                            /** Format: date-time */
                            updatedAt: string;
                            usage: {
                                /** @default null */
                                durationMs: number | null;
                                /** @default null */
                                finishedAt: string | null;
                                /** @default 0 */
                                inputTokens: number;
                                /** @default 0 */
                                modelCalls: number;
                                /** @default 0 */
                                outputTokens: number;
                                /** @default null */
                                startedAt: string | null;
                                /** @default 0 */
                                subagents: number;
                                totalTokens?: number;
                            };
                        } | null;
                        appId: string;
                        /** @default 0 */
                        catalogRevision: number;
                        /** Format: date-time */
                        createdAt: string;
                        /** Format: uuid */
                        id: string;
                        /** @default null */
                        installedVersion: string | null;
                        /** @default null */
                        latestJob: {
                            attempt: number;
                            /** @default null */
                            baseVersionId: string | null;
                            budget: {
                                deadlineAt: string | null;
                                maxModelCalls: number;
                                maxSubagents: number;
                                maxTokens: number;
                                /** @enum {string} */
                                onBudgetExceeded?: "pause_for_approval" | "fail";
                                softTokens?: number;
                            };
                            /** @default null */
                            candidateVersion: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            creationId: string;
                            /** @default null */
                            error: {
                                /** @enum {string} */
                                code: "invalid_requirement" | "provider_auth_failed" | "provider_unavailable" | "budget_exhausted" | "deadline_exceeded" | "design_gate_failed" | "build_gate_failed" | "test_gate_failed" | "visual_gate_failed" | "artifact_missing" | "runner_lost" | "no_progress" | "workspace_violation" | "model_migration_required" | "corrupted_checkpoint" | "cancelled" | "internal";
                                evidenceRef?: string;
                                message: string;
                                /** @default false */
                                retryable: boolean;
                            } | null;
                            /** @default null */
                            feedback: string | null;
                            /** @default null */
                            finishedAt: string | null;
                            /** Format: uuid */
                            id: string;
                            /** @enum {string} */
                            kind: "create" | "refine";
                            preview: {
                                available: boolean;
                                expiresAt?: string | null;
                                /** @default null */
                                previewId: string | null;
                                /** @default null */
                                status: ("prototype" | "pending" | "ready" | "expired" | "revoked") | null;
                                /** @default null */
                                version: string | null;
                            };
                            /** @default null */
                            progress: {
                                message: string;
                                percent: number;
                                /** @enum {string} */
                                stage: "design" | "build" | "ship";
                            } | null;
                            requirement: string;
                            /** @enum {string} */
                            stage: "design" | "build" | "ship";
                            /** @default null */
                            startedAt: string | null;
                            /** @enum {string} */
                            status: "queued" | "running" | "cancelling" | "cancelled" | "failed" | "blocked" | "succeeded";
                            /** Format: date-time */
                            updatedAt: string;
                            usage: {
                                /** @default null */
                                durationMs: number | null;
                                /** @default null */
                                finishedAt: string | null;
                                /** @default 0 */
                                inputTokens: number;
                                /** @default 0 */
                                modelCalls: number;
                                /** @default 0 */
                                outputTokens: number;
                                /** @default null */
                                startedAt: string | null;
                                /** @default 0 */
                                subagents: number;
                                totalTokens?: number;
                            };
                        } | null;
                        /** @default null */
                        latestOperation: {
                            /** @default null */
                            catalogRevision: number | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            creationId: string;
                            /** @default null */
                            error: {
                                /** @enum {string} */
                                code: "version_not_found" | "version_not_approved" | "evidence_incomplete" | "revision_conflict" | "already_installed" | "not_installed" | "invalid_transition" | "health_check_failed" | "catalog_unavailable" | "rollback_target_incompatible" | "cancelled" | "internal";
                                message: string;
                                /** @default false */
                                retryable: boolean;
                            } | null;
                            /** @default null */
                            expectedRevision: number | null;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            jobId: string | null;
                            /** @enum {string} */
                            kind: "install" | "update" | "rollback" | "uninstall";
                            /** @default  */
                            message: string;
                            /** @enum {string} */
                            status: "pending" | "preparing" | "checking" | "activating" | "completed" | "failed" | "blocked";
                            /** @default null */
                            targetVersionId: string | null;
                            /** Format: date-time */
                            updatedAt: string;
                            /** @default null */
                            version: string | null;
                        } | null;
                        /** @default null */
                        latestVersion: {
                            /** @default null */
                            approvedAt: string | null;
                            /** @default null */
                            artifactSha256: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** @default null */
                            gates: {
                                /** @enum {string} */
                                build: "pass" | "fail" | "blocked" | "not_run";
                                /** @enum {string} */
                                design: "pass" | "fail" | "blocked" | "not_run";
                                /** @enum {string} */
                                ship: "pass" | "fail" | "blocked" | "not_run";
                            } | null;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            installedAt: string | null;
                            /** @default null */
                            origin: string | null;
                            /** @default false */
                            rollbackEligible: boolean;
                            /** @default null */
                            sourceSha256: string | null;
                            /** @enum {string} */
                            status: "candidate" | "approved" | "installed" | "superseded" | "revoked" | "failed";
                            version: string;
                        } | null;
                        /** @default [] */
                        refinementHistory: {
                            /** @default null */
                            baseVersionId: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** @default null */
                            feedback: string | null;
                            /** Format: uuid */
                            id: string;
                            /** @enum {string} */
                            status: "queued" | "running" | "cancelling" | "cancelled" | "failed" | "blocked" | "succeeded";
                        }[];
                        requirement: string;
                        /** @enum {string} */
                        state: "active" | "uninstalled";
                        title: string;
                        /** Format: date-time */
                        updatedAt: string;
                        versionCount: number;
                        versions: {
                            /** @default null */
                            approvedAt: string | null;
                            /** @default null */
                            artifactSha256: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** @default null */
                            gates: {
                                /** @enum {string} */
                                build: "pass" | "fail" | "blocked" | "not_run";
                                /** @enum {string} */
                                design: "pass" | "fail" | "blocked" | "not_run";
                                /** @enum {string} */
                                ship: "pass" | "fail" | "blocked" | "not_run";
                            } | null;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            installedAt: string | null;
                            /** @default null */
                            origin: string | null;
                            /** @default false */
                            rollbackEligible: boolean;
                            /** @default null */
                            sourceSha256: string | null;
                            /** @enum {string} */
                            status: "candidate" | "approved" | "installed" | "superseded" | "revoked" | "failed";
                            version: string;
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
    deleteCreation: {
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
    renameCreation: {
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
                    title: string;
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
                        title: string;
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
    createCreationRefinement: {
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
                    /** Format: uuid */
                    baseVersionId: string;
                    feedback: string;
                    idempotencyKey: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        jobId: string;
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
    installCreationRelease: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                version: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    expectedRevision: number;
                    idempotencyKey: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        operationId: string;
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
    rollbackCreationRelease: {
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
                    expectedRevision: number;
                    idempotencyKey: string;
                    /** Format: uuid */
                    versionId: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        operationId: string;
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
    uninstallCreation: {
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
                    expectedRevision: number;
                    idempotencyKey: string;
                };
            };
        };
        responses: {
            /** @description Default Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        operationId: string;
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
    getCreationVersionAcceptance: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                versionId: string;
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
                        qaReports: {
                            /** @enum {string} */
                            engine: "chromium" | "webkit";
                            failed: number;
                            passed: number;
                            skipped: number;
                        }[];
                        release: {
                            gates: {
                                build: {
                                    /** @default  */
                                    detail: string;
                                    /** @default [] */
                                    evidence: string[];
                                    id: string;
                                    /** @enum {string} */
                                    status: "pass" | "fail" | "blocked" | "not_run";
                                }[];
                                design: {
                                    /** @default  */
                                    detail: string;
                                    /** @default [] */
                                    evidence: string[];
                                    id: string;
                                    /** @enum {string} */
                                    status: "pass" | "fail" | "blocked" | "not_run";
                                }[];
                                ship: {
                                    /** @default  */
                                    detail: string;
                                    /** @default [] */
                                    evidence: string[];
                                    id: string;
                                    /** @enum {string} */
                                    status: "pass" | "fail" | "blocked" | "not_run";
                                }[];
                            };
                        } | null;
                        visualReport: {
                            /** @default [] */
                            findings: {
                                id: string;
                                /** @enum {string} */
                                severity: "blocker" | "major" | "minor" | "note";
                                summary: string;
                            }[];
                            notes: string;
                            /** @enum {string} */
                            verdict: "pass" | "fail";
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
    getJob: {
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
                        attempt: number;
                        /** @default null */
                        baseVersionId: string | null;
                        budget: {
                            deadlineAt: string | null;
                            maxModelCalls: number;
                            maxSubagents: number;
                            maxTokens: number;
                            /** @enum {string} */
                            onBudgetExceeded?: "pause_for_approval" | "fail";
                            softTokens?: number;
                        };
                        /** @default null */
                        candidateVersion: string | null;
                        /** Format: date-time */
                        createdAt: string;
                        /** Format: uuid */
                        creationId: string;
                        /** @default null */
                        error: {
                            /** @enum {string} */
                            code: "invalid_requirement" | "provider_auth_failed" | "provider_unavailable" | "budget_exhausted" | "deadline_exceeded" | "design_gate_failed" | "build_gate_failed" | "test_gate_failed" | "visual_gate_failed" | "artifact_missing" | "runner_lost" | "no_progress" | "workspace_violation" | "model_migration_required" | "corrupted_checkpoint" | "cancelled" | "internal";
                            evidenceRef?: string;
                            message: string;
                            /** @default false */
                            retryable: boolean;
                        } | null;
                        /** @default null */
                        feedback: string | null;
                        /** @default null */
                        finishedAt: string | null;
                        /** Format: uuid */
                        id: string;
                        /** @enum {string} */
                        kind: "create" | "refine";
                        preview: {
                            available: boolean;
                            expiresAt?: string | null;
                            /** @default null */
                            previewId: string | null;
                            /** @default null */
                            status: ("prototype" | "pending" | "ready" | "expired" | "revoked") | null;
                            /** @default null */
                            version: string | null;
                        };
                        /** @default null */
                        progress: {
                            message: string;
                            percent: number;
                            /** @enum {string} */
                            stage: "design" | "build" | "ship";
                        } | null;
                        requirement: string;
                        /** @enum {string} */
                        stage: "design" | "build" | "ship";
                        /** @default null */
                        startedAt: string | null;
                        /** @enum {string} */
                        status: "queued" | "running" | "cancelling" | "cancelled" | "failed" | "blocked" | "succeeded";
                        /** Format: date-time */
                        updatedAt: string;
                        usage: {
                            /** @default null */
                            durationMs: number | null;
                            /** @default null */
                            finishedAt: string | null;
                            /** @default 0 */
                            inputTokens: number;
                            /** @default 0 */
                            modelCalls: number;
                            /** @default 0 */
                            outputTokens: number;
                            /** @default null */
                            startedAt: string | null;
                            /** @default 0 */
                            subagents: number;
                            totalTokens?: number;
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
    cancelJob: {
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
                    idempotencyKey: string;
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
                        jobId: string;
                        /** @enum {string} */
                        operationState: "requested" | "draining" | "stopped" | "timeout";
                        /** @enum {string} */
                        status: "queued" | "running" | "cancelling" | "cancelled" | "failed" | "blocked" | "succeeded";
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
    listJobEvents: {
        parameters: {
            query?: {
                after?: number;
                limit?: number;
            };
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
                        events: {
                            /** Format: date-time */
                            at: string;
                            /** Format: uuid */
                            jobId: string;
                            message: string;
                            /** @default {} */
                            payload: {
                                [key: string]: unknown;
                            };
                            /**
                             * @default 1
                             * @enum {number}
                             */
                            schemaVersion: 1;
                            seq: number;
                            stage: ("design" | "build" | "ship") | null;
                            /** @enum {string} */
                            type: "job.queued" | "job.started" | "job.reconnected" | "stage.started" | "stage.completed" | "stage.failed" | "phase.activity" | "agent.activity" | "review.started" | "review.completed" | "artifact.created" | "build.completed" | "test.completed" | "visual.completed" | "preview.ready" | "job.rework" | "job.succeeded" | "job.blocked" | "job.failed" | "job.cancelling" | "job.cancelled";
                        }[];
                        /** Format: uuid */
                        jobId: string;
                        nextAfter: number;
                        /** @default false */
                        resyncRequired: boolean;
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
    requestJobPreview: {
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
                    /** Format: uuid */
                    evidenceId?: string;
                    /** Format: uuid */
                    versionId?: string;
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
                        /** Format: date-time */
                        expiresAt: string;
                        /** Format: uuid */
                        previewId: string;
                        /** @enum {string} */
                        stage?: "prototype" | "release";
                        /** @enum {string} */
                        status: "ready" | "expired" | "revoked";
                        /** Format: uuid */
                        versionId: string;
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
    resumeJob: {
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
                    allowProviderMigration?: boolean;
                    approvedAdditionalBudget?: {
                        modelCalls?: number;
                        tokens?: number;
                    };
                };
            };
        };
        responses: {
            /** @description Default Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        jobId: string;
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
    getModelSettings: {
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
                        /** @default [] */
                        allowedCustomOrigins: string[];
                        /** @default true */
                        customBaseUrlAllowed: boolean;
                        runnerReady: boolean;
                        settings: {
                            baseUrl: string;
                            /** @default true */
                            hasApiKey: boolean;
                            model: string;
                            /** @enum {string} */
                            provider: "deepseek" | "qwen" | "kimi" | "glm" | "custom";
                            /** @default null */
                            reasoningModel: string | null;
                            /** Format: date-time */
                            updatedAt: string;
                            /** @default null */
                            visualConnection: {
                                /** Format: uri */
                                baseUrl: string;
                                hasApiKey: boolean;
                                /** @enum {string} */
                                provider: "deepseek" | "qwen" | "kimi" | "glm" | "custom";
                            } | null;
                            visualModel: string;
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
    saveModelSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    apiKey?: string;
                    /** Format: uri */
                    baseUrl?: string;
                    model: string;
                    /** @enum {string} */
                    provider: "deepseek" | "qwen" | "kimi" | "glm" | "custom";
                    reasoningModel?: string | null;
                    visualConnection?: {
                        apiKey?: string;
                        /** Format: uri */
                        baseUrl?: string;
                        /** @enum {string} */
                        provider: "deepseek" | "qwen" | "kimi" | "glm" | "custom";
                    } | null;
                    visualModel: string;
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
                        /** @default [] */
                        allowedCustomOrigins: string[];
                        /** @default true */
                        customBaseUrlAllowed: boolean;
                        runnerReady: boolean;
                        settings: {
                            baseUrl: string;
                            /** @default true */
                            hasApiKey: boolean;
                            model: string;
                            /** @enum {string} */
                            provider: "deepseek" | "qwen" | "kimi" | "glm" | "custom";
                            /** @default null */
                            reasoningModel: string | null;
                            /** Format: date-time */
                            updatedAt: string;
                            /** @default null */
                            visualConnection: {
                                /** Format: uri */
                                baseUrl: string;
                                hasApiKey: boolean;
                                /** @enum {string} */
                                provider: "deepseek" | "qwen" | "kimi" | "glm" | "custom";
                            } | null;
                            visualModel: string;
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
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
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
    discoverProviderModels: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    apiKey?: string;
                    /** Format: uri */
                    baseUrl?: string;
                    /** @enum {string} */
                    provider: "deepseek" | "qwen" | "kimi" | "glm" | "custom";
                    /**
                     * @default primary
                     * @enum {string}
                     */
                    target?: "primary" | "visual";
                    useSavedKey?: boolean;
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
                        /** Format: uri */
                        baseUrl: string;
                        models: {
                            id: string;
                            ownedBy?: string;
                            /** @default false */
                            supportsReasoningHint: boolean;
                            /** @default false */
                            supportsVisionHint: boolean;
                        }[];
                        /** @enum {string} */
                        provider: "deepseek" | "qwen" | "kimi" | "glm" | "custom";
                        /** @enum {string} */
                        source: "remote" | "fallback";
                        warning?: string;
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
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
                                [key: string]: string[];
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
    getReleaseOperation: {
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
                        /** @default null */
                        catalogRevision: number | null;
                        /** Format: date-time */
                        createdAt: string;
                        /** Format: uuid */
                        creationId: string;
                        /** @default null */
                        error: {
                            /** @enum {string} */
                            code: "version_not_found" | "version_not_approved" | "evidence_incomplete" | "revision_conflict" | "already_installed" | "not_installed" | "invalid_transition" | "health_check_failed" | "catalog_unavailable" | "rollback_target_incompatible" | "cancelled" | "internal";
                            message: string;
                            /** @default false */
                            retryable: boolean;
                        } | null;
                        /** @default null */
                        expectedRevision: number | null;
                        /** Format: uuid */
                        id: string;
                        /** @default null */
                        jobId: string | null;
                        /** @enum {string} */
                        kind: "install" | "update" | "rollback" | "uninstall";
                        /** @default  */
                        message: string;
                        /** @enum {string} */
                        status: "pending" | "preparing" | "checking" | "activating" | "completed" | "failed" | "blocked";
                        /** @default null */
                        targetVersionId: string | null;
                        /** Format: date-time */
                        updatedAt: string;
                        /** @default null */
                        version: string | null;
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
    getFactorySession: {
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
                        authenticated: boolean;
                        /** @default null */
                        businessSessionId: string | null;
                        csrfToken?: string;
                        /** @default true */
                        enabled: boolean;
                        /** @default [] */
                        grantedCapabilities: string[];
                        /** @default null */
                        sessionExpiresAt: string | null;
                        /** @default null */
                        user: {
                            displayName: string;
                            id: string;
                            login: string;
                            /** @default [] */
                            roles: string[];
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
                        service: "@swhi/app-factory-service";
                        /** @enum {string} */
                        status: "ok";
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
                        enabled: boolean;
                        runner: string;
                        /** @enum {string} */
                        service: "@swhi/app-factory-service";
                        /** @enum {string} */
                        status: "ok" | "degraded";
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
                        error: "database_unavailable";
                        /** @enum {string} */
                        status: "degraded";
                    };
                };
            };
        };
    };
}
