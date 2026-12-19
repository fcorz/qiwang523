// Instrument the game's Web Audio graph, without using the microphone or system audio.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const browser = await chromium.launch();
const p = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});
const errors = [];
p.setDefaultTimeout(4000);
p.on('pageerror', (e) => errors.push(e.message));
await mkdir('test-results', { recursive: true });
await p.addInitScript(() => {
  // Separate decoded short voice clips from synthesized sounds and the two longer tracks.
  const clips = new Set();
  const decode = AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData = async function (...args) {
    const buffer = await decode.apply(this, args);
    if (buffer.duration < 2) clips.add(buffer);
    return buffer;
  };
  window.calls = [];
  window.started = [];
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (clips.has(this.buffer)) window.calls.push(this);
    window.started.push({ loop: this.loop, duration: this.buffer.duration, offset: args[1] || 0 });
    return start.apply(this, args);
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...args) {
    if (dest === this.context.destination && this instanceof GainNode) {
      window.meters ??= [];
      const meter = this.context.createAnalyser();
      meter.fftSize = 1024;
      connect.call(this, meter);
      window.meters.push(meter);
    }
    return connect.call(this, dest, ...args);
  };
  window.peak = (i) => {
    const meter = window.meters[i];
    const data = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(data);
    return Math.max(...data.map(Math.abs));
  };
});
const press = (name) => p.getByRole('button', { name, exact: true }).tap();
try {
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8523');
  await press('声音设置');
  await p.waitForFunction(() => window.peak(0) > 0.003);
  assert.equal(
    await p.evaluate(() => window.started.filter((s) => s.loop && s.duration > 33).length),
    1,
  );
  const voice = p.getByRole('checkbox', { name: '普通话报牌' });
  assert.ok(await voice.isChecked());
  await p.context().setOffline(true);
  const names = ['不要', '要不起', '大你', '炸弹'];
  for (const [i, name] of names.entries()) {
    const before = await p.evaluate(() => window.started.length);
    await press('试听' + name);
    await p.waitForFunction((n) => window.calls.length === n, i + 1);
    await p.waitForFunction(() => window.peak(1) > 0.035);
    if (name === '炸弹') assert.equal(await p.evaluate(() => window.started.length), before + 1);
  }
  assert.equal(await p.evaluate(() => new Set(window.calls.map((s) => s.buffer)).size), 4);
  await p.evaluate(
    () =>
      (window.calls.at(-1).onended = () => {
        window.stopped = true;
      }),
  );
  await voice.tap();
  await p.waitForFunction(() => window.stopped, null, { timeout: 350 });
  await press('试听炸弹');
  await p.waitForTimeout(160);
  assert.equal(await p.evaluate(() => window.calls.length), 4);
  await press('试听赢了');
  await p.waitForFunction(() => window.started.some((s) => s.duration > 3.9 && s.duration < 4.2));
  await voice.tap();
  await p.waitForFunction(() => window.calls.length === 5);
  await p.context().setOffline(false);
  for (const hidden of [true, false]) {
    await p.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await p.waitForFunction(
      (state) => window.meters[0].context.state === state,
      hidden ? 'suspended' : 'running',
    );
  }
  await p.waitForFunction(() => window.peak(0) > 0.003);
  assert.equal(await p.evaluate(() => window.started.filter((s) => s.loop).length), 1);
  await p.screenshot({ path: 'test-results/audio.jpg' });
  await press('关闭背景音乐');
  await p.waitForTimeout(550);
  assert.ok(await p.evaluate(() => window.peak(0) < 0.0001));
  await p.reload();
  await press('声音设置');
  await p.getByRole('button', { name: '开启背景音乐' }).waitFor();
  await press('开启背景音乐');
  await press('关闭出牌音效');
  assert.ok(await p.getByRole('button', { name: '试听炸弹' }).isDisabled());
  await press('开启出牌音效');
  await press('关闭');
  // A one-card blind ending. The player's K beats a 4. Only the winner gets the supplied MP3.
  await p.evaluate(() => {
    const state = {
      hands: [[{ id: 11, rank: 13, suit: 'S' }], []],
      plays: [{ seat: 1, cards: [{ id: 2, rank: 4, suit: 'S' }] }],
      deck: [],
      discard: [],
      turn: 0,
      blind: true,
      won: [[], []],
      log: [],
      step: 10,
      over: false,
      rng: 3,
    };
    localStorage.setItem('qw.save.1', JSON.stringify({ state, id: 'test', round: 1 }));
  });
  await p.reload();
  await press('继续练习');
  await p.waitForFunction(() => window.peak(0) > 0.003);
  await p.waitForTimeout(250);
  await p.context().setOffline(true);
  await press('提示');
  await press('扣牌');
  await p.locator('[data-stage="3"]').waitFor();
  assert.equal(
    await p.evaluate(() => window.started.some((s) => s.duration > 3.9 && s.duration < 4.2)),
    false,
  );
  await p.waitForFunction(() => document.querySelector('.board')?.dataset.stage === 'flip');
  await p.waitForFunction(() => window.started.some((s) => s.duration > 3.9 && s.duration < 4.2));
  await p.waitForTimeout(800);
  assert.ok(await p.evaluate(() => window.peak(0) < 0.0001 && window.peak(1) > 0.005));
  await press('再来一局');
  await p.waitForFunction(() => window.peak(0) > 0.003);
  assert.equal(await p.evaluate(() => window.started.filter((s) => s.loop).length), 1);
  assert.deepEqual(errors, []);
  console.log(
    '音频解码、实测输出、报牌开关、后台暂停恢复、独立静音、设置恢复、离线赢牌、下一局通过',
  );
} finally {
  await browser.close();
}
