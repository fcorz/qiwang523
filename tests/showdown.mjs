import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const dir = 'test-results';
await mkdir(dir, { recursive: true });
const b = await chromium.launch();
const size = { width: 390, height: 844 };
const p = await b.newPage({
  viewport: size,
  hasTouch: true,
  isMobile: true,
  ...(process.env.DEMO ? { recordVideo: { dir, size } } : {}),
});
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.setDefaultTimeout(6500);
const press = (name) => p.getByRole('button', { name, exact: true }).tap();
const shot = (name) => p.screenshot({ path: dir + '/' + name + '.jpg', quality: 94 });
const card = (id, rank, suit = 'S') => ({ id, rank, suit });
const state = {
  hands: [
    [card(5, 7), card(18, 7, 'H'), card(11, 13), card(12, 14), card(4, 6)],
    [card(2, 4), card(3, 5), card(7, 9)],
  ],
  plays: [
    { seat: 0, cards: [card(20, 9, 'H')] },
    { seat: 1, cards: [card(8, 10)] },
  ],
  deck: Array.from({ length: 42 }, (_, i) => card(54 + i, 4)),
  discard: [],
  turn: 0,
  blind: false,
  won: [[], []],
  log: [],
  step: 2,
  over: false,
  rng: 3,
};
async function enter() {
  await p.evaluate(
    (s) => localStorage.setItem('qw.save.1', JSON.stringify({ state: s, id: 'test', round: 1 })),
    state,
  );
  await p.reload();
  await press('继续练习');
  await p.locator('.trick .pcard').first().waitFor();
  await p.waitForTimeout(490);
}
try {
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8523');
  await enter();
  await shot('stack');
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1024, 768],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(130);
    const exposed = await p
      .locator('.trick .pcard')
      .first()
      .evaluate((card) => {
        const r = card.getBoundingClientRect();
        let visible = 0,
          total = 0;
        for (let i = 0; i < 28; i++)
          for (let j = 0; j < 36; j++) {
            const at = document
              .elementsFromPoint(
                r.left + (r.width * (i + 0.5)) / 28,
                r.top + (r.height * (j + 0.5)) / 36,
              )
              .filter((node) => node.classList.contains('pcard'));
            if (at.includes(card)) total++;
            if (at[0] === card) visible++;
          }
        return visible / total;
      });
    console.log(width, height, 'rear card visible', Math.round(100 * exposed) + '%');
    assert.ok(exposed >= 0.16 && exposed <= 0.24);
    if (height > width)
      assert.ok(
        (await p
          .locator('.trick .pcard')
          .first()
          .evaluate((c) => c.offsetWidth)) >
          width * 0.16,
      );
    assert.ok(
      await p
        .locator('.hand__card, .controls button, .trick small, .trick .pcard')
        .evaluateAll((es) =>
          es.every((e) => {
            const r = e.getBoundingClientRect();
            return (
              r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1
            );
          }),
        ),
      width + 'x' + height,
    );
    if (width === 568 || width === 320 || width === 768) await shot('stack-' + width);
  }
  await p.setViewportSize(size);
  if (!process.env.DEMO) {
    state.deck = [card(0, 2), card(1, 3)];
    await enter();
    await press('不要');
    await p.getByText('终极对决').waitFor();
    assert.equal(await p.locator('.controls button:enabled').count(), 0);
    await p.waitForTimeout(620);
    await shot('final-duel');
    await p.getByText('终极对决').waitFor({ state: 'detached' });
    await p.getByText(/请跟 .* 张/).waitFor();
    await p.reload();
    await press('继续练习');
    await p.getByText(/请跟 .* 张/).waitFor();
    assert.equal(await p.locator('.finalDuel').count(), 0);
  }
  state.hands[0] = state.hands[0].slice(0, 2);
  state.hands[1] = [];
  state.plays = [{ seat: 1, cards: [card(24, 13, 'H'), card(37, 13, 'D')] }];
  state.won = [
    [card(8, 10), card(21, 10, 'H'), card(34, 10, 'D'), card(47, 10, 'C')],
    [
      card(50, 13, 'C'),
      card(11, 13),
      card(3, 5),
      card(16, 5, 'H'),
      card(29, 5, 'D'),
      card(42, 5, 'C'),
    ],
  ];
  state.blind = true;
  state.deck = [];
  state.step = 47;
  await enter();
  assert.equal(await p.locator('.trick .pcard--back').count(), 2);
  await press('提示');
  await p.waitForTimeout(320);
  await press('扣牌');
  for (const stage of ['3', '2', '1', '开牌', 'flip', 'result']) {
    await p.waitForFunction((s) => document.querySelector('.board')?.dataset.stage === s, stage);
    if (['3', '2', '1', '开牌'].includes(stage)) {
      assert.equal(await p.locator('.flourish strong').textContent(), stage);
      assert.equal(await p.locator('.trick .pcard--back').count(), 4);
      assert.equal(
        await p
          .locator('.trick .pcard:not(.pcard--back), .controls button:enabled, [role=dialog]')
          .count(),
        0,
      );
      assert.equal(await p.locator('.mine b').innerText(), '40 分');
    }
    if (stage === '3' || stage === 'result') {
      await p.waitForTimeout(380);
      await shot(stage === '3' ? 'countdown' : 'victory');
    }
  }
  assert.equal(await p.locator('.trick .pcard:not(.pcard--back)').count(), 4);
  assert.equal(await p.locator('.victory').innerText(), '我方胜利');
  await p.getByRole('dialog', { name: '你赢了' }).waitFor();
  const badges = p.locator('.resultBadge');
  assert.deepEqual(await badges.allTextContents(), ['胜利', '失败']);
  assert.equal(await p.locator('.mine b').innerText(), '60 分');
  await p.waitForTimeout(520);
  await shot('summary');
  if (!process.env.DEMO) {
    await press('关闭');
    await press('牌局记录');
    assert.deepEqual(await badges.allTextContents(), ['胜利', '失败']);
    await press('关闭');
    await press('查看结算');
    await press('返回大厅');
    await p.evaluate(() => {
      const results = JSON.parse(localStorage.getItem('qw.results'));
      for (const mine of [35, 50])
        results.push({
          id: String(mine),
          mine,
          theirs: 100 - mine,
          mode: '好友',
          opponent: '清风',
        });
      localStorage.setItem('qw.results', JSON.stringify(results));
    });
    await p.reload();
    await press('我的战绩');
    assert.deepEqual(await badges.allTextContents(), [
      '胜利',
      '失败',
      '失败',
      '胜利',
      '平局',
      '平局',
    ]);
    await shot('history');
    await press('关闭');
    await press('游戏规则');
    const rules = p.getByRole('dialog', { name: '游戏规则' });
    for (const viewport of [size, { width: 320, height: 568 }, { width: 568, height: 320 }]) {
      await p.setViewportSize(viewport);
      assert.ok(
        await rules.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
          const last = el.querySelector('article p:last-child').getBoundingClientRect();
          const header = el.querySelector('header').getBoundingClientRect();
          const panel = el.getBoundingClientRect();
          el.scrollTop = 0;
          return (
            el.scrollWidth === el.clientWidth &&
            last.bottom <= panel.bottom + 1 &&
            header.top >= panel.top - 1
          );
        }),
      );
      await shot('rules-' + viewport.width);
    }
    await p.setViewportSize(size);
    await press('关闭');
    // 平手后原先手仍是电脑。即使电脑已出下一手，也要先完整展示这一轮。
    state.hands = [[card(2, 4), card(3, 5)], [card(4, 6)]];
    state.won = [[], []];
    state.plays = [{ seat: 1, cards: [card(15, 4, 'H')] }];
    state.step = 43;
    await enter();
    await p.locator('.hand__card[data-cid="2"]').tap();
    await press('扣牌');
    await p.locator('[data-stage="2"]').waitFor();
    assert.equal(await p.locator('.trick .pcard--back').count(), 2);
    await press('牌局记录');
    assert.equal(await badges.count(), 0);
    assert.equal(await p.locator('.record').count(), 1);
    assert.ok(!(await p.locator('.record').innerText()).includes('♥'));
    await press('关闭');
    await p.locator('.victory').waitFor();
    assert.equal(await p.locator('.victory').innerText(), '平手');
    await p.getByText('请跟 1 张').waitFor();
    assert.equal(await p.locator('.trick .pcard--back').count(), 1);
  }
  assert.deepEqual(errors, []);
  console.log(
    'angled stack with 20% exposed, 2+2 hidden, delayed score, flip, victory and final dialog passed',
  );
} finally {
  const video = p.video();
  await p.close();
  if (video) await video.saveAs(dir + '/showdown.webm');
  await b.close();
}
