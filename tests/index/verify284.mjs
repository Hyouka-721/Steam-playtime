import { V } from '../tools/versions.mjs';
/*
 * 第 284 轮验证：「玩了什么」改行楷艺术字，渐变光影与下方曲线不变
 * 用法：node tests/index/verify284.mjs（需本地服务 8895）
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
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 224 / replay 28',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 玩了什么改用行楷艺术字族、字重 400',
  /\.rp-title \{[^}]*font-family: "STXingkai", "华文行楷", "Xingkai SC", "Kaiti SC", "STKaiti", "KaiTi", "楷体", serif;[^}]*font-weight: 400;/.test(rcssNoCmt));
ok('A3 渐变光影原样保留',
  /\.rp-title \{[^}]*background: linear-gradient\(105deg, #2a1a10 0%, #6b3a18 45%, var\(--accent\) 100%\);[^}]*-webkit-background-clip: text;[^}]*background-clip: text;[^}]*-webkit-text-fill-color: transparent;[^}]*filter: drop-shadow\(0 1px 0 rgba\(255, 253, 248, \.7\)\) drop-shadow\(0 3px 6px rgba\(190, 100, 35, \.14\)\);/.test(rcssNoCmt));
ok('A4 下方手绘曲线原样保留',
  /\.rp-title::after \{[^}]*bottom: -5px;[^}]*height: 8px;[^}]*data:image\/svg\+xml[^}]*stroke='%23d9762f'/.test(rcssNoCmt));
ok('A5 眉标与点阵下钻未受牵连',
  /\.rp-kicker \{[^}]*font-family: 'STKaiti', 'KaiTi', 'STFangsong', serif;/.test(rcssNoCmt) &&
  /\.rp-root \.hx-c\[role="button"\] \{ cursor: pointer; \}/.test(rcssNoCmt));

console.log('== B 运行时 1440×900 与 390×844 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w === 1440 ? 900 : 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);
  await p.click('#steve-replay');
  await p.waitForTimeout(700);
  const r = await p.evaluate(() => {
    const t = document.querySelector('.rp-title');
    const s = getComputedStyle(t), u = getComputedStyle(t, '::after');
    const tr = t.getBoundingClientRect();
    return {
      text: t.textContent,
      font: s.fontFamily,
      weight: s.fontWeight,
      size: parseFloat(s.fontSize),
      bg: s.backgroundImage,
      clip: s.backgroundClip || s.webkitBackgroundClip,
      fill: s.webkitTextFillColor,
      filter: s.filter,
      transform: s.transform,
      curve: u.backgroundImage,
      curveH: parseFloat(u.height),
      curveBottom: u.bottom,
      titleBottom: Math.round(tr.bottom),
      stackFits: document.querySelector('.rp-stack').scrollHeight <= document.querySelector('.rp-stack').clientHeight + 1,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B ${w}px 行楷艺术字 + 渐变光影 + 下方曲线全部生效`,
    r.text === '玩了什么' && r.font.startsWith('STXingkai') && r.font.includes('华文行楷') && r.weight === '400' &&
    r.size >= 40 && r.bg.includes('linear-gradient') && r.clip === 'text' && r.fill === 'rgba(0, 0, 0, 0)' &&
    (r.filter.match(/drop-shadow/g) || []).length === 2 &&
    r.curve.includes('data:image/svg+xml') && r.curve.includes('%23d9762f') &&
    r.curveH === 8 && r.curveBottom === '-5px' && r.transform !== 'none' &&
    r.overflowX === 0 && (w !== 1440 || r.stackFits), r);
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
