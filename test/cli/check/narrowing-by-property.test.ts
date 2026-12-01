import { expect, test } from "bun:test";
import { bunExe, tempDir } from "harness";
import { join } from "node:path";
import { run } from "../../aot/harness/run";

const tsconfig = JSON.stringify({
  compilerOptions: {
    strict: true,
    noEmit: true,
    target: "esnext",
    module: "esnext",
    moduleResolution: "bundler",
    lib: ["esnext"],
    types: [],
  },
});

const source = `type A = { kind: "a"; a: number };
type B = { kind: "b"; b: string };
declare function isAOrB(value: unknown): value is A | B;
class Base {
  base = 0;
}
class Derived extends Base {
  derived = 1;
}

export function unionByDiscriminant(x: A | B) {
  if (x.kind === "a") return x.a;
  return x.b;
}

export function unionByDiscriminantAfterOr(x: A | B, other: boolean) {
  if (other || x.kind === "a") {
    // @ts-expect-error
    return x.a;
  }
  return x.b;
}

export function optionalChain(x: { p?: number } | undefined) {
  if (x?.p !== undefined) return x.p;
  // @ts-expect-error
  return x.p;
}

export function optionalParameter(x?: { p: number }) {
  if (x?.p) return x.p;
  // @ts-expect-error
  return x.p;
}

export function narrowedToUnionFirst(x: unknown) {
  if (!isAOrB(x)) return 0;
  if (x.kind === "a") return x.a;
  return x.b;
}

export function byConstructor(x: Base) {
  if (x.constructor === Derived) {
    const nothing: never = x;
    return nothing;
  }
  return x.base;
}

export function byConstructorKey(x: Base) {
  if (x["constructor"] === Derived) {
    const nothing: never = x;
    return nothing;
  }
  return x.base;
}

export function tupleElements(pair: [A | B, A | B]) {
  if (pair[0].kind === "a") {
    // @ts-expect-error
    pair[1].a;
    return pair[0].a;
  }
  return 0;
}

export function elementsByLiteralKey(cache: (string | number)[], keyed: Record<string, string | number>) {
  if (typeof cache[0] === "string" || typeof cache[1] === "string") {
    // @ts-expect-error
    cache[0].length;
  }
  if (typeof cache[300] === "string" && typeof keyed["k"] === "string") {
    // @ts-expect-error
    cache[301].length;
    // @ts-expect-error
    keyed["j"].length;
    return cache[300].length + keyed["k"].length + keyed.k.length;
  }
  return 0;
}

export function manyReferencesInOneTest(
  a: string | number,
  b: string | number,
  c: string | number,
  d: string | number,
  e: string | number,
  f: string | number,
) {
  if (typeof a === "string" && typeof b === "string" && typeof c === "string" && typeof d === "string" && typeof e === "string") {
    // @ts-expect-error
    f.length;
    return a.length + b.length + c.length + d.length + e.length;
  }
  return 0;
}

export function wholeNameWithoutUnion(x: string) {
  if (x === "a") {
    const literal: "a" = x;
    return literal;
  }
  return x;
}

export function propertyOfNameWithoutUnion(options: { strict?: boolean; name: string }) {
  if (options.strict) {
    const strict: true = options.strict;
    const same: { strict?: boolean; name: string } = options;
    return strict && same.name;
  }
  return options.name;
}

export function neverAfterTestOnObject(x: { p: number }) {
  if (!x) {
    const nothing: never = x;
    return nothing;
  }
  if (x.p > 0 || x.p < 0) return x.p;
  return x.p;
}
`;

test("a test on a property narrows exactly the references TypeScript narrows", async () => {
  using dir = tempDir("check-narrowing-by-property", { "tsconfig.json": tsconfig, "narrowing.ts": source });
  const { stdout, stderr, exitCode } = await run([bunExe(), "check", "./narrowing.ts"], String(dir));
  expect({ output: exitCode ? stdout + stderr : "", exitCode }).toEqual({ output: "", exitCode: 0 });
});

