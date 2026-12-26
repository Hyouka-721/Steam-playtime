import { V } from '../tools/versions.mjs';
/* 第 206 轮：单游戏档案抽屉「单日峰值」卡的时长与日期并到同一行、底部（基线）对齐
 *
 * 用户要求：峰值时长与日期在同一行底部对齐（7 h 29 min 2026-12-05），字体与大小不变。
 * 做法：只改 style.css —— 用 :has(.gd-kpi-x) 精准命中唯一带日期的卡（单日峰值），
 *       flex + align-items:baseline 让 .gd-kpi-v / .gd-kpi-x 并到第二行，标签 flex-basis:100% 独占首行。
 *       app.js 逻辑与 DOM 结构未动；字号 / 字重 / 颜色 / 字体族一律不变。
 * 版本 rationale：本轮只改 style.css → 195 bump 到 196；app.js 未改，保持 170。
 *                旧套件钉 CSS 195 的历史版本号会假红，属预期基线遗留，判据不改。
 *
 * 复验：静态 5 + 运行时 4。
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BASE = 'http://127.0.0.1:8895/index.html';
const rd = (p) => fs.readFileSync(ROOT + p, 'utf8');

const html = rd('docs/index.html'), css = rd('docs/style.css'), js = rd('docs/app.js');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

console.log('== A 静态 ==');
ok(`A1 版本：style.css\?v=${V('style.css')}（本轮只改 CSS，app.js 保持 170）`,
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));
ok('A2 峰值卡用 :has(.gd-kpi-x) 精准命中，flex + baseline 同行对齐',
  /\.gd-kpi:has\(\.gd-kpi-x\)\s*\{[^}]*display:\s*flex[^}]*align-items:\s*baseline/s.test(css));
ok('A3 标签 flex-basis:100% 独占首行，column-gap 控间距',
  /\.gd-kpi:has\(\.gd-kpi-x\)\s*\.gd-kpi-k\s*\{\s*flex-basis:\s*100%/.test(css) &&
  /column-gap:\s*7px/.test(css));
ok('A4 时长/日期字号字重声明未改（16px 700 / 11px 400）',
  /\.gd-kpi-v\s*\{[^}]*font-size:\s*16px;\s*font-weight:\s*700/s.test(css) &&
  /\.gd-kpi-x\s*\{[^}]*font-size:\s*11px;[^}]*\}/s.test(css));
ok('A5 app.js 未改 DOM：单日峰值仍传日期作第三个参数',
  /kpi\('单日峰值',\s*peak \? hm\(peak\[1\]\) : '—',\s*peak \? peak\[0\] : ''\)/.test(js));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForSelector('#lt-list .rank-item[data-appid="646570"]', { timeout: 30000 });
await page.click('#lt-list .rank-item[data-appid="646570"]');
await page.waitForSelector('#gd.is-open', { timeout: 10000 });
await page.waitForTimeout(300);

console.log('== B 运行时 ==');
const d = await page.evaluate(() => {
  const card = [...document.querySelectorAll('#gd-kpis .gd-kpi')]
    .find((e) => e.querySelector('.gd-kpi-x'));
  if (!card) return null;
  const k = card.querySelector('.gd-kpi-k'), v = card.querySelector('.gd-kpi-v'), x = card.querySelector('.gd-kpi-x');
  const rk = k.getBoundingClientRect(), rv = v.getBoundingClientRect(), rx = x.getBoundingClientRect();
  const st = (el) => { const s = getComputedStyle(el); return { size: s.fontSize, weight: s.fontWeight, color: s.color }; };
  return {
    label: k.textContent.trim(), value: v.textContent.trim(), date: x.textContent.trim(),
    labelAbove: rk.bottom <= rv.top + 1,
    sameLine: rv.top < rx.bottom && rx.top < rv.bottom,
    dateRight: rx.left >= rv.right - 1,
    bottomDelta: Math.abs(rv.bottom - rx.bottom),
    vStyle: st(v), xStyle: st(x),
  };
});
ok('B1 命中「单日峰值」卡，值=7 h 29 min、日期=2026-12-05',
  d?.label === '单日峰值' && d?.value === '7 h 29 min' && d?.date === '2026-12-05', d);
ok('B2 标签独占首行，时长与日期同一行且日期在右',
  !!d && d.labelAbove && d.sameLine && d.dateRight,
  { labelAbove: d?.labelAbove, sameLine: d?.sameLine, dateRight: d?.dateRight });
ok('B3 两者底部（基线）对齐，偏差 ≤ 3px',
  !!d && d.bottomDelta <= 3, { bottomDelta: d?.bottomDelta });
ok('B4 字号字重颜色未变（16px/700 与 11px/400），零 JS 异常',
  !!d && d.vStyle.size === '16px' && d.vStyle.weight === '700' &&
  d.xStyle.size === '11px' && d.xStyle.weight === '400' && errs.length === 0,
  { v: d?.vStyle, x: d?.xStyle, errs });

await browser.close();
console.log(`\n第 206 轮 peak-date inline：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
