import { V } from '../tools/versions.mjs';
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
ok('A1 版本串 app 209 / style 224 / replay 35',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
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
  /* 第 305 轮改判：app.js 的 renderHealth() 日期取 last_snapshot_date、时刻取
     generated_at 的北京时间；快照常在次日凌晨生成，两者会跨日，故按同口径实算。 */
  const meta = JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8'));
  const bj = new Date(Date.parse(meta.generated_at) + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const snapDate = String(meta.last_snapshot_date ?? '').slice(5);
  const expect = `数据更新于${snapDate} ${pad(bj.getUTCHours())}:${pad(bj.getUTCMinutes())}`;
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
