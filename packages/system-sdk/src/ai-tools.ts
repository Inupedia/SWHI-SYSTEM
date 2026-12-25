import {
  AppAiToolDeclarationSchema,
  AppIdSchema,
  isAppAiToolId,
  type AppAiToolDeclaration,
  type AppAiToolExecutionTarget,
  type AppAiToolInputSchema,
  type AppAiToolKind,
  type AppAiToolParamProperty,
  type AppAiToolResultRenderer,
  type AppId,
} from '@swhi/system-contracts';

export {
  AppAiToolDeclarationSchema,
  isAppAiToolId,
  type AppAiToolDeclaration,
  type AppAiToolExecutionTarget,
  type AppAiToolInputSchema,
  type AppAiToolKind,
  type AppAiToolParamProperty,
  type AppAiToolResultRenderer,
};

export interface DefineAiToolInput {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly kind: AppAiToolKind;
  readonly executionTarget?: AppAiToolExecutionTarget;
  readonly requiredPermission?: string;
  readonly resultRenderer?: AppAiToolResultRenderer;
  readonly parameters?: Record<string, AppAiToolParamProperty>;
  readonly required?: readonly string[];
  readonly inputSchema?: AppAiToolInputSchema;
  readonly examples?: readonly string[];
}

/**
 * Validates and freezes a single cross-app AI tool declaration ready for
 * `AppManifest.aiTools[]` and backend `registerAppAiToolRoutes(...)`.
 */
export function defineAiTool(input: DefineAiToolInput): Readonly<AppAiToolDeclaration> {
  const rawInputSchema = input.inputSchema ?? {
    properties: input.parameters ?? {},
    required: input.required ? [...input.required] : [],
  };
  const defaultRenderer: AppAiToolResultRenderer =
    input.resultRenderer ??
    (input.kind === 'mutation' ? 'mutation-plan' : 'markdown');

  const parsed = AppAiToolDeclarationSchema.parse({
    id: input.id,
    title: input.title,
    description: input.description,
    kind: input.kind,
    executionTarget: input.executionTarget ?? 'backend',
    ...(input.requiredPermission ? { requiredPermission: input.requiredPermission } : {}),
    resultRenderer: defaultRenderer,
    inputSchema: rawInputSchema,
    ...(input.examples ? { examples: [...input.examples] } : {}),
  });

  return Object.freeze({
    ...parsed,
    inputSchema: Object.freeze({
      properties: Object.freeze({ ...parsed.inputSchema.properties }),
      required: Object.freeze([...parsed.inputSchema.required]) as string[],
    }),
    ...(parsed.examples ? { examples: Object.freeze([...parsed.examples]) as string[] } : {}),
  });
}

/**
 * Validates a collection of AI tool declarations for a specific app, enforcing:
 * - Strict `<appId>.<tool_name>` namespace
 * - Unique tool IDs within the app
 * - Max 24 AI tools per app manifest
 */
export function defineAppAiTools(
  appId: AppId,
  tools: readonly DefineAiToolInput[]
): ReadonlyArray<Readonly<AppAiToolDeclaration>> {
  const validAppId = AppIdSchema.parse(appId);
  const seen = new Set<string>();
  const declarations: Readonly<AppAiToolDeclaration>[] = [];

  for (const raw of tools) {
    const decl = defineAiTool(raw);
    if (!isAppAiToolId(validAppId, decl.id)) {
      throw new Error(
        `AI tool "${decl.id}" must be namespaced under "${validAppId}.<tool_name>" (lowercase alphanumeric and "_")`
      );
    }
    if (seen.has(decl.id)) {
      throw new Error(`Duplicate AI tool declaration id "${decl.id}" in app "${validAppId}"`);
    }
    seen.add(decl.id);
    declarations.push(decl);
  }

  if (declarations.length > 24) {
    throw new Error(`App "${validAppId}" declares ${declarations.length} AI tools (max 24 allowed)`);
  }

  return Object.freeze(declarations);
}
