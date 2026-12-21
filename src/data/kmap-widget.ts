// Karnaugh-map practice widget of the online notes. A ```book-widget block with
// `widget: kmap` becomes this widget at build time (renderKmapHost, called by
// course-books.ts); mountKmapWidgets() then makes it interactive in the page.
// Two kinds of tab: «Esplora» lets the student edit the map and walks through the
// method step by step (primes, essentials, minimum cover), with the engine doing the
// work; the practice tabs check the student's own groups.
// State changes are pure functions (State -> State) and every change renders
// the whole widget again from the state, so the server and the page share the view.

import {
  TASKS,
  cellAt,
  coversAllOnes,
  cubeCells,
  cubeOf,
  essentialPrimes,
  groupRects,
  isImplicant,
  layout,
  literalCount,
  minimumCover,
  parseFunction,
  primeImplicants,
  randomFunction,
  tableString,
  termLiterals,
  type Cover,
  type KmapFunction,
  type Task,
} from "./kmap-model";

export type Mode = "explore" | Task;
const MODES: Mode[] = ["explore", ...TASKS];
export type KmapSpec = { variables: string[]; table: string; task: Mode };

type Tone = "info" | "ok" | "error" | "done";
export type KmapState = {
  fn: KmapFunction;
  task: Mode;
  /** Explore tab: 0 edits the map, 1-3 show primes, essentials, minimum cover. */
  step: number;
  withDontCares: boolean;
  /** Practice: the cells of the group being built. Explore: the cell last probed. */
  selection: number[];
  groups: string[];
  feedback: { tone: Tone; text: string } | null;
  revealed: boolean;
};

export type KmapAction =
  | { type: "toggle"; cell: number }
  | { type: "add" }
  | { type: "deselect" }
  | { type: "remove"; cube: string }
  | { type: "task"; task: Mode }
  | { type: "next" }
  | { type: "previous" }
  | { type: "reveal" }
  | { type: "reset" }
  | { type: "random"; random?: () => number }
  | { type: "dontcares"; on: boolean };

const LAST_STEP = 3;

const TASK_LABELS: Record<Mode, string> = {
  explore: "Esplora",
  primes: "Implicanti primi",
  essentials: "Essenziali",
  cover: "Copertura minima",
};

const GOALS: Record<Task, string> = {
  primes: "Individua tutti gli implicanti primi: seleziona le celle di un raggruppamento e premi «Aggiungi».",
  essentials: "Individua soltanto gli implicanti primi essenziali.",
  cover:
    "Costruisci una forma minima con implicanti primi: tutti gli 1 coperti, col minor numero di termini e, a parità, di letterali.",
};

// The karnaugh-map package colours, in the same order as the figures of the notes.
const COLORS = ["#d62828", "#2a9d3c", "#d4a20a", "#13a8bd", "#2f55d4", "#c2259e"];

export function parseKmapSpec(raw: unknown): KmapSpec {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("kmap: the widget block must be a YAML mapping");
  const { widget, variables, table, task = "primes", ...rest } = raw as Record<string, unknown>;
  if (widget !== "kmap") throw new Error(`kmap: widget must be kmap, not ${String(widget)}`);
  const unknown = Object.keys(rest);
  if (unknown.length) throw new Error(`kmap: unknown option ${unknown.join(", ")}`);
  if (!MODES.includes(task as Mode)) throw new Error(`kmap: task must be one of ${MODES.join(", ")}`);
  if (typeof table === "number") throw new Error("kmap: quote the table ('0101…'), or YAML reads it as a number");
  const fn = parseFunction(variables, table);
  return { variables: fn.variables, table: tableString(fn), task: task as Mode };
}

export function initialState(spec: KmapSpec): KmapState {
  const fn = parseFunction(spec.variables, spec.table);
  return {
    fn,
    task: spec.task,
    step: 0,
    withDontCares: fn.values.includes("x"),
    selection: [],
    groups: [],
    feedback: null,
    revealed: false,
  };
}

