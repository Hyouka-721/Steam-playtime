import { V } from '../tools/versions.mjs';
/*
 * 第 287 轮验证：缩小点阵图中点的大小（hxFit 间距系数 0.30→0.55）
 * 用法：node tests/index/verify287.mjs（需本地服务 8895）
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

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 224 / replay 29',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
/* 第 288 轮改判：系数 0.55→0.75，点进一步缩小，区间放宽以兼容两轮 */
ok('A2 hxFit 间距系数 0.80 缩小格子边长、保留铺满与重算',
  /const denom = cols \+ 0\.7 \* spaces \+ 0\.80 \* \(total - 1\);/.test(app) &&
  /Math\.min\(24, W \/ denom\)/.test(app) &&
  /function renderHxDay\(\)[\s\S]*?hxFit\(c, s\)/.test(app));
ok('A3 第 285/286 轮样式与名称未回退',
  /\.rp-root \.hx-day \{[^}]*background: transparent !important;/.test(rcss) &&
  /\.rp-title \{[^}]*font-size: clamp\(48px, 5vw, 68px\);/.test(rcss) &&
  html.includes('巫师3：狂猎') && !html.includes('巫师3：狂猎 — 重制版'));

console.log('== B 运行时 1440×900 与 1080×600 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [1080, 600]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.addStyleTag({ content: '.rp-stack::-webkit-scrollbar{width:10px}' });
  await p.waitForTimeout(1100);
  await p.click('#steve-replay');
  await p.waitForTimeout(650);
  const before = await p.evaluate(() => {
    const r = document.getElementById('hx-root'), s = document.querySelector('.rp-stack');
    const cs = getComputedStyle(r);
    return {
      hx: parseFloat(cs.getPropertyValue('--hx')),
      gap: parseFloat(cs.getPropertyValue('--hx-gap')),
      rootW: r.clientWidth, rootScrollW: r.scrollWidth,
      stackW: s.clientWidth, stackScrollW: s.scrollWidth,
      stackFits: s.scrollHeight <= s.clientHeight + 1,
      cells: document.querySelectorAll('#hx-root .hx-c[data-date]').length
    };
  });
  const lo = w === 1440 ? 11 : 17, hi = w === 1440 ? 15 : 22;
  ok(`B ${w}px 点边长缩小到 ${lo}~${hi}px 且铺满零溢出`,
    before.hx >= lo && before.hx <= hi && before.cells === 365 &&
    before.rootScrollW === before.rootW && before.stackScrollW === before.stackW &&
    before.stackFits, before);

  const target = await p.evaluate(() => {
    const c = [...document.querySelectorAll('#hx-root .hx-c[data-date][role="button"]')]
      .find((x) => /当天 \d+ min，查看当天游戏/.test(x.getAttribute('aria-label') || ''));
    return c ? c.dataset.date : null;
  });
  await p.locator(`#hx-root .hx-c[data-date="${target}"][role="button"]`).click();
  await p.waitForTimeout(350);
  const after = await p.evaluate(() => {
    const r = document.getElementById('hx-root'), s = document.querySelector('.rp-stack');
    const d = document.getElementById('hx-day'), ds = getComputedStyle(d);
    return {
      hx: parseFloat(getComputedStyle(r).getPropertyValue('--hx')),
      rows: d.querySelectorAll('.hx-row').length,
      bg: ds.backgroundColor, border: ds.borderTopWidth,
      rootScrollW: r.scrollWidth - r.clientWidth,
      stackScrollW: s.scrollWidth - s.clientWidth,
      docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B ${w}px 展开明细后点尺寸稳定、无背景无框、零横向滚动条`,
    Math.abs(after.hx - before.hx) < 0.01 && after.rows > 0 &&
    after.bg === 'rgba(0, 0, 0, 0)' && after.border === '0px' &&
    after.rootScrollW === 0 && after.stackScrollW === 0 && after.docOverflowX === 0, after);
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
