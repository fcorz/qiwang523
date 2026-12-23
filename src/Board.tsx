import { useEffect, useState, useRef } from 'react';
import {
  BookOpen,
  ChevronLeft,
  Crown,
  Equal,
  Frown,
  History,
  Volume2,
  VolumeX,
  Palette,
  Lightbulb,
  Layers,
  UserRound,
  Bot,
  X,
} from 'lucide-react';
import { Hand } from './components/Hand';
import { GiftAvatar, type GiftConnection } from './components/GiftAvatar';
import { Trick } from './components/Trick';
import { introMs, useShowdown } from './lib/useShowdown';
import { PlayingCard } from './components/PlayingCard';
import { cardLabel, type Card } from './core/cards';
import {
  playSound,
  playCue,
  preview,
  stopPreview,
  setScene,
  leaveTable,
  preferences,
  updateAudio,
  type AudioPrefs,
} from './lib/sound';
import { samples, cues, isBomb, burstMs, type BombEffect } from './lib/cues';
import { kind, labels, legal, sum, validate, victor, type View, type Action } from './rules';
import { choose } from './ai';

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="shade"
      onClick={(e) => {
        if (e.target === e.currentTarget) close?.();
      }}
    >
      <section role="dialog" aria-label={title} aria-modal="true">
        <header>
          <h2>{title}</h2>
          {close && (
            <button className="iconbtn" aria-label="关闭" onClick={close}>
              <X size={20} />
            </button>
          )}
        </header>
        {children}
      </section>
    </div>
  );
}
export function Tools() {
  const [audio, showAudio] = useState(false);
  useEffect(() => {
    if (audio) return stopPreview;
  }, [audio]);
  const [prefs, setPrefs] = useState(preferences);
  function adjust(change: Partial<AudioPrefs>) {
    updateAudio(change);
    setPrefs(preferences);
  }
  const [help, setHelp] = useState(false);
  const [felt, setFelt] = useState(localStorage.getItem('qw.felt') || 'jade');
  useEffect(() => {
    document.documentElement.dataset.felt = felt;
    localStorage.setItem('qw.felt', felt);
  }, [felt]);
  return (
    <div className="tools">
      <button className="iconbtn" aria-label="声音设置" onClick={() => showAudio(true)}>
        {prefs.music || prefs.effects ? <Volume2 /> : <VolumeX />}
      </button>
      {audio && (
        <Modal title="声音设置" close={() => showAudio(false)}>
          <div className="audioPrefs">
            {(['music', 'effects'] as const).map((k) => {
              const title = k === 'music' ? '背景音乐' : '出牌音效';
              return (
                <div className="channel" key={k}>
                  <button
                    type="button"
                    className="iconbtn"
                    aria-label={(prefs[k] ? '关闭' : '开启') + title}
                    onClick={() => {
                      const value = prefs[k] ? 0 : k === 'music' ? 32 : 76;
                      adjust({ [k]: value });
                      if (k === 'effects' && value) playSound('pair');
                    }}
                  >
                    {prefs[k] ? <Volume2 /> : <VolumeX />}
                  </button>
                  <label>
                    {title}
                    <output>{prefs[k]}%</output>
                    <input
                      aria-label={title}
                      min="0"
                      max="100"
                      type="range"
                      value={prefs[k]}
                      onChange={(e) => adjust({ [k]: Number(e.target.value) })}
                      onPointerUp={() => {
                        if (k === 'effects') playSound('play');
                      }}
                    />
                  </label>
                </div>
              );
            })}
            <label className="voice">
              普通话报牌
              <input
                type="checkbox"
                checked={prefs.voice}
                disabled={!prefs.effects}
                onChange={(e) => {
                  adjust({ voice: e.target.checked });
                  if (e.target.checked) preview(samples.大你);
                }}
              />
            </label>
            <small>
              {!prefs.effects
                ? '开启出牌音效后可试听。'
                : prefs.voice
                  ? '点按试听。闷牌时不报牌。'
                  : '报牌已关闭，点按只试听音效。'}
            </small>
            <div className="samples">
              {Object.entries(samples).map(([name, cue]) => (
                <button
                  key={name}
                  className="btn btn--secondary btn--md"
                  aria-label={'试听' + name}
                  disabled={!prefs.effects}
                  onClick={() => preview(cue)}
                >
                  <Volume2 size={15} />
                  {name}
                </button>
              ))}
            </div>
          </div>
        </Modal>
      )}
      <button
        className="iconbtn"
        aria-label="切换桌布"
        onClick={() =>
          setFelt(
            (
              { jade: 'indigo', indigo: 'wine', wine: 'graphite', graphite: 'jade' } as Record<
                string,
                string
              >
            )[felt],
          )
        }
      >
        <Palette />
      </button>
      <button className="iconbtn" aria-label="游戏规则" onClick={() => setHelp(true)}>
        <BookOpen />
      </button>
      {help && (
        <Modal title="游戏规则" close={() => setHelp(false)}>
          <article>
            <h3>牌面大小</h3>
            <p className="ranks">
              <b>7 ＞ 大王 ＞ 小王 ＞ 5 ＞ 2 ＞ 3</b>
              <br />＞ A ＞ K ＞ Q ＞ J ＞ 10 ＞ 9 ＞ 8 ＞ 6 ＞ 4
            </p>
            <h3>明牌抢分</h3>
            <p>每人起手 5 张。同牌型大管小，对子不能管单张。手牌出完，对方仍能管。</p>
            <p>跟牌时可以选“不要”。对方收走本轮所有分数牌，先补满 5 张，再先出牌。</p>
            <h3>炸弹</h3>
            <p>炸中炸 ＞ 王炸 ＞ 四炸 ＞ 三炸</p>
            <p>炸弹能管单张和对子。三炸、四炸分别由三张、四张相同点数的牌组成，同级比点数。</p>
            <p>大小王一起出是王炸。7、任一王、5、2、3 组成炸中炸，两套炸中炸一样大。</p>
            <h3>闷牌</h3>
            <p>牌堆用尽时，从打过的非分数牌中随机补足，让双方各有最后 5 张牌。之后不再补牌。</p>
            <p>
              先手扣下合法牌型，对方跟同样张数。能组合法牌型就必须组，必要时拆炸弹。实在组不出才可跟散牌，散牌必输。
            </p>
            <p>双方同时翻牌，赢家收分并先出。平手时各收自己的分，原先手继续。</p>
            <h3>胜负</h3>
            <p>
              5 每张 5 分，10 和 K 每张 10 分，共 100 分。打完闷牌后分高者赢，下局先出。50 比 50
              为平局，下局随机先出。
            </p>
          </article>
        </Modal>
      )}
    </div>
  );
}
type Props = {
  v: View;
  names: string[];
  online?: boolean;
  gifts?: GiftConnection;
  round: number;
  ready?: boolean;
  act: (a: Action) => void;
  again: () => void;
  leave: () => void;
};
const words = (cards: Card[]) => cards.map(cardLabel).join(' ');
function FinalDuel() {
  return (
    <div className="finalDuel" role="status" style={{ animationDuration: introMs + 'ms' }}>
      <div className="finalFan" aria-hidden="true">
        {[-32, -16, 0, 16, 32].map((angle) => (
          <PlayingCard
            key={angle}
            faceDown
            w="min(16vw, 17dvh, 105px)"
            style={{ transform: 'rotate(' + angle + 'deg)', zIndex: 32 - Math.abs(angle) }}
          />
        ))}
      </div>
      <div className="flourish">
        <strong data-text="终极对决">终极对决</strong>
      </div>
      <span>闷牌开始</span>
    </div>
  );
}
export function ResultBadge({ diff }: { diff: number }) {
  const Icon = diff > 0 ? Crown : diff < 0 ? Frown : Equal;
  return (
    <span className={'resultBadge ' + (diff > 0 ? 'win' : diff < 0 ? 'loss' : 'draw')}>
      <Icon size={16} aria-hidden="true" />
      {diff > 0 ? '胜利' : diff < 0 ? '失败' : '平局'}
    </span>
  );
}
function Summary({ v, names }: { v: View; names: string[] }) {
  const scores = v.won.map(sum);
  return (
    <>
      {[v.me, 1 - v.me].map((i) => (
        <div key={i} className="scoreline">
          {v.over && <ResultBadge diff={scores[i] - scores[1 - i]} />}
          <strong>{names[i]}</strong>
          <b>{scores[i]} 分</b>
          <small>{words(v.won[i]) || '尚未收分'}</small>
        </div>
      ))}
    </>
  );
}
function RecordList({ v, names }: { v: View; names: string[] }) {
  return (
    <>
      <Summary v={v} names={names} />
      {!!v.plays.length && (
        <div className="record">
          <b>本回合</b>
          {v.plays.map((p, i) => (
            <p key={i}>
              {names[p.seat]}　{p.cards.length ? words(p.cards) : '已扣 ' + v.facedown + ' 张'}
            </p>
          ))}
        </div>
      )}
      {v.log
        .slice()
        .reverse()
        .map((r, i) => (
          <div key={i} className="record">
            <b>
              第 {v.log.length - i} 回合 · {r.blind ? '闷牌' : '明牌'}
            </b>
            <span>
              {r.winner !== null && <Crown size={15} aria-hidden="true" />}
              {r.winner === null
                ? '平手，各得 ' + r.gain[0] + ' 分'
                : names[r.winner] + ' +' + r.gain[r.winner]}
            </span>
            {r.plays.map((p, j) => (
              <p key={j}>
                {names[p.seat]}　{words(p.cards)}
              </p>
            ))}
          </div>
        ))}
    </>
  );
}
export function Board({ v: live, names, online, gifts, round, ready, act, again, leave }: Props) {
  const self = useRef<HTMLButtonElement>(null);
  const { v, stage, covered } = useShowdown(live);
  const entering = stage === 'settling' || stage === 'intro';
  const [selection, select] = useState({ step: -1, ids: new Set<number>() });
  const [hint, setHint] = useState('');
  const [popup, pop] = useState('');
  const [reveal, setReveal] = useState(false);
  const [burst, setBurst] = useState<{ step: number; type: BombEffect }>();
  const { me, hand, turn, over, blind, step } = v,
    other = 1 - me;
  const selected = selection.step === step ? selection.ids : new Set<number>();
  const picked = hand.filter((c) => selected.has(c.id));
  const last = v.log.at(-1),
    showLast = v.plays.length ? undefined : last;
  const mine = turn === me && !over && !stage;
  const mustPass = mine && !blind && !legal(v).length;
  const play: Action = { type: 'play', ids: Array.from(selected) };
  const reason = validate(v, play);
  const pot = v.plays.reduce((n, p) => n + sum(p.cards), 0);
  const win = victor(v);
  const verdict = win === undefined ? '平局' : win === me ? '你赢了' : '对手获胜';
  const previous = useRef<View | undefined>(undefined);
  useEffect(() => () => leaveTable(), []);
  useEffect(() => {
    setHint('');
    if (covered) {
      if (stage === '3') playSound('cover');
      if (stage !== '开牌') playSound('count', 0.08);
      return;
    }
    setScene(over ? 'end' : blind ? 'blind' : 'table');
    const alreadyOver = previous.current?.over;
    for (const cue of cues(previous.current, v)) {
      playCue(cue);
      if (isBomb(cue.effect)) setBurst({ step, type: cue.effect });
    }
    previous.current = v;
    if (over && !stage) {
      const t = setTimeout(() => setReveal(true), alreadyOver ? 0 : 1100);
      return () => clearTimeout(t);
    }
  }, [step, stage]);
  useEffect(() => {
    if (!burst) return;
    const timer = setTimeout(() => setBurst(undefined), burstMs);
    return () => clearTimeout(timer);
  }, [burst]);
  function suggest() {
    const a = choose(v);
    if (a.type === 'pass') {
      select({ ids: new Set(), step });
      setHint('建议不要，保留手牌');
    } else {
      select({ ids: new Set(a.ids), step });
      setHint('');
    }
  }
  function seat(i: number) {
    return (
      <div className={'player ' + (turn === i && !over && !stage ? 'current' : '')}>
        {i === other ? (
          <GiftAvatar
            self={self}
            name={names[i]}
            network={gifts}
            paused={!!stage || !!burst || (over && reveal)}
          >
            {online ? <UserRound /> : <Bot />}
          </GiftAvatar>
        ) : (
          <button
            className="avatar"
            ref={self}
            aria-label="查看我的战绩"
            onClick={() => pop('log')}
          >
            <UserRound />
          </button>
        )}
        <button className="playerInfo" onClick={() => pop('log')}>
          <span>
            <strong>{names[i]}</strong>
            <small>{v.counts[i]} 张</small>
          </span>
          <b>
            {sum(v.won[i])}
            <small> 分</small>
          </b>
        </button>
      </div>
    );
  }
  const plays = showLast ? showLast.plays : v.plays;
  const note = showLast
    ? showLast.winner === null
      ? '平手 · 各得 ' + showLast.gain[0] + ' 分'
      : names[showLast.winner] + ' 收 ' + showLast.gain[showLast.winner] + ' 分'
    : '';
  const status = stage
    ? covered
      ? '双方已扣牌'
      : note
    : over
      ? verdict
      : !mine
        ? blind && v.facedown
          ? '已扣牌，等待对方'
          : '等待对方出牌'
        : mustPass
          ? '没有能管住的牌'
          : v.facedown
            ? '请跟 ' + v.facedown + ' 张'
            : v.plays.length
              ? '轮到你压牌'
              : blind
                ? '请先扣牌'
                : '你先出牌';
  return (
    <main className="table board" data-step={step} data-stage={stage}>
      <nav>
        <button className="iconbtn" aria-label="返回" onClick={() => pop('leave')}>
          <ChevronLeft />
        </button>
        <strong>{online ? '好友对战' : '人机练习'}</strong>
        <span className="round">第 {round} 局</span>
        <div className="fill" />
        <button className="iconbtn" aria-label="牌局记录" onClick={() => pop('log')}>
          <History />
        </button>
        <Tools />
      </nav>
      <div className="mat">
        <div className="opponent">
          {seat(other)}
          <div className="backs">
            {Array.from({ length: v.counts[other] }, (_, i) => (
              <PlayingCard key={i} w="var(--back)" faceDown />
            ))}
          </div>
          <div className="deck">
            <b>{blind ? '闷牌' : '明牌'}</b>
            <span>
              <Layers size={15} /> 剩 {v.left} 张
            </span>
          </div>
        </div>
        <div className="arena">
          <button className="tally" onClick={() => pop('log')}>
            {covered
              ? '双方各扣 ' + v.facedown + ' 张'
              : stage && !entering
                ? '闷牌 · 第 ' + v.log.filter((r) => r.blind).length + ' 回合'
                : showLast
                  ? '上回合 · ' + note
                  : blind
                    ? '双方扣牌后翻开'
                    : '桌面 ' +
                      pot +
                      ' 分' +
                      (plays.length > 2 ? ' · 共 ' + plays.length + ' 手' : '')}
          </button>
          <Trick
            plays={plays}
            me={me}
            blind={showLast ? showLast.blind : blind}
            count={v.facedown}
            covered={!!v.facedown}
            stage={stage}
            winner={showLast?.winner}
            burst={burst?.step === step ? burst.type : undefined}
          />
        </div>
        <div className="mine">
          {seat(me)}
          <div role="status">
            {hint ||
              (selected.size ? reason || (kind(picked) ? labels[kind(picked)] : '跟散牌') : status)}
          </div>
        </div>
        <div className="controls">
          {over && !stage ? (
            <button className="btn btn--felt-primary" onClick={() => setReveal(true)}>
              查看结算
            </button>
          ) : (
            <>
              {!blind && (
                <button
                  className="btn btn--felt"
                  disabled={!mine || !v.plays.length}
                  onClick={() => {
                    act({ type: 'pass' });
                  }}
                >
                  不要
                </button>
              )}
              <button className="btn btn--felt" disabled={!mine || mustPass} onClick={suggest}>
                <Lightbulb size={16} />
                提示
              </button>
              <button
                className="btn btn--felt-primary"
                disabled={!mine || !!reason}
                onClick={() => {
                  act(play);
                }}
              >
                {blind ? '扣牌' : '出牌'}
              </button>
            </>
          )}
        </div>
        <Hand
          cards={hand}
          selected={selected}
          disabled={!mine || mustPass}
          onChange={(ids) => {
            select({ step, ids });
            setHint('');
          }}
        />
      </div>
      {stage === 'intro' && <FinalDuel />}
      {popup === 'log' && (
        <Modal title="牌局记录" close={() => pop('')}>
          <RecordList v={v} names={names} />
        </Modal>
      )}
      {popup === 'leave' && (
        <Modal title="返回大厅？" close={() => pop('')}>
          <p>
            {online ? '退出后将离开房间，未完成的对局不计胜负。' : '当前进度会保存在这台设备上。'}
          </p>
          <button className="btn btn--primary btn--lg" onClick={leave}>
            返回大厅
          </button>
        </Modal>
      )}
      {over && reveal && (
        <Modal title={verdict} close={() => setReveal(false)}>
          <Summary v={v} names={names} />
          <p>本局共 100 分 · {win === undefined ? '下局随机先出' : names[win] + ' 下局先出'}</p>
          <div className="actions">
            <button className="btn btn--secondary btn--md" onClick={leave}>
              返回大厅
            </button>
            <button className="btn btn--primary btn--md" disabled={ready} onClick={again}>
              {ready ? '等待好友' : '再来一局'}
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
