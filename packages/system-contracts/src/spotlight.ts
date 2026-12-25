import { z } from 'zod';
import {
  AppSpotlightCommandDeclarationSchema,
  PermissionCodeSchema,
  SafeRelativeRouteSchema,
  SpotlightCommandIdSchema,
  SpotlightParamFieldSchema,
  SpotlightParamValuesSchema,
  SpotlightParamsSchemaSpec,
  type AppSpotlightCommandDeclaration,
  type SpotlightCommandId,
  type SpotlightParamField,
  type SpotlightParamValues,
  type SpotlightParamsSchema,
} from './app.js';

export {
  AppSpotlightCommandDeclarationSchema,
  SpotlightCommandIdSchema,
  SpotlightParamFieldSchema,
  SpotlightParamValuesSchema,
  SpotlightParamsSchemaSpec,
  type AppSpotlightCommandDeclaration,
  type SpotlightCommandId,
  type SpotlightParamField,
  type SpotlightParamValues,
  type SpotlightParamsSchema,
};

/**
 * Search data source for Spotlight entries:
 * - 'manifest': static commands declared in AppManifest (discoverable even when App is closed)
 * - 'instance': dynamic commands registered per running App instance via SDK
 * - 'system': built-in workspace apps and system commands
 * - 'provider': host-registered search providers
 */
export const SpotlightCommandSourceSchema = z.enum([
  'manifest',
  'instance',
  'system',
  'provider',
]);
export type SpotlightCommandSource = z.infer<typeof SpotlightCommandSourceSchema>;

/**
 * Command execution mode:
 * - 'navigate': wake/focus the App and open a validated relative route
 * - 'draft': collect user input in Spotlight with locked target context, re-validate
 *            on Host + App, and hand off a draft to the App for explicit confirmation
 */
export const SpotlightCommandModeSchema = z.enum(['navigate', 'draft']);
export type SpotlightCommandMode = z.infer<typeof SpotlightCommandModeSchema>;

/**
 * Policy when an App's active context changes while the user is composing a target-bound command:
 * - 'lock-and-revalidate' (default): preserve original locked target with a visible warning and
 *   re-validate original target validity on both Host and App at submission time.
 * - 'active-only': preserve original locked target with a visible warning and reject on Host
 *   if the live registered target no longer matches the locked target.
 */
export const SpotlightTargetPolicySchema = z.enum(['lock-and-revalidate', 'active-only']);
export type SpotlightTargetPolicy = z.infer<typeof SpotlightTargetPolicySchema>;

export const SpotlightCommandTargetSchema = z.object({
  id: z.string().trim().min(1).max(128),
  type: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(120).optional(),
  /**
   * Opaque App-owned target revision token.
   * Ownership contract: Host never interprets revision business semantics; Host preserves
   * the locked `target.revision` verbatim and forwards it (along with `liveTargetRevision`
   * when observed) in `spotlight.executeCommand`. The App owns authoritative revision
   * validation and must reject stale revisions with `TARGET_INVALID` or `TARGET_CHANGED`.
   */
  revision: z.string().trim().min(1).max(64).optional(),
});
export type SpotlightCommandTarget = z.infer<typeof SpotlightCommandTargetSchema>;

export const SpotlightCommandInputSpecSchema = z.object({
  placeholder: z.string().trim().min(1).max(120).optional(),
  submitLabel: z.string().trim().min(1).max(32).optional(),
  maxLength: z.number().int().min(1).max(2000).optional(),
  required: z.boolean().optional(),
});
export type SpotlightCommandInputSpec = z.infer<typeof SpotlightCommandInputSpecSchema>;

const SpotlightCommandBaseFields = {
  id: SpotlightCommandIdSchema,
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(120).optional(),
  description: z.string().trim().max(240).optional(),
  group: z.string().trim().min(1).max(40).optional(),
  keywords: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  requiredPermission: PermissionCodeSchema.optional(),
  target: SpotlightCommandTargetSchema.optional(),
  targetPolicy: SpotlightTargetPolicySchema.optional(),
  input: SpotlightCommandInputSpecSchema.optional(),
  paramsSchema: SpotlightParamsSchemaSpec.optional(),
};

