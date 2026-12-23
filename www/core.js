/* Slosh: the rules, the levels and the solver. No drawing here, so it also runs under Node for the tests.
   A bottle is an array of colour numbers from the bottom up. Nothing here changes a bottle in place. */
const Core = (() => {
  'use strict';
  const CAP = 4, MAX_COLORS = 12;

  const top = (b) => b[b.length - 1];
  const isDone = (b) => b.length === CAP && b.every((c) => c === b[0]);
  const isWon = (bottles) => bottles.every((b) => !b.length || isDone(b));
  const sortedCount = (bottles) => bottles.filter(isDone).length;
  // How many layers on top share one colour
  function topRun(b) { let n = 0; while (n < b.length && b[b.length - 1 - n] === top(b)) n++; return n; }

  // How many layers would move from bottle `a` to bottle `b`; 0 means the pour is not allowed.
  function pourSize(bottles, a, b) {
    const from = bottles[a], to = bottles[b];
    if (a === b || !from?.length || !to || to.length >= CAP || isDone(from)) return 0;
    if (to.length && top(to) !== top(from)) return 0;
    return Math.min(topRun(from), CAP - to.length);
  }
  function shift(bottles, a, b, n) {
    const next = bottles.slice(), cut = bottles[a].length - n;
    next[b] = bottles[b].concat(bottles[a].slice(cut)); next[a] = bottles[a].slice(0, cut);
    return next;
  }
  // Pours that get you somewhere. Moving a single-colour bottle into an empty one changes nothing, and with
  // four layers of each colour, pouring only part of a run never opens up anything a full pour could not.
  function usefulPours(bottles) {
    const out = [], empty = bottles.findIndex((b) => !b.length);
    for (let a = 0; a < bottles.length; a++) {
      const from = bottles[a];
      if (!from.length || isDone(from)) continue;
      const run = topRun(from);
      for (let b = 0; b < bottles.length; b++) {
        if (!bottles[b].length && (b !== empty || run === from.length)) continue; // all empty bottles are alike
        if (pourSize(bottles, a, b) === run) out.push([a, b, run]);
      }
    }
    return out;
  }

  // ---- Solver: weighted A*. Finds a short way to finish, though not always the shortest. ----
  // `sure` is false when it gave up at the limit, so a missing path may still exist.
  const runsIn = (bottles) => bottles.reduce((sum, b) => sum + b.reduce((n, c, i) => n + (i === 0 || b[i - 1] !== c), 0), 0);
  const keyOf = (bottles) => bottles.map((b) => String.fromCharCode(...b.map((c) => 64 + c))).sort().join('|');
  function solve(start, limit = 30000) {
    const colors = new Set(start.flat()).size, seen = new Set([keyOf(start)]), buckets = [];
    // Each pour removes at most one colour boundary, so this many are still needed at the very least
    const left = (bottles) => runsIn(bottles) - colors;
    let low = 0, tried = 0;
    const add = (node) => { const f = node.depth + 2 * left(node.bottles); (buckets[f] ||= []).push(node); low = Math.min(low, f); };
    add({ bottles: start, depth: 0, from: null, pour: null });
    for (;;) {
      while (low < buckets.length && !buckets[low]?.length) low++;
      if (low >= buckets.length) return { path: null, sure: true };
      const node = buckets[low].pop();
      if (isWon(node.bottles)) {
        const path = [];
        for (let n = node; n.pour; n = n.from) path.unshift(n.pour);
        return { path, sure: true };
      }
      if (++tried > limit) return { path: null, sure: false };
      for (const [a, b, n] of usefulPours(node.bottles)) {
        const bottles = shift(node.bottles, a, b, n), key = keyOf(bottles);
        if (seen.has(key)) continue;
        seen.add(key);
        add({ bottles, depth: node.depth + 1, from: node, pour: [a, b] });
      }
    }
  }

  // ---- Levels: the same number always gives the same level ----
  function dice(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Climbs quickly at first, then slowly. Every fifth level is a tough one, with a breather after it.
  function colorsFor(level) {
    if (level < 3) return level + 1;
    const wave = level % 5 === 0 ? 1 : level % 5 === 1 ? -1 : 0;
    return Math.max(3, Math.min(MAX_COLORS, Math.floor(2.4 + Math.sqrt(level) * 1.1) + wave));
  }
  function shuffle(list, random) {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    return list;
  }
  function makeLevel(level) {
    const colors = colorsFor(level);
    for (let attempt = 0; ; attempt++) {
      const random = dice(level * 7919 + attempt * 104729);
      const palette = shuffle(Array.from({ length: MAX_COLORS }, (_, i) => i + 1), random).slice(0, colors);
      const layers = shuffle(palette.flatMap((c) => Array(CAP).fill(c)), random);
      const bottles = Array.from({ length: colors }, (_, i) => layers.slice(i * CAP, (i + 1) * CAP));
      bottles.push([]); if (colors > 2) bottles.push([]);
      if (!bottles.some(isDone) && solve(bottles).path) return bottles;
    }
  }

  // ---- A game in progress ----
  // `helped` is set by an undo, a hint, the extra bottle or starting over; a level without any is a clean one.
  const newGame = (level, helped = false) => ({ level, bottles: makeLevel(level), history: [], extra: false, undos: 0, helped });
  function play(game, a, b) {
    const n = isWon(game.bottles) ? 0 : pourSize(game.bottles, a, b);
    return n ? { ...game, bottles: shift(game.bottles, a, b, n), history: [...game.history, [a, b, n]] } : null;
  }
  function undo(game) {
    const last = game.history.at(-1);
    if (!last) return null;
    const [a, b, n] = last;
    return { ...game, bottles: shift(game.bottles, b, a, n), history: game.history.slice(0, -1), undos: game.undos + 1, helped: true };
  }
  const addBottle = (game) => (game.extra ? null : { ...game, bottles: [...game.bottles, []], extra: true, helped: true });
  const isStuck = (game) => !isWon(game.bottles) && !usefulPours(game.bottles).length;

  // Only the pours are saved. Playing them again proves the save is sound; anything odd starts the level afresh.
  const pack = ({ level, history, extra, undos, helped }) => ({ level, history: history.map(([a, b]) => [a, b]), extra, undos, helped });
  function restore(data) {
    const level = Number.isSafeInteger(data?.level) && data.level > 0 ? data.level : 1;
    let game = newGame(level, !!data?.helped);
    if (!Array.isArray(data?.history)) return game;
    if (data.extra) game = addBottle(game);
    for (const pour of data.history) {
      game = Array.isArray(pour) ? play(game, pour[0], pour[1]) : null;
      if (!game) return newGame(level, true);
    }
    return { ...game, undos: Number.isSafeInteger(data.undos) && data.undos > 0 ? data.undos : 0 };
  }

  return { CAP, MAX_COLORS, isDone, isWon, sortedCount, topRun, pourSize, shift, usefulPours, solve, colorsFor, makeLevel, newGame, play, undo, addBottle, isStuck, pack, restore };
})();
if (typeof module !== 'undefined') module.exports = Core;
