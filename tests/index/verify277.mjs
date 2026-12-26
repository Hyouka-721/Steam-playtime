import { V } from '../tools/versions.mjs';
/* 第 277 轮：时间轴周间距统一
 *  · 常规相邻两周：16px（第 314 轮由 15px 调整）
 *  · 跨月：只保留月份顶部 18px（不再叠加常规 12px）
 *  · 「游戏时长突破 Xh」所在周：底部留白 2px（跨月时为 18px）
 *  · 左列不参与行高计算，确保不同高度卡片的周之间间距一致；月份标题下移避免与上一周周时长贴紧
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
const rcss = fs.readFileSync('docs/replay.css', 'utf8');

console.log('== A 静态 ==');
ok('A1 常规底部留白 16px（第 314 轮）', /\.rp-root \.tl-body \{ padding: 0 0 16px 2px; \}/.test(rcss));
ok('A2 里程碑周 2px、跨月前一周 0px（仅保留 18px）',
  /\.rp-root \.tl-item:has\(\.tl-milestone\) \.tl-body \{ padding-bottom: 2px; \}/.test(rcss) &&
  /\.rp-root \.tl-item:has\(\+ \.tl-item \.tl-month:not\(\.tl-month-ph\)\) \.tl-body \{ padding-bottom: 0; \}/.test(rcss) &&
  /\.rp-root \.tl-item:has\(\.tl-month:not\(\.tl-month-ph\)\) \{\s*\/\*[^*]*\*\/\s*padding-top: 18px;\s*\}/.test(rcss));
ok('A3 左列不参与行高计算且月份行左列顶部内边距 3px',
  /\.rp-root \.tl-left \{[^}]*height: 0;/.test(rcss) &&
  /\.rp-root \.tl-item:has\(\.tl-month:not\(\.tl-month-ph\)\) \.tl-left \{ padding-top: 3px; \}/.test(rcss));
ok('A3b 方案二：左列顶部内边距 0、周时长 margin-top 0 / line-height 1.05',
  /\.rp-root \.tl-left \{ padding: 0 4px 0 0; height: 0; \}/.test(rcss) &&
  /\.rp-root \.tl-week-total \{[^}]*margin-top: 0; line-height: 1\.05;/.test(rcss));
ok('A3c 无月份标题的周隐藏占位并把周区间上移到圆点水平线',
  /\.rp-root \.tl-month-ph \{ display: none; \}/.test(rcss) &&
  /\.rp-root \.tl-month-ph \+ \.tl-week \{ margin-top: 6px; \}/.test(rcss));
ok('A4 版本串 replay 41', new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html));

console.log('== B 运行时 1440×900 与 390×844 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w === 1440 ? 900 : 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(w === 1440 ? 1400 : 1000);
  await p.click('#steve-replay');
  await p.waitForTimeout(1100);
  const r = await p.evaluate(() => {
    const items = [...document.querySelectorAll('#rp-sec-timeline .tl-item')];
    const bad = [];
    const tight = [];
    const freq = {};
    for (let i = 0; i < items.length - 1; i++) {
      const a = items[i], n = items[i + 1];
      const last = a.querySelector('.tl-body').lastElementChild.getBoundingClientRect();
      const first = n.querySelector('.tl-body').firstElementChild.getBoundingClientRect();
      const gap = +(first.top - last.bottom).toFixed(1);
      const monthNext = !!n.querySelector('.tl-month:not(.tl-month-ph)');
      const ms = !!a.querySelector('.tl-milestone');
      const exp = monthNext ? 18 : (ms ? 2 : 16);
      const key = (monthNext ? '跨月' : ms ? '里程碑' : '常规') + ':' + gap;
      freq[key] = (freq[key] || 0) + 1;
      if (Math.abs(gap - exp) > 0.6) bad.push({ i: i + 1, gap, exp, monthNext, ms });
      const prevTotal = a.querySelector('.tl-week-total').getBoundingClientRect();
      const nextTitle = monthNext
        ? n.querySelector('.tl-month:not(.tl-month-ph)').getBoundingClientRect()
        : n.querySelector('.tl-week').getBoundingClientRect();
      const space = +(nextTitle.top - prevTotal.bottom).toFixed(1);
      if (space < 4) tight.push({ i: i + 1, space });
    }
    let noMonthMaxDelta = 0;
    for (const it of items) {
      if (it.querySelector('.tl-month:not(.tl-month-ph)')) continue;
      const wk = it.querySelector('.tl-week').getBoundingClientRect();
      const dot = it.querySelector('.tl-dot').getBoundingClientRect();
      const d = Math.abs((wk.top + wk.bottom) / 2 - (dot.top + dot.bottom) / 2);
      if (d > noMonthMaxDelta) noMonthMaxDelta = d;
    }
    return {
      rows: items.length, bad, tight, freq, noMonthMaxDelta: +noMonthMaxDelta.toFixed(1),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  ok(`B ${w}px 全部 ${r.rows} 周：常规 16 / 跨月 18 / 里程碑 2`, r.bad.length === 0, { freq: r.freq, bad: r.bad.slice(0, 5) });
  ok(`B ${w}px 左列文字无贴紧或重叠`, r.tight.length === 0, r.tight.slice(0, 5));
  ok(`B ${w}px 无月份周的周区间与圆点中心对齐（偏差 <= 1px）`, r.noMonthMaxDelta <= 1, { maxDelta: r.noMonthMaxDelta });
  ok(`B ${w}px 零横向溢出`, r.overflowX === 0, { overflowX: r.overflowX });
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