/**
 * Navigation Spotlight command item (`route: string` required).
 * Preserves full TypeScript compatibility with V0 consumers (`(x: SpotlightCommandItem): string => x.route`).
 */
export const SpotlightNavigateCommandItemSchema = z.object({
  ...SpotlightCommandBaseFields,
  mode: z.literal('navigate').optional(),
  route: SafeRelativeRouteSchema,
});
export type SpotlightNavigateCommandItem = z.infer<typeof SpotlightNavigateCommandItemSchema>;
export type SpotlightNavigateCommandItemInput = z.input<typeof SpotlightNavigateCommandItemSchema>;

/**
 * Interactive V1 draft Spotlight command item (`mode: 'draft'`, optional `route`).
 */
export const SpotlightDraftCommandItemSchema = z.object({
  ...SpotlightCommandBaseFields,
  mode: z.literal('draft'),
  route: SafeRelativeRouteSchema.optional(),
});
export type SpotlightDraftCommandItem = z.infer<typeof SpotlightDraftCommandItemSchema>;
export type SpotlightDraftCommandItemInput = z.input<typeof SpotlightDraftCommandItemSchema>;

/**
 * Stable backward-compatible Spotlight command item type (`route: string` always present).
 * For V1 mixed navigate/draft dynamic registrations, use `SpotlightRegisteredCommandItem` /
 * `SpotlightCommandItemInput`.
 */
export const SpotlightCommandItemSchema = SpotlightNavigateCommandItemSchema;
export type SpotlightCommandItem = SpotlightNavigateCommandItem;

/**
 * Union schema covering both V0/V1 navigate commands and V1 draft commands registered via
 * `spotlight.setCommands`.
 */
export const SpotlightRegisteredCommandItemSchema = z.union([
  SpotlightDraftCommandItemSchema,
  SpotlightNavigateCommandItemSchema,
]);
export type SpotlightRegisteredCommandItem = z.infer<typeof SpotlightRegisteredCommandItemSchema>;
export type SpotlightCommandItemInput = z.input<typeof SpotlightRegisteredCommandItemSchema>;

function isLegacyNavigateOnlyCommand(cmd: SpotlightRegisteredCommandItem): boolean {
  return (
    (cmd.mode === undefined || cmd.mode === 'navigate') &&
    cmd.target === undefined &&
    cmd.targetPolicy === undefined &&
    cmd.input === undefined &&
    cmd.paramsSchema === undefined
  );
}

/**
 * Dynamic command registration batch payload.
 * - V1 interactive/draft/target-bound commands MUST have unique IDs (duplicate IDs are rejected).
 * - Legacy navigate-only batches with duplicate IDs (accepted in V0) are deterministically
 *   deduplicated (last entry wins) for backward compatibility without breaking V1 uniqueness.
 */
export const SetSpotlightCommandsPayloadSchema = z
  .object({
    commands: z.array(SpotlightRegisteredCommandItemSchema).max(60),
  })
  .superRefine(({ commands }, ctx) => {
    const firstById = new Map<string, SpotlightRegisteredCommandItem>();
    commands.forEach((cmd, index) => {
      const existing = firstById.get(cmd.id);
      if (existing) {
        if (!isLegacyNavigateOnlyCommand(existing) || !isLegacyNavigateOnlyCommand(cmd)) {
          ctx.addIssue({
            code: 'custom',
            path: ['commands', index, 'id'],
            message: `Duplicate spotlight command id "${cmd.id}"`,
          });
        }
      } else {
        firstById.set(cmd.id, cmd);
      }
    });
  })
  .transform(({ commands }) => {
    const lastIndexById = new Map<string, number>();
    commands.forEach((cmd, index) => {
      lastIndexById.set(cmd.id, index);
    });
    const deduped = commands.filter((cmd, index) => lastIndexById.get(cmd.id) === index);
    return { commands: deduped };
  });
