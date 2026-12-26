import { V } from '../tools/versions.mjs';
/* 第 216 轮：禁用海报拖动 + 禁止顶栏短评框选（第 217 轮已按新事实改判）
 *   ① .poster-pic img 加 -webkit-user-drag:none（禁浏览器默认图片拖动）—— 保留；
 *   ② 第 216 轮曾给 .poster 加 user-select:none，连带片名/短评无法选中；
 *      第 217 轮按用户要求移除：海报卡文字恢复正常可选（禁选仅限顶栏短评）；
 *   ③ .w-quote 加 user-select:none（顶栏短评可点但不可框选）—— 保留。
 *   不动任何 JS 交互（单击换句、双击看片、单击开详情都保留）。
 * 判据：静态 4 + 1920 运行时 5 + 真实拖拽框选 2 + 零异常 1 = 12 条。
 * 用法：node tests/watch/verify216_watch.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BASE = 'http://127.0.0.1:8895/watch.html';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const css = rd('watch.css').replace(/\/\*[\s\S]*?\*\//g, '');
const html = rd('watch.html');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};
const rule = (sel) => {
  // 选择器列表里也有 .w-quote（font-family 块），要跳过不含目标属性的块
  const re = new RegExp('\\' + sel + '\\s*\\{([^}]*)\\}', 'g');
  let m, first = '';
  while ((m = re.exec(css))) {
    if (!first) first = m[1];
    if (/user-select/.test(m[1])) return m[1];
  }
  return first;
};

console.log('== A 静态 ==');
ok(`A1 版本 watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}（本轮只改 css）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));
ok('A2 .poster 未禁选（第 217 轮移除整卡 user-select，片名短评恢复可选）',
  !/user-select/.test(rule('.poster')));
ok('A3 .poster-pic img 禁止拖动 -webkit-user-drag:none',
  /-webkit-user-drag:\s*none/.test(rule('.poster-pic img')));
ok('A4 .w-quote 顶栏短评 user-select:none',
  /user-select:\s*none/.test(rule('.w-quote')));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.w-grid > .poster').length > 10);
await page.waitForTimeout(300);

const m = await page.evaluate(() => {
  const cs = (e) => getComputedStyle(e);
  const img = document.querySelector('.poster-pic img');
  const poster = document.querySelector('.poster');
  const q = document.querySelector('.w-quote');
  const t = document.querySelector('.w-quote-t');
  return {
    imgDrag: cs(img).getPropertyValue('-webkit-user-drag').trim() || cs(img).webkitUserDrag,
    posterSelect: cs(poster).userSelect,
    quoteSelect: cs(q).userSelect,
    quoteTSelect: cs(t).userSelect,
    // 既有交互仍在：短评可点（cursor pointer）、海报卡可聚焦
    quoteCursor: cs(q).cursor,
    posterCount: document.querySelectorAll('.w-grid > .poster').length,
  };
});

console.log('== B 运行时 computed（1920）==');
ok('B1 海报图片 computed -webkit-user-drag = none', m.imgDrag === 'none', m.imgDrag);
ok('B2 海报卡 computed user-select = auto（第 217 轮恢复可选）', m.posterSelect === 'auto', m.posterSelect);
ok('B3 顶栏短评 computed user-select = none（含内层 span）',
  m.quoteSelect === 'none' && m.quoteTSelect === 'none',
  { quote: m.quoteSelect, span: m.quoteTSelect });
ok('B4 短评仍保留可点光标（单击换句/双击看片交互未破坏）', m.quoteCursor === 'pointer', m.quoteCursor);
ok('B5 海报墙正常渲染（>40 张卡）', m.posterCount > 40, m.posterCount);

console.log('== C 真实鼠标拖拽 ==');
// 在短评上横向拖一段，若 user-select:none 生效，Selection 应为空
const qbox = await page.locator('.w-quote-t').boundingBox();
await page.mouse.move(qbox.x + 2, qbox.y + qbox.height / 2);
await page.mouse.down();
await page.mouse.move(qbox.x + Math.min(qbox.width - 2, 120), qbox.y + qbox.height / 2, { steps: 6 });
await page.mouse.up();
const quoteSel = await page.evaluate(() => window.getSelection().toString());
ok('C1 顶栏短评拖拽后无文本被选中', quoteSel.length === 0, JSON.stringify(quoteSel));

// 在海报卡文字上纵向拖一段，第 217 轮起海报卡文字应恢复正常可选
await page.evaluate(() => window.getSelection().removeAllRanges());
const pbox = await page.locator('.poster-note').first().boundingBox();
await page.mouse.move(pbox.x + 2, pbox.y + pbox.height / 2);
await page.mouse.down();
await page.mouse.move(pbox.x + Math.min(pbox.width - 2, 100), pbox.y + pbox.height / 2, { steps: 6 });
await page.mouse.up();
const posterSel = await page.evaluate(() => window.getSelection().toString());
ok('C2 海报卡文字拖拽后可被选中（第 217 轮恢复可选）', posterSel.length > 0, JSON.stringify(posterSel));

ok('D1 零页面异常', errs.length === 0, errs);
await browser.close();
console.log(`\n第 216 轮 禁用拖动与框选：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
