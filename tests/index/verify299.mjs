import { V } from '../tools/versions.mjs';
/*
 * 第 299 轮验证：删除页脚「观影记录 →」，三个数据工具移到其原位
 * 用法：node tests/index/verify299.mjs（需本地服务 8895）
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

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 225 / replay 39',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 页脚「观影记录 →」与 .footer-watch 已删除，header 小黄人入口仍在',
  !/class="footer-watch"/.test(html) && !/观影记录 →/.test(html) &&
  /id="logo-watch" href="watch\.html"/.test(html));
ok('A3 三个数据工具位于原「观影记录 →」位置（更新时间后、氛围前）',
  /<footer class="site-footer">[\s\S]*?id="footer-updated"[\s\S]*?id="corner-tools"[\s\S]*?class="ambience-switch"[\s\S]*?<\/footer>/.test(html) &&
  /id="corner-daily"[\s\S]*?id="corner-lifetime"[\s\S]*?id="corner-meta"/.test(html));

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
  const r = await p.evaluate(() => {
    const f = document.querySelector('.site-footer');
    const u = document.getElementById('footer-updated').getBoundingClientRect();
    const t = document.getElementById('corner-tools').getBoundingClientRect();
    const a = document.querySelector('.ambience-switch').getBoundingClientRect();
    return {
      watch: document.querySelectorAll('.footer-watch').length,
      hasOldText: f.innerText.includes('观影记录 →'),
      texts: [...document.querySelectorAll('#corner-tools button, #corner-tools a')].map((e) => e.textContent.trim()),
      metaHref: document.getElementById('corner-meta').getAttribute('href'),
      updatedRight: Math.round(u.right),
      toolsLeft: Math.round(t.left),
      toolsRight: Math.round(t.right),
      ambLeft: Math.round(a.left),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  const orderOk = w === 1440
    ? r.toolsLeft > r.updatedRight && r.toolsLeft - r.updatedRight < 30 && r.ambLeft > r.toolsRight
    : r.toolsLeft >= 0 && r.ambLeft >= 0;
  ok(`B1 ${w}px 页脚无观影记录入口、工具紧接更新时间且氛围靠右`,
    r.watch === 0 && !r.hasOldText &&
    r.texts.join('|') === '下载每日时长 CSV|下载游戏累计 CSV|查看 meta.json' &&
    r.metaHref === 'data/meta.json' && orderOk && r.overflowX === 0, r);

  if (w === 1440) {
    const dl = p.waitForEvent('download', { timeout: 10000 });
    await p.click('#corner-daily');
    const d = await dl;
    ok('B2 数据工具 CSV 下载仍可用', /\.csv$/.test(d.suggestedFilename()), d.suggestedFilename());
  }
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
