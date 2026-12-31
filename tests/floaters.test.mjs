// Pop-up messages: always whole on screen and never on top of each other.
import assert from 'node:assert/strict';
import { admitFloater, placeFloater } from '../src/ui/floaters.js';

const view = { left: 8, right: 1272, top: 144, bottom: 576 };
const inside = b => b.x - b.w / 2 >= view.left - 1e-6 && b.x + b.w / 2 <= view.right + 1e-6 && b.y - b.h / 2 >= view.top - 1e-6 && b.y + b.h / 2 <= view.bottom + 1e-6;
const overlap = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;

// the fine for running a police stop, wider than the old fixed margin, off the left edge
assert.ok(inside(placeFloater({ x: -300, y: 300, w: 420, h: 44 }, [], view)));
// a message that fits where it is stays there
assert.deepEqual((({ x, y }) => ({ x, y }))(placeFloater({ x: 600, y: 300, w: 200, h: 40 }, [], view)), { x: 600, y: 300 });
// wider than the screen: centred, not pushed to one side
assert.equal(placeFloater({ x: 0, y: 300, w: 2000, h: 40 }, [], view).x, 640);

let s = 9; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
for (let n = 0; n < 500; n++) {
  const placed = [];
  for (let i = 0; i < 6; i++) {
    const b = placeFloater({ x: 500 + rnd() * 200, y: 250 + rnd() * 60, w: 120 + rnd() * 300, h: 30 + rnd() * 30 }, placed, view);
    assert.ok(b.free && inside(b));
  }
  for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) assert.ok(!overlap(placed[i], placed[j]), `messages overlap (round ${n})`);
}

// messages never pile up: a repeat is counted on the one already there, and only two stay
const list = [];
const show = (text, bubble = false, max = 2) => {
  const { same, drop } = admitFloater(list, text, bubble, max);
  if (same) { same.n++; return; }
  for (const d of drop) list.splice(list.indexOf(d), 1);
  list.push({ text, bubble, n: 1 });
};
show('Farol: já era'); show('Farol: já era');
assert.deepEqual(list, [{ text: 'Farol: já era', bubble: false, n: 2 }]);
show('Olha a água!', true); show('Furou a blitz'); show('Furou o pedágio');
assert.deepEqual(list.filter(f => !f.bubble).map(f => f.text), ['Furou a blitz', 'Furou o pedágio'], 'the oldest notice makes room');
assert.equal(list.filter(f => f.bubble).length, 1, 'a notice does not push out someone talking');
show('Moço, compra?', true, 1);
assert.deepEqual(list.filter(f => f.bubble).map(f => f.text), ['Moço, compra?'], 'one person talking at a time on a phone');
console.log('all pop-up message checks passed');
