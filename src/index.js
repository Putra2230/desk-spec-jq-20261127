// Public API (L01-api): jq(filter, input) compiles the filter, then runs it.
// It returns an iterator of the program's outputs, in jq's order. A runtime
// error throws a JqError after the outputs that came before it; a program jq
// refuses to compile throws a JqCompileError at the call. Importing builtins
// first registers every builtin before the first filter is parsed.

// Import order matters: builtins register before parsing, syntax registers
// its parse functions, operators register their table, the evaluator
// registers its nodes.
import './builtins.js';
import './syntax.js';
import './operators.js';
import './parser.js';
import './eval.js';
import { parseFilter, JqCompileError } from './parser.js';
import { evaluate } from './eval.js';

export { JqCompileError };

// The input import: objects copied onto null prototypes, so no key ever
// reaches Object.prototype (DESIGN.md "Values").
export function fromJS(value) {
  if (Array.isArray(value)) return value.map(fromJS);
  if (value !== null && typeof value === 'object') {
    const out = Object.create(null);
    for (const k of Object.keys(value)) out[k] = fromJS(value[k]);
    return out;
  }
  return value;
}

export function compile(filter) {
  return parseFilter(filter);
}

export function jq(filter, input) {
  const ast = compile(filter);
  const root = fromJS(input);
  const env = { vars: new Map(), funcs: new Map() };
  return (function* () {
    yield* evaluate(ast, root, env);
  })();
}
