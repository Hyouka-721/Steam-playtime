import { V } from '../tools/versions.mjs';
/* 第 219 轮：设计纪律落地（结合 Stripe / Apple / Tesla DESIGN.md）
 *   Index 侧：
 *     ① .btn 补 Apple 式按压反馈 scale(.96) + focus-visible 焦点环
 *     ② 圆角五档 token（--r-xs/sm/md/lg/pill）与 watch.css 同名同值
 *     ③ .card 的 14px（第200轮用户选定）保留不动，数字 600 粗大（第194轮）保留不动
 * 判据：静态 7 + 运行时 3 = 10 条。
 * 用法：node tests/index/verify219.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const css = rd('style.css');
const html = rd('index.html');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
ok(`A1 版本 style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}（本轮只改 css）`,
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));
ok('A2 .btn 按压反馈 + 焦点环',
  /\.btn:active \{ transform: scale\(\.96\); \}/.test(css) &&
  /\.btn:focus-visible \{ outline: 2px solid var\(--accent\); outline-offset: 3px; \}/.test(css));
const tokens = rd('tokens.css');
ok('A3 圆角五档 token 统一收敛在 tokens.css（6/8/12/18/999）',
  /--r-xs: 6px;/.test(tokens) && /--r-sm: 8px;/.test(tokens) &&
  /--r-md: 12px;/.test(tokens) && /--r-lg: 18px;/.test(tokens) &&
  /--r-pill: 999px;/.test(tokens));
ok('A4 .btn 圆角接入 token（等价值，视觉零变化）',
  /\.btn \{[^}]*border-radius: var\(--r-sm\)/.test(css));
ok('A5 第200轮 .card 14px 保留（calc(var(--radius) + 4px)）',
  /\.card \{ border-radius: calc\(var\(--radius\) \+ 4px\); \}/.test(css));
ok('A6 第194轮 cream 数字 600 粗大保留（未改用户选定方案）',
  /\[data-theme="cream"\] \.card-value \.cv-big \{ font-size: clamp\(26px, 3\.1vw, 44px\); font-weight: 600; \}/.test(css));
ok('A7 reduced-motion 全局兜底仍在（P0-3 已覆盖，未重复添加）',
  /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?transition-duration: \.01ms !important/.test(css));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
console.log('== B 运行时（1440）==');
const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(BASE_URL(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.card').length >= 5, null, { timeout: 20000 });
function BASE_URL() { return 'http://127.0.0.1:8895/index.html?t=' + Date.now(); }

const m = await p.evaluate(() => {
  const cs = getComputedStyle(document.documentElement);
  const btn = document.querySelector('.btn');
  return {
    rsm: cs.getPropertyValue('--r-sm').trim(),
    btnRadius: btn ? getComputedStyle(btn).borderRadius : 'n/a',
    cardCount: document.querySelectorAll('.card').length,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1
  };
});
ok('B1 token 解析为 8px、按钮圆角仍 8px（视觉零变化）', m.rsm === '8px' && m.btnRadius === '8px', m);
ok('B2 统计卡仍 5 张', m.cardCount >= 5, { count: m.cardCount });
ok('B3 无横向溢出、无页面异常', !m.overflow && errs.length === 0, { overflow: m.overflow, errs: errs.slice(0, 3) });

console.log(`\n第 219 轮 Index 侧：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
