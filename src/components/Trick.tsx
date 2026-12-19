import type { CSSProperties } from 'react';
import { CardRow } from './Hand';
import { PlayingCard } from './PlayingCard';
import { BombBurst } from './BombBurst';
import type { BombEffect } from '../lib/cues';
import { kind, labels, type View } from '../rules';

type Props = {
  me: number;
  plays: View['plays'];
  blind: boolean;
  covered: boolean;
  count: number;
  stage?: string;
  winner?: number | null;
  burst?: BombEffect;
};

export function Trick({ me, plays, blind, covered, count, stage, winner, burst }: Props) {
  if (!plays.length)
    return (
      <div className="trick">
        <div className="watermark">七王五二三</div>
      </div>
    );
  const shown = plays.slice(-2);
  const stacked = !blind && shown.length === 2;
  const size = covered ? count : shown[0].cards.length;
  const frontSize = stacked ? shown[1].cards.length : size;
  const stride = 0.46;
  // 王炸压三炸、四炸时把底下那组收紧。后手张数更多时让底牌贴近左侧。
  const rearStride = size > frontSize ? (stride * (frontSize - 1)) / (size - 1) : stride;
  const offset = 0.087 + (Math.min(size, frontSize) - 1) * 0.025;
  const extra = (Math.max(0, frontSize - size) * stride) / 2;
  // 牌号决定倾角，避免计分或选牌引起的重新渲染让牌抖动。
  const layout = stacked
    ? {
        '--rear': -(10 + (shown[0].cards[0].id % 4)) + 'deg',
        '--front': 3 + (shown[1].cards[0].id % 3) + 'deg',
        '--offset': `calc(var(--cw-sm) * ${offset})`,
        '--rear-offset': `calc(var(--cw-sm) * ${-offset - extra})`,
      }
    : { '--span': 1 + (size - 1) * stride };
  const result = stage === 'result';
  const message = result
    ? winner === null
      ? '平手'
      : winner === me
        ? '我方胜利'
        : '对方胜利'
    : covered
      ? stage
      : undefined;
  return (
    <div
      className={'trick ' + (blind ? 'duel' : stacked ? 'stack' : 'single')}
      style={layout as CSSProperties}
    >
      {shown.map((p, i) => {
        const mine = p.seat === me;
        const hidden = blind && covered;
        const order = !stacked ? '' : i === 1 ? '管上' : plays.length === 2 ? '先出' : '出';
        const title =
          (mine ? '我' : '对方') + order + ' · ' + (hidden ? count + ' 张' : labels[kind(p.cards)]);
        return (
          <div
            className={
              'group' +
              (blind ? (mine ? ' self' : ' rival') : '') +
              (blind && !hidden && p.seat === winner ? ' won' : '')
            }
            key={blind ? p.seat : p.cards.map((c) => c.id).join('-')}
          >
            {hidden ? (
              <div className="backs">
                {Array.from({ length: count }, (_, j) => (
                  <PlayingCard w="var(--cw-sm)" key={j} faceDown />
                ))}
              </div>
            ) : (
              <CardRow
                cards={p.cards}
                className={i === 0 && size > frontSize ? 'compressed' : ''}
                overlap={1 - (i === 0 ? rearStride : stride)}
                from={mine ? 'bottom' : 'top'}
              />
            )}
            <small>{title}</small>
          </div>
        );
      })}
      {burst && !covered && !message && <BombBurst type={burst} />}
      {message && (
        <div
          key={message}
          role="status"
          className={'flourish ' + (result ? 'victory' : stage === '开牌' ? 'open' : 'tick')}
        >
          <strong data-text={message}>{message}</strong>
        </div>
      )}
    </div>
  );
}