// Primes, essentials and a minimum cover depend only on the function.
const analyses = new Map<string, { primes: string[]; essentials: string[]; minimum: Cover }>();
function analyze(fn: KmapFunction) {
  const key = `${fn.variables.join(",")}:${tableString(fn)}`;
  let result = analyses.get(key);
  if (!result) {
    const primes = primeImplicants(fn);
    result = { primes, essentials: essentialPrimes(fn, primes), minimum: minimumCover(fn, primes) };
    analyses.set(key, result);
  }
  return result;
}

function targets(state: KmapState) {
  const { primes, essentials, minimum } = analyze(state.fn);
  return state.task === "primes" ? primes : state.task === "essentials" ? essentials : minimum.cover;
}

/** Groups on the map: the student's in practice, the current step's in explore. */
function shownGroups(state: KmapState): { cube: string; color: string; faded?: boolean; essential?: boolean }[] {
  if (state.task !== "explore") return state.groups.map((cube, i) => ({ cube, color: COLORS[i % COLORS.length] }));
  if (state.step === 0) return [];
  const { primes, essentials, minimum } = analyze(state.fn);
  // A prime keeps its colour from step to step.
  const group = (cube: string) => ({
    cube,
    color: COLORS[primes.indexOf(cube) % COLORS.length],
    essential: state.step >= 2 && essentials.includes(cube),
    faded: state.step === 2 && !essentials.includes(cube),
  });
  return (state.step === LAST_STEP ? minimum.cover : primes).map(group);
}

const ones = (fn: KmapFunction) => fn.values.flatMap((v, m) => (v === 1 ? [m] : []));
const literalSum = (cubes: string[]) => cubes.reduce((sum, c) => sum + literalCount(c), 0);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const cleared = (state: KmapState): KmapState => ({ ...state, step: 0, selection: [], groups: [], feedback: null, revealed: false });
const termList = (cubes: string[], variables: string[]) => cubes.map((c) => `<b>${termHtml(c, variables)}</b>`).join(", ");
const NEXT_VALUE = { 0: 1, 1: "x", x: 0 } as const;

/** Explore, step 0: a click cycles the cell through 0, 1 and don't care. */
function edit(state: KmapState, cell: number): KmapState {
  const values = state.fn.values.map((v, m) => (m === cell ? NEXT_VALUE[v] : v));
  return { ...state, fn: { ...state.fn, values }, selection: [], feedback: null };
}

/** Explore, steps 1-3: what the clicked cell says about the current step. */
function probe(state: KmapState, m: number): KmapState {
  const { fn } = state;
  const info = (text: string): KmapState => ({ ...state, selection: [m], feedback: { tone: "info", text } });
  const v = fn.values[m];
  if (v === 0) return info(`Il mintermine ${m} vale 0: nessun implicante lo copre.`);
  if (v === "x") return info(`Il mintermine ${m} è una condizione di indifferenza: può allargare un raggruppamento, ma non va coperto.`);
  const { primes, essentials, minimum } = analyze(fn);
  const by = (cubes: string[]) => cubes.filter((c) => cubeCells(c).includes(m));
  if (state.step === 1) {
    const covering = by(primes);
    return covering.length === 1
      ? info(`Il mintermine ${m} è coperto da un solo implicante primo, ${termList(covering, fn.variables)}: quindi è essenziale.`)
      : info(`Il mintermine ${m} è coperto da ${covering.length} implicanti primi (${termList(covering, fn.variables)}): da solo non ne rende essenziale nessuno.`);
  }
  if (state.step === 2) {
    const essential = by(essentials);
    return essential.length
      ? info(`Il mintermine ${m} è già coperto dall'essenziale ${termList(essential, fn.variables)}.`)
      : info(`Il mintermine ${m} non è coperto da nessun essenziale: per coprirlo serve uno fra ${termList(by(primes), fn.variables)}.`);
  }
  return info(`Nella copertura minima il mintermine ${m} è coperto da ${termList(by(minimum.cover), fn.variables)}.`);
}

function termText(cube: string, variables: string[]) {
  const literals = termLiterals(cube, variables);
  return literals.length ? literals.map((l) => l.name + (l.negated ? "'" : "")).join("") : "1";
}

