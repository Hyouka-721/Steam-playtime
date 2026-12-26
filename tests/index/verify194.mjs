import { V } from '../tools/versions.mjs';
/* verify194.mjs — 第 194 轮：浅色主题统计卡数字层级（用户选 G）
   契约：
     ① cream：.cv-big 26~44px / 600 粗大；.cv-small+.cv-mid 400 细、--text-dim 淡；
     ② cinema 主题完全不受影响（500 / --text-strong）；
     ③ 卡区高度预算不变、零溢出、零 JS 异常。
   用法：node tests/index/verify194.mjs */
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LOCAL = 'http://127.0.0.1:8895/index.html';
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x))); };

const css = fs.readFileSync(ROOT + 'docs/style.css', 'utf8');
const html = fs.readFileSync(ROOT + 'docs/index.html', 'utf8');

ok(`A1 版本 style.css\?v=${V('style.css')}（app 仍 160）`, new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));
ok('A2 静态规则带 [data-theme="cream"] 前缀、cinema 零影响',
  /\[data-theme="cream"\] \.card-value \.cv-big/.test(css) &&
  /\[data-theme="cream"\] \.card-value \.cv-small/.test(css) &&
  !/\[data-theme="cinema"\] \.card-value/.test(css),
  '理由：只改浅色主题，深色不动');

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, serviceWorkers: 'block' });
const probe = async (theme) => {
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
  await page.goto(LOCAL + '?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await page.waitForFunction(() => document.querySelector('#cards .cv-big'), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const g = (sel) => { const e = document.querySelector(sel), s = getComputedStyle(e); return { size: Math.round(parseFloat(s.fontSize)), weight: s.fontWeight, color: s.color }; };
    const cards = document.getElementById('cards').getBoundingClientRect();
    return { theme: document.documentElement.dataset.theme, big: g('.card-value .cv-big'), small: g('.card-value .cv-small'), mid: g('.card-value .cv-mid'), cardsH: Math.round(cards.height), ov: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
  await page.close();
  return { ...r, errs };
};
const cream = await probe('cream');
const cinema = await probe('cinema');

ok('B1 cream 数字 44px/600 粗大，单位/次级 400 且淡于数字',
  cream.big.size === 44 && cream.big.weight === '600' &&
  cream.small.weight === '400' && cream.mid.weight === '400' &&
  cream.small.color !== cream.big.color && cream.mid.color !== cream.big.color, cream);

ok('B2 cinema 深色主题不变（500 / 原色）',
  cinema.big.weight === '500' && cinema.small.weight === '500' && cinema.mid.weight === '500' &&
  cinema.big.color === cinema.small.color && cinema.big.color === cinema.mid.color, cinema);

ok('B3 卡区高度不超 140px、零横向溢出、零 JS 异常',
  cream.cardsH <= 140 && !cream.ov && !cinema.ov && cream.errs.length === 0 && cinema.errs.length === 0,
  { creamH: cream.cardsH, cinemaH: cinema.cardsH, ov: [cream.ov, cinema.ov], errs: [...cream.errs, ...cinema.errs].slice(0, 3) });

console.log(`\n第 194 轮浅色数字层级：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
