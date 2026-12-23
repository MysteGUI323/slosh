const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../www/core.js');
const { CAP } = Core;
const game = (bottles) => ({ level: 1, bottles, history: [], extra: false, undos: 0, helped: false });

test('only matching colours or empty bottles accept a pour', () => {
  const b = [[1, 2], [2], [1], [], [3, 3, 3, 3], [1, 1, 1, 2]];
  assert.equal(Core.pourSize(b, 0, 1), 1);
  assert.equal(Core.pourSize(b, 0, 2), 0);
  assert.equal(Core.pourSize(b, 0, 3), 1);
  assert.equal(Core.pourSize(b, 0, 0), 0);
  assert.equal(Core.pourSize(b, 3, 0), 0, 'nothing to pour');
  assert.equal(Core.pourSize(b, 4, 3), 0, 'finished bottles stay put');
  assert.equal(Core.pourSize(b, 0, 5), 0, 'full');
  assert.equal(Core.pourSize(b, 0, 99), 0);
});

test('a pour moves the whole top run, or as much as fits', () => {
  assert.deepEqual(Core.play(game([[1, 2, 2], [2], []]), 0, 1).bottles, [[1], [2, 2, 2], []]);
  assert.deepEqual(Core.play(game([[1, 2, 2], [3, 3, 2], []]), 0, 1).bottles, [[1, 2], [3, 3, 2, 2], []]);
});

test('undo puts back exactly what was poured, all the way to the start', () => {
  let g = Core.newGame(12);
  const start = g.bottles;
  for (const [a, b] of Core.solve(start).path.slice(0, 9)) g = Core.play(g, a, b);
  while (g.history.length) g = Core.undo(g);
  assert.deepEqual(g.bottles, start);
  assert.equal(g.undos, 9); assert.equal(g.helped, true);
  assert.equal(Core.undo(g), null);
});

test('winning needs every bottle to be empty or full of one colour', () => {
  assert.ok(Core.isWon([[1, 1, 1, 1], []]));
  assert.ok(!Core.isWon([[1, 1, 1], [1]]));
  assert.ok(!Core.isWon([[1, 1, 2, 2], [2, 2, 1, 1]]));
});

test('stuck means no pour helps, and an extra bottle gets you out once', () => {
  const g = game([[1, 2, 1, 2], [2, 1, 2, 1]]);
  assert.ok(Core.isStuck(g));
  const more = Core.addBottle(g);
  assert.ok(!Core.isStuck(more)); assert.equal(Core.addBottle(more), null);
});

test('the solver tells a dead end from a way out', () => {
  assert.deepEqual(Core.solve([[1, 2, 1, 2], [2, 1, 2, 1]]), { path: null, sure: true });
  assert.deepEqual(Core.solve([[1, 1, 1], [1]]).path.length, 1);
});

test('levels are fair: right counts, none pre-sorted, solvable by playing the solution', () => {
  for (let level = 1; level <= 300; level++) {
    let g = Core.newGame(level);
    const counts = {};
    for (const c of g.bottles.flat()) counts[c] = (counts[c] || 0) + 1;
    assert.equal(Object.keys(counts).length, Core.colorsFor(level));
    assert.ok(Object.values(counts).every((n) => n === CAP));
    assert.equal(Core.sortedCount(g.bottles), 0);
    for (const [a, b] of Core.solve(g.bottles).path) { g = Core.play(g, a, b); assert.ok(g, `illegal pour in level ${level}`); }
    assert.ok(Core.isWon(g.bottles), `level ${level}`);
  }
});

test('levels start small, grow, and are the same every time', () => {
  assert.equal(Core.colorsFor(1), 2); assert.equal(Core.colorsFor(2), 3);
  assert.ok(Core.colorsFor(10) > Core.colorsFor(4)); assert.equal(Core.colorsFor(500), Core.MAX_COLORS + 0);
  assert.deepEqual(Core.makeLevel(37), Core.makeLevel(37));
  assert.notDeepEqual(Core.makeLevel(37), Core.makeLevel(38));
});

test('a saved game comes back as it was, and a broken one starts the level again', () => {
  let g = Core.addBottle(Core.newGame(8));
  for (const [a, b] of Core.solve(g.bottles).path.slice(0, 5)) g = Core.play(g, a, b);
  g = Core.undo(g);
  assert.deepEqual(Core.restore(JSON.parse(JSON.stringify(Core.pack(g)))), g);
  assert.deepEqual(Core.restore({ level: 8, history: [[0, 0]] }).bottles, Core.makeLevel(8));
  for (const junk of [null, 5, {}, { level: -2 }, { level: 'x', history: 3 }]) assert.equal(Core.restore(junk).level, 1);
});
