import { V } from '../tools/versions.mjs';
/* verify173.mjs — 第 173 轮：数据页「游戏时长占比」饼图（前 5 名 + Others）
 *
 * 口径：Steam 终身累计（docs/data/meta.json 的 games_lifetime[].lifetime_minutes），
 *       取前 5，剩余合并为 Others。用户明确要求「所有游戏时长」，不是最近每日记录。
 *
 * 契约：
 *   ① app.js?v=172 / style.css?v=195，view-data 有 #game-share 面板；
 *   ② 图例条数 = min(游戏数,5) + (有剩余 ? 1 : 0)，顺序按分钟降序，末项 Others；
 *   ③ 每条百分比与本地数据现算一致，合计约 100%；SVG 扇区数与图例一致；
 *   ④ 点数据卡才显示，390 窄屏零横向溢出，全程零 JS 异常。
 * 用法：node tests/index/verify173.mjs */
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LOCAL = 'http://127.0.0.1:8895/index.html';
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x))); };

const idx = fs.readFileSync(ROOT + 'docs/index.html', 'utf8');
const js = fs.readFileSync(ROOT + 'docs/app.js', 'utf8');
const css = fs.readFileSync(ROOT + 'docs/style.css', 'utf8');

ok(`A1 版本：app.js\?v=${V('app.js')} / style.css\?v=${V('style.css')}`,
  new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(idx) && new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(idx),
  (idx.match(/(?:app\.js|style\.css)\?v=\d+/g) || []).join(' '));

