import { V } from '../tools/versions.mjs';
/*
 * 第 301 轮验证：左侧文字距上方内容与右侧氛围控件距顶统一（第 314 轮改为 6px）
 * 用法：node tests/index/verify301.mjs（需本地服务 8895）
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
const scssNoCmt = scss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 228 / replay 40',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
/* 第 302 轮改判：页脚总高 74→60px（min-height 60px + 底内边距归零），顶距 8px 不变 */
ok('A2 页脚顶内边距 6px + 顶部对齐 + min-height 40px 总高（第 314 轮）',
  /\.site-footer \{[^}]*min-height: 40px; padding: 6px 28px 0;[^}]*align-items: flex-start;/.test(scssNoCmt) &&
  /#view-replay\.active \{\s*--rp-left-w: 820px;\s*height: auto;\s*min-height: calc\(100vh - 172px - 40px\);/.test(fs.readFileSync('docs/replay.css', 'utf8')) &&
  !/\.site-footer > #footer-updated[^{]*\{ transform/.test(scssNoCmt));
ok('A3 页脚结构与数据工具顺序保留',
  /<footer class="site-footer">[\s\S]*?id="footer-updated"[\s\S]*?id="corner-tools"[\s\S]*?class="ambience-switch"[\s\S]*?<\/footer>/.test(html) &&
  !/class="footer-watch"/.test(html));

console.log('== B 运行时 1440×900 与 390×844 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);
  if (w === 1440) { await p.click('#steve-replay'); await p.waitForTimeout(600); }
  const r = await p.evaluate(() => {
    const f = document.querySelector('.site-footer').getBoundingClientRect();
    const rel = (s) => {
      const x = document.querySelector(s).getBoundingClientRect();
      return { top: +(x.top - f.top).toFixed(1), h: +x.height.toFixed(1), left: Math.round(x.left) };
    };
    return {
      footerTop: Math.round(f.top),
      footerH: Math.round(f.height),
      viewBottomToFooter: +(f.top - document.getElementById('view-replay').getBoundingClientRect().bottom).toFixed(1),
      updated: rel('#footer-updated'),
      dot: rel('.site-footer > .dot'),
      tools: rel('#corner-tools'),
      amb: rel('.ambience-switch'),
      padTop: getComputedStyle(document.querySelector('.site-footer')).paddingTop,
      align: getComputedStyle(document.querySelector('.site-footer')).alignItems,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      texts: [...document.querySelectorAll('#corner-tools button, #corner-tools a')].map((e) => e.textContent.trim())
    };
  });
  /* 1440 单行：四元素距顶均精确 8px；390 窄屏换行：首行（更新时间 + 分隔点）距顶 8px，
     换行后的工具与氛围顺序在下、不重叠（换行间距由 flex gap 决定）。 */
  /* 第 311 轮：390 窄屏隐藏工具与分隔点，更新时间与圆点同行距顶 8px */
  const alignOk = w === 1440
    ? [r.updated, r.dot, r.tools, r.amb].every((x) => x.top === 6)
    : r.updated.top === 6 && r.amb.top === 6 && r.dot.h === 0 && r.tools.h === 0;
  ok(`B1 ${w}px 左侧文字与氛围控件距顶统一精确 6px、零溢出（第 314 轮）`,
    r.padTop === '6px' && r.align === 'flex-start' && alignOk && r.overflowX === 0 &&
    r.texts.join('|') === '下载每日时长 CSV|下载游戏累计 CSV|查看 meta.json', r);
  if (w === 1440) {
    ok('B2 1440 页脚紧接上方视图、总高 40px（第 314 轮；第 325 轮起整页滚动）',
      r.viewBottomToFooter === 0 && r.footerH === 40 && r.footerTop > 900, r);
  }
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
