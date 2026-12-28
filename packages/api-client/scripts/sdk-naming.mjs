export const VALID_JS_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export const RESERVED_WORDS = new Set([
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'import',
  'in',
  'instanceof',
  'new',
  'null',
  'return',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
]);

export function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function upperFirst(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function lowerFirst(str) {
  if (!str) return '';
  return str.charAt(0).toLowerCase() + str.slice(1);
}

export function sanitizeSegmentTokens(raw) {
  return raw.split(/[^A-Za-z0-9]+/).filter(Boolean);
}

export function toCamelCase(tokens) {
  if (tokens.length === 0) return 'call';
  return tokens.map((tok, idx) => (idx === 0 ? lowerFirst(tok) : upperFirst(tok))).join('');
}

export function toSafeIdentifier(raw, fallback = 'op') {
  const cleaned = raw.replace(/[^A-Za-z0-9_$]/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

export function formatPropertyKey(name) {
  if (VALID_JS_IDENTIFIER.test(name)) {
    return name;
  }
  return JSON.stringify(name);
}

export function escapeJsDoc(text) {
  return String(text)
    .replace(/\r\n/g, '\n')
    .replace(/\*\//g, '*\\/')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' — ');
}

export function isStreamingOnlyOperation(operation) {
  if (!isPlainObject(operation) || !isPlainObject(operation.responses)) {
    return false;
  }
  const successCodes = Object.keys(operation.responses).filter((code) => /^2\d\d$/.test(code));
  if (successCodes.length === 0) return false;

  let sawEventStream = false;
  for (const code of successCodes) {
    const content = operation.responses[code]?.content;
    if (!isPlainObject(content)) return false;
    const keys = Object.keys(content);
    if (keys.length === 0) return false;
    for (const mediaType of keys) {
      const normalized = mediaType.split(';')[0].trim().toLowerCase();
      if (normalized === 'text/event-stream') {
        sawEventStream = true;
      } else {
        return false;
      }
    }
  }
  return sawEventStream;
}
