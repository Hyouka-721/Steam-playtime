import { V } from '../tools/versions.mjs';
/* verify196.mjs — 第 196 轮 B9 共享元素；第 197 轮按用户要求整轮回退
   现契约（回退后）：
     ① app.js 无 fromCard / vt-shared，switchView 恢复原 view-fade 路径；
     ② style.css 无 vt-shared 规则，old/new(root) 时长不变；
     ③ 运行时点卡片仍能正确切视图、零 view-transition-name 残留、零 JS 异常；
     ④ 深链 #ach 仍能切视图。
   用法：node tests/index/verify196.mjs */
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LOCAL = 'http://127.0.0.1:8895/index.html';
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x))); };

const js = fs.readFileSync(ROOT + 'docs/app.js', 'utf8');
const css = fs.readFileSync(ROOT + 'docs/style.css', 'utf8');
const html = fs.readFileSync(ROOT + 'docs/index.html', 'utf8');

ok(`A1 版本 style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}`, new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));
ok('A2 B9 已回退：无 fromCard / vt-shared 残留',
  !/fromCard/.test(js) && !/vt-shared/.test(js) && !/vt-shared/.test(css),
  '理由：用户反馈第 196 轮共享元素效果不佳，第 197 轮整轮回退');
ok('A3 switchView 恢复原 VT 路径（单 run 回调 + state.vt 清理）',
  /const t = document\.startViewTransition\(run\);/.test(js) &&
  /Promise\.resolve\(t\.finished\)\.catch\(\(\) => \{\}\)\.then\(\(\) => \{ state\.vt = null; \}\)/.test(js));
ok('A4 old/new(root) 时长仍 0.18/0.24s',
  /::view-transition-old\(root\) \{ animation-duration: \.18s; \}/.test(css) &&
  /::view-transition-new\(root\) \{ animation-duration: \.24s; \}/.test(css));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(LOCAL + '?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForFunction(() => document.querySelectorAll('#cards .card-nav').length === 5, null, { timeout: 20000 });
await page.waitForTimeout(800);

await page.click('#card-ach');
await page.waitForTimeout(900);
const r1 = await page.evaluate(() => ({
  view: document.querySelector('.view.active')?.id,
  namesInDom: [...document.querySelectorAll('[style*="view-transition-name"]')].length,
}));
ok('B1 点成就卡切到 ach 视图、零共享名字', r1.view === 'view-ach' && r1.namesInDom === 0, r1);

await page.goto(LOCAL + '#ach', { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(900);
const r2 = await page.evaluate(() => ({
  view: document.querySelector('.view.active')?.id,
  namesInDom: [...document.querySelectorAll('[style*="view-transition-name"]')].length,
}));
ok('B2 hash 深链 #ach 仍能切视图、零残留', r2.view === 'view-ach' && r2.namesInDom === 0, r2);
ok('B3 零 JS 异常', errs.length === 0, errs.slice(0, 3));

console.log(`\n第 196 轮（已回退）：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
