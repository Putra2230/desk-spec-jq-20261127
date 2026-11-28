// Evaluator (L02-evaluator): evaluate(node, input, env) yields a program's
// outputs in jq's order, as a generator. A runtime error throws a JqError
// after the outputs before it; a missing evaluator raises the stub error
// "spec-jq: not implemented: <Kind>".

import {
  JqError, typeName, jqCompare, jqEqual, jqStringify, truthy, describeValue,
  errCannotIndex,
} from './values.js';
import { defineNode, nodeOf, operatorOf, builtinOf } from './registry.js';

export function evaluate(node, input, env) {
  const fn = nodeOf(node.kind);
  if (!fn) throw new JqError(`spec-jq: not implemented: ${node.kind}`);
  return fn(node, input, env);
}

// The argument tuples of a call's args (the design's argCombos): the first
// arg's outputs are outermost, the last arg's fastest.
export function* argCombos(args, input, env) {
  if (args.length === 0) {
    yield [];
    return;
  }
  const [first, ...rest] = args;
  for (const v of evaluate(first, input, env)) {
    for (const tail of argCombos(rest, input, env)) {
      yield [v, ...tail];
    }
  }
}

defineNode('Identity', function* (node, input) {
  yield input;
});

defineNode('Literal', function* (node) {
  yield node.value;
});

defineNode('Pipe', function* (node, input, env) {
  for (const v of evaluate(node.left, input, env)) {
    yield* evaluate(node.right, v, env);
  }
});

defineNode('Comma', function* (node, input, env) {
  yield* evaluate(node.left, input, env);
  yield* evaluate(node.right, input, env);
});

export function renderText(input) {
  return jqStringify(input);
}

defineNode('Template', function* (node, input, env) {
  const partLists = [];
  for (const part of node.parts) {
    if (typeof part === 'string') {
      partLists.push([part]);
      continue;
    }
    const outs = [...evaluate(part, input, env)];
    partLists.push(outs.map((o) => renderText(o)));
  }
  const combos = partLists.reduce(
    (acc, list) => acc.flatMap((prefix) => list.map((s) => prefix + s)),
    [''],
  );
  for (const s of combos) yield s;
});

defineNode('Try', function* (node, input, env) {
  try {
    yield* evaluate(node.body, input, env);
  } catch (e) {
    if (e instanceof JqError && node.handler) {
      yield* evaluate(node.handler, e.value, env);
    } else if (e instanceof JqError) {
      return;
    }
    throw e;
  }
});

// --- L06-access evaluators ---

export function indexValue(v, k) {
  if (v === null) return null;
  if (typeof k === 'string') {
    if (typeof v === 'object' && !Array.isArray(v)) {
      return Object.prototype.hasOwnProperty.call(v, k) ? v[k] : null;
    }
    return errCannotIndex(v, describeValue(k));
  }
  if (typeof k === 'number') {
    if (Array.isArray(v)) {
      const i = k < 0 ? v.length + k : k;
      return i >= 0 && i < v.length ? v[i] : null;
    }
    // A string is indexed by a slice, never by a number: "abc" | .[1] errors.
    return errCannotIndex(v, describeValue(k));
  }
  return errCannotIndex(v, describeValue(k));
}

defineNode('Index', function* (node, input, env) {
  // The key is evaluated on the node's input, not on the term's output
  // (.foo[.baz] reads .baz from the input); the key's outputs are outermost
  // and the term's fastest. The key is outside the try, so its own error
  // propagates even under '?'; only the step's own index error is dropped.
  for (const k of evaluate(node.key, input, env)) {
    for (const v of evaluate(node.target, input, env)) {
      try {
        yield indexValue(v, k);
      } catch (e) {
        if (node.optional && e instanceof JqError) return;
        throw e;
      }
    }
  }
});

function clampBound(n, len) {
  if (Number.isNaN(n)) return 0;
  if (n < 0) return Math.max(0, len + n);
  return Math.min(n, len);
}

export function sliceValue(v, from, to) {
  if (v === null) return null;
  if (Array.isArray(v)) {
    const len = v.length;
    const lo = from === null ? 0 : clampBound(from, len);
    const hi = to === null ? len : clampBound(to, len);
    return hi <= lo ? [] : v.slice(lo, hi);
  }
  if (typeof v === 'string') {
    const chars = Array.from(v);
    const len = chars.length;
    const lo = from === null ? 0 : clampBound(from, len);
    const hi = to === null ? len : clampBound(to, len);
    return hi <= lo ? '' : chars.slice(lo, hi).join('');
  }
  return errCannotIndex(v, describeValue(from === null ? 0 : from));
}

defineNode('Slice', function* (node, input, env) {
  // The bounds are evaluated on the node's input (like a key) and bound
  // first: from outermost, then to, then the term fastest. Bound errors are
  // outside the try, so they propagate even under '?'.
  const froms = node.from === null ? [null] : [...evaluate(node.from, input, env)];
  const tos = node.to === null ? [null] : [...evaluate(node.to, input, env)];
  for (const f of froms) {
    for (const t of tos) {
      for (const v of evaluate(node.target, input, env)) {
        try {
          yield sliceValue(v, f, t);
        } catch (e) {
          if (node.optional && e instanceof JqError) return;
          throw e;
        }
      }
    }
  }
});

defineNode('Binary', function* (node, input, env) {
  const op = operatorOf(node.op);
  if (!op) throw new JqError(`spec-jq: not implemented: operator ${node.op}`);
  for (const l of evaluate(node.left, input, env)) {
    for (const r of evaluate(node.right, input, env)) {
      yield op(l, r);
    }
  }
});

defineNode('Call', function* (node, input, env) {
  const def = builtinOf(node.name, node.args.length);
  if (!def) throw new JqError(`spec-jq: not implemented: ${node.name}/${node.args.length}`);
  if (def.gen) {
    for (const args of argCombos(node.args, input, env)) {
      yield* def.gen(input, args, env);
    }
  } else if (def.fn) {
    for (const args of argCombos(node.args, input, env)) {
      yield def.fn(input, args, env);
    }
  } else {
    throw new JqError(`spec-jq: builtin ${node.name}/${node.args.length} has no implementation`);
  }
});
