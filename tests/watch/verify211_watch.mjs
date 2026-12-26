import { V } from '../tools/versions.mjs';
/* 第 211/212/213 轮：海报墙垂直间距收紧（本套件已按第 213 轮改判）
 *   ① 两排海报之间的间距（.w-grid 行间距）34 -> 28（211）-> 18（212）-> 16px（213），列间距 12 不动。
 *   ② 第一排海报距筛选栏底的总间距 24 -> 18（211）-> 12px（213）：.w-bar 底 padding 6 -> 0，
 *      .w-main 顶 padding 18 -> 12（213）。窄屏两档保持各自原值。
 *   ③ 第 212 轮：.w-bar 顶 padding 26 -> 13px；第 213 轮再 -> 10px（栏内按钮距栏顶）。
 *
 * 判据：静态 4 + 1920 运行时 6 + 零异常 1 = 11 条。
 * 用法：node tests/watch/verify211_watch.mjs（需先起 8895 服务）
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
const css = rd('watch.css').replace(/\/\*[\s\S]*?\*\//g, '');

let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
ok(`A1 版本 watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}（本轮只改 css）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));
ok('A2 桌面网格行间距 16、列间距 12（minmax 234 未动）',
  /\.w-grid \{[^}]*minmax\(234px, 1fr\)[^}]*gap: 16px 12px/s.test(css));
ok('A3 .w-bar 顶 10 / 底 0、.w-main 顶 padding 12',
  /\.w-bar \{[^}]*padding: 10px 28px 0;/s.test(css) &&
  /\.w-main \{ padding: 12px 28px 96px;/.test(css));
ok('A4 窄屏两档未跟改：860 为 28/12、480 为 24/10',
  /@media \(max-width: 860px\)[\s\S]*?\.w-grid \{[^}]*gap: 28px 12px/.test(css) &&
  /@media \(max-width: 480px\)[\s\S]*?\.w-grid \{[^}]*gap: 24px 10px/.test(css));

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
  const gs = getComputedStyle(grid);
  const bs = getComputedStyle(bar);
  const ms = getComputedStyle(main);
  const cards = [...grid.children].map((c) => c.getBoundingClientRect());
  const firstTop = Math.min(...cards.map((r) => r.top));
  const firstRowBottom = Math.max(...cards.filter((r) => Math.abs(r.top - firstTop) < 2).map((r) => r.bottom));
  const secondTop = Math.min(...cards.filter((r) => r.top > firstTop + 10).map((r) => r.top));
  return {
    barPadBottom: parseFloat(bs.paddingBottom),
    mainPadTop: parseFloat(ms.paddingTop),
    rowGap: parseFloat(gs.rowGap),
    colGap: parseFloat(gs.columnGap),
    barBottom: bar.getBoundingClientRect().bottom,
    firstTop, firstRowBottom, secondTop,
    cards: cards.length,
  };
});

console.log('== B 运行时（1920）==');
ok('B1 筛选栏底到第一排海报顶 = 12px（211/212 轮 18）',
  Math.abs((m.firstTop - m.barBottom) - 12) <= 0.6,
  { gap: +(m.firstTop - m.barBottom).toFixed(2), barBottom: +m.barBottom.toFixed(2), firstTop: +m.firstTop.toFixed(2) });
ok('B2 两排海报之间 = 16px（212 轮 18）',
  Math.abs((m.secondTop - m.firstRowBottom) - 16) <= 0.6,
  { gap: +(m.secondTop - m.firstRowBottom).toFixed(2), rowBottom: +m.firstRowBottom.toFixed(2), secondTop: +m.secondTop.toFixed(2) });
ok('B3 computed：w-bar padding-bottom = 0px', m.barPadBottom === 0, m.barPadBottom);
ok('B4 computed：w-main padding-top = 12px', m.mainPadTop === 12, m.mainPadTop);
ok('B5 computed：grid row-gap = 16px / column-gap = 12px',
  m.rowGap === 16 && m.colGap === 12, { rowGap: m.rowGap, colGap: m.colGap });
ok('B6 海报墙正常渲染（>40 张卡）', m.cards > 40, m.cards);

ok('C1 零页面异常', errs.length === 0, errs);
await browser.close();
console.log(`\n第 211 轮 海报墙间距：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