/** Outcome of «Aggiungi» for the current selection. */
function add(state: KmapState): KmapState {
  const { fn } = state;
  const n = fn.variables.length;
  const fail = (text: string): KmapState => ({ ...state, feedback: { tone: "error", text } });
  if (!state.selection.length) return fail("Seleziona prima le celle del raggruppamento, con un clic o un tocco su ciascuna.");
  const cube = cubeOf(state.selection, n);
  if (!cube) {
    return fail(
      "Queste celle non formano un raggruppamento valido: servono 1, 2, 4 o 8 celle adiacenti disposte a rettangolo (i bordi opposti della mappa sono adiacenti).",
    );
  }
  const term = `<b>${termHtml(cube, fn.variables)}</b>`;
  if (!isImplicant(fn, cube)) return fail(`Il raggruppamento contiene uno 0, quindi ${term} non è un implicante.`);
  if (cubeCells(cube).every((m) => fn.values[m] === "x")) {
    return fail("Il raggruppamento contiene solo condizioni di indifferenza: non copre nessun 1.");
  }
  if (state.groups.includes(cube)) return fail(`Hai già aggiunto ${term}.`);
  const { primes, essentials, minimum } = analyze(fn);
  if (!primes.includes(cube)) return fail(`${term} è un implicante, ma non è primo: il raggruppamento si può ancora ingrandire.`);
  const groups = [...state.groups, cube];
  const next: KmapState = { ...state, groups, selection: [] };
  if (state.task === "primes") {
    const done = groups.length === primes.length;
    return {
      ...next,
      feedback: done
        ? { tone: "done", text: `Hai trovato tutti gli implicanti primi: sono ${primes.length}.` }
        : { tone: "ok", text: `${term} è un implicante primo.` },
    };
  }
  if (state.task === "essentials") {
    if (!essentials.includes(cube)) {
      return fail(`${term} è primo ma non essenziale: ogni suo 1 è coperto anche da un altro implicante primo.`);
    }
    const only = cubeCells(cube).find((m) => fn.values[m] === 1 && primes.every((p) => p === cube || !cubeCells(p).includes(m)));
    const done = groups.length === essentials.length;
    return {
      ...next,
      feedback: done
        ? { tone: "done", text: `Hai trovato tutti gli implicanti primi essenziali: sono ${essentials.length}.` }
        : { tone: "ok", text: `${term} è essenziale: è l'unico implicante primo che copre il mintermine ${only}.` },
    };
  }
  const coveredCells = new Set(groups.flatMap(cubeCells));
  const left = ones(fn).filter((m) => !coveredCells.has(m)).length;
  if (left) return { ...next, feedback: { tone: "ok", text: `${term} aggiunto: restano da coprire ${plural(left, "uno", "uni")}.` } };
  const redundant = groups.find((g) => coversAllOnes(fn, groups.filter((o) => o !== g)));
  if (redundant) {
    return {
      ...next,
      feedback: {
        tone: "error",
        text: `Tutti gli 1 sono coperti, ma <b>${termHtml(redundant, fn.variables)}</b> è ridondante: gli altri raggruppamenti coprono già i suoi 1.`,
      },
    };
  }
  const literals = literalSum(groups);
  if (groups.length > minimum.terms) {
    return {
      ...next,
      feedback: { tone: "error", text: `Tutti gli 1 sono coperti con ${groups.length} termini, ma ne bastano ${minimum.terms}.` },
    };
  }
  if (literals > minimum.literals) {
    return {
      ...next,
      feedback: {
        tone: "error",
        text: `Il numero di termini è minimo, ma i letterali sono ${literals}: si può scendere a ${minimum.literals}.`,
      },
    };
  }
  return {
    ...next,
    feedback: {
      tone: "done",
      text: `Forma minima trovata: ${plural(groups.length, "termine", "termini")} e ${plural(literals, "letterale", "letterali")}.`,
    },
  };
}

