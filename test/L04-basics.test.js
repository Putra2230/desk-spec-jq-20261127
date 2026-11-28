// L04-basics tests: literals, '.', '|', ',', parentheses, string
// interpolation, plus the public API's iterator and error behaviour.
// Run: node --test test/L04-basics.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import { jq, JqCompileError } from '../src/index.js';

const out = (filter, input) => [...jq(filter, input)];

test('L04 ex1: number literal', () => {
  assert.deepEqual(out('1', null), [1]);
});

test('L04 ex2: string escapes', () => {
  assert.deepEqual(out('"Aa\\r\\n\\t\\b\\f\\u03bc"', null), ['Aa\r\n\t\b\fμ']);
});

test('L04 ex3: identity', () => {
  assert.deepEqual(out('.', 'Aa\r\n\t\b\fμ'), ['Aa\r\n\t\b\fμ']);
});

test('L04 ex5: comma yields all of the left, then all of the right', () => {
  assert.deepEqual(out('1,1', []), [1, 1]);
});

test('L04 ex6: comma with identity', () => {
  assert.deepEqual(out('1,.', []), [1, []]);
});

test('L04 ex7: a stray } is a compile error', () => {
  assert.throws(() => out('}', null), (e) => e instanceof JqCompileError);
});

test('an empty program is a compile error', () => {
  assert.throws(() => out('', null), (e) => e instanceof JqCompileError);
  assert.throws(() => out('  # only a comment\n', null), (e) => e instanceof JqCompileError);
});

test('pipe runs the right side on each output of the left', () => {
  assert.deepEqual(out('(1,2) | .', null), [1, 2]);
  assert.deepEqual(out('1 | .', null), [1]);
});

test('string interpolation multiplies out in jq order', () => {
  assert.deepEqual(out('"\\(1,2)\\(3,4)"', null), ['13', '14', '23', '24']);
  assert.deepEqual(out('"a\\(.b)c"', { b: 3 }), ['a3c']);
  assert.deepEqual(out('"\\(1+2)"', null), ['3']);
});

test('arithmetic and comparison operators', () => {
  assert.deepEqual(out('1 + 2', null), [3]);
  assert.deepEqual(out('"a" + "b"', null), ['ab']);
  assert.deepEqual(out('length', [1, 2]), [2]);
  assert.deepEqual(out('1 == 1', null), [true]);
  assert.deepEqual(out('1 < 2', null), [true]);
  assert.deepEqual(out('null + 5', null), [5]);
  assert.deepEqual(out('"ab" * -1', null), [null]);
  assert.deepEqual(out('"ab" * 2.5', null), ['abab']);
  assert.deepEqual(out('"ab" * 3', null), ['ababab']);
});

test('calls resolve against the builtin registry', () => {
  assert.deepEqual(out('empty', null), []);
  assert.deepEqual(out('false | not', null), [true]);
  assert.deepEqual(out('type', 1), ['number']);
  assert.throws(() => out('nosuchbuiltin', null), (e) => e instanceof JqCompileError);
});

test('a runtime error throws after the outputs before it', () => {
  const it = jq('1, (1/0)', null);
  assert.equal(it.next().value, 1);
  assert.throws(
    () => it.next(),
    (e) => e.name === 'JqError'
      && e.value === 'number (1) and number (0) cannot be divided because the divisor is zero',
  );
});

test('try with no handler swallows the error', () => {
  assert.deepEqual(out('(1/0)?', null), []);
  assert.deepEqual(out('1, (1/0)?', null), [1]);
});
