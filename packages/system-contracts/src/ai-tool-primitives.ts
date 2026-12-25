import { z } from 'zod';

export const MAX_AI_TOOL_ID_LENGTH = 96;

export const AppAiToolIdSchema = z
  .string()
  .min(4)
  .max(MAX_AI_TOOL_ID_LENGTH)
  .regex(
    /^[a-z][a-z0-9._-]{1,63}\.[a-z][a-z0-9_]{1,31}$/,
    'AI tool ID must follow <appId>.<tool_name> (lowercase alphanumeric and underscores)'
  );
export type AppAiToolId = z.infer<typeof AppAiToolIdSchema>;

/**
 * Checks whether `toolId` is properly namespaced under `<appId>.<localName>`.
 * Built-in system tools use `system.<domain>.<localName>` (e.g. `system.todos.summary`).
 */
export function isAppAiToolId(appId: string, toolId: string): boolean {
  if (!toolId.startsWith(`${appId}.`)) return false;
  return /^[a-z][a-z0-9_]{1,31}$/.test(toolId.slice(appId.length + 1));
}

/**
 * Converts a canonical dot-namespaced SWHI tool ID (`files.workspace.search`) into an
 * OpenAI/DeepSeek/Qwen-safe function name (`^[a-zA-Z0-9_-]{1,64}$`).
 */
export function toOpenAiToolName(toolId: string): string {
  return toolId
    .replace(/\./g, '__')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
}

export const AppAiToolKindSchema = z.enum(['query', 'mutation', 'ui_action']);
export type AppAiToolKind = z.infer<typeof AppAiToolKindSchema>;

export const AppAiToolExecutionTargetSchema = z.enum(['backend', 'client']);
export type AppAiToolExecutionTarget = z.infer<typeof AppAiToolExecutionTargetSchema>;

export const AppAiToolResultRendererSchema = z.enum([
  'file-list',
  'stats',
  'mutation-plan',
  'resource-list',
  'markdown',
]);
export type AppAiToolResultRenderer = z.infer<typeof AppAiToolResultRendererSchema>;

export const AppAiToolParamTypeSchema = z.enum([
  'string',
  'number',
  'integer',
  'boolean',
  'string_array',
]);
export type AppAiToolParamType = z.infer<typeof AppAiToolParamTypeSchema>;

export const AppAiToolParamPropertySchema = z.object({
  type: AppAiToolParamTypeSchema,
  description: z.string().trim().min(1).max(240),
  enum: z.array(z.string().trim().min(1).max(64)).min(1).max(24).optional(),
  minLength: z.number().int().min(0).max(4000).optional(),
  maxLength: z.number().int().min(1).max(4000).optional(),
  minimum: z.number().finite().optional(),
  maximum: z.number().finite().optional(),
  maxItems: z.number().int().min(1).max(100).optional(),
  default: z.union([z.string().max(160), z.number().finite(), z.boolean()]).optional(),
});
export type AppAiToolParamProperty = z.infer<typeof AppAiToolParamPropertySchema>;

export const AppAiToolInputSchemaSpec = z
  .object({
    properties: z
      .record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/), AppAiToolParamPropertySchema)
      .refine((obj) => Object.keys(obj).length <= 16, 'At most 16 input parameters per AI tool'),
    required: z.array(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/)).max(16).default([]),
  })
  .superRefine((spec, ctx) => {
    for (const reqKey of spec.required) {
      if (!(reqKey in spec.properties)) {
        ctx.addIssue({
          code: 'custom',
          path: ['required'],
          message: `Required parameter "${reqKey}" must exist in properties`,
        });
      }
    }
  });
export type AppAiToolInputSchema = z.infer<typeof AppAiToolInputSchemaSpec>;

/**
 * Converts `AppAiToolInputSchema` into a standard Draft-7 / OpenAI Function Calling JSON Schema.
 */
export function toOpenAiParametersJsonSchema(spec: AppAiToolInputSchema): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const [key, prop] of Object.entries(spec.properties)) {
    if (prop.type === 'string_array') {
      properties[key] = {
        type: 'array',
        description: prop.description,
        items: {
          type: 'string',
          ...(prop.enum ? { enum: prop.enum } : {}),
        },
        ...(prop.maxItems !== undefined ? { maxItems: prop.maxItems } : {}),
      };
    } else {
      properties[key] = {
        type: prop.type,
        description: prop.description,
        ...(prop.enum ? { enum: prop.enum } : {}),
        ...(prop.minLength !== undefined ? { minLength: prop.minLength } : {}),
        ...(prop.maxLength !== undefined ? { maxLength: prop.maxLength } : {}),
        ...(prop.minimum !== undefined ? { minimum: prop.minimum } : {}),
        ...(prop.maximum !== undefined ? { maximum: prop.maximum } : {}),
        ...(prop.default !== undefined ? { default: prop.default } : {}),
      };
    }
  }
  return {
    type: 'object',
    properties,
    ...(spec.required.length > 0 ? { required: spec.required } : {}),
    additionalProperties: false,
  };
}

export const AppAiToolDeclarationSchema = z.object({
  id: AppAiToolIdSchema,
  title: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(320),
  kind: AppAiToolKindSchema,
  executionTarget: AppAiToolExecutionTargetSchema.default('backend'),
  requiredPermission: z.string().trim().min(1).max(100).optional(),
  resultRenderer: AppAiToolResultRendererSchema.default('markdown'),
  inputSchema: AppAiToolInputSchemaSpec,
  examples: z.array(z.string().trim().min(1).max(120)).max(4).optional(),
});
export type AppAiToolDeclaration = z.infer<typeof AppAiToolDeclarationSchema>;