export function reduce(state: KmapState, action: KmapAction): KmapState {
  switch (action.type) {
    case "toggle": {
      if (state.task === "explore") return state.step === 0 ? edit(state, action.cell) : probe(state, action.cell);
      if (state.revealed) return state;
      const selection = state.selection.includes(action.cell)
        ? state.selection.filter((c) => c !== action.cell)
        : [...state.selection, action.cell];
      return { ...state, selection, feedback: null };
    }
    case "add":
      return state.revealed ? state : add(state);
    case "deselect":
      return { ...state, selection: [], feedback: null };
    case "remove":
      return { ...state, groups: state.groups.filter((g) => g !== action.cube), feedback: null, revealed: false };
    case "task":
      return cleared({ ...state, task: action.task });
    case "next":
      if (state.step === LAST_STEP) return state;
      if (state.step === 0 && !state.fn.values.includes(1)) {
        return { ...state, feedback: { tone: "error", text: "La funzione non ha nessun 1: non c'è niente da coprire." } };
      }
      return { ...state, step: state.step + 1, selection: [], feedback: null };
    case "previous":
      return state.step === 0 ? state : { ...state, step: state.step - 1, selection: [], feedback: null };
    case "reveal": {
      const solution = targets(state);
      const text =
        state.task === "essentials" && !solution.length
          ? "Soluzione: questa funzione non ha implicanti primi essenziali."
          : `Soluzione: ${plural(solution.length, "raggruppamento", "raggruppamenti")}.`;
      return { ...state, groups: solution, selection: [], revealed: true, feedback: { tone: "info", text } };
    }
    case "reset":
      return cleared(state);
    case "random":
      return cleared({ ...state, fn: randomFunction(state.fn.variables, state.withDontCares, action.random) });
    case "dontcares":
      return { ...state, withDontCares: action.on };
  }
}

// ---- View --------------------------------------------------------------------

function variableHtml(name: string) {
  const [base, index] = name.split("_");
  return index === undefined ? `<var>${base}</var>` : `<var>${base}<sub>${index}</sub></var>`;
}

// Inside <svg>, HTML elements such as <var> and <sub> would end the SVG while parsing.
function variableSvg(name: string) {
  const [base, index] = name.split("_");
  return index === undefined ? base : `${base}<tspan baseline-shift="sub" font-size="70%">${index}</tspan>`;
}

export function termHtml(cube: string, variables: string[]) {
  const literals = termLiterals(cube, variables);
  if (!literals.length) return "1";
  return literals
    .map((l) => (l.negated ? `<span class="kmap-widget__neg">${variableHtml(l.name)}</span>` : variableHtml(l.name)))
    .join("");
}

function functionHtml(fn: KmapFunction) {
  const list = (value: 1 | "x") => fn.values.flatMap((v, m) => (v === value ? [m] : [])).join(", ");
  const dc = fn.values.includes("x") ? `, DC<sub>set</sub>(${list("x")})` : "";
  return `<var>f</var>(${fn.variables.map(variableHtml).join(", ")}) = ON<sub>set</sub>(${list(1)})${dc}`;
}

const CELL = 46;

