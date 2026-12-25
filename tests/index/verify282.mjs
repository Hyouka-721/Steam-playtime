/* 第 282 轮：「STEAM REPLAY」字体再换一次 —— 改用与「玩了什么」同族的楷体加粗书法字 + 暖棕到橙的渐变填字 */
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
ok('A1 眉标与主标题同属楷体书法字族、暖色渐变',
  /\.rp-kicker \{[^}]*font-family: 'STKaiti', 'KaiTi', 'STFangsong', serif;[^}]*font-size: 24px;[^}]*font-weight: 700;[^}]*background: linear-gradient\(90deg, #7a3f18 0%, var\(--accent\) 100%\);[^}]*background-clip: text;[^}]*-webkit-text-fill-color: transparent;/.test(rcssNoCmt) &&
  /\.rp-title \{[^}]*font-family: 'STKaiti', 'KaiTi', 'STFangsong'/.test(rcssNoCmt));
ok('A2 版本串 replay 26', /replay\.css\?v=26/.test(html));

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
      sameFamily: ks.fontFamily.split(',')[0] === ts.fontFamily.split(',')[0],
      stackFits: document.querySelector('.rp-stack').scrollHeight <= document.querySelector('.rp-stack').clientHeight + 1,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B ${w}px 楷体渐变眉标生效且与主标题同族`,
    r.text === 'STEAM REPLAY' && r.kFont.includes('STKaiti') && r.kWeight === '700' && r.kSize === 24 &&
    r.kClip === 'text' && r.kFill === 'rgba(0, 0, 0, 0)' && r.sameFamily &&
    r.overflowX === 0 && (w !== 1440 || r.stackFits), r);
}
ok('B 零页面异常', errs.length === 0, errs);

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
