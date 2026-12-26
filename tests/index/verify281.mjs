import { V } from '../tools/versions.mjs';
/* 第 281/282 轮：眉标精简为「STEAM REPLAY」（删除「 · 年度汇总」）；字体先换 Georgia 斜体，第 282 轮再换楷体加粗渐变 */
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
ok('A1 眉标仅 STEAM REPLAY，无「年度汇总」残留',
  /<p class="rp-kicker">STEAM REPLAY<\/p>/.test(html) && !/年度汇总/.test(html));
ok('A2 眉标改用楷体加粗渐变、不再使用 Black Rose / Georgia',
  /\.rp-kicker \{[^}]*font-family: 'STKaiti', 'KaiTi', 'STFangsong', serif;[^}]*font-weight: 700;[^}]*background-clip: text;/.test(rcssNoCmt) &&
  !/\.rp-kicker \{[^}]*(Black Rose|Georgia)/.test(rcssNoCmt));
ok('A3 版本串 replay 41', new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html));

console.log('== B 运行时 1440×900 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1300);
await p.click('#steve-replay');
await p.waitForTimeout(900);
const r = await p.evaluate(() => {
  const k = document.querySelector('.rp-kicker');
  const cs = getComputedStyle(k);
  const stack = document.querySelector('.rp-stack');
  return {
    text: k.textContent,
    font: cs.fontFamily,
    weight: cs.fontWeight,
    clip: cs.backgroundClip || cs.webkitBackgroundClip,
    size: parseFloat(cs.fontSize),
    headH: Math.round(document.querySelector('.rp-summary-head').getBoundingClientRect().height),
    stackFits: stack.scrollHeight <= stack.clientHeight + 1,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 眉标文案、楷体加粗渐变与排版均生效',
  r.text === 'STEAM REPLAY' && r.font.includes('STKaiti') && !r.font.includes('Black Rose') && !r.font.includes('Georgia') &&
  r.weight === '700' && r.clip === 'text' && r.size === 24 && r.stackFits && r.overflowX === 0, r);
ok('B2 零页面异常', errs.length === 0, errs);

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
