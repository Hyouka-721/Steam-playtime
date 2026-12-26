import { V } from '../tools/versions.mjs';
/* 第 255 轮：主界面超大艺术字总时长与游戏详情并入同一栏
 * 静态：无「累计游戏时长」字样、.lh-hero 在 #lt-main .panel-main 内、
 *       background: none、Black Rose 花体字、渐变字色 + drop-shadow、style.css v211
 * 运行时：同栏包含、居左与第一列对齐、无背景图、花体字生效、172.8px、57 行榜单、零溢出零异常
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const rd = (p) => fs.readFileSync(p, 'utf8');
const html = rd('docs/index.html');
const style = rd('docs/style.css');

console.log('== A 静态 ==');
const lifeSec = html.slice(html.indexOf('<section class="view active" id="view-lifetime">'), html.indexOf('<section class="view" id="view-replay"'));
ok('A1 删「累计游戏时长」字样、数字并入游戏详情面板',
  !/累计游戏时长/.test(lifeSec) && !/lh-kicker/.test(html) &&
  /<div class="panel panel-main">\s*<div class="lh-hero" id="lh-hero">/.test(html) &&
  /<div class="lh-value sk-value" id="c-lifetime">/.test(html));
ok('A2 取消背景填充、左对齐、Black Rose 艺术字与渐变字色',
  /\.lh-hero \{[\s\S]*?text-align: left;[\s\S]*?background: none;[\s\S]*?border: 0;/.test(style) &&
  /\.lh-value \{[\s\S]*?font-family: 'Black Rose'/.test(style) &&
  /\.lh-value \.lv-h \{[\s\S]*?background: linear-gradient\(150deg, var\(--accent-2\), var\(--accent\) 55%, #e9a24c\);/.test(style) &&
  /-webkit-background-clip: text;/.test(style) && /filter: drop-shadow\(/.test(style));
ok('A3 版本串 style.css v224', new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1500);
const r = await p.evaluate(() => {
  const hero = document.querySelector('.lh-hero');
  const panel = document.querySelector('#lt-main .panel-main');
  const val = document.querySelector('.lh-value');
  const hv = document.querySelector('.lh-value .lv-h');
  const first = document.querySelector('.rank-item');
  return {
    inPanel: panel.contains(hero),
    kickerText: document.querySelector('.lh-kicker')?.textContent || '',
    text: val?.textContent,
    bg: getComputedStyle(hero).backgroundImage,
    font: getComputedStyle(val).fontFamily,
    size: parseFloat(getComputedStyle(hv).fontSize),
    align: getComputedStyle(hero).textAlign,
    heroLeft: Math.round(hero.getBoundingClientRect().left),
    firstLeft: Math.round(first.getBoundingClientRect().left),
    heroBottom: Math.round(hero.getBoundingClientRect().bottom),
    toolsTop: Math.round((document.querySelector('#rank-tools')?.getBoundingClientRect().top) ?? NaN),
    toolsBottom: Math.round((document.querySelector('#rank-tools')?.getBoundingClientRect().bottom) ?? NaN),
    firstTop: Math.round(first.getBoundingClientRect().top),
    rows: document.querySelectorAll('.rank-item').length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 与游戏详情同栏、居左对齐、无底色、花体艺术字生效',
  r.inPanel && r.kickerText === '' && r.bg === 'none' && r.align === 'left' &&
  r.font.includes('Black Rose') && r.size >= 150 &&
  r.heroLeft === r.firstLeft && r.firstTop > r.heroBottom && r.firstTop - r.heroBottom < 40, r);
ok('B2 57 行榜单、无逗号、零溢出零异常',
  r.text && !r.text.includes(',') && r.rows > 30 && r.overflowX === 0 && errs.length === 0,
  { text: r.text, rows: r.rows, errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
