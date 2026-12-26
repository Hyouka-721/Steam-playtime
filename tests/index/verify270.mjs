import { V } from '../tools/versions.mjs';
/* 第 270 轮：单游戏详情柱状图悬停信息与点阵图悬停信息的背景填充改为暖阳米色
 * 静态：.hx-tip / .gd-tip 均使用 var(--panel-hi) 且不再黑底；详情柱列不再挂原生 title；版本串
 * 运行时(1440/390)：
 *   · 主界面点榜单行打开详情 → 悬停有数据柱列出米色气泡（当周该游戏时长 + 周起始日），移出隐藏，Esc 关闭抽屉
 *   · 玩了什么 → 悬停点阵格子出米色气泡（日期 + 当天时长）
 *   · 均非黑底、深色文字、零溢出零异常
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
const css = fs.readFileSync('docs/style.css', 'utf8');

console.log('== A 静态 ==');
const hxBlock = (css.match(/\.hx-tip \{[\s\S]*?\}/) || [''])[0];
const gdBlock = (css.match(/\.gd-tip \{[\s\S]*?\}/) || [''])[0];
ok('A1 点阵气泡 .hx-tip 改用米色主题变量、不再黑底',
  /background: var\(--panel-hi\)/.test(hxBlock) && /color: var\(--text-strong\)/.test(hxBlock) && !/#14141a/.test(hxBlock));
ok('A2 详情柱状图气泡 .gd-tip 为米色卡片', /background: var\(--panel-hi\)/.test(gdBlock) &&
  /\.gd-bars \{ position: relative; \}/.test(css) && !/#14141a/.test(gdBlock));
ok('A3 详情柱列改用 data 属性 + 自定义气泡，不再原生 title',
  /function gdTipShow\(/.test(js) && /gdTipShow\(col\)/.test(js) &&
  /class="\$\{cls\}" data-start="\$\{w\.start\}" data-min="\$\{w\.minutes\}"/.test(js) &&
  !/class="[^"]*" title=/.test(js.slice(js.indexOf("$('gd-bars').innerHTML"), js.indexOf("$('gd-bars').innerHTML") + 900)) && /id="gd-tip"/.test(js));
ok('A4 版本串 style 219 / app 192', new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now() + w, { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1200);

  // ① 单游戏详情柱状图
  await p.click('#lt-list .rank-item');
  await p.waitForTimeout(700);
  const opened = await p.evaluate(() => document.getElementById('gd').classList.contains('is-open'));
  const colSel = '#gd-bars .gd-bar-col[data-min]:not([data-min="0"])';
  const colInfo = await p.evaluate((sel) => {
    const c = document.querySelector(sel);
    return c ? { hasTitle: c.hasAttribute('title'), start: c.dataset.start, min: Number(c.dataset.min) } : null;
  }, colSel);
  ok('B ' + w + 'px 详情抽屉打开且柱列无原生 title', opened && !!colInfo && colInfo.hasTitle === false, colInfo);
  await p.hover(colSel);
  await p.waitForTimeout(250);
  const gdTip = await p.evaluate(() => {
    const t = document.getElementById('gd-tip');
    const cs = getComputedStyle(t);
    const rgb = (s) => (s.match(/\d+/g) || []).map(Number);
    const lum = (c) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
    const box = document.getElementById('gd-bars').getBoundingClientRect();
    const tr = t.getBoundingClientRect();
    return {
      hidden: t.hidden, bg: cs.backgroundColor, color: cs.color,
      bgLum: Math.round(lum(rgb(cs.backgroundColor))), fgLum: Math.round(lum(rgb(cs.color))),
      b: t.querySelector('b')?.textContent, s: t.querySelector('span')?.textContent,
      above: tr.bottom <= box.top + 2,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  const hmFmt = (m) => m <= 0 ? '无记录' : m < 60 ? `${m} min` : (m % 60 === 0 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 60)} h ${m % 60} min`);
  ok('B ' + w + 'px 详情柱状图气泡为米色卡片并显示当周该游戏时长',
    !gdTip.hidden && gdTip.bg === 'rgb(255, 248, 238)' && gdTip.bgLum >= 230 && gdTip.fgLum <= 110 &&
    gdTip.b === hmFmt(colInfo.min) &&
    gdTip.s === `${colInfo.start.slice(5)} ~ ${new Date(Date.parse(colInfo.start + 'T12:00:00Z') + 6 * 86400000).toISOString().slice(5, 10)}` &&
    gdTip.above && gdTip.overflowX === 0, gdTip);

  await p.mouse.move(5, 5);
  await p.waitForTimeout(200);
  const gdHidden = await p.evaluate(() => document.getElementById('gd-tip').hidden);
  ok('B ' + w + 'px 移出柱列后详情气泡隐藏', gdHidden === true, { gdHidden });
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);

  // ② 点阵图气泡
  await p.click('#steve-replay');
  await p.waitForTimeout(900);
  const cellSel = '#hx-grid-1 .hx-c[data-date]';
  await p.hover(cellSel);
  await p.waitForTimeout(300);
  const hxTip = await p.evaluate(() => {
    const t = document.getElementById('hx-tip');
    const cs = getComputedStyle(t);
    const rgb = (s) => (s.match(/\d+/g) || []).map(Number);
    const lum = (c) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
    return {
      hidden: t.hidden, bg: cs.backgroundColor, color: cs.color,
      bgLum: Math.round(lum(rgb(cs.backgroundColor))), fgLum: Math.round(lum(rgb(cs.color))),
      text: t.innerText.replace(/\s+/g, ' ').trim(),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('B ' + w + 'px 点阵图气泡为米色卡片并显示日期与当天时长',
    !hxTip.hidden && hxTip.bg === 'rgb(255, 248, 238)' && hxTip.bgLum >= 230 && hxTip.fgLum <= 110 &&
    /月\d{1,2}日/.test(hxTip.text) && /游玩时长|尚未记录/.test(hxTip.text) && hxTip.overflowX === 0, hxTip);
  await ctx.close();
}
ok('B3 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
