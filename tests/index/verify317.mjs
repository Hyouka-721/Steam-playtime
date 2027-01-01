import { V } from '../tools/versions.mjs';
import { ensureReplay, measureSplit, splitOk } from '../tools/replay-geometry.mjs';
/*
 * 第 317 轮验证：去掉「玩了什么」/扇形封面 与 点阵/时间轴 之间的横向分割线
 * 用法：node tests/index/verify317.mjs（需本地服务 8895）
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

ok('A1 标题区横向分割线已删除；底内边距补 1px 保持高度，两列竖分隔线保留',
  /\.rp-summary-head \{[^}]*border-bottom: 0;/.test(rcss) &&
  !/\.rp-summary-head \{[^}]*border-bottom: 1px/.test(rcss) &&
  /#view-replay \.rp-summary-head \{[^}]*position: absolute;[^}]*justify-content: center;/.test(rcss) &&
  /\.rp-cols > \.rp-block \{\s*border-left: 1px solid var\(--border\);/.test(rcss));
ok('A2 版本串已同步（replay.css / style.css / app.js）',
  new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html) &&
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
  await p.waitForTimeout(600);
  const r = await p.evaluate(() => {
    const head = document.querySelector('.rp-summary-head');
    const cs = getComputedStyle(head);
    const hb = head.getBoundingClientRect();
    const heat = document.querySelector('#rp-sec-heatmap').getBoundingClientRect();
    const tl = document.querySelector('#rp-sec-timeline').getBoundingClientRect();
    const block = document.querySelector('.rp-cols > .rp-block');
    const fboxes = [...document.querySelectorAll('#rp-fan img')].map((i) => i.getBoundingClientRect());
    const fanTop = Math.min(...fboxes.map((b) => b.top));
    const fanBottom = Math.max(...fboxes.map((b) => b.bottom));
    const fanLeft = Math.min(...fboxes.map((b) => b.left));
    return {
      borderW: cs.borderBottomWidth, borderStyle: cs.borderBottomStyle, borderColor: cs.borderBottomColor,
      paddingBottom: cs.paddingBottom, marginBottom: cs.marginBottom,
      headH: +hb.height.toFixed(1), headBottom: +hb.bottom.toFixed(1),
      heatTop: +heat.top.toFixed(1), tlTop: +tl.top.toFixed(1),
      fanTop: +fanTop.toFixed(1), fanBottom: +fanBottom.toFixed(1), fanLeft: +fanLeft.toFixed(1),
      gap: +(heat.top - hb.bottom).toFixed(1),
      vertLine: block ? getComputedStyle(block).borderLeftWidth : null,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  await ensureReplay(p);
  const sg = w === 1440 ? await measureSplit(p) : null;
  const okW = w === 1440
    ? splitOk(sg) && r.vertLine === '1px'
    : r.paddingBottom === '17px' && r.marginBottom === '22px';
  ok(`B ${w}px 标题区无下边框（0px/none），新布局对齐正确，无横向溢出`,
    r.borderW === '0px' && r.borderStyle === 'none' && r.overflowX === 0 && okW, r);
  await ctx.close();
}
ok('C 零页面异常', errs.length === 0, errs.slice(0, 2));
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
