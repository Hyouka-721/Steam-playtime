import { V } from '../tools/versions.mjs';
/* 第 275 轮：
 *  1) 抽屉柱状图悬停气泡的第二行由「2026-10-12 起那一周」改成与主界面相同的
 *     时间段格式「10-12 ~ 10-18」（MM-DD ~ MM-DD，不显示年份）；
 *  2) 删除「游戏时间轴」不同月份之间的分隔横线（仅保留月份前的间距）。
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
const rcss = fs.readFileSync('docs/replay.css', 'utf8');

console.log('== A 静态 ==');
ok('A1 抽屉气泡保持 MM-DD ~ MM-DD 且不含年份；主界面第 313 轮起改为年月 YYYY.MM',
  /const endDay = addDaysStr\(col\.dataset\.start, 6\);/.test(js) &&
  /<span>\$\{col\.dataset\.start\.slice\(5\)\} ~ \$\{endDay\.slice\(5\)\}<\/span>/.test(js) &&
  !/起那一周/.test(js) &&
  /const label = month\.replace\('-', '\.'\) \+ \(bar\.dataset\.est \? ' · 估算' : ''\);/.test(js) &&
  /tip\.innerHTML = `<b>\$\{hm\(total\)\}<\/b><span>\$\{label\}<\/span>`;/.test(js));
ok('A2 时间轴月份间分隔横线已删除（仅保留 padding-top 间距）',
  /\.rp-root \.tl-item:has\(\.tl-month:not\(\.tl-month-ph\)\) \{\s*\/\*[^*]*\*\/\s*padding-top: 18px;\s*\}/.test(rcss) &&
  !/\.rp-root \.tl-item:has\(\.tl-month:not\(\.tl-month-ph\)\) \{[\s\S]*?border-top/.test(rcss));
ok('A3 版本串 style 230 / replay 26 / app 198',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));

console.log('== B 运行时 1440×900 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w === 1440 ? 900 : 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(w === 1440 ? 1500 : 1200);

  // 主界面气泡格式（作为对照基准）
  await p.hover('#lh-weeks .lw-bar:nth-of-type(7)');
  await p.waitForTimeout(250);
  const mainTip = await p.evaluate(() => document.getElementById('lw-tip').querySelector('span').textContent.trim());
  await p.mouse.move(5, 5);

  // 抽屉气泡格式
  await p.click('#lt-list .rank-item[role=button]');
  await p.waitForTimeout(w === 1440 ? 900 : 700);
  const colSel = '#gd-bars .gd-bar-col[data-min]:not([data-min="0"])';
  await p.hover(colSel);
  await p.waitForTimeout(250);
  const gd = await p.evaluate((sel) => {
    const col = document.querySelector(sel);
    const tip = document.getElementById('gd-tip');
    const span = tip.querySelector('span')?.textContent.trim() || '';
    const start = col.dataset.start;
    const end = new Date(Date.parse(start + 'T12:00:00Z') + 6 * 86400000).toISOString().slice(0, 10);
    return {
      span, start, expect: `${start.slice(5)} ~ ${end.slice(5)}`,
      b: tip.querySelector('b')?.textContent, hidden: tip.hidden,
      hasYear: /20\d\d/.test(span), hasQi: /起|那一周/.test(span)
    };
  }, colSel);
  ok('B ' + w + 'px 抽屉气泡第二行为 MM-DD ~ MM-DD、无年份；主界面气泡第 313 轮起为 YYYY.MM',
    !gd.hidden && gd.span === gd.expect && /^\d{2}-\d{2} ~ \d{2}-\d{2}$/.test(gd.span) &&
    !gd.hasYear && !gd.hasQi && /^\d{4}\.\d{2}$/.test(mainTip) &&
    gd.b.length > 0,
    { gdSpan: gd.span, expect: gd.expect, mainTip, b: gd.b });

  if (w === 1440) {
    await p.keyboard.press('Escape');
    await p.waitForTimeout(350);
    await p.click('#steve-replay');
    await p.waitForTimeout(1200);
    const tl = await p.evaluate(() => {
      const months = [...document.querySelectorAll('.tl-item:has(.tl-month:not(.tl-month-ph))')];
      const rows = [...document.querySelectorAll('.tl-item')];
      return {
        monthRows: months.length,
        monthBorders: [...new Set(months.map((m) => getComputedStyle(m).borderTopWidth))],
        monthPads: [...new Set(months.map((m) => getComputedStyle(m).paddingTop))],
        allBorders: [...new Set(rows.map((r) => getComputedStyle(r).borderTopWidth))],
        monthLabels: months.map((m) => m.querySelector('.tl-month')?.textContent.trim()),
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });
    ok('B 1440px 时间轴所有行（含各月份首行）上边框均为 0px，月份间距 18px 仍在',
      tl.monthRows >= 2 && tl.monthBorders.length === 1 && tl.monthBorders[0] === '0px' &&
      tl.allBorders.length === 1 && tl.allBorders[0] === '0px' &&
      tl.monthPads.every((v) => v === '18px') && tl.overflowX === 0, tl);
  }
  await ctx.close();
}
ok('C 零 JS 异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
