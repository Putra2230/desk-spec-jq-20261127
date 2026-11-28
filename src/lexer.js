// Lexer for the jq filter language (subset covering the core jq surface).
// Produces tokens; string literals carry interpolation parts so the parser
// can recursively parse \(...) segments as filters.

import { JqError } from './values.js';

export const KEYWORDS = new Set([
  'as', 'def', 'if', 'then', 'elif', 'else', 'end', 'try', 'catch',
  'reduce', 'foreach', 'import', 'include', 'module', 'label', 'and', 'or',
  '__loc__',
]);

const MULTI_OPS = ['?//', '//=', '|=', '+=', '-=', '*=', '/=', '%=', '==', '!=', '<=', '>=', '//', '..'];
const SINGLE_OPS = new Set(['|', ',', ':', ';', '+', '-', '*', '/', '%', '=', '<', '>', '?', '.', '(', ')', '[', ']', '{', '}']);

export function tokenize(src) {
  const tokens = [];
  let i = 0;
  const n = src.length;

  function err(msg) {
    throw new JqError(`Syntax error: ${msg} at offset ${i} in ${JSON.stringify(src.slice(Math.max(0, i - 20), i + 20))}`);
  }

  while (i < n) {
    const c = src[i];
    // Whitespace and comments.
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') { i++; continue; }
    if (c === '#') { while (i < n && src[i] !== '\n') i++; continue; }

    // Numbers: 123, 1.5, 1e-3. A leading '.' followed by a digit is a number (.5).
    if ((c >= '0' && c <= '9') || (c === '.' && i + 1 < n && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      const start = i;
      if (c === '.') { i++; } // consume the leading dot of .5
      while (i < n && src[i] >= '0' && src[i] <= '9') i++;
      if (i < n && src[i] === '.') {
        i++;
        while (i < n && src[i] >= '0' && src[i] <= '9') i++;
      }
      if (i < n && (src[i] === 'e' || src[i] === 'E')) {
        let j = i + 1;
        if (src[j] === '+' || src[j] === '-') j++;
        if (j < n && src[j] >= '0' && src[j] <= '9') {
          i = j;
          while (i < n && src[i] >= '0' && src[i] <= '9') i++;
        }
      }
      const text = src.slice(start, i);
      tokens.push({ type: 'num', value: Number(text), text });
      continue;
    }

    // Format strings: @"..." — @ followed by a format name.
    if (c === '@') {
      const m = /^@([A-Za-z_][A-Za-z0-9_]*)/.exec(src.slice(i));
      if (!m) err('bad format specifier after @');
      const fmt = m[1];
      const valid = ['text', 'json', 'html', 'uri', 'csv', 'tsv', 'sh', 'base64', 'base64d'];
      if (!valid.includes(fmt)) err(`unknown format @${fmt}`);
      i += m[0].length;
      tokens.push({ type: 'format', value: fmt });
      continue;
    }

    // Strings with interpolation.
    if (c === '"') {
      i++;
      const parts = [];
      let lit = '';
      const flush = () => { if (lit.length) { parts.push({ t: 'lit', s: lit }); lit = ''; } };
      let closed = false;
      while (i < n) {
        const ch = src[i];
        if (ch === '"') { i++; closed = true; break; }
        if (ch === '\\') {
          const e = src[i + 1];
          if (e === undefined) err('unterminated string');
          if (e === '(') {
            // Interpolation \(...) — find the matching close paren.
            flush();
            let depth = 1;
            let j = i + 2;
            while (j < n && depth > 0) {
              if (src[j] === '(') depth++;
              else if (src[j] === ')') depth--;
              else if (src[j] === '"') {
                // skip over a nested string literal
                j++;
                while (j < n && src[j] !== '"') { if (src[j] === '\\') j++; j++; }
              }
              j++;
            }
            if (depth !== 0) err('unterminated interpolation');
            parts.push({ t: 'interp', src: src.slice(i + 2, j - 1) });
            i = j;
            continue;
          }
          const simple = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f' };
          if (e in simple) { lit += simple[e]; i += 2; continue; }
          if (e === 'u') {
            const hex = src.slice(i + 2, i + 6);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) err('bad \\u escape');
            lit += String.fromCodePoint(parseInt(hex, 16));
            i += 6;
            continue;
          }
          err(`bad escape \\${e}`);
        }
        lit += ch;
        i++;
      }
      if (!closed) err('unterminated string');
      flush();
      tokens.push({ type: 'str', parts });
      continue;
    }

    // Variables: $name, $__loc__, $ENV, $__progname
    if (c === '$') {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)/.exec(src.slice(i));
      if (!m) err('bad variable name after $');
      i += m[0].length;
      tokens.push({ type: 'var', value: m[1] });
      continue;
    }

    // Identifiers and keywords.
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_') {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      i += m[0].length;
      const word = m[0];
      if (KEYWORDS.has(word)) tokens.push({ type: 'kw', value: word });
      else tokens.push({ type: 'ident', value: word });
      continue;
    }

    // Multi-char operators first (longest match).
    let matched = false;
    for (const op of MULTI_OPS) {
      if (src.startsWith(op, i)) {
        // '..' must not swallow the '.' of a number like '..5'? jq has no such
        // form; but avoid '..' when followed by a digit after a '.'-number start.
        tokens.push({ type: 'op', value: op });
        i += op.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    if (SINGLE_OPS.has(c)) {
      tokens.push({ type: 'op', value: c });
      i++;
      continue;
    }

    err(`unexpected character ${JSON.stringify(c)}`);
  }
  tokens.push({ type: 'eof', value: '' });
  return tokens;
}