// In a type, the operand of `typeof` is a name: `a.b` is a qualified name and `this` is an identifier. Where TypeScript
// asks what kind of node a reference is, a name is not the expression: no optional chain contains it, it is no constant
// reference, and the walk for it goes on where a function starts.
//
// A line that ends in `//: T` assigns to `never`, and the error has to say that the type is `T`. `// TS…` is another
// error of its line. These are the answers of tsc 6.0.2, 7.0.2 and 7.1.0-beta.
const queries: Record<string, string> = {
  "optional-chains.ts": `type W = { kind: "a"; n: number } | { kind: "b"; s: string };
type Box = { w?: W };
declare class K {
  k: 1;
}
type Q = { n: number | string; f: K | string; o: object; get(): "a" | "b"; 0: "y" | "z" };
type P = { p?: Q };
declare function isNumber(x: unknown): x is number;
declare function assertNumber(x: unknown): asserts x is number;

// A chain that completes tells that the expression box.w is not undefined. It tells nothing about the name in a query,
// which only the comparison of the property narrows.
export function equal(box: Box) {
  if (box.w?.kind === "a") {
    const q: never = null! as typeof box.w; //: { kind: "a"; n: number; } | undefined
    const e: never = box.w; //: { kind: "a"; n: number; }
  } else {
    const q: never = null! as typeof box.w; //: { kind: "b"; s: string; } | undefined
    const e: never = box.w; //: { kind: "b"; s: string; } | undefined
  }
}
export function notEqual(box: Box) {
  if (box.w?.kind !== "a") return;
  const q: never = null! as typeof box.w; //: { kind: "a"; n: number; } | undefined
  const e: never = box.w; //: { kind: "a"; n: number; }
}
export function notNull(box: Box) {
  if (box.w?.kind != null) {
    const q: never = null! as typeof box.w; //: W | undefined
    const e: never = box.w; //: W
  }
}
export function switched(box: Box) {
  switch (box.w?.kind) {
    case "a": {
      const q: never = null! as typeof box.w; //: { kind: "a"; n: number; } | undefined
      const e: never = box.w; //: { kind: "a"; n: number; }
    }
  }
}
export function typeOf(p: P) {
  if (typeof p.p?.n === "number") {
    const q: never = null! as typeof p.p; //: Q | undefined
    const e: never = p.p; //: Q
  }
}
export function switchedTypeOf(p: P) {
  switch (typeof p.p?.n) {
    case "number": {
      const q: never = null! as typeof p.p; //: Q | undefined
      const e: never = p.p; //: Q
    }
  }
}
export function instanceOf(p: P) {
  if (p.p?.f instanceof K) {
    const q: never = null! as typeof p.p; //: Q | undefined
    const e: never = p.p; //: Q
  }
}
export function predicate(p: P) {
  if (isNumber(p.p?.n)) {
    const q: never = null! as typeof p.p; //: Q | undefined
    const e: never = p.p; //: Q
  }
}
export function assertion(p: P) {
  assertNumber(p.p?.n);
  const q: never = null! as typeof p.p; //: Q | undefined
  const e: never = p.p; //: Q
}
export function forIn(p: P) {
  for (const key in p.p?.o) {
    const q: never = null! as typeof p.p; //: Q | undefined
    const e: never = p.p; //: Q
  }
}
export function call(p: P) {
  if (p.p?.get() === "a") {
    const q: never = null! as typeof p.p; //: Q | undefined
    const e: never = p.p; //: Q
  }
}
export function element(p: P) {
  if (p.p?.[0] === "z") {
    const q: never = null! as typeof p.p; //: Q | undefined
    const e: never = p.p; //: Q
  }
}
export function nonNull(box: Box) {
  if (box.w!?.kind === "a") {
    const q: never = null! as typeof box.w; //: { kind: "a"; n: number; } | undefined
    const e: never = box.w; //: { kind: "a"; n: number; }
  }
}
export function deep(d: { b?: Box }) {
  if (d.b?.w?.kind === "a") {
    const q: never = null! as typeof d.b; //: Box | undefined
    const e: never = d.b; //: Box
    const r: never = null! as typeof d.b.w; //: { kind: "a"; n: number; } | undefined // TS2532: Object is possibly 'undefined'.
    const f: never = d.b.w; //: { kind: "a"; n: number; }
  }
}
// The walk for a name goes on where a function starts. The walk for an access stops there.
export function inAnArrow(box: Box) {
  if (box.w?.kind === "a") {
    return () => {
      const q: never = null! as typeof box.w; //: { kind: "a"; n: number; } | undefined
      const e: never = box.w; //: W | undefined
    };
  }
}
// A name is no constant reference, so a test that a constant holds does not narrow it.
export function constant(o: { readonly w?: W }) {
  const ok = o.w?.kind === "a";
  if (ok) {
    const q: never = null! as typeof o.w; //: W | undefined
    const e: never = o.w; //: { kind: "a"; n: number; }
  }
}
export function constantWithoutAChain(o: { readonly w: W }) {
  const ok = o.w.kind === "a";
  if (ok) {
    const q: never = null! as typeof o.w; //: W
    const e: never = o.w; //: { kind: "a"; n: number; }
  }
}
// A union of ten object types has a map from the values of a property to its members. What the map has for the value
// is the answer, for the name too.
type Ten = W | { kind: "c" } | { kind: "d" } | { kind: "e" } | { kind: "f" } | { kind: "g" } | { kind: "h" } | { kind: "i" } | { kind: "j" };
export function tenMembers(box: { w?: Ten }) {
  if (box.w?.kind === "a") {
    const q: never = null! as typeof box.w; //: { kind: "a"; n: number; }
    const e: never = box.w; //: { kind: "a"; n: number; }
  }
}
// A chain that is the whole condition also tests box.w for presence, and that test narrows the name too.
export function truthy(box: Box) {
  if (box.w?.kind) {
    const q: never = null! as typeof box.w; //: W
    const e: never = box.w; //: W
  }
}
export function present(box: Box) {
  if (box.w) {
    const q: never = null! as typeof box.w; //: W
    const e: never = box.w; //: W
  }
}
// The name in "typeof w" is an identifier like any other.
export function identifier(w: W | undefined) {
  if (w?.kind === "a") {
    const q: never = null! as typeof w; //: { kind: "a"; n: number; }
    const e: never = w; //: { kind: "a"; n: number; }
  }
}
`,
  "this.ts": `type U = { kind: "a"; n: number } | { kind: "b"; s: string };

// In a query, "this" is an identifier, and no chain contains it either.
export function optionalChain(this: U | undefined) {
  if (this?.kind === "a") {
    const q: never = null! as typeof this; //: { kind: "a"; n: number; } | undefined
    const e: never = this; //: { kind: "a"; n: number; }
  }
}
export class C {
  w?: U;
  property() {
    if (this.w?.kind === "a") {
      const q: never = null! as typeof this.w; //: { kind: "a"; n: number; } | undefined
      const e: never = this.w; //: { kind: "a"; n: number; }
    }
  }
}
export function constant(this: U) {
  const ok = this.kind === "a";
  if (ok) {
    const q: never = null! as typeof this; //: U
    const e: never = this; //: { kind: "a"; n: number; }
  }
}
// The walk for the identifier goes on where a function starts, unless the function is a declaration. The walk for the
// keyword goes on only where an arrow function starts.
export function inFunctions(this: U) {
  if (this.kind !== "a") return;
  const expression = function (this: U) {
    const q: never = null! as typeof this; //: { kind: "a"; n: number; }
    const e: never = this; //: U
  };
  const arrow = () => {
    const q: never = null! as typeof this; //: { kind: "a"; n: number; }
    const e: never = this; //: { kind: "a"; n: number; }
  };
  const literal = {
    method(this: U) {
      const q: never = null! as typeof this; //: { kind: "a"; n: number; }
      const e: never = this; //: U
    },
  };
  const classExpression = class {
    method(this: U) {
      const q: never = null! as typeof this; //: { kind: "a"; n: number; }
      const e: never = this; //: U
    }
  };
  function declaration(this: U) {
    const q: never = null! as typeof this; //: U
    const e: never = this; //: U
  }
  class Declared {
    method(this: U) {
      const q: never = null! as typeof this; //: U
      const e: never = this; //: U
    }
  }
  return [expression, arrow, literal, classExpression, declaration, Declared];
}
export function propertyInAFunction(this: { w: U }) {
  if (this.w.kind !== "a") return;
  return function (this: { w: U }) {
    const q: never = null! as typeof this.w; //: { kind: "a"; n: number; }
    const e: never = this.w; //: U
  };
}
`,
  "loops.ts": `type W = { kind: "a"; n: number } | { kind: "b"; s: string };
type Box = { w?: W };

// The type at the start of a loop is kept under a key that the name and the expression share. The first one that asks
// decides for both.
export function expressionFirst(box: Box, n: number) {
  if (box.w === undefined) return;
  while (n--) {
    const e: never = box.w; //: W
    const q: never = null! as typeof box.w; //: W
    box.w = undefined as W | undefined;
    if (box.w?.kind !== "a") return;
  }
}
export function queryFirst(box: Box, n: number) {
  if (box.w === undefined) return;
  while (n--) {
    const q: never = null! as typeof box.w; //: W | undefined
    const e: never = box.w; //: W | undefined
    box.w = undefined as W | undefined;
    if (box.w?.kind !== "a") return;
  }
}
export function thisFirst(this: W | undefined, n: number) {
  if (this?.kind !== "a") return;
  while (n--) {
    const e: never = this; //: { kind: "a"; n: number; }
    const q: never = null! as typeof this; //: { kind: "a"; n: number; }
  }
}
export function queryOfThisFirst(this: W | undefined, n: number) {
  if (this?.kind !== "a") return;
  while (n--) {
    const q: never = null! as typeof this; //: { kind: "a"; n: number; } | undefined
    const e: never = this; //: { kind: "a"; n: number; } | undefined
  }
}
`,
  "calls.ts": `type A = { kind: "a"; is(x: unknown): x is string };
type B = { kind: "b"; is(x: unknown): x is number };
type Box = { w?: A | B };
declare function isA(x: unknown): x is "a";

// The first test narrows the expression box.w to A. It narrows neither the name in a query nor an access to what
// "satisfies" is in. Whichever of them is checked first, the method in the second test is the method of A.
export function queryFirst(box: Box, y: unknown) {
  if (isA(box.w?.kind) && box.w.is(y)) {
    const q: never = null! as typeof box.w; //: A | B | undefined
    const e: never = y; //: string
  }
}
export function expressionFirst(box: Box, y: unknown) {
  if (isA(box.w?.kind) && box.w.is(y)) {
    const e: never = y; //: string
    const q: never = null! as typeof box.w; //: A | B | undefined
  }
}
export function satisfiesFirst(box: Box, y: unknown) {
  if (isA(box.w?.kind) && box.w.is(y)) {
    const s: never = (box satisfies Box)["w"]; //: A | B | undefined
    const e: never = y; //: string
  }
}
`,
  "keys.ts": `declare class C {
  c: 1;
}
type A = { b: { c: unknown }; p?: { [s: string]: { c: unknown } } } & { [s: string]: { b: { c: unknown } } };

// The name that [k] has depends on the type of k, which depends on the query: a cycle. The walk for the query asks for
// the name of a key that is a link of the chain. It does not ask for a key below a link.
export function keyBelowALink(a: A) {
  for (;;) {
    const k: Key = null!;
    if (!(a[k].b?.c instanceof C)) continue;
    type Key = typeof a.b extends undefined ? "x" : "y";
    const q: never = null! as Key; //: "y"
  }
}
export function keyOfALink(a: A) {
  for (;;) {
    const k: Key = null!;
    if (!(a.p?.[k].c instanceof C)) continue;
    type Key = typeof a.b extends undefined ? "x" : "y"; // TS2456: Type alias 'Key' circularly references itself.
    const q: never = null! as Key; //: any
  }
}
`,
  "lists.ts": `// A read of the length leaves a list without a type as it is. The name in a query is no such read.
export function lengthInAQuery() {
  let x = []; // TS7034: Variable 'x' implicitly has type 'any[]' in some locations where its type cannot be determined.
  let n: typeof x.length = 0; // TS7005: Variable 'x' implicitly has an 'any[]' type.
  x.push(1);
  return [x, n];
}
export function lengthInAnExpression() {
  let x = [];
  let n = x.length;
  x.push(1);
  return [x, n];
}
`,
  "checked.js": `export class K {
  /** @param {{ k: 1, n: number } | { k: 2, s: string } | undefined} v */
  constructor(v) {
    this.x = v;
    if (this.x?.k === 1) {
      /** @type {typeof this.x} */
      const queried = /** @type {any} */ (null);
      /** @type {never} */
      const q = queried; //: { k: 1; n: number; } | undefined
      /** @type {never} */
      const e = this.x; //: { k: 1; n: number; }
    }
  }
}
// The name in the query is not the property that the assignment declares, so the type of the value is asked for.
export class E {
  m() {
    this.x = /** @type {typeof this.x} */ (1); // TS7022: 'x' implicitly has type 'any' because it does not have a type annotation and is referenced directly or indirectly in its own initializer.
    this.y = /** @type {typeof this.y.z} */ (1); // TS7022: 'y' implicitly has type 'any' because it does not have a type annotation and is referenced directly or indirectly in its own initializer.
  }
}
`,
};
const queriesConfig =
  '{ "compilerOptions": { "strict": true, "noEmit": true, "types": [], "lib": ["es2022"], "allowJs": true, "checkJs": true } }\n';

