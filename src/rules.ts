import { createDeck, sortCards, pickCards, type Card } from './core/cards';
import { Rng } from './core/rng';

export const ranks = [4, 6, 8, 9, 10, 11, 12, 13, 14, 3, 2, 5, 16, 17, 7];
export const strength = (c: Card) => ranks.indexOf(c.rank);
export const point = (c: Card) => (c.rank === 5 ? 5 : c.rank === 10 || c.rank === 13 ? 10 : 0);
export const sum = (cards: Card[]) => cards.reduce((n, c) => n + point(c), 0);
export const labels = ['散牌', '单张', '对子', '三炸', '四炸', '王炸', '炸中炸'];
export function kind(cards: Card[]) {
  const n = cards.length;
  if (!n) return 0;
  if (
    n === 5 &&
    [7, 5, 2, 3].every((r) => cards.some((c) => c.rank === r)) &&
    cards.some((c) => c.suit === 'J')
  )
    return 6;
  if (n === 2 && cards.every((c) => c.suit === 'J')) return 5;
  return n <= 4 && cards.every((c) => c.rank === cards[0].rank) ? n : 0;
}
// 返回正数表示前一手胜。单张与对子不跨型比较，闷牌的散牌只会出现在跟牌方。
export function compare(a: Card[], b: Card[]) {
  const x = kind(a),
    y = kind(b);
  if (x !== y) return x * y === 2 ? 0 : x - y;
  return x === 0 || x >= 5 ? 0 : strength(a[0]) - strength(b[0]);
}

export type Action = { type: 'pass' } | { type: 'play'; ids: number[] };
type Play = { seat: number; cards: Card[] };
type Round = { blind: boolean; plays: Play[]; winner: number | null; gain: number[] };
type Common = {
  blind: boolean;
  over: boolean;
  turn: number;
  step: number;
  log: Round[];
  won: Card[][];
};
export type State = Common & {
  hands: Card[][];
  deck: Card[];
  discard: Card[];
  plays: Play[];
  rng: number;
};
export type View = Common & {
  me: number;
  hand: Card[];
  counts: number[];
  left: number;
  plays: Play[];
  facedown: number;
};
export function deal(seed: number, first?: number): State {
  const rng = new Rng(seed);
  const deck = rng.shuffle(createDeck());
  const hands = [0, 1].map(() => sortCards(deck.splice(0, 5), strength));
  return {
    hands,
    deck,
    turn: first ?? rng.int(2),
    rng: rng.state,
    discard: [],
    plays: [],
    step: 0,
    log: [],
    won: [[], []],
    blind: false,
    over: false,
  };
}
export function view(s: State, seat: number | null): View {
  const me = seat ?? -1;
  const { turn, step, blind, over, won, log } = s;
  return {
    me,
    turn,
    step,
    blind,
    over,
    won,
    log,
    hand: s.hands[me] ?? [],
    counts: s.hands.map((h) => h.length),
    left: s.deck.length,
    facedown: blind ? (s.plays[0]?.cards.length ?? 0) : 0,
    plays: s.plays.map((p) => (!blind || me === p.seat ? p : { seat: p.seat, cards: [] })),
  };
}
export function groups(hand: Card[], size?: number) {
  const all: Card[][] = [];
  for (let mask = 1; mask < 1 << hand.length; mask++) {
    const cs = hand.filter((_, i) => mask & (1 << i));
    if (!size || cs.length === size) all.push(cs);
  }
  return all;
}
export function legal(v: View): Card[][] {
  if (v.me !== v.turn || v.over) return [];
  const all = groups(v.hand, v.facedown);
  const valid = all.filter(kind);
  if (v.blind) return valid.length || !v.facedown ? valid : all;
  const last = v.plays.at(-1);
  return last ? valid.filter((cs) => compare(cs, last.cards) > 0) : valid;
}
export function validate(v: View, a: Action): string | null {
  if (v.over || v.me !== v.turn) return '未轮到你';
  if (a.type === 'pass') return !v.blind && v.plays.length ? null : '本次必须出牌';
  if (a.type !== 'play' || !Array.isArray(a.ids) || !a.ids.length || a.ids.length > 5)
    return '请先选牌';
  const cards = pickCards(v.hand, a.ids);
  if (!cards) return '手牌不匹配';
  if (v.facedown) {
    if (cards.length !== v.facedown) return '请跟 ' + v.facedown + ' 张';
    if (!kind(cards) && groups(v.hand, v.facedown).some(kind))
      return v.facedown === 2 ? '有对子或王炸，不能跟散牌' : '有同张数的炸弹，不能跟散牌';
    return null;
  }
  if (!kind(cards)) return '请选择合法牌型';
  const last = v.plays.at(-1);
  return last && compare(cards, last.cards) <= 0 ? '请出能管住对方的牌' : null;
}
function settle(s: State, winner: number | null) {
  const gain = [0, 0];
  for (const p of s.plays) {
    const owner = winner ?? p.seat;
    for (const c of p.cards) {
      if (point(c)) {
        s.won[owner].push(c);
        gain[owner] += point(c);
      } else s.discard.push(c);
    }
  }
  s.turn = winner ?? s.plays[0].seat;
  s.log.push({ winner, blind: s.blind, plays: s.plays, gain });
  s.plays = [];
  if (s.blind) {
    s.over = s.hands[0].length === 0;
    return;
  }
  const rng = new Rng(s.rng);
  for (const seat of [s.turn, 1 - s.turn]) {
    const hand = s.hands[seat];
    while (hand.length < 5)
      hand.push(s.deck.shift() ?? s.discard.splice(rng.int(s.discard.length), 1)[0]);
    s.hands[seat] = sortCards(hand, strength);
  }
  s.rng = rng.state;
  s.blind = s.deck.length === 0;
}
// Table 已校验操作。复制会修改的容器，历史回合与卡牌保持只读。
export function advance(prev: State, seat: number, a: Action): State {
  const s: State = {
    ...prev,
    step: prev.step + 1,
    deck: [...prev.deck],
    discard: [...prev.discard],
    hands: prev.hands.map((h) => [...h]),
    won: prev.won.map((h) => [...h]),
    plays: [...prev.plays],
    log: [...prev.log],
  };
  if (a.type === 'pass') {
    settle(s, 1 - seat);
    return s;
  }
  const cards = s.hands[seat].filter((c) => a.ids.includes(c.id));
  s.hands[seat] = s.hands[seat].filter((c) => !a.ids.includes(c.id));
  s.plays.push({ seat, cards });
  s.turn = 1 - seat;
  if (s.blind && s.plays.length === 2) {
    const diff = compare(cards, s.plays[0].cards);
    settle(s, diff === 0 ? null : diff > 0 ? seat : 1 - seat);
  } else if (!s.blind && (!s.hands[s.turn].length || kind(cards) === 6)) settle(s, seat);
  return s;
}
export function victor(s: Common) {
  const d = sum(s.won[0]) - sum(s.won[1]);
  return d === 0 ? undefined : d > 0 ? 0 : 1;
}
