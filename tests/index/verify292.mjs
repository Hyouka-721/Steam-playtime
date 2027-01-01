import { V } from '../tools/versions.mjs';
import { clickDay } from '../tools/heatmap-day.mjs';
/*
 * 第 292 轮验证：删除汇总界面两个滚动条外观 + 缩小明细与点阵间距
 * 用法：node tests/index/verify292.mjs（需本地服务 8895）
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
ok('A1 版本串 app 209 / style 224 / replay 33',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 两个滚动条外观隐藏但保留滚动',
  /#view-replay \.hx-day-list,\s*#view-replay #rp-sec-timeline \{\s*scrollbar-width: none;\s*-ms-overflow-style: none;\s*\}/.test(rcssNoCmt) &&
  /#view-replay \.hx-day-list::-webkit-scrollbar,\s*#view-replay #rp-sec-timeline::-webkit-scrollbar \{\s*display: none;\s*\}/.test(rcssNoCmt));
/* 第 293/296/297/298 轮改判：hxDayFit 按点阵区高度计算；日期头删除后 padding 归零，仅留 margin-top 16px */
ok('A3 明细与点阵间距 16px，hxDayFit 按点阵区计算（第 298 轮）',
  /\.rp-root \.hx-day \{[^}]*padding: 0;[^}]*margin-top: 16px;/.test(rcssNoCmt) &&
  /stack\.clientHeight - others - 8/.test(app));

console.log('== B 运行时 1440×900（2026-11-19 有 3 款游戏）==');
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
await clickDay(p, '2026-11-19');
await p.waitForTimeout(400);
const r = await p.evaluate(() => {
  const l = document.querySelector('.hx-day-list'), tl = document.getElementById('rp-sec-timeline');
  const d = document.getElementById('hx-day'), s = document.querySelector('.rp-stack');
  const ls = getComputedStyle(l), ts = getComputedStyle(tl), ds = getComputedStyle(d);
  return {
    rows: d.querySelectorAll('.hx-row').length,
    listScrollbar: ls.scrollbarWidth,
    listWebkit: getComputedStyle(l, '::-webkit-scrollbar').display,
    listScrollable: l.scrollHeight > l.clientHeight,
    timelineScrollbar: ts.scrollbarWidth,
    timelineWebkit: getComputedStyle(tl, '::-webkit-scrollbar').display,
    timelineScrollable: tl.scrollHeight > tl.clientHeight,
    dayMarginTop: ds.marginTop, dayPaddingTop: ds.paddingTop,
    dataDisplay: getComputedStyle(document.querySelector('#rp-sec-data')).display,
    footerTop: Math.round(document.querySelector('.site-footer').getBoundingClientRect().top),
    stackOverflow: s.scrollHeight - s.clientHeight,
    docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 滚动条均已隐藏、游戏列表仍可滚动（页面自然滚动）',
  r.listScrollbar === 'none' && r.listWebkit === 'none' && r.listScrollable &&
  r.timelineScrollbar === 'none' && r.timelineWebkit === 'none' &&
  r.stackOverflow === 0 && r.docOverflowX === 0, r);
/* 第 296/297/298 轮改判：日期头删除后明细 padding 0，margin-top 16px */
ok('B2 明细与点阵间距 16px 且数据卡让位隐藏（第 298 轮）',
  r.rows === 3 && r.dayMarginTop === '16px' && r.dayPaddingTop === '0px' &&
  r.dataDisplay === 'none', r);
const after = await pos();
await p.evaluate(() => { document.querySelector('.hx-day-list').scrollTop = 999; });
await p.waitForTimeout(120);
const end = await pos();
ok('B3 标题/点阵/时间轴位置不变且游戏列表仍可滚动',
  JSON.stringify(before) === JSON.stringify(after) && JSON.stringify(before) === JSON.stringify(end) &&
  await p.evaluate(() => document.querySelector('.hx-day-list').scrollTop > 0),
  { before, after, end });
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
