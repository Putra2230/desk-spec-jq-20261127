// Binary operators: the arithmetic and comparison jq's expression keys and
// bounds need. Each operator is its leaf's (additive, multiplicative,
// compare); they live here together because the core builds Binary nodes
// through the one operator table. Messages are jq-1.8.2's, to the letter.

import { JqError, jqCompare, jqEqual, describeValue } from './values.js';
import { defineOperator } from './registry.js';

function typeError2(a, b, what) {
  throw new JqError(`${describeValue(a)} and ${describeValue(b)} ${what}`);
}

function mergeObjects(a, b) {
  const out = Object.create(null);
  for (const k of Object.keys(a)) out[k] = a[k];
  for (const k of Object.keys(b)) out[k] = b[k];
  return out;
}

function deepMerge(a, b) {
  if (typeof a !== 'object' || a === null || Array.isArray(a)) return b;
  if (typeof b !== 'object' || b === null || Array.isArray(b)) return b;
  const out = Object.create(null);
  for (const k of Object.keys(a)) out[k] = a[k];
  for (const k of Object.keys(b)) {
    out[k] = Object.prototype.hasOwnProperty.call(a, k) ? deepMerge(a[k], b[k]) : b[k];
  }
  return out;
}

defineOperator('+', (a, b) => {
  if (a === null) return b;
  if (b === null) return a;
  if (typeof a === 'number' && typeof b === 'number') return a + b;
  if (typeof a === 'string' && typeof b === 'string') return a + b;
  if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
  if (typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    return mergeObjects(a, b);
  }
  typeError2(a, b, 'cannot be added');
  return null;
});

defineOperator('-', (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (Array.isArray(a) && Array.isArray(b)) {
    const out = [...a];
    for (const x of b) {
      const i = out.findIndex((y) => jqEqual(x, y));
      if (i >= 0) out.splice(i, 1);
    }
    return out;
  }
  typeError2(a, b, 'cannot be subtracted');
  return null;
});

function stringRepeat(s, n) {
  // jq: "ab" * -1 is null (not an error), "ab" * 2.5 floors to "abab".
  // String.prototype.repeat throws a RangeError on a negative count, which
  // is not a JqError and would escape as a crash, so the negative case is
  // handled here; repeat itself floors a fractional count.
  if (n < 0) return null;
  return s.repeat(n);
}

defineOperator('*', (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') return a * b;
  if (typeof a === 'string' && typeof b === 'number') return stringRepeat(a, b);
  if (typeof a === 'number' && typeof b === 'string') return stringRepeat(b, a);
  if (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null
    && !Array.isArray(a) && !Array.isArray(b)) return deepMerge(a, b);
  typeError2(a, b, 'cannot be multiplied');
  return null;
});

defineOperator('/', (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') {
    if (b === 0) typeError2(a, b, 'cannot be divided because the divisor is zero');
    return a / b;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    if (b === '') return Array.from(a);
    return a.split(b);
  }
  typeError2(a, b, 'cannot be divided');
  return null;
});

defineOperator('%', (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') {
    if (b === 0) typeError2(a, b, 'cannot be modulo because the divisor is zero');
    return a % b;
  }
  typeError2(a, b, 'cannot be modulo');
  return null;
});

defineOperator('==', (a, b) => jqEqual(a, b));
defineOperator('!=', (a, b) => !jqEqual(a, b));
defineOperator('<', (a, b) => jqCompare(a, b) < 0);
defineOperator('<=', (a, b) => jqCompare(a, b) <= 0);
defineOperator('>', (a, b) => jqCompare(a, b) > 0);
defineOperator('>=', (a, b) => jqCompare(a, b) >= 0);
