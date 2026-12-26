import { V } from '../tools/versions.mjs';
/* verify197.mjs — 第 197 轮：回退 B9 + 添加记录按钮限定时间轴
   契约：
     ① B9 已回退：app.js 无 fromCard / vt-shared，style.css 无 vt-shared 规则；
     ② 网格视图 #w-fab 隐藏（display:none），时间轴可见 56×56，年报也隐藏；
     ③ CSS 有 .w-fab[hidden] 兜底（防 .w-fab 自带 display 盖掉 UA 样式）；
     ④ 时间轴下点 fab 仍能打开弹窗；零 JS 异常。
   用法：node tests/index/verify197.mjs */
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LOCAL = 'http://127.0.0.1:8895/';
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x))); };

const js = fs.readFileSync(ROOT + 'docs/app.js', 'utf8');
const css = fs.readFileSync(ROOT + 'docs/style.css', 'utf8');
const wjs = fs.readFileSync(ROOT + 'docs/watch.js', 'utf8');
const wcss = fs.readFileSync(ROOT + 'docs/watch.css', 'utf8');
const html = fs.readFileSync(ROOT + 'docs/index.html', 'utf8');
const whtml = fs.readFileSync(ROOT + 'docs/watch.html', 'utf8');

ok('A1 版本 v188/v163 + watch v56/v47',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html) &&
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}`).test(whtml) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}`).test(whtml));
ok('A2 B9 已回退：无 fromCard / vt-shared',
  !/fromCard/.test(js) && !/vt-shared/.test(js) && !/vt-shared/.test(css) &&
  /Promise\.resolve\(t\.finished\)\.catch\(\(\) => \{\}\)\.then\(\(\) => \{ state\.vt = null; \}\);/.test(js),
  '理由：用户反馈共享元素效果不佳，第 197 轮整轮回退');
ok('A3 fab 显隐逻辑：paint 里 hidden = statsOn || layout !== timeline',
  /if \(fabEl\) fabEl\.hidden = statsOn \|\| layout !== 'timeline';/.test(wjs),
  '理由：用户要求只在时间轴视图显示添加记录按钮');
ok('A4 CSS 有 .w-fab[hidden]{display:none} 兜底',
  /\.w-fab\[hidden\] \{ display: none; \}/.test(wcss),
  '理由：.w-fab 自带 display:grid，会盖掉 UA 的 [hidden]');

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.route('**/data/watch.json*', (r) => r.continue());
await page.goto(LOCAL + 'watch.html?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForSelector('#w-grid .poster', { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(800);

const grid = await page.evaluate(() => {
  const f = document.getElementById('w-fab');
  const r = f.getBoundingClientRect();
  return { hidden: f.hidden, display: getComputedStyle(f).display, w: r.width, h: r.height };
});
ok('B1 网格视图下 fab 隐藏（hidden + display:none + 尺寸 0）',
  grid.hidden === true && grid.display === 'none' && grid.w === 0 && grid.h === 0, grid);

// 点史蒂夫头像 → 时间轴
await page.click('#w-view-btn');
await page.waitForTimeout(600);
const tl = await page.evaluate(() => {
  const f = document.getElementById('w-fab');
  const r = f.getBoundingClientRect();
  return { hidden: f.hidden, display: getComputedStyle(f).display, w: r.width, h: r.height };
});
ok('B2 时间轴视图下 fab 可见且 56×56',
  tl.hidden === false && tl.display !== 'none' && tl.w === 56 && tl.h === 56, tl);

// 时间轴下点 fab 能打开弹窗
await page.click('#w-fab');
await page.waitForTimeout(400);
const opened = await page.evaluate(() => document.getElementById('w-add').hasAttribute('open'));
ok('B3 时间轴下点 fab 能打开添加弹窗', opened === true);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// 年报视图下也隐藏
await page.click('#w-avatar').catch(() => {});
await page.waitForTimeout(800);
const stats = await page.evaluate(() => {
  const f = document.getElementById('w-fab');
  return { hidden: f.hidden, display: getComputedStyle(f).display };
});
ok('B4 年报视图下 fab 也隐藏', stats.hidden === true && stats.display === 'none', stats);

ok('B5 全程零 JS 异常', errs.length === 0, errs.slice(0, 3));

console.log(`\n第 197 轮 回退B9+fab限定：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
