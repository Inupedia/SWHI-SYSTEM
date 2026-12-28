import { AppIdSchema, BusinessResourceTypeSchema, TodoProviderDescriptorSchema } from '@swhi/system-contracts';
import { z } from 'zod';
import type { TodoAggregatorService } from '../todos/todo-routes.js';
import type { ServerWidgetProviderRegistry } from '../widgets/widget-routes.js';

const RemoteProviderCommonSchema = z.object({
  appId: AppIdSchema.refine((id) => id !== 'system'),
  id: TodoProviderDescriptorSchema.shape.id,
  endpoint: z.url({ protocol: /^https?$/ }),
  token: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/),
});
const RemoteProviderListSchema = z.array(z.discriminatedUnion('kind', [
  RemoteProviderCommonSchema.extend({ kind: z.literal('widget') }).strict(),
  RemoteProviderCommonSchema.extend({ kind: z.literal('todo'), label: TodoProviderDescriptorSchema.shape.label }).strict(),
  RemoteProviderCommonSchema.extend({
    kind: z.literal('collaboration'),
    supportedTypes: z.array(BusinessResourceTypeSchema).min(1),
    icon: z.string().max(64).optional(),
    actionLabel: z.string().max(64).optional(),
  }).strict(),
  RemoteProviderCommonSchema.extend({ kind: z.literal('ai-tools') }).strict(),
]));
export type RemoteProvider = z.infer<typeof RemoteProviderListSchema>[number];

export function loadRemoteProviders(raw: string, production: boolean): RemoteProvider[] {
  let parsed: ReturnType<typeof RemoteProviderListSchema.safeParse>;
  try {
    parsed = RemoteProviderListSchema.safeParse(JSON.parse(raw));
  } catch {
    throw new Error('APP_PROVIDER_ENDPOINTS must be a JSON array');
  }
  if (!parsed.success) throw new Error('Invalid APP_PROVIDER_ENDPOINTS entry');
  const tokenOwners = new Map<string, string>();
  for (const entry of parsed.data) {
    const endpoint = new URL(entry.endpoint);
    if (endpoint.username || endpoint.password || endpoint.hash ||
        (production && endpoint.protocol !== 'https:')) {
      throw new Error('Provider endpoints must use approved HTTP(S) URLs with HTTPS in production');
    }
    const owner = tokenOwners.get(entry.token);
    if (owner && owner !== entry.appId) throw new Error('Provider tokens must be scoped to one app');
    tokenOwners.set(entry.token, entry.appId);
  }
  return parsed.data;
}

export function registerRemoteProviders(
  entries: readonly RemoteProvider[],
  widgets: ServerWidgetProviderRegistry,
  todos: TodoAggregatorService
): void {
  for (const entry of entries) {
    if (entry.kind === 'widget') {
      widgets.register(entry.appId, entry.id, ({ userId, userLogin, userRoles, widgetId, config, signal }) =>
        fetchProvider(
          entry,
          {
            userId,
            widgetId,
            ...(userLogin ? { userLogin } : {}),
            ...(userRoles ? { userRoles } : {}),
            ...(config && Object.keys(config).length > 0 ? { config } : {}),
          },
          signal
        )
      );
    } else if (entry.kind === 'todo') {
      todos.registerProvider({
        id: entry.id,
        appId: entry.appId,
        label: entry.label,
        fetchUserTodos: async ({ userId, userLogin, userRoles, status, signal }) =>
          z.array(z.unknown()).max(100).parse(
            await fetchProvider(
              entry,
              {
                userId,
                status,
                ...(userLogin ? { userLogin } : {}),
                ...(userRoles ? { userRoles } : {}),
              },
              signal
            )
          ),
      });
    }
  }
}

const MAX_RESPONSE_BYTES = 64 * 1024;

async function fetchProvider(
  entry: RemoteProvider,
  input: Record<string, unknown>,
  signal: AbortSignal
): Promise<unknown> {
  const response = await fetch(entry.endpoint, {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: {
      Authorization: `Bearer ${entry.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ appId: entry.appId, providerId: entry.id, ...input }),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('Remote provider returned an unsuccessful response');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error('Remote provider response is too large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
}
