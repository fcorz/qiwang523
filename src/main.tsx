import { useState, useEffect, useRef } from 'react';
import { GiftAvatar, type GiftConnection } from './components/GiftAvatar';
import { createRoot } from 'react-dom/client';
import { Bot, UsersRound, History, Copy, ChevronLeft, Check, UserRound } from 'lucide-react';
import { createDeck } from './core/cards';
import { PlayingCard } from './components/PlayingCard';
import { Board, Tools, Modal, ResultBadge } from './Board';
import { sum, victor, type View, type State } from './rules';
import { makeTable } from './game';
import { roomUrl, useRoom, type RoomRequest } from './lib/online';
import { normalizeRoomCode, cleanPlayerName, ROOM_CODE_LENGTH } from './protocol';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/app.css';
import './styles/trick.css';

type Result = { id: string; opponent: string; mode: string; mine: number; theirs: number };
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
function record(id: string, v: View, opponent: string, mode: string) {
  if (!v.over) return;
  const results = read<Result[]>('qw.results', []);
  if (results.some((r) => r.id === id)) return;
  results.unshift({ id, opponent, mode, mine: sum(v.won[v.me]), theirs: sum(v.won[1 - v.me]) });
  localStorage.setItem('qw.results', JSON.stringify(results.slice(0, 50)));
}
type Save = { state: State; round: number; id: string };
const saveKey = 'qw.save.1';
function Local({ name, back }: { name: string; back: () => void }) {
  const names = [name, '小亭'];
  function open(saved?: Save) {
    const resume = saved && !saved.state.over;
    const table = makeTable(
      names,
      false,
      saved?.state.over ? victor(saved.state) : undefined,
      resume ? saved.state : undefined,
    );
    return {
      table,
      id: resume ? saved.id : String(Date.now()),
      round: resume ? saved.round : (saved?.round ?? 0) + 1,
    };
  }
  const [{ table, id, round }, setGame] = useState(() =>
    open(read<Save | undefined>(saveKey, undefined)),
  );
  const [, render] = useState(0);
  useEffect(() => {
    function update() {
      localStorage.setItem(saveKey, JSON.stringify({ state: table.state, id, round }));
      record(id, table.view(0), names[1], '人机');
      render((n) => n + 1);
    }
    update();
    const off = table.subscribe(update);
    table.start();
    return () => {
      off();
      table.dispose();
    };
  }, [table]);
  return (
    <Board
      key={id}
      v={table.view(0)}
      round={round}
      names={names}
      leave={back}
      act={(a) => table.act(0, a)}
      again={() => setGame(open({ state: table.state, id, round }))}
    />
  );
}

// HTTP 试玩地址和部分内置浏览器没有 Clipboard API。
function copySelectedLink(link: string) {
  const field = document.createElement('textarea');
  field.value = link;
  field.readOnly = true;
  field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.append(field);
  try {
    field.focus();
    field.select();
    field.setSelectionRange(0, link.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
  }
}

function Online({
  name,
  request,
  exit,
}: {
  name: string;
  request: RoomRequest;
  exit: (s: string) => void;
}) {
  const { room, connected, send, notice, gift } = useRoom(request, name, exit);
  const self = useRef<HTMLSpanElement>(null);
  const [copied, setCopied] = useState(false);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (!room?.waitUntil) return;
    tick(Date.now());
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [room?.waitUntil]);
  useEffect(() => {
    if (room?.game)
      record(room.id + '-' + room.round, room.game, room.names[1 - room.seat], '好友');
  }, [room]);
  function leave() {
    if (!connected) {
      exit('房间暂时保留，可尝试回到房间');
      return;
    }
    send({ t: 'leave' });
  }
  if (!room)
    return (
      <main className="table center">
        <p>正在连接牌桌…</p>
        <button className="btn btn--felt btn--lg" onClick={() => exit('')}>
          返回大厅
        </button>
      </main>
    );
  const { seat, game, names, ready, online, round } = room;
  const gifts: GiftConnection = {
    me: seat,
    event: gift?.round === round ? gift : undefined,
    disabled: !connected || !online[1 - seat],
    send: (gift) => send({ t: 'gift', gift, round }),
  };
  const secs = Math.max(0, Math.ceil((room.waitUntil - now) / 1000));
  const link = roomUrl(room.code);
  const confirm = () => send({ t: 'ready', round });
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      if (!copySelectedLink(link)) {
        window.prompt('请复制完整邀请链接', link);
        return;
      }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <>
      {game ? (
        <Board
          key={round}
          v={game}
          names={names}
          round={round}
          online
          gifts={gifts}
          ready={ready[seat]}
          act={(action) => send({ t: 'act', round, step: game.step, action })}
          again={confirm}
          leave={leave}
        />
      ) : (
        <main className="table center waiting">
          <nav>
            <button className="iconbtn" onClick={leave} aria-label="退出房间">
              <ChevronLeft />
            </button>
            好友对战
            <div className="fill" />
            <Tools />
          </nav>
          <div className="roomInfo">
            <span>房 间 号</span>
            <h1>{room.code}</h1>
            <button className="btn btn--felt btn--md" onClick={copy}>
              {copied ? <Check /> : <Copy size={17} />}
              {copied ? '已复制' : '复制邀请链接'}
            </button>
          </div>
          <div className="seats">
            {[0, 1].map((i) => (
              <div key={i}>
                {i !== seat && names[i] ? (
                  <GiftAvatar name={names[i]} self={self} network={gifts}>
                    <UserRound />
                  </GiftAvatar>
                ) : (
                  <span className="avatar" ref={i === seat ? self : null}>
                    <UserRound />
                  </span>
                )}
                <b>{names[i] || '等待好友'}</b>
                <small>
                  {!names[i]
                    ? '尚未入座'
                    : !online[i]
                      ? '暂时离线'
                      : ready[i]
                        ? '已准备'
                        : '未准备'}
                </small>
              </div>
            ))}
          </div>
          <button
            className="btn btn--lg btn--felt-primary"
            disabled={ready[seat]}
            onClick={confirm}
          >
            {ready[seat] ? '等待好友准备' : '准备好了'}
          </button>
        </main>
      )}
      {notice && (
        <div className="toast" key={notice}>
          {notice}
        </div>
      )}
      {(!connected || !!room.waitUntil) && (
        <Modal title={!connected ? '正在重连…' : '好友已离线'}>
          <p>
            {!connected
              ? '恢复连接后将回到原座位。'
              : secs
                ? '已暂停，等待好友回来 · ' + secs + ' 秒'
                : '好友暂未返回，可结束本局，不计胜负。'}
          </p>
          {!connected ? (
            <button className="btn btn--secondary btn--md" onClick={leave}>
              先回大厅
            </button>
          ) : (
            !secs && (
              <button className="btn btn--secondary btn--md" onClick={() => send({ t: 'cancel' })}>
                结束对局
              </button>
            )
          )}
        </Modal>
      )}
    </>
  );
}

