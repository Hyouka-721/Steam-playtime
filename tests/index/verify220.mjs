import { V } from '../tools/versions.mjs';
/* 第 220 轮：精简代码 + 流畅度微优化
 *   ① 清除残留的 .seg 死规则（select 声明原样保留，视觉零变化）
 *   ② 热力图 tooltip 同格去重：同一 .hx-c 内 mouseover 不再反复写 innerHTML + 强制同步布局
 *   ③ 实测否决 content-visibility / contain 等常见手段（对本站无益甚至制造长任务）
 * 判据：静态 5 + 运行时 5 = 10 条。
 * 用法：node tests/index/verify220.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const css = rd('style.css');
const js = rd('app.js') + '\n' + rd('replay.js');
const html = rd('index.html');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
ok(`A1 版本 style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}`,
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));
ok('A2 .seg 死规则已清除（无活跃 .seg 选择器，注释除外）',
  !/^\s*\.seg[\s{]/m.test(css) && !/,\s*\.seg\b/.test(css), {
    activeSel: (css.match(/^\s*\.seg[\s{]/gm) || []).length,
  });
ok('A3 select 声明原样保留（共享声明未误删）',
  /select \{\s*background: var\(--sunken\)/.test(css) && /select:hover \{ border-color: var\(--border-hi\); \}/.test(css));
ok('A4 tooltip 同格去重守卫存在',
  /if \(!tip\.hidden && state\.hxTipDate === ds\) return;/.test(js) &&
  /state\.hxTipDate = ds;/.test(js));
ok('A5 hxTipHide 清除守卫标记（重绘后失效）',
  /function hxTipHide\(\) \{[\s\S]*?state\.hxTipDate = null;[\s\S]*?\}/.test(js));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
console.log('== B 运行时（1440）==');
const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
const BASE = 'http://127.0.0.1:8895/index.html?t=' + Date.now();
await p.goto(BASE, { waitUntil: 'load', timeout: 40000 });
await p.click('#card-recent');
await p.waitForSelector('#hx-grid .hx-c[data-date]', { timeout: 20000 });

const r = await p.evaluate(async () => {
  const cells = [...document.querySelectorAll('#hx-grid .hx-c[data-date]')];
  const tip = document.getElementById('hx-tip');
  tip.hidden = true;
  let writes = 0;
  new MutationObserver(() => writes++).observe(tip, { childList: true, subtree: true });
  const flush = () => new Promise((res) => setTimeout(res, 0));
  for (let i = 0; i < 20; i++) cells[0].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  await flush();
  const sameWrites = writes;
  if (cells[1]) cells[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  await flush();
  const switchWrites = writes;
  return {
    cells: cells.length,
    sameWrites,
    switchWrites,
    visible: !tip.hidden,
    text: (tip.textContent || '').slice(0, 30),
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
});
ok('B1 热力图 365 格仍全渲染', r.cells === 365, { cells: r.cells });
ok('B2 同格 20 次 mouseover 只写 1 次（去重生效）', r.sameWrites === 1, { sameWrites: r.sameWrites });
ok('B3 换格后写入第 2 次（切换仍即时响应）', r.switchWrites === 2, { switchWrites: r.switchWrites });
ok('B4 气泡可见且含日期文案（行为未破坏）', r.visible && /年/.test(r.text), { text: r.text });
ok('B5 无横向溢出、无页面异常', !r.overflow && errs.length === 0, { overflow: r.overflow, errs: errs.slice(0, 3) });

console.log(`\n第 220 轮 Index 侧：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