export type SetSpotlightCommandsPayload = z.infer<typeof SetSpotlightCommandsPayloadSchema>;

/**
 * Host -> App event sent over the authenticated MessagePort to invoke a dynamic
 * command requiring App-side re-validation and draft confirmation.
 *
 * `target` carries the immutable locked target snapshot captured when the user entered
 * command input mode (including its locked `revision`). `liveTargetRevision` optionally
 * forwards the latest revision observed by Host for the same target identity so the App
 * can compare locked vs. current revisions under its own business rules.
 */
export const SpotlightExecuteCommandEventSchema = z.object({
  invocationId: z.string().trim().min(4).max(128),
  commandId: SpotlightCommandIdSchema,
  mode: SpotlightCommandModeSchema,
  route: SafeRelativeRouteSchema.optional(),
  input: z
    .object({
      text: z.string().max(2000),
    })
    .optional(),
  params: SpotlightParamValuesSchema.optional(),
  target: SpotlightCommandTargetSchema.optional(),
  liveTargetRevision: z.string().trim().min(1).max(64).optional(),
});
export type SpotlightExecuteCommandEvent = z.infer<typeof SpotlightExecuteCommandEventSchema>;

/**
 * Best-effort Host -> App cancellation notice keyed by `invocationId`.
 * Delivery is NOT guaranteed (e.g. if the bridge is already frozen or disposed);
 * Host never assumes an App-side staged draft was rolled back, and Apps that stage
 * drafts should verify `invocationId` on confirmation or withdraw staged drafts on cancel.
 */
export const SpotlightCancelCommandEventSchema = z.object({
  invocationId: z.string().trim().min(4).max(128),
  reason: z.enum(['aborted', 'timeout', 'session_locked']),
});
export type SpotlightCancelCommandEvent = z.infer<typeof SpotlightCancelCommandEventSchema>;

export const SpotlightExecutionErrorCodeSchema = z.enum([
  'SESSION_LOCKED',
  'UNAUTHORIZED',
  'APP_UNAUTHORIZED',
  'APP_DISABLED',
  'CAPABILITY_DENIED',
  'PERMISSION_DENIED',
  'INSTANCE_CLOSED',
  'INSTANCE_UNAVAILABLE',
  'DIRTY_CONFIRMATION_REQUIRED',
  'COMMAND_REVOKED',
  'TARGET_CHANGED',
  'TARGET_INVALID',
  'INVALID_INPUT',
  'HANDLER_NOT_REGISTERED',
  'TIMEOUT',
  'REJECTED',
]);
export type SpotlightExecutionErrorCode = z.infer<typeof SpotlightExecutionErrorCodeSchema>;

/**
 * App -> Host response reporting whether a dynamic Spotlight invocation staged a draft,
 * was accepted, or was rejected upon App-side re-validation.
 *
 * For `mode: 'draft'`, Host requires `status === 'draft_ready'`.
 * - Whenever a locked `target` was sent, the receipt MUST echo BOTH `targetId` AND
 *   `targetType` matching the locked target exactly before Host focuses or navigates.
 * - Whenever no target was locked, the receipt MUST NOT include `targetId` or `targetType`.
 * Host verifies only target identity consistency and never parses business-specific routes.
 */
export const SpotlightCommandResultPayloadSchema = z.object({
  invocationId: z.string().trim().min(4).max(128),
  status: z.enum(['accepted', 'draft_ready', 'rejected']),
  code: SpotlightExecutionErrorCodeSchema.optional(),
  message: z.string().trim().max(240).optional(),
  route: SafeRelativeRouteSchema.optional(),
  targetId: z.string().trim().min(1).max(128).optional(),
  targetType: z.string().trim().min(1).max(64).optional(),
  targetLabel: z.string().trim().max(80).optional(),
});
export type SpotlightCommandResultPayload = z.infer<typeof SpotlightCommandResultPayloadSchema>;

export type SpotlightCommandHandlerResult = Omit<SpotlightCommandResultPayload, 'invocationId'>;
