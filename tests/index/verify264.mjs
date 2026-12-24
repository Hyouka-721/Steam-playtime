/* 第 264 轮：删除说明文字与饼图图例；「低置信度天数」改「数据更新时间」(HH:MM)
 * 静态：无 .about / #data-range / #game-share / #panel-export；含 dataUpdateHM
 * 运行时(1440/390)：说明区与饼图 0、六栏小卡第 4 栏为「数据更新时间 HH:MM」、点阵与时间轴完整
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
ok('A1 说明文字与饼图区块已删',
  !/class="about"/.test(html) && !/id="data-range"/.test(html) &&
  !/id="game-share"/.test(html) && !/id="panel-export"/.test(html) &&
  !/playtime_forever/.test(html) && !/GitHub Actions/.test(html));
ok('A2 数据更新时间按北京时间 HH:MM 渲染',
  /function dataUpdateHM\(iso\)/.test(js) &&
  /\['数据更新时间', dataUpdateHM\(state\.meta\.generated_at\), ''\]/.test(js) &&
  !/\['低置信度天数'/.test(js));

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
    const items = [...document.querySelectorAll('#health .h-item')]
      .map(e => [e.querySelector('.h-label')?.textContent, e.querySelector('.h-value')?.textContent]);
    const vals = [...document.querySelectorAll('#health .h-value')];
    const txt = document.querySelector('#view-replay').innerText;
    return {
      about: document.querySelectorAll('#panel-about .about').length,
      pie: document.querySelectorAll('#game-share, .pie-wrap, .pie-svg').length,
      export: document.querySelectorAll('#panel-export, .export-body').length,
      items,
      sameFont: vals.every(e => parseFloat(getComputedStyle(e).fontSize) === parseFloat(getComputedStyle(vals[0]).fontSize)),
      hasForbidden: /playtime_forever|GitHub Actions|数据截至|低置信度天数|span_days|累计游戏时长来自/.test(txt),
      hxCells: document.querySelectorAll('#hx-grid-1 .hx-c, #hx-grid-2 .hx-c').length,
      timeline: document.querySelectorAll('#timeline > *').length,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('B ' + w + 'px 说明/饼图清空、更新时间 HH:MM、可视化完整',
    r.about === 0 && r.pie === 0 && r.export === 0 && !r.hasForbidden &&
    r.items.length === 6 && r.items[1][0] === '数据更新时间' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.items[1][1]) &&
    r.sameFont && r.hxCells === 365 && r.timeline > 50 && r.overflowX === 0, r);
  await ctx.close();
}
ok('B3 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
