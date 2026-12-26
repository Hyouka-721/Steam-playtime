import { V } from '../tools/versions.mjs';
/* 第 155 轮：修「网格筛选/排序时闪一下」（全站切换闪烁排查）
 *
 * 背景：第 154 轮修了年报面板切换闪（两个入场动画重放）。
 *      本轮系统性复查两站所有切换操作，发现 watch 网格视图仍有同类问题。
 *
 * 逐帧实测（暗像素占比，正常 vs reduced-motion 对照）：
 *   类型→剧集：正常峰值 66.9% vs reduced 恒定 58.5%（超出 8.4%）
 *   类型→全部：超出 5.1% ｜ 排序→时间：超出 4.8% ｜ 排序→评分：超出 5.1%
 *   布局→时间轴 / 网格：超出 <1%（正常，内容本身不同）
 *   index 站五个视图切换 + 主题切换：差异 0（View Transitions 保护良好）
 *
 * 根因：#w-grid > .poster 挂了 w-fade-in，renderGrid() 每次筛选/排序整块
 *       innerHTML 重建 → 127 张海报同时从 opacity:0 淡入 → 深色底透出来。
 * 修复：海报容器不再挂 w-fade-in（图片自身仍有 .is-loaded 淡入，首屏过渡柔和）。
 *       @keyframes 定义保留（verify128 A 守其存在）。
 *
 * 复验口径：静态 3 + 运行时 5（切类型/排序后海报 opacity 恒 1、无动画重放）
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SITE = 'http://127.0.0.1:8895/';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

const html = rd('watch.html'), css = rd('watch.css');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

/* ================= A 静态 ================= */
console.log('== A 静态 ==');
ok(`A1 版本：watch.css\?v=${V('watch.css')}（本轮只改 css）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html), (html.match(/watch\.css\?v=\d+/g)||[]).join(' '));

ok('A2 w-fade-in 全站清除（第 171 轮：不再保留空 @keyframes）',
  !/w-fade-in/.test(css));

ok('A3 reduced-motion 兜底仍在（第 171 轮改为全局时长归零 + 图片直显）',
  /@media \(prefers-reduced-motion: reduce\)/.test(css) &&
  /\* \{ animation-duration: \.01ms !important; transition-duration: \.01ms !important; \}/.test(css) &&
  /\.poster-pic img \{ opacity: 1; \}/.test(css));

/* ================= B 运行时 ================= */
console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForSelector('#w-avatar', { timeout: 20000 });
await page.waitForFunction(() => document.querySelectorAll('#w-grid .poster').length > 0, null, { timeout: 20000 });
await page.waitForTimeout(1200);   // is-loaded 淡入完成

async function probe(label, clickSel) {
  await page.evaluate(() => {
    window.__p = [];
    const t0 = performance.now();
    const tick = () => {
      const els = [...document.querySelectorAll('#w-grid > .poster')];
      const minOp = els.length ? Math.min(...els.map(e => parseFloat(getComputedStyle(e).opacity))) : 1;
      var anims = els.filter(e => getComputedStyle(e).animationName !== 'none').length;
      /* 第 199 轮：排序切换改为有意的「上浮入场」poster-rise（用户要求「加一点淡的效果」），
         不属于本条要防的「is-loaded 淡入重放 / 白闪」。只把非 poster-rise 动画计为回归。 */
      var badAnims = els.filter(e => {
        var n = getComputedStyle(e).animationName;
        return n !== 'none' && !/^view-transition/.test(n) && !/poster-rise/.test(n);
      }).length;
      window.__p.push({ t: Math.round(performance.now()-t0), minOp, anims, badAnims });
      if (performance.now()-t0 < 450) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.click(clickSel);
  await page.waitForTimeout(500);
  const p = await page.evaluate(() => window.__p);
  /* 第 195 轮：VT 期间 rAF 会被浏览器节流，采样帧数从 ~9 降到 4~5；
     判据本意是「多帧观察无闪烁」，>=3 帧即可覆盖，不因帧率波动假红。 */
  ok(label, p.length >= 3 && p.every(x => x.minOp === 1 && x.badAnims === 0),
    `帧=${p.length} 最小opacity=${Math.min(...p.map(x=>x.minOp))} 非入场动画海报最大=${Math.max(...p.map(x=>x.badAnims))}（第199轮：poster-rise 上浮入场放行）`);
}

await probe('B1 切类型→剧集：海报 opacity 恒 1、无动画重放', '.w-seg-btn[data-kind="series"]');
await probe('B2 切类型→全部：海报 opacity 恒 1、无动画重放', '.w-seg-btn[data-kind="all"]');
await probe('B3 排序→时间：海报 opacity 恒 1、无动画重放', '.w-sort-btn[data-sort="time"]');
await probe('B4 排序→评分：海报 opacity 恒 1、无动画重放', '.w-sort-btn[data-sort="rating"]');

/* 只统计已进入视口的图：loading="lazy" 的图没滚动到就不会加载，不算回归。
   判据看「视口内且不完整的图是否为 0」+「已加载的图确实带 is-loaded」。 */
const img = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('#w-grid .poster-pic img')];
  const inView = imgs.filter(i => {
    const r = i.getBoundingClientRect();
    return r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0;
  });
  return {
    total: imgs.length,
    inView: inView.length,
    inViewNotLoaded: inView.filter(i => !i.classList.contains('is-loaded')).length,
    loadedTotal: imgs.filter(i => i.classList.contains('is-loaded')).length
  };
});
ok('B5 图片自身 is-loaded 淡入仍在（首屏柔和过渡不丢；视口内图全部 loaded）',
  img.total > 0 && img.inView > 0 && img.inViewNotLoaded === 0 && img.loadedTotal > 0,
  JSON.stringify(img));

ok('B6 全程零 JS 异常', errs.length === 0, `err=${errs.length}`);

await ctx.close();
await browser.close();
console.log(`\n第 155 轮 修网格筛选排序闪：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
