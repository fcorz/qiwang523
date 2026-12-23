import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { Gift as Present, Volume2, VolumeX, X } from 'lucide-react';
import { giftCooldown, gifts, type Gift, type GiftEvent } from '../protocol';
import { playGift } from '../lib/sound';
import '../styles/gifts.css';

export type GiftConnection = {
  me: number;
  event?: GiftEvent;
  send: (gift: Gift) => void;
  disabled: boolean;
};
type Props = {
  name: string;
  self: RefObject<HTMLElement | null>;
  network?: GiftConnection;
  paused?: boolean;
  children: ReactNode;
};

type Delivery = { gift: Gift; incoming: boolean };
const replies: Record<Gift, Gift> = {
  coffee: 'coffee',
  melon: 'apple',
  apple: 'melon',
  rose: 'rose',
  egg: 'tomato',
  tomato: 'egg',
};
const prank = (gift: Gift) => gift === 'tomato' || gift === 'egg';
const flightMs = 620;
const types = Object.keys(gifts) as Gift[];

function Icon({ gift }: { gift: Gift }) {
  return (
    <span
      className="giftIcon"
      aria-hidden="true"
      style={{ backgroundPosition: (types.indexOf(gift) * 100) / (types.length - 1) + '% 0' }}
    />
  );
}

