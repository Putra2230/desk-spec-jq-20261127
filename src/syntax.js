// Syntax registrations: each construct's parse function, held in the file of
// the leaf that owns the construct (the parser core never imports one). This
// file holds the G01 basics ('.', number, string, '('), the call prefix
// (L12-call's ident), the '?' postfix (L15-try's Try) and L06-access's
// postfixes (field, dotstring, '[', '[]').

import { tokenize } from './lexer.js';
import { defineSyntax, builtinOf } from './registry.js';
import { NUMBER_TEXT } from './parser.js';

// A string token's parts: literals stay strings, interpolations become nodes.
// Shared export (L04-basics): the formats leaf wraps interpolation nodes.
export function parseTemplate(p, token, wrap) {
  const parts = token.parts.map((part) => {
    if (part.t === 'lit') return part.s;
    const node = p.parseTokens(tokenize(part.src));
    return wrap ? wrap(node) : node;
  });
  return { kind: 'Template', parts };
}

function stringNode(p, token) {
  if (token.parts.every((part) => part.t === 'lit')) {
    return { kind: 'Literal', value: token.parts.map((part) => part.s).join('') };
  }
  return parseTemplate(p, token, null);
}

function takeOptional(p, node) {
  if (p.accept('?')) node.optional = true;
  return node;
}

// Prefix '.': Identity, and a field when an identifier or keyword follows it
// (.foo is a field, not Identity followed by a bare name).
defineSyntax('prefix', '.', (p) => {
  const n1 = p.peek();
  if (n1.type === 'ident' || n1.type === 'kw') {
    const name = p.next();
    const node = { kind: 'Index', target: { kind: 'Identity' }, key: { kind: 'Literal', value: name.value } };
    return takeOptional(p, node);
  }
  p.bareDot = n1.type === 'str';
  return { kind: 'Identity' };
});

// Prefix number: the design's guard — a number token must carry its text.
defineSyntax('prefix', 'number', (p, tok) => {
  if (typeof tok.text !== 'string' || !NUMBER_TEXT.test(tok.text)) {
    throw new Error('spec-jq: a number token must carry its text');
  }
  return { kind: 'Literal', value: tok.value };
});

defineSyntax('prefix', 'string', (p, tok) => stringNode(p, tok));

defineSyntax('prefix', '(', (p) => {
  const node = p.parseQuery();
  p.expect(')');
  return node;
});

// Prefix '-': unary minus, a term in its own right: -x is 0 - x. Needed for
// negative indices (.[−1]) and bounds; the operand binds at postfix power,
// so -1 + 2 is (-1) + 2 and -a.b is -(a.b).
defineSyntax('prefix', '-', (p) => {
  const operand = p.parseExpr(100);
  return { kind: 'Binary', op: '-', left: { kind: 'Literal', value: 0 }, right: operand };
});

// Prefix identifier: true/false/null literals, else a call. A call must name a
// registered builtin of that arity (or a def in scope); anything else is a
// compile error, raised before any output.
defineSyntax('prefix', 'ident', (p, tok) => {
  if (tok.value === 'true') return { kind: 'Literal', value: true };
  if (tok.value === 'false') return { kind: 'Literal', value: false };
  if (tok.value === 'null') return { kind: 'Literal', value: null };
  const args = [];
  if (p.accept('(')) {
    if (!p.at(')')) {
      args.push(p.parseExpr(0));
      while (p.accept(';')) args.push(p.parseExpr(0));
    }
    p.expect(')');
  }
  const arity = args.length;
  if (builtinOf(tok.value, arity) || p.scope.lookupFunc(tok.value, arity)) {
    return { kind: 'Call', name: tok.value, args };
  }
  p.fail(`unknown function ${tok.value}/${arity}`);
});

// Postfix '?': a Try with no handler (unless an index, slice or [] took it).
defineSyntax('postfix', '?', (p, left) => ({ kind: 'Try', body: left, handler: null }));

// --- L06-access postfixes ---

defineSyntax('postfix', 'field', (p, left, token) => {
  const node = { kind: 'Index', target: left, key: { kind: 'Literal', value: token.value } };
  return takeOptional(p, node);
});

defineSyntax('postfix', 'dotstring', (p, left, token) => {
  const node = { kind: 'Index', target: left, key: stringNode(p, token) };
  return takeOptional(p, node);
});

defineSyntax('postfix', '[', (p, left) => {
  if (p.at(':')) {
    p.next();
    const to = p.at(']') ? null : p.parseExpr(0);
    p.expect(']');
    return takeOptional(p, { kind: 'Slice', target: left, from: null, to });
  }
  const from = p.parseExpr(0);
  if (p.accept(':')) {
    const to = p.at(']') ? null : p.parseExpr(0);
    p.expect(']');
    return takeOptional(p, { kind: 'Slice', target: left, from, to });
  }
  p.expect(']');
  return takeOptional(p, { kind: 'Index', target: left, key: from });
});

// '[]' is L07-iterate's node; this build parses it (the parser must accept
// .[]) but has no evaluator for it yet, so it raises the stub error.
defineSyntax('postfix', '[]', (p, left) => {
  const node = { kind: 'Iterate', target: left };
  return takeOptional(p, node);
});
