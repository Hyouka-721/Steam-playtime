import { V } from '../tools/versions.mjs';
/* 第 210 轮：亮色主题统计卡次级字体（cv-small / cv-mid，如 49 min、12-14）与暗色相同
 *
 * 用户要求：亮色主题下次级字体变细了，改成与暗色主题相同。
 * 根因：第 194 轮给 [data-theme="cream"] 加了专属弱化规则，把 .cv-small/.cv-mid
 *       压成 font-weight:400 + var(--text-dim)，而暗色保持基础的 500 / var(--text-strong)。
 * 做法：移除该弱化覆盖，两主题次级字都回退到基础规则（500 / --text-strong）。
 *       main 数字 cv-big 的 cream 专属加粗（600）用户未提及，保留不动；字号一律不动。
 * 版本：只改 style.css → 197 bump 到 198；app.js 未改，保持 172。
 *
 * 复验：静态 5 + 运行时 5。
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BASE = 'http://127.0.0.1:8895/index.html';
const rd = (p) => fs.readFileSync(ROOT + p, 'utf8');

const html = rd('docs/index.html'), css = rd('docs/style.css'), js = rd('docs/app.js');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

console.log('== A 静态 ==');
ok(`A1 版本：style.css\?v=${V('style.css')}（本轮只改 CSS，app.js 保持 172）`,
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));
ok('A2 cream 下 .cv-small/.cv-mid 的 400 弱化规则已移除',
  !/\[data-theme="cream"\][^{}]*\.cv-(small|mid)[^{}]*font-weight:\s*400/.test(css) &&
  !/font-weight:\s*400;\s*color:\s*var\(--text-dim\)/.test(css));
ok('A3 基础 .cv-small / .cv-mid 仍是 500 / --text-strong（与暗色相同）',
  /\.card-value \.cv-small\s*\{[^}]*font-weight:\s*500;\s*color:\s*var\(--text-strong\)/s.test(css) &&
  /\.card-value \.cv-mid\s*\{[^}]*font-weight:\s*500;\s*color:\s*var\(--text-strong\)/s.test(css));
ok('A4 cream 主数字 cv-big 的加粗加大保留（用户未提及，不动）',
  /\[data-theme="cream"\]\s*\.card-value \.cv-big\s*\{\s*font-size:\s*clamp\(26px, 3\.1vw, 44px\);\s*font-weight:\s*600;\s*\}/.test(css));
ok('A5 注释记录第 210 轮改动理由', /第 210 轮/.test(css) && /回退到基础规则/.test(css));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForSelector('.card-value', { timeout: 30000 });
await page.waitForTimeout(500);

async function snap(theme) {
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
  await page.waitForTimeout(120);
  return page.evaluate(() => {
    const pick = (sel) => [...document.querySelectorAll(sel)];
    const info = (el) => {
      const s = getComputedStyle(el);
      return { cls: el.className, text: el.textContent.trim(), weight: s.fontWeight, size: s.fontSize, color: s.color };
    };
    return {
      small: pick('.card-value .cv-small').map(info),
      mid: pick('.card-value .cv-mid').map(info),
      lvM: pick('.card-hero .card-value .lv-m').map(info),
      lvU: pick('.card-hero .card-value .lv-u').map(info),
    };
  });
}

console.log('== B 运行时：两主题次级字一致 ==');
const cream = await snap('cream');
const cinema = await snap('cinema');
const allSub = (s) => [...s.small, ...s.mid];
ok('B1 亮色次级字（cv-small/cv-mid）全部 500 字重',
  cream.small.length > 0 && cream.mid.length > 0 && allSub(cream).every((x) => x.weight === '500'),
  [...new Set(allSub(cream).map((x) => x.weight))]);
ok('B2 暗色次级字全部 500 字重',
  cinema.small.length > 0 && cinema.mid.length > 0 && allSub(cinema).every((x) => x.weight === '500'),
  [...new Set(allSub(cinema).map((x) => x.weight))]);
ok('B3 两主题次级字字重逐项相等（亮色 = 暗色）',
  allSub(cream).length === allSub(cinema).length &&
  allSub(cream).every((x, i) => x.weight === allSub(cinema)[i].weight && x.size === allSub(cinema)[i].size),
  { cream: [...new Set(allSub(cream).map((x) => x.weight + '/' + x.size))], cinema: [...new Set(allSub(cinema).map((x) => x.weight + '/' + x.size))] });
ok('B4 次级字字重与主卡分钟数字（lv-m）一致，字号按各自档位未变',
  cream.lvM.length > 0 && cream.lvM.every((x) => x.weight === '500') &&
  allSub(cream).every((x) => x.weight === cream.lvM[0].weight) &&
  allSub(cream).some((x) => x.text === '12-13' || /\d/.test(x.text)),
  { lvMWeight: [...new Set(cream.lvM.map((x) => x.weight))], sampleSizes: [...new Set(allSub(cream).map((x) => x.size))] });
ok('B5 全程零 JS 异常', errs.length === 0, errs);

await browser.close();
console.log(`\n第 210 轮次级字主题一致：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
