import { V } from '../tools/versions.mjs';
/* 第 157 轮：年报下点史蒂夫（头像）直接回到网格视图
 *
 * 用户：「年度报告下点击史蒂夫切换回网格视图，当前界面依然是年度报告，
 *        再点击退出后会回到网格。能否设置在年度报告下，点击史蒂夫直接切换回网格视图」
 *
 * 根因：toggleLayout() 只调 setLayout()，而 paint() 里 `if (statsOn) { renderStats(); return; }`
 *       直接返回 —— 年报展开时切 layout 界面纹丝不动，得再点一次年报按钮才退出。
 * 修复：toggleLayout() 里若 statsOn，则先 statsOn=false 再 setLayout('grid')，一次点击到位。
 *       键盘 Enter/空格走同一个 toggleLayout，行为一致。
 *       「时间轴→年报→点年报按钮退出」这条原路径不受影响。
 *
 * 复验：静态 2 + 运行时 6（鼠标/键盘两种入口 + 原路径不回退）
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

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

/* ================= A 静态 ================= */
console.log('== A 静态 ==');
ok(`A1 版本：watch.js\?v=${V('watch.js')}（本轮只改 js）`,
  new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html), (html.match(/watch\.js\?v=\d+/g)||[]).join(' '));

/* 第 306 轮：史蒂夫头像成为三视图唯一入口，cycleView 按 网格→时间轴→年度总结→网格 循环；
   键盘 Enter/Space 复用同一函数，视图按钮已删。 */
ok('A2 三视图唯一入口 cycleView 按序循环、键盘复用同一函数、视图按钮已删',
  /var cycleView = function \(\) \{/.test(js) &&
  /avatarEl\.addEventListener\('click', cycleView\)/.test(js) &&
  /e\.key === 'Enter' \|\| e\.key === ' '/.test(js) &&
  /if \(statsOn\) \{ statsOn = false; layout = 'grid'; \}/.test(js) &&
  /else if \(layout === 'grid'\) \{ layout = 'timeline'; \}/.test(js) &&
  /else \{ statsOn = true; \}/.test(js) &&
  !/w-view-btn/.test(html));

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

const st = () => page.evaluate(() => ({
  grid: !document.getElementById('w-grid').hidden,
  tl: !document.getElementById('w-tl').hidden,
  stats: !document.getElementById('w-stats').hidden,
  /* 第 204 轮修订 I：年度报告按钮已删；下面是头像（年报开关）与视图按钮（布局开关）各读一处 */
  statsPressed: document.getElementById('w-avatar').getAttribute('aria-pressed'),
  statsLabel: document.getElementById('w-avatar').getAttribute('aria-label'),
  viewLabel: document.getElementById('w-avatar').getAttribute('aria-label'),
  sorts: [...document.querySelectorAll('.w-sort-btn')].filter(b => !b.hidden).length
}));
/* 第 306 轮：按 网格 → 时间轴 → 年度总结 → 网格 循环推进，最多点 3 次到年报 */
const openStats = async () => {
  for (let i = 0; i < 3; i++) {
    if (await page.evaluate(() => !document.getElementById('w-stats').hidden)) return;
    await page.click('#w-avatar');
    await page.waitForTimeout(400);
  }
  await page.waitForSelector('.st-top-item', { timeout: 15000 });
  await page.waitForTimeout(400);
};

ok('B0 初始为网格态、年报关闭（头像 aria-pressed=false）',
  (await st()).grid && (await st()).statsPressed === 'false', '');

await openStats();
const s = await st();
ok('B1 连点两次到年度总结：年报独占、头像 aria-pressed=true、标签「切换到网格视图」',
  s.stats && !s.grid && !s.tl && s.statsPressed === 'true' && s.statsLabel === '切换到网格视图', JSON.stringify(s));

/* 第 306 轮：年度总结 → 网格（循环回到第一态） */
await page.click('#w-avatar');
await page.waitForTimeout(500);
const a = await st();
ok('B2 年度总结下再点头像：回到网格、aria-pressed 归 false、标签「切换到时间轴视图」',
  a.grid && !a.tl && !a.stats && a.statsPressed === 'false' && a.statsLabel === '切换到时间轴视图', JSON.stringify(a));

/* 网格 → 时间轴（唯一入口按序循环，不会被关在报表里） */
await page.click('#w-avatar');
await page.waitForTimeout(600);
const g = await st();
ok('B3 网格下点头像：按序进入时间轴，不会被关在报表里',
  !g.stats && g.tl && !g.grid, JSON.stringify(g));

/* 时间轴 → 年度总结 → 网格，再数可见按钮：右排只剩 2 个排序按钮 */
await openStats();
await page.click('#w-avatar');
await page.waitForTimeout(500);
const g2 = await st();
ok('B4 网格态右排可见 2 个排序按钮（视图按钮已删），头像标签表明下一态为时间轴',
  g2.sorts === 2 && g2.viewLabel === '切换到时间轴视图', ` sorts=${g2.sorts} view=${g2.viewLabel}`);

/* 从网格按序连点两次到年度总结 */
await openStats();
await page.waitForTimeout(400);
const bg = await st();
ok('B5 网格态按序连点两次头像：网格 → 时间轴 → 年度总结',
  bg.stats && bg.statsPressed === 'true', JSON.stringify(bg));

/* 键盘入口：Enter / 空格 = 同一次点击 */
await page.focus('#w-avatar');
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
const k = await st();
ok('B6 键盘 Enter 等价点击：年度总结 → 网格', !k.stats && k.grid && k.statsPressed === 'false', JSON.stringify(k));

await page.focus('#w-avatar');
await page.keyboard.press('Space');
await page.waitForTimeout(400);
await page.focus('#w-avatar');
await page.keyboard.press('Space');
await page.waitForTimeout(500);
const sp = await st();
ok('B6b 键盘空格按序点两次：网格 → 时间轴 → 年度总结', sp.stats && sp.statsPressed === 'true', JSON.stringify(sp));

ok('B7 全程零 JS 异常', errs.length === 0, `err=${errs.length}`);

await ctx.close();
await browser.close();
console.log(`\n第 157 轮 年报开关在史蒂夫头像上：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
