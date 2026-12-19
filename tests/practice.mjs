import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  reducedMotion: 'reduce',
});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.setDefaultTimeout(7000);
const press = (name) => page.getByRole('button', { name, exact: true }).tap();
await mkdir('test-results', { recursive: true });
try {
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8523');
  await press('人机练习');
  await page.context().setOffline(true);
  let blind = false;
  for (let n = 0; n < 120; n++) {
    await page.locator('.controls button:enabled').first().waitFor();
    if (await page.getByText('查看结算').count()) break;
    if ((await page.getByText('扣牌', { exact: true }).count()) && !blind) {
      blind = true;
      await page.screenshot({ path: 'test-results/blind.jpg' });
    }
    const previous = await page.locator('.opponent small').first().innerText();
    if (await page.getByRole('button', { name: '提示' }).isEnabled()) await press('提示');
    const action = page.locator('.controls .btn--felt-primary');
    if (await action.isEnabled()) await action.tap();
    else await press('不要');
    await page.waitForTimeout(100);
    if (n === 119) throw new Error('play stalled, opponent ' + previous);
  }
  await page.getByRole('dialog').waitFor();
  assert.ok(blind);
  const score = await page.locator('.scoreline b').allTextContents();
  assert.equal(
    score.reduce((n, v) => n + parseInt(v), 0),
    100,
  );
  await page.screenshot({ path: 'test-results/result.jpg' });
  await press('再来一局');
  await page.getByText('第 2 局').waitFor();
  console.log('Offline game, reveal, rematch passed', score, errors);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
