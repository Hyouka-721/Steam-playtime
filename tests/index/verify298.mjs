import { V } from '../tools/versions.mjs';
import { clickDay } from '../tools/heatmap-day.mjs';
/*
 * 第 298 轮验证：修复 Black Rose 花体数字「8」右上花饰被裁 + 明细与点阵间距改为 16px
 * 用法：node tests/index/verify298.mjs（需本地服务 8895）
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
const scss = fs.readFileSync('docs/style.css', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const scssNoCmt = scss.replace(/\/\*[\s\S]*?\*\//g, '');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 225 / replay 39',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 大数字绘制区左右扩 .15em 并用负 margin 抵消、渐变剪裁保留',
  /\.lh-value \.lv-h \{[^}]*padding: 0 \.15em;\s*margin: 0 -\.15em;[^}]*background: linear-gradient\(150deg,[^}]*background-clip: text;/.test(scssNoCmt));
ok('A3 明细与点阵间距 16px（padding 0 + margin-top 16px）',
  /\.rp-root \.hx-day \{[^}]*padding: 0;[^}]*margin-top: 16px;/.test(rcssNoCmt));

console.log('== B 运行时 1440×900 与 390×844 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => {
    const h = document.querySelector('.lv-h');
    const u = document.querySelector('.lh-value .lv-u');
    const s = getComputedStyle(h);
    const cv = document.createElement('canvas').getContext('2d');
    cv.font = `${s.fontWeight} ${s.fontSize} "Black Rose"`;
    const m = cv.measureText('1518');
    return {
      text: document.getElementById('c-lifetime').textContent,
      size: parseFloat(s.fontSize),
      padR: parseFloat(s.paddingRight),
      marginR: parseFloat(s.marginRight),
      glyphOverflow: m.actualBoundingBoxRight - m.width,
      clip: s.backgroundClip || s.webkitBackgroundClip,
      hLeft: Math.round(u.getBoundingClientRect().left),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  /* 第 305 轮改判：总时长随每日快照增长，按 meta.lifetime_minutes 实算期望文本 */
  const lifetime = JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8')).stats.lifetime_minutes;
  const wantText = `${Math.floor(lifetime / 60)}h${lifetime % 60}min`;
  ok(`B1 ${w}px 数字 8 字形溢出被绘制区完整覆盖、后续单位零位移`,
    r.text === wantText && r.clip === 'text' &&
    r.padR > 0 && Math.abs(r.padR + r.marginR) < 0.01 &&
    r.padR >= r.glyphOverflow + 2 && r.overflowX === 0, r);

  if (w === 1440) {
    await p.click('#steve-replay');
    await p.waitForTimeout(600);
    await clickDay(p, '2026-12-19');
    await p.waitForTimeout(350);
    const d = await p.evaluate(() => {
      const box = document.getElementById('hx-day');
      const s = document.querySelector('.rp-stack');
      return {
        marginTop: getComputedStyle(box).marginTop,
        gap: Math.round(box.getBoundingClientRect().y - document.getElementById('hx-grid-2').getBoundingClientRect().bottom),
        dayBottom: Math.round(box.getBoundingClientRect().bottom),
        footerTop: Math.round(document.querySelector('.site-footer').getBoundingClientRect().top),
        stackOver: s.scrollHeight - s.clientHeight,
        docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });
    ok('B2 1440 明细与点阵间距精确 16px、零溢出',
      d.marginTop === '16px' && d.gap === 16 && d.dayBottom <= d.footerTop &&
      d.stackOver === 0 && d.docOverflowX === 0, d);
  }
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
