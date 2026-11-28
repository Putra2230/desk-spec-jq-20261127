// Parser core (L03-parser): a Pratt parser over jq-1.8.2's binding powers.
// The parser holds no construct of its own except the Binary operators; each
// construct's parse function comes from the registry and lives in the file of
// the leaf that owns it (syntax.js here). Token shapes are this repo's
// lexer.js: {type, value, text, parts} with types num, str, var, format,
// ident, kw, op, eof.

import { tokenize } from './lexer.js';
import { syntaxOf } from './registry.js';

export class JqCompileError extends Error {
  constructor(message) {
    super(message);
    this.name = 'JqCompileError';
  }
}

export const NUMBER_TEXT = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$/;

const BINARY_OPERATORS = new Set(['+', '-', '*', '/', '%', '==', '!=', '<', '<=', '>', '>=']);

const BINDING_POWER = {
  '|': 10, ',': 20, '//': 30,
  '=': 40, '|=': 40, '+=': 40, '-=': 40, '*=': 40, '/=': 40, '%=': 40, '//=': 40,
  or: 50, and: 60,
  '==': 70, '!=': 70, '<': 70, '<=': 70, '>': 70, '>=': 70,
  '+': 80, '-': 80, '*': 90, '/': 90, '%': 90,
};

const RIGHT_ASSOC = new Set(['|', '//']);
const POSTFIX_POWER = 100;
const STATEMENT_POWER = 20;

// The key a token's syntax is registered under: the text for op and keyword,
// else the token type (the design's tokenKey, adapted to this lexer).
export function tokenKey(t) {
  if (t.type === 'op' || t.type === 'kw') return t.value;
  if (t.type === 'ident') return 'ident';
  if (t.type === 'num') return 'number';
  if (t.type === 'str') return 'string';
  if (t.type === 'var') return 'binding';
  if (t.type === 'format') return 'format';
  return 'eof';
}

// Compile-time scope (DESIGN.md "Evaluation"): persistent bindings for $vars
// and defs. This build has no defs yet; the scope still resolves calls against
// the builtin registry, so an unknown name is a compile error, not a runtime one.
export class Scope {
  constructor(parent = null) {
    this.parent = parent;
    this.vars = new Set();
    this.funcs = new Map();
  }

  bindVar(name) {
    this.vars.add(name);
  }

  lookupVar(name) {
    let s = this;
    while (s) {
      if (s.vars.has(name)) return true;
      s = s.parent;
    }
    return false;
  }

  bindFunc(name, arity) {
    if (!this.funcs.has(name)) this.funcs.set(name, new Set());
    this.funcs.get(name).add(arity);
  }

  lookupFunc(name, arity) {
    let s = this;
    while (s) {
      if (s.funcs.has(name) && s.funcs.get(name).has(arity)) return true;
      s = s.parent;
    }
    return false;
  }
}

class Parser {
  constructor(tokens, scope) {
    this.tokens = tokens;
    this.pos = 0;
    this.scope = scope;
    // Set by the '.' prefix when a string follows it: the suffix loop then
    // reads the string as a dotstring (."s"), not as a new term.
    this.bareDot = false;
  }

  peek(n = 0) {
    return this.tokens[Math.min(this.pos + n, this.tokens.length - 1)];
  }

  next() {
    const t = this.tokens[this.pos];
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    return t;
  }

  at(key) {
    return tokenKey(this.peek()) === key;
  }

  accept(key) {
    if (this.at(key)) return this.next();
    return null;
  }

  expect(key) {
    const t = this.accept(key);
    if (!t) this.fail(`expected ${key}`);
    return t;
  }

  fail(message) {
    throw new JqCompileError(message);
  }

  withScope(env, fn) {
    const old = this.scope;
    this.scope = env;
    try {
      return fn();
    } finally {
      this.scope = old;
    }
  }

  parseQuery() {
    return this.parseExpr(0);
  }

  parsePostfix() {
    return this.parseExpr(POSTFIX_POWER);
  }

  parseRight(token) {
    const key = tokenKey(token);
    const bp = BINDING_POWER[key];
    return this.parseExpr(RIGHT_ASSOC.has(key) ? bp - 1 : bp);
  }