ok('A2 占比图嵌在周环比右侧，取终身累计且 Others 单独成项',
  /id="game-share"/.test(idx) && /class="pace-row"/.test(idx) && /pie-wrap-compact/.test(idx) &&
  /id="panel-export"/.test(idx) && !/id="panel-report"/.test(idx) &&
  /export-actions/.test(idx) && /\.export-actions \{/.test(css) &&
  !/<h2>导出<\/h2>/.test(idx) && !/export-meta/.test(idx) && !/report-range/.test(idx) &&
  !/id="share-hint"/.test(idx) && !/Steam 终身累计/.test(idx) &&
  !/游戏时长占比/.test(idx) && !/期内最常玩/.test(js) && !/rp-top/.test(js) &&
  !/id="convert"/.test(idx) && !/function renderConvert\(/.test(js) &&
  /function renderGameShare\(\)/.test(js) && /renderGameShare\(\);/.test(js) &&
  /games_lifetime/.test(js) && /lifetime_minutes/.test(js) &&
  /name: 'Others'/.test(js) && /\.pie-wrap/.test(css) && /\.pie-legend/.test(css) &&
  /\.pace-row \{/.test(css) && /\.pie-wrap-compact \.pie-svg/.test(css),
  '理由：用户要求所有游戏时长（终身累计），并删掉「Steam 终身累计」说明与整块时间换算');

ok('A3 美化契约：专用六色色板、扇区留缝、中心挖空，不写 title',
  /--pie-1:/.test(css) && /--pie-6:/.test(css) &&
  /\.pie-slice \{ stroke: var\(--panel\)/.test(css) && /\.pie-hole \{ fill: var\(--panel\)/.test(css) &&
  /class="pie-hole"/.test(js) && !/title=/.test(js.slice(js.indexOf('function renderGameShare'), js.indexOf('function renderHealth'))),
  '理由：第 173 轮用户反馈区分度低、要求删中心文字与时长，改成环形+留缝+高区分色板');

/* 本地数据现算期望值（不写死条数/比例，随数据变化自动跟随） */
const meta = JSON.parse(fs.readFileSync(ROOT + 'docs/data/meta.json', 'utf8'));
const rows = Object.values(meta.games_lifetime ?? {})
  .map((g) => ({ name: g.name || '', minutes: Number(g.lifetime_minutes) || 0, appid: String(g.appid ?? '') }))
  .filter((g) => g.appid && g.minutes > 0)
  .sort((a, b) => b.minutes - a.minutes);
const total = rows.reduce((n, r) => n + r.minutes, 0);
const expected = rows.slice(0, 5).map((r) => ({ name: r.name, pct: (r.minutes / total * 100).toFixed(1) + '%' }));
const rest = rows.slice(5).reduce((n, r) => n + r.minutes, 0);
if (rest > 0) expected.push({ name: 'Others', pct: (rest / total * 100).toFixed(1) + '%' });

ok('A4 终身累计口径下第一名是杀戮尖塔（用户点名确认）',
  expected[0]?.name === '杀戮尖塔',
  { top: expected[0], reason: '用户要求用所有游戏时长，并明确说最长的应该是杀戮尖塔；若数据日后变化需重新确认' });

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(LOCAL + '?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForFunction(() => document.querySelector('#game-share .pie-svg'), null, { timeout: 20000 });

const before = await page.evaluate(() => getComputedStyle(document.getElementById('view-data')).display);
ok('B1 饼图只在数据视图内，初始不在前台（视图用 display 切换，不是 hidden 属性）',
  before === 'none', { display: before });
await page.click('#card-data');
await page.waitForTimeout(350);

const r = await page.evaluate(() => ({
  items: [...document.querySelectorAll('#game-share .pie-item')].map((e) => ({
    name: (e.querySelector('.pie-name') || {}).textContent || '',
    val: (e.querySelector('.pie-val') || {}).textContent || '',
  })),
  slices: document.querySelectorAll('#game-share .pie-svg .pie-slice').length,
  holes: document.querySelectorAll('#game-share .pie-svg .pie-hole').length,
  centerText: document.querySelectorAll('#game-share .pie-svg text').length,
  vals: [...document.querySelectorAll('#game-share .pie-val')].map((e) => e.textContent.trim()),
  visible: getComputedStyle(document.getElementById('view-data')).display !== 'none',
  hint: (document.getElementById('share-hint') || {}).textContent || '',
}));

const got = r.items.map((it) => ({ name: it.name, pct: (it.val.split('·').pop() || '').trim() }));
ok('B2 图例顺序与本地数据一致：前 5 名降序 + Others 收尾',
  JSON.stringify(got.map((g) => g.name)) === JSON.stringify(expected.map((e) => e.name)),
  { got: got.map((g) => g.name), expected: expected.map((e) => e.name) });

ok('B3 每条占比与本地数据现算一致（不写死比例）',
  JSON.stringify(got.map((g) => g.pct)) === JSON.stringify(expected.map((e) => e.pct)),
  { got: got.map((g) => g.pct), expected: expected.map((e) => e.pct) });

ok('B4 SVG 扇区数与图例条数一致，中心挖空且 Others 确实存在',
  r.slices === expected.length && r.holes === 1 && r.visible && got.some((g) => g.name === 'Others'),
  { slices: r.slices, holes: r.holes, len: expected.length, visible: r.visible });

ok('B5 无中心「N 项」文字，图例也不再显示游玩时间（只留百分比）',
  r.centerText === 0 && r.vals.every((v) => /^\d+\.\d%$/.test(v) && !/h\b|min/.test(v)),
  { centerText: r.centerText, vals: r.vals });

const sum = got.reduce((n, g) => n + parseFloat(g.pct), 0);
ok('B6 占比合计约 100%（四舍五入误差 ≤0.5）', Math.abs(sum - 100) <= 0.5, { sum });

const pos = await page.evaluate(() => {
  const svg = document.querySelector('#game-share .pie-svg').getBoundingClientRect();
  const leg = document.querySelector('#game-share .pie-legend').getBoundingClientRect();
  const wrapEl = document.getElementById('game-share');
  const wrap = wrapEl.getBoundingClientRect();
  const pace = document.getElementById('pace').getBoundingClientRect();
  const paceRing = document.querySelector('#pace .pace-ring').getBoundingClientRect();
  const text = document.querySelector('#pace .pace-txt').getBoundingClientRect();
  return {
    svgRight: svg.right, svgW: svg.width, legLeft: leg.left, svgTop: svg.top, legTop: leg.top,
    wrapLeft: wrap.left, paceRight: pace.right, paceRingW: paceRing.width, textRight: text.right,
    gapTextToPie: wrap.left - text.right,
    inRow: !!wrapEl.closest('.pace-row'), inReport: !!wrapEl.closest('#panel-export'),
    actionsInSide: !!document.querySelector('#panel-export .export-side .export-actions'),
    exportBody: !!document.querySelector('#panel-export .export-body'),
    hasTitle: !!document.querySelector('#panel-export h2'),
  };
});
/* 实际绘制外径：圆环 r26 + stroke7/2，viewBox 64；饼图 r88，viewBox 220 */
const ringOuter = pos.paceRingW * (29.5 * 2) / 64;
const pieOuter = pos.svgW * (88 * 2) / 220;
ok('B7 图紧跟本周文案、图例在圆环右侧，圆环与饼图实际外径一致',
  pos.inRow && pos.inReport && pos.actionsInSide && pos.exportBody && !pos.hasTitle &&
  pos.wrapLeft >= pos.paceRight - 1 &&
  pos.gapTextToPie >= 0 && pos.gapTextToPie <= 80 &&
  Math.abs(ringOuter - pieOuter) <= 4 &&
  pos.legLeft >= pos.svgRight - 1 && Math.abs(pos.legTop - pos.svgTop) < 40,
  { ...pos, ringOuter, pieOuter, reason: '饼图 SVG 内含 10% 边距，圆环需按 116px 渲染才能与饼图实际外径一致（差 ≤4px）' });

/* B8 超过上周时多画一圈：把时钟拨到 2026-11-20（当周 1380min / 上周 1115min，比值 1.24） */
const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
const p2 = await ctx2.newPage();
await p2.clock.install({ time: new Date('2026-11-20T12:00:00+08:00') });
const errs2 = [];
p2.on('pageerror', (e) => errs2.push(String(e)));
await p2.goto(LOCAL + '?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p2.waitForFunction(() => document.querySelector('#pace .pace-ring'), null, { timeout: 20000 });
const multi = await p2.evaluate(() => ({
  fills: document.querySelectorAll('#pace .pr-fill').length,
  main: (document.querySelector('#pace .pace-main') || {}).textContent || '',
  sub: (document.querySelector('#pace .pace-sub') || {}).textContent || '',
  center: (document.querySelector('#pace .pace-num') || {}).textContent || '',
  goal: !!document.getElementById('week-goal'),
}));
ok('B8 本周超过上周时多画一圈（拨钟 11-20：1380 vs 1115）',
  multi.fills >= 2 && /比上周多/.test(multi.sub) && parseInt(multi.center, 10) > 100 && !multi.goal,
  { ...multi, errs: errs2.slice(0, 2) });
await ctx2.close();

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(250);
const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok('B9 390 窄屏零横向溢出', ov <= 0, { ov });

ok('C1 全程零 JS 异常', errs.length === 0, errs.slice(0, 3));

console.log(`\n第 173 轮游戏时长占比饼图：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
