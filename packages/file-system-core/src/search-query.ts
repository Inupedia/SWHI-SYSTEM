import type { SearchQueryAst } from '@swhi/file-system-contracts';

const EXT_RE = /(?:ext:([\w.;,-]+)|\*\.([\w]+))/gi;
const TYPE_RE = /type:([\w,;-]+)/gi;
const SIZE_RE = /size:(>|<)?(\d+(?:\.\d+)?)(kb|mb|gb|b)?(?:\.\.(\d+(?:\.\d+)?)(kb|mb|gb|b)?)?/gi;
const DM_RE = /dm:(today|7d|30d|\d{4}-\d{2}(?:-\d{2})?)/gi;
const CONTENT_RE = /content:"([^"]+)"|content:(\S+)/gi;
const EXACT_RE = /'([^\s']+)/g;
const TAG_RE = /tag:([^\s]+)/gi;

function toBytes(n: number, unit?: string): number {
  const u = (unit ?? 'b').toLowerCase();
  if (u === 'kb') return Math.round(n * 1024);
  if (u === 'mb') return Math.round(n * 1024 * 1024);
  if (u === 'gb') return Math.round(n * 1024 * 1024 * 1024);
  return Math.round(n);
}

export function parseSearchQuery(input: string, scope: SearchQueryAst['scope'] = 'subtree'): SearchQueryAst {
  let rest = input;
  const ext: string[] = [];
  const type: string[] = [];
  const tag: string[] = [];
  let sizeMin: number | undefined;
  let sizeMax: number | undefined;
  let modifiedAfter: string | undefined;
  let content: string | undefined;
  let exactName: string | undefined;

  rest = rest.replace(EXT_RE, (_m, a: string | undefined, b: string | undefined) => {
    const raw = (a ?? b ?? '').toLowerCase();
    for (const part of raw.split(/[;,]/).map((s) => s.trim()).filter(Boolean)) {
      ext.push(part.replace(/^\./, ''));
    }
    return ' ';
  });
  rest = rest.replace(TYPE_RE, (_m, a: string) => {
    type.push(...a.split(/[;,]/).map((s) => s.trim()).filter(Boolean));
    return ' ';
  });
  rest = rest.replace(SIZE_RE, (_m, op: string | undefined, n1: string, u1: string | undefined, n2: string | undefined, u2: string | undefined) => {
    const v1 = toBytes(Number(n1), u1);
    if (n2) {
      sizeMin = v1;
      sizeMax = toBytes(Number(n2), u2);
    } else if (op === '>') sizeMin = v1;
    else if (op === '<') sizeMax = v1;
    else {
      sizeMin = v1;
      sizeMax = v1;
    }
    return ' ';
  });
  rest = rest.replace(DM_RE, (_m, token: string) => {
    const now = Date.now();
    if (token === 'today') modifiedAfter = new Date(now - 24 * 3600_000).toISOString();
    else if (token === '7d') modifiedAfter = new Date(now - 7 * 24 * 3600_000).toISOString();
    else if (token === '30d') modifiedAfter = new Date(now - 30 * 24 * 3600_000).toISOString();
    else modifiedAfter = new Date(`${token.length === 7 ? `${token}-01` : token}T00:00:00.000Z`).toISOString();
    return ' ';
  });
  rest = rest.replace(CONTENT_RE, (_m, q1: string | undefined, q2: string | undefined) => {
    content = q1 ?? q2;
    return ' ';
  });
  rest = rest.replace(EXACT_RE, (_m, name: string) => {
    exactName = name;
    return ' ';
  });
  rest = rest.replace(TAG_RE, (_m, t: string) => {
    tag.push(t);
    return ' ';
  });

  const ast: SearchQueryAst = {
    freeText: rest.replace(/\s+/g, ' ').trim(),
    scope,
  };
  if (ext.length) ast.ext = ext;
  if (type.length) ast.type = type;
  if (tag.length) ast.tag = tag;
  if (sizeMin !== undefined) ast.sizeMin = sizeMin;
  if (sizeMax !== undefined) ast.sizeMax = sizeMax;
  if (modifiedAfter) ast.modifiedAfter = modifiedAfter;
  if (content) ast.content = content;
  if (exactName) ast.exactName = exactName;
  return ast;
}
