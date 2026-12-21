// Karnaugh maps of 2-4 variables for the practice widget of the online notes.
// Same conventions as the static maps (vzpac logic combinational kmap): rows take
// the first floor(n/2) variables, columns the others, both in Gray order; a
// cell is numbered by its minterm, first variable most significant. An implicant
// is a cube: a string over 0, 1 and "-" in variable order.

export type Value = 0 | 1 | "x";
export type KmapFunction = { variables: string[]; values: Value[] };
export type Task = "primes" | "essentials" | "cover";
export const TASKS: Task[] = ["primes", "essentials", "cover"];

const GRAY: Record<number, number[]> = { 1: [0, 1], 2: [0, 1, 3, 2] };
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)?$/;

export function parseFunction(variables: unknown, table: unknown): KmapFunction {
  if (!Array.isArray(variables) || variables.length < 2 || variables.length > 4) {
    throw new Error("kmap: variables must list 2 to 4 names");
  }
  if (!variables.every((name) => typeof name === "string" && IDENTIFIER.test(name)) || new Set(variables).size !== variables.length) {
    throw new Error("kmap: variables must be distinct identifiers (a, b, x_0...)");
  }
  const size = 2 ** variables.length;
  if (typeof table !== "string" || !/^[01x]+$/.test(table) || table.length !== size) {
    throw new Error(`kmap: table must be a string of ${size} characters over 0, 1 and x`);
  }
  if (!table.includes("1")) throw new Error("kmap: table must contain at least one 1");
  return { variables: variables.slice(), values: Array.from(table, (v) => (v === "x" ? "x" : (Number(v) as 0 | 1))) };
}

export function tableString(fn: KmapFunction) {
  return fn.values.join("");
}

export function layout(n: number) {
  const rowBits = Math.floor(n / 2);
  const colBits = n - rowBits;
  return { rowBits, colBits, rows: GRAY[rowBits], cols: GRAY[colBits] };
}

export function cellAt(n: number, row: number, col: number) {
  const { colBits, rows, cols } = layout(n);
  return (rows[row] << colBits) | cols[col];
}

export function cubeCells(cube: string): number[] {
  let cells = [0];
  for (const bit of cube) cells = cells.flatMap((c) => (bit === "-" ? [c * 2, c * 2 + 1] : [c * 2 + Number(bit)]));
  return cells;
}

/** The cube whose cells are exactly `cells`, or null when they are not a 2^k block. */
export function cubeOf(cells: number[], n: number): string | null {
  const set = new Set(cells);
  if (set.size === 0) return null;
  let cube = "";
  for (let bit = n - 1; bit >= 0; bit--) {
    const seen = new Set([...set].map((c) => (c >> bit) & 1));
    cube += seen.size === 2 ? "-" : String([...seen][0]);
  }
  return 2 ** [...cube].filter((b) => b === "-").length === set.size ? cube : null;
}

export const literalCount = (cube: string) => [...cube].filter((b) => b !== "-").length;
export const contains = (outer: string, inner: string) => [...outer].every((b, i) => b === "-" || b === inner[i]);
const onSet = (fn: KmapFunction) => fn.values.flatMap((v, m) => (v === 1 ? [m] : []));

/** All cells in the ON or DC set: the group may be part of a cover. */
export function isImplicant(fn: KmapFunction, cube: string) {
  return cubeCells(cube).every((m) => fn.values[m] !== 0);
}

function allCubes(n: number): string[] {
  let cubes = [""];
  for (let i = 0; i < n; i++) cubes = cubes.flatMap((c) => [c + "0", c + "1", c + "-"]);
  return cubes;
}

/** Prime implicants: maximal implicants that cover at least one 1; larger groups first. */
export function primeImplicants(fn: KmapFunction): string[] {
  const n = fn.variables.length;
  const implicants = allCubes(n).filter((c) => isImplicant(fn, c));
  return implicants
    .filter((c) => cubeCells(c).some((m) => fn.values[m] === 1))
    .filter((c) => !implicants.some((o) => o !== c && contains(o, c)))
    .sort((a, b) => literalCount(a) - literalCount(b) || Math.min(...cubeCells(a)) - Math.min(...cubeCells(b)));
}

