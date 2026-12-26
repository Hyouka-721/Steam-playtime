import { V } from '../tools/versions.mjs';
/*
 * 第 289 轮验证：hxFit 系数 0.80 + 收紧行距使下方格子上移 + 六栏数据卡恢复一行
 * 用法：node tests/index/verify289.mjs（需本地服务 8895）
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
const app = fs.readFileSync('docs/app.js', 'utf8') + '\n' + fs.readFileSync('docs/replay.js', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 224 / replay 30',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 hxFit 系数 0.80、铺满与展开后重算保留',
  /const denom = cols \+ 0\.7 \* spaces \+ 0\.80 \* \(total - 1\);/.test(app) &&
  /function renderHxDay\(\)[\s\S]*?hxFit\(c, s\)/.test(app));
ok('A3 行距/月份下边距/两段间距收紧',
  /\.rp-root \.hx \{ --hx-rowgap: calc\(var\(--hx-gap\) \* 0\.25\); \}/.test(rcssNoCmt) &&
  /\.rp-root \.hx-months \{ margin-bottom: 3px; \}/.test(rcssNoCmt) &&
  /\.rp-root \.hx-half \+ \.hx-half \{ margin-top: 12px; \}/.test(rcssNoCmt));
/* 第 294 轮改判：六栏数据卡退役，信息合并到页脚，空壳自动隐藏 */
ok('A4 六栏数据卡退役、空壳隐藏、页脚更新时间就位（第 294 轮）',
  /#view-replay #rp-sec-data:has\(#health:empty\) \{ display: none; \}/.test(rcssNoCmt) &&
  /id="footer-updated"/.test(html) &&
  /数据更新于12-25 18:01/.test(html));

console.log('== B 运行时 1440×900 与 1080×600 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [1080, 600]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.addStyleTag({ content: '.rp-stack::-webkit-scrollbar{width:10px}' });
  await p.waitForTimeout(1100);
  await p.click('#steve-replay');
  await p.waitForTimeout(650);
  const r = await p.evaluate(() => {
    const root = document.getElementById('hx-root'), cs = getComputedStyle(root);
    const rowgap = parseFloat(cs.getPropertyValue('--hx-gap')) * 0.25;
    const items = [...document.querySelectorAll('#rp-sec-data .h-item')];
    const ys = items.map((e) => Math.round(e.getBoundingClientRect().y));
    const s = document.querySelector('.rp-stack');
    return {
      hx: parseFloat(cs.getPropertyValue('--hx')),
      gap: parseFloat(cs.getPropertyValue('--hx-gap')),
      rowgap: Number(rowgap.toFixed(2)),
      halfGap: parseFloat(getComputedStyle(document.querySelector('.hx-half + .hx-half')).marginTop),
      monthsMb: parseFloat(getComputedStyle(document.querySelector('.hx-months')).marginBottom),
      healthCols: getComputedStyle(document.querySelector('.health')).gridTemplateColumns.split(' ').length,
      itemCount: items.length,
      sameRow: new Set(ys).size === 1,
      allNoOverflow: items.every((e) => e.scrollWidth <= e.clientWidth + 1 &&
        e.querySelector('.h-value').scrollWidth <= e.querySelector('.h-value').clientWidth + 1),
      rootOverflow: root.scrollWidth - root.clientWidth,
      stackOverflow: s.scrollWidth - s.clientWidth,
      stackFits: s.scrollHeight <= s.clientHeight + 1,
      docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B ${w}px 系数 0.80、行距收紧、六栏退役零溢出（第 294 轮）`,
    r.hx >= (w === 1440 ? 11 : 17) && r.hx <= (w === 1440 ? 13 : 19) &&
    r.rowgap < r.gap * 0.4 && r.halfGap <= 12 && r.monthsMb <= 3 &&
    r.itemCount === 0 &&
    r.rootOverflow === 0 && r.stackOverflow === 0 && r.docOverflowX === 0 && r.stackFits, r);

  const target = await p.evaluate(() => {
    const c = [...document.querySelectorAll('#hx-root .hx-c[data-date][role="button"]')]
      .find((x) => /当天 \d+ min，查看当天游戏/.test(x.getAttribute('aria-label') || ''));
    return c ? c.dataset.date : null;
  });
  await p.locator(`#hx-root .hx-c[data-date="${target}"][role="button"]`).click();
  await p.waitForTimeout(350);
  const after = await p.evaluate(() => {
    const root = document.getElementById('hx-root'), s = document.querySelector('.rp-stack');
    const d = document.getElementById('hx-day');
    return {
      hx: parseFloat(getComputedStyle(root).getPropertyValue('--hx')),
      rows: d.querySelectorAll('.hx-row').length,
      bg: getComputedStyle(d).backgroundColor,
      rootOverflow: root.scrollWidth - root.clientWidth,
      stackOverflow: s.scrollWidth - s.clientWidth,
      docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B ${w}px 展开明细后点尺寸稳定、透明无框、零横向滚动条`,
    Math.abs(after.hx - r.hx) < 0.01 && after.rows > 0 && after.bg === 'rgba(0, 0, 0, 0)' &&
    after.rootOverflow === 0 && after.stackOverflow === 0 && after.docOverflowX === 0, after);
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
