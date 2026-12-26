import { V } from '../tools/versions.mjs';
/* 第 226 轮：年份卷首字体改成与月份标题相同的橙金色
 *   .tl-year-meta color: var(--text-strong) → var(--accent)（#e8b04b / rgb(232,176,75)），
 *   普通年份与首年共用一条样式（:first-child 已于第225轮删除），一起变色。
 *   白线仍无、间距仍 6px/2px、2017 仍 2 部、元信息逻辑不变。
 *   纯 CSS 单侧改动，watch.css?v=92→93，watch.js 未动仍 v70。
 * 判据：静态 5 + 运行时 6 = 11 条。
 * 用法：node tests/watch/verify226_watch.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const wc = rd('watch.css');
const wh = rd('watch.html');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
ok(`A1 版本 watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}（本轮只改 css）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(wh) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(wh));
const yearBlock = (wc.match(/\.tl-year-meta \{[\s\S]*?\}/) || [''])[0];
ok('A2 .tl-year-meta 颜色为 var(--accent)（橙金）',
  /\.tl-year-meta \{[^}]*color: var\(--accent\);/.test(wc),
  { block: yearBlock.replace(/\s+/g, ' ').trim() });
ok('A3 旧色 var(--text-strong) 已从 .tl-year-meta 移除', !/color: var\(--text-strong\)/.test(yearBlock));
ok('A4 月份标题仍用 var(--accent)（两者同色源）',
  /\.tl-month \{[\s\S]*?color: var\(--accent\);/.test(wc));
ok('A5 --accent 定义仍为 #e8b04b（橙金）', /--accent: #e8b04b;/.test(wc));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
console.log('== B 运行时（时间轴视图 1920）==');
const ctx = await browser.newContext({ viewport: { width: 1920, height: 957 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });
const tlBtn = await p.$('#w-avatar');
if (tlBtn) await tlBtn.click();
await p.waitForFunction(() => document.querySelectorAll('.tl-year-head').length > 0, null, { timeout: 10000 });
const m = await p.evaluate(() => {
  const metas = [...document.querySelectorAll('.tl-year-meta')];
  const months = [...document.querySelectorAll('.tl-month')];
  const colors = metas.map((e) => getComputedStyle(e).color);
  const monthColors = months.map((e) => getComputedStyle(e).color);
  const heads = [...document.querySelectorAll('.tl-year-head')];
  const gaps = heads.map((h) => { const c = getComputedStyle(h); return c.marginTop + '/' + c.paddingTop + '/' + c.borderTopWidth; });
  const texts = metas.map((e) => e.textContent.trim());
  return {
    yearCount: metas.length,
    colors: [...new Set(colors)],
    monthColors: [...new Set(monthColors)],
    gaps: [...new Set(gaps)],
    y2017: texts.filter((x) => /^2017/.test(x)),
    metaFormatOk: texts.every((x) => /^\d{4} 年 · \d+ 部 · 均分 /.test(x)),
    bodyOverflow: document.documentElement.scrollWidth > window.innerWidth + 1
  };
});
ok('B1 时间轴渲染多个年份卷首', m.yearCount >= 9, { yearCount: m.yearCount });
ok('B2 所有年份字体同为橙金 rgb(232,176,75)', m.colors.length === 1 && m.colors[0] === 'rgb(232, 176, 75)', { colors: m.colors });
ok('B3 年份色 = 月份标题色（同为 var(--accent)）',
  m.monthColors.length === 1 && m.colors[0] === m.monthColors[0], { year: m.colors, month: m.monthColors });
ok('B4 间距/白线未回归（6px/2px/0px）', m.gaps.length === 1 && m.gaps[0] === '6px/2px/0px', { gaps: m.gaps });
ok('B5 元信息格式在 + 2017 仍 2 部', m.metaFormatOk && m.y2017.some((x) => /2017 年 · 2 部/.test(x)), { y2017: m.y2017 });
ok('B6 零横向溢出、零 JS 异常', !m.bodyOverflow && errs.length === 0, { overflow: m.bodyOverflow, errs: errs.slice(0, 3) });

await browser.close();
console.log(`\n第 226 轮 Watch：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
