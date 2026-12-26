import { V } from '../tools/versions.mjs';
/*
 * 第 320 轮验证：点阵与时间轴顶部同步上移 12px（第 321 轮再上移 6px，标题区下 30px）
 * 用法：node tests/index/verify320.mjs（需本地服务 8895）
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

ok('A1 桌面标题区下留白 20px（第 323 轮再 −2px）',
  /#view-replay \.rp-summary-head \{[^}]*margin-bottom: 20px;/.test(rcss));
ok('A2 版本串已同步（replay.css / style.css / app.js）',
  new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) &&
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
  const rc = (s) => document.querySelector(s).getBoundingClientRect();
  const head = rc('.rp-summary-head'), heat = rc('#rp-sec-heatmap'), tl = rc('#rp-sec-timeline');
  const fanBottom = Math.max(...[...document.querySelectorAll('#rp-fan img')].map((i) => i.getBoundingClientRect().bottom));
  return {
    headBottom: +head.bottom.toFixed(1), heatTop: +heat.top.toFixed(1), tlTop: +tl.top.toFixed(1),
    gap: +(heat.top - head.bottom).toFixed(1), fanGap: +(heat.top - fanBottom).toFixed(1),
    marginBottom: getComputedStyle(document.querySelector('.rp-summary-head')).marginBottom,
    titleTop: +rc('.rp-title').top.toFixed(1),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    docH: document.documentElement.scrollHeight
  };
});
ok('B1 两列顶部为 287.2（标题区下 20px），仍对齐（容器顶与扇形包围盒交叠 1.4px）',
  r.marginBottom === '20px' && r.heatTop === 287.2 && r.tlTop === 287.2 &&
  Math.abs(r.gap - 20) <= 0.6 && r.fanGap >= -1.5 && r.overflowX === 0, r);
ok('B2 标题与扇形位置不变、页面仍锁定一屏',
  r.titleTop === 176.9 && r.docH === 900 && r.overflowX === 0, { titleTop: r.titleTop, docH: r.docH });
ok('C 零页面异常', errs.length === 0, errs.slice(0, 2));
await ctx.close();
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
