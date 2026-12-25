/* eslint-disable */
/**
 * Auto-generated from contracts/openapi/ai-api.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
export interface paths {
    "/api/v1/ai/admin/agents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List all AI agent definitions including system prompts (Admin) */
        get: operations["listAdminAiAgents"];
        put?: never;
        /** Create or update an AI agent definition (Admin) */
        post: operations["upsertAdminAiAgent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/agents/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a custom AI agent definition (Admin) */
        delete: operations["deleteAdminAiAgent"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/app-policies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List per-application AI access and quota policies */
        get: operations["listAiAppPolicies"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/app-policies/{appId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Update AI enablement and token quota policy for a consumer application */
        put: operations["updateAiAppPolicy"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/audit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read sanitized AI platform audit events */
        get: operations["listAiAdminAuditEvents"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/model-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read configured global AI model provider settings */
        get: operations["getAiModelSettings"];
        put?: never;
        /** Probe and persist encrypted global AI model provider settings */
        post: operations["saveAiModelSettings"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/model-settings/models": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Discover available models from a provider endpoint */
        post: operations["discoverAiProviderModels"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/usage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read aggregated AI token usage by application and recent ledger records */
        get: operations["getAiAdminUsageOverview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/agents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List enabled enterprise AI agents in the catalog */
        get: operations["listAiAgents"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/auth/exchange": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Exchange a single-use launch ticket for an isolated AI business session */
        post: operations["exchangeAiLaunchTicket"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Revoke current AI business session */
        post: operations["logoutAiSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/availability": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read AI platform readiness and enabled application summary */
        get: operations["getAiAvailability"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Inspect current AI business session and obtain CSRF token */
        get: operations["getAiSession"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/threads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List private AI playground threads owned by current user */
        get: operations["listPlaygroundThreads"];
        put?: never;
        /** Create a private AI playground thread */
        post: operations["createPlaygroundThread"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/threads/{threadId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a private playground thread */
        delete: operations["deletePlaygroundThread"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/threads/{threadId}/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List messages in a playground thread */
        get: operations["listPlaygroundMessages"];
        put?: never;
        /** Send a prompt in a private playground thread and persist the model reply */
        post: operations["sendPlaygroundMessage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/threads/{threadId}/messages/stream": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Send a prompt in a private playground thread and stream SSE reasoning & text tokens */
        post: operations["streamPlaygroundMessage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/threads/{threadId}/stop": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Abort active SSE generation on a playground thread and wait for partial persistence */
        post: operations["stopPlaygroundStream"];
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
        get: operations["getAiHealthLive"];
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
        get: operations["getAiHealthReady"];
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
    listAdminAiAgents: {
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
                        items: {
                            /** @default [] */
                            allowedAppIds: (string | "system.spotlight")[];
                            /** @default false */
                            builtIn: boolean;
                            /** @enum {string} */
                            category: "general" | "engineering" | "project" | "document";
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            /** Format: uuid */
                            id: string;
                            name: string;
                            /**
                             * @default chat
                             * @enum {string}
                             */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            slug: string;
                            systemPrompt: string;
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
        };
    };
    upsertAdminAiAgent: {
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
                    allowedAppIds?: (string | "system.spotlight")[];
                    /**
                     * @default general
                     * @enum {string}
                     */
                    category?: "general" | "engineering" | "project" | "document";
                    description: string;
                    /** @default true */
                    enabled?: boolean;
                    name: string;
                    /**
                     * @default chat
                     * @enum {string}
                     */
                    role?: "chat" | "reasoning" | "vision" | "structured";
                    slug: string;
                    systemPrompt: string;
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
                        allowedAppIds: (string | "system.spotlight")[];
                        /** @default false */
                        builtIn: boolean;
                        /** @enum {string} */
                        category: "general" | "engineering" | "project" | "document";
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        name: string;
                        /**
                         * @default chat
                         * @enum {string}
                         */
                        role: "chat" | "reasoning" | "vision" | "structured";
                        slug: string;
                        systemPrompt: string;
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
        };
    };
    deleteAdminAiAgent: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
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
        };
    };
    listAiAppPolicies: {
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
                        items: {
                            allowedRoles: ("chat" | "reasoning" | "vision" | "structured")[];
                            appId: string | "system.spotlight";
                            /** @default 0 */
                            dailyTokenLimit: number;
                            deadlineMinutes: number;
                            /** @default  */
                            description: string;
                            enabled: boolean;
                            label: string;
                            maxModelCallsPerTask: number;
                            maxTokensPerTask: number;
                            /**
                             * @default pause_for_approval
                             * @enum {string}
                             */
                            onBudgetExceeded: "pause_for_approval" | "fail";
                            /** @default 0 */
                            softTokensPerTask: number;
                            updatedAt?: string | null;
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
        };
    };
    updateAiAppPolicy: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                appId: string | "system.spotlight";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    allowedRoles?: ("chat" | "reasoning" | "vision" | "structured")[];
                    /** @default 0 */
                    dailyTokenLimit?: number;
                    deadlineMinutes: number;
                    enabled: boolean;
                    maxModelCallsPerTask: number;
                    maxTokensPerTask: number;
                    /**
                     * @default pause_for_approval
                     * @enum {string}
                     */
                    onBudgetExceeded?: "pause_for_approval" | "fail";
                    /** @default 0 */
                    softTokensPerTask?: number;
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
                        allowedRoles: ("chat" | "reasoning" | "vision" | "structured")[];
                        appId: string | "system.spotlight";
                        /** @default 0 */
                        dailyTokenLimit: number;
                        deadlineMinutes: number;
                        /** @default  */
                        description: string;
                        enabled: boolean;
                        label: string;
                        maxModelCallsPerTask: number;
                        maxTokensPerTask: number;
                        /**
                         * @default pause_for_approval
                         * @enum {string}
                         */
                        onBudgetExceeded: "pause_for_approval" | "fail";
                        /** @default 0 */
                        softTokensPerTask: number;
                        updatedAt?: string | null;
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
    listAiAdminAuditEvents: {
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
                        items: {
                            action: string;
                            actorLogin: string | null;
                            actorUserId: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            metadata: {
                                [key: string]: unknown;
                            };
                            /** @enum {string} */
                            outcome: "success" | "denied" | "failed";
                            targetId: string;
                            targetType: string;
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
        };
    };
    getAiModelSettings: {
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
    saveAiModelSettings: {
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
        };
    };
    discoverAiProviderModels: {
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
        };
    };
    getAiAdminUsageOverview: {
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
                        byApp: {
                            activeLeases: number;
                            callCount: number;
                            callerAppId: string | "system.spotlight";
                            enabled: boolean;
                            inputTokens: number;
                            label: string;
                            outputTokens: number;
                            totalTokens: number;
                        }[];
                        recent: {
                            actorLogin: string | null;
                            actorUserId: string | null;
                            callerAppId: string | "system.spotlight";
                            correlationId: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            durationMs: number;
                            errorCode: string | null;
                            /** Format: uuid */
                            id: string;
                            inputTokens: number;
                            model: string;
                            /** @enum {string} */
                            outcome: "success" | "error" | "budget_blocked";
                            outputTokens: number;
                            /** @enum {string} */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            totalTokens: number;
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
        };
    };
    listAiAgents: {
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
                        items: {
                            /** @default [] */
                            allowedAppIds: (string | "system.spotlight")[];
                            /** @default false */
                            builtIn: boolean;
                            /** @enum {string} */
                            category: "general" | "engineering" | "project" | "document";
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            /** Format: uuid */
                            id: string;
                            name: string;
                            /**
                             * @default chat
                             * @enum {string}
                             */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            slug: string;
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
        };
    };
    exchangeAiLaunchTicket: {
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
                        isAdmin: boolean;
                        user: {
                            displayName: string;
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
    logoutAiSession: {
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
        };
    };
    getAiAvailability: {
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
                        appEnabled: boolean;
                        configured: boolean;
                        /** @default null */
                        defaultModel: string | null;
                        enabledAppIds: string[];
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
        };
    };
    getAiSession: {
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
                        isAdmin: boolean;
                        user: {
                            displayName: string;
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
    listPlaygroundThreads: {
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
                        items: {
                            /** @default null */
                            agentSlug: string | null;
                            /** Format: uuid */
                            id: string;
                            messageCount: number;
                            /** @enum {string} */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            title: string;
                            totalTokens: number;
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
        };
    };
    createPlaygroundThread: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    agentSlug?: string | null;
                    /**
                     * @default chat
                     * @enum {string}
                     */
                    role?: "chat" | "reasoning" | "vision" | "structured";
                    /** @default 新建调试会话 */
                    title?: string;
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
                        /** @default null */
                        agentSlug: string | null;
                        /** Format: uuid */
                        id: string;
                        messageCount: number;
                        /** @enum {string} */
                        role: "chat" | "reasoning" | "vision" | "structured";
                        title: string;
                        totalTokens: number;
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
        };
    };
    deletePlaygroundThread: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                threadId: string;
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
    listPlaygroundMessages: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                threadId: string;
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
                        items: {
                            content: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            model: string | null;
                            /** @default null */
                            reasoningContent: string | null;
                            /** @enum {string} */
                            sender: "user" | "assistant";
                            /** Format: uuid */
                            threadId: string;
                            /** @default 0 */
                            totalTokens: number;
                        }[];
                        thread: {
                            /** @default null */
                            agentSlug: string | null;
                            /** Format: uuid */
                            id: string;
                            messageCount: number;
                            /** @enum {string} */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            title: string;
                            totalTokens: number;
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
    sendPlaygroundMessage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                threadId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    content: string;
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
                        assistantMessage: {
                            content: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            model: string | null;
                            /** @default null */
                            reasoningContent: string | null;
                            /** @enum {string} */
                            sender: "user" | "assistant";
                            /** Format: uuid */
                            threadId: string;
                            /** @default 0 */
                            totalTokens: number;
                        };
                        userMessage: {
                            content: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            model: string | null;
                            /** @default null */
                            reasoningContent: string | null;
                            /** @enum {string} */
                            sender: "user" | "assistant";
                            /** Format: uuid */
                            threadId: string;
                            /** @default 0 */
                            totalTokens: number;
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
    streamPlaygroundMessage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                threadId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    content: string;
                };
            };
        };
        responses: {
            /** @description Server-Sent Events (text/event-stream) token & completion frames */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": string;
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
    stopPlaygroundStream: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                threadId: string;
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
                        ok: true;
                        stopped: boolean;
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
        };
    };
    getAiHealthLive: {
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
                        service: "@swhi/ai-api";
                        /** @enum {string} */
                        status: "ok";
                        timestamp: string;
                    };
                };
            };
        };
    };
    getAiHealthReady: {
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
                        service: "@swhi/ai-api";
                        /** @enum {string} */
                        status: "ok";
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
                        error: string;
                        /** @enum {string} */
                        status: "degraded";
                    };
                };
            };
        };
    };
}
