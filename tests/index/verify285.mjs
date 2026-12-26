import { V } from '../tools/versions.mjs';
/*
 * 第 285 轮验证：放大「玩了什么」字号 + 当日明细去背景去框 + 收紧点阵列间距消除横向滚动条
 * 用法：node tests/index/verify285.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};

const html = fs.readFileSync('docs/index.html', 'utf8');
const app = fs.readFileSync('docs/app.js', 'utf8') + '\n' + fs.readFileSync('docs/replay.js', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 224 / replay 29',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 玩了什么字号放大、行楷与光影曲线仍保留',
  /\.rp-title \{[^}]*font-size: clamp\(48px, 5vw, 68px\);/.test(rcssNoCmt) &&
  /font-family: "STXingkai", "华文行楷"/.test(rcssNoCmt) &&
  /background: linear-gradient\(105deg, #2a1a10 0%, #6b3a18 45%, var\(--accent\) 100%\);/.test(rcssNoCmt) &&
  /\.rp-title::after \{[^}]*stroke='%23d9762f'/.test(rcssNoCmt));
/* 第 296 轮改判：日期头与周几标签已删除，只保留透明无框的游戏列表 */
ok('A3 当日明细去背景填充与外框（无日期头）',
  /\.rp-root \.hx-day \{[^}]*background: transparent !important;[^}]*border: 0 !important;[^}]*border-radius: 0 !important;[^}]*box-shadow: none !important;/.test(rcssNoCmt) &&
  !/\.rp-root \.hx-day-head/.test(rcssNoCmt) && !/\.rp-root \.hx-dow-tag/.test(rcssNoCmt));
ok('A4 点阵收紧列距且展开后按新宽度重算',
  /const denom = cols \+ 0\.7 \* spaces \+ 0\.80 \* \(total - 1\);/.test(app) &&
  /Math\.min\(24, W \/ denom\)/.test(app) &&
  /function renderHxDay\(\)[\s\S]*?hxFit\(c, s\)/.test(app));

console.log('== B 运行时 1440×900 与 1080×600（含 10px 滚动条） ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [1080, 600]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  // 模拟 Windows 传统滚动条占宽，复现展开后左列出现竖向滚动条的场景
  await p.addStyleTag({ content: '.rp-stack::-webkit-scrollbar{width:10px}' });
  await p.waitForTimeout(1100);
  await p.click('#steve-replay');
  await p.waitForTimeout(700);
  const before = await p.evaluate(() => {
    const s = document.querySelector('.rp-stack'), r = document.getElementById('hx-root');
    const t = document.querySelector('.rp-title');
    return {
      titleSize: parseFloat(getComputedStyle(t).fontSize),
      stackFits: s.scrollHeight <= s.clientHeight + 1,
      stackW: s.clientWidth, stackScrollW: s.scrollWidth,
      rootW: r.clientWidth, rootScrollW: r.scrollWidth,
      hx: parseFloat(getComputedStyle(r).getPropertyValue('--hx')),
      gap: parseFloat(getComputedStyle(r).getPropertyValue('--hx-gap'))
    };
  });
  ok(`B ${w}px 标题 ${w === 1440 ? '68px' : '≥54px'} 且默认态无横向溢出`,
    before.titleSize === (w === 1440 ? 68 : 54) &&
    before.stackScrollW === before.stackW && before.rootScrollW === before.rootW &&
    (w !== 1440 || before.stackFits), before);

  // 选一个当天有游玩记录的日期，确保展开后能看到游戏行
  const target = await p.evaluate(() => {
    const c = [...document.querySelectorAll('#hx-root .hx-c[data-date][role="button"]')]
      .find((x) => /当天 \d+ min，查看当天游戏/.test(x.getAttribute('aria-label') || ''));
    return c ? c.dataset.date : null;
  });
  const cell = p.locator(`#hx-root .hx-c[data-date="${target}"][role="button"]`);
  await cell.click();
  await p.waitForTimeout(400);
  const after = await p.evaluate(() => {
    const s = document.querySelector('.rp-stack'), r = document.getElementById('hx-root');
    const d = document.getElementById('hx-day'), ds = getComputedStyle(d);
    return {
      hidden: d.hidden,
      rows: d.querySelectorAll('.hx-row').length,
      bg: ds.backgroundColor, border: ds.borderTopWidth, radius: ds.borderTopLeftRadius,
      shadow: ds.boxShadow,
      stackW: s.clientWidth, stackScrollW: s.scrollWidth,
      rootW: r.clientWidth, rootScrollW: r.scrollWidth,
      gap: parseFloat(getComputedStyle(r).getPropertyValue('--hx-gap')),
      docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B ${w}px 展开明细无背景无框、列距收紧且零横向滚动条`,
    !after.hidden && after.rows > 0 &&
    after.bg === 'rgba(0, 0, 0, 0)' && after.border === '0px' &&
    after.radius === '0px' && after.shadow === 'none' &&
    after.stackScrollW === after.stackW && after.rootScrollW === after.rootW &&
    /* 第 287 轮改判：缩小点后间距相应变宽（1440≈7.6 / 1080≈11.4），仍铺满零溢出 */
    after.docOverflowX === 0 && after.gap <= (w === 1440 ? 11 : 15), after);
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
