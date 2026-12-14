// Docs: docs/modules/ui/api.md
// Argument checks for window.artforge. Each call describes its options in one small table (a Spec): the allowed names, the
// required ones (name ending in '!') and what each value must be. Errors name the call, the option and the value received,
// and suggest the allowed name nearest to a misspelt one. No library: a few plain functions.

/**
 * What a value must be: 'num' a finite number, 'pos' a finite number > 0, 'nonneg' >= 0, 'intN' a whole number >= N,
 * 'bool', 'str', 'pt' a point {x, y}, 'pts' at least two points ({x, y} or [x, y]), 'ids' an id or a non-empty array of ids
 * (given but undefined, null or [] is refused with its own message: an empty reference never means "all the vectors"),
 * 'obj' any object, 'any' anything; or the list of the allowed strings.
 */
export type Rule = 'num' | 'pos' | 'nonneg' | `int${number}` | 'bool' | 'str' | 'pt' | 'pts' | 'ids' | 'obj' | 'any' | readonly string[]
/** Option name (with '!' when required) → rule; the order is the order shown in messages. */
export type Spec = Record<string, Rule>

export const fail = (m: string): never => { throw new Error('artforge: ' + m) }
/** How a call is named in messages: `circle()`; a label that is not a bare name (`toolpath() "tool"`) stays as it is. */
const call = (fn: string) => (/^\w+$/.test(fn) ? fn + '()' : fn)

/** A value as it appears in a message: strings quoted, numbers as written (NaN, Infinity), objects as JSON. */
export function show(v: unknown): string {
  if (typeof v === 'number' || v === undefined || typeof v === 'function') return String(v)
  try { return JSON.stringify(v) ?? String(v) } catch { return String(v) }
}

/** Edit distance (insertions, deletions, substitutions, swaps of two neighbours), for the "did you mean" hints. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)))
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1)
  }
  return d[a.length]![b.length]!
}

/**
 * The allowed name an unknown one was most likely meant to be, or undefined when none is an obvious slip: at most one
 * edit away (two for names longer than 4 letters), case ignored, or one name the start of the other ("radius" → "r").
 */
export function nearest(got: string, names: readonly string[]): string | undefined {
  const g = got.toLowerCase()
  let best: string | undefined, bd = Infinity
  for (const n of names) { const d = distance(g, n.toLowerCase()); if (d < bd) { bd = d; best = n } }
  if (best !== undefined && bd <= (g.length <= 4 ? 1 : 2)) return best
  return names.find(n => { const l = n.toLowerCase(); return g.startsWith(l) || (g.length >= 2 && l.startsWith(g)) })
}

const hint = (got: unknown, names: readonly string[]) => {
  const n = typeof got === 'string' ? nearest(got, names) : undefined
  return n ? ` Did you mean "${n}"?` : ''
}
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isPt = (v: unknown) => !!v && typeof v === 'object' && isNum((v as { x: unknown }).x) && isNum((v as { y: unknown }).y)
const isPtLike = (v: unknown) => isPt(v) || (Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]))

/** Why `v` does not follow `rule` ("a number > 0"), or '' when it does. */
function wrong(v: unknown, rule: Rule): string {
  if (typeof rule !== 'string') return typeof v === 'string' && rule.includes(v) ? '' : `one of ${rule.join(', ')}`
  if (rule.startsWith('int')) { const min = +rule.slice(3); return Number.isInteger(v) && (v as number) >= min ? '' : `a whole number >= ${min}` }
  switch (rule) {
    case 'num': return isNum(v) ? '' : 'a finite number'
    case 'pos': return isNum(v) && v > 0 ? '' : 'a number > 0'
    case 'nonneg': return isNum(v) && v >= 0 ? '' : 'a number >= 0'
    case 'bool': return typeof v === 'boolean' ? '' : 'true or false'
    case 'str': return typeof v === 'string' ? '' : 'a string'
    case 'pt': return isPt(v) ? '' : 'a point {x, y} of finite numbers'
    case 'pts': return Array.isArray(v) && v.length >= 2 && v.every(isPtLike) ? '' : 'an array of at least 2 points, {x, y} or [x, y], of finite numbers'
    case 'ids': return Number.isInteger(v) || (Array.isArray(v) && v.every(Number.isInteger)) ? '' : 'an id or an array of ids'
    case 'obj': return v !== null && typeof v === 'object' && !Array.isArray(v) ? '' : 'an object'
    default: return ''
  }
}

/** Check one argument of `fn()`; throws `fn(): "name" must be …, got …`. */
export function arg(fn: string, name: string, v: unknown, rule: Rule): void {
  if (rule === 'ids' && (v == null || (Array.isArray(v) && !v.length))) {
    fail(`${call(fn)}: "${name}" was passed but is ${v === undefined ? 'undefined' : v === null ? 'null' : 'an empty array'}: give the ids of the vectors to use, e.g. ${name === 'shapes' ? 'shapes: [id1, id2]' : '[id1, id2]'} (an empty reference never means all the vectors).`)
  }
  const why = wrong(v, rule)
  if (why) fail(`${call(fn)}: "${name}" must be ${why}, got ${show(v)}.${typeof rule === 'string' ? '' : hint(v, rule)}`)
}

/** `got` must be one of `names` (the value of option `name` of `fn()`); the message lists them and suggests the nearest. */
export function oneOf(fn: string, name: string, got: unknown, names: readonly string[]): never {
  return fail(`${call(fn)}: unknown ${name} ${show(got)}; valid: ${names.join(', ')}.${hint(got, names)}`)
}

/**
 * Refuse an options object given to a call that takes its arguments directly: `polyline({ pts })` → "polyline() takes an
 * array of points, e.g. polyline([[0,0],[10,0]]), not an options object". `what` and `eg` describe the arguments.
 */
export function direct(fn: string, v: unknown, what: string, eg: string): void {
  if (v !== null && typeof v === 'object' && !Array.isArray(v)) fail(`${call(fn)} takes ${what}, e.g. ${eg}, not an options object.`)
}

/**
 * Check the options object `o` of `fn()` against `spec`: no unknown names (with a "did you mean"), every required one
 * present, every value following its rule. Absent or undefined options are skipped. Returns `o`, typed.
 */
export function check<T>(fn: string, o: unknown, spec: Spec): T {
  if (o === null || typeof o !== 'object' || Array.isArray(o)) fail(`${call(fn)} takes an options object, got ${show(o)}.`)
  const names = Object.keys(spec).map(k => k.replace(/!$/, ''))
  for (const k of Object.keys(o as object)) {
    if (!names.includes(k)) fail(`unknown option "${k}" for ${call(fn)}; valid: ${names.join(', ')}.${hint(k, names)}`)
  }
  for (const [key, rule] of Object.entries(spec)) {
    const k = key.replace(/!$/, ''), v = (o as Record<string, unknown>)[k]
    // absent: required or skipped; present but undefined: skipped too, except ids (an id variable left undefined must not pass)
    if (!(k in (o as object)) || (v === undefined && rule !== 'ids')) { if (key.endsWith('!')) fail(`missing required option "${k}" for ${call(fn)}.`); continue }
    arg(fn, k, v, rule)
  }
  return o as T
}
