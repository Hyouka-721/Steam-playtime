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
ok('A1 版本：watch.js?v=67（本轮只改 js）',
  /watch\.js\?v=67"/.test(html), (html.match(/watch\.js\?v=\d+/g)||[]).join(' '));

/* 第 204 轮修订 I：年报开关搬到史蒂夫头像，判据随之改。
   旧契约「年报下点头像直接回网格」已作废 —— 现在头像就是年报的开/关。 */
ok('A2 年报开关在头像上：toggleStats 翻转 statsOn、键盘 Enter/Space 复用同一函数；视图按钮独立管布局',
  /var toggleStats = function \(\) \{[\s\S]*?statsOn = !statsOn;/.test(js) &&
  /avatarEl\.addEventListener\('click', toggleStats\)/.test(js) &&
  /e\.key === 'Enter' \|\| e\.key === ' '/.test(js) &&
  /var toggleLayout = function/.test(js) &&
  /if \(statsOn\) statsOn = false;/.test(js));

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
  viewLabel: document.getElementById('w-view-btn').getAttribute('aria-label'),
  sorts: [...document.querySelectorAll('.w-sort-btn')].filter(b => !b.hidden).length
}));
/* 第 204 轮修订 I 之后：年报由头像开关，不再依赖「先进时间轴」。
   已经是打开的就不再点（否则会关掉）。 */
const openStats = async () => {
  if (await page.evaluate(() => !document.getElementById('w-stats').hidden)) return;
  await page.click('#w-avatar');
  await page.waitForSelector('.st-top-item', { timeout: 15000 });
  await page.waitForTimeout(400);
};

ok('B0 初始为网格态、年报关闭（头像 aria-pressed=false）',
  (await st()).grid && (await st()).statsPressed === 'false', '');

await openStats();
const s = await st();
ok('B1 点头像开年报：年报独占、头像 aria-pressed=true、标签变「关闭年度报告」',
  s.stats && !s.grid && !s.tl && s.statsPressed === 'true' && s.statsLabel === '关闭年度报告', JSON.stringify(s));

/* 第 204 轮修订 I 的核心：同一个头像再点一次就关掉年报，回到进入前的布局（时间轴） */
await page.click('#w-avatar');
await page.waitForTimeout(500);
const a = await st();
/* 从网格进入年报 → 关掉后回网格（回到进入前的那一态，而不是被强行送到时间轴） */
ok('B2 年报下再点头像：直接关掉年报、回到进入前的网格，头像 aria-pressed 归 false',
  a.grid && !a.tl && !a.stats && a.statsPressed === 'false', JSON.stringify(a));

/* 视图按钮在年报里点：先退年报再切布局（不能把人关在报表里出不来） */
await openStats();
await page.click('#w-view-btn');
await page.waitForTimeout(600);
const g = await st();
ok('B3 年报下点「视图」：先退出年报再切布局，不会被关在报表里',
  !g.stats && (g.grid || g.tl), JSON.stringify(g));

/* 先把布局归到网格，再数可见按钮：2 个排序 + 「视图」= 3（年度报告按钮已删） */
if (!(await st()).grid) { await page.click('#w-view-btn'); await page.waitForTimeout(500); }
const g2 = await st();
ok('B4 网格态右排可见 3 个按钮（2 排序 + 视图），视图标签表明当前在网格',
  g2.sorts === 3 && g2.viewLabel === '切换到时间轴视图', ` sorts=${g2.sorts} view=${g2.viewLabel}`);

/* 从网格直接点头像也能开年报（旧版必须先进时间轴才有按钮） */
await page.click('#w-view-btn');              // 保证在网格
await page.waitForTimeout(400);
if (!(await st()).grid) { await page.click('#w-view-btn'); await page.waitForTimeout(400); }
await page.click('#w-avatar');
await page.waitForSelector('.st-top-item', { timeout: 15000 });
await page.waitForTimeout(400);
const bg = await st();
ok('B5 网格态直接点头像：也能开年报（旧版按钮只在时间轴出现）',
  bg.stats && bg.statsPressed === 'true', JSON.stringify(bg));

/* 键盘入口：Enter / 空格 = 同一次点击 */
await page.focus('#w-avatar');
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
const k = await st();
ok('B6 键盘 Enter 等价点击：关掉年报', !k.stats && k.statsPressed === 'false', JSON.stringify(k));

await page.focus('#w-avatar');
await page.keyboard.press('Space');
await page.waitForTimeout(500);
const sp = await st();
ok('B6b 键盘空格等价点击：重新开年报', sp.stats && sp.statsPressed === 'true', JSON.stringify(sp));

ok('B7 全程零 JS 异常', errs.length === 0, `err=${errs.length}`);

await ctx.close();
await browser.close();
console.log(`\n第 157 轮 年报开关在史蒂夫头像上：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
