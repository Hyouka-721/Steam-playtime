/* 第 96 轮原套件（首屏不闪（按钮 hidden + paint 前可见性））已在第 204 轮修订 I 退役：
   「年度报告」按钮删除、年报开关迁至史蒂夫头像 —— 原断言随元素作废（历史见 git）。
   本文件改守「迁移契约」：按钮不存在 + 头像开/关年报 + 视图按钮管布局。 */

import fs from 'node:fs';


import { createRequire } from 'module';
const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = 'C:/Users/33329/WorkBuddy/2026-10-13-18-17-49/steam-playtime/';
const SITE = 'http://127.0.0.1:8895/';
const html = fs.readFileSync(ROOT + 'docs/watch.html', 'utf8');
const js = fs.readFileSync(ROOT + 'docs/watch.js', 'utf8');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => { c ? (pass++, console.log(`PASS ${n}`)) : (fail++, console.log(`FAIL ${n} — ${extra}`)); };

ok('A1 迁移完成：#w-stats-btn 已不存在', !/w-stats-btn/.test(html));
ok('A2 watch.js 不再引用 statsBtnEl', !/statsBtnEl/.test(js));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('#w-grid .poster').length > 0, null, { timeout: 20000 });

const st = () => page.evaluate(() => ({
  stats: !document.getElementById('w-stats').hidden,
  avatar: document.getElementById('w-avatar').getAttribute('aria-pressed'),
  grid: !document.getElementById('w-grid').hidden,
  tl: !document.getElementById('w-tl').hidden
}));

ok('B1 初始网格态、年报关闭', (await st()).grid && !(await st()).stats);

await page.click('#w-avatar');            /* 第 306 轮：网格 → 时间轴 */
await page.waitForSelector('#w-tl .tl-item', { timeout: 20000 });
await page.click('#w-avatar');            /* 时间轴 → 年度总结 */
await page.waitForSelector('.st-top-item', { timeout: 15000 });
let s = await st();
ok('B2 连点两次头像（网格→时间轴→年度总结）：报表独占、头像 pressed=true', s.stats && !s.grid && !s.tl && s.avatar === 'true');

await page.click('#w-avatar');            /* 年度总结 → 网格 */
await page.waitForTimeout(500);
s = await st();
ok('B3 再点头像离开年度总结：回到网格、pressed=false', !s.stats && s.grid && !s.tl && s.avatar === 'false');

await page.click('#w-avatar');            /* 网格 → 时间轴 */
await page.waitForTimeout(500);
s = await st();
ok('B4 唯一入口按序循环（网格→时间轴）：布局切换与年度总结互不代偿', !s.stats && s.tl && !s.grid);

ok('B5 全程零 JS 异常', errs.length === 0, errs.slice(0, 2).join(' | '));

await ctx.close();
await browser.close();
console.log(`\n第 96 轮（已迁移）：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
