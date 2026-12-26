import { V } from '../tools/versions.mjs';
/*
 * 第 322 轮验证：两列顶部再上移 8px（30→22px），时间轴常规周间距 14→13px
 * 用法：node tests/index/verify322.mjs（需本地服务 8895）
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

ok('A1 标题区下留白 22px（上一轮 30 − 8）且常规周底距 13px，跨月 18px 不变',
  /#view-replay \.rp-summary-head \{[^}]*margin-bottom: 22px;/.test(rcss) &&
  /\.rp-root \.tl-body \{ padding: 0 0 13px 2px; \}/.test(rcss) &&
  /\.rp-root \.tl-item:has\(\.tl-month:not\(\.tl-month-ph\)\) \{[^}]*padding-top: 18px;/.test(rcss));
ok('A2 版本串已同步（replay.css / style.css / app.js）',
  new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) &&
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) &&
  new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1000);
  await p.click('#steve-replay');
  await p.waitForFunction(() => document.querySelector('.view.active')?.id === 'view-replay', { timeout: 15000 });
  await p.waitForTimeout(700);
  const r = await p.evaluate(() => {
    const rc = (s) => document.querySelector(s).getBoundingClientRect();
    const head = rc('.rp-summary-head'), heat = rc('#rp-sec-heatmap'), tl = rc('#rp-sec-timeline');
    const fanBottom = Math.max(...[...document.querySelectorAll('#rp-fan img')].map((i) => i.getBoundingClientRect().bottom));
    const items = [...document.querySelectorAll('#rp-sec-timeline .tl-item')];
    const gaps = { regular: new Set(), month: new Set() };
    for (let i = 0; i < items.length - 1; i++) {
      const a = items[i], n = items[i + 1];
      const last = a.querySelector('.tl-body').lastElementChild.getBoundingClientRect();
      const first = n.querySelector('.tl-body').firstElementChild.getBoundingClientRect();
      const kind = n.querySelector('.tl-month:not(.tl-month-ph)') ? 'month' : 'regular';
      gaps[kind].add(+(first.top - last.bottom).toFixed(1));
    }
    return {
      heatTop: +heat.top.toFixed(1), tlTop: +tl.top.toFixed(1),
      gap: +(heat.top - head.bottom).toFixed(1), fanGap: +(heat.top - fanBottom).toFixed(1),
      regular: [...gaps.regular], month: [...gaps.month],
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  if (w === 1440) {
    ok('B1 1440px 两列顶部上移到 289.2（标题区下 22px、紧邻扇形底缘 0.6px 不重叠），仍对齐',
      r.heatTop === 289.2 && r.tlTop === 289.2 && Math.abs(r.gap - 22) <= 0.6 &&
      r.fanGap >= 0 && r.overflowX === 0, r);
  } else {
    ok('B1 390px 两列位置正常、零横向溢出', r.overflowX === 0 && r.heatTop > 0, r);
  }
  ok(`B2 ${w}px 时间轴常规相邻两周基础间距 13px、跨月 18px（第 322 轮）`,
    r.regular.length === 1 && r.regular[0] === 13 &&
    r.month.length === 1 && r.month[0] === 18, { regular: r.regular, month: r.month });
  await ctx.close();
}
ok('C 零页面异常', errs.length === 0, errs.slice(0, 2));
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
