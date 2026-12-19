import { createDeck, type Card } from './core/cards';
import { Rng } from './core/rng';
import {
  legal,
  point,
  kind,
  strength,
  sum,
  compare,
  groups,
  type Action,
  type View,
} from './rules';

const rest = (hand: Card[], cs: Card[]) => hand.filter((c) => !cs.includes(c));
const same = (hand: Card[], c: Card) => hand.filter((x) => x.rank === c.rank).length;
const hasKings = (h: Card[]) => h.filter((c) => c.suit === 'J').length === 2;
const value = (cs: Card[]) => (kind(cs) >= 5 ? 16 : strength(cs[0]));
function reserve(h: Card[]) {
  let score = 0;
  for (const r of new Set(h.map((c) => c.rank))) {
    const cards = h.filter((c) => c.rank === r);
    score += [0, 0, 4, 11, 15][cards.length] + Math.max(0, strength(cards[0]) - 8);
  }
  return score + (hasKings(h) ? 14 : 0);
}

// 对手闷牌前的手牌可能包含历史回补。只用公开的已打牌和自己的手牌重建候选集合。
function blindSamples(v: View, rng: Rng) {
  const unavailable = new Set(v.hand.map((c) => c.id));
  const seen = new Map<number, Card>();
  for (const r of v.log)
    for (const p of r.plays)
      for (const c of p.cards) {
        if (r.blind || point(c)) unavailable.add(c.id);
        else seen.set(c.id, c);
      }
  const unseen = createDeck().filter((c) => !unavailable.has(c.id) && !seen.has(c.id));
  const recycled = [...seen.values()].filter((c) => !unavailable.has(c.id));
  const need = v.counts[1 - v.me] + v.facedown - unseen.length;
  if (need < 0) return [unseen.slice(0, v.counts[1 - v.me] + v.facedown)];
  return Array.from({ length: need > 0 ? 16 : 1 }, () => [
    ...unseen,
    ...rng.shuffle([...recycled]).slice(0, Math.max(0, need)),
  ]);
}
function blindScore(cs: Card[], opponents: Card[][], v: View, lead: number) {
  let result = 0;
  const keep = rest(v.hand, cs);
  for (const other of opponents) {
    const options = groups(other, cs.length);
    const combos = options.filter(kind);
    const choices = combos.length ? combos : options;
    let total = 0;
    for (const b of choices) {
      const d = compare(cs, b);
      const gain = d > 0 ? sum(cs) + sum(b) : d === 0 ? sum(cs) : 0;
      const loss = sum(cs) + sum(b) - gain;
      const initiative = d > 0 || (!d && !v.facedown);
      const future = reserve(keep) - reserve(rest(other, b));
      let score = gain - loss + (initiative ? 6 : -6) + future * 0.32;
      if (sum(v.won[v.me]) + gain > 50) score += 50;
      if (sum(v.won[1 - v.me]) + loss > 50) score -= 50;
      if (lead > 0 && loss) score -= 5;
      if (lead < 0 && gain) score += 5;
      total += score;
    }
    result += total / Math.max(1, choices.length);
  }
  const forcePair = !v.facedown && kind(cs) === 2 && strength(cs[0]) === 14 && sum(keep) > 0;
  return result / opponents.length + (forcePair ? 14 : 0);
}

export function choose(v: View, rng = new Rng(523)): Action {
  const candidates = legal(v);
  const pass: Action = { type: 'pass' };
  if (!candidates.length) return pass;
  const lead = sum(v.won[v.me]) - sum(v.won[1 - v.me]);
  const opponents = v.blind ? blindSamples(v, rng) : [];
  const pot = v.plays.reduce((n, p) => n + sum(p.cards), 0);
  const late = v.left <= 5;
  const leading = !v.plays.length;
  const past = v.log.flatMap((r) => r.plays.flatMap((p) => p.cards));
  function score(cs: Card[]) {
    if (v.blind) return blindScore(cs, opponents, v, lead);
    const k = kind(cs),
      power = value(cs),
      n = same(v.hand, cs[0]);
    const breaksKing = k === 1 && cs[0].suit === 'J' && hasKings(v.hand);
    const split = breaksKing ? 22 : k === 1 && n >= 2 ? 11 : k === 2 && n >= 3 ? 4 : 0;
    const future = late ? reserve(rest(v.hand, cs)) * 0.4 : 0;
    if (leading) {
      if (k >= 3) return -35 + future;
      const waiting = k === 2 && power <= 4 && v.log.length < 2 && !same(past, cs[0]);
      const lure = sum(cs) > 0 && v.hand.some((c) => strength(c) >= 9 && strength(c) > power);
      return (
        -power +
        (k === 2 && power < 8 ? 6 : 0) -
        (sum(cs) ? (lure ? 4 : 13) : 0) -
        split -
        (waiting ? 16 : 0) +
        future
      );
    }
    const urgent = late ? 22 : 0;
    const protect = power >= 12 && pot <= 5 && sum(v.hand) >= 10 ? 13 : 0;
    const cost =
      k >= 3 ? [0, 0, 0, 14, 20, 25, 28][k] + power * 0.22 : power * 0.6 + split + protect;
    const risk = lead < 0 ? 2 : lead > 0 ? -1 : 0;
    return 7 + pot * 1.25 + urgent + risk + future - cost;
  }
  let best = -Infinity,
    selected = candidates[0];
  for (const cs of candidates) {
    const s = score(cs);
    if (s > best) {
      best = s;
      selected = cs;
    }
  }
  if (!v.blind && !leading && best <= 0) return pass;
  return { type: 'play', ids: selected.map((c) => c.id) };
}
