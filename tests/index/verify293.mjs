import { V } from '../tools/versions.mjs';
/*
 * 第 293 轮验证：拓宽游戏列表（至少完整容纳一行游戏，展开时数据卡让位隐藏）
 * 用法：node tests/index/verify293.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};

const html = fs.readFileSync('docs/index.html', 'utf8');
const app = fs.readFileSync('docs/app.js', 'utf8') + '\n' + fs.readFileSync('docs/replay.js', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 224 / replay 34',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
/* 第 294/296 轮改判：六栏数据卡退役，日期头与 × 一并删除 */
ok('A2 数据卡空壳自动隐藏、日期头样式清零（第 296 轮）',
  /#view-replay #rp-sec-data:has\(#health:empty\) \{ display: none; \}/.test(rcssNoCmt) &&
  !/\.rp-root \.hx-day-head/.test(rcssNoCmt));
ok('A3 hxDayFit 按点阵区高度计算可用空间、下限 120px',
  /const others = \(heat \? heat\.getBoundingClientRect\(\)\.height : boxH\) - boxH;/.test(app) &&
  /Math\.max\(120, avail\)/.test(app));

console.log('== B 运行时 1440×900 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1100);
await p.click('#steve-replay');
await p.waitForTimeout(650);
const pos = () => p.evaluate(() => {
  const y = (s) => Math.round(document.querySelector(s).getBoundingClientRect().y);
  return { head: y('.rp-summary-head'), heatmap: y('#rp-sec-heatmap'), timeline: y('#rp-sec-timeline'), scrollY: window.scrollY };
});
const before = await pos();
const snap = () => p.evaluate(() => {
  const d = document.getElementById('hx-day'), l = d.querySelector('.hx-day-list');
  const row = d.querySelector('.hx-row'), s = document.querySelector('.rp-stack');
  return {
    rows: d.querySelectorAll('.hx-row').length,
    rowH: row ? Math.round(row.getBoundingClientRect().height) : 0,
    listClientH: l.clientHeight, listScrollH: l.scrollHeight,
    dayBottom: Math.round(d.getBoundingClientRect().bottom),
    footerTop: Math.round(document.querySelector('.site-footer').getBoundingClientRect().top),
    dataDisplay: getComputedStyle(document.querySelector('#rp-sec-data')).display,
    bar: getComputedStyle(l).scrollbarWidth,
    stackOver: s.scrollHeight - s.clientHeight,
    docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});

// 1 款游戏：必须完整容纳一行
await p.locator('#hx-root .hx-c[data-date="2026-12-13"]').click();
await p.waitForTimeout(350);
const one = await snap();
ok('B1 单款游戏完整显示（列表可见高度 ≥ 一行高度）',
  one.rows === 1 && one.listClientH >= one.rowH && one.dataDisplay === 'none' &&
  one.bar === 'none' && one.stackOver === 0 && one.docOverflowX === 0 &&
  one.dayBottom <= one.footerTop, one);
ok('B2 标题/点阵/时间轴位置不变', JSON.stringify(before) === JSON.stringify(await pos()), { before });

// 3 款游戏：至少完整容纳 2 行，其余可滚且滚动条隐藏
await p.locator('#hx-root .hx-c[data-date="2026-11-19"]').click();
await p.waitForTimeout(350);
const three = await snap();
ok('B3 三款游戏时列表拓宽至至少 2 行且可滚、滚动条隐藏',
  three.rows === 3 && three.listClientH >= three.rowH * 2 &&
  three.listScrollH > three.listClientH && three.dataDisplay === 'none' &&
  three.bar === 'none' && three.stackOver === 0 && three.docOverflowX === 0 &&
  three.dayBottom <= three.footerTop, three);
await p.evaluate(() => { document.querySelector('.hx-day-list').scrollTop = 999; });
await p.waitForTimeout(120);
ok('B4 列表可滚到底且其他界面仍固定',
  await p.evaluate(() => document.querySelector('.hx-day-list').scrollTop > 0) &&
  JSON.stringify(before) === JSON.stringify(await pos()));

// 收起明细（第 294 轮数据卡已退役；第 296 轮 × 已删除，改再点同一格收起）
await p.locator('#hx-root .hx-c[data-date="2026-11-19"]').click();
await p.waitForTimeout(250);
ok('B5 收起明细后详情隐藏（第 296 轮）',
  await p.evaluate(() => document.getElementById('hx-day').hidden &&
    document.querySelectorAll('#health .h-item').length === 0));
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
