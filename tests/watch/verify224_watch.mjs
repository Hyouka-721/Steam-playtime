import { V } from '../tools/versions.mjs';
/* 第 224 轮：删除时间轴视图每年上方的白色横线
 *   watch.css .tl-year-head 去掉 border-top（及 first-child 冗余 border-top:0），
 *   只靠 margin/padding 分隔年份；年份元信息「YYYY 年 · N 部 · 均分 X」保持不变。
 *   纯 CSS 单侧改动，watch.css?v=90→91，watch.js 未动仍 v70。
 * 判据：静态 5 + 运行时 5 = 10 条。
 * 用法：node tests/watch/verify224_watch.mjs（需先起 8895 服务）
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
const headBlock = (wc.match(/\.tl-year-head \{[\s\S]*?\}/) || [''])[0];
ok('A2 .tl-year-head 无 border-top（年份上方白线已删）',
  !!headBlock && !/border-top/.test(headBlock), { headBlock: headBlock.replace(/\s+/g, ' ').trim() });
ok('A3 :first-child 无残留 border-top:0（冗余声明一并清理）',
  !/\.tl-year-head:first-child \{[^}]*border-top/.test(wc));
ok('A4 年份间距靠 margin/padding 保留（视觉分隔仍在）',
  /\.tl-year-head \{[^}]*margin: 46px 0 4px; padding: 16px 0 12px;/.test(wc));
ok('A5 年份元信息渲染逻辑未动（年 · 部数 · 均分）',
  /metaOf\[y\] = y \+ ' 年 · ' \+ arr\.length \+ ' 部 · 均分 '/.test(rd('watch.js')));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
console.log('== B 运行时（时间轴视图 1920）==');
const ctx = await browser.newContext({ viewport: { width: 1920, height: 957 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });
// 切到时间轴视图（视图按钮 aria-label = 切换到时间轴视图）
const tlBtn = await p.$('button[aria-label*="时间轴"]');
if (tlBtn) await tlBtn.click();
await p.waitForFunction(() => document.querySelectorAll('.tl-year-head').length > 0, null, { timeout: 10000 });

const m = await p.evaluate(() => {
  const heads = [...document.querySelectorAll('.tl-year-head')];
  const borders = heads.map((h) => getComputedStyle(h).borderTopWidth);
  const metas = [...document.querySelectorAll('.tl-year-meta')].map((e) => e.textContent.trim());
  return {
    headCount: heads.length,
    allNoBorder: borders.every((b) => b === '0px'),
    borderVals: [...new Set(borders)],
    metas,
    has2017: metas.some((x) => /^2017 年 · 2 部 · 均分 7\.5$/.test(x)),
    bodyOverflow: document.documentElement.scrollWidth > window.innerWidth + 1
  };
});
ok('B1 时间轴渲染出多个年份卷首', m.headCount >= 9, { headCount: m.headCount });
ok('B2 每个年份卷首上方都无横线（borderTopWidth=0）', m.allNoBorder, { borderVals: m.borderVals });
ok('B3 年份元信息 Still 在（格式 年·部数·均分）', m.metas.every((x) => /^\d{4} 年 · \d+ 部 · 均分 /.test(x)), { sample: m.metas.slice(0, 3) });
ok('B4 2017 显示 2 部（琅琊榜 + 生化危机：终章）', m.has2017, { y2017: m.metas.filter((x) => /^2017/.test(x)) });
ok('B5 无横向溢出、无 JS 异常', !m.bodyOverflow && errs.length === 0, { overflow: m.bodyOverflow, errs: errs.slice(0, 3) });

await browser.close();
console.log(`\n第 224 轮 Watch：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
