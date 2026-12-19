import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck } from '../src/core/cards';
import { deal, view, advance } from '../src/rules';
import { cues } from '../src/lib/cues';

test('声音只随成功出牌变化，房间同步和回座不重复发声', () => {
  const s = deal(10, 0);
  s.hands[0] = createDeck().filter((c) => c.rank === 13);
  s.hands[1] = createDeck()
    .filter((c) => c.rank === 7)
    .slice(0, 2);
  const x = advance(s, 0, { type: 'play', ids: s.hands[0].slice(0, 2).map((c) => c.id) });
  const y = advance(x, 1, { type: 'pass' });
  for (const i of [0, 1]) {
    const start = view(s, i),
      a = view(x, i),
      b = view(y, i);
    assert.deepEqual(cues(undefined, start), [{ effect: 'deal' }]);
    assert.deepEqual(cues(start, a), [{ effect: 'pair' }]);
    assert.equal(cues(a, b)[0].call, 'pass');
    assert.deepEqual(
      cues(a, b).map((c) => c.effect),
      ['pass', 'chip', 'draw'],
    );
    assert.deepEqual(cues(b, b), []);
    assert.deepEqual(cues(undefined, b), []);
    assert.deepEqual(cues(start, b), []);
  }
});
test('自己无牌可管时播要不起，对手听到的过牌声不泄露手牌', () => {
  const s = deal(11, 0);
  s.hands[0] = createDeck().filter((c) => c.rank === 7);
  s.hands[1] = createDeck()
    .filter((c) => c.rank === 4)
    .slice(0, 1);
  const a = advance(s, 0, { type: 'play', ids: [s.hands[0][0].id] });
  const b = advance(a, 1, { type: 'pass' });
  assert.equal(cues(view(a, 1), view(b, 1))[0].call, 'cannot');
  assert.equal(cues(view(a, 0), view(b, 0))[0].call, 'pass');
});
test('管上报大你，炸弹优先，即使空手直接结算也只报一次', () => {
  for (const n of [1, 2, 3]) {
    const s = deal(12, 0);
    s.hands[0] = createDeck()
      .filter((c) => c.rank === 4)
      .slice(0, Math.min(2, n));
    s.hands[1] = createDeck()
      .filter((c) => c.rank === 7)
      .slice(0, n);
    const a = advance(s, 0, { type: 'play', ids: s.hands[0].map((c) => c.id) });
    const b = advance(a, 1, { type: 'play', ids: a.hands[1].map((c) => c.id) });
    for (const i of [0, 1]) {
      assert.deepEqual(
        cues(view(a, i), view(b, i))
          .filter((c) => c.call)
          .map((c) => c.call),
        [n === 3 ? 'bomb' : 'beat'],
      );
    }
  }
});
test('各类炸弹共用自带爆炸声的录音，先出单张只放落牌声', () => {
  const cases = [
    [[7], undefined],
    [[5, 5, 5], 'bomb'],
    [[7, 7, 7, 7], 'four'],
    [[16, 17], 'rocket'],
    [[7, 16, 5, 2, 3], 'ultimate'],
  ] as const;
  for (const [ranks, call] of cases) {
    const s = deal(7, 0);
    const deck = createDeck();
    s.hands[0] = ranks.map(
      (rank) =>
        deck.splice(
          deck.findIndex((c) => c.rank === rank),
          1,
        )[0],
    );
    const x = advance(s, 0, { type: 'play', ids: s.hands[0].map((c) => c.id) });
    for (const i of [0, 1]) {
      const [cue] = cues(view(s, i), view(x, i));
      assert.equal(cue.effect, call ?? 'play');
      assert.equal(cue.call, call ? 'bomb' : undefined);
    }
  }
});
test('扣下王炸和普通对子声音相同，翻牌以后才能听到炸弹和胜负', () => {
  for (const joker of [true, false]) {
    const s = deal(22, 0);
    s.blind = true;
    s.hands = [
      createDeck()
        .filter((c) => (joker ? c.suit === 'J' : c.rank === 7))
        .slice(0, 2),
      createDeck()
        .filter((c) => c.rank === 13)
        .slice(0, 2),
    ];
    const x = advance(s, 0, { type: 'play', ids: s.hands[0].map((c) => c.id) });
    const y = advance(x, 1, { type: 'play', ids: s.hands[1].map((c) => c.id) });
    for (const i of [0, 1]) {
      assert.deepEqual(cues(view(s, i), view(x, i)), [{ effect: 'cover' }]);
      const reveal = cues(view(x, i), view(y, i));
      assert.ok(reveal.every((c) => !c.call));
      assert.deepEqual(
        reveal.map((c) => c.effect),
        ['flip', ...(joker ? ['rocket'] : []), 'chip', i ? 'lose' : 'win'],
      );
    }
  }
});
