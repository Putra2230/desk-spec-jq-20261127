// Registry: the tables that make the design table-driven (DESIGN.md "The registry").
// One instance per process: every leaf module registers into these tables as it
// loads, and a key defined twice throws at load. Core layer: parser, eval and
// builtins all import this, never each other, so no layer is crossed.

const TABLES = {
  prefix: new Map(),
  infix: new Map(),
  postfix: new Map(),
  statement: new Map(),
  pattern: new Map(),
  node: new Map(),
  paths: new Map(),
  match: new Map(),
  operator: new Map(),
  builtin: new Map(),
  format: new Map(),
};

function define(table, key, entry) {
  const t = TABLES[table];
  if (t.has(key)) throw new Error(`spec-jq: ${table} ${JSON.stringify(key)} defined twice`);
  t.set(key, entry);
}

function lookup(table, key) {
  return TABLES[table].get(key) ?? null;
}

export function defineSyntax(table, key, parse) {
  define(table, key, parse);
}

export function syntaxOf(table, key) {
  return lookup(table, key);
}

export function defineNode(kind, evaluate) {
  define('node', kind, evaluate);
}

export function nodeOf(kind) {
  return lookup('node', kind);
}

export function defineOperator(op, fn) {
  define('operator', op, fn);
}

export function operatorOf(op) {
  return lookup('operator', op);
}

export function defineBuiltin(definition) {
  define('builtin', `${definition.name}/${definition.arity}`, definition);
}

export function builtinOf(name, arity) {
  return lookup('builtin', `${name}/${arity}`);
}

export function builtinKeys() {
  return [...TABLES.builtin.keys()];
}

export function defineFormat(name, fn) {
  define('format', name, fn);
}

export function formatOf(name) {
  return lookup('format', name);
}

export function keysOf(table) {
  return [...TABLES[table].keys()];
}
