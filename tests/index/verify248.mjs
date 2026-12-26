import { V } from '../tools/versions.mjs';
/*
 * 第 248 轮验证：史蒂夫头像 → 「玩了什么」月度回顾（Steam Replay 版式）
 *  - 静态：史蒂夫入口语义、氛围开关已解绑、replay.css/view-replay 存在、版本串
 *  - 运行时：点头像/键盘/深链进入、月度统计与数据一致、Top3/柱状图/成就、
 *            箭头翻月、史蒂夫双向切换、氛围开关不受影响、零溢出零异常
 * 用法：node tests/index/verify248.mjs（需本地服务 8895）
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
const amb = rd('docs/ambience.js');
const css = rd('docs/replay.css');
const sw = rd('docs/sw.js');

ok('A1 史蒂夫头像语义为月度回顾入口', /id="steve-replay" role="button" tabindex="0"\s+aria-label="打开玩了什么/.test(html));
ok('A2 ambience.js 已解绑头像、回归页脚单控', !/ambience-avatar/.test(amb) && !/ORDER = \[/.test(amb) && /getElementById\('ambience-seg'\)/.test(amb));
ok('A3 视图容器与独立样式存在', /id="view-replay"/.test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html) && css.includes('.rp-toolbar') && css.includes('.rp-tops'));
ok('A4 版本串与 SW 预热正确', new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`src="ambience\.js\?v=${V('ambience.js')}"`).test(html) && /font\|style\|replay\|app\|fx/.test(sw));
ok('A5 applyHash 支持 #/replay 深链', /'data', 'replay'/.test(app) && /if \(v === 'replay'\)/.test(app));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1100);
const snap = () => p.evaluate(() => ({
  hash: location.hash,
  title: document.querySelector('.rp-title')?.textContent,
  stats: [...document.querySelectorAll('.rp-stat-num')].map((x) => x.textContent),
  tops: [...document.querySelectorAll('.rp-top-name')].map((x) => x.textContent),
  bars: document.querySelectorAll('.rp-bar-slot').length,
  achs: document.querySelectorAll('.rp-ach').length,
  nav: document.querySelector('.rp-nav-label')?.textContent,
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
}));

// 点头像进入
await p.click('#steve-replay');
await p.waitForTimeout(2200);
const r = await snap();
ok('B1 点头像打开 #/replay、默认最新月', r.hash === '#/replay' && r.title === '2026 年 12 月', { hash: r.hash, title: r.title });
ok('B2 月度统计与当日数据一致（12月 51.5h / 22天 / 7款 / 35成就）',
  r.stats[0] === '51.5小时' && r.stats[1] === '22天' && r.stats[2] === '7款' && r.stats[3] === '35项', r.stats);
ok('B3 Top3 / 柱状图 / 成就网格齐全', r.tops.length === 3 && r.bars === 23 && r.achs === 35, { tops: r.tops, bars: r.bars, achs: r.achs });
ok('B4 三列并排、零溢出', await p.evaluate(() => getComputedStyle(document.querySelector('.rp-tops')).gridTemplateColumns.split(' ').length === 3) && r.overflowX === 0);

// 月份切换（第 249 轮起为左右箭头）
await p.click('#rp-prev');
await p.waitForTimeout(500);
const r2 = await snap();
ok('B5 上一月箭头切 11 月数据随之更新', r2.title === '2026 年 11 月' && r2.stats[0] === '72.7小时' && r2.achs === 43, { title: r2.title, stats: r2.stats, achs: r2.achs });

// 氛围开关不受影响
const ambBefore = await p.evaluate(() => localStorage.getItem('ambience.mode'));
await p.click('#ambience-seg button[data-amb="rain"]');
await p.waitForTimeout(250);
const ambAfter = await p.evaluate(() => localStorage.getItem('ambience.mode'));
ok('B6 氛围开关回归页脚单控且正常', ambAfter === 'rain' && ambAfter !== ambBefore, { before: ambBefore, after: ambAfter });

// 史蒂夫双向切换 + 键盘进入 + 深链
await p.click('#steve-replay');
await p.waitForTimeout(500);
ok('B7 史蒂夫头像从玩了什么返回游戏时长', await p.evaluate(() => location.hash) === '#/lifetime');
await p.focus('#steve-replay');
await p.keyboard.press('Enter');
await p.waitForTimeout(500);
ok('B8 键盘 Enter 可打开', await p.evaluate(() => location.hash) === '#/replay');
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now() + '#/replay', { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1200);
ok('B9 #/replay 深链直达、零异常', await p.evaluate(() => !!document.querySelector('.rp-title')) && errs.length === 0, { errs: errs.slice(0, 3) });

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
