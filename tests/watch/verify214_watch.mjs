import { V } from '../tools/versions.mjs';
/* 第 214/215/218 轮：英文下伸部修复保留，三处字号按第 218 轮调整（本套件已改判）
 *   ① 字号：214 轮 +2、215 轮回退；218 轮按用户指定改为
 *      .poster-note 13、.tl-note 19（未动）、.w-flip-note 20、.w-quote 18（窄屏 17）。
 *      .w-note-en 仍为 1.14em（18px → 20.52px），不额外放大。
 *   ② 裁切修复（保留）：.w-quote line-height:1 + height:1em + .w-quote-t
 *      padding-block:5px / margin-block:-5px，给 y/g 下伸部留空间但布局不变。
 * 判据：静态 6 + 1920 运行时 6 + 零异常 1 = 13 条。
 * 用法：node tests/watch/verify214_watch.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BASE = 'http://127.0.0.1:8895/watch.html';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const cssRaw = rd('watch.css');
const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
const html = rd('watch.html');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
ok(`A1 版本 watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}（本轮只改 css）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));
const fs2 = (sel) => {
  // 选择器列表里也有 .w-quote（字体规则块），要跳过没有 font-size 的块
  const re = new RegExp('\\' + sel + '\\s*\\{([^}]*)\\}', 'g');
  let m;
  while ((m = re.exec(css))) {
    const f = (m[1].match(/font-size:\s*([\d.]+px)/) || [])[1];
    if (f) return f;
  }
  return null;
};
ok('A2 四处短评字号：poster-note 13 / tl-note 19 / flip-note 20 / quote 18（218 调整）',
  fs2('.poster-note') === '13px' && fs2('.tl-note') === '19px' &&
  fs2('.w-flip-note') === '20px' && fs2('.w-quote') === '18px',
  { poster: fs2('.poster-note'), tl: fs2('.tl-note'), flip: fs2('.w-flip-note'), quote: fs2('.w-quote') });
ok('A3 窄屏 quote 17px（218 轮沿用窄屏比桌面小 1px 的惯例）', /@media \(max-width: 720px\)[\s\S]*?\.w-quote \{[^}]*font-size: 17px/.test(css));
ok('A4 英文放大系数仍是 1.14em（未二次放大）',
  /\.w-note-en \{[^}]*font-size: 1\.14em/s.test(css));
ok('A5 下伸空间：quote-t padding-block 5px + margin-block -5px',
  /\.w-quote-t \{[^}]*padding-block:\s*5px;[^}]*margin-block:\s*-5px/s.test(css));
ok('A6 行高与 clamp 未动：quote line-height 1 / poster clamp 2 / flip 3.8em',
  /\.w-quote \{[^}]*line-height:\s*1;/s.test(css) &&
  /\.poster-note \{[^}]*line-height:\s*1\.55;[\s\S]*?-webkit-line-clamp:\s*2/s.test(css) &&
  /\.w-flip-note \{[^}]*line-height:\s*1\.9;[^}]*height:\s*3\.8em/s.test(css));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.w-grid > .poster').length > 10);
await page.waitForTimeout(300);

const m = await page.evaluate(() => {
  const q = document.querySelector('.w-quote');
  const t = document.querySelector('.w-quote-t');
  const bar = document.querySelector('.w-bar');
  const pn = document.querySelector('.poster-note');
  const cs = (e) => getComputedStyle(e);
  const before = { quoteH: +q.getBoundingClientRect().height.toFixed(2), barH: +bar.getBoundingClientRect().height.toFixed(2) };
  // 注入截图里那条英文短评，量下伸部是否还被裁
  t.innerHTML = '<span class="w-note-en">Long live the king</span>';
  const en = t.querySelector('.w-note-en');
  const tb = t.getBoundingClientRect(), eb = en.getBoundingClientRect();
  const quoteAfter = +q.getBoundingClientRect().height.toFixed(2);
  const enInfo = {
    clientH: t.clientHeight, scrollH: t.scrollHeight,
    enTop: +eb.top.toFixed(2), enBottom: +eb.bottom.toFixed(2),
    boxTop: +tb.top.toFixed(2), boxBottom: +tb.bottom.toFixed(2),
    enFont: parseFloat(cs(en).fontSize),
    parentFont: parseFloat(cs(t).fontSize),
  };
  // 海报卡同样注入一次
  const oldPn = pn.innerHTML;
  pn.innerHTML = '<span class="w-note-en">Long live the king</span>';
  const pen = pn.querySelector('.w-note-en');
  const pInfo = { clientH: pn.clientHeight, scrollH: pn.scrollHeight, enBottom: +pen.getBoundingClientRect().bottom.toFixed(2), boxBottom: +pn.getBoundingClientRect().bottom.toFixed(2) };
  pn.innerHTML = oldPn;
  return { before, quoteAfter, enInfo, posterInfo: pInfo, posterFont: parseFloat(cs(pn).fontSize) };
});

console.log('== B 运行时（1920）==');
ok('B1 筛选行字号 18px、英文 20.52px（1.14 倍，218 轮）',
  Math.abs(m.enInfo.parentFont - 18) < 0.1 && Math.abs(m.enInfo.enFont - 20.52) < 0.2,
  { parent: m.enInfo.parentFont, en: m.enInfo.enFont });
ok('B2 英文下伸部不再被裁：scrollHeight ≤ clientHeight',
  m.enInfo.scrollH <= m.enInfo.clientH, { clientH: m.enInfo.clientH, scrollH: m.enInfo.scrollH });
ok('B3 英文行盒完整落在内容盒内（y/g 不被切）',
  m.enInfo.enTop >= m.enInfo.boxTop - 0.6 && m.enInfo.enBottom <= m.enInfo.boxBottom + 0.6, m.enInfo);
ok('B4 筛选行高度未被 padding 撑高（随字号 14→18px）',
  Math.abs(m.before.quoteH - 18) <= 0.6 && Math.abs(m.quoteAfter - 18) <= 0.6,
  { before: m.before.quoteH, after: m.quoteAfter });
ok('B5 海报卡短评 13px（218 轮），英文同样不裁',
  Math.abs(m.posterFont - 13) < 0.1 && m.posterInfo.scrollH <= m.posterInfo.clientH, m.posterInfo);
ok('B6 筛选栏整体高度保持 52.8px（未被短评放大带高）',
  Math.abs(m.before.barH - 52.8) <= 0.6, m.before.barH);

ok('C1 零页面异常', errs.length === 0, errs);
await browser.close();
console.log(`\n第 218 轮 三处字号调整（裁切修复保留）：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
