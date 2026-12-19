import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

await mkdir('test-results', { recursive: true });
const browser = await chromium.launch();
const size = { width: 390, height: 844 };
const page = await browser.newPage({
  viewport: size,
  hasTouch: true,
  isMobile: true,
  ...(process.env.DEMO ? { recordVideo: { dir: 'test-results', size } } : {}),
});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.setDefaultTimeout(7500);
const press = (name) => page.getByRole('button', { name, exact: true }).tap();
const shot = (name) => page.screenshot({ path: 'test-results/' + name + '.jpg', quality: 94 });
const card = (rank, i = 0) => ({
  id: rank > 15 ? rank + 36 : rank - 2 + 13 * i,
  rank,
  suit: rank > 15 ? 'J' : ['S', 'H', 'C', 'D'][i],
});
const state = {
  hands: [
    [card(8), card(8, 1), card(8, 2), card(6), card(4)],
    [card(7), card(3), card(11)],
  ],
  plays: [{ seat: 1, cards: [card(13), card(13, 1)] }],
  deck: [card(9), card(2), card(12), card(5), card(7, 1), card(9, 1)],
  discard: [],
  turn: 0,
  blind: false,
  won: [[], []],
  log: [],
  step: 7,
  over: false,
  rng: 1,
};
async function loadGame() {
  await page.evaluate(
    (state) => localStorage.setItem('qw.save.1', JSON.stringify({ state, id: 'demo', round: 1 })),
    state,
  );
  await page.reload();
  await press('继续练习');
  await page.locator('.hand__card').first().waitFor();
  await page.waitForTimeout(460);
}
try {
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8523');
  await loadGame();
  for (const c of state.hands[0].slice(0, 3)) await page.locator('[data-cid="' + c.id + '"]').tap();
  assert.equal(await page.locator('.burst').count(), 0);
  await press('出牌');
  await page.locator('.burst--bomb').waitFor();
  await page.waitForTimeout(280);
  await shot('fuse');
  await page.waitForTimeout(290);
  await shot('burst');
  await page.locator('.burst').waitFor({ state: 'detached' });
  await page.waitForTimeout(450);
  if (!process.env.DEMO) {
    await page.reload();
    await press('继续练习');
    assert.equal(await page.locator('.burst').count(), 0);
    state.hands = [[card(16), card(17)], []];
    state.blind = true;
    state.deck = [];
    await loadGame();
    await press('提示');
    await press('扣牌');
    await page.locator('[data-stage="3"]').waitFor();
    assert.equal(await page.locator('.burst').count(), 0);
    await page.locator('[data-stage="1"]').waitFor();
    assert.equal(await page.locator('.burst').count(), 0);
    await page.locator('.burst--rocket').waitFor();
    assert.equal(await page.locator('.board').getAttribute('data-stage'), 'flip');
    await page.waitForTimeout(660);
    await shot('rocket');
    await page.locator('.victory').waitFor();
    assert.equal(await page.locator('.burst').count(), 0);
    await page.getByRole('dialog', { name: '你赢了' }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log('炸弹出牌、特效回收、扣牌保密及胜负顺序通过');
} finally {
  const video = page.video();
  await page.close();
  if (video) await video.saveAs('test-results/bomb.webm');
  await browser.close();
}
