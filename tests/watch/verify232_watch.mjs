import { V } from '../tools/versions.mjs';
/* 第 232 轮：年度影视删年份数字 + 行间距 28→12
 *   watch.js 删掉 .st-top-year 的 span；watch.css 三处 .st-top-list 行距改 12（列距不变）。
 *   双侧 bump：watch.js v70→71、watch.css v93→94。
 * 判据：静态 6 + 运行时 5 = 11 条。
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';
const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x))); };

const html = rd('watch.html');
const js = rd('watch.js');
const css = rd('watch.css');

console.log('== A 静态 ==');
ok('A1 JS 已删 .st-top-year 渲染', !js.includes('st-top-year') && !/'<span class="st-top-year">/.test(js));
ok('A2 CSS 已删 .st-top-year 样式', !/\.st-top-year\s*\{/.test(css));
const gaps = [...css.matchAll(/\.w-stats \.st-top-list \{[^}]*gap:\s*(\d+)px\s+(\d+)px/g)].map((m) => ({ row: +m[1], col: +m[2] }));
const baseGap = /\.st-top-list \{[^}]*gap:\s*(\d+)px\s+(\d+)px/.exec(css);
ok('A3 三处年度影视行距均 12、列距不变', gaps.length === 2 && gaps.every((g) => g.row === 12) && gaps[0].col === 12 && gaps[1].col === 10 && baseGap && +baseGap[1] === 12 && +baseGap[2] === 12, { base: baseGap && [+baseGap[1], +baseGap[2]], responsive: gaps });
ok('A4 watch.js bump 到 v71', new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));
ok('A5 watch.css bump 到 v94', new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html));
ok('A6 9 部年度影视数据仍在', /年度影视/.test(js) && /st-top-list/.test(js));

console.log('== B 运行时（本地 8895）==');
async function ensureTimeline(page) {
  /* 点视图按钮切到时间轴（年报按钮只在时间轴视图出现） */
  const tlBtn = await page.$('#w-avatar');
  if (tlBtn) await tlBtn.click();
  await page.waitForTimeout(400);
}
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });
await ensureTimeline(p);
await p.waitForSelector('#w-tl .tl-item', { timeout: 20000 });
await p.click('#w-avatar');
await p.waitForSelector('.st-top-list .st-top-item', { state: 'attached', timeout: 15000 });
await p.waitForTimeout(800);
const r = await p.evaluate(() => {
  const items = [...document.querySelectorAll('.st-top-item')];
  const years = [...document.querySelectorAll('.st-top-year')];
  const imgs = [...document.querySelectorAll('.st-top-img')];
  const list = document.querySelector('.st-top-list');
  const cs = list ? getComputedStyle(list) : null;
  return {
    count: items.length,
    yearCount: years.length,
    imgCount: imgs.length,
    allImgHaveSrc: imgs.every((i) => i.tagName === 'IMG' && !!i.getAttribute('src')),
    rowGap: cs ? cs.rowGap : '',
    colGap: cs ? cs.columnGap : '',
    itemTexts: items.map((li) => (li.textContent || '').trim()).filter(Boolean),
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
});
ok('B1 年度影视 9 张海报、年份数字全消失', r.count === 9 && r.yearCount === 0 && r.itemTexts.length === 0, { count: r.count, yearCount: r.yearCount, itemTexts: r.itemTexts });
ok('B2 9 张海报均有图', r.imgCount === 9 && r.allImgHaveSrc, { imgCount: r.imgCount, allSrc: r.allImgHaveSrc });
ok('B3 行间距 12px、列间距 12px（桌面档）', r.rowGap === '12px' && r.colGap === '12px', { rowGap: r.rowGap, colGap: r.colGap });
ok('B4 无横向溢出', !r.overflow, { overflow: r.overflow });
ok('B5 无 JS 异常', errs.length === 0, { errs: errs.slice(0, 3) });
await browser.close();
console.log(`\n第 232 轮：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
