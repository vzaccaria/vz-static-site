import assert from "node:assert/strict";
import test from "node:test";
import {
  cubeCells,
  cubeOf,
  essentialPrimes,
  groupRects,
  minimumCover,
  parseFunction,
  primeImplicants,
  randomFunction,
} from "../src/data/kmap-model";
import { initialState, parseKmapSpec, reduce, type KmapState } from "../src/data/kmap-widget";

const abcd = ["a", "b", "c", "d"];
const sorted = (cubes: string[]) => [...cubes].sort();

// Worked examples of the notes (1_rl_fc, "Definizione del metodo di Karnaugh" and
// "Condizioni di indifferenza"): the widget must agree with the text.
test("primes, essentials and minimum cover of the step-by-step example", () => {
  const fn = parseFunction(abcd, "1110110001110101");
  assert.deepEqual(sorted(primeImplicants(fn)), sorted(["0-0-", "--01", "1--1", "00-0", "-010", "101-"]));
  assert.deepEqual(sorted(essentialPrimes(fn)), sorted(["0-0-", "1--1"]));
  const minimum = minimumCover(fn);
  assert.deepEqual(sorted(minimum.cover), sorted(["0-0-", "1--1", "-010"]));
  assert.equal(minimum.literals, 7);
});

test("a function with no essential primes and two minimum covers", () => {
  const fn = parseFunction(abcd, "1010110000110101");
  assert.equal(primeImplicants(fn).length, 8);
  assert.deepEqual(essentialPrimes(fn), []);
  assert.deepEqual([minimumCover(fn).terms, minimumCover(fn).literals], [4, 12]);
});

test("don't cares widen primes without having to be covered", () => {
  const fn = parseFunction(abcd, "010xxx000x011111");
  assert.deepEqual(sorted(primeImplicants(fn)), sorted(["-0-1", "--01", "1--1", "-10-", "11--"]));
  assert.deepEqual(essentialPrimes(fn), ["11--"]);
  assert.deepEqual(sorted(minimumCover(fn).cover), sorted(["11--", "-0-1"]));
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

// Every minimum cover is accepted, not only the one minimumCover() returns.
test("cover task: each of several equivalent minimum covers completes", () => {
  const table = "1010110000110101";
  const fn = parseFunction(abcd, table);
  const primes = primeImplicants(fn);
  const { terms, literals } = minimumCover(fn);
  const minima: string[][] = [];
  for (let mask = 1; mask < 1 << primes.length; mask++) {
    const cover = primes.filter((_, i) => mask & (1 << i));
    const cells = new Set(cover.flatMap(cubeCells));
    const coversAll = fn.values.every((v, m) => v !== 1 || cells.has(m));
    const cost = cover.reduce((sum, c) => sum + [...c].filter((b) => b !== "-").length, 0);
    if (coversAll && cover.length === terms && cost === literals) minima.push(cover);
  }
  assert.ok(minima.length >= 2);
  for (const cover of minima) {
    let state = initialState({ variables: abcd, table, task: "cover" });
    for (const cube of cover) state = addGroup(state, cubeCells(cube));
    assert.equal(state.feedback?.tone, "done", cover.join(" "));
  }
});

test("explore: cells are edited on the map step, then probed on the later steps", () => {
  let state = initialState({ variables: abcd, table: "1110110001110101", task: "explore" });
  state = reduce(state, { type: "toggle", cell: 3 });
  assert.equal(state.fn.values[3], 1);
  state = reduce(state, { type: "toggle", cell: 3 });
  assert.equal(state.fn.values[3], "x");
  state = reduce(state, { type: "toggle", cell: 3 });
  assert.equal(state.fn.values[3], 0);
  state = reduce(state, { type: "next" });
  assert.equal(state.step, 1);
  // Minterm 4 is covered only by a'c' (0-0-), which is therefore essential.
  const probed = reduce(state, { type: "toggle", cell: 4 });
  assert.equal(probed.fn.values[4], 1);
  assert.deepEqual(probed.selection, [4]);
  assert.match(probed.feedback!.text, /un solo implicante primo.*essenziale/);
  assert.match(reduce(state, { type: "toggle", cell: 0 }).feedback!.text, /coperto da 2 implicanti primi/);
  state = reduce(reduce(state, { type: "next" }), { type: "toggle", cell: 10 });
  assert.match(state.feedback!.text, /non è coperto da nessun essenziale/);
  state = reduce(state, { type: "next" });
  assert.equal(state.step, 3);
  assert.equal(reduce(state, { type: "next" }).step, 3);
  assert.match(reduce(state, { type: "toggle", cell: 10 }).feedback!.text, /copertura minima/);
  assert.equal(reduce(state, { type: "random" }).step, 0);
});

test("explore: a function without ones cannot go past the map", () => {
  // Cell 0 goes 1 -> x -> 0: the student has cleared the only 1.
  let state = initialState({ variables: ["a", "b"], table: "1000", task: "explore" });
  state = reduce(reduce(state, { type: "toggle", cell: 0 }), { type: "toggle", cell: 0 });
  const next = reduce(state, { type: "next" });
  assert.equal(next.step, 0);
  assert.equal(next.feedback?.tone, "error");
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
