// L06-access tests: the 7 public examples (examples/L06-access.json, from
// jq's own tests) plus edge cases for null, missing keys, slices and the
// optional '?' flag. Run: node --test test/L06-access.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const out = (filter, input) => [...jq(filter, input)];

const errValue = (filter, input) => {
  try {
    [...jq(filter, input)];
    return null;
  } catch (e) {
    return e.value;
  }
};

// The 7 public examples.
test('L06 ex1: .foo', () => {
  assert.deepEqual(out('.foo', { foo: 42, bar: 43 }), [42]);
});

test('L06 ex2: .foo | .bar', () => {
  assert.deepEqual(out('.foo | .bar', { foo: { bar: 42 }, bar: 'badvalue' }), [42]);
});

test('L06 ex3: .foo.bar', () => {
  assert.deepEqual(out('.foo.bar', { foo: { bar: 42 }, bar: 'badvalue' }), [42]);
});

test('L06 ex4: .foo_bar', () => {
  assert.deepEqual(out('.foo_bar', { foo_bar: 2 }), [2]);
});

test('L06 ex5: .["foo"].bar', () => {
  assert.deepEqual(out('.["foo"].bar', { foo: { bar: 42 }, bar: 'badvalue' }), [42]);
});

test('L06 ex6: ."foo"."bar"', () => {
  assert.deepEqual(out('."foo"."bar"', { foo: { bar: 20 } }), [20]);
});

test('L06 ex7: .foo[.baz] (key from the input)', () => {
  assert.deepEqual(out('.foo[.baz]', { foo: { bar: 4 }, baz: 'bar' }), [4]);
});

// Null: indexing null by anything is null.
test('null indexed by anything is null', () => {
  assert.deepEqual(out('.foo', null), [null]);
  assert.deepEqual(out('.[0]', null), [null]);
  assert.deepEqual(out('.[0:2]', null), [null]);
  assert.deepEqual(out('.foo?', null), [null]);
});

// Missing keys and out-of-range indices are null.
test('missing key and out-of-range index are null', () => {
  assert.deepEqual(out('.nope', { a: 1 }), [null]);
  assert.deepEqual(out('.[5]', [1, 2]), [null]);
  assert.deepEqual(out('.[-3]', [1, 2]), [null]);
});

// Negative indices count from the end; a string is sliced, never indexed.
test('negative indices and string indexing', () => {
  assert.deepEqual(out('.[-1]', [1, 2, 3]), [3]);
  assert.equal(errValue('.[1]', 'abc'), 'Cannot index string with number (1)');
  assert.equal(errValue('.[-1]', 'abc'), 'Cannot index string with number (-1)');
});

// Slices on arrays and strings, open ends, negative bounds.
test('slices', () => {
  assert.deepEqual(out('.[1:3]', [0, 1, 2, 3]), [[1, 2]]);
  assert.deepEqual(out('.[1:]', [0, 1, 2]), [[1, 2]]);
  assert.deepEqual(out('.[:2]', [0, 1, 2]), [[0, 1]]);
  assert.deepEqual(out('.[:-1]', [0, 1, 2]), [[0, 1]]);
  assert.deepEqual(out('.[2:1]', [0, 1, 2]), [[]]);
  assert.deepEqual(out('.[1:3]', 'abcd'), ['bc']);
});

// Computed keys and bounds use the operators.
test('computed keys and bounds', () => {
  assert.deepEqual(out('.[1+1]', [0, 1, 2, 3]), [2]);
  assert.deepEqual(out('.[0:1+2]', [0, 1, 2, 3]), [[0, 1, 2]]);
});

// The key's and bounds' outputs are outermost, the term's fastest, and both
// are evaluated on the input, not on the term's output.
test('key and bound outputs are outermost, term fastest', () => {
  assert.deepEqual(out('.[(0,1):2]', [10, 20, 30]), [[10, 20], [20]]);
  assert.deepEqual(out('.[0:(1,2)]', [10, 20, 30]), [[10], [10, 20]]);
  assert.deepEqual(
    out('.foo[.bar:.baz]', { foo: [10, 20, 30], bar: 1, baz: 2 }),
    [[20]],
  );
});

// Errors are jq's messages to the letter.
test('index errors', () => {
  assert.equal(errValue('1 | .foo', null), 'Cannot index number with string ("foo")');
  assert.equal(errValue('true | .[0]', null), 'Cannot index boolean with number (0)');
  assert.equal(errValue('.foo', [1]), 'Cannot index array with string ("foo")');
  assert.equal(errValue('.[0]', {}), 'Cannot index object with number (0)');
});

// An optional step drops only its own error.
test('optional ? drops only its own error', () => {
  assert.deepEqual(out('1 | .foo?', null), []);
  assert.deepEqual(out('1 | .[0]?', null), []);
  assert.deepEqual(out('1 | .[0:1]?', null), []);
  assert.equal(errValue('1 | .foo.bar?', null), 'Cannot index number with string ("foo")');
  assert.deepEqual(out('1 | (.foo.bar)?', null), []);
  assert.deepEqual(out('.b?', { a: 1 }), [null]);
});
