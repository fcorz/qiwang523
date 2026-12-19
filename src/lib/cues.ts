import { kind, legal, victor, type View } from '../rules';

export type Effect =
  | 'select'
  | 'deal'
  | 'draw'
  | 'play'
  | 'pair'
  | 'pass'
  | 'bomb'
  | 'four'
  | 'rocket'
  | 'ultimate'
  | 'cover'
  | 'count'
  | 'flip'
  | 'chip'
  | 'blind'
  | 'win'
  | 'drawGame'
  | 'lose';
export type Call = 'pass' | 'cannot' | 'beat' | 'bomb';
export type Cue = { effect: Effect; delay?: number; call?: Call };
export type BombEffect = 'bomb' | 'four' | 'rocket' | 'ultimate';
export const burstMs = 1150;
export function isBomb(effect: Effect): effect is BombEffect {
  return effect === 'bomb' || effect === 'four' || effect === 'rocket' || effect === 'ultimate';
}
export function revealedBomb(v: View) {
  const round = v.log.at(-1);
  return round?.blind ? Math.max(...round.plays.map((p) => kind(p.cards))) : 0;
}
export const samples: Record<string, Cue> = {
  不要: { effect: 'pass', call: 'pass' },
  要不起: { effect: 'pass', call: 'cannot' },
  大你: { effect: 'play', call: 'beat' },
  炸弹: { effect: 'bomb', call: 'bomb' },
  赢了: { effect: 'win' },
};
const types = ['play', 'play', 'pair', 'bomb', 'four', 'rocket', 'ultimate'] as const;
function faceUp(plays: View['plays']): Cue {
  const k = kind(plays.at(-1)!.cards);
  const effect = types[k];
  if (k >= 3) return { effect, call: 'bomb' };
  return plays.length > 1 ? { effect, call: 'beat' } : { effect };
}

// 只读取座位视图。重连时不重播旧记录，扣牌时不区分牌型或点数。
export function cues(previous: View | undefined, v: View): Cue[] {
  if (!previous) return v.step === 0 ? [{ effect: 'deal' }] : [];
  if (v.step !== previous.step + 1) return [];
  if (v.facedown) return [{ effect: 'cover' }];
  if (v.plays.length) return [faceUp(v.plays)];
  const r = v.log.at(-1);
  if (!r) return [];
  const out: Cue[] = [];
  if (r.blind) {
    out.push({ effect: 'flip' });
    const strongest = revealedBomb(v);
    if (strongest >= 3) out.push({ effect: types[strongest], delay: 0.32 });
  } else if (r.plays.length === previous.plays.length) {
    // 只有自己的视图知道能否压牌，对方过牌不泄露手牌强弱。
    const forced = previous.me === previous.turn && !legal(previous).length;
    out.push({ effect: 'pass', call: forced ? 'cannot' : 'pass' });
  } else {
    out.push(faceUp(r.plays));
  }
  if (r.gain.some((n) => n > 0)) out.push({ effect: 'chip', delay: 0.32 });
  if (v.over) {
    const winner = victor(v);
    out.push({
      effect: winner === undefined ? 'drawGame' : winner === v.me ? 'win' : 'lose',
      delay: revealedBomb(v) >= 3 ? burstMs / 1000 : 0.62,
    });
  } else if (!r.blind) out.push({ effect: v.blind ? 'blind' : 'draw', delay: 0.47 });
  return out;
}
