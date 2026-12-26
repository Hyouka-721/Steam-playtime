import { V } from '../tools/versions.mjs';
/* 第 235 轮：页脚「更新于…共 N 部…」那行到上方内容间距缩小为 20px
 *   .w-main 底部 padding 96px -> 7px（宽屏），窄屏 84px 保持（加号避让）。
 *   单侧 bump：watch.css v96->97（watch.js 保持 v72）。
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
ok('A1 宽屏 .w-main 底部 padding 7px', /\.w-main \{ padding: 12px 28px 7px;/.test(css));
ok('A2 窄屏 .w-main 底部 padding 仍 84px（加号避让）', /\.w-main \{ padding: 14px 18px 84px;/.test(css));
ok('A3 .w-foot 顶 padding 仍 8px（第 307 轮 token 化为 var(--sp-2)）', /\.w-foot \{\s*padding: (?:8px|var\(--sp-2\)) 28px 44px;/.test(css));
ok('A4 css bump 到 v97，js 仍 v72', new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));

console.log('== B 运行时（本地 8895）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });
await p.waitForTimeout(400);
const r = await p.evaluate(() => {
  const grid = document.querySelector('.w-grid'), upd = document.getElementById('w-updated'), main = document.querySelector('.w-main'), foot = document.querySelector('.w-foot');
  const gb = grid.getBoundingClientRect(), ub = upd.getBoundingClientRect();
  return {
    gridToUpdated: Math.round(ub.top - gb.bottom),
    mainPadBottom: getComputedStyle(main).paddingBottom,
    footPadTop: getComputedStyle(foot).paddingTop,
    footText: upd.textContent.trim(),
    fabHidden: document.getElementById('w-fab').hidden,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
});
ok('B1 页脚文字到海报墙间距 = 20px', r.gridToUpdated === 20, { gap: r.gridToUpdated });
ok('B2 computed .w-main 底 7px / .w-foot 顶 8px', r.mainPadBottom === '7px' && r.footPadTop === '8px', { main: r.mainPadBottom, foot: r.footPadTop });
ok('B3 页脚「更新于…」文字正常显示', /更新于/.test(r.footText), { text: r.footText });
ok('B4 网格视图加号仍隐藏', r.fabHidden === true, { hidden: r.fabHidden });
ok('B5 无横向溢出', !r.overflow, { overflow: r.overflow });
ok('B6 无 JS 异常', errs.length === 0, { errs: errs.slice(0, 3) });
await browser.close();
console.log(`\n第 235 轮：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
