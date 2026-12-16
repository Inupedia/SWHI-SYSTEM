/* eslint-disable */
/**
 * Auto-generated from contracts/openapi/production-api.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
export interface paths {
    "/api/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Revoke the current Production Management business session and clear the session cookie */
        post: operations["logoutAuthSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get current Production Management business session status and CSRF token */
        get: operations["getAuthMe"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/redeem-ticket": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Redeem a one-time SWHI Launch Assertion Ticket for a Production Management business session cookie */
        post: operations["redeemLaunchTicket"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/projects": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List authorized projects with filtering, sorting, and pagination */
        get: operations["listProjects"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/projects/{projectId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get single project detail with stages, milestones, and task completion stats */
        get: operations["getProjectDetail"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/projects/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Export authorized projects matching the active filter criteria (up to 500 rows) */
        get: operations["exportProjects"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/rules/validate-plan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Validate WBS plan tree against authoritative Production Management domain rules */
        post: operations["validateWbsPlan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workbench/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get user-scoped workbench summary counts, pending tasks, and upcoming milestones */
        get: operations["getWorkbenchSummary"];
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
    getAuthMe: {
        parameters: {
            query?: {
                forceVerify?: "0" | "1" | "false" | "true";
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
                        /** @enum {boolean} */
                        authenticated: true;
                        /** Format: uuid */
                        businessSessionId: string;
                        csrfToken: string;
                        grantedCapabilities: string[];
                        /** Format: date-time */
                        sessionExpiresAt: string;
                        user: {
                            displayName: string;
                            /** Format: uuid */
                            id: string;
                            login: string;
                            roles: string[];
                        };
                    } | {
                        /** @enum {boolean} */
                        authenticated: false;
                        user: null;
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
    redeemLaunchTicket: {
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
                        /** Format: uuid */
                        businessSessionId: string;
                        csrfToken: string;
                        grantedCapabilities: string[];
                        /** Format: date-time */
                        sessionExpiresAt: string;
                        user: {
                            displayName: string;
                            /** Format: uuid */
                            id: string;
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
        };
    };
    listProjects: {
        parameters: {
            query?: {
                basin?: string;
                leadId?: string;
                page?: number;
                pageSize?: number;
                region?: string;
                search?: string;
                sort?: "updated" | "name";
                stage?: string;
                status?: "" | "进行中" | "已关闭";
                type?: string;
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
                        ids: string[];
                        items: {
                            basin: string;
                            code: string;
                            contract: string;
                            currentStageEnd: string;
                            currentStageId: string;
                            currentStageName: string;
                            currentStageRange: string;
                            currentStageStart: string;
                            description: string;
                            id: string;
                            leadId: string;
                            leadName: string;
                            name: string;
                            nextMilestone: {
                                date: string;
                                title: string;
                            } | null;
                            owner: string;
                            region: string;
                            /** @enum {string} */
                            status: "进行中" | "已关闭";
                            taskStats: {
                                active: number;
                                completed: number;
                                label: string;
                                ratio: number | null;
                            };
                            type: string;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        page: number;
                        pageSize: number;
                        total: number;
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
    getProjectDetail: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                projectId: string;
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
                        milestones: {
                            done: boolean;
                            id: string;
                            stage_id: string;
                            target_date: string;
                            title: string;
                        }[];
                        project: {
                            basin: string;
                            code: string;
                            contract_ref: string;
                            current_stage_id: string;
                            description: string;
                            id: string;
                            lead_id: string;
                            lead_name: string;
                            name: string;
                            owner_name: string;
                            region: string;
                            /** @enum {string} */
                            status: "进行中" | "已关闭";
                            type: string;
                            updated_at: string;
                        };
                        stages: {
                            approved_hours: number;
                            end_date: string;
                            id: string;
                            name: string;
                            project_id: string;
                            start_date: string;
                            /** @enum {string} */
                            status: "进行中" | "未开始" | "已关闭";
                        }[];
                        taskCompletion: {
                            label: string;
                            ratio: number | null;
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
    exportProjects: {
        parameters: {
            query?: {
                basin?: string;
                leadId?: string;
                page?: number;
                pageSize?: number;
                region?: string;
                search?: string;
                sort?: "updated" | "name";
                stage?: string;
                status?: "" | "进行中" | "已关闭";
                type?: string;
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
                            basin: string;
                            code: string;
                            contract: string;
                            currentStageEnd: string;
                            currentStageId: string;
                            currentStageName: string;
                            currentStageRange: string;
                            currentStageStart: string;
                            description: string;
                            id: string;
                            leadId: string;
                            leadName: string;
                            name: string;
                            nextMilestone: {
                                date: string;
                                title: string;
                            } | null;
                            owner: string;
                            region: string;
                            /** @enum {string} */
                            status: "进行中" | "已关闭";
                            taskStats: {
                                active: number;
                                completed: number;
                                label: string;
                                ratio: number | null;
                            };
                            type: string;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        total: number;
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
    validateWbsPlan: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    nodes: {
                        baselineEndDate: string | null;
                        baselineStartDate: string | null;
                        deliverable: string;
                        /** @default [] */
                        dependencies?: {
                            handoffDate: string;
                            predecessorId: string;
                            /** @enum {string} */
                            type: "FS";
                        }[];
                        discipline: string;
                        endDate: string;
                        id: string;
                        isMilestone: boolean;
                        isWorkPackageRoot: boolean;
                        order: number;
                        ownerId: string;
                        ownerName: string;
                        parentId: string | null;
                        stageId: string;
                        startDate: string;
                        title: string;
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
                        issues: {
                            code: string;
                            message: string;
                            targetId?: string;
                        }[];
                        valid: boolean;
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
    getWorkbenchSummary: {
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
                        counts: {
                            activeProjects: number;
                            openTasks: number;
                            overdueTasks: number;
                        };
                        pendingTasks: {
                            due_date: string | null;
                            id: string;
                            project_id: string;
                            project_name: string;
                            role_label: string;
                            stage_id: string;
                            stage_name: string;
                            state: string;
                            title: string;
                        }[];
                        upcomingMilestones: {
                            id: string;
                            project_id: string;
                            project_name: string;
                            target_date: string;
                            title: string;
                        }[];
                        user: {
                            displayName: string;
                            /** Format: uuid */
                            id: string;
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
                        service: "production-api";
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
                        /** @enum {string} */
                        service: "production-api";
                        /** @enum {string} */
                        status: "ok";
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
                        service: "production-api";
                        /** @enum {string} */
                        status: "degraded";
                    };
                };
            };
        };
    };
}
