/* online213_watch.mjs — 第 213 轮上线复验：栏内 10px / 顶部 12px / 行间距 16px
 * ① 指纹：线上 watch.html 版本 watch.css?v=100 / watch.js?v=72，css/js 与本地 EOL 归一 MD5 全等；
 * ② 1920 实测：按钮距栏顶 10px、筛选栏底→海报顶 12px、两排之间 16px；
 * ③ computed：bar padding-top 10 / bottom 0、main padding-top 12、grid gap 16×12；
 * ④ 零 JS 异常。全程只读，--no-proxy-server。
 * 用法：node tests/online/online213_watch.mjs
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import crypto from 'node:crypto';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const SITE = process.env.ONLINE_SITE || 'https://hyouka-721.github.io/Steam-playtime/';
const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const md5 = (s) => crypto.createHash('md5').update(Buffer.from(String(s).replace(/\r\n/g, '\n'), 'utf8')).digest('hex');
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x)));
};

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });

console.log('== A 线上指纹 ==');
await page.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
const fp = await page.evaluate(async ({ site }) => {
  const get = async (u) => { const r = await fetch(site + u, { cache: 'reload' }); return { status: r.status, text: await r.text() }; };
  const cb = Date.now();
  const [wh, wc, wj] = await Promise.all([
    get('watch.html?cb=' + cb), get('watch.css?v=100&cb=' + cb), get('watch.js?v=72&cb=' + cb),
  ]);
  return {
    statuses: [wh.status, wc.status, wj.status],
    cssTag: (wh.text.match(/watch\.css\?v=\d+/) || [])[0],
    jsTag: (wh.text.match(/watch\.js\?v=\d+/) || [])[0],
    css: wc.text, js: wj.text,
  };
}, { site: SITE });
ok('A1 线上版本：watch.css?v=100 / watch.js?v=72',
  fp.cssTag === 'watch.css?v=100' && fp.jsTag === 'watch.js?v=72', { css: fp.cssTag, js: fp.jsTag });
ok('A2 三个资源均 200', fp.statuses.every((s) => s === 200), fp.statuses);
ok('A3 线上 css/js 与本地逐字节一致（EOL 归一 MD5）',
  md5(fp.css) === md5(rd('watch.css')) && md5(fp.js) === md5(rd('watch.js')),
  { css: md5(fp.css).slice(0, 8), js: md5(fp.js).slice(0, 8) });

console.log('== B 线上几何（1920）==');
await page.waitForFunction(() => document.querySelectorAll('.w-grid > .poster').length > 10, { timeout: 30000 });
await page.waitForTimeout(300);
const m = await page.evaluate(() => {
  const grid = document.getElementById('w-grid');
  const bar = document.querySelector('.w-bar');
  const main = document.querySelector('.w-main');
  const gs = getComputedStyle(grid), bs = getComputedStyle(bar), ms = getComputedStyle(main);
  const seg = document.querySelector('.w-seg').getBoundingClientRect();
  const br = bar.getBoundingClientRect();
  const cards = [...grid.children].map((c) => c.getBoundingClientRect());
  const firstTop = Math.min(...cards.map((r) => r.top));
  const firstBottom = Math.max(...cards.filter((r) => Math.abs(r.top - firstTop) < 2).map((r) => r.bottom));
  const secondTop = Math.min(...cards.filter((r) => r.top > firstTop + 10).map((r) => r.top));
  return {
    barPadTop: parseFloat(bs.paddingTop), barPadBottom: parseFloat(bs.paddingBottom),
    mainPadTop: parseFloat(ms.paddingTop),
    rowGap: parseFloat(gs.rowGap), colGap: parseFloat(gs.columnGap),
    barTopToSegTop: +(seg.top - br.top).toFixed(2),
    barBottom: br.bottom, firstTop, firstBottom, secondTop, cards: cards.length,
  };
});
ok('B1 栏内按钮距栏顶 = 10px', Math.abs(m.barTopToSegTop - 10) <= 0.6, { gap: m.barTopToSegTop });
ok('B2 筛选栏底 → 第一排海报顶 = 12px', Math.abs((m.firstTop - m.barBottom) - 12) <= 0.6,
  { gap: +(m.firstTop - m.barBottom).toFixed(2) });
ok('B3 两排海报之间 = 16px', Math.abs((m.secondTop - m.firstBottom) - 16) <= 0.6,
  { gap: +(m.secondTop - m.firstBottom).toFixed(2) });
ok('B4 computed：bar padding-top 10 / bottom 0、main padding-top 12、grid gap 16×12',
  m.barPadTop === 10 && m.barPadBottom === 0 && m.mainPadTop === 12 && m.rowGap === 16 && m.colGap === 12,
  { barTop: m.barPadTop, barBottom: m.barPadBottom, mainTop: m.mainPadTop, row: m.rowGap, col: m.colGap });
ok('B5 海报墙正常渲染（>40 张卡）', m.cards > 40, m.cards);
ok('C1 零页面异常', errs.length === 0, errs);

await browser.close();
console.log(`\n第 213 轮线上复验：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
