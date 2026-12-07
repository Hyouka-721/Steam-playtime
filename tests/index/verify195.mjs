/* verify195.mjs — 第 195 轮：UI 与动效优化 A1~A5
   契约：
     A1 动效 token：style.css 交互 transition 不再有裸时长 / 裸 ease（豁免钉死的几处）；
     A2 数字滚动按数据版本：countUp 第五参 version + WeakMap，同版本不重滚；
     A3 海报墙 FLIP：.poster 带 view-transition-name、setKind/setSort 走 flipPaint、CSS 伪元素用 token；
     A4 全局 reduced-motion 兜底：style.css 与 watch.css 都有时长归零；
     A5 年报柱滚动驱动：@supports (animation-timeline: view()) 覆盖 st-grow，原动画保留回退。
   用法：node tests/index/verify195.mjs */
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LOCAL = 'http://127.0.0.1:8895/index.html';
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x))); };

const css = fs.readFileSync(ROOT + 'docs/style.css', 'utf8');
const wcss = fs.readFileSync(ROOT + 'docs/watch.css', 'utf8');
const js = fs.readFileSync(ROOT + 'docs/app.js', 'utf8');
const wjs = fs.readFileSync(ROOT + 'docs/watch.js', 'utf8');
const html = fs.readFileSync(ROOT + 'docs/index.html', 'utf8');

ok('A1 版本 style.css?v=187 / app.js?v=162', /style\.css\?v=187/.test(html) && /app\.js\?v=162/.test(html));
ok('A1 token 收敛：交互 transition 无裸时长（豁免 .header-avatar / .site-title / 大动画）',
  (() => {
    const lines = css.split('\n');
    const bad = lines.filter((l, i) => /transition:/.test(l) && !/^\s*\/\*/.test(l) &&
      !/\.45s|\.6s/.test(l) &&
      !lines.slice(Math.max(0, i - 3), i + 1).some((p) => /\.header-avatar|\.site-title|第 56 轮跨页契约/.test(p)) &&
      /\b\d*\.?\d+m?s\b/.test(l));
    return bad.length === 0;
  })(), '理由：A1 把散落的 .15/.18/.2/.25/.3s 收敛到 --t-1/2/3；.header-avatar 的 .18s 由 verify86 跨页契约钉死，豁免');

ok('A2 countUp 带数据版本判断（WeakMap + 第五参 version）',
  /const countVersions = new WeakMap\(\)/.test(js) &&
  /function countUp\(el, to, fmt, asHTML, version\)/.test(js) &&
  /sameVersion/.test(js) &&
  (js.match(/countUp\(\$\('c-lifetime'\)[^\n]*state\.meta\.generated_at\)/g) || []).length === 1,
  '理由：同版本重复渲染直接落地，新快照才重播，避免首屏快照恢复时从 0 重滚');

ok('A3 海报 FLIP：唯一 view-transition-name + flipPaint + CSS 伪元素 token',
  /view-transition-name: poster-' \+ esc\(it\.id\)/.test(wjs) &&
  /function flipPaint\(\)/.test(wjs) &&
  /startViewTransition\(function \(\) \{ paint\(\); \}\)/.test(wjs) &&
  /::view-transition-group\(\*\) \{ animation-duration: var\(--t-2\)/.test(wcss),
  '理由：分类/排序切换时按 appid 做平滑移动，老浏览器/reduced-motion 回退直接 paint');

ok('A4 全局 reduced-motion：两页都有时长归零兜底',
  /@media \(prefers-reduced-motion: reduce\)[\s\S]{0,160}transition-duration: \.01ms !important/.test(css) &&
  /@media \(prefers-reduced-motion: reduce\)[\s\S]{0,160}transition-duration: \.01ms !important/.test(wcss),
  '理由：watch.css 第 171 轮已有，style.css 本轮补齐同款');

ok('A5 年报柱滚动驱动：@supports 覆盖且保留原 st-grow 回退',
  /@supports \(animation-timeline: view\(\)\)/.test(wcss) &&
  /animation-timeline: view\(block\)/.test(wcss) &&
  /@keyframes st-grow/.test(wcss) &&
  /animation: st-grow \.34s/.test(wcss),
  '理由：支持的浏览器随滚动逐根长出，不支持的保持原一次性动画');

// 运行时：海报 view-transition-name 真实写入、唯一；年报柱节点存在
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('http://127.0.0.1:8895/watch.html?v=' + Date.now(), { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForFunction(() => document.querySelectorAll('#w-grid .poster').length > 10, null, { timeout: 30000 });
await page.waitForTimeout(600);
const r = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('#w-grid .poster')];
  const names = cards.map((c) => c.style.viewTransitionName).filter(Boolean);
  return { cards: cards.length, named: names.length, unique: new Set(names).size, hasVT: typeof document.startViewTransition === 'function' };
});
ok('B1 每张海报都写入唯一 view-transition-name', r.cards > 10 && r.named === r.cards && r.unique === r.cards, r);
ok('B2 零 JS 异常', errs.length === 0, errs.slice(0, 3));

console.log(`\n第 195 轮 UI/动效优化：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
