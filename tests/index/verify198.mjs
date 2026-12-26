import { V } from '../tools/versions.mjs';
/* verify198.mjs — 第 198 轮：排序切换去 VT FLIP；第 199 轮：改「不压暗」的上浮入场
   背景：① 第 195 轮 VT FLIP 让 137 张海报各建图层 → 卡顿+白闪；
         ② 第 198 轮改容器 opacity 淡到 .35 → 用户不喜欢「画面变黑」。
   现契约：
     ① watch.js 不用 startViewTransition / view-transition-name；
     ② flipPaint：加 is-refreshing + 立即重排 + 420ms 后清类；
     ③ CSS：新海报 poster-rise（translateY 12px + scale .985，纯 transform），
        前 15 张 0/35/70ms 错峰；不得有任何 opacity 压暗规则；
     ④ 运行时：排序换序、容器 opacity 全程 1（不变暗）、
        首屏海报带 poster-rise 动画、零 VT 伪元素、零异常；
     ⑤ 连点 3 次不崩、最终顺序正确、类已清除。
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

ok(`A1 版本 watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}（第 205 轮短评字体改造）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}`).test(whtml) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}`).test(whtml));
ok('A2 代码层无 View Transition FLIP',
  !/startViewTransition/.test(wjs) && !/view-transition-name/.test(wjs) && !/view-transition/.test(wcss),
  '理由：137 个命名图层 + 整页快照 cross-fade 是卡顿与白闪的根因');
ok('A3 flipPaint：is-refreshing（仅网格）+ 立即重排 + 300ms 清类',
  /classList\.add\('is-refreshing'\)/.test(wjs) &&
  /if \(layout === 'grid'\) box\.classList\.add\('is-refreshing'\);/.test(wjs) &&
  /box\.classList\.add\('is-refreshing'\);\s*\n\s*paint\(\);/.test(wjs) &&
  /\}, 300\);/.test(wjs),
  '理由：瞬切后新卡片自带入场动画，中间没有压暗过渡；时间轴不加入场（避开 motion.js 的 .rv）');
const refreshingBlocks = (wcss.match(/#w-(?:grid|tl)\.is-refreshing[^{]*\{[^}]*\}/g) || []).join('');
ok('A4 CSS 用 poster-rise 上浮入场：全部同步、无缩放、无错峰、无 opacity',
  /@keyframes poster-rise \{\s*from \{ transform: translateY\(8px\); \}\s*to \{ transform: none; \}/.test(wcss) &&
  /#w-grid\.is-refreshing > \.poster \{ animation: poster-rise 200ms var\(--ease\) both; \}/.test(wcss) &&
  !/animation-delay/.test((wcss.match(/#w-grid\.is-refreshing[^@]*/g) || []).join('')) &&
  refreshingBlocks.length > 0 && !/opacity/.test(refreshingBlocks) &&
  !/is-resorting/.test(wcss),
  '理由：初版错峰+scale 让同一行卡片不同步、用户反馈「抖一下」；现改为整屏同步 8px 上浮');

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

// 采样：容器 opacity（应恒 1）+ 是否出现 is-refreshing + 动画名
await page.evaluate(() => {
  window.__op = []; window.__sawClass = false; window.__anims = new Set();
  const box = document.getElementById('w-grid');
  new MutationObserver(() => { if (box.classList.contains('is-refreshing')) window.__sawClass = true; })
    .observe(box, { attributes: true, attributeFilter: ['class'] });
  const t0 = performance.now();
  const tick = () => {
    window.__op.push(+getComputedStyle(box).opacity);
    const a = getComputedStyle(box.querySelector('.poster') || box).animationName;
    if (a && a !== 'none') window.__anims.add(a);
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
  anims: [...window.__anims],
  vtAnims: document.getAnimations().filter((a) => /view-transition/.test(a.effect?.pseudoElement || '')).length,
}));

ok('B1 排序切到观看时间且首张海报改变',
  after.sortOn === 'time' && after.first !== before.first,
  { before: before.first, after: after.first });
ok('B2 全程容器 opacity 恒 1（画面不变暗）',
  after.minOp === 1 && after.maxOp === 1,
  { minOp: after.minOp, maxOp: after.maxOp, frames: after.frames });
ok('B3 切换时海报播放 poster-rise 上浮入场',
  after.sawClass === true && after.anims.includes('poster-rise'),
  { sawClass: after.sawClass, anims: after.anims });
ok('B4 零 View Transition 伪元素（白闪根因已消除）', after.vtAnims === 0, { vtAnims: after.vtAnims });

// 连点 3 次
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
  stillClass: document.getElementById('w-grid').classList.contains('is-refreshing'),
}));
ok('B5 连点 3 次不崩、停在评分序、透明度 1、类已清除',
  rapid.sortOn === 'rating' && rapid.posters > 10 && rapid.op === '1' && rapid.stillClass === false, rapid);
ok('B6 零 JS 异常', errs.length === 0, errs.slice(0, 3));

console.log(`\n第 198/199 轮 排序切换：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
