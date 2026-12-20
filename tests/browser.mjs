import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const url = process.env.BASE_URL || 'http://127.0.0.1:8523';
const browser = await chromium.launch();
const errors = [];
await mkdir('test-results', { recursive: true });
async function page(width, height) {
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  p.setDefaultTimeout(7500);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url);
  return p;
}
const capture = async (p, name) =>
  p.screenshot({ path: 'test-results/' + name + '.jpg', quality: 90 });
const press = (p, name) => p.getByRole('button', { name, exact: true }).tap();
try {
  const p = await page(390, 844);
  await capture(p, 'home');
  await press(p, '人机练习');
  await p.locator('.hand__card').first().waitFor();
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
    [320, 568],
    [568, 320],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(170);
    await capture(p, 'table-' + width);
    const fits = await p.locator('.hand__card, .controls button, .avatar').evaluateAll((els) =>
      els.every((el) => {
        const b = el.getBoundingClientRect();
        return (
          b.bottom <= innerHeight + 1 && b.top >= 0 && b.left >= 0 && b.right <= innerWidth + 1
        );
      }),
    );
    console.log(width, height, fits);
    if (!fits) errors.push('overflow ' + width);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.reload();
  await press(p, '继续练习');
  await p.locator('.hand__card').first().waitFor();
  await press(p, '返回');
  await press(p, '返回大厅');
  await press(p, '好友对战');
  await p.getByLabel('房间号').fill('0023');
  await press(p, '创建房间');
  const code = await p.locator('.roomInfo h1').innerText();
  assert.equal(code, '0023');
  assert.equal(new URL(p.url()).search, '?room=0023');
  // 截取实际传给剪贴板的内容，不覆盖本机剪贴板。
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text;
        },
      },
    });
  });
  await press(p, '复制邀请链接');
  const invite = await p.evaluate(() => window.copied);
  assert.equal(invite, p.url());
  await p.reload();
  await p.locator('.roomInfo h1').waitFor();
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
    document.addEventListener('copy', (event) => {
      event.preventDefault();
      const field = document.activeElement;
      window.copied = field.value.slice(field.selectionStart, field.selectionEnd);
    });
  });
  await press(p, '复制邀请链接');
  assert.equal(await p.evaluate(() => window.copied), invite);
  const q = await page(1024, 768);
  await q.goto(invite);
  assert.equal(await q.getByLabel('房间号').inputValue(), code);
  await press(q, '加入房间');
  assert.equal(await q.locator('.roomInfo h1').innerText(), code);
  await press(p, '准备好了');
  await press(q, '准备好了');
  for (const device of [p, q]) await device.locator('.hand__card').first().waitFor();
  const first = (await p.getByText('你先出牌').count()) ? p : q;
  const second = first === p ? q : p;
  await first.locator('.hand__card').first().tap();
  await press(first, '出牌');
  await second.locator('.trick .pcard').first().waitFor();
  await second.reload();
  await second.locator('.trick .pcard').first().waitFor();
  await press(second, '不要');
  await first.locator('.tally').filter({ hasText: '上回合' }).waitFor();
  await second.locator('.tally').filter({ hasText: '上回合' }).waitFor();
  await capture(p, 'friends');
  // Only use public controls, including during hidden play. Wait for both clients after each move.
  let checkedHidden = false;
  const intros = [p, q].map((device) => device.locator('.finalDuel').waitFor({ timeout: 90000 }));
  for (let n = 0; n < 130; n++) {
    const available = '.controls button:enabled';
    await Promise.race([
      p.locator(available).first().waitFor(),
      q.locator(available).first().waitFor(),
    ]);
    if ((await p.getByText('查看结算').count()) || (await q.getByText('查看结算').count())) break;
    const active = (await p.locator(available).count()) ? p : q;
    if (!checkedHidden && (await active.getByText(/请跟 .* 张/).count())) {
      checkedHidden = true;
      await active.reload();
      await active.getByText(/请跟 .* 张/).waitFor();
      assert.ok(await active.locator('.trick .pcard--back').count());
      assert.equal(await active.locator('.trick .pcard:not(.pcard--back)').count(), 0);
    }
    const step = Number(await active.locator('.board').getAttribute('data-step'));
    if (await active.getByRole('button', { name: '提示' }).isEnabled()) await press(active, '提示');
    const submit = active.locator('.controls .btn--felt-primary');
    if (await submit.isEnabled()) await submit.tap();
    else await press(active, '不要');
    for (const device of [p, q])
      await device.locator('.board[data-step="' + (step + 1) + '"]').waitFor();
  }
  assert.ok(checkedHidden);
  await Promise.all(intros);
  for (const device of [p, q]) {
    await device.getByRole('dialog').waitFor();
    const totals = await device.locator('.scoreline b').allTextContents();
    assert.equal(
      totals.reduce((s, x) => s + parseInt(x), 0),
      100,
    );
    await press(device, '再来一局');
  }
  for (const device of [p, q]) await device.getByText('第 2 局').waitFor();
  await press(p, '返回');
  await press(p, '返回大厅');
  for (const device of [p, q]) {
    await device.locator('.home').waitFor();
    assert.equal(new URL(device.url()).search, '');
  }
  assert.deepEqual(errors, []);
  console.log('Browser smoke passed');
} finally {
  await browser.close();
}
