import { V } from '../tools/versions.mjs';
/* 第 268 轮：主界面总时长右侧节奏柱状图（方案 B）；第 313 轮改为近 12 个自然月
 * 静态：无标题文字、#lh-weeks 在 #lh-hero 内、renderMonths / lwTipShow 存在、样式齐全
 * 运行时(1440/390)：12 根柱子且与时间轴同源数据（daily + timeline_extra）逐月一致、
 *                  悬停/聚焦显示当月总时长气泡、移出隐藏、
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
ok('A1 柱状图区域与脚本无「近 12 周 / 月」标题文字', !/近\s*12\s*[周月]/.test(heroHtml.replace(/<!--[\s\S]*?-->/g, '')) && !/近\s*12\s*[周月]/.test(jsNoCmt));
ok('A2 #lh-weeks 位于 #lh-hero 内且不初始隐藏（占位防 CLS）',
  /<div class="lh-hero" id="lh-hero">[\s\S]*?<div class="lh-weeks" id="lh-weeks"><\/div>[\s\S]*?<\/div>/.test(html));
ok('A3 渲染与气泡函数存在', /function renderMonths\(\)/.test(js) && /function lwTipShow\(/.test(js) &&
  /renderMonths\(\);/.test(js.slice(js.indexOf('function renderCards'), js.indexOf('function renderMonths'))));
ok('A4 版本串与样式',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html) &&
  /\.lh-weeks \{[\s\S]*?display: flex/.test(css) && /\.lw-bar\.is-cur \{/.test(css) && /\.lw-tip \{[\s\S]*?top: 4px/.test(css));

// 用本地 daily + meta.timeline_extra 计算期望的近 12 个自然月（与 app.js renderMonths 同口径）
const days = {};
const D = 'docs/data/daily';
for (const f of fs.readdirSync(D)) {
  if (!/^\d{4}-\d{2}\.json$/.test(f)) continue;
  const m = JSON.parse(fs.readFileSync(D + '/' + f, 'utf8'));
  for (const [d, v] of Object.entries(m.days || {})) days[d] = v.total_minutes || 0;
}
const meta = JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8'));
const allDates = Object.keys(days).sort();
const last = allDates[allDates.length - 1];
const sums = new Map();
for (const [d, v] of Object.entries(days)) {
  const ym = d.slice(0, 7);
  sums.set(ym, (sums.get(ym) ?? 0) + v);
}
for (const e of meta.timeline_extra ?? []) {
  const ym = String(e.date ?? '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) continue;
  sums.set(ym, (sums.get(ym) ?? 0) + (Number(e.minutes) || 0));
}
const shiftYm = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const curYm = last.slice(0, 7);
const expect = [];
for (let i = 11; i >= 0; i--) {
  const ym = shiftYm(curYm, -i);
  expect.push([ym, Math.round(sums.get(ym) ?? 0)]);
}
const known = expect.filter(([ym]) => sums.has(ym));
const avg = known.length ? known.reduce((a, x) => a + x[1], 0) / known.length : 0;
for (const it of expect) if (!sums.has(it[0]) && avg > 0) it[1] = Math.round(avg);
const hmFmt = (m) => m <= 0 ? '0 min' : m < 60 ? `${m} min` : (m % 60 === 0 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 60)} h ${m % 60} min`);
console.log('期望近 12 月:', JSON.stringify(expect));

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
      months: bars.map(b => [b.dataset.month, Number(b.dataset.total)]),
      starts: bars.map(b => b.dataset.start),
      ends: bars.map(b => b.dataset.end),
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
    r.visible && r.n === 12 && r.months.length === 12 && r.curLast && r.zeroCount <= 1 &&
    !r.hasTitleText && r.boxText.indexOf('~') < 0 && r.overflowX === 0 &&
    (w === 1440 ? r.sideBySide : r.stacked), r);
  const rangeOk = r.months.every(([ym], i) => r.starts[i] === `${ym}-01` && /^\d{4}-\d{2}-\d{2}$/.test(r.ends[i]) && r.ends[i].startsWith(ym));
  ok('B ' + w + 'px 12 个月数据与时间轴同源月度汇总一致，日期范围合法',
    JSON.stringify(r.months) === JSON.stringify(expect) && rangeOk, { got: r.months, want: expect, starts: r.starts, ends: r.ends });

  // 找一根非零且非当月的柱子做悬停测试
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
  ok('B ' + w + 'px 悬停显示当月总时长气泡（YYYY.MM）',
    !tip.hidden && tip.b === hmFmt(target[1]) && tip.s === target[0].replace('-', '.') &&
    tip.text.includes(hmFmt(target[1])) && tip.insideTop && tip.inViewport, { tip, expect: [target[0], target[1], hmFmt(target[1])] });

  // 首尾柱子气泡同样必须正对柱心（不能按容器固定 72px 钳制）
  for (const endIdx of [0, 11]) {
    await p.hover(`#lh-weeks .lw-bar:nth-of-type(${endIdx + 1})`);
    await p.waitForTimeout(150);
    const edge = await p.evaluate((i) => {
      const b = document.querySelectorAll('#lh-weeks .lw-bar')[i].getBoundingClientRect();
      const t = document.getElementById('lw-tip').getBoundingClientRect();
      return {
        diff: +((t.left + t.width / 2) - (b.left + b.width / 2)).toFixed(2),
        inViewport: t.left >= 0 && t.right <= innerWidth,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    }, endIdx);
    ok(`B ${w}px 第 ${endIdx + 1} 根柱子气泡正对柱心`,
      Math.abs(edge.diff) < 0.5 && edge.inViewport && edge.overflowX === 0, edge);
  }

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
