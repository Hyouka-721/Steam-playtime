import { V } from '../tools/versions.mjs';
import { clickDay } from '../tools/heatmap-day.mjs';
/*
 * 第 290 轮验证：当日明细超过两款游戏时只在游戏列表内滚动，其他界面固定不动
 * 用法：node tests/index/verify290.mjs（需本地服务 8895）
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
const app = fs.readFileSync('docs/app.js', 'utf8');
const rp = fs.readFileSync('docs/replay.js', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 224 / replay 31',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 hxDayFit 按左列剩余空间限制明细高度（含 resize 重算）',
  /function hxDayFit\(\)/.test(rp) &&
  /observeCapsules\(box\);\s*hxDayFit\(\);/.test(rp) &&
  /hxDayFit\(\);/.test(rp));
/* 第 296 轮改判：日期头已删除，列表直接紧接点阵 */
ok('A3 页面自然滚动、仅游戏列表内部滚动',
  /#view-replay \.rp-stack \{[^}]*overflow: visible;/.test(rcssNoCmt) &&
  /\.rp-root \.hx-day \{[^}]*display: flex;[^}]*flex-direction: column;/.test(rcssNoCmt) &&
  !/\.rp-root \.hx-day-head/.test(rcssNoCmt) &&
  /\.rp-root \.hx-day-list \{[^}]*overflow-y: auto;/.test(rcssNoCmt));

console.log('== B 运行时 1440×900（2026-10-17 有 3 款游戏）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.addStyleTag({ content: '.rp-stack::-webkit-scrollbar{width:10px} .hx-day-list::-webkit-scrollbar{width:6px}' });
await p.waitForTimeout(1100);
await p.click('#steve-replay');
await p.waitForTimeout(650);
const pos = () => p.evaluate(() => {
  const y = (sel) => Math.round(document.querySelector(sel).getBoundingClientRect().y);
  return {
    head: y('.rp-summary-head'), heatmap: y('#rp-sec-heatmap'),
    data: y('#rp-sec-data'), timeline: y('#rp-sec-timeline'),
    dataBottom: Math.round(document.querySelector('#rp-sec-data').getBoundingClientRect().bottom),
    footerTop: Math.round(document.querySelector('.site-footer').getBoundingClientRect().top),
    scrollY: window.scrollY
  };
});
const before = await pos();
await clickDay(p, '2026-10-17');
await p.waitForTimeout(400);
const after = await pos();
const r = await p.evaluate(() => {
  const s = document.querySelector('.rp-stack'), d = document.getElementById('hx-day');
  const l = d.querySelector('.hx-day-list'), root = document.getElementById('hx-root');
  return {
    rows: d.querySelectorAll('.hx-row').length,
    dayH: Math.round(d.getBoundingClientRect().height),
    dayMaxH: d.style.maxHeight,
    stackOverflowY: getComputedStyle(s).overflowY,
    stackOverflow: s.scrollHeight - s.clientHeight,
    listOverflowY: getComputedStyle(l).overflowY,
    listScroll: l.scrollHeight - l.clientHeight,
    listClientH: l.clientHeight,
    rootOverflowX: root.scrollWidth - root.clientWidth,
    docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 3 款游戏展开：仅游戏列表内部出现滚动（页面自然滚动）',
  r.rows === 3 && r.stackOverflowY === 'visible' && r.stackOverflow === 0 &&
  r.listOverflowY === 'auto' && r.listScroll > 0 && r.rootOverflowX === 0 &&
  r.docOverflowX === 0, r);
/* 第 290 轮判据：标题/点阵/时间轴位置完全不变；第 293 轮改为明细展开时数据卡让位隐藏
   （收起即恢复），无整页或左列滚动，明细底边不越过页脚顶边。 */
const fixedFields = (o) => ({ head: o.head, heatmap: o.heatmap, timeline: o.timeline, scrollY: o.scrollY });
ok('B2 标题/点阵/时间轴固定，数据卡让位隐藏（第 293 轮）',
  JSON.stringify(fixedFields(before)) === JSON.stringify(fixedFields(after)) &&
  await p.evaluate(() => getComputedStyle(document.querySelector('#rp-sec-data')).display === 'none' &&
    document.getElementById('hx-day').getBoundingClientRect().bottom <=
    document.querySelector('.site-footer').getBoundingClientRect().top), { before, after });

// 列表内部滚动到底，验证可滚动且其他界面仍不动
await p.evaluate(() => { document.querySelector('.hx-day-list').scrollTop = 999; });
await p.waitForTimeout(150);
const end = await pos();
ok('B3 列表滚动到底后其他界面仍固定',
  JSON.stringify(fixedFields(before)) === JSON.stringify(fixedFields(end)) &&
  await p.evaluate(() => document.querySelector('.hx-day-list').scrollTop > 0), { before, end });
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
