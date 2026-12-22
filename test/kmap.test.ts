import assert from "node:assert/strict";
import test from "node:test";
import {
  cubeCells,
  cubeOf,
  essentialPrimes,
  groupRects,
  minimumCovers,
  parseFunction,
  primeImplicants,
  randomFunction,
  tableString,
} from "../src/data/kmap-model";
import { initialState, parseKmapSpec, reduce, renderKmapWidget, type KmapState } from "../src/data/kmap-widget";

const abcd = ["a", "b", "c", "d"];
const sorted = (cubes: string[]) => [...cubes].sort();

// Worked examples of the notes (1_rl_fc, "Definizione del metodo di Karnaugh" and
// "Condizioni di indifferenza"): the widget must agree with the text.
test("primes, essentials and minimum cover of the step-by-step example", () => {
  const fn = parseFunction(abcd, "1110110001110101");
  assert.deepEqual(sorted(primeImplicants(fn)), sorted(["0-0-", "--01", "1--1", "00-0", "-010", "101-"]));
  assert.deepEqual(sorted(essentialPrimes(fn)), sorted(["0-0-", "1--1"]));
  const minimum = minimumCovers(fn);
  assert.deepEqual(minimum.covers.map(sorted), [sorted(["0-0-", "1--1", "-010"])]);
  assert.equal(minimum.literals, 7);
});

// Brute force over every subset of primes: the reference for minimumCovers().
function bruteForceMinima(table: string) {
  const fn = parseFunction(abcd, table);
  const primes = primeImplicants(fn);
  const found: { cover: string[]; cost: number }[] = [];
  for (let mask = 1; mask < 1 << primes.length; mask++) {
    const cover = primes.filter((_, i) => mask & (1 << i));
    const cells = new Set(cover.flatMap(cubeCells));
    if (fn.values.every((v, m) => v !== 1 || cells.has(m))) {
      found.push({ cover, cost: cover.reduce((sum, c) => sum + [...c].filter((b) => b !== "-").length, 0) });
    }
  }
  const terms = Math.min(...found.map((f) => f.cover.length));
  const literals = Math.min(...found.filter((f) => f.cover.length === terms).map((f) => f.cost));
  return found.filter((f) => f.cover.length === terms && f.cost === literals).map((f) => sorted(f.cover).join(" "));
}

test("a function with no essential primes and two minimum covers", () => {
  const fn = parseFunction(abcd, "1010110000110101");
  assert.equal(primeImplicants(fn).length, 8);
  assert.deepEqual(essentialPrimes(fn), []);
  const minimum = minimumCovers(fn);
  assert.deepEqual([minimum.terms, minimum.literals], [4, 12]);
  assert.deepEqual(minimum.covers.map((c) => sorted(c).join(" ")).sort(), bruteForceMinima("1010110000110101").sort());
  assert.equal(minimum.covers.length, 2);
});

test("minimumCovers finds exactly the minimum covers of random functions", () => {
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 40; i++) {
    const fn = randomFunction(abcd, i % 2 === 0, random);
    const table = tableString(fn);
    assert.deepEqual(minimumCovers(fn).covers.map((c) => sorted(c).join(" ")).sort(), bruteForceMinima(table).sort(), table);
  }
});

test("don't cares widen primes without having to be covered", () => {
  const fn = parseFunction(abcd, "010xxx000x011111");
  assert.deepEqual(sorted(primeImplicants(fn)), sorted(["-0-1", "--01", "1--1", "-10-", "11--"]));
  assert.deepEqual(essentialPrimes(fn), ["11--"]);
  assert.deepEqual(minimumCovers(fn).covers.map(sorted), [sorted(["11--", "-0-1"])]);
});

