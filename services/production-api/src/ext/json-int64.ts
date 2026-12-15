/**
 * RFC 8259 JSON lexical state machine for lossless Snowflake 64-bit integer preservation.
 *
 * Scans raw JSON text character-by-character without regular expressions:
 * - String literals (including `\"`, `\\`, and unicode escapes) are skipped verbatim.
 * - Floating-point numbers (with `.` or `e`/`E`) and safe integers within
 *   `[Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]` remain JSON numbers.
 * - Pure integer literals outside the IEEE-754 safe integer range (`|n| > 9007199254740991`)
 *   are converted into decimal JSON strings before `JSON.parse`.
 */

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER); // 9007199254740991n
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER); // -9007199254740991n

function isDigitCode(code: number): boolean {
  return code >= 48 && code <= 57; // '0'..'9'
}

export function stringifyUnsafeJsonIntegers(rawJson: string): string {
  const len = rawJson.length;
  let i = 0;
  let chunkStart = 0;
  let parts: string[] | null = null;

  while (i < len) {
    const ch = rawJson.charCodeAt(i);

    // String literal: skip verbatim while respecting backslash escapes
    if (ch === 34) {
      // '"'
      i += 1;
      while (i < len) {
        const sCh = rawJson.charCodeAt(i);
        if (sCh === 92) {
          // '\' — skip the escaped character as well (handles \" and \\ accurately)
          i += 2;
          continue;
        }
        i += 1;
        if (sCh === 34) {
          // closing '"'
          break;
        }
      }
      continue;
    }

    // Number literal: starts with '-' (45) or '0'..'9' (48..57)
    if (ch === 45 || isDigitCode(ch)) {
      const tokenStart = i;
      if (ch === 45) {
        i += 1;
      }

      const intStart = i;
      while (i < len && isDigitCode(rawJson.charCodeAt(i))) {
        i += 1;
      }
      const intEnd = i;
      const intLen = intEnd - intStart;

      let isFloatOrExp = false;

      // Fractional part: '.' followed by digits
      if (i < len && rawJson.charCodeAt(i) === 46) {
        isFloatOrExp = true;
        i += 1;
        while (i < len && isDigitCode(rawJson.charCodeAt(i))) {
          i += 1;
        }
      }

      // Exponent part: 'e' (101) or 'E' (69) followed by optional +/- and digits
      if (i < len) {
        const expCh = rawJson.charCodeAt(i);
        if (expCh === 101 || expCh === 69) {
          isFloatOrExp = true;
          i += 1;
          if (i < len) {
            const signCh = rawJson.charCodeAt(i);
            if (signCh === 43 || signCh === 45) {
              i += 1;
            }
          }
          while (i < len && isDigitCode(rawJson.charCodeAt(i))) {
            i += 1;
          }
        }
      }

      // Only quote valid JSON integer literals (no leading zero on multi-digit ints)
      // whose magnitude exceeds Number.MAX_SAFE_INTEGER (16+ decimal digits).
      if (
        !isFloatOrExp &&
        intLen >= 16 &&
        !(intLen > 1 && rawJson.charCodeAt(intStart) === 48)
      ) {
        const token = rawJson.slice(tokenStart, i);
        const value = BigInt(token);
        if (value > MAX_SAFE_BIGINT || value < MIN_SAFE_BIGINT) {
          if (parts === null) {
            parts = [];
          }
          if (tokenStart > chunkStart) {
            parts.push(rawJson.slice(chunkStart, tokenStart));
          }
          parts.push('"', token, '"');
          chunkStart = i;
        }
      }
      continue;
    }

    i += 1;
  }

  if (parts === null) {
    return rawJson;
  }
  if (chunkStart < len) {
    parts.push(rawJson.slice(chunkStart));
  }
  return parts.join('');
}

export function parseJsonWithSafeInt64(rawJson: string): unknown {
  return JSON.parse(stringifyUnsafeJsonIntegers(rawJson));
}
