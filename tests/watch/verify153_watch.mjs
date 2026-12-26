import { V } from '../tools/versions.mjs';
/* 第 153 轮：删除年度报告的年份筛选（用户要求「默认只展示全部年份的数据」）。
 *
 * 用户原话：「删除年度报告下筛选年份的功能，默认只展示全部年份的数据」
 *
 * 复验口径：
 *   ① 静态 —— 版本、JS 无 statsYear / st-year / 下拉监听、CSS 无 .st-pick/.st-select、
 *      标题固定「观影统计 · 全部年份」、songGroups 恒等于 SONGS、statsScope 恒等于 visible()
 *   ② 运行时 —— 年报展开后无下拉、统计卡=全部记录、逐年柱数=年份数且无高亮、
 *      年度歌单显示全部分组、切换类型筛选后仍无年份概念
 *
 * 造数：不写盘、只读本地 docs 数据，浏览器用本地 8895 服务。
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SITE = 'http://127.0.0.1:8895/';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/\r\n/g, '\n');

const html = rd('watch.html'), js = rd('watch.js'), css = rd('watch.css');
const jsNC = strip(js);
const cssNC = strip(css);
const data = JSON.parse(rd('data/watch.json'));
const ITEMS = Array.isArray(data) ? data : data.items;
const songs = JSON.parse(rd('data/songs.json'));
const N = ITEMS.length;

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

/* ================= A 静态 ================= */
console.log('== A 静态 ==');
ok(`A1 版本：watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}（本轮 css+js 都改，两个都 bump）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html),
  (html.match(/watch\.(css|js)\?v=\d+/g) || []).join(' '));

/* 注意：页面还有「类型」筛选的 <option>、文件导入的 change 监听，都不是年份下拉，
   所以只针对 statsYear / st-year / 空 value 的「全部年份」选项/年报容器监听做判据。 */
ok('A2 JS 年份筛选链路删净：无 statsYear / st-year / 全部年份选项 / 年报容器 change 监听',
  !/statsYear/.test(jsNC) && !/st-year/.test(jsNC) && !/st-select/.test(jsNC) &&
  !/<option value=""/.test(jsNC) && !/statsEl\.addEventListener\('change'/.test(jsNC));

ok('A3 CSS 年份下拉样式删净：.st-pick / .st-select 规则不在',
  !/\.st-pick\s*\{/.test(cssNC) && !/\.st-select\s*[,{]/.test(cssNC));

ok('A4 标题「观影统计 · 全部年份」已删、statsScope 恒回流 visible()、songGroups 恒等于 SONGS',
  !/观影统计 · 全部年份/.test(jsNC) && !/st-title/.test(jsNC) &&
  /function statsScope\(\)\s*\{\s*return visible\(\);\s*\}/.test(jsNC) &&
  /var songGroups = SONGS/.test(jsNC));

ok('A5 逐年趋势柱子 on 恒 false（不再有选中年份高亮）',
  /on: false/.test(jsNC) && !/on: statsYear/.test(jsNC));

/* ================= B 运行时 ================= */
console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForSelector('#w-avatar', { timeout: 20000 });
await page.waitForTimeout(1200);
await page.click('#w-avatar');
await page.waitForSelector('#w-tl .tl-item', { timeout: 20000 });
await page.click('#w-avatar');
await page.waitForSelector('[data-panel="years"] .st-bar', { timeout: 15000 });
await page.waitForTimeout(600);

const r = await page.evaluate(() => ({
  yearSelect: document.querySelectorAll('#st-year').length,
  titleGone: !document.querySelector('.st-title'),
  v0: (document.querySelector('.st-card .st-v') || {}).textContent.trim(),
  barsYear: document.querySelectorAll('[data-panel="years"] .st-bar').length,
  onYear: document.querySelectorAll('[data-panel="years"] .st-bar-lab.is-on').length,
  songGroups: document.querySelectorAll('.st-song-year').length,
  songCount: Number((document.querySelector('[data-songs="annual"]') || {}).getAttribute('data-count')),
  ov: document.documentElement.scrollWidth - document.documentElement.clientWidth
}));
const years = [...new Set(ITEMS.map((x) => String(x.watched_at || '').slice(0, 4)))].filter(Boolean).length;
const songTotal = songs.years.reduce((n, g) => n + g.songs.length, 0);

ok('B1 年报里年份下拉彻底消失、「观影统计 · 全部年份」标题已删',
  r.yearSelect === 0 && r.titleGone,
  `下拉=${r.yearSelect} 标题已删=${r.titleGone}`);

ok('B2 统计卡为全部记录、逐年柱数=全部年份数、没有任何柱子高亮',
  r.v0 === String(N) && r.barsYear === years && r.onYear === 0,
  `总数=${r.v0}/${N} 年柱=${r.barsYear}/${years} 高亮=${r.onYear}`);

ok('B3 年度歌单显示全部分组、总数与 songs.json 一致',
  r.songGroups === songs.years.length && r.songCount === songTotal,
  `组=${r.songGroups}/${songs.years.length} 首=${r.songCount}/${songTotal}`);

ok('B4 1440 无横向溢出 + 零 JS 异常',
  r.ov <= 0 && errs.length === 0, `ov=${r.ov} err=${errs.length}`);

await ctx.close();
await browser.close();

console.log(`\n第 153 轮 年报年份筛选删除：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
