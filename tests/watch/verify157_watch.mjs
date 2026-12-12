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
ok('A1 版本：watch.js?v=66（本轮只改 js）',
  /watch\.js\?v=66"/.test(html), (html.match(/watch\.js\?v=\d+/g)||[]).join(' '));

ok('A2 toggleLayout 里年报态直接 statsOn=false + setLayout(grid)，键盘复用同一函数',
  /if \(statsOn\) \{ statsOn = false; setLayout\('grid'\); return; \}/.test(js) &&
  /var toggleLayout = function \(\) \{/.test(js) &&
  /e\.key === 'Enter' \|\| e\.key === ' '/.test(js) &&
  /toggleLayout\(\);/.test(js));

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
  statsBtn: !document.getElementById('w-stats-btn').hidden,
  pressed: document.getElementById('w-stats-btn').getAttribute('aria-pressed'),
  avatar: document.getElementById('w-avatar').getAttribute('aria-label'),
  sorts: [...document.querySelectorAll('.w-sort-btn')].filter(b => !b.hidden).length
}));
const openStats = async () => {
  await page.click('#w-avatar');                     // 网格 → 时间轴
  await page.waitForSelector('#w-tl .tl-item', { timeout: 15000 });
  await page.click('#w-stats-btn');                  // 时间轴 → 年报
  await page.waitForSelector('.st-top-item', { timeout: 15000 });
  await page.waitForTimeout(500);
};

ok('B0 初始为网格态、年报按钮隐藏',
  (await st()).grid, '');
await openStats();
const s = await st();
ok('B1 时间轴→年报：年报独占、按钮按下', s.stats && !s.grid && !s.tl && s.pressed === 'true');

// 核心：年报下点史蒂夫
await page.click('#w-avatar');
await page.waitForTimeout(500);
const a = await st();
ok('B2 年报下点史蒂夫：一次点击直接退出年报、回到网格（第 157 轮新行为）',
  a.grid && !a.tl && !a.stats && !a.statsBtn && a.pressed === 'false', JSON.stringify(a));
/* 第 204 轮：右排加了「视图」工具按钮（同样带 .w-sort-btn 样式），网格态可见按钮 2 → 3；
   「翻一部」入口在修订 H 已删除（改由双击短评句承担），所以是 3 而不是 4。
   真正的排序按钮仍是 2 个。 */
ok('B3 网格恢复：排序按钮回来（可见 3 = 2 排序 + 视图）、头像标签同步为「切换到时间轴」',
  a.sorts === 3 && a.avatar === '切换到时间轴视图', ` sorts=${a.sorts} avatar=${a.avatar}`);

// 键盘入口（Enter）
await openStats();
await page.focus('#w-avatar');
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
const k = await st();
ok('B4 键盘 Enter 同路径：年报下直接回网格',
  k.grid && !k.stats && !k.tl, JSON.stringify(k));

// 空格键入口
await openStats();
await page.focus('#w-avatar');
await page.keyboard.press('Space');
await page.waitForTimeout(500);
const sp = await st();
ok('B5 键盘空格同路径：年报下直接回网格',
  sp.grid && !sp.stats && !sp.tl, JSON.stringify(sp));

// 原路径不回退：时间轴→年报→点年报按钮退出，仍落时间轴
await openStats();
await page.click('#w-stats-btn');
await page.waitForTimeout(500);
const back = await st();
ok('B6 原路径不回退：点年报按钮退出后回到进入前的时间轴',
  back.tl && !back.grid && !back.stats && back.pressed === 'false', JSON.stringify(back));

ok('B7 全程零 JS 异常', errs.length === 0, `err=${errs.length}`);

await ctx.close();
await browser.close();
console.log(`\n第 157 轮 年报下点头像直接回网格：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