function mapSvg(state: KmapState) {
  const { fn } = state;
  const n = fn.variables.length;
  const { rowBits, colBits, rows, cols } = layout(n);
  const left = 74;
  const top = 58;
  const width = left + cols.length * CELL + 12;
  const height = top + rows.length * CELL + 12;
  const code = (value: number, bits: number) => value.toString(2).padStart(bits, "0");
  const rowName = fn.variables.slice(0, rowBits).map(variableSvg).join("");
  const colName = fn.variables.slice(rowBits).map(variableSvg).join("");
  const names = (vars: string[]) => vars.map((v) => v.replace("_", "")).join("");
  const parts: string[] = [];
  parts.push(
    `<text class="kmap-widget__axis" x="${left + (cols.length * CELL) / 2}" y="${top - 34}" text-anchor="middle">${colName}</text>`,
    `<text class="kmap-widget__axis" x="${left - 56}" y="${top + (rows.length * CELL) / 2 + 5}" text-anchor="middle">${rowName}</text>`,
  );
  cols.forEach((c, i) =>
    parts.push(`<text class="kmap-widget__code" x="${left + i * CELL + CELL / 2}" y="${top - 12}" text-anchor="middle">${code(c, colBits)}</text>`),
  );
  rows.forEach((r, i) =>
    parts.push(`<text class="kmap-widget__code" x="${left - 10}" y="${top + i * CELL + CELL / 2 + 5}" text-anchor="end">${code(r, rowBits)}</text>`),
  );
  const assignment = (m: number) => `${names(fn.variables)} = ${code(m, n)}`;
  rows.forEach((_, r) =>
    cols.forEach((_, c) => {
      const m = cellAt(n, r, c);
      const v = fn.values[m];
      const selected = state.selection.includes(m);
      const hint = state.task === "explore" ? (state.step === 0 ? ", clic per cambiare valore" : ", clic per i dettagli") : "";
      const label = `Mintermine ${m}, ${assignment(m)}, valore ${v === "x" ? "indifferente" : v}${hint}`;
      parts.push(
        `<g class="kmap-widget__cell${selected ? " is-selected" : ""}" data-cell="${m}" role="button" tabindex="0" aria-pressed="${selected}" aria-label="${label}">` +
          `<rect x="${left + c * CELL}" y="${top + r * CELL}" width="${CELL}" height="${CELL}"/>` +
          `<text class="kmap-widget__index" x="${left + c * CELL + 4}" y="${top + r * CELL + 11}">${m}</text>` +
          `<text class="kmap-widget__value" x="${left + c * CELL + CELL / 2}" y="${top + r * CELL + CELL / 2 + 6}" text-anchor="middle">${v === "x" ? "–" : v}</text>` +
          `</g>`,
      );
    }),
  );
  const clip = `kmap-clip-${n}`;
  const groups = shownGroups(state).flatMap(({ cube, color, faded }, index) => {
    const inset = 4 + (index % 4) * 3;
    const classes = `kmap-widget__group${state.revealed ? " is-solution" : ""}${faded ? " is-faded" : ""}`;
    return groupRects(cube, n).map((g) => {
      const x0 = left + g.c0 * CELL + (g.openLeft ? -CELL / 2 : inset);
      const x1 = left + (g.c1 + 1) * CELL + (g.openRight ? CELL / 2 : -inset);
      const y0 = top + g.r0 * CELL + (g.openTop ? -CELL / 2 : inset);
      const y1 = top + (g.r1 + 1) * CELL + (g.openBottom ? CELL / 2 : -inset);
      return `<rect class="${classes}" style="--group: ${color}" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="10"/>`;
    });
  });
  return (
    `<svg class="kmap-widget__map" viewBox="0 0 ${width} ${height}" width="${width * 1.25}" height="${height * 1.25}" role="group" aria-label="Mappa di Karnaugh">` +
    `<defs><clipPath id="${clip}"><rect x="${left}" y="${top}" width="${cols.length * CELL}" height="${rows.length * CELL}"/></clipPath></defs>` +
    parts.join("") +
    `<g clip-path="url(#${clip})" pointer-events="none">${groups.join("")}</g>` +
    `</svg>`
  );
}

function progressHtml(state: KmapState) {
  const goal = targets(state);
  if (state.task === "cover") {
    const all = ones(state.fn);
    const coveredCells = new Set(state.groups.flatMap(cubeCells));
    return `Uni coperti: ${all.filter((m) => coveredCells.has(m)).length} di ${all.length}`;
  }
  if (state.task === "essentials" && !goal.length) return "Questa funzione non ha implicanti primi essenziali.";
  return `Trovati: ${state.groups.length} di ${goal.length}`;
}

const STEP_NAMES = ["Mappa", "Implicanti primi", "Essenziali", "Copertura minima"];