/** Primes that are the only prime covering some 1. */
export function essentialPrimes(fn: KmapFunction, primes = primeImplicants(fn)): string[] {
  const ones = onSet(fn);
  return primes.filter((p) =>
    ones.some((m) => cubeCells(p).includes(m) && primes.every((o) => o === p || !cubeCells(o).includes(m))),
  );
}

export type MinimumCovers = { covers: string[][]; terms: number; literals: number };

const covered = (cubes: string[]) => new Set(cubes.flatMap(cubeCells));
export const coversAllOnes = (fn: KmapFunction, cubes: string[]) => {
  const cells = covered(cubes);
  return onSet(fn).every((m) => cells.has(m));
};

/**
 * Every minimum cover: fewest primes, then fewest literals. Each contains the essentials,
 * followed by the other primes in the order of `primes`; the first is the widget's default.
 * The search tries the subsets of the remaining candidates by increasing size, which for
 * at most four variables (a handful of candidates) is immediate.
 */
export function minimumCovers(fn: KmapFunction, primes = primeImplicants(fn)): MinimumCovers {
  const essentials = essentialPrimes(fn, primes);
  const done = covered(essentials);
  const left = onSet(fn).filter((m) => !done.has(m));
  const candidates = primes.filter((p) => !essentials.includes(p) && cubeCells(p).some((m) => left.includes(m)));
  const cost = (cubes: string[]) => cubes.reduce((sum, c) => sum + literalCount(c), 0);
  for (let k = 0; k <= candidates.length; k++) {
    const found: string[][] = [];
    const choose = (start: number, picked: string[]) => {
      if (picked.length === k) {
        const cells = covered(picked);
        if (left.every((m) => cells.has(m))) found.push(picked);
        return;
      }
      for (let i = start; i < candidates.length; i++) choose(i + 1, [...picked, candidates[i]]);
    };
    choose(0, []);
    if (found.length) {
      const literals = cost(essentials) + Math.min(...found.map(cost));
      const covers = found.map((picked) => [...essentials, ...picked]).filter((cover) => cost(cover) === literals);
      return { covers, terms: essentials.length + k, literals };
    }
  }
  throw new Error("kmap: primes do not cover the function");
}

/** Literals of a product term; an empty list is the constant 1. */
export function termLiterals(cube: string, variables: string[]) {
  return [...cube].flatMap((b, i) => (b === "-" ? [] : [{ name: variables[i], negated: b === "0" }]));
}

/** Rectangles of a group on the grid: two or four when it wraps around the edges. */
export function groupRects(cube: string, n: number) {
  const { rowBits, rows, cols } = layout(n);
  const runs = (codes: number[], pattern: string) => {
    const result: Array<[number, number]> = [];
    codes.forEach((code, position) => {
      const match = [...pattern].every((b, i) => b === "-" || ((code >> (pattern.length - i - 1)) & 1) === Number(b));
      if (!match) return;
      const last = result[result.length - 1];
      if (last && last[1] === position - 1) last[1] = position;
      else result.push([position, position]);
    });
    return result;
  };
  const rowRuns = runs(rows, cube.slice(0, rowBits));
  const colRuns = runs(cols, cube.slice(rowBits));
  return rowRuns.flatMap(([r0, r1]) =>
    colRuns.map(([c0, c1]) => ({
      r0, r1, c0, c1,
      // Open sides continue on the opposite edge of the map.
      openTop: rowRuns.length === 2 && r0 === 0,
      openBottom: rowRuns.length === 2 && r1 === rows.length - 1,
      openLeft: colRuns.length === 2 && c0 === 0,
      openRight: colRuns.length === 2 && c1 === cols.length - 1,
    })),
  );
}

/** A random function worth practising on: some 0s, and at least three primes. */
export function randomFunction(variables: string[], withDontCares: boolean, random = Math.random): KmapFunction {
  const size = 2 ** variables.length;
  for (;;) {
    const values = Array.from({ length: size }, (): Value => {
      const r = random();
      return withDontCares && r < 0.15 ? "x" : r < 0.6 ? 1 : 0;
    });
    const fn = { variables: variables.slice(), values };
    if (!values.includes(0) || !values.includes(1)) continue;
    if (withDontCares && !values.includes("x")) continue;
    if (primeImplicants(fn).length >= Math.min(3, size / 2)) return fn;
  }
}
