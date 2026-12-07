/* verify196.mjs — 第 196 轮：B9 页内共享元素过渡
   契约：
     ① 静态：switchView 支持 fromCard 标记，五张卡点击都传 fromCard:true；
     ② CSS 有 ::view-transition-group(vt-shared) 用 token 曲线，old/new(root) 不变；
     ③ 运行时：点卡片切视图后仍正确显示对应 view、VT 名字已清理（不留残留）；
     ④ 深链 / hashchange 等无源卡片路径不受影响、零 JS 异常。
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

ok('A1 版本 style.css?v=187 / app.js?v=162', /style\.css\?v=187/.test(html) && /app\.js\?v=162/.test(html));
ok('A2 switchView 支持 fromCard，srcCard/dstPanel 都挂 vt-shared 且结束清理',
  /function switchView\(v, opts = \{\}\)/.test(js) &&
  /opts\.fromCard \? \$\(`card-\$\{v\}`\)/.test(js) &&
  /viewTransitionName = 'vt-shared'/.test(js) &&
  /srcCard\.style\.viewTransitionName = ''/.test(js),
  '理由：只有卡片点击才挂共享元素，VT 结束后清名，深链不受影响');
ok('A3 五张卡的点击绑定都传 fromCard:true',
  (js.match(/switchView\('(?:lifetime|recent|ach|timeline|data)', \{ fromCard: true \}\)/g) || []).length >= 5,
  '理由：B9 要覆盖全部五张统计卡');
ok('A4 CSS 有 vt-shared 动画规则，old/new(root) 时长不变',
  /::view-transition-group\(vt-shared\) \{ animation-duration: \.42s; animation-timing-function: var\(--ease\); \}/.test(css) &&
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

// 点成就卡 → 应切到 ach 视图，且 VT 结束后名字清空
await page.click('#card-ach');
await page.waitForTimeout(900);
const r1 = await page.evaluate(() => ({
  view: document.querySelector('.view.active')?.id,
  cardName: document.getElementById('card-ach')?.style.viewTransitionName || '',
  panelName: document.querySelector('#view-ach .panel')?.style.viewTransitionName || '',
  namesInDom: [...document.querySelectorAll('[style*="view-transition-name"]')].length,
}));
ok('B1 点成就卡切到 ach 视图、VT 名字已清理',
  r1.view === 'view-ach' && r1.cardName === '' && r1.panelName === '' && r1.namesInDom === 0, r1);

// 点数据卡 → 切到 data 视图，名字同样清理
await page.click('#card-data');
await page.waitForTimeout(900);
const r2 = await page.evaluate(() => ({
  view: document.querySelector('.view.active')?.id,
  namesInDom: [...document.querySelectorAll('[style*="view-transition-name"]')].length,
}));
ok('B2 再点数据卡切到 data 视图、零名字残留', r2.view === 'view-data' && r2.namesInDom === 0, r2);

// hash 深链直达：无源卡片，仍能切视图且无残留（applyHash 接受 '#ach' 格式）
await page.goto(LOCAL + '#ach', { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(900);
const r3 = await page.evaluate(() => ({
  view: document.querySelector('.view.active')?.id,
  namesInDom: [...document.querySelectorAll('[style*="view-transition-name"]')].length,
}));
ok('B3 hash 深链仍能切视图、无共享名字（不走 B9）', r3.view === 'view-ach' && r3.namesInDom === 0, r3);
ok('B4 零 JS 异常', errs.length === 0, errs.slice(0, 3));

console.log(`\n第 196 轮 B9 共享元素：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