/** The errors of each file that `bun check` reports in `dir`, as `line: TS…: message`, without what explains a message. */
async function errorsByFile(dir: string, ...flags: string[]) {
  const { stdout, exitCode } = await run([bunExe(), "check", ...flags], dir);
  const errors: Record<string, string[]> = {};
  for (const [, file, line, error] of stdout.matchAll(/^(\S+)\((\d+),\d+\): error (TS\d+: .*)$/gm)) {
    (errors[file] ??= []).push(`${line}: ${error}`);
  }
  return { errors, exitCode };
}

/** The errors that the comments of `files` ask for. */
function errorsInComments(files: Record<string, string>) {
  const errors: Record<string, string[]> = {};
  for (const [file, text] of Object.entries(files)) {
    text.split("\n").forEach((line, index) => {
      for (const [, type, other] of line.matchAll(/\/\/(?:: (.+?)| (TS\d+: .+?))(?= \/\/ TS\d+: |$)/g)) {
        const error = other ?? `TS2322: Type '${type}' is not assignable to type 'never'.`;
        (errors[file] ??= []).push(`${index + 1}: ${error}`);
      }
    });
  }
  return errors;
}

test("a test narrows the name of a type query where TypeScript narrows it", async () => {
  using dir = tempDir("check-narrowing-of-type-queries", { "tsconfig.json": queriesConfig, ...queries });
  expect(await errorsByFile(String(dir))).toEqual({ errors: errorsInComments(queries), exitCode: 1 });
});

