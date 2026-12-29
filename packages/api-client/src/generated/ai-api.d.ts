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
    "/api/v1/ai/admin/agents/{slug}/promotion": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Approve or reject promoting a personal Agent to organization-published (Admin) */
        post: operations["decideAdminAiAgentPromotion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/agents/{slug}/rollback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Roll back a custom AI agent to a previous immutable version (Admin) */
        post: operations["rollbackAdminAiAgent"];
        delete?: never;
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
    "/api/v1/ai/admin/skills": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List all organization Skills and pending-review personal Skills (Admin) */
        get: operations["listAdminAiSkills"];
        put?: never;
        /** Create or update an organization Skill (Admin) */
        post: operations["upsertAdminAiSkill"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/skills/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a custom Skill (Admin) */
        delete: operations["deleteAdminAiSkill"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/skills/{slug}/promotion": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Approve or reject promoting a personal Skill to organization-published (Admin) */
        post: operations["decideAdminAiSkillPromotion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/skills/{slug}/rollback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Roll back an organization Skill to a previous immutable version (Admin) */
        post: operations["rollbackAdminAiSkill"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/skills/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Import an organization Skill from standard SKILL.md (Admin) */
        post: operations["importAdminAiSkillMarkdown"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/admin/tools": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List all platform-registered cross-app AI tool descriptors for agent policy authoring (Admin) */
        get: operations["listAdminAiTools"];
        put?: never;
        post?: never;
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
        /** Read aggregated AI token usage by application, recent ledger records, and task/agent/tool observability */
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
    "/api/v1/ai/agents/{slug}/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List immutable version history for an Agent */
        get: operations["listAiAgentVersions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/agents/preview-permissions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Preview effective authorization ceiling, Skill-activated tools, blocked tools, and group-chat eligibility */
        post: operations["previewAiAgentEffectivePermissions"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/agents/trial-run": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Run an ephemeral draft trial turn without creating a version snapshot, returning execution diagnostics */
        post: operations["runAiAgentDraftTrial"];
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
    "/api/v1/ai/my/agents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List personal AI agents owned by current user (including full prompt for editing) */
        get: operations["listMyPersonalAgents"];
        put?: never;
        /** Create or update a personal AI agent (or request organization promotion) */
        post: operations["upsertMyPersonalAgent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/my/agents/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a personal AI agent owned by current user */
        delete: operations["deleteMyPersonalAgent"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/my/agents/{slug}/rollback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Roll back a personal AI agent to a previous immutable version */
        post: operations["rollbackMyPersonalAgent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/my/skills": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create or update a personal Skill owned by current user */
        post: operations["upsertMyPersonalSkill"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/my/skills/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a personal Skill owned by current user */
        delete: operations["deleteMyPersonalSkill"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/my/skills/{slug}/rollback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Roll back a personal Skill to a previous immutable version snapshot */
        post: operations["rollbackMyPersonalSkill"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/my/skills/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Import a personal Skill from standard SKILL.md */
        post: operations["importMyPersonalSkillMarkdown"];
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
    "/api/v1/ai/skills": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List published organization Skills and personal Skills owned by current user */
        get: operations["listAiSkills"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/skills/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read full Skill definition including SKILL.md body and references */
        get: operations["getAiSkillDetail"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/skills/{slug}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Export Skill as standard Anthropic/DSH SKILL.md and reference files */
        get: operations["exportAiSkillMarkdown"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/skills/{slug}/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List immutable version history for a Skill */
        get: operations["listAiSkillVersions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/task-contexts/{taskId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Hydrate an owner-bound cross-surface AI TaskContext for Workbench continuation */
        get: operations["getAiTaskContext"];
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
        /** List private AI workbench threads owned by current user */
        get: operations["listPlaygroundThreads"];
        put?: never;
        /** Create a private AI workbench thread */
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
        /** Delete a private AI workbench thread */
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
        /** List messages in a private AI workbench thread */
        get: operations["listPlaygroundMessages"];
        put?: never;
        /** Run a unified Agent Runtime turn in a private AI workbench thread */
        post: operations["sendPlaygroundMessage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/threads/{threadId}/messages/{messageId}/commit-plan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm and commit a two-phase AI mutation plan generated inside an AI workbench thread */
        post: operations["commitPlaygroundMutationPlan"];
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
        /** Stream a unified Agent Runtime turn (reasoning, tools, cards, and text) in a workbench thread */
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
        /** Abort active SSE generation on a workbench thread and wait for partial persistence */
        post: operations["stopPlaygroundStream"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ai/tools": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List platform AI tools authorized for the current user */
        get: operations["listMyAuthorizedAiTools"];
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
                            allowedChildAgentSlugs?: string[];
                            /** @default [] */
                            allowedToolIds: string[];
                            /** @default false */
                            builtIn: boolean;
                            /** @enum {string} */
                            category: "general" | "engineering" | "project" | "document";
                            contentSha256?: string;
                            currentVersion?: number;
                            /** @default [] */
                            deliverables: string[];
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            /** Format: uuid */
                            id: string;
                            maxDelegationDepth?: number;
                            name: string;
                            ownerLogin?: string | null;
                            ownerUserId?: string | null;
                            /** @enum {string} */
                            publishStatus?: "draft" | "pending_review" | "published";
                            /**
                             * @default chat
                             * @enum {string}
                             */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            /** @enum {string} */
                            scope?: "org" | "personal";
                            skillSlugs?: string[];
                            slug: string;
                            /** @default [] */
                            starters: {
                                inputHint?: string;
                                prompt: string;
                                title: string;
                            }[];
                            systemPrompt: string;
                            /**
                             * @default all_authorized
                             * @enum {string}
                             */
                            toolPolicy: "all_authorized" | "allowlist" | "none";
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
                    /** @default [] */
                    allowedChildAgentSlugs?: string[];
                    /** @default [] */
                    allowedToolIds?: string[];
                    /**
                     * @default general
                     * @enum {string}
                     */
                    category?: "general" | "engineering" | "project" | "document";
                    /** @default [] */
                    deliverables?: string[];
                    description: string;
                    /** @default true */
                    enabled?: boolean;
                    /** @default 0 */
                    maxDelegationDepth?: number;
                    name: string;
                    /** @enum {string} */
                    publishStatus?: "draft" | "pending_review" | "published";
                    /**
                     * @default chat
                     * @enum {string}
                     */
                    role?: "chat" | "reasoning" | "vision" | "structured";
                    /** @default [] */
                    skillSlugs?: string[];
                    slug: string;
                    /** @default [] */
                    starters?: {
                        inputHint?: string;
                        prompt: string;
                        title: string;
                    }[];
                    systemPrompt: string;
                    /**
                     * @default all_authorized
                     * @enum {string}
                     */
                    toolPolicy?: "all_authorized" | "allowlist" | "none";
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
                        allowedChildAgentSlugs?: string[];
                        /** @default [] */
                        allowedToolIds: string[];
                        /** @default false */
                        builtIn: boolean;
                        /** @enum {string} */
                        category: "general" | "engineering" | "project" | "document";
                        contentSha256?: string;
                        currentVersion?: number;
                        /** @default [] */
                        deliverables: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        maxDelegationDepth?: number;
                        name: string;
                        ownerLogin?: string | null;
                        ownerUserId?: string | null;
                        /** @enum {string} */
                        publishStatus?: "draft" | "pending_review" | "published";
                        /**
                         * @default chat
                         * @enum {string}
                         */
                        role: "chat" | "reasoning" | "vision" | "structured";
                        /** @enum {string} */
                        scope?: "org" | "personal";
                        skillSlugs?: string[];
                        slug: string;
                        /** @default [] */
                        starters: {
                            inputHint?: string;
                            prompt: string;
                            title: string;
                        }[];
                        systemPrompt: string;
                        /**
                         * @default all_authorized
                         * @enum {string}
                         */
                        toolPolicy: "all_authorized" | "allowlist" | "none";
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
    decideAdminAiAgentPromotion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    decision: "approve" | "reject";
                    note?: string;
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
                        allowedChildAgentSlugs?: string[];
                        /** @default [] */
                        allowedToolIds: string[];
                        /** @default false */
                        builtIn: boolean;
                        /** @enum {string} */
                        category: "general" | "engineering" | "project" | "document";
                        contentSha256?: string;
                        currentVersion?: number;
                        /** @default [] */
                        deliverables: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        maxDelegationDepth?: number;
                        name: string;
                        ownerLogin?: string | null;
                        ownerUserId?: string | null;
                        /** @enum {string} */
                        publishStatus?: "draft" | "pending_review" | "published";
                        /**
                         * @default chat
                         * @enum {string}
                         */
                        role: "chat" | "reasoning" | "vision" | "structured";
                        /** @enum {string} */
                        scope?: "org" | "personal";
                        skillSlugs?: string[];
                        slug: string;
                        /** @default [] */
                        starters: {
                            inputHint?: string;
                            prompt: string;
                            title: string;
                        }[];
                        systemPrompt: string;
                        /**
                         * @default all_authorized
                         * @enum {string}
                         */
                        toolPolicy: "all_authorized" | "allowlist" | "none";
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
        };
    };
    rollbackAdminAiAgent: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    targetVersion: number;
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
                        allowedChildAgentSlugs?: string[];
                        /** @default [] */
                        allowedToolIds: string[];
                        /** @default false */
                        builtIn: boolean;
                        /** @enum {string} */
                        category: "general" | "engineering" | "project" | "document";
                        contentSha256?: string;
                        currentVersion?: number;
                        /** @default [] */
                        deliverables: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        maxDelegationDepth?: number;
                        name: string;
                        ownerLogin?: string | null;
                        ownerUserId?: string | null;
                        /** @enum {string} */
                        publishStatus?: "draft" | "pending_review" | "published";
                        /**
                         * @default chat
                         * @enum {string}
                         */
                        role: "chat" | "reasoning" | "vision" | "structured";
                        /** @enum {string} */
                        scope?: "org" | "personal";
                        skillSlugs?: string[];
                        slug: string;
                        /** @default [] */
                        starters: {
                            inputHint?: string;
                            prompt: string;
                            title: string;
                        }[];
                        systemPrompt: string;
                        /**
                         * @default all_authorized
                         * @enum {string}
                         */
                        toolPolicy: "all_authorized" | "allowlist" | "none";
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
    listAdminAiSkills: {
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
                            /** @default false */
                            builtIn: boolean;
                            /** @default  */
                            contentSha256: string;
                            /** @default 1 */
                            currentVersion: number;
                            /** @default [] */
                            declaredTools: string[];
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            /** Format: uuid */
                            id: string;
                            instructionsMarkdown: string;
                            name: string;
                            /** @default null */
                            ownerLogin: string | null;
                            /** @default null */
                            ownerUserId: string | null;
                            /**
                             * @default published
                             * @enum {string}
                             */
                            publishStatus: "draft" | "pending_review" | "published";
                            /** @default [] */
                            references: {
                                content: string;
                                path: string;
                            }[];
                            /**
                             * @default org
                             * @enum {string}
                             */
                            scope: "org" | "personal";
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
    upsertAdminAiSkill: {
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
                    declaredTools?: string[];
                    description: string;
                    /** @default true */
                    enabled?: boolean;
                    instructionsMarkdown: string;
                    name: string;
                    /** @enum {string} */
                    publishStatus?: "draft" | "pending_review" | "published";
                    /** @default [] */
                    references?: {
                        content: string;
                        path: string;
                    }[];
                    slug: string;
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
                        /** @default false */
                        builtIn: boolean;
                        /** @default  */
                        contentSha256: string;
                        /** @default 1 */
                        currentVersion: number;
                        /** @default [] */
                        declaredTools: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        instructionsMarkdown: string;
                        name: string;
                        /** @default null */
                        ownerLogin: string | null;
                        /** @default null */
                        ownerUserId: string | null;
                        /**
                         * @default published
                         * @enum {string}
                         */
                        publishStatus: "draft" | "pending_review" | "published";
                        /** @default [] */
                        references: {
                            content: string;
                            path: string;
                        }[];
                        /**
                         * @default org
                         * @enum {string}
                         */
                        scope: "org" | "personal";
                        slug: string;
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
    deleteAdminAiSkill: {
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
    decideAdminAiSkillPromotion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    decision: "approve" | "reject";
                    note?: string;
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
                        /** @default false */
                        builtIn: boolean;
                        /** @default  */
                        contentSha256: string;
                        /** @default 1 */
                        currentVersion: number;
                        /** @default [] */
                        declaredTools: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        instructionsMarkdown: string;
                        name: string;
                        /** @default null */
                        ownerLogin: string | null;
                        /** @default null */
                        ownerUserId: string | null;
                        /**
                         * @default published
                         * @enum {string}
                         */
                        publishStatus: "draft" | "pending_review" | "published";
                        /** @default [] */
                        references: {
                            content: string;
                            path: string;
                        }[];
                        /**
                         * @default org
                         * @enum {string}
                         */
                        scope: "org" | "personal";
                        slug: string;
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
        };
    };
    rollbackAdminAiSkill: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    targetVersion: number;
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
                        /** @default false */
                        builtIn: boolean;
                        /** @default  */
                        contentSha256: string;
                        /** @default 1 */
                        currentVersion: number;
                        /** @default [] */
                        declaredTools: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        instructionsMarkdown: string;
                        name: string;
                        /** @default null */
                        ownerLogin: string | null;
                        /** @default null */
                        ownerUserId: string | null;
                        /**
                         * @default published
                         * @enum {string}
                         */
                        publishStatus: "draft" | "pending_review" | "published";
                        /** @default [] */
                        references: {
                            content: string;
                            path: string;
                        }[];
                        /**
                         * @default org
                         * @enum {string}
                         */
                        scope: "org" | "personal";
                        slug: string;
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
        };
    };
    importAdminAiSkillMarkdown: {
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
                    enabled?: boolean;
                    nameOverride?: string;
                    /** @default [] */
                    references?: {
                        content: string;
                        path: string;
                    }[];
                    skillMarkdown: string;
                    slugOverride?: string;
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
                        /** @default false */
                        builtIn: boolean;
                        /** @default  */
                        contentSha256: string;
                        /** @default 1 */
                        currentVersion: number;
                        /** @default [] */
                        declaredTools: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        instructionsMarkdown: string;
                        name: string;
                        /** @default null */
                        ownerLogin: string | null;
                        /** @default null */
                        ownerUserId: string | null;
                        /**
                         * @default published
                         * @enum {string}
                         */
                        publishStatus: "draft" | "pending_review" | "published";
                        /** @default [] */
                        references: {
                            content: string;
                            path: string;
                        }[];
                        /**
                         * @default org
                         * @enum {string}
                         */
                        scope: "org" | "personal";
                        slug: string;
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
    listAdminAiTools: {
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
                            appId: string | "system";
                            appName: string;
                            tool: {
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
                        byAgent?: {
                            agentSlug: string;
                            avgModelCalls: number;
                            avgTokensPerRun: number;
                            avgToolCalls: number;
                            evidenceBackedRuns: number;
                            succeededRuns: number;
                            successRatePct: number;
                            totalRuns: number;
                        }[];
                        byApp: {
                            activeLeases: number;
                            callCount: number;
                            callerAppId: string | "system.spotlight";
                            enabled: boolean;
                            inputTokens: number;
                            label: string;
                            outputTokens: number;
                            /** @default 0 */
                            taskCount: number;
                            totalTokens: number;
                        }[];
                        byTool?: {
                            appId: string;
                            callCount: number;
                            failureCount: number;
                            failureRatePct: number;
                            /** @default 0 */
                            permissionDeniedCount: number;
                            toolId: string;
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
                            /** @default 1 */
                            modelCalls: number;
                            /** @enum {string} */
                            outcome: "success" | "error" | "budget_blocked";
                            outputTokens: number;
                            /** @enum {string} */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            totalTokens: number;
                        }[];
                        taskRuns?: {
                            actorLogin: string | null;
                            actorUserId: string | null;
                            agentSlug: string | null;
                            callerAppId: string | "system.spotlight";
                            /** Format: date-time */
                            createdAt: string;
                            durationMs: number;
                            errorCode?: string | null;
                            evidenceCount: number;
                            failedToolCalls: number;
                            model: string;
                            modelCalls: number;
                            /** @default 0 */
                            mutationPlanCount: number;
                            /** @default 0 */
                            permissionDeniedCount: number;
                            /** @enum {string} */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            runId: string;
                            /** @enum {string} */
                            status: "succeeded" | "awaiting_confirmation" | "budget_truncated" | "failed" | "aborted";
                            taskId?: string | null;
                            toolCalls: number;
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
                            allowedChildAgentSlugs?: string[];
                            /** @default [] */
                            allowedToolIds: string[];
                            /** @default false */
                            builtIn: boolean;
                            /** @enum {string} */
                            category: "general" | "engineering" | "project" | "document";
                            contentSha256?: string;
                            currentVersion?: number;
                            /** @default [] */
                            deliverables: string[];
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            /** Format: uuid */
                            id: string;
                            maxDelegationDepth?: number;
                            name: string;
                            ownerLogin?: string | null;
                            ownerUserId?: string | null;
                            /** @enum {string} */
                            publishStatus?: "draft" | "pending_review" | "published";
                            /**
                             * @default chat
                             * @enum {string}
                             */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            /** @enum {string} */
                            scope?: "org" | "personal";
                            skillSlugs?: string[];
                            slug: string;
                            /** @default [] */
                            starters: {
                                inputHint?: string;
                                prompt: string;
                                title: string;
                            }[];
                            /**
                             * @default all_authorized
                             * @enum {string}
                             */
                            toolPolicy: "all_authorized" | "allowlist" | "none";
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
    listAiAgentVersions: {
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
                        items: {
                            contentSha256: string;
                            /** Format: date-time */
                            createdAt: string;
                            createdByLogin: string | null;
                            summary: string;
                            version: number;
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
    previewAiAgentEffectivePermissions: {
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
                    /** @default [] */
                    allowedToolIds?: string[];
                    /**
                     * @default private
                     * @enum {string}
                     */
                    audienceMode?: "private" | "shared";
                    parentAllowedToolIds?: string[];
                    /**
                     * @default published
                     * @enum {string}
                     */
                    publishStatus?: "draft" | "pending_review" | "published";
                    /**
                     * @default org
                     * @enum {string}
                     */
                    scope?: "org" | "personal";
                    /** @default [] */
                    skillSlugs?: string[];
                    /**
                     * @default all_authorized
                     * @enum {string}
                     */
                    toolPolicy?: "all_authorized" | "allowlist" | "none";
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
                        authorizationCeilingToolIds: string[];
                        baseActiveToolIds: string[];
                        blockedSkillTools: {
                            declaredBySkills: string[];
                            reason: string;
                            toolId: string;
                        }[];
                        disabledRequestedAppIds: (string | "system.spotlight")[];
                        effectiveAppIds: (string | "system.spotlight")[];
                        groupChatEligible: boolean;
                        groupChatIneligibleReason: string | null;
                        personalSkillSlugs: string[];
                        skillActivatedToolIds: string[];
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
    runAiAgentDraftTrial: {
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
                    draft: {
                        /**
                         * @default [
                         *       "ai.workspace"
                         *     ]
                         */
                        allowedAppIds?: (string | "system.spotlight")[];
                        /** @default [] */
                        allowedToolIds?: string[];
                        /**
                         * @default engineering
                         * @enum {string}
                         */
                        category?: "general" | "engineering" | "project" | "document";
                        /** @default  */
                        description?: string;
                        name: string;
                        /**
                         * @default draft
                         * @enum {string}
                         */
                        publishStatus?: "draft" | "pending_review" | "published";
                        /**
                         * @default chat
                         * @enum {string}
                         */
                        role?: "chat" | "reasoning" | "vision" | "structured";
                        /**
                         * @default personal
                         * @enum {string}
                         */
                        scope?: "org" | "personal";
                        /** @default [] */
                        skillSlugs?: string[];
                        slug?: string;
                        systemPrompt: string;
                        /**
                         * @default allowlist
                         * @enum {string}
                         */
                        toolPolicy?: "all_authorized" | "allowlist" | "none";
                    };
                    prompt: string;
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
                        diagnostics: {
                            activatedSkillSlugs: string[];
                            authorizationCeilingToolIds: string[];
                            blockedSkillTools: {
                                declaredBySkills: string[];
                                reason: string;
                                toolId: string;
                            }[];
                            calledToolIds: string[];
                            contentSha256: string;
                            isUnsavedDraft: boolean;
                            model: string;
                            mountedSkills: {
                                name: string;
                                slug: string;
                                version: number;
                            }[];
                            /** @enum {string} */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            savedVersion: number | null;
                            versionTag: string;
                        };
                        run: {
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
    listMyPersonalAgents: {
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
                            allowedChildAgentSlugs?: string[];
                            /** @default [] */
                            allowedToolIds: string[];
                            /** @default false */
                            builtIn: boolean;
                            /** @enum {string} */
                            category: "general" | "engineering" | "project" | "document";
                            contentSha256?: string;
                            currentVersion?: number;
                            /** @default [] */
                            deliverables: string[];
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            /** Format: uuid */
                            id: string;
                            maxDelegationDepth?: number;
                            name: string;
                            ownerLogin?: string | null;
                            ownerUserId?: string | null;
                            /** @enum {string} */
                            publishStatus?: "draft" | "pending_review" | "published";
                            /**
                             * @default chat
                             * @enum {string}
                             */
                            role: "chat" | "reasoning" | "vision" | "structured";
                            /** @enum {string} */
                            scope?: "org" | "personal";
                            skillSlugs?: string[];
                            slug: string;
                            /** @default [] */
                            starters: {
                                inputHint?: string;
                                prompt: string;
                                title: string;
                            }[];
                            systemPrompt: string;
                            /**
                             * @default all_authorized
                             * @enum {string}
                             */
                            toolPolicy: "all_authorized" | "allowlist" | "none";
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
    upsertMyPersonalAgent: {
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
                    /** @default [] */
                    allowedChildAgentSlugs?: string[];
                    /** @default [] */
                    allowedToolIds?: string[];
                    /**
                     * @default general
                     * @enum {string}
                     */
                    category?: "general" | "engineering" | "project" | "document";
                    /** @default [] */
                    deliverables?: string[];
                    description: string;
                    /** @default true */
                    enabled?: boolean;
                    /** @default 0 */
                    maxDelegationDepth?: number;
                    name: string;
                    /** @enum {string} */
                    publishStatus?: "draft" | "pending_review" | "published";
                    /**
                     * @default chat
                     * @enum {string}
                     */
                    role?: "chat" | "reasoning" | "vision" | "structured";
                    /** @default [] */
                    skillSlugs?: string[];
                    slug: string;
                    /** @default [] */
                    starters?: {
                        inputHint?: string;
                        prompt: string;
                        title: string;
                    }[];
                    systemPrompt: string;
                    /**
                     * @default all_authorized
                     * @enum {string}
                     */
                    toolPolicy?: "all_authorized" | "allowlist" | "none";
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
                        allowedChildAgentSlugs?: string[];
                        /** @default [] */
                        allowedToolIds: string[];
                        /** @default false */
                        builtIn: boolean;
                        /** @enum {string} */
                        category: "general" | "engineering" | "project" | "document";
                        contentSha256?: string;
                        currentVersion?: number;
                        /** @default [] */
                        deliverables: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        maxDelegationDepth?: number;
                        name: string;
                        ownerLogin?: string | null;
                        ownerUserId?: string | null;
                        /** @enum {string} */
                        publishStatus?: "draft" | "pending_review" | "published";
                        /**
                         * @default chat
                         * @enum {string}
                         */
                        role: "chat" | "reasoning" | "vision" | "structured";
                        /** @enum {string} */
                        scope?: "org" | "personal";
                        skillSlugs?: string[];
                        slug: string;
                        /** @default [] */
                        starters: {
                            inputHint?: string;
                            prompt: string;
                            title: string;
                        }[];
                        systemPrompt: string;
                        /**
                         * @default all_authorized
                         * @enum {string}
                         */
                        toolPolicy: "all_authorized" | "allowlist" | "none";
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
    deleteMyPersonalAgent: {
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
    rollbackMyPersonalAgent: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    targetVersion: number;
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
                        allowedChildAgentSlugs?: string[];
                        /** @default [] */
                        allowedToolIds: string[];
                        /** @default false */
                        builtIn: boolean;
                        /** @enum {string} */
                        category: "general" | "engineering" | "project" | "document";
                        contentSha256?: string;
                        currentVersion?: number;
                        /** @default [] */
                        deliverables: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        maxDelegationDepth?: number;
                        name: string;
                        ownerLogin?: string | null;
                        ownerUserId?: string | null;
                        /** @enum {string} */
                        publishStatus?: "draft" | "pending_review" | "published";
                        /**
                         * @default chat
                         * @enum {string}
                         */
                        role: "chat" | "reasoning" | "vision" | "structured";
                        /** @enum {string} */
                        scope?: "org" | "personal";
                        skillSlugs?: string[];
                        slug: string;
                        /** @default [] */
                        starters: {
                            inputHint?: string;
                            prompt: string;
                            title: string;
                        }[];
                        systemPrompt: string;
                        /**
                         * @default all_authorized
                         * @enum {string}
                         */
                        toolPolicy: "all_authorized" | "allowlist" | "none";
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
        };
    };
    upsertMyPersonalSkill: {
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
                    declaredTools?: string[];
                    description: string;
                    /** @default true */
                    enabled?: boolean;
                    instructionsMarkdown: string;
                    name: string;
                    /** @enum {string} */
                    publishStatus?: "draft" | "pending_review" | "published";
                    /** @default [] */
                    references?: {
                        content: string;
                        path: string;
                    }[];
                    slug: string;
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
                        /** @default false */
                        builtIn: boolean;
                        /** @default  */
                        contentSha256: string;
                        /** @default 1 */
                        currentVersion: number;
                        /** @default [] */
                        declaredTools: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        instructionsMarkdown: string;
                        name: string;
                        /** @default null */
                        ownerLogin: string | null;
                        /** @default null */
                        ownerUserId: string | null;
                        /**
                         * @default published
                         * @enum {string}
                         */
                        publishStatus: "draft" | "pending_review" | "published";
                        /** @default [] */
                        references: {
                            content: string;
                            path: string;
                        }[];
                        /**
                         * @default org
                         * @enum {string}
                         */
                        scope: "org" | "personal";
                        slug: string;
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
    deleteMyPersonalSkill: {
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
    rollbackMyPersonalSkill: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    targetVersion: number;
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
                        /** @default false */
                        builtIn: boolean;
                        /** @default  */
                        contentSha256: string;
                        /** @default 1 */
                        currentVersion: number;
                        /** @default [] */
                        declaredTools: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        instructionsMarkdown: string;
                        name: string;
                        /** @default null */
                        ownerLogin: string | null;
                        /** @default null */
                        ownerUserId: string | null;
                        /**
                         * @default published
                         * @enum {string}
                         */
                        publishStatus: "draft" | "pending_review" | "published";
                        /** @default [] */
                        references: {
                            content: string;
                            path: string;
                        }[];
                        /**
                         * @default org
                         * @enum {string}
                         */
                        scope: "org" | "personal";
                        slug: string;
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
        };
    };
    importMyPersonalSkillMarkdown: {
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
                    enabled?: boolean;
                    nameOverride?: string;
                    /** @default [] */
                    references?: {
                        content: string;
                        path: string;
                    }[];
                    skillMarkdown: string;
                    slugOverride?: string;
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
                        /** @default false */
                        builtIn: boolean;
                        /** @default  */
                        contentSha256: string;
                        /** @default 1 */
                        currentVersion: number;
                        /** @default [] */
                        declaredTools: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        instructionsMarkdown: string;
                        name: string;
                        /** @default null */
                        ownerLogin: string | null;
                        /** @default null */
                        ownerUserId: string | null;
                        /**
                         * @default published
                         * @enum {string}
                         */
                        publishStatus: "draft" | "pending_review" | "published";
                        /** @default [] */
                        references: {
                            content: string;
                            path: string;
                        }[];
                        /**
                         * @default org
                         * @enum {string}
                         */
                        scope: "org" | "personal";
                        slug: string;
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
    listAiSkills: {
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
                            /** @default false */
                            builtIn: boolean;
                            /** @default  */
                            contentSha256: string;
                            /** @default 1 */
                            currentVersion: number;
                            /** @default [] */
                            declaredTools: string[];
                            description: string;
                            /** @default true */
                            enabled: boolean;
                            /** Format: uuid */
                            id: string;
                            name: string;
                            /** @default null */
                            ownerLogin: string | null;
                            /** @default null */
                            ownerUserId: string | null;
                            /**
                             * @default published
                             * @enum {string}
                             */
                            publishStatus: "draft" | "pending_review" | "published";
                            /** @default [] */
                            referencePaths: string[];
                            /**
                             * @default org
                             * @enum {string}
                             */
                            scope: "org" | "personal";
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
    getAiSkillDetail: {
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
                        /** @default false */
                        builtIn: boolean;
                        /** @default  */
                        contentSha256: string;
                        /** @default 1 */
                        currentVersion: number;
                        /** @default [] */
                        declaredTools: string[];
                        description: string;
                        /** @default true */
                        enabled: boolean;
                        /** Format: uuid */
                        id: string;
                        instructionsMarkdown: string;
                        name: string;
                        /** @default null */
                        ownerLogin: string | null;
                        /** @default null */
                        ownerUserId: string | null;
                        /**
                         * @default published
                         * @enum {string}
                         */
                        publishStatus: "draft" | "pending_review" | "published";
                        /** @default [] */
                        references: {
                            content: string;
                            path: string;
                        }[];
                        /**
                         * @default org
                         * @enum {string}
                         */
                        scope: "org" | "personal";
                        slug: string;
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
    exportAiSkillMarkdown: {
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
                        contentSha256: string;
                        filename: string;
                        references: {
                            content: string;
                            path: string;
                        }[];
                        skillMarkdown: string;
                        slug: string;
                        version: number;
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
    listAiSkillVersions: {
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
                        items: {
                            contentSha256: string;
                            /** Format: date-time */
                            createdAt: string;
                            createdByLogin: string | null;
                            summary: string;
                            version: number;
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
    getAiTaskContext: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                taskId: string;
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
                                v: 1;
                                versionId?: string;
                            }[];
                        } | null;
                        agentSlug?: string | null;
                        assistantSummary?: string | null;
                        /**
                         * @default private
                         * @enum {string}
                         */
                        audienceMode: "private" | "shared";
                        conversationId?: string | null;
                        /** Format: date-time */
                        createdAt: string;
                        /** @default [] */
                        evidenceRefs: {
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
                        /** Format: date-time */
                        expiresAt: string;
                        ownerLogin: string;
                        /** Format: uuid */
                        ownerUserId: string;
                        /** @default [] */
                        planTokens: string[];
                        query: string;
                        /** @default [] */
                        referencedObjects: {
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
                        sourceAppId: string;
                        /** Format: uuid */
                        taskId: string;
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
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        error: {
                            code: string;
                            fieldErrors?: {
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
                    /** @default 新建工作台任务 */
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
                            /** @default false */
                            budgetTruncated: boolean;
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
                            /** @default [] */
                            committedPlanTokens: string[];
                            content: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            model: string | null;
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
                            /** @default {} */
                            planStates: {
                                [key: string]: {
                                    /** @enum {string} */
                                    status: "pending_confirmation" | "executing" | "succeeded" | "partially_succeeded" | "failed" | "unverified";
                                    summary?: string;
                                    updatedAt?: string;
                                };
                            };
                            /** @default null */
                            reasoningContent: string | null;
                            /** @enum {string} */
                            sender: "user" | "assistant";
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
                    content: string;
                    taskId?: string | null;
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
                            /** @default false */
                            budgetTruncated: boolean;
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
                            /** @default [] */
                            committedPlanTokens: string[];
                            content: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            model: string | null;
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
                            /** @default {} */
                            planStates: {
                                [key: string]: {
                                    /** @enum {string} */
                                    status: "pending_confirmation" | "executing" | "succeeded" | "partially_succeeded" | "failed" | "unverified";
                                    summary?: string;
                                    updatedAt?: string;
                                };
                            };
                            /** @default null */
                            reasoningContent: string | null;
                            /** @enum {string} */
                            sender: "user" | "assistant";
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
                            threadId: string;
                            /** @default 0 */
                            totalTokens: number;
                        };
                        userMessage: {
                            /** @default false */
                            budgetTruncated: boolean;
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
                            /** @default [] */
                            committedPlanTokens: string[];
                            content: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            model: string | null;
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
                            /** @default {} */
                            planStates: {
                                [key: string]: {
                                    /** @enum {string} */
                                    status: "pending_confirmation" | "executing" | "succeeded" | "partially_succeeded" | "failed" | "unverified";
                                    summary?: string;
                                    updatedAt?: string;
                                };
                            };
                            /** @default null */
                            reasoningContent: string | null;
                            /** @enum {string} */
                            sender: "user" | "assistant";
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
    commitPlaygroundMutationPlan: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                messageId: string;
                threadId: string;
            };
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
                        commit: {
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
                        message: {
                            /** @default false */
                            budgetTruncated: boolean;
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
                            /** @default [] */
                            committedPlanTokens: string[];
                            content: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: uuid */
                            id: string;
                            /** @default null */
                            model: string | null;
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
                            /** @default {} */
                            planStates: {
                                [key: string]: {
                                    /** @enum {string} */
                                    status: "pending_confirmation" | "executing" | "succeeded" | "partially_succeeded" | "failed" | "unverified";
                                    summary?: string;
                                    updatedAt?: string;
                                };
                            };
                            /** @default null */
                            reasoningContent: string | null;
                            /** @enum {string} */
                            sender: "user" | "assistant";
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
                            threadId: string;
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
                    content: string;
                    taskId?: string | null;
                };
            };
        };
        responses: {
            /** @description Server-Sent Events (text/event-stream) token, tool & completion frames */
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
    listMyAuthorizedAiTools: {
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
                            appId: string | "system";
                            appName: string;
                            tool: {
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
