import { createHash } from 'node:crypto';
import {
  AiSkillSlugSchema,
  AppAiToolIdSchema,
  type AiSkillDefinition,
  type AiSkillReferenceFile,
  type AppAiToolId,
} from '@swhi/system-contracts';

export interface ParsedSkillMarkdown {
  slug: string;
  name: string;
  description: string;
  declaredTools: AppAiToolId[];
  instructionsMarkdown: string;
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    if (trimmed.startsWith('"')) {
      try {
        return JSON.parse(trimmed) as string;
      } catch {
        return trimmed.slice(1, -1);
      }
    }
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function parseFrontmatterMap(frontmatter: string): Record<string, string | string[]> {
  const map: Record<string, string | string[]> = {};
  const lines = frontmatter.split(/\r?\n/);
  let currentListKey: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (currentListKey && /^\s*-\s+/.test(line)) {
      const item = unquoteYamlScalar(line.replace(/^\s*-\s+/, ''));
      const arr = map[currentListKey];
      if (Array.isArray(arr) && item) arr.push(item);
      continue;
    }

    currentListKey = null;
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const rest = line.slice(colonIdx + 1).trim();

    if (!rest) {
      map[key] = [];
      currentListKey = key;
    } else if (rest.startsWith('[') && rest.endsWith(']')) {
      const inner = rest.slice(1, -1).trim();
      map[key] = inner
        ? inner
            .split(',')
            .map((part) => unquoteYamlScalar(part))
            .filter(Boolean)
        : [];
    } else {
      map[key] = unquoteYamlScalar(rest);
    }
  }

  return map;
}

/**
 * Parses an Anthropic / DSH-compatible `SKILL.md` file (YAML frontmatter + Markdown body).
 * Validates `slug`, `declaredTools`, and non-empty operational instructions.
 */
export function parseSkillMarkdown(
  rawMarkdown: string,
  overrides?: { slug?: string; name?: string }
): ParsedSkillMarkdown {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n').trim();
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    throw Object.assign(
      new Error('SKILL.md 缺少标准 YAML Frontmatter（需以 --- 包裹 name 与 description）'),
      { statusCode: 400, code: 'INVALID_SKILL_MARKDOWN' }
    );
  }

  const fm = parseFrontmatterMap(match[1]!);
  const body = (match[2] ?? '').trim();
  if (!body) {
    throw Object.assign(new Error('SKILL.md 规程正文不能为空'), {
      statusCode: 400,
      code: 'EMPTY_SKILL_BODY',
    });
  }

  const rawSlug =
    overrides?.slug?.trim() ||
    (typeof fm.name === 'string' ? fm.name.trim() : '') ||
    (typeof fm.slug === 'string' ? fm.slug.trim() : '');
  const slugRes = AiSkillSlugSchema.safeParse(rawSlug);
  if (!slugRes.success) {
    throw Object.assign(
      new Error(`Skill 标识 "${rawSlug || '(空)'}" 无效，须为小写字母/数字/短横线（2-64 字符）`),
      { statusCode: 400, code: 'INVALID_SKILL_SLUG' }
    );
  }

  const firstHeading = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const rawDisplayName =
    overrides?.name?.trim() ||
    (typeof fm.title === 'string' ? fm.title.trim() : '') ||
    firstHeading ||
    slugRes.data;
  const name = rawDisplayName.slice(0, 80);

  const rawDesc = typeof fm.description === 'string' ? fm.description.trim() : '';
  if (!rawDesc) {
    throw Object.assign(new Error('SKILL.md Frontmatter 缺少必填字段 description'), {
      statusCode: 400,
      code: 'MISSING_SKILL_DESCRIPTION',
    });
  }

  const rawAllowed = fm['allowed-tools'] ?? fm.allowed_tools ?? fm.tools ?? '';
  const tokens = Array.isArray(rawAllowed)
    ? rawAllowed
    : String(rawAllowed)
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const declaredTools: AppAiToolId[] = [];
  const seen = new Set<string>();
  for (const tok of tokens) {
    const parsed = AppAiToolIdSchema.safeParse(tok);
    if (!parsed.success) {
      throw Object.assign(
        new Error(`SKILL.md allowed-tools 包含无效平台工具 ID：「${tok}」`),
        { statusCode: 400, code: 'INVALID_SKILL_TOOL_ID' }
      );
    }
    if (!seen.has(parsed.data)) {
      seen.add(parsed.data);
      declaredTools.push(parsed.data);
    }
  }

  return {
    slug: slugRes.data,
    name,
    description: rawDesc.slice(0, 240),
    declaredTools,
    instructionsMarkdown: body,
  };
}

export function renderSkillMarkdown(skill: {
  slug: string;
  name: string;
  description: string;
  declaredTools: readonly string[];
  instructionsMarkdown: string;
}): string {
  const lines = [
    '---',
    `name: ${JSON.stringify(skill.slug)}`,
    `title: ${JSON.stringify(skill.name)}`,
    `description: ${JSON.stringify(skill.description)}`,
  ];
  if (skill.declaredTools.length > 0) {
    lines.push(`allowed-tools: ${JSON.stringify(skill.declaredTools.join(' '))}`);
  }
  lines.push('---', '', skill.instructionsMarkdown.trim(), '');
  return lines.join('\n');
}

export function computeSkillContentSha256(input: {
  slug: string;
  name: string;
  description: string;
  declaredTools: readonly string[];
  instructionsMarkdown: string;
  references: readonly AiSkillReferenceFile[];
}): string {
  const hash = createHash('sha256');
  hash.update(
    JSON.stringify({
      slug: input.slug,
      name: input.name,
      description: input.description,
      declaredTools: [...input.declaredTools].sort(),
      instructionsMarkdown: input.instructionsMarkdown.trim(),
      references: [...input.references]
        .map((r) => ({ path: r.path, content: r.content }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    })
  );
  return hash.digest('hex');
}

export function toSkillSummary(skill: AiSkillDefinition) {
  const { instructionsMarkdown: _body, references, ...rest } = skill;
  return {
    ...rest,
    referencePaths: references.map((r) => r.path),
  };
}