test("groups are rectangles of 2^k cells, also across the edges", () => {
  assert.equal(cubeOf([0, 2, 8, 10], 4), "-0-0");
  assert.equal(cubeOf([1, 3, 9, 11], 4), "-0-1");
  assert.equal(cubeOf([0, 1, 2], 4), null);
  assert.equal(cubeOf([0, 5], 4), null);
  const corners = groupRects("-0-0", 4);
  assert.equal(corners.length, 4);
  assert.deepEqual(corners[0], { r0: 0, r1: 0, c0: 0, c1: 0, openTop: true, openBottom: false, openLeft: true, openRight: false });
  assert.equal(groupRects("0-0-", 4).length, 1);
});

test("random functions have zeros, ones and at least three primes", () => {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 20; i++) {
    const fn = randomFunction(abcd, true, random);
    assert.ok(fn.values.includes(0) && fn.values.includes(1) && fn.values.includes("x"));
    assert.ok(primeImplicants(fn).length >= 3);
  }
});

const select = (state: KmapState, cells: number[]) =>
  cells.reduce((s, cell) => reduce(s, { type: "toggle", cell }), state);
const addGroup = (state: KmapState, cells: number[]) => reduce(select(state, cells), { type: "add" });

test("primes task: rejects invalid groups, non-primes, and completes", () => {
  let state = initialState({ variables: abcd, table: "1110110001110101", task: "primes" });
  assert.equal(addGroup(state, [0, 1, 2]).feedback?.tone, "error");
  assert.match(addGroup(state, [0, 3]).feedback!.text, /rettangolo/);
  assert.match(addGroup(state, [3, 7]).feedback!.text, /contiene uno 0/);
  assert.match(addGroup(state, [0, 1]).feedback!.text, /non è primo/);
  for (const cells of [[0, 1, 4, 5], [1, 5, 9, 13], [9, 11, 13, 15], [0, 2], [2, 10], [10, 11]]) {
    state = addGroup(state, cells);
    assert.notEqual(state.feedback?.tone, "error");
  }
  assert.equal(state.feedback?.tone, "done");
  assert.equal(state.groups.length, 6);
});

test("essentials task: a prime that is not essential is refused", () => {
  const state = initialState({ variables: abcd, table: "1110110001110101", task: "essentials" });
  assert.match(addGroup(state, [1, 5, 9, 13]).feedback!.text, /non essenziale/);
  const first = addGroup(state, [0, 1, 4, 5]);
  assert.match(first.feedback!.text, /essenziale/);
  assert.equal(addGroup(first, [9, 11, 13, 15]).feedback?.tone, "done");
});

test("cover task: redundant and non-minimum covers are explained, the minimum completes", () => {
  const state = initialState({ variables: abcd, table: "1110110001110101", task: "cover" });
  let withRedundant = state;
  for (const cells of [[0, 1, 4, 5], [9, 11, 13, 15], [0, 2], [2, 10], [10, 11]]) withRedundant = addGroup(withRedundant, cells);
  assert.match(withRedundant.feedback!.text, /ridondante/);
  let minimum = state;
  for (const cells of [[0, 1, 4, 5], [9, 11, 13, 15], [2, 10]]) minimum = addGroup(minimum, cells);
  assert.equal(minimum.feedback?.tone, "done");
});

// Every minimum cover is accepted, not only the first one minimumCovers() returns.
test("cover task: each of several equivalent minimum covers completes", () => {
  const table = "1010110000110101";
  const minima = bruteForceMinima(table).map((c) => c.split(" "));
  assert.ok(minima.length >= 2);
  for (const cover of minima) {
    let state = initialState({ variables: abcd, table, task: "cover" });
    for (const cube of cover) state = addGroup(state, cubeCells(cube));
    assert.equal(state.feedback?.tone, "done", cover.join(" "));
  }
});

