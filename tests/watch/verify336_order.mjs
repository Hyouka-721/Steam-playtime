/* 第 336 轮：影视列表排序值从 0~5 放开到 ≥0 无上限，仍按数字更小的靠前。
 *
 * 复验口径：
 *   ① 录入框 #add-order 去掉 max，min=0 / step=1 保留
 *   ② 弹窗实测：6 / 12 / 99 等不再被「0~5」拦截；-1 / 2.5 / abc / badInput 仍被拒
 *   ③ 注入同日同分、order=99/0/12/3/6 的合成数据，确认升序 0<3<6<12<99
 *   ④ 全程阻断 api.github.com，绝不写入真实数据
 *
 * 运行：WATCH_BASE=https://hyouka-721.github.io/Steam-playtime/ node tests/watch/verify336_order.mjs
 */
import { createRequire } from 'module';
const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const BASE = process.env.WATCH_BASE || 'http://127.0.0.1:8895/';
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

/* ---------- A 录入框与校验 ---------- */
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.route('**api.github.com/**', (r) => r.abort());
await page.goto(BASE + 'watch.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForSelector('#w-grid .poster', { timeout: 60000 });
// FAB 仅在「时间轴 + 非统计」视图可见（watch.js:868）
await page.click('#w-avatar');
await page.waitForSelector('#w-tl .tl-item', { timeout: 45000 });
await page.click('#w-fab');
await page.waitForSelector('#w-add[open]', { timeout: 10000 });

const attrs = await page.evaluate(() => {
  const el = document.getElementById('add-order');
  return { max: el.getAttribute('max'), min: el.getAttribute('min'), step: el.getAttribute('step'), propMax: el.max };
});
ok('A1 #add-order 无 max 上限，min=0 / step=1 保留',
  attrs.max === null && attrs.propMax === '' && attrs.min === '0' && attrs.step === '1', JSON.stringify(attrs));

async function probeOrder(raw) {
  await page.evaluate(() => {
    document.getElementById('add-title').value = '';
    document.getElementById('add-en').value = '';
    document.getElementById('add-token').value = 'test-only-token-no-write';
    document.getElementById('w-add-msg').textContent = '';
  });
  await page.fill('#add-order', raw);
  await page.fill('#add-title', '排序契约探针-' + raw + '-' + Date.now());
  await page.click('#w-add-submit');
  await page.waitForTimeout(400);
  return page.evaluate(() => document.getElementById('w-add-msg').textContent || '');
}

for (const raw of ['6', '12', '99', '1000']) {
  const msg = await probeOrder(raw);
  ok(`A2 排序值 ${raw} 通过校验（不报 0~5 上限）`,
    !msg.includes('排序只能填') && !msg.includes('片名不能为空') && !msg.includes('Token'),
    `msg=${JSON.stringify(msg)}`);
}
{
  // Chromium 对 number 框输入 abc 会直接忽略而非置 badInput；badInput 防御分支由单测覆盖
  await page.evaluate(() => {
    document.getElementById('add-title').value = '';
    document.getElementById('add-token').value = 'test-only-token-no-write';
    document.getElementById('w-add-msg').textContent = '';
  });
  await page.fill('#add-order', '');
  await page.fill('#add-title', '排序契约探针-留空-' + Date.now());
  await page.click('#w-add-submit');
  await page.waitForTimeout(400);
  const msg = await page.evaluate(() => document.getElementById('w-add-msg').textContent || '');
  ok('A3 留空按默认 3 通过校验', !msg.includes('排序只能填'), `msg=${JSON.stringify(msg)}`);
}
for (const raw of ['-1', '2.5']) {
  const msg = await probeOrder(raw);
  ok(`A4 非法排序值 ${raw} 仍被拦截`, msg.includes('排序只能填不小于 0'), `msg=${JSON.stringify(msg)}`);
}
ok('A5 录入弹窗零 JS 异常', errs.length === 0, `err=${errs.length}`);
await ctx.close();

/* ---------- B 合成数据实际排序 ---------- */
const ORDERS = [99, 0, 12, 3, 6];
const items = ORDERS.map((o) => ({
  id: `2027-01-02-sort-probe-${o}`,
  title: `排序测试-${o}`,
  kind: 'movie',
  watched_at: '2027-01-02',
  added_at: '2027-01-02T00:00:00+08:00',
  rating: 8,
  order: o,
}));
const DATA = { updated_at: '2099-01-01T00:00:00+08:00', items };
const SHARD = { year: '2027', items };
const MANIFEST = { version: 1, source: 'watch.json', updated_at: DATA.updated_at, total: items.length,
  years: [{ year: '2027', file: '2027.json', count: items.length }] };

const c2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p2 = await c2.newPage();
const e2 = [];
p2.on('pageerror', (e) => e2.push(String(e)));
await p2.route('**api.github.com/**', (r) => r.abort());
await p2.route('**/data/watch.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DATA) }));
await p2.route('**/data/watch/manifest.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MANIFEST) }));
await p2.route('**/data/watch/2027.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SHARD) }));
await p2.route('**/data/watch/2*.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ year: '2026', items: [] }) }));
await p2.goto(BASE + 'watch.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
await p2.waitForSelector('#w-grid .poster', { timeout: 60000 });
await p2.click('#w-avatar');
await p2.waitForSelector('#w-tl .tl-item', { timeout: 30000 });
await p2.waitForFunction(() => document.querySelectorAll('#w-tl .tl-item').length === 5, { timeout: 20000 });

const seq = await p2.evaluate(() => [...document.querySelectorAll('#w-tl .tl-item')]
  .map((el) => /排序测试-(\d+)/.exec(el.innerText || ''))
  .filter(Boolean).map((m) => Number(m[1])));
ok('B1 同日同分 5 条按 order 升序 0<3<6<12<99（含 >5 的值）',
  JSON.stringify(seq) === JSON.stringify([0, 3, 6, 12, 99]), `实测=${JSON.stringify(seq)}`);
ok('B2 合成数据零 JS 异常', e2.length === 0, `err=${e2.length}`);
await c2.close();

await browser.close();
console.log(`\n第 336 轮排序无上限：${pass} PASS / ${fail} FAIL`);
if (fail) process.exit(1);