/** Explanation of the current step of the explore tab, ending with the question to think about. */
function stepText(state: KmapState) {
  const { fn } = state;
  if (state.step === 0) {
    return "Modifica la funzione con un clic sulle celle (0 → 1 → –), poi premi «Avanti» per applicare il metodo un passo alla volta.";
  }
  const { primes, essentials, minimum } = analyze(fn);
  const ask = (question: string) => ` <i>Prima di andare avanti:</i> ${question} Clicca una cella per verificarlo.`;
  if (state.step === 1) {
    return (
      `<b>Passo 1 · implicanti primi.</b> I raggruppamenti di 1 (e di –) più grandi possibile, non contenuti in nessun altro: ` +
      `${primes.length === 1 ? "c'è 1 implicante primo" : `sono ${primes.length}`}.` +
      ask("quali 1 sono coperti da un solo implicante primo?")
    );
  }
  if (state.step === 2) {
    const head = "<b>Passo 2 · essenziali.</b> Un implicante primo è essenziale se è l'unico a coprire almeno un 1";
    if (!essentials.length) return `${head}: questa funzione non ne ha, quindi gli 1 vanno coperti scegliendo fra i primi.${ask("quali primi conviene scegliere?")}`;
    if (coversAllOnes(fn, essentials)) return `${head}: qui gli essenziali, in colore pieno, coprono già tutti gli 1.`;
    return `${head}: qui ${essentials.length === 1 ? "ce n'è 1" : `sono ${essentials.length}`}, in colore pieno.${ask("quali 1 restano scoperti, e quale primo li copre col minor numero di letterali?")}`;
  }
  return (
    `<b>Passo 3 · copertura minima.</b> Agli essenziali si aggiungono i primi che coprono gli 1 rimasti, col minor numero di termini e poi di letterali: ` +
    `${plural(minimum.terms, "termine", "termini")} e ${plural(minimum.literals, "letterale", "letterali")}.`
  );
}

function sideHtml(state: KmapState) {
  const { fn } = state;
  const explore = state.task === "explore";
  const shown = shownGroups(state);
  const items = shown
    .map(
      ({ cube, color, essential }) =>
        `<li><span class="kmap-widget__swatch" style="--group: ${color}"></span>` +
        `<span class="kmap-widget__term">${termHtml(cube, fn.variables)}</span>` +
        (explore
          ? essential ? `<span class="kmap-widget__tag">essenziale</span>` : ""
          : `<button type="button" data-action="remove" data-cube="${cube}" aria-label="Rimuovi ${termText(cube, fn.variables)}">×</button>`) +
        `</li>`,
    )
    .join("");
  const final = explore ? state.step === LAST_STEP : shown.length > 0;
  const sum = final ? `<p class="kmap-widget__sum"><var>f</var> = ${shown.map((g) => termHtml(g.cube, fn.variables)).join(" + ")}</p>` : "";
  const progress = explore ? `Passo ${state.step} di ${LAST_STEP} · ${STEP_NAMES[state.step]}` : progressHtml(state);
  return `<div class="kmap-widget__side"><p class="kmap-widget__progress">${progress}</p><ol class="kmap-widget__groups">${items}</ol>${sum}</div>`;
}

function actionsHtml(state: KmapState) {
  const random =
    `<button type="button" data-action="random">Nuova funzione</button>` +
    `<label><input type="checkbox" data-action="dontcares"${state.withDontCares ? " checked" : ""}> con indifferenze</label>`;
  if (state.task === "explore") {
    return (
      `<button type="button" data-action="previous"${state.step === 0 ? " disabled" : ""}>Indietro</button>` +
      `<button type="button" class="is-primary" data-action="next"${state.step === LAST_STEP ? " disabled" : ""}>Avanti</button>` +
      random
    );
  }
  return (
    `<button type="button" class="is-primary" data-action="add"${state.revealed ? " disabled" : ""}>Aggiungi</button>` +
    `<button type="button" data-action="deselect"${state.selection.length ? "" : " disabled"}>Deseleziona</button>` +
    `<button type="button" data-action="reveal">Mostra soluzione</button>` +
    `<button type="button" data-action="reset">Ricomincia</button>` +
    random
  );
}

