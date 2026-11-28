// Values: jq type system, total ordering, equality, cloning, number printing.
// Plain JavaScript, no dependencies. Mirrors jq 1.8.2 semantics where it matters
// for the core subset (null < false < true < number < string < array < object).

export class JqError extends Error {
  constructor(message, value) {
    super(message);
    this.name = 'JqError';
    // value: the error payload (string for runtime errors, anything for error(x))
    this.value = value === undefined ? message : value;
  }
}

export function typeName(v) {
  if (v === null) return 'null';
  if (typeof v === 'boolean') return 'boolean';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'string') return 'string';
  if (Array.isArray(v)) return 'array';
  return 'object';
}

const TYPE_RANK = { null: 0, boolean: 1, number: 2, string: 3, array: 4, object: 5 };

// jq total order. Returns negative / 0 / positive.
export function jqCompare(a, b) {
  const ta = typeName(a);
  const tb = typeName(b);
  if (ta === 'boolean' && tb === 'boolean') {
    // false < true, but both share rank 1: compare within the type.
    if (a === b) return 0;
    return a === false ? -1 : 1;
  }
  const ra = TYPE_RANK[ta];
  const rb = TYPE_RANK[tb];
  if (ra !== rb) return ra < rb ? -1 : 1;
  switch (ta) {
    case 'null': return 0;
    case 'number': {
      if (a === b) return 0;
      if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) ? 1 : -1;
      return a < b ? -1 : 1;
    }
    case 'string': {
      if (a === b) return 0;
      return a < b ? -1 : 1;
    }
    case 'array': {
      const n = Math.min(a.length, b.length);
      for (let i = 0; i < n; i++) {
        const c = jqCompare(a[i], b[i]);
        if (c !== 0) return c;
      }
      if (a.length === b.length) return 0;
      return a.length < b.length ? -1 : 1;
    }
    case 'object': {
      const ka = Object.keys(a).sort();
      const kb = Object.keys(b).sort();
      const n = Math.min(ka.length, kb.length);
      for (let i = 0; i < n; i++) {
        if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
        const c = jqCompare(a[ka[i]], b[kb[i]]);
        if (c !== 0) return c;
      }
      if (ka.length === kb.length) return 0;
      return ka.length < kb.length ? -1 : 1;
    }
    default: return 0;
  }
}

export function jqEqual(a, b) {
  return jqCompare(a, b) === 0;
}

export function clone(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(clone);
  const out = {};
  for (const k of Object.keys(v)) out[k] = clone(v[k]);
  return out;
}

// jq's number printing: integers plain, floats shortest repr, exponents with
// at least two digits (1e-07, 1e+21), -0 stays -0.
export function jqNumberString(n) {
  if (Number.isNaN(n)) return 'null'; // jq has no NaN in JSON output
  if (!Number.isFinite(n)) return n > 0 ? 'null' : 'null';
  if (Object.is(n, -0)) return '-0';
  let s = String(n);
  const m = /^([+-]?\d(?:\.\d+)?)[eE]([+-]?)(\d+)$/.exec(s);
  if (m) {
    const exp = m[2] === '-' ? '-' + m[3].padStart(2, '0') : '+' + m[3].padStart(2, '0');
    s = `${m[1]}e${exp}`;
  }
  return s;
}

// Compact JSON exactly the way jq prints one output value per line.
export function jqStringify(v) {
  if (v === null) return 'null';
  if (typeof v === 'number') return jqNumberString(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(jqStringify).join(',')}]`;
  const parts = [];
  for (const k of Object.keys(v)) parts.push(`${JSON.stringify(k)}:${jqStringify(v[k])}`);
  return `{${parts.join(',')}}`;
}

// jq truthiness for if/select/and: only false and null are false.
export function truthy(v) {
  return v !== false && v !== null;
}

export function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// Human-readable type name used in jq error messages, e.g. number (1).
export function describeValue(v) {
  const t = typeName(v);
  if (t === 'string') return `string (${JSON.stringify(v)})`;
  if (t === 'number') return `number (${jqNumberString(v)})`;
  if (t === 'boolean') return `boolean (${v})`;
  if (t === 'null') return 'null';
  if (t === 'array') return `array (${jqStringify(v)})`;
  return `object (${jqStringify(v)})`;
}

export function errCannotIndex(value, keyDesc) {
  throw new JqError(`Cannot index ${typeName(value)} with ${keyDesc}`);
}

export function errCannotIterate(value) {
  throw new JqError(`Cannot iterate over ${describeValue(value)}`);
}
