import { V } from '../tools/versions.mjs';
/* 第 219 轮：设计纪律落地（结合 Stripe / Apple / Tesla DESIGN.md）
 *   Watch 侧：
 *     ① 筛选/排序按钮补 Apple 式按压反馈 scale(.95)（瞬时，不进 transition）
 *     ② 浮层「×」「再翻一部」补 focus-visible 焦点环 + 按压反馈
 *     ③ hover 阴影收敛为单层强投影（--card-hover-shadow 去掉叠加的 1px ring）
 *   Index 侧（见 verify219.mjs）：
 *     ④ .btn 按压反馈 + 焦点环；⑤ 圆角五档 token 与 watch 同名同值。
 * 判据：静态 8 + 运行时 4 = 12 条。
 * 用法：node tests/watch/verify219_watch.mjs（需先起 8895 服务）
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
ok('A2 筛选/排序按钮按压反馈 scale(.95)',
  /\.w-seg-btn:active \{ transform: scale\(\.95\); \}/.test(wc) &&
  /\.w-sort-btn:active \{ transform: scale\(\.95\); \}/.test(wc));
ok('A3 按压反馈不进 transition（不创建持久变换，避开几何断言）',
  /\.w-seg-btn \{[^}]*transition: color var\(--t-1\) var\(--ease\), background var\(--t-1\) var\(--ease\);[^}]*\}/.test(wc));
ok('A4 浮层两按钮 focus-visible 焦点环',
  /\.w-flip-x:focus-visible \{ outline: 2px solid var\(--accent\)/.test(wc) &&
  /\.w-flip-again:focus-visible \{ outline: 2px solid var\(--accent\)/.test(wc));
ok('A5 浮层两按钮按压反馈',
  /\.w-flip-x:active \{ transform: scale\(\.92\); \}/.test(wc) &&
  /\.w-flip-again:active \{ transform: scale\(\.96\); \}/.test(wc));
ok('A6 hover 阴影收敛为单层（去掉叠加 1px ring）',
  /--card-hover-shadow: 0 18px 40px rgba\(0, 0, 0, 0\.62\);/.test(wc) &&
  !/--card-hover-shadow:[^;]*var\(--ring\)/.test(wc));
ok('A7 关键词号/几何冻结值未动（poster 13 / flip 20 / quote 18 / 两排 gap 16）',
  /\.poster-note \{[^}]*font-size: 13px/.test(wc) &&
  /\.w-flip-note \{[^}]*font-size: 20px/.test(wc) &&
  /\.w-quote \{[^}]*font-size: 18px/.test(wc) &&
  /\.w-grid \{[^}]*gap: 16px 12px/.test(wc));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
console.log('== B 运行时（1920）==');
const ctx = await browser.newContext({ viewport: { width: 1920, height: 957 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });

const m = await p.evaluate(() => {
  const seg = document.querySelector('.w-seg-btn');
  const sort = document.querySelector('.w-sort-btn');
  const grid = document.querySelector('#w-grid');
  const first = document.querySelector('.poster');
  return {
    segCount: document.querySelectorAll('.w-seg-btn').length,
    sortCount: document.querySelectorAll('.w-sort-btn').length,
    firstTop: first ? Math.round(first.getBoundingClientRect().top) : -1,
    gridGap: grid ? getComputedStyle(grid).rowGap : '',
    bodyOverflow: document.documentElement.scrollWidth > window.innerWidth + 1
  };
});
ok('B1 第 306 轮首屏筛选 4 + 排序 2 按钮齐全（「视图」按钮已删，切换收归头像）',
  m.segCount === 4 && m.sortCount === 2, m);
ok('B2 首张海报起点未被按压反馈改动影响（仍被顶栏约束）', m.firstTop > 0 && m.firstTop <= 400, { firstTop: m.firstTop });
ok('B3 两排间距仍为 16px', m.gridGap === '16px', { gap: m.gridGap });
ok('B4 无横向溢出、无页面异常', !m.bodyOverflow && errs.length === 0, { overflow: m.bodyOverflow, errs: errs.slice(0, 3) });

console.log(`\n第 219 轮 Watch 侧：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
