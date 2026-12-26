import { V } from '../tools/versions.mjs';
/* 第 213 轮：海报墙三处垂直尺寸收紧
 *   ① 栏内按钮距栏顶 13 -> 10px（.w-bar 顶 padding，底仍 0）；
 *   ② 第一排海报距筛选栏底 18 -> 12px（.w-main 顶 padding 18 -> 12 + .w-bar 底 0）；
 *   ③ 两排海报之间 18 -> 16px（.w-grid 桌面行间距，列间距 12 / minmax 234 / 窄屏两档不动）。
 * 判据：静态 6 + 1920 运行时 7 + 零异常 1 = 14 条。
 * 用法：node tests/watch/verify213_watch.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BASE = 'http://127.0.0.1:8895/watch.html';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

const html = rd('watch.html');
const cssRaw = rd('watch.css');
const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
ok(`A1 版本 watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}（本轮只改 css）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));
ok('A2 .w-bar 顶 padding 10 / 底 0',
  /\.w-bar \{[^}]*padding: 10px 28px 0;/s.test(css));
ok('A3 .w-main 顶 padding 12 / 底 96',
  /\.w-main \{ padding: 12px 28px 96px;/.test(css));
ok('A4 桌面网格行间距 16、列间距 12（minmax 234 未动）',
  /\.w-grid \{[^}]*minmax\(234px, 1fr\)[^}]*gap: 16px 12px/s.test(css));
ok('A5 窄屏两档未跟改：860 为 28/12、480 为 24/10',
  /@media \(max-width: 860px\)[\s\S]*?\.w-grid \{[^}]*gap: 28px 12px/.test(css) &&
  /@media \(max-width: 480px\)[\s\S]*?\.w-grid \{[^}]*gap: 24px 10px/.test(css));
ok('A6 顶层三处注释已标注第 213 轮',
  (cssRaw.match(/第 213 轮/g) || []).length >= 3, (cssRaw.match(/第 213 轮/g) || []).length);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.w-grid > .poster').length > 10);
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

console.log('== B 运行时（1920）==');
ok('B1 栏内按钮距栏顶 = 10px（212 轮 13）', Math.abs(m.barTopToSegTop - 10) <= 0.6,
  { gap: m.barTopToSegTop, barPadTop: m.barPadTop });
ok('B2 筛选栏底到第一排海报顶 = 12px（212 轮 18）',
  Math.abs((m.firstTop - m.barBottom) - 12) <= 0.6,
  { gap: +(m.firstTop - m.barBottom).toFixed(2), barBottom: +m.barBottom.toFixed(2), firstTop: +m.firstTop.toFixed(2) });
ok('B3 两排海报之间 = 16px（212 轮 18）', Math.abs((m.secondTop - m.firstBottom) - 16) <= 0.6,
  { gap: +(m.secondTop - m.firstBottom).toFixed(2) });
ok('B4 computed：bar padding-top 10 / padding-bottom 0',
  m.barPadTop === 10 && m.barPadBottom === 0, { top: m.barPadTop, bottom: m.barPadBottom });
ok('B5 computed：main padding-top 12', m.mainPadTop === 12, m.mainPadTop);
ok('B6 computed：grid row-gap 16 / column-gap 12',
  m.rowGap === 16 && m.colGap === 12, { rowGap: m.rowGap, colGap: m.colGap });
ok('B7 海报墙正常渲染（>40 张卡）', m.cards > 40, m.cards);

ok('C1 零页面异常', errs.length === 0, errs);
await browser.close();
console.log(`\n第 213 轮 三处间距收紧：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
