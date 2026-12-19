import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeck, type Card } from '../src/core/cards';
import { Rng } from '../src/core/rng';
import {
  advance,
  compare,
  deal,
  kind,
  legal,
  sum,
  validate,
  view,
  victor,
  type State,
  type Action,
} from '../src/rules';
import { choose } from '../src/ai';
import { game } from '../src/game';
import { Table } from '../src/core/table';
function cards(...ranks: number[]) {
  const deck = createDeck();
  return ranks.map(
    (r) =>
      deck.splice(
        deck.findIndex((c) => c.rank === r),
        1,
      )[0],
  );
}
const play = (cs: Card[]): Action => ({ type: 'play', ids: cs.map((c) => c.id) });
const pass: Action = { type: 'pass' };
const chips = (s: State) => s.won.map(sum);
test('合法牌型及压牌顺序', () => {
  for (const a of [
    [3, 3, 3, 4],
    [3, 3, 3, 4, 4],
    [4, 5, 6, 7, 8],
    [7, 7, 4, 4],
    [5, 5, 5, 5, 2],
  ])
    assert.equal(kind(cards(...a)), 0);
  for (const [a, b] of [
    [[3], [13]],
    [
      [3, 3],
      [13, 13],
    ],
    [[4, 4, 4], [7]],
    [
      [4, 4, 4],
      [7, 7],
    ],
    [
      [3, 3, 3],
      [13, 13, 13],
    ],
    [
      [4, 4, 4, 4],
      [7, 7, 7],
    ],
    [
      [16, 17],
      [7, 7, 7, 7],
    ],
    [
      [7, 16, 5, 2, 3],
      [16, 17],
    ],
  ])
    assert.ok(compare(cards(...a), cards(...b)) > 0);
  assert.equal(compare(cards(4, 4), cards(7)), 0);
  assert.equal(compare(cards(7, 16, 5, 2, 3), cards(7, 17, 5, 2, 3)), 0);
});
test('连续压牌、收分、先补及空手自动不要', () => {
  const s = deal(1, 0);
  s.hands = [cards(10, 10, 5, 5, 6), cards(13, 13, 4, 4, 4)];
  const first = s.deck[0];
  let x = s;
  for (const n of [2, 2, 2, 3]) x = advance(x, x.turn, play(x.hands[x.turn].slice(0, n)));
  assert.equal(x.turn, 0);
  x = advance(x, 0, pass);
  assert.deepEqual(chips(x), [0, 50]);
  assert.equal(x.turn, 1);
  assert.ok(x.hands[1].includes(first));
  assert.equal(x.discard.length, 3);
  s.hands = [cards(3, 3), cards(4, 4, 4)];
  x = advance(s, 0, play(s.hands[0]));
  assert.equal(x.turn, 1);
  assert.equal(x.log.length, 0);
  x = advance(x, 1, play(x.hands[1]));
  assert.equal(x.log[0].winner, 1);
});
test('抽牌堆刚好用尽与历史回补', () => {
  for (const left of [4, 5]) {
    const s = deal(2, 0);
    s.deck = s.deck.slice(0, left);
    s.plays = [
      { seat: 1, cards: cards(13, 13) },
      { seat: 0, cards: cards(4, 4, 4) },
    ];
    s.turn = 1;
    s.hands = s.hands.map((h, i) => h.slice(0, i + 2));
    const x = advance(s, 1, pass);
    assert.ok(x.blind);
    assert.equal(x.discard.length, left - 2);
    assert.deepEqual(
      x.hands.map((h) => h.length),
      [5, 5],
    );
    assert.deepEqual(chips(x), [20, 0]);
    assert.equal(x.turn, 0);
  }
});
test('强制拆炸跟对，暗牌视图不暴露牌面或类型，允许另选合法对子', () => {
  const s = deal(1, 0);
  s.blind = true;
  s.deck = [];
  s.hands = [cards(13, 13, 5, 9, 6), cards(7, 7, 7, 13, 4)];
  const x = advance(s, 0, play(s.hands[0].slice(0, 2)));
  const v = view(x, 1);
  assert.equal(v.facedown, 2);
  assert.deepEqual(v.plays[0].cards, []);
  const alt = { ...x, plays: [{ seat: 0, cards: cards(16, 17) }] };
  assert.deepEqual(v, view(alt, 1));
  assert.deepEqual(choose(v), choose(view(alt, 1)));
  assert.ok(validate(v, play(v.hand.slice(3))));
  assert.ok(validate(v, pass));
  assert.equal(legal(v).length, 3);
  v.hand = cards(16, 17, 4, 4, 13);
  assert.equal(legal(v).length, 2);
});
test('闷牌判例、散牌、同大小各收分与保留先手', () => {
  for (const [a, b, win, pts] of [
    [[13, 13], [3, 3], 1, [0, 20]],
    [[13, 13], [16, 17], 1, [0, 20]],
    [[7, 7], [5, 10], 0, [15, 0]],
    [[4, 4, 4], [7, 7, 3], 0, [0, 0]],
    [[4, 4, 4], [13, 13, 13], 1, [0, 30]],
    [[7, 7, 7, 7], [16, 17, 3, 3], 0, [0, 0]],
    [[13, 13], [13, 13], null, [20, 20]],
    [[7, 16, 5, 2, 3], [7, 17, 5, 2, 3], null, [5, 5]],
  ] as [number[], number[], number | null, number[]][]) {
    let s = deal(3, 0);
    s.blind = true;
    s.hands = [cards(...a), cards(...b)];
    for (const i of [0, 1]) {
      const act = play(s.hands[i]);
      assert.equal(validate(view(s, i), act), null);
      s = advance(s, i, act);
    }
    assert.ok(s.over);
    assert.deepEqual(chips(s), pts);
    assert.equal(s.log[0].winner, win);
    assert.equal(s.turn, win ?? 0);
  }
});
test('固定局面符合玩家经验', () => {
  for (const [hand, other, expected] of [
    [[7, 5, 3, 8, 4], [14], [3]],
    [
      [7, 7, 7, 8, 4],
      [13, 13],
      [7, 7],
    ],
    [[7, 3, 13, 10, 4], [], [4]],
    [[7, 13, 10, 9, 4], [5], []],
    [[17, 16, 13, 8, 4], [2], []],
    [[13, 13, 7, 3, 4], [], [4]],
    [[7, 7, 3, 13, 10], [], [10]],
    [[8, 8, 8, 4, 6], [5], []],
    [[8, 8, 8, 4, 6], [13], [8, 8, 8]],
  ]) {
    const s = deal(10, 0);
    s.hands[0] = cards(...hand);
    if (other.length) s.plays = [{ seat: 1, cards: cards(...other) }];
    const action = choose(view(s, 0));
    assert.deepEqual(
      action.type === 'pass'
        ? []
        : s.hands[0].filter((c) => action.ids.includes(c.id)).map((c) => c.rank),
      expected,
    );
  }
});
test('1000 局逐步检查 54 张实体牌、分数守恒、合法决策、确定性与终局', () => {
  for (let i = 0; i < 1000; i++) {
    const rng = new Rng(i);
    const table = new Table(
      game,
      [0, 1].map(() => ({ name: 'test', isBot: true })),
      {},
      { manual: true, seed: i },
    );
    while (!table.isOver()) {
      const before = table.state;
      assert.ok(before.step < 150);
      const seat = before.turn,
        v = table.view(seat);
      const act: Action =
        i % 2
          ? choose(v, rng)
          : rng.pick([...legal(v).map(play), ...(!v.blind && v.plays.length ? [pass] : [])]);
      assert.equal(table.act(seat, act), null);
      const s = table.state;
      if (i < 5) assert.deepEqual(s, advance(before, seat, act));
      const all = [
        ...s.deck,
        ...s.discard,
        ...s.hands.flat(),
        ...s.won.flat(),
        ...s.plays.flatMap((p) => p.cards),
      ];
      assert.equal(all.length, 54);
      assert.equal(new Set(all.map((c) => c.id)).size, 54);
      assert.equal(sum(all), 100);
      assert.equal(sum(s.discard), 0);
      assert.ok(s.hands.every((h) => h.length <= 5));
    }
    assert.equal(sum(table.state.won.flat()), 100);
    assert.equal(table.state.won.flat().length, 12);
    assert.equal(table.state.hands.flat().length, 0);
    assert.ok(table.state.blind);
    assert.equal(victor(table.state) === undefined, chips(table.state)[0] === 50);
  }
});
