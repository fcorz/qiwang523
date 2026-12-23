import { randomBytes, randomInt } from 'node:crypto';
import { makeTable } from '../src/game';
import { victor } from '../src/rules';
import {
  cleanPlayerName,
  gifts,
  giftCooldown,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type ServerMessage,
  type ClientMessage,
} from '../src/protocol';

export const DEFAULT_CONFIG = { seatGraceMs: 120_000, roomIdleMs: 900_000 };
export type ServerConfig = typeof DEFAULT_CONFIG;
type Send = (m: ServerMessage) => void;
type Player = {
  name: string;
  token: string;
  send: Send | null;
  ready: boolean;
  leftAt: number;
  nextGift?: number;
};
type Room = {
  id: string;
  code: string;
  seats: Player[];
  round: number;
  table?: ReturnType<typeof makeTable>;
};

export class Hub {
  private rooms = new Map<string, Room>();
  private attempts = new Map<string, { count: number; until: number }>();
  constructor(private config: ServerConfig) {}
  stats() {
    return { rooms: this.rooms.size };
  }
  private end(r: Room, message: string) {
    r.table?.dispose();
    this.rooms.delete(r.code);
    for (const p of r.seats) {
      p.send?.({ t: 'closed', message });
      p.send = null;
    }
  }
  private publish(r: Room) {
    const away = r.seats.find((p) => !p.send);
    r.seats.forEach((p, i) =>
      p.send?.({
        t: 'room',
        room: {
          code: r.code,
          id: r.id,
          seat: i,
          names: r.seats.map((p) => p.name),
          ready: r.seats.map((p) => p.ready),
          online: r.seats.map((p) => !!p.send),
          round: r.round,
          waitUntil:
            away && r.table && !r.table.isOver() ? away.leftAt + this.config.seatGraceMs : 0,
          game: r.table?.view(i),
        },
      }),
    );
  }
  private create(code: string) {
    while (!code || this.rooms.has(code)) {
      code = Array.from(
        { length: ROOM_CODE_LENGTH },
        () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)],
      ).join('');
    }
    const r: Room = { id: randomBytes(12).toString('hex'), code, round: 0, seats: [] };
    this.rooms.set(code, r);
    return r;
  }
  connect(send: Send, ip: string) {
    let room: Room | undefined, player: Player | undefined;
    const close = (message: string) => send({ t: 'closed', message });
    const error = (message: string) => send({ t: 'error', message });
    const join = (m: Extract<ClientMessage, { t: 'join' }>) => {
      if (
        !/^[0-9a-f]{48}$/.test(String(m.token)) ||
        typeof m.token !== 'string' ||
        typeof m.code !== 'string'
      )
        return close('无法识别座位');
      const now = Date.now();
      let rate = this.attempts.get(ip);
      if (!rate || rate.until <= now) {
        rate = { count: 0, until: now + 60000 };
        this.attempts.set(ip, rate);
      }
      if (rate.count >= 15) return close('尝试过于频繁，请稍后再试');
      // 旧客户端用空房间号创建随机房。指定房间号时，创建与加入必须分开。
      const creating = m.create ?? !m.code;
      if (m.code && (m.code.length !== ROOM_CODE_LENGTH || normalizeRoomCode(m.code) !== m.code))
        return close('请输入 4 位数字或字母');
      if ((!m.code && !creating) || (creating && m.restore)) return close('房间已失效');
      const existing = this.rooms.get(m.code);
      if (creating && existing && existing.seats[0]?.token !== m.token) {
        rate.count++;
        return close('房间号已被使用，请换一个');
      }
      const r = existing ?? (creating ? this.create(m.code) : undefined);
      if (!r) {
        rate.count++;
        return close('房间不存在或已结束');
      }
      let p = r.seats.find((x) => x.token === m.token);
      if (!p) {
        if (m.restore || r.seats.length === 2) {
          rate.count++;
          return close(m.restore ? '原座位已失效' : '房间已满');
        }
        if (creating) rate.count++;
        let name = cleanPlayerName(m.name) || '玩家';
        if (r.seats.some((other) => other.name === name)) name += '②';
        p = { name, token: m.token, ready: false, send: null, leftAt: 0 };
        r.seats.push(p);
      }
      p.send?.({ t: 'closed', message: '已在其他页面回座' });
      p.send = send;
      p.leftAt = 0;
      room = r;
      player = p;
      this.publish(r);
    };
    return {
      onMessage: (raw: string) => {
        let m: ClientMessage;
        try {
          m = JSON.parse(raw);
        } catch {
          return error('消息格式错误');
        }
        if (!m || typeof m !== 'object') return error('操作无效');
        if (!room && m.t === 'join') return join(m);
        const r = room,
          p = player;
        if (!r || !p || p.send !== send || this.rooms.get(r.code) !== r)
          return error('请重新进入房间');
        if (m.t === 'sync') return this.publish(r);
        if (m.t === 'leave') return this.end(r, '已离开房间，本次连接结束');
        const away = r.seats.find((x) => !x.send);
        if (m.t === 'gift') {
          if (typeof m.gift !== 'string' || !Object.hasOwn(gifts, m.gift)) return error('未知礼物');
          if (r.round !== m.round || r.seats.length !== 2 || away)
            return error('请等好友就座后再送礼');
          const now = Date.now();
          if (now < (p.nextGift ?? 0)) return error('送得太快了，请稍等');
          p.nextGift = now + giftCooldown;
          // 只转发当前连接的座位和白名单道具，不落盘、不放入重连快照。
          const from = r.seats.indexOf(p);
          for (const seat of r.seats)
            seat.send?.({ t: 'gift', gift: m.gift, from, round: r.round });
          return;
        }
        if (m.t === 'cancel' && away && Date.now() - away.leftAt >= this.config.seatGraceMs)
          return this.end(r, '好友未返回，本局不计胜负');
        if (m.t === 'ready' && m.round === r.round && (!r.table || r.table.isOver())) {
          p.ready = true;
          if (r.seats.length === 2 && r.seats.every((x) => x.ready && x.send)) {
            const first = r.table ? victor(r.table.state) : undefined;
            r.table?.dispose();
            r.table = makeTable(
              r.seats.map((x) => x.name),
              true,
              first,
            );
            r.round++;
            for (const x of r.seats) x.ready = false;
          }
        } else if (
          m.t === 'act' &&
          r.table &&
          m.round === r.round &&
          m.step === r.table.state.step &&
          !away
        ) {
          const why = r.table.act(r.seats.indexOf(p), m.action);
          if (why) error(why);
        } else error(away ? '对方暂时离线' : '牌局已更新');
        this.publish(r);
      },
      onClose: () => {
        if (!room || !player || player.send !== send) return;
        player.leftAt = Date.now();
        player.send = null;
        player.ready = false;
        this.publish(room);
      },
    };
  }
  sweep() {
    const now = Date.now();
    for (const [ip, r] of this.attempts) if (now >= r.until) this.attempts.delete(ip);
    for (const r of this.rooms.values()) {
      if (r.seats.every((p) => !p.send && now - p.leftAt >= this.config.roomIdleMs))
        this.end(r, '房间已过期');
      else if (
        (!r.table || r.table.isOver()) &&
        r.seats.some((p) => !p.send && now - p.leftAt >= this.config.seatGraceMs)
      )
        this.end(r, '好友已离开');
    }
  }
  dispose() {
    for (const r of this.rooms.values()) this.end(r, '房间已关闭');
  }
}
