import { V } from '../tools/versions.mjs';
import { ensureReplay, measureSplit, splitOk } from '../tools/replay-geometry.mjs';
/*
 * 第 323 轮验证：两列顶部再上移 2px（标题区下 22→20px，顶部 289.2→287.2）
 * 用法：node tests/index/verify323.mjs（需本地服务 8895）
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

ok('A1 已删标题、扇形在点阵区域内居中且时间轴上移，常规周底距仍 13px',
  !/<h2 class="rp-title">玩了什么<\/h2>/.test(html) &&
  /#view-replay \.rp-summary-head \{[^}]*position: absolute;[^}]*justify-content: center;/.test(rcss) &&
  /#view-replay \.rp-cols \{[^}]*padding-top: 1px;/.test(rcss) &&
  /\.rp-root \.tl-body \{ padding: 0 0 13px 2px; \}/.test(rcss));
ok('A2 版本串已同步（replay.css / style.css / app.js）',
  new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) &&
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) &&
  new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));
ok('A3 点阵年份箭头存在且无背景无框、极淡（opacity ≤ .35）、统一左右方向',
  /id="hx-prev"/.test(html) && /id="hx-next"/.test(html) &&
  /\.rp-cols \.hx-nav \{[^}]*background: none; border: 0;[^}]*opacity: \.28;/.test(rcss) &&
  /\.rp-cols \.hx-nav-prev::before \{ transform: rotate\(-135deg\)/.test(rcss) &&
  /\.rp-cols \.hx-nav-next::before \{ transform: rotate\(45deg\)/.test(rcss));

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
    const firstCard = rc('#rp-sec-timeline .tl-item');
    const fboxes = [...document.querySelectorAll('#rp-fan img')].map((i) => i.getBoundingClientRect());
    const fanTop = Math.min(...fboxes.map((b) => b.top));
    const fanBottom = Math.max(...fboxes.map((b) => b.bottom));
    const fanLeft = Math.min(...fboxes.map((b) => b.left));
    const items = [...document.querySelectorAll('#rp-sec-timeline .tl-item')];
    const gaps = { regular: new Set(), month: new Set() };
    for (let i = 0; i < items.length - 1; i++) {
      const a = items[i], n = items[i + 1];
      const last = a.querySelector('.tl-body').lastElementChild.getBoundingClientRect();
      const first = n.querySelector('.tl-body').firstElementChild.getBoundingClientRect();
      const kind = n.querySelector('.tl-month:not(.tl-month-ph)') ? 'month' : 'regular';
      gaps[kind].add(+(first.top - last.bottom).toFixed(1));
    }
    const prev = document.querySelector('#hx-prev'), next = document.querySelector('#hx-next');
    const hxr = rc('#hx-root'), pr = prev.getBoundingClientRect(), nr = next.getBoundingClientRect();
    const pcs = getComputedStyle(prev);
    return {
      heatTop: +heat.top.toFixed(1), tlTop: +tl.top.toFixed(1), firstCardTop: +firstCard.top.toFixed(1),
      gap: +(heat.top - head.bottom).toFixed(1), fanToBox: +(heat.top - fanBottom).toFixed(1),
      fanToCard: +(firstCard.top - fanBottom).toFixed(1),
      tlToFanTop: +(tl.top - fanTop).toFixed(1), fanLeft: +fanLeft.toFixed(1),
      regular: [...gaps.regular], month: [...gaps.month],
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      nav: {
        leftGap: +(hxr.left - pr.right).toFixed(1), rightGap: +(nr.left - hxr.right).toFixed(1),
        midOffset: +((pr.top + pr.height / 2) - (hxr.top + hxr.height / 2)).toFixed(1),
        opacity: +pcs.opacity, bg: pcs.backgroundColor, border: pcs.borderTopWidth,
        shadow: pcs.boxShadow, nextDisabled: next.disabled, prevDisabled: prev.disabled,
        firstDate: document.querySelector('#hx-root .hx-c[data-date]')?.dataset.date
      }
    };
  });
  if (w === 1440) {
    await ensureReplay(p);
    const sg = await measureSplit(p);
    ok('B1 1440px 汇总页正中分界、两半区各自居中（第332轮契约）', splitOk(sg), sg);
  } else {
    ok('B1 390px 两列位置正常、零横向溢出', r.overflowX === 0 && r.heatTop > 0, r);
  }
  ok(`B2 ${w}px 时间轴常规相邻两周基础间距仍为 13px、跨月 18px`,
    r.regular.length === 1 && r.regular[0] === 13 &&
    r.month.length === 1 && r.month[0] === 18, { regular: r.regular, month: r.month });
  /* 点阵年份箭头：贴点阵两侧、无背景无框、极淡、可逐年切换且不溢出 */
  const n = r.nav;
  ok(`D1 ${w}px 年份箭头极淡无框、对称贴点阵两端且不占布局`,
    n.leftGap >= 0 && n.leftGap <= 32 && n.rightGap >= 0 && n.rightGap <= 32 &&
    Math.abs(n.leftGap - n.rightGap) <= 1 &&
    Math.abs(n.midOffset) <= 1 && n.opacity <= .35 &&
    n.bg === 'rgba(0, 0, 0, 0)' && n.border === '0px' && n.shadow === 'none' &&
    (n.prevDisabled || n.nextDisabled) && r.overflowX === 0, n);
  /* 点阵数据从 2026 年起：起始年左箭头禁用，即便强行触发也不切到更早年份 */
  await p.evaluate(() => document.querySelector('#hx-prev').click());
  await p.waitForTimeout(150);
  const prevYear = await p.evaluate(() => ({
    first: document.querySelector('#hx-root .hx-c[data-date]')?.dataset.date,
    prevDisabled: document.querySelector('#hx-prev').disabled,
    nextDisabled: document.querySelector('#hx-next').disabled,
    ov: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  const baseYear = Number(n.firstDate?.slice(0, 4));
  const minYear = Number(JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8')).tracking_since.slice(0, 4));
  const prevYearNum = Number(prevYear.first?.slice(0, 4));
  ok(`D2 ${w}px 点阵不早于数据起始年 ${minYear}，到最早年后左箭头禁用`,
    baseYear >= minYear && prevYearNum >= minYear &&
    prevYear.prevDisabled && prevYear.ov === 0,
    { base: n.firstDate, minYear, prev: prevYear });
  await ctx.close();
}
ok('C 零页面异常', errs.length === 0, errs.slice(0, 2));
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
