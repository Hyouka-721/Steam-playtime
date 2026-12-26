import { V } from '../tools/versions.mjs';
/* 第 280/281/282 轮：「STEAM REPLAY」「玩了什么」艺术字（第 282 轮眉标换楷体渐变）
 *  · 眉标与主标题同为楷体书法字族 + 暖色渐变，中文配笔刷下划线；
 *  · 主标题暖金渐变填字 + 手绘笔刷下划线，两行轻微手写倾斜；
 *  · 仅改 replay.css，DOM 文案与结构保持不变，桌面固定布局一屏不溢出。
 */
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
ok('A1 两处标题 DOM 文案与结构未变',
  /<p class="rp-kicker">STEAM REPLAY<\/p>/.test(html) &&
  /<h2 class="rp-title">玩了什么<\/h2>/.test(html));
ok('A2 眉标用楷体加粗 + 暖色渐变、块级两行排布并轻微倾斜',
  /\.rp-kicker \{[^}]*font-family: 'STKaiti', 'KaiTi', 'STFangsong', serif;[^}]*font-size: 24px;[^}]*font-weight: 700;[^}]*background-clip: text;[^}]*-webkit-text-fill-color: transparent;[^}]*transform: rotate\(-1deg\);/.test(rcssNoCmt));
/* 第 284 轮改判：用户要求「玩了什么」改行楷艺术字，渐变光影与下方曲线原样保留 */
ok('A3 主标题改行楷艺术字 + 暖金渐变填字 + 手绘笔刷下划线（第 284 轮）',
  /\.rp-title \{[^}]*font-family: "STXingkai", "华文行楷", "Xingkai SC", "Kaiti SC", "STKaiti", "KaiTi", "楷体", serif;[^}]*background: linear-gradient\(105deg,[^}]*background-clip: text;[^}]*-webkit-text-fill-color: transparent;[^}]*transform: rotate\(-1deg\);/.test(rcssNoCmt) &&
  /\.rp-title::after \{[^}]*data:image\/svg\+xml[^}]*stroke='%23d9762f'/.test(rcssNoCmt));
ok('A4 版本串 replay 41', new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html));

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
    const h = document.querySelector('.rp-summary-head');
    const ks = getComputedStyle(k), ts = getComputedStyle(t), u = getComputedStyle(t, '::after');
    const kr = k.getBoundingClientRect(), tr = t.getBoundingClientRect(), hr = h.getBoundingClientRect();
    const stack = document.querySelector('.rp-stack');
    return {
      kFont: ks.fontFamily, kSize: parseFloat(ks.fontSize), kWeight: ks.fontWeight, kClip: ks.backgroundClip || ks.webkitBackgroundClip, kTransform: ks.transform,
      tFont: ts.fontFamily, tSize: parseFloat(ts.fontSize), tClip: ts.backgroundClip || ts.webkitBackgroundClip,
      tFill: ts.webkitTextFillColor, tTransform: ts.transform,
      underline: u.backgroundImage.slice(0, 60),
      stacked: k.offsetTop + k.offsetHeight <= t.offsetTop + 2 && tr.top < tr.bottom,
      headH: Math.round(hr.height),
      stackFits: stack.scrollHeight <= stack.clientHeight + 1,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      text: [k.textContent, t.textContent]
    };
  });
  const art = r.kFont.includes('STKaiti') && r.kWeight === '700' && r.kSize === 24 && r.kClip === 'text' && r.kTransform !== 'none' &&
    r.tFont.includes('STXingkai') && r.tSize >= 40 && r.tClip === 'text' &&
    r.tFill === 'rgba(0, 0, 0, 0)' && r.tTransform !== 'none' && r.underline.includes('svg');
  ok(`B ${w}px 两行艺术字生效且文案不变`, art && r.stacked && r.text.join('|') === 'STEAM REPLAY|玩了什么', r);
  ok(`B ${w}px 标题区与内容无溢出`, r.overflowX === 0 && (w !== 1440 || r.stackFits), { headH: r.headH, stackFits: r.stackFits, overflowX: r.overflowX });
}
ok('B 零页面异常', errs.length === 0, errs);

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
