import { V } from '../tools/versions.mjs';
/* 第 282 轮：「STEAM REPLAY」字体再换一次 —— 改用楷体加粗书法字 + 暖棕到橙的渐变填字；
   第 284 轮：「玩了什么」单独改行楷艺术字，眉标仍保留楷体加粗渐变，两者不再同族 */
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
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
/* 第 284 轮改判：主标题换为行楷艺术字，不再与眉标同族（同族断言移至 A3） */
ok('A1 眉标楷体加粗 + 暖色渐变（第 284 轮起与主标题分工）',
  /\.rp-kicker \{[^}]*font-family: 'STKaiti', 'KaiTi', 'STFangsong', serif;[^}]*font-size: 24px;[^}]*font-weight: 700;[^}]*background: linear-gradient\(90deg, #7a3f18 0%, var\(--accent\) 100%\);[^}]*background-clip: text;[^}]*-webkit-text-fill-color: transparent;/.test(rcssNoCmt));
ok('A2 版本串 replay 41', new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html));
/* 第 284 轮改判：「玩了什么」字体按用户要求换为行楷艺术字，眉标仍为楷体加粗渐变 */
ok('A3 玩了什么改行楷艺术字，眉标仍楷体加粗渐变',
  /\.rp-title \{[^}]*font-family: "STXingkai", "华文行楷"/.test(rcssNoCmt) &&
  /\.rp-kicker \{[^}]*font-family: 'STKaiti', 'KaiTi', 'STFangsong', serif;/.test(rcssNoCmt));

console.log('== B 运行时 1440×900 与 390×844 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w === 1440 ? 900 : 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(w === 1440 ? 1300 : 1000);
  await p.click('#steve-replay');
  await p.waitForTimeout(w === 1440 ? 900 : 600);
  const r = await p.evaluate(() => {
    const k = document.querySelector('.rp-kicker');
    const t = document.querySelector('.rp-title');
    const ks = getComputedStyle(k), ts = getComputedStyle(t);
    return {
      text: k.textContent,
      kFont: ks.fontFamily, kWeight: ks.fontWeight, kSize: parseFloat(ks.fontSize),
      kClip: ks.backgroundClip || ks.webkitBackgroundClip, kFill: ks.webkitTextFillColor,
      tFont: ts.fontFamily,
      stackFits: document.querySelector('.rp-stack').scrollHeight <= document.querySelector('.rp-stack').clientHeight + 1,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B ${w}px 楷体渐变眉标 + 行楷主标题生效（第 284 轮改判）`,
    r.text === 'STEAM REPLAY' && r.kFont.includes('STKaiti') && r.kWeight === '700' && r.kSize === 24 &&
    r.kClip === 'text' && r.kFill === 'rgba(0, 0, 0, 0)' && r.tFont.startsWith('STXingkai') &&
    r.overflowX === 0 && (w !== 1440 || r.stackFits), r);
}
ok('B 零页面异常', errs.length === 0, errs);

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