const fan = [5, 53, 16, 26, 40].map((i) => createDeck()[i]);
type Mode = 'local' | RoomRequest;
function Home({
  enter,
  note,
  invite,
}: {
  enter: (mode: Mode) => void;
  note: string;
  invite: string;
}) {
  const [panel, setPanel] = useState(invite ? 'friend' : '');
  const [code, setCode] = useState(invite);
  const [name, setName] = useState(localStorage.getItem('qw.name') || '清风');
  const results = read<Result[]>('qw.results', []);
  const save = read<Save | undefined>(saveKey, undefined);
  const room = localStorage.getItem('qw.room');
  function go(mode: Mode) {
    localStorage.setItem('qw.name', cleanPlayerName(name) || '清风');
    if (mode === 'local') history.replaceState(null, '', roomUrl(''));
    enter(mode);
  }
  return (
    <main className="table home">
      <nav>
        <button className="iconbtn" aria-label="我的战绩" onClick={() => setPanel('stats')}>
          <History />
        </button>
        <div className="fill" />
        <Tools />
      </nav>
      <div className="intro">
        <div className="eyebrow">双 人 牌 局</div>
        <h1>七王五二三</h1>
        <div className="fan" aria-hidden>
          {fan.map((c, i) => (
            <div key={i} style={{ transform: 'rotate(' + (i - 2) * 13 + 'deg)' }}>
              <PlayingCard card={c} w="var(--hero)" />
            </div>
          ))}
        </div>
        <div className="modes">
          <button className="btn btn--felt-primary" onClick={() => go('local')}>
            <Bot />
            {save && !save.state.over ? '继续练习' : '人机练习'}
          </button>
          <button className="btn btn--felt" onClick={() => setPanel('friend')}>
            <UsersRound />
            好友对战
          </button>
        </div>
        {room && (
          <button className="return" onClick={() => go({ code: room })}>
            回到房间 · {room}
          </button>
        )}
      </div>
      {note && <div className="toast">{note}</div>}
      {panel === 'friend' && (
        <Modal title="好友对战" close={() => setPanel('')}>
          <label>
            我的昵称
            <input
              maxLength={12}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="输入昵称"
            />
          </label>
          <label>
            房间号
            <input
              placeholder="4 位数字或字母，留空随机建房"
              autoCapitalize="characters"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(normalizeRoomCode(e.target.value))}
            />
          </label>
          <div className="actions">
            <button
              className="btn btn--secondary btn--md"
              disabled={!!code && code.length !== ROOM_CODE_LENGTH}
              onClick={() => go({ code, create: true })}
            >
              创建房间
            </button>
            <button
              className="btn btn--primary btn--md"
              disabled={code.length !== ROOM_CODE_LENGTH}
              onClick={() => go({ code })}
            >
              加入房间
            </button>
          </div>
        </Modal>
      )}
      {panel === 'stats' && (
        <Modal title="最近战绩" close={() => setPanel('')}>
          {!results.length && <p>打完一局后，比分会保存在这台设备上。</p>}
          {results.map((r) => (
            <div key={r.id} className="matchResult">
              <div>
                <strong>我</strong>
                <ResultBadge diff={r.mine - r.theirs} />
              </div>
              <div>
                <small>{r.mode}</small>
                <b>
                  {r.mine} : {r.theirs}
                </b>
              </div>
              <div>
                <strong>{r.opponent}</strong>
                <ResultBadge diff={r.theirs - r.mine} />
              </div>
            </div>
          ))}
        </Modal>
      )}
    </main>
  );
}
function App() {
  const invite = normalizeRoomCode(new URLSearchParams(location.search).get('room') || '');
  const [mode, setMode] = useState<Mode | null>(() => {
    const code = localStorage.getItem('qw.room');
    return code && (!invite || invite === code) ? { code } : null;
  });
  const [note, setNote] = useState('');
  function exit(s = '') {
    history.replaceState(null, '', roomUrl(''));
    setNote(s);
    setMode(null);
  }
  const name = localStorage.getItem('qw.name') || '清风';
  if (mode === null) return <Home enter={setMode} note={note} invite={invite} />;
  if (mode === 'local') return <Local name={name} back={() => exit()} />;
  return <Online name={name} request={mode} exit={exit} />;
}
createRoot(document.getElementById('root')!).render(<App />);
