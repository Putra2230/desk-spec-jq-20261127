// Builtins (DESIGN.md "Builtins"): registered with defineBuiltin, exactly one
// of fn / gen / params+body. This build registers the call leaf's own two
// (empty, not) plus the two value builtins the local tests lean on (length,
// type — L18-type-length's, kept here as scaffolding until that leaf lands).
// A builtin that is a path expression must work in path mode; none of these
// is one, so the identity rule covers them.

import { JqError, typeName, truthy, describeValue } from './values.js';
import { defineBuiltin } from './registry.js';

// gen: yields nothing, once, without evaluating any argument.
defineBuiltin({
  name: 'empty',
  arity: 0,
  gen: function* () {},
});

// fn: called once for each argCombos tuple of the argument values.
defineBuiltin({
  name: 'not',
  arity: 0,
  fn: (input) => !truthy(input),
});

defineBuiltin({
  name: 'length',
  arity: 0,
  fn: (input) => {
    if (input === null) return 0;
    if (typeof input === 'number') return Math.abs(input);
    if (typeof input === 'string') return Array.from(input).length;
    if (Array.isArray(input)) return input.length;
    if (typeof input === 'object') return Object.keys(input).length;
    throw new JqError(`${describeValue(input)} has no length`);
  },
});

defineBuiltin({
  name: 'type',
  arity: 0,
  fn: (input) => typeName(input),
});
