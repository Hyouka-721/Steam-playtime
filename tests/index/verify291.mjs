import { V } from '../tools/versions.mjs';
/*
 * 第 291 轮验证：「玩了什么」与下方曲线整体上移 12px，其余界面不动
 * 用法：node tests/index/verify291.mjs（需本地服务 8895）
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
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 224 / replay 32',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 桌面端标题区整体上移 12px（transform 不改布局高度）',
  /#view-replay \.rp-summary-titles \{ transform: translateY\(-12px\); \}/.test(rcssNoCmt));
ok('A3 行楷、渐变光影与下方曲线原样保留',
  /\.rp-title \{[^}]*font-size: clamp\(48px, 5vw, 68px\);/.test(rcssNoCmt) &&
  /font-family: "STXingkai", "华文行楷"/.test(rcssNoCmt) &&
  /background: linear-gradient\(105deg, #2a1a10 0%, #6b3a18 45%, var\(--accent\) 100%\);/.test(rcssNoCmt) &&
  /\.rp-title::after \{[^}]*bottom: -5px;[^}]*stroke='%23d9762f'/.test(rcssNoCmt));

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
const r = await p.evaluate(() => {
  const box = (s) => {
    const b = document.querySelector(s).getBoundingClientRect();
    return { y: Math.round(b.y), bottom: Math.round(b.bottom), h: Math.round(b.height) };
  };
  const t = document.querySelector('.rp-title'), u = getComputedStyle(t, '::after');
  return {
    header: box('.site-header'), kicker: document.querySelector('.rp-kicker') ? box('.rp-kicker') : null,
    title: box('.rp-title'), titleText: document.querySelector('.rp-title').textContent.trim(), fan: box('.rp-fan'),
    heatmap: box('#rp-sec-heatmap'), data: box('#rp-sec-data'), timeline: box('#rp-sec-timeline'),
    curveBottom: u.bottom, curveH: u.height,
    titlesTransform: getComputedStyle(document.querySelector('.rp-summary-titles')).transform,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 第311轮后只保留手写体「玩了什么」：无眉标、曲线上移 -12px、无横向溢出',
  r.titlesTransform === 'matrix(1, 0, 0, 1, 0, -12)' &&
  r.kicker === null && r.titleText === '玩了什么' && r.title.h >= 60 &&
  r.fan.y > r.header.bottom && r.overflowX === 0, r);

// 临时移除 transform 对比，确认点阵/数据卡/时间轴布局位置完全未受影响
const unaffected = await p.evaluate(() => {
  const box = (s) => Math.round(document.querySelector(s).getBoundingClientRect().y);
  const titles = document.querySelector('.rp-summary-titles');
  const before = { heatmap: box('#rp-sec-heatmap'), data: box('#rp-sec-data'), timeline: box('#rp-sec-timeline'), title: box('.rp-title') };
  titles.style.transform = 'none';
  const after = { heatmap: box('#rp-sec-heatmap'), data: box('#rp-sec-data'), timeline: box('#rp-sec-timeline'), title: box('.rp-title') };
  titles.style.transform = '';
  return { before, after };
});
ok('B2 仅标题上移 12px，点阵/数据卡/时间轴布局位置不变',
  unaffected.before.title === unaffected.after.title - 12 &&
  unaffected.before.heatmap === unaffected.after.heatmap &&
  unaffected.before.data === unaffected.after.data &&
  unaffected.before.timeline === unaffected.after.timeline, unaffected);
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
