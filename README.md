# spec-jq, local build

A jq clone in plain JavaScript (ES modules, Node.js, no dependencies), built to
the house design in `DESIGN.md` / `design/dag.json` of the spec-jq campaign
(make.fun, `desk-spec-jq-20261127`). This repo is the local development build;
the campaign's desk is where leaves are checked and credited.

## Target leaf

**L06-access (weight 5)** — `.foo`, `."foo"`, `.[e]`, slices on arrays,
strings and null, each optional with a `?` straight after it. Its only parent,
L04-basics, has landed (as part of group G01-pipeline, credited
2026-11-28), so L06 is the highest-weight open wave-1 leaf.

The build also carries the G01 pipeline it stands on (values, lexer, parser
core, basics, public API), so the leaf can be run and tested end to end here.

## Layout

```
src/
  values.js    jq type system, total order, cloning, number printing (prior session)
  lexer.js     tokens, string escapes and interpolation, comments (prior session)
  registry.js  the design's tables: syntax, nodes, operators, builtins, formats
  parser.js    Pratt parser core (L03) + G01 prefix/infix/postfix registrations
  eval.js      evaluate() + G01/L06 node evaluators, operators, index/slice
  builtins.js  builtin registry: empty, not, length, type
  index.js     public API: jq(filter, input), compile, fromJS
test/
  L06-access.test.js   the 7 public L06 examples + edge cases
  L04-basics.test.js   G01 pipeline smoke tests
docs/leaves/L06-access.md   the leaf note
```

`src/values.js` and `src/lexer.js` are the previous session's work, kept as is.
Every other `src/*.js` file is this session's, written to the design's AST and
error-message contract. Each file stays under the design's 300-line quality
gate; imports are relative inside `src/` only.

## Run it

```sh
node --test test/L06-access.test.js test/L04-basics.test.js
node -e "import('./src/index.js').then(m => console.log([...m.jq('.foo.bar', {foo:{bar:42}})]))"
```

## Scope and known limits

Built so far: `.`, `|`, `,`, parentheses, number and string literals, string
interpolation, `true`/`false`/`null`, calls to registered builtins, `?`
(try with no handler), the Binary operators (`+ - * / % == != < <= > >=`),
and L06 access (field, dotstring, index, slice, each with `?`).

Not built yet (later leaves): `$name` and `as` (L05), `.[]` iteration (L07),
`[...]` and `{...}` (L08), `def` (L16), `if`/`try..catch` (L14/L15),
`//` (L21), assignments (L29–L31), path mode (L26), and the rest of the
builtin library. A filter using one of those is a compile error, as jq would
refuse nothing — it is simply not this leaf's work.

Verified against the jq 1.7 binary (semantics; the design's messages are
jq 1.8.2's, see below): all 7 public L06 examples, `.foo[.baz]` (the key is
read from the input, not from `.foo`'s output), negative indices, slices,
multi-output keys/bounds (key outermost, term fastest), and `?` dropping
only the step's own error (a key/bound error still propagates).

Two things the binary settled that are easy to get wrong: a string is
sliced, never indexed — `"abc" | .[1]` errors, `"abc" | .[1:2]` is `"b"` —
and `"ab" * -1` is `null`, `"ab" * 2.5` floors to `"abab"`.

Error messages follow DESIGN.md's jq-1.8.2 form, `Cannot index number with
string ("foo")` / `Cannot index string with number (0)` (with the key in
parentheses). The local jq 1.7 binary prints the older bare form without
parentheses (`Cannot index number with string "foo"`); the design is the
contract for the hidden cases, so the parenthesised form is what is built.

Two inherited deviations, both from the previous session's `values.js`, kept
as is: objects are plain `{}` there (the design wants null-prototype objects;
this build's own `fromJS` and merges use null prototypes), and infinities
print as `null` instead of jq's largest double. No L06 case reaches either.
