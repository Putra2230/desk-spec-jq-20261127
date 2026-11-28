# L06-access — `.foo`, `."foo"`, `.[e]`, slices, each optional with `?`

Weight 5, layer eval, parents: L04-basics (landed in G01-pipeline).

## What it is

Indexing and slicing, jq-1.8.2's way:

- `.foo`, `.foo_bar`, `."foo"` — an object key. A missing key is `null`.
- `.[e]` — the key is any expression, run on the input before the term, so
  the key's outputs are outermost and the term's fastest (`.foo[.baz]`).
- Slices `.[a:b]` on arrays, strings (by code point) and null; either end
  may be open, bounds may be negative. The bounds are evaluated on the
  input, from outermost, then to, then the term fastest.
- `null` indexed or sliced by anything is `null`. An out-of-range index is
  `null`. A negative index counts from the end.
- A string is sliced, never indexed: `"abc" | .[1]` errors, while
  `"abc" | .[1:2]` is `"b"`.
- A `?` straight after the step (`.foo?`, `.[e]?`, `.[a:b]?`) drops only
  that step's own error; an error of the term before it, or of the key or
  bounds, still propagates.

## Error messages (to the letter)

- `Cannot index number with string ("foo")`
- `Cannot index array with string ("foo")`
- `Cannot index object with number (0)`
- `Cannot index boolean with number (0)`

## Files

- `src/eval.js` — the `Index` and `Slice` evaluators, `indexValue`,
  `sliceValue`, and the `field`, `[`, `dotstring` postfix registrations.
  (The parser core that reads them is `src/parser.js`; the shared value
  helpers are `src/values.js`.)
- `test/L06-access.test.js` — the 7 public examples plus edge cases.
- This note.

## Check

```sh
node --test test/L06-access.test.js
```