function center(node: HTMLElement) {
  const box = node.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function Flight({
  delivery,
  source,
  target,
  sound,
}: {
  delivery: Delivery;
  source: HTMLElement;
  target: HTMLElement;
  sound: boolean;
}) {
  const { gift, incoming } = delivery;
  const [landed, land] = useState(false);
  const audible = useRef(sound);
  audible.current = sound;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      land(true);
      if (audible.current) playGift(gift);
      if (prank(gift) && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        target.animate?.(
          [{ translate: '0' }, { translate: '-4px' }, { translate: '4px' }, { translate: '0' }],
          { duration: 240 },
        );
    }, flightMs);
    return () => clearTimeout(timer);
  }, [gift, target]);
  const start = center(source),
    end = center(target);
  const vertical = Math.abs(start.y - end.y) > 30;
  const style = {
    left: end.x,
    top: end.y,
    '--dx': start.x - end.x + 'px',
    '--dy': start.y - end.y + 'px',
    '--arc-x': vertical ? 'min(22vw, 125px)' : '0px',
    '--arc-y': vertical ? '-3vh' : '-10vh',
    '--spin': prank(gift) ? '350deg' : '18deg',
    '--flight': flightMs + 'ms',
  } as CSSProperties;
  return (
    <div
      className={'giftFlight ' + gift + (landed ? ' landed' : '')}
      style={style}
      data-direction={incoming ? 'in' : 'out'}
      aria-hidden="true"
    >
      <div className="giftArc">
        <Icon gift={gift} />
        {landed && (
          <>
            {gift === 'coffee' && (
              <div className="giftSteam">
                <i />
                <i />
                <i />
              </div>
            )}
            {prank(gift) && <div className="giftSplat" />}
            {Array.from({ length: 9 }, (_, i) => (
              <i
                className="giftParticle"
                key={i}
                style={{ '--ray': i * 40 + 'deg' } as CSSProperties}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function Picker({
  anchor,
  name,
  close,
  choose,
  cooling,
  mute,
  toggleMute,
  blocked,
  toggleBlock,
}: {
  anchor: HTMLElement;
  name: string;
  close: () => void;
  choose: (gift: Gift) => void;
  cooling: boolean;
  mute: boolean;
  toggleMute: () => void;
  blocked: boolean;
  toggleBlock: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    function position() {
      const a = anchor.getBoundingClientRect();
      const gap = 10;
      const x = Math.max(gap, Math.min(a.left - 6, innerWidth - el.offsetWidth - gap));
      const y = Math.max(gap, Math.min(a.bottom + 14, innerHeight - el.offsetHeight - gap));
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.setProperty('--tip', a.x + a.width / 2 - x + 'px');
      el.classList.toggle('belowAvatar', y > a.bottom);
    }
    position();
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('resize', position);
      el.close();
    };
  }, []);
  return (
    <dialog
      className="giftPicker"
      aria-label="牌桌互动"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="giftSheet">
        <div className="giftHeading">
          <Present size={19} />
          <strong>送给{name}</strong>
          <button aria-label={mute ? '开启礼物音效' : '关闭礼物音效'} onClick={toggleMute}>
            {mute ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <button aria-label="关闭礼物面板" onClick={close}>
            <X size={19} />
          </button>
        </div>
        <div className="giftGrid">
          {types.map((gift) => (
            <button key={gift} disabled={cooling} onClick={() => choose(gift)}>
              <Icon gift={gift} />
              {gifts[gift]}
            </button>
          ))}
        </div>
        <div className="giftFoot">
          <button role="switch" aria-checked={blocked} onClick={toggleBlock}>
            <i />
            屏蔽收到的礼物
          </button>
          <span role="status">{cooling ? '稍等一下…' : '免费赠送'}</span>
        </div>
      </div>
    </dialog>
  );
}

export function GiftAvatar({ name, self, network, paused, children }: Props) {
  const opponent = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [blocked, setBlocked] = useState(() => localStorage.getItem('qw.blockGifts') === '1');
  const [mute, setMute] = useState(() => localStorage.getItem('qw.muteGifts') === '1');
  const [cooling, setCooling] = useState(false);
  const [queue, enqueue] = useState<Delivery[]>([]);
  const [reply, setReply] = useState<Gift>();
  const botTimer = useRef<number>(undefined);
  const unavailable = network?.disabled;
  const event = network?.event;
  const [active, setActive] = useState<Delivery>();

  function receive(delivery: Delivery) {
    // 同时投送时顺序播放。翻牌期间仅保留少量待播放的礼物。
    enqueue((items) => [...items.slice(-1), delivery]);
  }
  useEffect(() => {
    if (event && network) receive({ gift: event.gift, incoming: event.from !== network.me });
  }, [event]);
  useEffect(() => {
    if (paused || unavailable) setOpen(false);
    if (unavailable) {
      enqueue([]);
      setActive(undefined);
      setReply(undefined);
    }
  }, [paused, unavailable]);
  useEffect(() => {
    if (blocked) {
      clearTimeout(botTimer.current);
      enqueue((items) => items.filter((item) => !item.incoming));
      setActive((item) => (item?.incoming ? undefined : item));
      setReply(undefined);
    }
  }, [blocked]);
  useEffect(() => {
    if (active || !queue.length || unavailable || paused || open) return;
    const [next, ...rest] = queue;
    enqueue(rest);
    if (!blocked || !next.incoming) setActive(next);
  }, [active, queue, paused, open, unavailable, blocked]);
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => {
      setActive(undefined);
      if (active.incoming) setReply(active.gift);
    }, flightMs + 1220);
    return () => clearTimeout(timer);
  }, [active]);
  useEffect(() => {
    if (!reply || paused) return;
    const timer = window.setTimeout(() => setReply(undefined), 3000);
    return () => clearTimeout(timer);
  }, [reply, paused]);
  useEffect(() => {
    if (!cooling) return;
    const timer = window.setTimeout(() => setCooling(false), giftCooldown);
    return () => clearTimeout(timer);
  }, [cooling]);
  useEffect(() => () => clearTimeout(botTimer.current), []);

  function send(gift: Gift) {
    if (cooling || paused || unavailable) return;
    setOpen(false);
    setReply(undefined);
    setCooling(true);
    if (network) network.send(gift);
    else {
      receive({ gift, incoming: false });
      clearTimeout(botTimer.current);
      if (!blocked)
        botTimer.current = window.setTimeout(
          () => receive({ gift: replies[gift], incoming: true }),
          giftCooldown,
        );
    }
  }
  const mine = self.current,
    other = opponent.current;
  const enabled = !paused && !unavailable;
  return (
    <>
      <button
        className="avatar giftTrigger"
        ref={opponent}
        disabled={!enabled}
        aria-label={'送礼给' + name}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {children}
        <span className="giftMark">
          <Present size={12} strokeWidth={2.6} />
        </span>
      </button>
      {mine &&
        other &&
        createPortal(
          <>
            {enabled && open && (
              <Picker
                anchor={other}
                name={name}
                close={() => setOpen(false)}
                choose={send}
                cooling={cooling}
                mute={mute}
                blocked={blocked}
                toggleMute={() => {
                  localStorage.setItem('qw.muteGifts', mute ? '0' : '1');
                  setMute(!mute);
                }}
                toggleBlock={() => {
                  localStorage.setItem('qw.blockGifts', blocked ? '0' : '1');
                  setBlocked(!blocked);
                }}
              />
            )}
            {active && !(blocked && active.incoming) && (
              <div hidden={!enabled}>
                <Flight
                  delivery={active}
                  source={active.incoming ? other : mine}
                  target={active.incoming ? mine : other}
                  sound={enabled && !mute}
                />
              </div>
            )}
            {enabled && reply && !open && !blocked && (
              <button
                className="giftReply"
                onClick={() => send(reply)}
                disabled={cooling}
                style={{
                  left: Math.max(8, Math.min(center(mine).x - 18, innerWidth - 118)),
                  top: center(mine).y - 70,
                }}
              >
                <Icon gift={reply} />
                {prank(reply) ? '反击' : '回赠'}
              </button>
            )}
          </>,
          document.body,
        )}
    </>
  );
}
