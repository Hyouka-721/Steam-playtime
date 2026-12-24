/* 第 261 轮：删除「玩了什么」内指定说明文字与区块标题
 * 静态：无 .rp-block-head / #hx-sum / 期内总时长 / 最长连续 / 本周环比文案 / 年度概览文案
 * 运行时(1440/390)：指定文案全部消失，点阵 365 格、圆环、2 张数据卡、时间轴完整，零溢出零异常
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const html = fs.readFileSync('docs/index.html', 'utf8');
const js = fs.readFileSync('docs/app.js', 'utf8');

console.log('== A 静态 ==');
ok('A1 三个区块标题与年度概览行已删',
  !/class="rp-block-head"/.test(html) && !/id="hx-sum"/.test(html) &&
  !/<h3 class="rp-block-title"/.test(html) && !/<span class="rp-block-sub"/.test(html) &&
  !/天有记录 · 峰值/.test(js));
ok('A2 期内总时长、最长连续、本周环比文案已删',
  !/cell\('期内总时长'/.test(js) && !/cell\('最长连续'/.test(js) &&
  !/class="pace-main"/.test(js) && !/class="pace-sub"/.test(js) &&
  !/class="pace-txt"/.test(js));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now() + w, { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1000);
  await p.click('#steve-replay');
  await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const txt = document.querySelector('#view-replay').innerText;
    return {
      heads: document.querySelectorAll('.rp-block-head').length,
      hxsum: document.querySelectorAll('#hx-sum').length,
      paceTxt: document.querySelectorAll('.pace-txt').length,
      paceRing: document.querySelectorAll('.pace-ring').length,
      labels: [...document.querySelectorAll('#report .rp-label')].map(e => e.textContent),
      cells: document.querySelectorAll('#report .rp-cell').length,
      hasForbidden: /期内总时长|最长连续|本周 \d|比上周少|天有记录 · 峰值|最近游玩|一年点阵|游戏时间轴|按周汇总/.test(txt),
      hxCells: document.querySelectorAll('#hx-grid-1 .hx-c, #hx-grid-2 .hx-c').length,
      timeline: document.querySelectorAll('#timeline > *').length,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  /* 第 262 轮同步：圆环与 #report 两卡亦按用户要求删除，末两栏改为最佳单日/最长时长 */
  ok('B ' + w + 'px 指定文字全删、可视化完整',
    r.heads === 0 && r.hxsum === 0 && r.paceTxt === 0 && r.paceRing === 0 &&
    r.labels.length === 0 && r.cells === 0 && !r.hasForbidden &&
    r.hxCells === 365 && r.timeline > 50 && r.overflowX === 0, r);
  await ctx.close();
}
ok('B3 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
