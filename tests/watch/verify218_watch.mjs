import { V } from '../tools/versions.mjs';
/* 第 218 轮：三处短评字号调整（用户指定）
 *   ① .poster-note 12 → 13px（行高 1.55 / 两行 clamp / 颜色不动）
 *   ② .w-flip-note 15 → 20px（高度 3.8em 随 em 等比 57 → 76px，标签/按钮不漂移）
 *   ③ .w-quote 14 → 18px（窄屏 13 → 17px，沿用窄屏比桌面小 1px 的惯例）
 *   ④ 第 214 轮下伸部修复保留：英文 1.14em → 20.52px，quote-t padding/margin 5px 不变。
 * 判据：静态 7 + 1920 运行时 6 + 390 运行时 1 + 零异常 1 = 15 条。
 * 用法：node tests/watch/verify218_watch.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BASE = 'http://127.0.0.1:8895/watch.html';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const css = rd('watch.css');
const html = rd('watch.html');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};
const fs2 = (sel) => {
  const re = new RegExp('\\' + sel + '\\s*\\{([^}]*)\\}', 'g');
  let m;
  while ((m = re.exec(css))) {
    const f = (m[1].match(/font-size:\s*([\d.]+px)/) || [])[1];
    if (f) return f;
  }
  return null;
};

console.log('== A 静态 ==');
ok(`A1 版本 watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}（本轮只改 css）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));
ok('A2 三处字号：poster 13 / flip 20 / quote 18（tl 仍 19 未动）',
  fs2('.poster-note') === '13px' && fs2('.w-flip-note') === '20px' &&
  fs2('.w-quote') === '18px' && fs2('.tl-note') === '19px',
  { poster: fs2('.poster-note'), flip: fs2('.w-flip-note'), quote: fs2('.w-quote'), tl: fs2('.tl-note') });
ok('A3 窄屏 quote 17px', /@media \(max-width: 720px\)[\s\S]*?\.w-quote \{[^}]*font-size: 17px/.test(css));
ok('A4 浮层两行结构未动：line-height 1.9 / height 3.8em',
  /\.w-flip-note \{[^}]*line-height:\s*1\.9;[^}]*height:\s*3\.8em/s.test(css));
ok('A5 海报卡行高与两行 clamp 未动：line-height 1.55 / clamp 2',
  /\.poster-note \{[^}]*line-height:\s*1\.55;[\s\S]*?-webkit-line-clamp:\s*2/s.test(css));
ok('A6 下伸部修复保留：quote line-height 1 + height 1em + quote-t padding/margin 5px',
  /\.w-quote \{[^}]*line-height:\s*1;[^\n]*height:\s*1em;/s.test(css) &&
  /\.w-quote-t \{[^}]*padding-block:\s*5px;[^}]*margin-block:\s*-5px/s.test(css));
ok('A7 英文放大系数仍为 1.14em（未二次放大）',
  /\.w-note-en \{[^}]*font-size:\s*1\.14em/s.test(css));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('#w-grid .poster').length > 10);
await page.waitForTimeout(320);

console.log('== B 运行时（1920）==');
const m = await page.evaluate(() => {
  const cs = (e) => getComputedStyle(e), g = (s) => document.querySelector(s);
  const q = g('.w-quote'), t = g('.w-quote-t'), bar = g('.w-bar'), pn = g('.poster-note');
  const before = {
    quoteH: +q.getBoundingClientRect().height.toFixed(2),
    barH: +bar.getBoundingClientRect().height.toFixed(2),
  };
  t.innerHTML = '<span class="w-note-en">Long live the king</span>';
  const en = t.querySelector('.w-note-en'), tb = t.getBoundingClientRect(), eb = en.getBoundingClientRect();
  const quoteAfter = +q.getBoundingClientRect().height.toFixed(2);
  const enInfo = {
    clientH: t.clientHeight, scrollH: t.scrollHeight,
    enTop: +eb.top.toFixed(2), enBottom: +eb.bottom.toFixed(2),
    boxTop: +tb.top.toFixed(2), boxBottom: +tb.bottom.toFixed(2),
    enFont: parseFloat(cs(en).fontSize), parentFont: parseFloat(cs(t).fontSize),
  };
  const old = pn.innerHTML;
  pn.innerHTML = '<span class="w-note-en">Long live the king</span>';
  const pInfo = { clientH: pn.clientHeight, scrollH: pn.scrollHeight };
  pn.innerHTML = old;
  return {
    before, quoteAfter, enInfo, posterInfo: pInfo,
    quoteFont: parseFloat(cs(q).fontSize), posterFont: parseFloat(cs(pn).fontSize),
  };
});
ok('B1 computed 字号：顶栏 18 / 海报卡 13',
  Math.abs(m.quoteFont - 18) < 0.1 && Math.abs(m.posterFont - 13) < 0.1,
  { quote: m.quoteFont, poster: m.posterFont });
ok('B2 英文 20.52px 下伸部不裁：scrollH ≤ clientH 且行盒落在盒内',
  Math.abs(m.enInfo.parentFont - 18) < 0.1 && Math.abs(m.enInfo.enFont - 20.52) < 0.2 &&
  m.enInfo.scrollH <= m.enInfo.clientH &&
  m.enInfo.enTop >= m.enInfo.boxTop - 0.6 && m.enInfo.enBottom <= m.enInfo.boxBottom + 0.6,
  { parent: m.enInfo.parentFont, en: m.enInfo.enFont, clientH: m.enInfo.clientH, scrollH: m.enInfo.scrollH });
ok('B3 筛选行随字号 14→18px，但整条栏高度仍 52.8px',
  Math.abs(m.before.quoteH - 18) <= 0.6 && Math.abs(m.quoteAfter - 18) <= 0.6 &&
  Math.abs(m.before.barH - 52.8) <= 0.6,
  { quoteH: m.before.quoteH, after: m.quoteAfter, barH: m.before.barH });
ok('B4 海报卡 13px 下英文同样不裁',
  m.posterInfo.scrollH <= m.posterInfo.clientH, m.posterInfo);

// 浮层：双击短评打开，量字号与两行高度，并翻几页确认标签/按钮不漂移
await page.waitForSelector('#w-quote:not([hidden])');
await page.dblclick('#w-quote');
await page.waitForSelector('#w-flip:not([hidden])', { timeout: 10000 });
const samples = [];
for (let i = 0; i < 5; i++) {
  await page.waitForTimeout(330);
  samples.push(await page.evaluate(() => {
    const q = (id) => document.getElementById(id).getBoundingClientRect();
    const note = document.getElementById('w-flip-note');
    return {
      font: parseFloat(getComputedStyle(note).fontSize),
      noteH: +q('w-flip-note').height.toFixed(1),
      titleH: +q('w-flip-title').height.toFixed(1),
      tagsTop: +q('w-flip-tags').top.toFixed(1),
      againTop: +q('w-flip-again').top.toFixed(1),
    };
  }));
  await page.click('#w-flip-again');
}
ok('B5 浮层短评 20px、两行高度 76px（3.8em 等比放大），标题仍 76.8px',
  samples.every((s) => Math.abs(s.font - 20) < 0.1 && Math.abs(s.noteH - 76) <= 0.6 &&
    Math.abs(s.titleH - 76.8) <= 0.6),
  { fonts: [...new Set(samples.map((s) => s.font))], noteH: [...new Set(samples.map((s) => s.noteH))] });
ok('B6 浮层标签与「再翻一部」位置固定（5 次翻页各仅 1 个 Y 值）',
  new Set(samples.map((s) => s.tagsTop)).size === 1 && new Set(samples.map((s) => s.againTop)).size === 1,
  { tags: [...new Set(samples.map((s) => s.tagsTop))], again: [...new Set(samples.map((s) => s.againTop))] });

console.log('== C 运行时（390）==');
const p2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
await p2.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await p2.waitForFunction(() => document.querySelectorAll('#w-grid .poster').length > 4);
await p2.waitForTimeout(300);
const narrow = await p2.evaluate(() => ({
  font: parseFloat(getComputedStyle(document.querySelector('.w-quote')).fontSize),
  scrollW: document.documentElement.scrollWidth,
  clientW: document.documentElement.clientWidth,
}));
ok('C1 窄屏顶栏 17px 且无横向溢出',
  Math.abs(narrow.font - 17) < 0.1 && narrow.scrollW <= narrow.clientW, narrow);

ok('D1 零页面异常', errs.length === 0, errs);
await browser.close();
console.log(`\n第 218 轮 三处字号调整：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
