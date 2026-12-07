/* verify198.mjs — 第 198 轮：排序/筛选切换改轻量淡出淡入
   背景：第 195 轮 A3 用 View Transition FLIP 给 137 张海报各建图层，
   用户实测排序切换卡顿、深色底有白闪。
   契约：
     ① watch.js 不再用 startViewTransition / view-transition-name；
     ② flipPaint 走容器 is-resorting 类 + 160ms 定时重排 + 双 rAF 淡回；
     ③ CSS 只过渡容器 opacity（token 时长），无 VT 伪元素规则；
     ④ 运行时：排序确实换序、切换期间容器 opacity 平滑降到约 .35 再回升、零异常；
     ⑤ 连续快速点击不崩、最终顺序正确。
   用法：node tests/index/verify198.mjs */
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LOCAL = 'http://127.0.0.1:8895/';
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x))); };

const wjs = fs.readFileSync(ROOT + 'docs/watch.js', 'utf8');
const wcss = fs.readFileSync(ROOT + 'docs/watch.css', 'utf8');
const whtml = fs.readFileSync(ROOT + 'docs/watch.html', 'utf8');

ok('A1 版本 watch.css?v=57 / watch.js?v=48',
  /watch\.css\?v=57/.test(whtml) && /watch\.js\?v=48/.test(whtml));
ok('A2 代码层彻底移除 View Transition FLIP',
  !/startViewTransition/.test(wjs) && !/view-transition-name/.test(wjs) &&
  !/view-transition/.test(wcss),
  '理由：137 个命名图层 + 整页快照 cross-fade 是卡顿与白闪的根因');
ok('A3 flipPaint 用 is-resorting + 160ms 定时 + 双 rAF 淡回（对齐 --t-1）',
  /classList\.add\('is-resorting'\)/.test(wjs) &&
  /\}, 160\);/.test(wjs) &&
  /requestAnimationFrame\(function \(\) \{\s*requestAnimationFrame/.test(wjs),
  '理由：淡出到底时重排、再淡回，容器级合成动画零重排');
ok('A4 CSS 只过渡容器 opacity 且用 token 时长',
  /#w-grid, #w-tl \{ transition: opacity var\(--t-1\) var\(--ease\); \}/.test(wcss) &&
  /#w-grid\.is-resorting, #w-tl\.is-resorting \{ opacity: \.35; \}/.test(wcss));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(LOCAL + 'watch.html?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForFunction(() => document.querySelectorAll('#w-grid .poster').length > 10, null, { timeout: 30000 });
await page.waitForTimeout(900);

const before = await page.evaluate(() => ({
  first: document.querySelector('#w-grid .poster .poster-name')?.textContent,
  sortOn: document.querySelector('.w-sort-btn.is-on')?.dataset.sort,
}));

// 挂采样器：记录 #w-grid 的 opacity 序列 + 是否出现过 is-resorting
await page.evaluate(() => {
  window.__op = [];
  window.__sawClass = false;
  const box = document.getElementById('w-grid');
  const mo = new MutationObserver(() => { if (box.classList.contains('is-resorting')) window.__sawClass = true; });
  mo.observe(box, { attributes: true, attributeFilter: ['class'] });
  const t0 = performance.now();
  const tick = () => {
    window.__op.push(+getComputedStyle(box).opacity);
    if (performance.now() - t0 < 700) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

await page.click('.w-sort-btn[data-sort="time"]');
await page.waitForTimeout(900);

const after = await page.evaluate(() => ({
  first: document.querySelector('#w-grid .poster .poster-name')?.textContent,
  sortOn: document.querySelector('.w-sort-btn.is-on')?.dataset.sort,
  sawClass: window.__sawClass,
  minOp: Math.min(...window.__op),
  maxOp: Math.max(...window.__op),
  frames: window.__op.length,
  vtAnims: document.getAnimations().filter((a) => /view-transition/.test(a.effect?.pseudoElement || '')).length,
}));

ok('B1 排序确实切到观看时间且首张海报改变',
  after.sortOn === 'time' && after.first !== before.first,
  { before: before.first, after: after.first });
ok('B2 切换期间容器进入 is-resorting 且 opacity 平滑降到约 .35',
  after.sawClass === true && after.minOp <= 0.45 && after.maxOp === 1,
  { minOp: after.minOp, maxOp: after.maxOp, frames: after.frames });
ok('B3 零 View Transition 伪元素动画（白闪根因已消除）', after.vtAnims === 0, { vtAnims: after.vtAnims });

// 连续快速点击 3 次：不崩、最终顺序正确
await page.evaluate(() => {
  const b1 = document.querySelector('.w-sort-btn[data-sort="rating"]');
  const b2 = document.querySelector('.w-sort-btn[data-sort="time"]');
  b1.click(); b2.click(); b1.click();
});
await page.waitForTimeout(1000);
const rapid = await page.evaluate(() => ({
  sortOn: document.querySelector('.w-sort-btn.is-on')?.dataset.sort,
  posters: document.querySelectorAll('#w-grid .poster').length,
  op: getComputedStyle(document.getElementById('w-grid')).opacity,
  stillClass: document.getElementById('w-grid').classList.contains('is-resorting'),
}));
ok('B4 连点 3 次不崩、最终停在评分序、透明度回到 1',
  rapid.sortOn === 'rating' && rapid.posters > 10 && rapid.op === '1' && rapid.stillClass === false, rapid);
ok('B5 零 JS 异常', errs.length === 0, errs.slice(0, 3));

console.log(`\n第 198 轮 排序切换轻量化：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