export function renderKmapWidget(state: KmapState) {
  const { fn } = state;
  const explore = state.task === "explore";
  const tabs = MODES.map(
    (task) =>
      `<button type="button" role="tab" aria-selected="${task === state.task}" data-action="task" data-task="${task}">${TASK_LABELS[task]}</button>`,
  ).join("");
  const feedback = state.feedback
    ? `<p class="kmap-widget__feedback is-${state.feedback.tone}" role="status">${state.feedback.text}</p>`
    : `<p class="kmap-widget__feedback" role="status"></p>`;
  return (
    `<header class="kmap-widget__header"><p class="kmap-widget__eyebrow">${explore ? "Esplora" : "Esercitati"} · mappe di Karnaugh</p>` +
    `<div class="kmap-widget__tabs" role="tablist">${tabs}</div></header>` +
    `<p class="kmap-widget__function">${functionHtml(fn)}</p>` +
    `<p class="kmap-widget__goal">${explore ? stepText(state) : GOALS[state.task as Task]}</p>` +
    `<div class="kmap-widget__board">${mapSvg(state)}${sideHtml(state)}</div>` +
    feedback +
    `<div class="kmap-widget__actions">${actionsHtml(state)}</div>`
  );
}

const escapeAttribute = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** Page markup of a widget: rendered in its initial state, with the spec for mountKmapWidgets. */
export function renderKmapHost(spec: KmapSpec) {
  return (
    `<section class="kmap-widget" data-kmap="${escapeAttribute(JSON.stringify(spec))}" aria-label="Esercizio interattivo sulle mappe di Karnaugh">` +
    `<div class="kmap-widget__inner">${renderKmapWidget(initialState(spec))}</div></section>`
  );
}

// ---- Page --------------------------------------------------------------------

function actionOf(target: Element, event: Event): KmapAction | null {
  const cell = target.closest<SVGElement>("[data-cell]");
  if (cell) return { type: "toggle", cell: Number(cell.dataset.cell) };
  const control = target.closest<HTMLElement>("[data-action]");
  if (!control) return null;
  const action = control.dataset.action;
  if (action === "dontcares") return event.type === "change" ? { type: "dontcares", on: (control as HTMLInputElement).checked } : null;
  if (event.type !== "click") return null;
  if (action === "task") return { type: "task", task: control.dataset.task as Mode };
  if (action === "remove") return { type: "remove", cube: control.dataset.cube! };
  if (
    action === "add" || action === "deselect" || action === "reveal" || action === "reset" || action === "random" ||
    action === "next" || action === "previous"
  ) {
    return { type: action };
  }
  return null;
}

// Selector of the focused control, to give it focus back after a render.
function focusKey(element: Element | null) {
  if (!element) return null;
  const cell = element.closest<SVGElement>("[data-cell]");
  if (cell) return `[data-cell="${cell.dataset.cell}"]`;
  const control = element.closest<HTMLElement>("[data-action]");
  if (!control) return null;
  const extra = control.dataset.task ? `[data-task="${control.dataset.task}"]` : "";
  return `[data-action="${control.dataset.action}"]${extra}`;
}

export function mountKmapWidgets(root: ParentNode = document) {
  for (const host of root.querySelectorAll<HTMLElement>(".kmap-widget[data-kmap]")) {
    const inner = host.querySelector<HTMLElement>(".kmap-widget__inner")!;
    let state = initialState(JSON.parse(host.dataset.kmap!));
    const dispatch = (action: KmapAction) => {
      const key = focusKey(document.activeElement && host.contains(document.activeElement) ? document.activeElement : null);
      state = reduce(state, action);
      inner.innerHTML = renderKmapWidget(state);
      if (key) inner.querySelector<HTMLElement | SVGElement>(key)?.focus();
    };
    const handle = (event: Event) => {
      const action = actionOf(event.target as Element, event);
      if (action) dispatch(action);
    };
    host.addEventListener("click", handle);
    host.addEventListener("change", handle);
    host.addEventListener("keydown", (event) => {
      const cell = (event.target as Element).closest?.("[data-cell]");
      if (cell && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        dispatch({ type: "toggle", cell: Number((cell as SVGElement).dataset.cell) });
      }
    });
  }
}