test("explore: every edit shows the primes, essentials and minimum form of the new function", () => {
  let state = initialState({ variables: abcd, table: "1110110001110101", task: "explore" });
  const view = renderKmapWidget(state);
  assert.doesNotMatch(view, /role="tablist"/);
  assert.match(view, /6 implicanti primi, 2 essenziali · forma minima: 3 termini, 7 letterali/);
  // The 3 primes of the cover sit under their own heading, the other 3 under a second one.
  const [cover, others] = view.split("Altri implicanti primi");
  assert.equal(cover.split("Primi della forma minima")[1].match(/kmap-widget__swatch/g)?.length, 3);
  assert.equal(others.match(/kmap-widget__swatch/g)?.length, 3);
  // Cell 3 cycles 0 -> 1 -> x -> 0.
  state = reduce(state, { type: "toggle", cell: 3 });
  assert.equal(state.fn.values[3], 1);
  // With minterm 3 the primes a'b' and a'd cover the top-left block: the summary follows.
  assert.match(renderKmapWidget(state), /forma minima/);
  assert.notEqual(renderKmapWidget(state), view);
  state = reduce(reduce(state, { type: "toggle", cell: 3 }), { type: "toggle", cell: 3 });
  assert.equal(state.fn.values[3], 0);
  assert.equal(renderKmapWidget(state), view);
});

test("explore: equivalent minimum forms are all listed and each can be drawn", () => {
  let state = initialState({ variables: abcd, table: "1010110000110101", task: "explore" });
  const view = renderKmapWidget(state);
  assert.match(view, /2 forme minime equivalenti: 4 termini, 12 letterali/);
  assert.equal(view.match(/data-action="form"/g)?.length, 2);
  assert.match(view, /data-form="0" aria-pressed="true"/);
  state = reduce(state, { type: "form", index: 1 });
  const second = renderKmapWidget(state);
  assert.match(second, /data-form="1" aria-pressed="true"/);
  assert.notEqual(second, view);
  // Editing the map goes back to the first form of the new function.
  assert.equal(reduce(state, { type: "toggle", cell: 15 }).form, 0);
  // A single minimum form: no list to choose from.
  assert.doesNotMatch(renderKmapWidget(initialState({ variables: abcd, table: "1110110001110101", task: "explore" })), /data-action="form"/);
});

test("explore: «Cancella» empties the map, «Ripristina» restores the function of the note", () => {
  const spec = { variables: abcd, table: "1110110001110101", task: "explore" as const };
  let state = reduce(initialState(spec), { type: "clear" });
  assert.ok(state.fn.values.every((v) => v === 0));
  assert.match(renderKmapWidget(state), /data-action="clear" disabled/);
  state = reduce(state, { type: "toggle", cell: 5 });
  state = reduce(state, { type: "reset" });
  assert.deepEqual(state.fn, initialState(spec).fn);
  assert.doesNotMatch(renderKmapWidget(state), /data-action="(random|dontcares)"/);
});

test("explore: a function without ones has no primes and f = 0", () => {
  // Cell 0 goes 1 -> x -> 0: the student has cleared the only 1.
  let state = initialState({ variables: ["a", "b"], table: "1000", task: "explore" });
  state = reduce(reduce(state, { type: "toggle", cell: 0 }), { type: "toggle", cell: 0 });
  const view = renderKmapWidget(state);
  assert.match(view, /Nessun 1 da coprire/);
  assert.match(view, /<var>f<\/var> = 0</);
});

test("widget specs are validated", () => {
  assert.deepEqual(parseKmapSpec({ widget: "kmap", variables: ["a", "b", "c"], table: "01x10110" }), {
    variables: ["a", "b", "c"], table: "01x10110", task: "primes",
  });
  assert.throws(() => parseKmapSpec({ widget: "kmap", variables: ["a", "b"], table: 110 }), /quote the table/);
  assert.throws(() => parseKmapSpec({ widget: "kmap", variables: ["a", "b"], table: "01" }), /4 characters/);
  assert.throws(() => parseKmapSpec({ widget: "kmap", variables: ["a", "b"], table: "0110", task: "x" }), /task/);
  assert.throws(() => parseKmapSpec({ widget: "fsm" }), /widget must be kmap/);
});
