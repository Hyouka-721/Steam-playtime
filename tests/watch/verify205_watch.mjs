import { V } from '../tools/versions.mjs';
/* 第 205 轮：短评艺术字（中文楷体族 / 英文 Palatino 衬线斜体 + 1.14 倍）
 *
 * 用户要求：① 短评换成不太牺牲阅读性的艺术字；② 英文可用不同字体；
 * ③ 同字号下英文看起来比中文小一号，适当调大英文。
 * 做法：watch.js 的 noteHtml() 把连续拉丁词包成 .w-note-en，四处短评
 * （网格 / 时间轴 / 筛选栏 / 海报浮层）统一走它；CSS 中文走楷体族，
 * 英文走 Palatino/Baskerville 并放大 1.14 倍。
 *
 * 复验：静态 4 + 运行时 5。
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BASE = 'http://127.0.0.1:8895/';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

const html = rd('watch.html'), js = rd('watch.js'), css = rd('watch.css');
const data = JSON.parse(rd('data/watch.json'));

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

console.log('== A 静态 ==');
ok(`A1 版本：watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}`).test(html));
ok('A2 中文短评走楷体族，Songti SC 作为兜底仍在',
  /'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', 'STSong'/.test(css) &&
  /\.poster-note, \.tl-note, \.w-flip-note, \.w-quote/.test(css));
ok('A3 英文独立艺术字且放大：Palatino 族 + 1.14em',
  /\.w-note-en \{[^}]*font-family: 'Palatino Linotype'[^}]*font-size: 1\.14em[^}]*font-style: italic/s.test(css));
ok('A4 四处短评统一走 noteHtml，且仍逐片 esc',
  /function noteHtml\(s\)/.test(js) && /esc\(m\[0\]\)/.test(js) &&
  (js.match(/noteHtml\(it\.note\)/g) || []).length === 3 &&
  (js.match(/noteHtml\(barQuote\)/g) || []).length === 2 &&
  !/quoteTextEl\.textContent = barQuote/.test(js));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(BASE + 'watch.html?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForSelector('#w-grid .poster-note', { timeout: 20000 });
await page.waitForTimeout(300);

console.log('== B 运行时 ==');
const fontInfo = await page.evaluate(() => {
  const notes = [...document.querySelectorAll('#w-grid .poster-note')];
  // 取一条纯英文短评（也有「需要一点Zima Blue」这类中英混排，不能拿来比整段相等）
  const en = notes.find((n) => {
    const spans = [...n.querySelectorAll('.w-note-en')];
    return spans.length === 1 && n.textContent.trim() === spans[0].textContent.trim();
  }) || null;
  const zh = notes.find((n) => !n.querySelector('.w-note-en')) || null;
  const span = en?.querySelector('.w-note-en');
  const cs = (e) => e ? getComputedStyle(e) : null;
  return {
    enText: en?.textContent.trim() ?? null,
    enSpanText: span?.textContent.trim() ?? null,
    zhText: zh?.textContent.trim() ?? null,
    enFam: cs(en)?.fontFamily ?? null,
    zhFam: cs(zh)?.fontFamily ?? null,
    spanFam: cs(span)?.fontFamily ?? null,
    spanSize: span ? parseFloat(cs(span).fontSize) : null,
    parentSize: en ? parseFloat(cs(en).fontSize) : null,
    spanStyle: cs(span)?.fontStyle ?? null,
  };
});
ok('B1 纯英文短评被切成 .w-note-en，文本不丢失',
  !!fontInfo.enSpanText && fontInfo.enText === fontInfo.enSpanText,
  { text: fontInfo.enText, span: fontInfo.enSpanText });
ok('B2 中文短评字体是楷体族（含 Kaiti/STKaiti/KaiTi）',
  /Kaiti|STKaiti|KaiTi/.test(fontInfo.zhFam || ''), fontInfo.zhFam);
ok('B3 英文短评字体走 Palatino 族且与中文不同',
  /Palatino|Baskerville|Georgia/.test(fontInfo.spanFam || '') && fontInfo.spanFam !== fontInfo.enFam,
  { en: fontInfo.spanFam, zh: fontInfo.enFam });
ok('B4 英文实际字号约为中文的 1.14 倍',
  fontInfo.spanSize && fontInfo.parentSize &&
  Math.abs(fontInfo.spanSize / fontInfo.parentSize - 1.14) < 0.02,
  `${fontInfo.spanSize} / ${fontInfo.parentSize}`);
ok('B5 英文短评为斜体，且全程零 JS 异常',
  fontInfo.spanStyle === 'italic' && errs.length === 0, errs);

await browser.close();
console.log(`\n第 205 轮 short-note font：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
