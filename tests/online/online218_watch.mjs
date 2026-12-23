/* online218_watch.mjs — 第 218 轮线上复验（watch.css?v=100）
 * 第 218 轮：三处短评字号调整 —— 海报卡 12→13、浮层 15→20、顶栏 14→18（窄屏 13→17）；
 *          第 214 轮英文下伸部修复与第 217 轮禁拖禁选范围全部保留。
 * ① 指纹：线上 watch.css?v=100 / watch.js?v=72，css/js 与本地 EOL 归一 MD5 全等；
 * ② 静态：三处新字号 + 裁切修复 + poster 不禁选/img 禁拖/quote 禁选；
 * ③ 1920 实测：computed + 英文 20.52px 不裁 + 浮层 76px 两行高度与标签不漂移 + 真实鼠标拖拽；
 * ④ 零 JS 异常。全程只读，--no-proxy-server。
 * 用法：node tests/online/online218_watch.mjs
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import crypto from 'node:crypto';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const SITE = process.env.ONLINE_SITE || 'https://hyouka-721.github.io/Steam-playtime/';
const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const md5 = (s) => crypto.createHash('md5').update(Buffer.from(String(s).replace(/\r\n/g, '\n'), 'utf8')).digest('hex');
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x)));
};

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });

console.log('== A 线上指纹 ==');
await page.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
const fp = await page.evaluate(async ({ site }) => {
  const get = async (u) => { const r = await fetch(site + u, { cache: 'reload' }); return { status: r.status, text: await r.text() }; };
  const cb = Date.now();
  const [wh, wc, wj] = await Promise.all([
    get('watch.html?cb=' + cb), get('watch.css?v=100&cb=' + cb), get('watch.js?v=72&cb=' + cb),
  ]);
  return {
    statuses: [wh.status, wc.status, wj.status],
    cssTag: (wh.text.match(/watch\.css\?v=\d+/) || [])[0],
    jsTag: (wh.text.match(/watch\.js\?v=\d+/) || [])[0],
    css: wc.text, js: wj.text,
  };
}, { site: SITE });
ok('A1 线上版本：watch.css?v=100 / watch.js?v=72',
  fp.cssTag === 'watch.css?v=100' && fp.jsTag === 'watch.js?v=72', { css: fp.cssTag, js: fp.jsTag });
ok('A2 三个资源均 200', fp.statuses.every((s) => s === 200), fp.statuses);
ok('A3 线上 css/js 与本地逐字节一致（EOL 归一 MD5）',
  md5(fp.css) === md5(rd('watch.css')) && md5(fp.js) === md5(rd('watch.js')),
  { css: md5(fp.css).slice(0, 8), js: md5(fp.js).slice(0, 8) });

console.log('== B 线上 css 静态判据 ==');
const css = fp.css.replace(/\/\*[\s\S]*?\*\//g, '');
const fs2 = (sel) => {
  const re = new RegExp('\\' + sel + '\\s*\\{([^}]*)\\}', 'g');
  let m;
  while ((m = re.exec(css))) {
    const f = (m[1].match(/font-size:\s*([\d.]+px)/) || [])[1];
    if (f) return f;
  }
  return null;
};
const hasIn = (sel, prop) => {
  const re = new RegExp('\\' + sel + '\\s*\\{([^}]*)\\}', 'g');
  let m;
  while ((m = re.exec(css))) if (new RegExp(prop).test(m[1])) return true;
  return false;
};
ok('B1 字号（218 轮）：poster 13 / tl 19 / flip 20 / quote 18',
  fs2('.poster-note') === '13px' && fs2('.tl-note') === '19px' &&
  fs2('.w-flip-note') === '20px' && fs2('.w-quote') === '18px',
  { poster: fs2('.poster-note'), tl: fs2('.tl-note'), flip: fs2('.w-flip-note'), quote: fs2('.w-quote') });
ok('B2 裁切修复仍在：英文 1.14em + quote-t padding/margin 5px',
  /\.w-note-en \{[^}]*font-size: 1\.14em/s.test(css) && hasIn('.w-quote-t', 'padding-block:\\s*5px') &&
  hasIn('.w-quote-t', 'margin-block:\\s*-5px'));
ok('B3 第217轮：poster 不禁选 / img -webkit-user-drag:none / quote user-select:none',
  !hasIn('.poster', 'user-select') && hasIn('.poster-pic img', '-webkit-user-drag:\\s*none') &&
  hasIn('.w-quote', 'user-select:\\s*none'));

console.log('== C 线上运行时（1920）==');
await page.waitForFunction(() => document.querySelectorAll('.w-grid > .poster').length > 10, { timeout: 30000 });
await page.waitForTimeout(300);
await page.evaluate(() => { window.__drag = 0; document.addEventListener('dragstart', () => window.__drag++, true); });
const m = await page.evaluate(() => {
  const cs = (e) => getComputedStyle(e);
  const img = document.querySelector('.poster-pic img');
  const poster = document.querySelector('.poster');
  const q = document.querySelector('.w-quote');
  const t = document.querySelector('.w-quote-t');
  const pn = document.querySelector('.poster-note');
  const out = {
    imgDrag: cs(img).getPropertyValue('-webkit-user-drag').trim() || cs(img).webkitUserDrag,
    posterSelect: cs(poster).userSelect, quoteSelect: cs(q).userSelect, quoteTSelect: cs(t).userSelect,
    quoteCursor: cs(q).cursor, posterFont: parseFloat(cs(pn).fontSize), posterCount: document.querySelectorAll('.w-grid > .poster').length,
  };
  t.innerHTML = '<span class="w-note-en">Long live the king</span>';
  const en = t.querySelector('.w-note-en');
  const tb = t.getBoundingClientRect(), eb = en.getBoundingClientRect();
  out.en = {
    clientH: t.clientHeight, scrollH: t.scrollHeight, enFont: parseFloat(cs(en).fontSize),
    parentFont: parseFloat(cs(t).fontSize),
    enTop: +eb.top.toFixed(2), enBottom: +eb.bottom.toFixed(2),
    boxTop: +tb.top.toFixed(2), boxBottom: +tb.bottom.toFixed(2),
  };
  return out;
});
ok('C1 computed（第217轮）：img 禁拖 / poster auto / quote+span none',
  m.imgDrag === 'none' && m.posterSelect === 'auto' && m.quoteSelect === 'none' && m.quoteTSelect === 'none',
  { drag: m.imgDrag, poster: m.posterSelect, quote: m.quoteSelect, span: m.quoteTSelect });
ok('C2 短评可点光标保留（既有交互未破坏）', m.quoteCursor === 'pointer', m.quoteCursor);
ok('C3 海报墙正常渲染（>40 张卡）', m.posterCount > 40, m.posterCount);
ok('C4 字号运行时（218 轮）：顶栏 18px / 英文 20.52px / 海报卡 13px',
  Math.abs(m.en.parentFont - 18) < 0.1 && Math.abs(m.en.enFont - 20.52) < 0.2 && Math.abs(m.posterFont - 13) < 0.1,
  { quote: m.en.parentFont, en: m.en.enFont, poster: m.posterFont });
ok('C5 英文下伸部仍不裁：scrollH ≤ clientH 且行盒落在内容盒内',
  m.en.scrollH <= m.en.clientH && m.en.enTop >= m.en.boxTop - 0.6 && m.en.enBottom <= m.en.boxBottom + 0.6,
  { clientH: m.en.clientH, scrollH: m.en.scrollH });

console.log('== C2 线上浮层 ==');
await page.waitForSelector('#w-quote:not([hidden])');
await page.dblclick('#w-quote');
await page.waitForSelector('#w-flip:not([hidden])', { timeout: 10000 });
const flips = [];
for (let i = 0; i < 4; i++) {
  await page.waitForTimeout(330);
  flips.push(await page.evaluate(() => {
    const q = (id) => document.getElementById(id).getBoundingClientRect();
    const note = document.getElementById('w-flip-note');
    return {
      font: parseFloat(getComputedStyle(note).fontSize),
      noteH: +q('w-flip-note').height.toFixed(1), titleH: +q('w-flip-title').height.toFixed(1),
      tagsTop: +q('w-flip-tags').top.toFixed(1), againTop: +q('w-flip-again').top.toFixed(1),
    };
  }));
  await page.click('#w-flip-again');
}
ok('C6 浮层 20px / 两行 76px / 标题 76.8px（4 次翻页一致）',
  flips.every((s) => Math.abs(s.font - 20) < 0.1 && Math.abs(s.noteH - 76) <= 0.6 && Math.abs(s.titleH - 76.8) <= 0.6),
  { fonts: [...new Set(flips.map((s) => s.font))], noteH: [...new Set(flips.map((s) => s.noteH))], titleH: [...new Set(flips.map((s) => s.titleH))] });
ok('C7 浮层标签与「再翻一部」位置固定',
  new Set(flips.map((s) => s.tagsTop)).size === 1 && new Set(flips.map((s) => s.againTop)).size === 1,
  { tags: [...new Set(flips.map((s) => s.tagsTop))], again: [...new Set(flips.map((s) => s.againTop))] });
await page.click('#w-flip-x');
await page.waitForSelector('#w-flip', { state: 'hidden' });
await page.waitForTimeout(200);

console.log('== D 线上真实鼠标拖拽 ==');
const qbox = await page.locator('.w-quote-t').boundingBox();
await page.mouse.move(qbox.x + 2, qbox.y + qbox.height / 2);
await page.mouse.down();
await page.mouse.move(qbox.x + Math.min(qbox.width - 2, 120), qbox.y + qbox.height / 2, { steps: 6 });
await page.mouse.up();
const qsel = await page.evaluate(() => window.getSelection().toString());
ok('D1 顶栏短评拖拽后无文本被选中', qsel.length === 0, JSON.stringify(qsel));
await page.evaluate(() => window.getSelection().removeAllRanges());
const pbox = await page.locator('.poster-note').first().boundingBox();
await page.mouse.move(pbox.x + 2, pbox.y + pbox.height / 2);
await page.mouse.down();
await page.mouse.move(pbox.x + Math.min(pbox.width - 2, 100), pbox.y + pbox.height / 2, { steps: 6 });
await page.mouse.up();
const psel = await page.evaluate(() => window.getSelection().toString());
ok('D2 海报卡文字拖拽后可被选中（第217轮恢复可选）', psel.length > 0, JSON.stringify(psel));
const ibox = await page.locator('.poster-pic img').first().boundingBox();
await page.mouse.move(ibox.x + ibox.width/2, ibox.y + ibox.height/2);
await page.mouse.down();
await page.mouse.move(ibox.x + ibox.width/2 + 80, ibox.y + ibox.height/2 + 40, { steps: 8 });
await page.mouse.up();
const dragCount = await page.evaluate(() => window.__drag);
ok('D3 图片拖拽不触发 HTML5 dragstart（禁拖生效）', dragCount === 0, dragCount);
ok('E1 零页面异常', errs.length === 0, errs);

await browser.close();
console.log(`\n第 218 轮 三处字号调整 线上复验：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
