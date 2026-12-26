import { V } from '../tools/versions.mjs';
/* 第 225 轮：普通年份间距缩小到与首年一致
 *   .tl-year-head margin-top 46→6、padding-top 16→2，:first-child 冗余规则删除；
 *   所有年份卷首间距统一，白线（border-top）仍无，元信息与 2017 计数不变。
 *   纯 CSS 单侧改动，watch.css?v=91→92，watch.js 未动仍 v70。
 * 判据：静态 6 + 运行时 5 = 11 条。
 * 用法：node tests/watch/verify225_watch.mjs（需先起 8895 服务）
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
ok('A2 .tl-year-head 间距统一到首年值（margin-top 6 / padding-top 2）',
  /\.tl-year-head \{[^}]*margin: 6px 0 4px; padding: 2px 0 12px;/.test(wc),
  { headBlock: headBlock.replace(/\s+/g, ' ').trim() });
ok('A3 :first-child 冗余覆盖规则已删除（所有年份同一间距）',
  !/\.tl-year-head:first-child/.test(wc));
ok('A4 无残留 border-top（白线仍无）',
  !!headBlock && !/border-top/.test(headBlock));
ok('A5 旧间距值 46px/16px 已不在 .tl-year-head',
  !/margin: 46px 0 4px; padding: 16px 0 12px/.test(wc));
ok('A6 年份元信息渲染逻辑未动（年 · 部数 · 均分）',
  /metaOf\[y\] = y \+ ' 年 · ' \+ arr\.length \+ ' 部 · 均分 '/.test(rd('watch.js')));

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
  const heads = [...document.querySelectorAll('.tl-year-head')];
  const s = heads.map((h) => {
    const c = getComputedStyle(h);
    return { mt: c.marginTop, pt: c.paddingTop, bt: c.borderTopWidth };
  });
  const metas = [...document.querySelectorAll('.tl-year-meta')].map((e) => e.textContent.trim());
  return {
    headCount: heads.length,
    mt: [...new Set(s.map((x) => x.mt))],
    pt: [...new Set(s.map((x) => x.pt))],
    bt: [...new Set(s.map((x) => x.bt))],
    y2017: metas.filter((x) => /^2017/.test(x)),
    metaFormatOk: metas.every((x) => /^\d{4} 年 · \d+ 部 · 均分 /.test(x)),
    bodyOverflow: document.documentElement.scrollWidth > window.innerWidth + 1
  };
});
ok('B1 时间轴渲染出多个年份卷首', m.headCount >= 9, { headCount: m.headCount });
ok('B2 所有年份 margin-top 统一为 6px（含首年）', m.mt.length === 1 && m.mt[0] === '6px', { mt: m.mt });
ok('B3 所有年份 padding-top 统一为 2px（含首年）', m.pt.length === 1 && m.pt[0] === '2px', { pt: m.pt });
ok('B4 每年上方横线仍无（borderTopWidth=0）', m.bt.every((b) => b === '0px'), { bt: m.bt });
ok('B5 年份元信息格式在 + 2017 仍 2 部 + 零溢出零异常',
  m.metaFormatOk && m.y2017.some((x) => /2017 年 · 2 部/.test(x)) && !m.bodyOverflow && errs.length === 0,
  { y2017: m.y2017, overflow: m.bodyOverflow, errs: errs.slice(0, 3) });

await browser.close();
console.log(`\n第 225 轮 Watch：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
