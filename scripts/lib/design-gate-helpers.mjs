import fs from 'node:fs';
import path from 'node:path';

export function stripJsComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

export function isTestFile(fullPath, entryName) {
  if (/\.(?:test|spec)\.(?:ts|tsx)$/.test(entryName)) return true;
  return /(?:^|[\\/])__tests__(?:[\\/]|$)/.test(fullPath);
}

export function walkNonTestSources(directory, visit) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '__tests__' ||
      entry.name === 'vendor'
    ) {
      continue;
    }
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walkNonTestSources(fullPath, visit);
      continue;
    }
    if (!entry.name.endsWith('.tsx') && !entry.name.endsWith('.ts')) continue;
    if (isTestFile(fullPath, entry.name)) continue;
    visit(fullPath, fs.readFileSync(fullPath, 'utf8'));
  }
}

export function walk(directory, visit) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'vendor') continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, visit);
      continue;
    }
    if (!entry.name.endsWith('.tsx') && !entry.name.endsWith('.ts')) continue;
    visit(fullPath, fs.readFileSync(fullPath, 'utf8'));
  }
}

function stripNestedJsxProps(attrs) {
  let out = '';
  let i = 0;
  while (i < attrs.length) {
    if (attrs[i] === '{') {
      let depth = 1;
      let j = i + 1;
      let q = null;
      while (j < attrs.length && depth > 0) {
        const c = attrs[j];
        if (q) {
          if (c === '\\') { j += 2; continue; }
          if (c === q) q = null;
          j += 1;
          continue;
        }
        if (c === "'" || c === '"' || c === '`') { q = c; j += 1; continue; }
        if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        j += 1;
      }
      const expr = attrs.slice(i, j);
      out += /<[A-Za-z]/.test(expr) ? '{}' : expr;
      i = j;
      continue;
    }
    out += attrs[i];
    i += 1;
  }
  return out;
}

export function findJsxOpeningTags(source) {
  const tags = [];
  const len = source.length;
  let line = 1;
  let i = 0;

  while (i < len) {
    const ch = source[i];
    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < len) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === '\n') line += 1;
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '<') {
      const prev = i > 0 ? source[i - 1] : '';
      const isGenericOrComparison = /[A-Za-z0-9_$)\]]/.test(prev);
      const match = !isGenericOrComparison
        ? source.slice(i + 1).match(/^([A-Za-z][A-Za-z0-9]*)(?=[\s/>])/)
        : null;
      if (match) {
        const name = match[1];
        const tagLine = line;
        const attrsStart = i + 1 + name.length;
        let j = attrsStart;
        let braceDepth = 0;
        let inQuote = null;
        let closed = false;
        while (j < len) {
          const c = source[j];
          if (inQuote) {
            if (c === '\\') {
              j += 2;
              continue;
            }
            if (c === inQuote) inQuote = null;
            j += 1;
            continue;
          }
          if (c === "'" || c === '"' || c === '`') {
            inQuote = c;
            j += 1;
            continue;
          }
          if (c === '{') {
            braceDepth += 1;
            j += 1;
            continue;
          }
          if (c === '}') {
            if (braceDepth > 0) braceDepth -= 1;
            j += 1;
            continue;
          }
          if (braceDepth === 0 && c === '>') {
            const rawAttrs = source.slice(attrsStart, j).replace(/\/$/, '');
            const ownAttrs = stripNestedJsxProps(rawAttrs);
            tags.push({ name, attrs: ownAttrs, line: tagLine });
            i = attrsStart;
            closed = true;
            break;
          }
          j += 1;
        }
        if (closed) continue;
      }
    }
    i += 1;
  }
  return tags;
}

/**
 * Checks Message UX & shared Dialog layout guardrails:
 * 1. DialogContent using flush `p-0` layouts must set `scrollable={false}` to prevent double dividers & nested ScrollAreas.
 * 2. Message sidebar filter must use canonical SegmentedControl (no hand-rolled custom-trigger aria-pressed group).
 * 3. Message keyboard shortcuts must respect `isOverlayOpen()` and never hijack Cmd/Ctrl+K from System Spotlight.
 */
export function runDialogAndMessageGates({ root, requireIncludes, failures, roots }) {
  requireIncludes('packages/system-ui/src/index.ts', ['Combobox', 'PeoplePicker']);
  requireIncludes('docs/design/component-api.md', ['Combobox', 'PeoplePicker']);

  const msgSidebar = requireIncludes('apps/message/src/ConversationSidebar.tsx', ['<SegmentedControl']);
  if (/\baria-pressed\s*=/.test(stripJsComments(msgSidebar))) {
    failures.push('apps/message/src/ConversationSidebar.tsx must use SegmentedControl instead of custom aria-pressed filter buttons');
  }

  const msgShortcuts = requireIncludes('apps/message/src/useMessageShortcuts.ts', ['isOverlayOpen']);
  if (/keyLower\s*===\s*['"]k['"]/.test(stripJsComments(msgShortcuts))) {
    failures.push('apps/message/src/useMessageShortcuts.ts must not hijack Cmd/Ctrl+K; Spotlight owns Cmd/Ctrl+K');
  }

  for (const dirRel of roots) {
    walkNonTestSources(path.join(root, dirRel), (file, source) => {
      if (!file.endsWith('.tsx')) return;
      const rel = path.relative(root, file);
      const tags = findJsxOpeningTags(stripJsComments(source));
      for (const tag of tags) {
        if (tag.name === 'DialogContent' && /\bp-0\b/.test(tag.attrs) && !/\bscrollable\s*=\s*\{\s*false\s*\}/.test(tag.attrs)) {
          failures.push(`${rel}:${tag.line} uses <DialogContent p-0> without scrollable={false}; this creates double header borders and nested ScrollAreas`);
        }
      }
    });
  }
}
