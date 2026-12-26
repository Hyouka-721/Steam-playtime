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

ok('A1 标题容器不再 translateY(-12px)，扇形封面容器 translateY(12px)',
  !/#view-replay \.rp-summary-titles \{ transform: translateY\(-12px\); \}/.test(rcss) &&
  /#view-replay \.rp-fan \{ transform: translateY\(12px\); \}/.test(rcss) &&
  /#view-replay \.rp-summary-head \{[^}]*padding: 2px 0 5px;[^}]*margin-bottom: 36px;/.test(rcss));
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
  const titles = document.querySelector('.rp-summary-titles');
  const fan = document.querySelector('.rp-fan');
  const fanBottom = () => Math.max(...[...fan.querySelectorAll('img')].map((i) => i.getBoundingClientRect().bottom));
  const box = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1) }; };
  const titleNow = box('.rp-title');
  const fanNow = +fanBottom().toFixed(1);
  // 模拟上一轮：标题容器 -12、扇形无位移
  titles.style.transform = 'translateY(-12px)';
  fan.style.transform = 'none';
  const titleOld = box('.rp-title');
  const fanOld = +fanBottom().toFixed(1);
  titles.style.transform = '';
  fan.style.transform = '';
  return {
    titleNow, titleOld, fanNow, fanOld,
    titleDelta: +(titleNow.top - titleOld.top).toFixed(1),
    fanDelta: +(fanNow - fanOld).toFixed(1),
    titlesTf: getComputedStyle(titles).transform,
    fanTf: getComputedStyle(fan).transform,
    headerBottom: +document.querySelector('.site-header').getBoundingClientRect().bottom.toFixed(1),
    head: box('.rp-summary-head'),
    heatTop: box('#rp-sec-heatmap').top,
    tlTop: box('#rp-sec-timeline').top,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 「玩了什么」与扇形封面底缘均正好较上一轮下移 12px，且标题落在页眉下方',
  r.titleDelta === 12 && r.fanDelta === 12 &&
  r.titlesTf === 'none' && r.fanTf === 'matrix(1, 0, 0, 1, 0, 12)' &&
  r.titleNow.top > r.headerBottom, r);
ok('B2 点阵与时间轴位置不受标题/扇形下移影响（顶部 303.2、间距 36px、零溢出）',
  r.heatTop === 303.2 && r.tlTop === 303.2 && Math.abs(r.heatTop - r.head.bottom - 36) <= 0.6 &&
  r.overflowX === 0, { head: r.head, heatTop: r.heatTop, tlTop: r.tlTop, overflowX: r.overflowX });
ok('C 零页面异常', errs.length === 0, errs.slice(0, 2));
await ctx.close();
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
