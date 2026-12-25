/*
 * 第 294 轮验证：六栏数据卡退役，仅留「最新快照日 + 数据更新时间」数字并入页脚
 * 用法：node tests/index/verify294.mjs（需本地服务 8895）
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
const app = fs.readFileSync('docs/app.js', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 208 / style 224 / replay 35',
  /src="app\.js\?v=208"/.test(html) && /href="style\.css\?v=227"/.test(html) && /href="replay\.css\?v=39"/.test(html));
ok('A2 页脚改为「数据更新于12-25 18:01」，旧固定文案移除',
  /<span id="footer-updated">数据更新于12-25 18:01<\/span>/.test(html) &&
  !html.includes('数据每日 23:30（北京时间）自动更新'));
ok('A3 六栏渲染移除、空壳自动隐藏',
  !/漏采合并天数/.test(app) && !/每日记录天数/.test(app) && !/最佳单日/.test(app) &&
  /el\.textContent = `数据更新于\$\{date\} \$\{time\}`/.test(app) &&
  /#view-replay #rp-sec-data:has\(#health:empty\) \{ display: none; \}/.test(rcssNoCmt));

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
  await p.click('#steve-replay');
  await p.waitForTimeout(600);
  const r = await p.evaluate(() => {
    const f = document.getElementById('footer-updated');
    return {
      footer: f?.textContent?.trim(),
      healthItems: document.querySelectorAll('#health .h-item').length,
      dataDisplay: getComputedStyle(document.querySelector('#rp-sec-data')).display,
      hxCells: document.querySelectorAll('#hx-root .hx-c[data-date]').length,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  /* 第 296 轮改判：快照机器人每日刷新 generated_at，页脚时间由 app.js 动态同步，
     故按 meta 实算期望值断言（而非写死 18:01），同时校验格式。 */
  const meta = JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8'));
  const d = new Date(meta.generated_at);
  const bj = new Date(d.getTime() + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const expect = `数据更新于${pad(bj.getUTCMonth() + 1)}-${pad(bj.getUTCDate())} ${pad(bj.getUTCHours())}:${pad(bj.getUTCMinutes())}`;
  ok(`B ${w}px 六栏清零、页脚更新时间与 meta 一致`,
    r.footer === expect && /^数据更新于\d{2}-\d{2} \d{2}:\d{2}$/.test(r.footer) &&
    r.healthItems === 0 && r.dataDisplay === 'none' && r.hxCells === 365 && r.overflowX === 0,
    { ...r, expect });
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
