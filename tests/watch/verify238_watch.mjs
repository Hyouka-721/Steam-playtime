import { V } from '../tools/versions.mjs';
/* 第 238 轮：删除 .w-add { position: relative } —— 它覆盖了 dialog 原生 fixed，
 *   使 showModal() 时浏览器 scroll-into-view 把背景滚到顶。删掉后 dialog 恢复原生
 *   fixed 居中，::before 高光条照常显示，点条目编辑不再跳顶。
 *   单侧 bump：watch.css v97->98（watch.js 保持 v72）。
 * 判据：静态 4 + 运行时 6 = 10 条。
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
const css = rd('watch.css');

console.log('== A 静态 ==');
ok('A1 .w-add 无 position:relative', !/\.w-add \{ position: relative; \}/.test(css));
ok('A2 .w-add 无 position:fixed 硬覆盖（用原生 dialog fixed）', !/\.w-add \{ position: fixed/.test(css));
ok('A3 高光条 ::before 仍在（absolute 定位）', /\.w-add::before \{[\s\S]*?position: absolute; top: 0; left: 0; right: 0; height: 2px;/.test(css));
ok('A4 css bump 到 v98，js 仍 v72', new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));

console.log('== B 运行时（本地 8895，时间轴视图点条目编辑）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 957 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });
const tl = await p.$('#w-avatar');
if (tl) await tl.click();
await p.waitForSelector('#w-tl .tl-item', { timeout: 20000 });

// 滚到中部，点一个视口内的条目打开编辑
await p.evaluate(() => window.scrollTo(0, 3000));
await p.waitForTimeout(250);
const before = await p.evaluate(() => Math.round(window.scrollY));
await p.evaluate(() => {
  const items = [...document.querySelectorAll('#w-tl .tl-item')];
  const vh = window.innerHeight;
  const t = items.find((e) => { const r = e.getBoundingClientRect(); return r.top > 100 && r.top < vh - 100; }) || items[0];
  t.click();
});
await p.waitForTimeout(400);
const r = await p.evaluate(() => {
  const d = document.getElementById('w-add');
  const rect = d.getBoundingClientRect();
  const cs = getComputedStyle(d);
  const beforeEl = getComputedStyle(d, '::before');
  return {
    open: d.open,
    scrollY: Math.round(window.scrollY),
    position: cs.position,
    rectTop: Math.round(rect.top),
    rectBottom: Math.round(rect.bottom),
    vh: window.innerHeight,
    beforeContent: beforeEl.content,
    beforeBg: beforeEl.backgroundImage,
    title: document.getElementById('w-add-title') && document.getElementById('w-add-title').textContent
  };
});
ok('B1 编辑弹窗已打开', r.open === true && /编辑《/.test(r.title || ''), { open: r.open, title: r.title });
ok('B2 点条目后背景不跳顶（scrollY 保持 3000）', before === 3000 && r.scrollY === before, { before, after: r.scrollY });
ok('B3 dialog 恢复原生 fixed 定位', r.position === 'fixed', { position: r.position });
ok('B4 弹窗仍垂直居中视口', r.rectTop > 40 && r.rectBottom < r.vh - 20, { rectTop: r.rectTop, rectBottom: r.rectBottom, vh: r.vh });
ok('B5 顶部金色高光条 ::before 仍在', r.beforeContent !== 'none' && /gradient/.test(r.beforeBg || ''), { content: r.beforeContent, bg: (r.beforeBg || '').slice(0, 40) });
ok('B6 零 JS 异常', errs.length === 0, { errs: errs.slice(0, 3) });

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
