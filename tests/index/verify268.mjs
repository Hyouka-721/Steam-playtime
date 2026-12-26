import { V } from '../tools/versions.mjs';
/* 第 268 轮：主界面总时长右侧加入近 12 周节奏柱状图（方案 B）
 * 静态：无「近 12 周」字样、#lh-weeks 在 #lh-hero 内、renderWeeks / lwTipShow 存在、样式齐全
 * 运行时(1440/390)：12 根柱子且与本地 daily 数据逐周一致、悬停/聚焦显示当周总时长气泡、移出隐藏、
 *                  桌面在数字右侧 / 移动在数字下方、零溢出零异常
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const html = fs.readFileSync('docs/index.html', 'utf8');
const js = fs.readFileSync('docs/app.js', 'utf8');
const css = fs.readFileSync('docs/style.css', 'utf8');

console.log('== A 静态 ==');
const heroHtml = (html.match(/<div class="lh-hero"[\s\S]*?<div id="lt-list"/) || [''])[0];
const jsNoCmt = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
ok('A1 柱状图区域与脚本无「近 12 周」标题文字', !/近\s*12\s*周/.test(heroHtml.replace(/<!--[\s\S]*?-->/g, '')) && !/近\s*12\s*周/.test(jsNoCmt));
ok('A2 #lh-weeks 位于 #lh-hero 内且不初始隐藏（占位防 CLS）',
  /<div class="lh-hero" id="lh-hero">[\s\S]*?<div class="lh-weeks" id="lh-weeks"><\/div>[\s\S]*?<\/div>/.test(html));
ok('A3 渲染与气泡函数存在', /function renderWeeks\(\)/.test(js) && /function lwTipShow\(/.test(js) &&
  /renderWeeks\(\);/.test(js.slice(js.indexOf('function renderCards'), js.indexOf('function renderWeeks'))));
ok('A4 版本串与样式',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html) &&
  /\.lh-weeks \{[\s\S]*?display: flex/.test(css) && /\.lw-bar\.is-cur \{/.test(css) && /\.lw-tip \{[\s\S]*?top: 4px/.test(css));

// 用本地 daily 计算期望的近 12 周（周一为一周起点，与 app.js 的 weekStart 一致）
const days = {};
const D = 'docs/data/daily';
for (const f of fs.readdirSync(D)) {
  if (!/^\d{4}-\d{2}\.json$/.test(f)) continue;
  const m = JSON.parse(fs.readFileSync(D + '/' + f, 'utf8'));
  for (const [d, v] of Object.entries(m.days || {})) days[d] = v.total_minutes || 0;
}
const allDates = Object.keys(days).sort();
const addD = (ds, n) => { const d = new Date(ds + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const wStart = (ds) => addD(ds, -((new Date(ds + 'T12:00:00Z').getUTCDay() + 6) % 7));
const last = allDates[allDates.length - 1];
const cw = wStart(last);
const expect = [];
for (let i = 11; i >= 0; i--) {
  const s = addD(cw, -7 * i); let t = 0;
  for (let k = 0; k < 7; k++) t += days[addD(s, k)] || 0;
  expect.push([s, t]);
}
const hmFmt = (m) => m <= 0 ? '0 min' : m < 60 ? `${m} min` : (m % 60 === 0 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 60)} h ${m % 60} min`);
console.log('期望近 12 周:', JSON.stringify(expect));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now() + w, { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1200);

  const r = await p.evaluate(() => {
    const box = document.getElementById('lh-weeks');
    const hero = document.getElementById('lh-hero');
    const val = document.getElementById('c-lifetime');
    const bars = [...box.querySelectorAll('.lw-bar')];
    const br = box.getBoundingClientRect(), vr = val.getBoundingClientRect(), hr = hero.getBoundingClientRect();
    return {
      visible: !box.hidden && br.width > 0 && br.height > 0,
      n: bars.length,
      weeks: bars.map(b => [b.dataset.start, Number(b.dataset.total)]),
      labels: bars.map(b => b.getAttribute('aria-label')),
      heights: bars.map(b => Math.round(b.getBoundingClientRect().height)),
      zeroCount: bars.filter(b => b.classList.contains('is-zero')).length,
      curLast: bars[bars.length - 1]?.classList.contains('is-cur'),
      hasTitleText: /近\s*12\s*周/.test(document.body.innerText),
      boxText: box.innerText.trim(),
      sideBySide: br.left >= vr.right - 1 && Math.abs(br.bottom - hr.bottom) < 40,
      stacked: br.top >= vr.bottom - 2 && Math.abs(br.left - vr.left) < 2,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('B ' + w + 'px 柱状图可见、12 根、无标题文字、位置正确',
    r.visible && r.n === 12 && r.weeks.length === 12 && r.curLast && r.zeroCount <= 1 &&
    !r.hasTitleText && r.boxText.indexOf('~') < 0 && r.overflowX === 0 &&
    (w === 1440 ? r.sideBySide : r.stacked), r);
  ok('B ' + w + 'px 12 周数据与 daily 逐周一致', JSON.stringify(r.weeks) === JSON.stringify(expect), { got: r.weeks, want: expect });

  // 找一根非零且非本周的柱子做悬停测试
  const idx = expect.findIndex(([, t], i) => t > 0 && i < 11);
  const target = expect[idx];
  await p.hover(`#lh-weeks .lw-bar:nth-of-type(${idx + 1})`);
  await p.waitForTimeout(250);
  const tip = await p.evaluate(() => {
    const t = document.getElementById('lw-tip');
    const box = document.getElementById('lh-weeks').getBoundingClientRect();
    const tr = t.getBoundingClientRect();
    return {
      hidden: t.hidden, text: t.innerText.replace(/\s+/g, ' ').trim(),
      b: t.querySelector('b')?.textContent, s: t.querySelector('span')?.textContent,
      insideTop: tr.top >= box.top - 2 && tr.top < box.bottom && tr.bottom <= box.bottom + 2,
      inViewport: tr.left >= 0 && tr.right <= innerWidth
    };
  });
  ok('B ' + w + 'px 悬停显示当周总时长气泡',
    !tip.hidden && tip.b === hmFmt(target[1]) && tip.s === `${target[0].slice(5)} ~ ${addD(target[0], 6).slice(5)}` &&
    tip.text.includes(hmFmt(target[1])) && tip.insideTop && tip.inViewport, { tip, expect: [target[0], target[1], hmFmt(target[1])] });

  await p.mouse.move(5, 5);
  await p.waitForTimeout(200);
  const hiddenAfter = await p.evaluate(() => document.getElementById('lw-tip').hidden);
  ok('B ' + w + 'px 移出后气泡隐藏', hiddenAfter === true, { hiddenAfter });

  // 键盘聚焦同样显示
  await p.evaluate((i) => document.querySelectorAll('#lh-weeks .lw-bar')[i].focus(), idx);
  await p.waitForTimeout(200);
  const focusTip = await p.evaluate(() => {
    const t = document.getElementById('lw-tip');
    return { hidden: t.hidden, b: t.querySelector('b')?.textContent };
  });
  ok('B ' + w + 'px 聚焦柱子同样显示气泡', focusTip.hidden === false && focusTip.b === hmFmt(target[1]), focusTip);

  await ctx.close();
}
ok('B3 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
