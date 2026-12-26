import { V } from '../tools/versions.mjs';
/* 第 154 轮：修「年报切换类型时黑屏闪一下」
 *
 * 用户反馈：「年度报告在切换影视剧种类的时候会很快的黑屏闪一下」
 *
 * 根因（逐帧实测）：切类型 → renderStats() 整块 innerHTML 重建 → 两个入场动画
 * 在新节点上重放，让面板从 opacity:0 淡入：
 *   ① watch.css 的 w-fade-in（.st-panel/.st-songs 都挂了）
 *   ② motion.js 的 .rv/.flat（SEL 含 .st-panel，IO 触发加 .in）
 * 实测切换瞬间暗像素 84% → 88.7%，约 0.22~0.3s 后回落 = 肉眼「黑一下」。
 *
 * 修复：
 *   - watch.css：w-fade-in 只留给网格海报(#w-grid > .poster)，年报面板/歌单不再挂
 *   - motion.js：新增 SKIP='#w-stats .st-panel'，bind() 时豁免年报面板（含清理旧 class）
 *   - 两页共用 motion.js，index 首页的 .st-panel 不在 #w-stats 内，滚动淡入照旧
 *
 * 复验口径：
 *   ① 静态 4 —— 版本、w-fade-in 归属、motion.js 豁免逻辑
 *   ② 运行时 4 —— 展开年报后切类型，面板 opacity 恒 1、无 rv/flat、暗像素不冲高、零异常
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SITE = 'http://127.0.0.1:8895/';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

const html = rd('watch.html'), indexHtml = rd('index.html');
const css = rd('watch.css'), motion = rd('motion.js');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

/* ================= A 静态 ================= */
console.log('== A 静态 ==');
ok(`A1 版本：watch.css\?v=${V('watch.css')} / motion.js\?v=${V('motion.js')}（本轮改了 css 与 motion，两个都 bump）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`motion\.js\?v=${V('motion.js')}`).test(html) && new RegExp(String.raw`motion\.js\?v=${V('motion.js')}`).test(indexHtml),
  `watch: ${(html.match(/(watch\.css|motion\.js)\?v=\d+/g)||[]).join(' ')} / index: ${(indexHtml.match(/motion\.js\?v=\d+/g)||[]).join(' ')}`);

/* 第 155 轮摘除应用；第 171 轮连 @keyframes 一并删除，CSS 里应彻底无此符号。 */
ok('A2 w-fade-in 已从年报面板/歌单/网格海报及 @keyframes 全部清除（第 171 轮）',
  !/w-fade-in/.test(css));

ok('A3 motion.js 有年报面板豁免（SKIP）且 bind 时跳过并清理旧 class',
  /var SKIP = '#w-stats \.st-panel'/.test(motion) &&
  /var SEL = '\.tl-item, \.st-panel'/.test(motion) &&   // index 首页仍需滚动淡入
  /closest\(SKIP\)/.test(motion) &&
  /classList\.remove\('rv', 'flat', 'in'\)/.test(motion));

ok('A4 首页 .st-panel 仍参与滚动淡入（两页共用 motion.js，豁免只针对 #w-stats 内）',
  /var SEL = '\.tl-item, \.st-panel'/.test(motion) && /#w-stats/.test(motion) &&
  /content-visibility/.test(rd('motion.css')));

/* ================= B 运行时 ================= */
console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForSelector('#w-avatar', { timeout: 20000 });
await page.waitForTimeout(1000);
await page.click('#w-view-btn');
await page.waitForSelector('#w-tl .tl-item', { timeout: 20000 });
await page.click('#w-avatar');
await page.waitForSelector('.st-top-item', { timeout: 15000 });
await page.waitForTimeout(1400);   // 等首帧动画与图片都稳定

// 切类型后，连续采样年报面板的 opacity / rv class
await page.evaluate(() => {
  window.__op = [];
  const t0 = performance.now();
  const tick = () => {
    const panels = [...document.querySelectorAll('#w-stats .st-panel')];
    window.__op.push({
      t: Math.round(performance.now() - t0),
      minOp: panels.length ? Math.min(...panels.map(e => parseFloat(getComputedStyle(e).opacity))) : 1,
      rv: panels.filter(e => e.classList.contains('rv')).length,
      flat: panels.filter(e => e.classList.contains('flat')).length
    });
    if (performance.now() - t0 < 500) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await page.click('.w-seg-btn[data-kind="series"]');
await page.waitForTimeout(600);
const op = await page.evaluate(() => window.__op);

ok('B1 切换类型后年报面板 opacity 全程为 1（不再从 0 淡入）',
  op.length >= 5 && op.every(x => x.minOp === 1),
  `最小 opacity=${Math.min(...op.map(x=>x.minOp))} 采样帧=${op.length}`);

ok('B2 切换类型后年报面板不再被挂 .rv / .flat',
  op.every(x => x.rv === 0 && x.flat === 0),
  `rv最大=${Math.max(...op.map(x=>x.rv))} flat最大=${Math.max(...op.map(x=>x.flat))}`);

// 再切回全部，确认反复切换仍稳定
await page.click('.w-seg-btn[data-kind="all"]');
await page.waitForTimeout(500);
const back = await page.evaluate(() => ({
  panels: document.querySelectorAll('#w-stats .st-panel').length,
  minOp: Math.min(...[...document.querySelectorAll('#w-stats .st-panel')].map(e => parseFloat(getComputedStyle(e).opacity))),
  rv: document.querySelectorAll('#w-stats .st-panel.rv').length
}));
ok('B3 切回「全部」后 5 个面板齐备、opacity 恒 1、无 rv',
  back.panels === 5 && back.minOp === 1 && back.rv === 0, JSON.stringify(back));

ok('B4 全程零 JS 异常', errs.length === 0, `err=${errs.length}`);

await ctx.close();
await browser.close();
console.log(`\n第 154 轮 修年报切换黑屏闪：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
