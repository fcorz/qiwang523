import { useEffect, useLayoutEffect, useState } from 'react';
import { kind, type View } from '../rules';
import { burstMs, revealedBomb } from './cues';

const stages = ['3', '2', '1', '开牌', 'flip', 'result'] as const;
const durations = [1000, 1000, 1000, 320, 340, 1050];
export const introMs = 1650;

// 跟牌完成后，先展示双方扣牌。倒数期间不把新积分、历史或牌面交给界面。
// 对手或电脑提前发来的下一手保留在 live，待本次亮牌结束再展示。
export function useShowdown(live: View) {
  const [frame, setFrame] = useState<{
    view: View;
    before?: View;
    transition?: 'settling' | 'intro';
  }>({ view: live });
  const [index, setIndex] = useState(0);
  const stage = frame.before ? stages[index] : frame.transition;
  useLayoutEffect(() => {
    if (stage || live.step === frame.view.step) return;
    const prev = frame.view;
    const showdown = live.step === prev.step + 1 && prev.facedown && live.log.at(-1)?.blind;
    // 只在明牌转闷牌时入场。中途回座或恢复存档不重播。
    setFrame({
      view: live,
      before: showdown ? prev : undefined,
      transition: !prev.blind && live.blind && !live.over ? 'settling' : undefined,
    });
    setIndex(0);
  }, [live, frame, stage]);

  useEffect(() => {
    if (!stage) return;
    if (stage === 'settling' || stage === 'intro') {
      const last = frame.view.log.at(-1)?.plays.at(-1);
      const delay = last && kind(last.cards) >= 3 ? burstMs : 470;
      const timer = setTimeout(
        () =>
          setFrame({ view: frame.view, transition: stage === 'settling' ? 'intro' : undefined }),
        stage === 'settling' ? delay : introMs,
      );
      return () => clearTimeout(timer);
    }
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
