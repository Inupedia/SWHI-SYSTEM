import type { AiChatMessage, AiToolDefinition } from '@swhi/system-contracts';
import type { FastifyReply } from 'fastify';

export function isShortCredentialBearer(authHeader: string | undefined): boolean {
  if (!authHeader) return false;
  const m = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const tok = m?.[1]?.trim() ?? '';
  return tok.startsWith('swhi_mdl_') || tok.startsWith('swhi_mcp_');
}

export function toBudgetMessages(rawMessages: unknown): AiChatMessage[] {
  if (!Array.isArray(rawMessages)) return [];
  const out: AiChatMessage[] = [];
  for (const m of rawMessages) {
    if (!m || typeof m !== 'object') continue;
    const rec = m as Record<string, unknown>;
    const roleRaw = String(rec.role ?? 'user');
    const role =
      roleRaw === 'system' || roleRaw === 'assistant' || roleRaw === 'tool' ? roleRaw : 'user';
    let content = '';
    if (typeof rec.content === 'string') {
      content = rec.content;
    } else if (Array.isArray(rec.content)) {
      content = rec.content
        .map((p) =>
          p && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string'
            ? (p as { text: string }).text
            : ''
        )
        .join('\n');
    }
    out.push({ role, content });
  }
  return out;
}

export function toBudgetTools(rawTools: unknown): AiToolDefinition[] | undefined {
  if (!Array.isArray(rawTools) || rawTools.length === 0) return undefined;
  const out: AiToolDefinition[] = [];
  for (const item of rawTools) {
    if (!item || typeof item !== 'object') continue;
    const fn = ((item as { function?: unknown }).function ?? item) as Record<string, unknown>;
    if (typeof fn.name !== 'string') continue;
    out.push({
      name: fn.name,
      description: typeof fn.description === 'string' ? fn.description : '',
      parameters:
        fn.parameters && typeof fn.parameters === 'object'
          ? (fn.parameters as Record<string, unknown>)
          : {},
      requiresApproval: false,
    });
  }
  return out.length > 0 ? out : undefined;
}

export function sendSyntheticStopCompletion(
  reply: FastifyReply,
  model: string,
  content: string,
  isStream: boolean
) {
  if (!isStream) {
    return reply.code(200).send({
      id: `cmpl-budget-${Date.now()}`,
      object: 'chat.completion',
      model,
      choices: [
        {
          index: 0,
          finish_reason: 'stop',
          message: { role: 'assistant', content },
        },
      ],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    });
  }
  reply.hijack();
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    Connection: 'keep-alive',
  });
  const chunk = {
    id: `cmpl-budget-${Date.now()}`,
    object: 'chat.completion.chunk',
    model,
    choices: [
      {
        index: 0,
        delta: { role: 'assistant', content },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
  reply.raw.write(`data: ${JSON.stringify(chunk)}\n\n`);
  reply.raw.end('data: [DONE]\n\n');
  return;
}
