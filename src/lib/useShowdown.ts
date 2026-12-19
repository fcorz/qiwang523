import { useEffect, useLayoutEffect, useState } from 'react';
import type { View } from '../rules';
import { burstMs, revealedBomb } from './cues';

const stages = ['3', '2', '1', '开牌', 'flip', 'result'] as const;
const durations = [1000, 1000, 1000, 320, 340, 1050];

// 跟牌完成后，先展示双方扣牌。倒数期间不把新积分、历史或牌面交给界面。
// 对手或电脑提前发来的下一手保留在 live，待本次亮牌结束再展示。
export function useShowdown(live: View) {
  const [frame, setFrame] = useState<{ view: View; before?: View }>({ view: live });
  const [index, setIndex] = useState(0);
  const stage = frame.before ? stages[index] : undefined;
  useLayoutEffect(() => {
    if (stage || live.step === frame.view.step) return;
    const prev = frame.view;
    const showdown = live.step === prev.step + 1 && prev.facedown && live.log.at(-1)?.blind;
    setFrame({ view: live, before: showdown ? prev : undefined });
    setIndex(0);
  }, [live, frame, stage]);

  useEffect(() => {
    if (!stage) return;
    const timer = setTimeout(
      () => {
        if (index + 1 < stages.length) setIndex(index + 1);
        else setFrame({ view: frame.view });
      },
      stage === 'flip' && revealedBomb(frame.view) >= 3 ? burstMs : durations[index],
    );
    return () => clearTimeout(timer);
  }, [index, stage, frame]);

  const { view, before } = frame;
  const covered = !!before && stage !== 'flip' && stage !== 'result';
  return {
    stage,
    covered,
    v: covered
      ? {
          ...view,
          log: before.log,
          won: before.won,
          over: false,
          facedown: before.facedown,
          plays: [before.plays[0].seat, before.turn].map((seat) => ({ seat, cards: [] })),
        }
      : view,
  };
}
