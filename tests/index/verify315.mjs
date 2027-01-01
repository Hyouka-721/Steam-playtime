import { V } from '../tools/versions.mjs';
import { ensureReplay, measureSplit, splitOk } from '../tools/replay-geometry.mjs';
/*
 * 第 315 轮验证：汇总页点阵 + 时间轴整体下移；氛围圆点进一步减淡
 *   A 静态：标题区下留白 24px（原 4px）；圆点 6px、默认 .22、激活 .5、光环 2px、hover .75
 *   B 运行时 1440：两列顶部相对标题区下移 24px，扇形封面底缘与两列之间留出 >=10px；
 *                  圆点各状态实际尺寸/透明度；390 冒烟
 * 用法：node tests/index/verify315.mjs（需本地服务 8895）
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
const rcss = fs.readFileSync('docs/replay.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rain = fs.readFileSync('docs/rain.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 桌面汇总页已删标题、扇形在点阵区域内居中且时间轴上移与扇形顶端对齐',
  !/<h2 class="rp-title">玩了什么<\/h2>/.test(html) &&
  /#view-replay\.active\s*\{\s*--rp-left-w:\s*calc\(\(100vw - 74px\) \/ 2\);/.test(rcss) &&
  /#view-replay \.rp-cols\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 1fr\);\s*gap:\s*0;/.test(rcss) &&
  /#view-replay \.rp-stack\s*\{[^}]*padding:\s*150px 24px 0;/.test(rcss));
ok('A2 氛围圆点进一步减淡：6px / 默认 .22 / 流星与雨滴 .5 / 光环 2px / hover .75',
  /\.ambience-dot::before \{[^}]*width: 6px;[^}]*height: 6px;[^}]*opacity: \.22;/.test(rain) &&
  /\.ambience-switch\[data-mode="meteor"\] \.ambience-dot::before \{[^}]*opacity: \.5;[^}]*box-shadow: 0 0 0 2px var\(--tint-1\);/.test(rain) &&
  /\.ambience-switch\[data-mode="rain"\] \.ambience-dot::before \{[^}]*opacity: \.5;[^}]*box-shadow: 0 0 0 2px var\(--tint-1\);/.test(rain) &&
  /\.ambience-dot:hover::before \{ opacity: \.75; transform: scale\(1\.12\); \}/.test(rain) &&
  !/width: 8px;[^}]*opacity: \.38/.test(rain) && !/opacity: \.9;/.test(rain));
ok('A3 版本串（replay.css / rain.css / watch）已同步（第 324 轮门户页已删）',
  new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) &&
  new RegExp(String.raw`rain\.css\?v=${V('rain.css')}`).test(html) &&
  new RegExp(String.raw`rain\.css\?v=${V('rain.css')}`).test(fs.readFileSync('docs/watch.html', 'utf8')));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1000);

  const dotState = async () => p.evaluate(() => {
    const btn = document.querySelector('.site-footer .ambience-dot');
    const ps = getComputedStyle(btn, '::before');
    const r = btn.getBoundingClientRect();
    return {
      mode: document.querySelector('.site-footer .ambience-switch').dataset.mode,
      w: ps.width, h: ps.height, op: ps.opacity, bg: ps.backgroundColor,
      shadow: ps.boxShadow, btnW: Math.round(r.width), btnH: Math.round(r.height),
      transform: ps.transform
    };
  });
  const d0 = await dotState();
  await p.click('.site-footer .ambience-dot'); await p.waitForTimeout(240);
  const d1 = await dotState();
  await p.click('.site-footer .ambience-dot'); await p.waitForTimeout(240);
  const d2 = await dotState();
  await p.click('.site-footer .ambience-dot'); await p.waitForTimeout(240);
  await p.hover('.site-footer .ambience-dot'); await p.waitForTimeout(240);
  const dh = await dotState();
  ok('B0 氛围圆点各态实测：默认 6px/.22，流星与雨滴 6px/.5 + 2px 淡光环，hover .75，点击区仍 18px',
    d0.mode === 'off' && d0.w === '6px' && d0.h === '6px' && +d0.op <= 0.23 &&
    d1.mode === 'meteor' && d1.w === '6px' && Math.abs(parseFloat(d1.op) - 0.5) < 0.03 &&
    /2px/.test(d1.shadow) && !/3px/.test(d1.shadow) &&
    d2.mode === 'rain' && d2.w === '6px' && Math.abs(parseFloat(d2.op) - 0.5) < 0.03 &&
    /2px/.test(d2.shadow) &&
    Math.abs(parseFloat(dh.op) - 0.75) < 0.04 && dh.btnW === 18 && dh.btnH === 18,
    { off: d0, meteor: d1, rain: d2, hover: dh });

  await p.mouse.move(720, 600);
  await p.click('#steve-replay');
  await p.waitForFunction(() => document.querySelector('.view.active')?.id === 'view-replay', { timeout: 15000 });
  await p.waitForFunction(() => [...document.querySelectorAll('#rp-fan img')].every((i) => i.complete && i.naturalWidth > 0), { timeout: 12000 }).catch(() => {});
  await p.waitForTimeout(500);
  const geo = await p.evaluate(() => {
    const rect = (s) => document.querySelector(s).getBoundingClientRect();
    const head = rect('.rp-summary-head');
    const heat = rect('#rp-sec-heatmap');
    const tl = rect('#rp-sec-timeline');
    const fanImgs = [...document.querySelectorAll('#rp-fan img')].map((i) => i.getBoundingClientRect());
    const fanTop = Math.min(...fanImgs.map((b) => b.top));
    const fanBottom = Math.max(...fanImgs.map((b) => b.bottom));
    const fanLeft = Math.min(...fanImgs.map((b) => b.left));
    return {
      headBottom: +head.bottom.toFixed(1),
      heatTop: +heat.top.toFixed(1), tlTop: +tl.top.toFixed(1),
      fanTop: +fanTop.toFixed(1), fanBottom: +fanBottom.toFixed(1), fanLeft: +fanLeft.toFixed(1),
      tlToFanTop: +(tl.top - fanTop).toFixed(1),
      gapFanCols: +(heat.top - fanBottom).toFixed(1),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  await ensureReplay(p);
  const sg = await measureSplit(p);
  ok('B1 汇总页正中分界、两半区各自居中（第332轮契约，替代旧 820px 几何）',
    splitOk(sg), sg);
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1000);
  const m = await p.evaluate(() => {
    const btn = document.querySelector('.site-footer .ambience-dot');
    const ps = getComputedStyle(btn, '::before');
    return {
      w: ps.width, h: ps.height, op: ps.opacity,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('B2 390px 圆点同样 6px/.22 且零横向溢出',
    m.w === '6px' && m.h === '6px' && +m.op <= 0.23 && m.overflowX === 0, m);
  await ctx.close();
}
ok('C 全程零页面异常', errs.length === 0, errs.slice(0, 3));
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
