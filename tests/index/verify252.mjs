import { V } from '../tools/versions.mjs';
/*
 * 第 252 轮验证：「玩了什么」改为汇总容器 + 迁移点阵图/时间轴/数据 + 删除成就栏目
 * 用法：node tests/index/verify252.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const reqPW = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = reqPW('playwright');

const ROOT = process.cwd();
const rd = (p) => fs.readFileSync(ROOT + '/' + p, 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x))); };

console.log('== A 静态 ==');
const html = rd('docs/index.html');
const app = rd('docs/app.js');
const css = rd('docs/replay.css');
const style = rd('docs/style.css');

ok('A1 成就栏目已删（卡片+视图+tabs），成就数据/文件保留',
  !/id="card-ach"/.test(html) && !/id="view-ach"/.test(html) && !/data-view="ach"/.test(html) &&
  fs.existsSync(ROOT + '/docs/data/achievements.json') && fs.existsSync(ROOT + '/docs/img/ach') &&
  /ensureAchDetail\(\)/.test(app) && /gd-ach/.test(app));
ok('A2 顶层只剩 lifetime / replay 两个视图，四张卡',
  (html.match(/class="view/g) || []).length === 2 &&
  (html.match(/class="card card-nav/g) || []).length === 4 &&
  /grid-template-columns: 1\.5fr 1fr 1fr 1fr/.test(style));
ok('A3 玩了什么已清空月度内容、改为三块汇总',
  /id="rp-sec-heatmap"/.test(html) && /id="rp-sec-timeline"/.test(html) && /id="rp-sec-data"/.test(html) &&
  !/id="rp-back"/.test(html) && !/rp-month/.test(html) && !/rp-bar-slot/.test(html) &&
  !/function renderReplay/.test(app) && !/rpMonth/.test(app));
ok('A4 版本串与数据文件',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html) &&
  /\.rp-summary-head/.test(css) && /\.rp-block/.test(css));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1100);

ok('B1 首页四张卡、两个视图、零溢出', await p.evaluate(() =>
  document.querySelectorAll('.card-nav').length === 4 &&
  document.querySelectorAll('.view').length === 2 &&
  document.documentElement.scrollWidth === document.documentElement.clientWidth));

await p.click('#steve-replay');
await p.waitForTimeout(1000);
const rp = await p.evaluate(() => ({
  hash: location.hash,
  title: document.querySelector('.rp-title')?.textContent,
  blocks: [...document.querySelectorAll('.rp-block')].map((x) => x.id),
  hxCells: document.querySelectorAll('#hx-grid .hx-c').length,
  hxSum: document.querySelector('#hx-sum')?.textContent,
  timeline: document.querySelectorAll('#timeline > *').length,
  report: document.querySelectorAll('#report .rp-cell').length,
  health: document.querySelectorAll('#health > *').length,
  csvBtns: document.querySelectorAll('.export-actions button').length,
  pie: !!document.querySelector('#game-share svg'),
  steveLabel: document.getElementById('steve-replay')?.getAttribute('aria-label'),
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
}));
ok('B2 汇总页三块齐全：点阵图/时间轴/数据报告',
  rp.hash === '#/replay' && rp.title === '玩了什么' && rp.blocks.length === 3 &&
  rp.hxCells > 300 && rp.timeline > 50 && rp.report === 4 && rp.health === 6 && rp.csvBtns === 2 && rp.pie && rp.overflowX === 0, rp);
ok('B3 史蒂夫语义同步为汇总展示', rp.steveLabel === '返回游戏时长', { steveLabel: rp.steveLabel });

// 卡片跳转区块（长距离 smooth 滚动需等停稳；数据区在页面底部，能滚到的最顶部受文档长度限制）
for (const [card, sec, limit] of [['#card-recent', 'rp-sec-heatmap', 40], ['#card-games', 'rp-sec-timeline', 40], ['#card-data', 'rp-sec-data', 900]]) {
  await p.click(card);
  await p.waitForTimeout(1600);
  const r = await p.evaluate((s) => ({ hash: location.hash, top: Math.round(document.getElementById(s).getBoundingClientRect().top) }), sec);
  ok('B4 卡片 ' + card + ' 跳到 ' + sec, r.hash === '#/replay' && r.top >= -5 && r.top < limit, r);
}
// 底部 tabs 仅窄屏可见，切到手机视口验证
await p.setViewportSize({ width: 390, height: 844 });
await p.waitForTimeout(200);
await p.click('#mtabs button[data-rp="heatmap"]');
await p.waitForTimeout(1200);
ok('B5 底部 tabs 跳转点阵区块', await p.evaluate(() =>
  Math.abs(document.getElementById('rp-sec-heatmap').getBoundingClientRect().top) < 40 &&
  document.documentElement.scrollWidth <= document.documentElement.clientWidth));
await p.setViewportSize({ width: 1440, height: 900 });
await p.waitForTimeout(200);

// 史蒂夫返回 + 旧深链兼容
await p.click('#steve-replay'); await p.waitForTimeout(400);
ok('B6 史蒂夫返回游戏时长', await p.evaluate(() => location.hash) === '#/lifetime');
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now() + '#/recent', { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(900);
ok('B7 旧深链 #/recent 平滑落到汇总页点阵区块', await p.evaluate(() =>
  location.hash === '#/replay' && document.querySelector('.view.active')?.id === 'view-replay' && document.querySelectorAll('#hx-grid .hx-c').length > 300));

// 单游戏抽屉的成就展示仍正常（仅删栏目，未删数据/文件）
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(900);
await p.click('.rank-item');
await p.waitForFunction(() => document.querySelectorAll('#gd-ach > *').length > 0, { timeout: 20000 }).catch(() => {});
const ach = await p.evaluate(() => ({ count: document.querySelectorAll('#gd-ach > *').length, text: document.getElementById('gd-ach')?.textContent?.trim().slice(0, 30) }));
ok('B8 档案抽屉成就仍正常展示', ach.count > 0 && ach.text.length > 0, ach);
ok('B9 零 JS 异常', errs.length === 0, { errs: errs.slice(0, 3) });

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
