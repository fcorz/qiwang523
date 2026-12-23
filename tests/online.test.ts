import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { startServer } from '../server/server';
import { choose } from '../src/ai';
import { victor, sum, type View } from '../src/rules';
import type { ClientMessage, ServerMessage, RoomView, GiftEvent } from '../src/protocol';

class Peer {
  gifts: GiftEvent[] = [];
  token = randomBytes(24).toString('hex');
  ws!: WebSocket;
  room!: RoomView;
  errors: string[] = [];
  closed = '';
  async join(port: number, code = '', restore = false, create?: boolean) {
    this.ws = new WebSocket('ws://127.0.0.1:' + port + '/ws');
    this.ws.on('message', (data) => {
      const m = JSON.parse(data.toString()) as ServerMessage;
      if (m.t === 'room') {
        const r = m.room;
        if (r.game) {
          assert.ok(!('deck' in r.game || 'hands' in r.game || 'rng' in r.game));
          assert.equal(r.game.me, r.seat);
          if (r.game.facedown && r.game.turn === r.seat)
            assert.deepEqual(r.game.plays, [{ seat: 1 - r.seat, cards: [] }]);
        }
        this.room = r;
      } else if (m.t === 'gift') this.gifts.push(m);
      else if (m.t === 'error') this.errors.push(m.message);
      else this.closed = m.message;
    });
    await new Promise<void>((resolve) => this.ws.once('open', () => resolve()));
    this.send({ t: 'join', token: this.token, code, restore, create, name: 'test' });
    await until(() => !!this.room || !!this.closed);
  }
  send(msg: ClientMessage) {
    this.ws.send(JSON.stringify(msg));
  }
}
async function until(done: () => boolean) {
  for (let i = 0; i < 400; i++) {
    if (done()) return;
    await delay(5);
  }
  assert.fail('等待牌局更新超时');
}

test('自选房间号保留前导零，重号不占座，过期邀请不会创建房间', async (t) => {
  const app = startServer({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());
  const port = await app.ready;
  const host = new Peer(),
    friend = new Peer(),
    duplicate = new Peer();
  await host.join(port, '0012', false, true);
  assert.equal(host.room.code, '0012');
  await duplicate.join(port, '0012', false, true);
  assert.match(duplicate.closed, /已被使用/);
  await friend.join(port, '0012', false, false);
  assert.equal(friend.room.id, host.room.id);
  const invalid = new Peer();
  await invalid.join(port, '12', false, true);
  assert.match(invalid.closed, /4 位/);
  host.send({ t: 'leave' });
  await until(() => !!friend.closed);
  const expired = new Peer();
  await expired.join(port, '0012', false, false);
  assert.match(expired.closed, /不存在/);
  assert.equal(app.hub.stats().rooms, 0);
});

test('互动礼物校验房间、牌局、种类、发送者与冷却，回座不重播', async (t) => {
  const app = startServer({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());
  const port = await app.ready;
  const host = new Peer(),
    guest = new Peer(),
    isolated = new Peer();
  await host.join(port);
  await isolated.join(port);
  const coffee = { t: 'gift', round: 0, gift: 'coffee' } as const;
  host.send(coffee);
  await until(() => host.errors.length === 1);
  await guest.join(port, host.room.code);
  host.send({ ...coffee, gift: '__proto__' } as unknown as ClientMessage);
  host.send({ ...coffee, round: 1 });
  await until(() => host.errors.length === 3);
  const forged = { ...coffee, from: 1 };
  host.send(forged);
  host.send(coffee);
  await until(() => host.errors.length === 4 && guest.gifts.length === 1);
  assert.deepEqual(host.gifts, [{ ...coffee, from: 0 }]);
  assert.deepEqual(guest.gifts, host.gifts);
  guest.send({ ...coffee, gift: 'melon' });
  await until(() => host.gifts.length === 2);
  assert.equal(host.gifts[1].from, 1);
  assert.deepEqual(isolated.gifts, []);
  guest.ws.close();
  await until(() => !host.room.online[1]);
  const restored = new Peer();
  restored.token = guest.token;
  await restored.join(port, host.room.code, true);
  restored.send(coffee);
  await until(() => restored.errors.length === 1);
  assert.deepEqual(restored.gifts, []);
  assert.equal(host.gifts.length, 2);
});

test('双端联机完整对局、暗牌断线回座、重复提交、再来一局与超时解散', async (t) => {
  const app = startServer({ host: '127.0.0.1', port: 0, config: { seatGraceMs: 80 } });
  t.after(() => app.close());
  const port = await app.ready;
  const a = new Peer(),
    b = new Peer(),
    c = new Peer(),
    players = [a, b];
  await a.join(port);
  const code = a.room.code;
  assert.equal(code.length, 4);
  a.send({ t: 'ready', round: 0 });
  await b.join(port, code);
  await c.join(port, code);
  assert.equal(c.closed, '房间已满');
  assert.equal(Boolean(a.room.game), false);
  b.send({ t: 'ready', round: 0 });
  await until(() => players.every((p) => p.room.game?.step === 0));
  const wrong = players[1 - a.room.game!.turn];
  wrong.send({ t: 'act', round: 1, step: 0, action: { type: 'pass' } });
  await until(() => wrong.errors.length > 0);
  assert.equal(a.room.game!.step, 0);
  let restored = false;
  while (!a.room.game!.over) {
    const s: View = a.room.game!,
      p: Peer = players[s.turn];
    const msg: ClientMessage = { t: 'act', step: s.step, round: 1, action: choose(p.room.game!) };
    p.send(msg);
    if (!s.step) p.send(msg);
    await until(() => players.every((x) => x.room.game!.step === s.step + 1));
    if (s.step === 0) await until(() => p.errors.includes('牌局已更新'));
    const next = a.room.game!;
    if (next.facedown && !restored) {
      const follower = players[next.turn];
      p.ws.close();
      await until(() => !!follower.room.waitUntil);
      follower.send({ t: 'act', step: next.step, round: 1, action: choose(follower.room.game!) });
      await until(() => follower.errors.includes('对方暂时离线'));
      const again = new Peer();
      again.token = p.token;
      await again.join(port, code, true);
      assert.deepEqual(again.room.game, p.room.game);
      again.ws.close();
      await until(() => !follower.room.online[1 - next.turn]);
      const previous = p.room;
      delete (p as Partial<Peer>).room;
      await p.join(port, code, true);
      await until(() => !follower.room.waitUntil);
      assert.deepEqual(p.room.game, previous.game);
      restored = true;
    }
    await delay(43);
  }
  assert.equal(restored, true);
  assert.equal(sum(a.room.game!.won.flat()), 100);
  assert.deepEqual(a.room.game!.won, b.room.game!.won);
  const first = victor(a.room.game!);
  players.forEach((x) => x.send({ t: 'ready', round: 1 }));
  await until(() => players.every((x) => x.room.round === 2));
  if (first !== undefined) assert.equal(b.room.game!.turn, first);
  b.send({ t: 'act', round: 1, step: 0, action: { type: 'pass' } });
  await until(() => b.errors.includes('牌局已更新'));
  assert.equal(b.room.game!.step, 0);
  b.ws.close();
  await until(() => !!a.room.waitUntil);
  await delay(95);
  a.send({ t: 'cancel' });
  await until(() => !!a.closed);
  assert.equal(app.hub.stats().rooms, 0);
});
