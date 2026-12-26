/* online214_watch.mjs — 第 214 轮线上复验：短评字号统一 +2px + 英文 y/g 下伸部不裁
 * ① 指纹：线上 watch.html 版本 watch.css?v=100 / watch.js?v=73，css/js 与本地 EOL 归一 MD5 全等；
 * ② 静态：线上 css 四处短评字号 14/21/17/16、英文 1.14em、quote-t padding-block 5 + margin -5；
 * ③ 1920 实测：筛选行 16px、英文 18.24px 下伸部不裁、筛选行高 16 / 栏高 52.8、海报卡 14px 不裁；
 * ④ 零 JS 异常。全程只读，--no-proxy-server。
 * 用法：node tests/online/online214_watch.mjs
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
    get('watch.html?cb=' + cb), get('watch.css?v=100&cb=' + cb), get('watch.js?v=73&cb=' + cb),
  ]);
  return {
    statuses: [wh.status, wc.status, wj.status],
    cssTag: (wh.text.match(/watch\.css\?v=\d+/) || [])[0],
    jsTag: (wh.text.match(/watch\.js\?v=\d+/) || [])[0],
    css: wc.text, js: wj.text,
  };
}, { site: SITE });
ok('A1 线上版本：watch.css?v=100 / watch.js?v=73',
  fp.cssTag === 'watch.css?v=100' && fp.jsTag === 'watch.js?v=73', { css: fp.cssTag, js: fp.jsTag });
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
ok('B1 四处短评字号：poster 14 / tl 21 / flip 17 / quote 16',
  fs2('.poster-note') === '14px' && fs2('.tl-note') === '21px' &&
  fs2('.w-flip-note') === '17px' && fs2('.w-quote') === '16px',
  { poster: fs2('.poster-note'), tl: fs2('.tl-note'), flip: fs2('.w-flip-note'), quote: fs2('.w-quote') });
ok('B2 英文系数 1.14em 未二次放大 + quote-t 下伸空间 5px/-5px',
  /\.w-note-en \{[^}]*font-size: 1\.14em/s.test(css) &&
  /\.w-quote-t \{[^}]*padding-block:\s*5px;[^}]*margin-block:\s*-5px/s.test(css));

console.log('== C 线上运行时（1920）==');
await page.waitForFunction(() => document.querySelectorAll('.w-grid > .poster').length > 10, { timeout: 30000 });
await page.waitForTimeout(300);
const m = await page.evaluate(() => {
  const q = document.querySelector('.w-quote');
  const t = document.querySelector('.w-quote-t');
  const bar = document.querySelector('.w-bar');
  const pn = document.querySelector('.poster-note');
  const cs = (e) => getComputedStyle(e);
  const quoteH = +q.getBoundingClientRect().height.toFixed(2);
  const barH = +bar.getBoundingClientRect().height.toFixed(2);
  t.innerHTML = '<span class="w-note-en">Long live the king</span>';
  const en = t.querySelector('.w-note-en');
  const tb = t.getBoundingClientRect(), eb = en.getBoundingClientRect();
  const quoteAfter = +q.getBoundingClientRect().height.toFixed(2);
  const enInfo = {
    clientH: t.clientHeight, scrollH: t.scrollHeight,
    enTop: +eb.top.toFixed(2), enBottom: +eb.bottom.toFixed(2),
    boxTop: +tb.top.toFixed(2), boxBottom: +tb.bottom.toFixed(2),
    enFont: parseFloat(cs(en).fontSize), parentFont: parseFloat(cs(t).fontSize),
  };
  const oldPn = pn.innerHTML;
  pn.innerHTML = '<span class="w-note-en">Long live the king</span>';
  const pen = pn.querySelector('.w-note-en');
  const pInfo = { clientH: pn.clientHeight, scrollH: pn.scrollHeight, enBottom: +pen.getBoundingClientRect().bottom.toFixed(2), boxBottom: +pn.getBoundingClientRect().bottom.toFixed(2) };
  pn.innerHTML = oldPn;
  return { quoteH, quoteAfter, barH, enInfo, posterInfo: pInfo, posterFont: parseFloat(cs(pn).fontSize) };
});
ok('C1 筛选行字号 16px、英文 18.24px（1.14 倍）',
  Math.abs(m.enInfo.parentFont - 16) < 0.1 && Math.abs(m.enInfo.enFont - 18.24) < 0.2,
  { parent: m.enInfo.parentFont, en: m.enInfo.enFont });
ok('C2 英文下伸部不再被裁：scrollHeight ≤ clientHeight',
  m.enInfo.scrollH <= m.enInfo.clientH, { clientH: m.enInfo.clientH, scrollH: m.enInfo.scrollH });
ok('C3 英文行盒完整落在内容盒内（y/g 不被切）',
  m.enInfo.enTop >= m.enInfo.boxTop - 0.6 && m.enInfo.enBottom <= m.enInfo.boxBottom + 0.6, m.enInfo);
ok('C4 筛选行高 16 / 整条栏高 52.8 未被带高',
  Math.abs(m.quoteH - 16) <= 0.6 && Math.abs(m.quoteAfter - 16) <= 0.6 && Math.abs(m.barH - 52.8) <= 0.6,
  { quoteBefore: m.quoteH, quoteAfter: m.quoteAfter, bar: m.barH });
ok('C5 海报卡短评 14px，英文同样不裁',
  Math.abs(m.posterFont - 14) < 0.1 && m.posterInfo.scrollH <= m.posterInfo.clientH, m.posterInfo);
ok('C6 零页面异常', errs.length === 0, errs);

await browser.close();
console.log(`\n第 214 轮线上复验：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
