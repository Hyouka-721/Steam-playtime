import { V } from '../tools/versions.mjs';
/* 第 164 轮：首屏快照恢复——消除「点刷新按钮时海报墙整片消失再出现」
 *
 * 用户反馈：前两轮（内联数据 + 图片 is-instant）后，Chrome 点刷新按钮仍闪，
 * 且是「海报墙整片消失再出现」。逐帧实测强刷（Ctrl+Shift+R 等价）：
 *   1536ms  w-grid 存在但海报 0 张
 *   2058ms  海报才变成 136 张  ← 中间 500ms 空窗，就是用户看到的闪
 * 根因：内联数据 __WATCH_BOOT 要等 watch.js 执行才能 paint；强刷时外部资源
 *       阻塞脚本执行，页面先空 500ms。
 *
 * 修复（照搬 index 第 148 轮）：
 *   ① watch.js 的 paint() 用 try/finally 包住，所有分支完成后把三个视图的
 *      innerHTML 存进 sessionStorage('watch.paint.v1')。
 *   ② watch.html 在 #w-grid 之后立即内联脚本，从 sessionStorage 恢复 DOM ——
 *      在 watch.js 之前，不等任何外部资源。实测强刷海报 33ms 到位。
 *
 * 复验：静态 3 + 运行时 4（快照写入 / 强刷秒恢复 / 视图归属 / 零异常）
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SITE = 'http://127.0.0.1:8895/';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

const html = rd('watch.html'), js = rd('watch.js');
const data = JSON.parse(rd('data/watch.json'));

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

/* ================= A 静态 ================= */
console.log('== A 静态 ==');
ok(`A1 版本：watch.js\?v=${V('watch.js')}（css 本轮未改，保持 v52）`,
  new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html) && new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html));

ok('A2 watch.html 在 #w-grid 之后有 sessionStorage 恢复脚本（早于 watch.js）',
  /watch\.paint\.v1/.test(html) &&
  html.indexOf('watch.paint.v1') < html.indexOf('src="watch.js'));

ok('A3 watch.js 有 PAINT_KEY 写入 + paint 用 try/finally 覆盖所有分支',
  /var PAINT_KEY = 'watch\.paint\.v1'/.test(js) &&
  /function savePaintSnapshot\(\)/.test(js) &&
  /try \{\s*paintInner\(\);\s*\} finally \{\s*savePaintSnapshot\(\);/.test(js));

/* ================= B 运行时 ================= */
console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];

async function probe(reduced = false) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'load' });
  await p.waitForTimeout(2000);

  // 快照内容
  const snap = await p.evaluate(() => {
    const raw = sessionStorage.getItem('watch.paint.v1');
    if (!raw) return null;
    const s = JSON.parse(raw);
    return { schema: s.schema, layout: s.layout,
             posters: (s.gridHtml.match(/class="poster"/g) || []).length };
  });

  // 强刷（等价用户点刷新按钮 + 绕缓存）+ 逐帧追踪海报数
  await p.setExtraHTTPHeaders({ 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' });
  await p.addInitScript(() => {
    window.__frames = [];
    const tick = () => {
      const g = document.getElementById('w-grid');
      window.__frames.push({ t: Math.round(performance.now()), p: g ? g.querySelectorAll('.poster').length : -1 });
      if (window.__frames.length < 300) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await p.reload({ waitUntil: 'load' });
  await p.waitForTimeout(1200);
  const frames = await p.evaluate(() => window.__frames);
  const firstFull = frames.find((f) => f.p === data.items.length);
  const emptyFrames = frames.filter((f) => f.p === 0).length;
  await ctx.close();
  return { snap, firstFullMs: firstFull?.t ?? -1, emptyFrames, total: frames.length };
}

const r = await probe();
ok('B1 paint 后快照写入 sessionStorage（含全部海报）',
  r.snap && r.snap.schema === 1 && r.snap.posters === data.items.length && r.snap.layout === 'grid',
  JSON.stringify(r.snap));

ok('B2 强刷时海报墙在 200ms 内到位（原 2058ms，空窗 500ms）',
  r.firstFullMs > 0 && r.firstFullMs < 200, `首帧全量 ${r.firstFullMs}ms`);

ok('B3 强刷全程无「海报 0 张」的空窗帧',
  r.emptyFrames === 0, `空窗帧 ${r.emptyFrames} / ${r.total}`);

const rr = await probe(true);
ok('B4 reduced-motion 下同样零空窗（快照与动效无关）',
  rr.emptyFrames === 0 && rr.firstFullMs < 200, `首帧 ${rr.firstFullMs}ms 空窗 ${rr.emptyFrames}`);

ok('B5 全程零 JS 异常', errs.length === 0, `err=${errs.length}`);

await browser.close();
console.log(`\n第 164 轮 首屏快照恢复：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
