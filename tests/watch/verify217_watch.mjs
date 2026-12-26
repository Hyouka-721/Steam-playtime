import { V } from '../tools/versions.mjs';
/* 第 217 轮：把禁框选范围收窄到「仅顶栏短评」
 *   背景：第 216 轮给 .poster 整卡加了 user-select:none，连带片名/短评也无法选中，
 *         且拖选会从卡片容器层面穿透，视觉上像整块被拖出浅色高亮。
 *   本轮：① 移除 .poster 的 user-select:none —— 海报卡片名/短评恢复正常可选；
 *         ② 保留 .poster-pic img 的 -webkit-user-drag:none —— 图片仍禁 HTML5 拖动；
 *         ③ 保留 .w-quote 的 user-select:none —— 顶栏短评仍禁框选（用户明确要求仅限此处）。
 *   不动任何 JS 交互（单击换句、双击看片、单击开详情都保留）。
 * 判据：静态 4 + 1920 运行时 4 + 真实拖拽 3 + 零异常 1 = 12 条。
 * 用法：node tests/watch/verify217_watch.mjs（需先起 8895 服务）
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
  // 选择器列表里也有 .w-quote（font-family 块），取含 user-select 的那块，否则取第一块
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
ok('A2 .poster 未禁选（第 217 轮移除整卡 user-select）',
  !/user-select/.test(rule('.poster')));
ok('A3 .poster-pic img 仍禁拖动 -webkit-user-drag:none',
  /-webkit-user-drag:\s*none/.test(rule('.poster-pic img')));
ok('A4 .w-quote 顶栏短评仍禁框选 user-select:none',
  /user-select:\s*none/.test(rule('.w-quote')));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.w-grid > .poster').length > 10);
await page.waitForTimeout(300);
await page.evaluate(() => { window.__drag = 0; document.addEventListener('dragstart', () => window.__drag++, true); });

const m = await page.evaluate(() => {
  const cs = (e) => getComputedStyle(e);
  const g = (s) => document.querySelector(s);
  return {
    imgDrag: cs(g('.poster-pic img')).getPropertyValue('-webkit-user-drag').trim(),
    posterSelect: cs(g('.poster')).userSelect,
    nameSelect: cs(g('.poster-name')).userSelect,
    noteSelect: cs(g('.poster-note')).userSelect,
    quoteSelect: cs(g('.w-quote')).userSelect,
    quoteTSelect: cs(g('.w-quote-t')).userSelect,
    quoteCursor: cs(g('.w-quote')).cursor,
    posterCount: document.querySelectorAll('.w-grid > .poster').length,
  };
});

console.log('== B 运行时 computed（1920）==');
ok('B1 海报卡+片名+短评 computed user-select = auto（恢复可选）',
  m.posterSelect === 'auto' && m.nameSelect === 'auto' && m.noteSelect === 'auto',
  { poster: m.posterSelect, name: m.nameSelect, note: m.noteSelect });
ok('B2 顶栏短评 computed user-select = none（含内层 span，禁选仅限此处）',
  m.quoteSelect === 'none' && m.quoteTSelect === 'none',
  { quote: m.quoteSelect, span: m.quoteTSelect });
ok('B3 海报图片 computed -webkit-user-drag = none（仍禁拖）', m.imgDrag === 'none', m.imgDrag);
ok('B4 短评仍保留可点光标 + 海报墙正常渲染', m.quoteCursor === 'pointer' && m.posterCount > 40,
  { cursor: m.quoteCursor, posters: m.posterCount });

console.log('== C 真实鼠标拖拽 ==');
// 顶栏短评拖一段：应选不中
const qbox = await page.locator('.w-quote-t').boundingBox();
await page.evaluate(() => window.getSelection().removeAllRanges());
await page.mouse.move(qbox.x + 2, qbox.y + qbox.height / 2);
await page.mouse.down();
await page.mouse.move(qbox.x + Math.min(qbox.width - 2, 120), qbox.y + qbox.height / 2, { steps: 6 });
await page.mouse.up();
const quoteSel = await page.evaluate(() => window.getSelection().toString());
ok('C1 顶栏短评拖拽后无文本被选中（禁选生效）', quoteSel.length === 0, JSON.stringify(quoteSel));

// 海报卡短评拖一段：应能选中
const nbox = await page.locator('.poster-note').first().boundingBox();
await page.evaluate(() => window.getSelection().removeAllRanges());
await page.mouse.move(nbox.x + 2, nbox.y + nbox.height / 2);
await page.mouse.down();
await page.mouse.move(nbox.x + Math.min(nbox.width - 2, 100), nbox.y + nbox.height / 2, { steps: 6 });
await page.mouse.up();
const noteSel = await page.evaluate(() => window.getSelection().toString());
ok('C2 海报卡短评拖拽后可被选中（恢复正常）', noteSel.length > 0, JSON.stringify(noteSel));

// 图片拖一段：不应触发 HTML5 dragstart
const ibox = await page.locator('.poster-pic img').first().boundingBox();
await page.mouse.move(ibox.x + ibox.width / 2, ibox.y + ibox.height / 2);
await page.mouse.down();
await page.mouse.move(ibox.x + ibox.width / 2 + 80, ibox.y + ibox.height / 2 + 40, { steps: 8 });
await page.mouse.up();
const dragCount = await page.evaluate(() => window.__drag);
ok('C3 图片拖拽不触发 HTML5 dragstart（禁拖生效）', dragCount === 0, dragCount);

ok('D1 零页面异常', errs.length === 0, errs);
await browser.close();
console.log(`\n第 217 轮 禁框选收窄到顶栏短评：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
