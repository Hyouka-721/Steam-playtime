/* 第 227 轮：海上钢琴师海报替换 + 两游戏中文名 + 群星购买信息
 *   ① 海上钢琴师海报换成纯净版（f77c39e8），三字段同步 + 三档文件存在；
 *   ② Stellaris(281990)→群星、Call of Juarez Gunslinger(204450)→狂野西部：枪手；
 *   ③ 群星购买日期 2026-12-18、价格 14.85 下发到 meta。
 *   纯数据/覆盖表轮，未改 CSS/JS/HTML 版本串、未 bump。
 * 判据：静态数据 8 + 运行时 4 = 12 条。
 * 用法：node tests/watch/verify227_watch.mjs（运行时段需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';
const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const rdData = (p) => fs.readFileSync(ROOT + 'data/' + p, 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x))); };

console.log('== A 静态数据 ==');
const wj = JSON.parse(rd('data/watch.json'));
const it = wj.items.find((x) => x.id === '2019-12-21-la-leggenda-del-pianista-sull-oceano');
ok('A1 海上钢琴师海报三字段指向新 hash f77c39e8',
  !!it && /f77c39e8\.webp$/.test(it.poster) && /f77c39e8-320\.webp$/.test(it.poster_320) && /f77c39e8-480\.webp$/.test(it.poster_480),
  it && { poster: it.poster, h: it.poster_h });
ok('A2 新海报高度更新为 960（原 918）', !!it && it.poster_h === 960, it && { poster_h: it.poster_h });
const stem = 'la-leggenda-del-pianista-sull-oceano-f77c39e8';
const filesExist = [stem + '.webp', stem + '-320.webp', stem + '-480.webp'].every((f) => fs.existsSync(ROOT + 'docs/img/watch/' + f));
ok('A3 三档新海报文件均存在', filesExist);
const oldStem = 'la-leggenda-del-pianista-sull-oceano-f97b71de';
const oldGone = [oldStem + '.webp', oldStem + '-320.webp', oldStem + '-480.webp'].every((f) => !fs.existsSync(ROOT + 'docs/img/watch/' + f));
ok('A4 旧三档海报已删除', oldGone);
const boot = JSON.parse((rd('watch.html').match(/window\.__WATCH_BOOT=(\{[\s\S]*?\});<\/script>/) || ['', '{}'])[1]);
const bootIt = (boot.items || []).find((x) => x.id === '2019-12-21-la-leggenda-del-pianista-sull-oceano');
ok('A5 首屏内联快照同步新海报', !!bootIt && /f77c39e8/.test(bootIt.poster), bootIt && { poster: bootIt.poster });
const shard2019 = JSON.parse(rd('data/watch/2019.json'));
const shIt = shard2019.items.find((x) => x.id === '2019-12-21-la-leggenda-del-pianista-sull-oceano');
ok('A6 2019 分片同步新海报', !!shIt && /f77c39e8/.test(shIt.poster));
const names = JSON.parse(rdData('overrides/game-names.json'));
ok('A7 游戏名覆盖：群星 + 狂野西部：枪手', names['281990'] === '群星' && names['204450'] === '狂野西部：枪手', { s: names['281990'], cj: names['204450'] });
const dates = JSON.parse(rdData('overrides/purchase-dates.json'));
const prices = JSON.parse(rdData('overrides/purchase-prices.json'));
const meta = JSON.parse(rd('data/meta.json'));
const g = meta.games_lifetime && meta.games_lifetime['281990'];
ok('A8 群星购买信息下发 meta（2026-12-18 / 14.85）',
  dates['281990'] === '2026-12-18' && prices['281990'] === 14.85 &&
  !!g && g.purchased_at === '2026-12-18' && g.purchase_price === 14.85 && g.name === '群星',
  g && { name: g.name, purchased_at: g.purchased_at, purchase_price: g.purchase_price });

console.log('== B 运行时（本地 8895）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });
// 强制加载海上钢琴师海报（可能在视口外）
const poster = await p.evaluate(async () => {
  const el = [...document.querySelectorAll('.poster')].find((e) => (e.innerText || '').indexOf('海上钢琴师') >= 0);
  const img = el && el.querySelector('img');
  const src = img && img.getAttribute('src');
  const res = await new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve({ ok: true, w: im.naturalWidth, h: im.naturalHeight });
    im.onerror = () => resolve({ ok: false });
    im.src = src;
  });
  return { src, ...res };
});
ok('B1 海上钢琴师海报真实加载且为新 hash', poster.ok && /f77c39e8/.test(poster.src || '') && poster.w > 0, poster);
const card = await p.evaluate(() => {
  const el = [...document.querySelectorAll('.poster')].find((e) => (e.innerText || '').indexOf('海上钢琴师') >= 0);
  return el && { name: el.querySelector('.poster-name') && el.querySelector('.poster-name').textContent.trim(), text: el.innerText.slice(0, 80) };
});
ok('B2 卡片仍是海上钢琴师（未串片）', !!card && card.name === '海上钢琴师', card);
ok('B3 无横向溢出、无 JS 异常', !(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) && errs.length === 0, { errs: errs.slice(0, 3) });

// index 页：群星显示名 + 档案抽屉购买信息
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.rank-item').length > 0, null, { timeout: 20000 });
const idx = await p.evaluate(() => {
  const t = document.body.innerText || '';
  return { hasQunxing: t.indexOf('群星') >= 0, noStellaris: t.indexOf('Stellaris') < 0, hasWildWest: t.indexOf('狂野西部：枪手') >= 0 };
});
ok('B4 index 显示群星、无 Stellaris', idx.hasQunxing && idx.noStellaris, idx);
await browser.close();
console.log(`\n第 227 轮：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
