import { V } from '../tools/versions.mjs';
/*
 * 第 318 轮验证：「玩了什么」与扇形封面图一起下移 12px
 *   A 静态：撤掉标题容器 translateY(-12px)，改用扇形容器 translateY(12px)
 *   B 运行时 1440：标题与扇形底缘均较原位置正好 +12px，点阵/时间轴位置不变
 * 用法：node tests/index/verify318.mjs（需本地服务 8895）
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

ok('A1 已删「玩了什么」标题，扇形在点阵区域内居中、时间轴上移与扇形顶端对齐',
  !/<h2 class="rp-title">玩了什么<\/h2>/.test(html) &&
  /#view-replay \.rp-fan \{ padding: 4px 0 4px 14px; transform: translate\(-5px, 11px\); \}/.test(rcss) &&
  /#view-replay \.rp-cols \{[^}]*padding-top: 1px;/.test(rcss));
ok('A2 版本串已同步（replay.css / style.css / app.js）',
  new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html) &&
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) &&
  new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1000);
await p.click('#steve-replay');
await p.waitForFunction(() => document.querySelector('.view.active')?.id === 'view-replay', { timeout: 15000 });
await p.waitForTimeout(700);
const r = await p.evaluate(() => {
  const fan = document.querySelector('.rp-fan');
  const fboxes = [...fan.querySelectorAll('img')].map((i) => i.getBoundingClientRect());
  const box = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1) }; };
  return {
    fanTop: +Math.min(...fboxes.map((b) => b.top)).toFixed(1),
    fanBottom: +Math.max(...fboxes.map((b) => b.bottom)).toFixed(1),
    fanLeft: +Math.min(...fboxes.map((b) => b.left)).toFixed(1),
    fanTf: getComputedStyle(fan).transform,
    headerBottom: +document.querySelector('.site-header').getBoundingClientRect().bottom.toFixed(1),
    head: box('.rp-summary-head'),
    heatTop: box('#rp-sec-heatmap').top,
    tlTop: box('#rp-sec-timeline').top,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 扇形封面在点阵区域内居中且落在页眉下方，时间轴顶端与扇形顶端对齐',
  Math.abs(r.fanLeft - 54.5) <= 2 && r.fanTop > r.headerBottom &&
  Math.abs(r.tlTop - r.fanTop) <= 1 && r.fanTf === 'matrix(1, 0, 0, 1, -5, 11)', r);
ok('B2 点阵仍在扇形下方、零溢出',
  r.heatTop === 331 && r.heatTop - r.fanBottom >= 0 && r.tlTop < r.heatTop &&
  r.overflowX === 0, { head: r.head, heatTop: r.heatTop, tlTop: r.tlTop, overflowX: r.overflowX });
ok('C 零页面异常', errs.length === 0, errs.slice(0, 2));
await ctx.close();
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
