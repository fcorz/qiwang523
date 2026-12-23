import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser = await chromium.launch();
const base = process.env.BASE_URL || 'http://127.0.0.1:8523';
const errors = [];
await mkdir('test-results', { recursive: true });
async function player(width, height) {
  const p = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base);
  return p;
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).tap();
const open = (p) => p.locator('.giftTrigger').tap();
const flight = (p, gift, side) =>
  p.locator('.giftFlight.' + gift + '[data-direction="' + side + '"] .giftArc');
const shot = (p, id) => p.screenshot({ path: 'test-results/gifts-' + id + '.png' });
try {
  const p = await player(390, 844);
  await click(p, '人机练习');
  await open(p);
  const grid = p.locator('.giftGrid button');
  assert.deepEqual(await grid.allTextContents(), ['咖啡', '西瓜', '苹果', '玫瑰', '鸡蛋', '番茄']);
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [568, 320],
    [1024, 768],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(220);
    assert.ok(
      await grid.evaluateAll((els) =>
        els.every((el) => {
          const b = el.getBoundingClientRect();
          return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth;
        }),
      ),
    );
    if (width !== 1024) await shot(p, width);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await click(p, '咖啡');
  await flight(p, 'coffee', 'out').waitFor();
  await p.waitForTimeout(310);
  await shot(p, 'toss');
  await p.locator('.giftSteam').waitFor();
  await p.waitForTimeout(280);
  await shot(p, 'latte');
  await flight(p, 'coffee', 'in').waitFor();
  await click(p, '回赠');
  await flight(p, 'coffee', 'out').waitFor();
  await p.reload();
  await click(p, '继续练习');
  await p.context().setOffline(true);
  await open(p);
  await click(p, '西瓜');
  await flight(p, 'melon', 'out').waitFor();
  await flight(p, 'apple', 'in').waitFor();
  await click(p, '回赠');
  await flight(p, 'apple', 'out').waitFor();
  await p.context().setOffline(false);
  await click(p, '返回');
  await click(p, '返回大厅');
  await click(p, '好友对战');
  await click(p, '创建房间');
  await p.locator('.roomInfo h1').waitFor();
  const q = await player(1024, 768);
  await q.goto(p.url());
  await click(q, '加入房间');
  await open(p);
  await click(p, '玫瑰');
  await Promise.all([flight(p, 'rose', 'out').waitFor(), flight(q, 'rose', 'in').waitFor()]);
  await click(q, '回赠');
  await flight(p, 'rose', 'in').waitFor();
  await click(p, '准备好了');
  await click(q, '准备好了');
  for (const page of [p, q]) {
    await page.locator('.board').waitFor();
    assert.equal(await page.locator('.giftFlight').count(), 0);
  }
  await open(q);
  await shot(q, 'pad');
  await p.waitForTimeout(2050);
  await click(q, '鸡蛋');
  await Promise.all([flight(p, 'egg', 'in').waitFor(), flight(q, 'egg', 'out').waitFor()]);
  await p.locator('.giftSplat').waitFor();
  await p.waitForTimeout(240);
  await shot(p, 'splat');
  await click(p, '反击');
  await flight(q, 'egg', 'in').waitFor();
  await q.reload();
  await q.locator('.board').waitFor();
  assert.equal(await q.locator('.giftFlight').count(), 0);
  await open(q);
  await q.getByRole('switch').tap();
  await click(q, '关闭礼物音效');
  await click(q, '关闭礼物面板');
  await p.waitForTimeout(2150);
  await open(p);
  await click(p, '番茄');
  await flight(p, 'tomato', 'out').waitFor();
  await q.waitForTimeout(720);
  assert.equal(await q.locator('.giftFlight').count(), 0);
  await open(q);
  assert.equal(await q.getByRole('switch').getAttribute('aria-checked'), 'true');
  await click(q, '开启礼物音效');
  await click(q, '关闭礼物面板');
  for (const page of [p, q])
    assert.equal(await page.locator('.board').getAttribute('data-step'), '0');
  await q.locator('.opponent .playerInfo').tap();
  await q.getByRole('dialog', { name: '牌局记录' }).waitFor();
  await click(q, '关闭');
  await click(p, '返回');
  await click(p, '返回大厅');
  await q.locator('.home').waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'Gift grid, AI and friend replies, mute, block, reconnect and unchanged round passed',
  );
} finally {
  await browser.close();
}
