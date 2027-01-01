/* 第 332 轮验证：汇总页点阵 / 时间轴分界线落画面正中，两区内容各自居中
 *   A 静态：两栏等宽 + gap 0、--rp-left-w 随视口等分、版本戳同步
 *   B 运行时 1440 / 1920：竖线 = vw/2；点阵与扇形中心 = 左半区中心；
 *      时间轴中心 = 右半区中心；扇形与时间轴不越界；零溢出、零异常
 *   C 运行时 390：单列回退、零溢出、零异常
 * 用法：node tests/index/verify332.mjs（需本地 8895 静态服务）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { V, checkRefs } from '../tools/versions.mjs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};
const idx = fs.readFileSync('docs/index.html', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 两栏等宽、gap 归零，分界线即右栏 border-left 落在画面正中',
  /#view-replay\.active\s*\{[^}]*--rp-left-w:\s*calc\(\(100vw - 74px\) \/ 2\)/.test(rcss) &&
  /#view-replay \.rp-cols\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 1fr\);\s*gap:\s*0;/.test(rcss) &&
  /#view-replay \.rp-cols > \.rp-block\s*\{[^}]*padding-left:\s*32px;\s*padding-right:\s*32px;/.test(rcss) &&
  /#view-replay \.rp-stack\s*\{[^}]*padding:\s*150px 24px 0;/.test(rcss));
ok('A2 版本戳与 replay.css 同步', checkRefs(idx).ok, `replay.css?v=${V('replay.css')}`);

console.log('== B 运行时（桌面等分）==');
const BASE = process.env.REPLAY_BASE || 'http://127.0.0.1:8895';
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 1920]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(BASE + '/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => !!window.__LAZY__, null, { timeout: 60000 });
  await p.waitForTimeout(1200);
  await p.click('#steve-replay');
  await p.waitForSelector('#view-replay.active #rp-fan img', { timeout: 30000 });
  await p.waitForTimeout(600);
  const r = await p.evaluate(() => {
    const box = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, r: b.right, cx: (b.left + b.right) / 2, top: b.top, bottom: b.bottom }; };
    const cols = box('.rp-cols'), stack = box('.rp-stack'), blk = box('.rp-cols > .rp-block');
    const hx = box('#hx-root'), tl = box('#rp-sec-timeline .timeline');
    const fboxes = [...document.querySelectorAll('#rp-fan img')].map((e) => e.getBoundingClientRect());
    const fan = { l: Math.min(...fboxes.map((b) => b.left)), r: Math.max(...fboxes.map((b) => b.right)) };
    fan.cx = (fan.l + fan.r) / 2;
    const half = cols.r - cols.l;
    return {
      vw: window.innerWidth,
      mid: cols.l + half / 2,
      leftCx: cols.l + half / 4,
      rightCx: cols.l + half * 0.75,
      split: blk.l,
      borderW: getComputedStyle(document.querySelector('.rp-cols > .rp-block')).borderLeftWidth,
      stack, blk, hx, tl, fan,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  const d = (a, b) => Math.abs(a - b);
  ok(`B1 ${w}px 分隔线精确落在画面正中`,
    d(r.split, r.vw / 2) <= 1 && d(r.split, r.mid) <= 1 && r.borderW === '1px',
    { split: +r.split.toFixed(1), vwMid: r.vw / 2, borderW: r.borderW });
  ok(`B2 ${w}px 点阵与扇形在左半区居中且扇形不越界`,
    d(r.hx.cx, r.leftCx) <= 1 && d(r.fan.cx, r.leftCx) <= 2 &&
    r.fan.l >= r.stack.l && r.fan.r <= r.split && r.hx.l >= r.stack.l && r.hx.r <= r.split,
    { hxCx: +r.hx.cx.toFixed(1), fanCx: +r.fan.cx.toFixed(1), leftCx: +r.leftCx.toFixed(1),
      fan: [+r.fan.l.toFixed(1), +r.fan.r.toFixed(1)], split: +r.split.toFixed(1) });
  ok(`B3 ${w}px 时间轴在右半区居中且不越界、零溢出`,
    d(r.tl.cx, r.rightCx) <= 2 && r.tl.l >= r.split && r.tl.r <= r.blk.r && r.overflow === 0,
    { tlCx: +r.tl.cx.toFixed(1), rightCx: +r.rightCx.toFixed(1),
      tl: [+r.tl.l.toFixed(1), +r.tl.r.toFixed(1)], overflow: r.overflow });
  await ctx.close();
}

console.log('== C 运行时 390 ==');
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(BASE + '/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => !!window.__LAZY__, null, { timeout: 60000 });
  await p.waitForTimeout(1200);
  await p.click('#steve-replay');
  await p.waitForSelector('#view-replay.active #hx-root', { timeout: 30000 });
  await p.waitForTimeout(400);
  const r = await p.evaluate(() => ({
    cols: getComputedStyle(document.querySelector('.rp-cols')).gridTemplateColumns,
    fanDisplay: getComputedStyle(document.getElementById('rp-fan')).display,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  ok('C 390 单列回退、扇形隐藏、零溢出',
    r.cols.split(' ').length === 1 && r.fanDisplay === 'none' && r.overflow === 0, r);
  await ctx.close();
}
ok('D 全程零页面异常', errs.length === 0, errs.slice(0, 3));
console.log(`\n== ${pass} PASS / ${fail} FAIL ==`);
await browser.close();
process.exit(fail ? 1 : 0);
