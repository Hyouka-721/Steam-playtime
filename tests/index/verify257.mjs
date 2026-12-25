/* 第 257 轮：最近游玩 + 数据上下叠于左列，游戏时间轴独占右列
 * 静态：.rp-stack 包住 heatmap 与 data、timeline 在其后、replay.css v7、纯展示无点击控件
 * 运行时(1440)：左列同 x 且 data.y > heatmap、右列同 y 且 x 更大、点阵/数据/时间轴齐全、零溢出
 * 运行时(1024/390)：单列回退顺序 最近游玩 → 数据 → 游戏时间轴、零溢出零异常
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const rd = (p) => fs.readFileSync(p, 'utf8');
const html = rd('docs/index.html');
const css = rd('docs/replay.css');

console.log('== A 静态 ==');
const stackPart = html.slice(html.indexOf('<div class="rp-stack">'), html.indexOf('</div><!-- /rp-stack -->'));
ok('A1 左列上下叠「最近游玩 + 数据」、右列独立「游戏时间轴」',
  /<div class="rp-stack">/.test(html) && /<\/div><!-- \/rp-stack -->/.test(html) &&
  stackPart.includes('id="rp-sec-heatmap"') && stackPart.includes('id="rp-sec-data"') &&
  !stackPart.includes('id="rp-sec-timeline"') &&
  html.indexOf('id="rp-sec-timeline"') > html.indexOf('</div><!-- /rp-stack -->') &&
  /\.rp-stack \{[\s\S]*?flex-direction: column;/.test(css) &&
  /\.rp-cols \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);/.test(css));
ok('A2 两列宽度下时间轴与数据栏排版、版本 replay.css v7',
  /\.rp-root \.tl-game\.lg \{ width: 132px; height: 61px; \}/.test(css) &&
  /\.rp-root \.about ul \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/.test(css) &&
  /href="replay\.css\?v=32"/.test(html) && !/replay\.css\?v=6/.test(html));
/* 第 283 轮改判：恢复点阵当日明细点击，故保留 #hx-day；年份/导出/跳转仍移除 */
ok('A3 无年份/导出/跳转控件（第 283 轮恢复点阵当日明细）',
  !/id="hx-year"/.test(html) && /id="hx-day"/.test(html) && !/btn-csv-daily/.test(html) &&
  !/rpJump/.test(rd('docs/app.js')));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
async function snap(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);
  await p.click('#steve-replay');
  await p.waitForTimeout(1000);
  const r = await p.evaluate(() => {
    const g = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const lg = document.querySelector('.tl-game.lg').getBoundingClientRect();
    return {
      stack: g('.rp-stack'), b1: g('#rp-sec-heatmap'), b3: g('#rp-sec-data'), b2: g('#rp-sec-timeline'),
      lgW: Math.round(lg.width), lgH: Math.round(lg.height),
      hx: document.querySelectorAll('#hx-root .hx-c').length,
      rep: document.querySelectorAll('#report .rp-cell').length,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  await ctx.close();
  return r;
}
const d = await snap(1440, 900);
/* 第 285 轮改判：标题放大 14px 后左列 gap 20→12 补偿高度，数据卡间距随之收紧 */
ok('B1 1440 左列上下叠（数据紧接最近游玩，gap 12）、右列时间轴独立',
  d.b1.x === d.b3.x && d.b3.y > d.b1.y && Math.abs(d.b3.y - (d.b1.y + d.b1.h) - 12) <= 2 &&
  d.b2.x > d.b1.x && d.b2.y === d.b1.y && d.b1.w === d.b2.w &&
  d.lgW === 132 && d.lgH === 61 && d.hx > 300 && d.rep === 0 && d.overflowX === 0, d);
const m = await snap(1024, 768);
ok('B2 1024 单列回退：顺序 最近游玩 → 数据 → 游戏时间轴、零溢出',
  m.b1.y < m.b3.y && m.b3.y < m.b2.y && m.b1.x === m.b3.x && m.b3.x === m.b2.x && m.overflowX === 0, m);
const s = await snap(390, 844);
ok('B3 390 单列回退、零溢出零异常',
  s.b1.y < s.b3.y && s.b3.y < s.b2.y && s.overflowX === 0 && errs.length === 0,
  { b1: s.b1.y, b3: s.b3.y, b2: s.b2.y, errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