  parseTokens(tokens) {
    const oldTokens = this.tokens;
    const oldPos = this.pos;
    this.tokens = tokens;
    this.pos = 0;
    try {
      const node = this.parseQuery();
      this.expect('eof');
      return node;
    } finally {
      this.tokens = oldTokens;
      this.pos = oldPos;
    }
  }

  // Which postfix suffix, if any, starts at the current token. A keyword is a
  // field only right after a '.'; a bare identifier is never a suffix.
  suffixKey() {
    const t = this.peek();
    if (t.type === 'str' && this.bareDot) return 'dotstring';
    if (t.type === 'op' && t.value === '.') {
      const n1 = this.peek(1);
      if (n1.type === 'str') return 'dotstring';
      if (n1.type === 'ident' || n1.type === 'kw') return 'field';
      if (n1.type === 'op' && n1.value === '[') return 'bracket';
      return null;
    }
    if (t.type === 'op' && t.value === '[') {
      return this.peek(1).type === 'op' && this.peek(1).value === ']' ? '[]' : '[';
    }
    if (t.type === 'op' && t.value === '?') return '?';
    return null;
  }

  // Consume the tokens a suffix key stands for, handing the postfix function
  // the token it is owed (the design's "already consumed" column).
  nextForSuffix(key) {
    if (key === 'dotstring') {
      if (this.bareDot) return this.next();
      this.next();
      return this.next();
    }
    if (key === 'field' || key === 'bracket') {
      this.next();
      return this.next();
    }
    if (key === '[]') {
      // Both brackets are consumed; the token handed over is the '['.
      this.next();
      const open = this.tokens[this.pos];
      this.next();
      return open;
    }
    return this.next();
  }

  parseExpr(minBp) {
    const tok = this.peek();
    const key = tokenKey(tok);
    // 1. A statement (def, label) reads itself and the whole query after it.
    if ((key === 'def' || key === 'label') && minBp <= STATEMENT_POWER) {
      const fn = syntaxOf('statement', key);
      if (fn) {
        this.next();
        return fn(this, tok);
      }
    }
    // 2. A prefix reads a term.
    const pre = syntaxOf('prefix', key);
    if (!pre) this.fail(`unexpected token ${JSON.stringify(tok.value ?? tok.type)}`);
    this.next();
    let left = pre(this, tok);
    // 3. The suffix loop: postfix suffixes, power 100.
    for (;;) {
      const k = this.suffixKey();
      if (!k) break;
      const post = syntaxOf('postfix', k === 'bracket' ? '[' : k);
      if (!post) break;
      const t = this.nextForSuffix(k);
      left = post(this, left, t);
      this.bareDot = false;
    }
    // 4. The infix loop.
    for (;;) {
      const nk = tokenKey(this.peek());
      const bp = BINDING_POWER[nk];
      if (bp === undefined || bp <= minBp) break;
      const op = this.next();
      if (nk === '|') {
        left = { kind: 'Pipe', left, right: this.parseRight(op) };
        continue;
      }
      if (nk === ',') {
        left = { kind: 'Comma', left, right: this.parseRight(op) };
        continue;
      }
      if (BINARY_OPERATORS.has(nk)) {
        const right = this.parseRight(op);
        left = { kind: 'Binary', op: nk, left, right };
        if (bp === 70) {
          const nk2 = tokenKey(this.peek());
          if (BINDING_POWER[nk2] === 70) this.fail(`operator ${nk2} cannot follow ${nk}`);
        }
        continue;
      }
      const inf = syntaxOf('infix', nk);
      if (!inf) break;
      left = inf(this, left, op);
    }
    return left;
  }
}

export function parseProgram(tokens, scope = new Scope()) {
  const p = new Parser(tokens, scope);
  if (tokenKey(p.peek()) === 'eof') p.fail('Top-level program not given (try ".")');
  const node = p.parseQuery();
  p.expect('eof');
  return node;
}

export function parseFilter(text, scope) {
  return parseProgram(tokenize(text), scope);
}