// A compile build keeps what the walk for a reference finds, for the next walk for the same reference. A name and the
// expression it looks like are two references. `bun check --aot` reports the errors of the TypeScript files.
test("a compile build narrows the name of a type query as a check does", async () => {
  using dir = tempDir("check-narrowing-of-type-queries-aot", { "tsconfig.json": queriesConfig, ...queries });
  const { "checked.js": _, ...typed } = queries;
  expect(await errorsByFile(String(dir), "--aot", ...Object.keys(typed))).toEqual({
    errors: errorsInComments(typed),
    exitCode: 1,
  });
});

test("differential-cases.json has the programs with type queries, so that a release build asks tsc about them", async () => {
  const cases = await Bun.file(join(import.meta.dir, "differential-cases.json")).json();
  expect(cases["names-of-type-queries-that-tests-narrow"].files).toEqual({
    ...queries,
    "tsconfig.json": queriesConfig,
  });
});

// tsc also reports `TS2304: Cannot find name 'this'` at the query. To compare the identifier with the `x` of the chain,
// it looks `this` up as a name, and no method has a variable of that name.
test("a chain on another name reports nothing at `typeof this`", async () => {
  const source = `export class C {
  m(x?: { kind: "a" }) {
    if (x?.kind === "a") {
      const q: never = null! as typeof this; //: this
    }
  }
}
`;
  using dir = tempDir("check-typeof-this-behind-a-chain", { "tsconfig.json": queriesConfig, "a.ts": source });
  expect(await errorsByFile(String(dir))).toEqual({ errors: errorsInComments({ "a.ts": source }), exitCode: 1 });
});
