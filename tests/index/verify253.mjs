import { V } from '../tools/versions.mjs';
/*
 * 第 253 轮验证：主界面超大总时长 hero + 玩了什么三栏并列纯展示
 * 用法：node tests/index/verify253.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const reqPW = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = reqPW('playwright');

const ROOT = process.cwd();
const rd = (p) => fs.readFileSync(ROOT + '/' + p, 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x))); };

console.log('== A 静态 ==');
const html = rd('docs/index.html');
const app = rd('docs/app.js');
const style = rd('docs/style.css');
const css = rd('docs/replay.css');

ok('A1 四张统计卡废除、主界面仅超大总时长 + 游戏榜单',
  !/id="cards"/.test(html) && !/id="c-recent"/.test(html) && !/id="c-games"/.test(html) &&
  /id="lh-hero"/.test(html) && /id="c-lifetime"/.test(html) && /id="lt-list"/.test(html) &&
  /\.lh-hero \{[\s\S]*?background: none;/.test(style) &&
  /clamp\(88px, 12vw, 176px\)/.test(style));
/* 第 283 轮改判：用户要求恢复「点阵某天 → 查看当天所玩的游戏」，故恢复 #hx-day 与点击下钻；
   第 253 轮的年份选择器、导出、跳转控件仍保持移除。 */
ok('A2 左列上下叠 + 右列独立、无年份/导出控件（第 283 轮恢复点阵当日明细）',
  /class="rp-cols"/.test(html) && /class="rp-stack"/.test(html) &&
  /grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/.test(css) &&
  !/id="hx-year"/.test(html) && /id="hx-day"/.test(html) && !/export-actions/.test(html) &&
  !/btn-csv-daily/.test(html) && !/rpJump/.test(app) && /hxGrid\.addEventListener\('click'/.test(app));
ok('A3 去除背景填充、放大字体',
  /\.rp-root \.panel[\s\S]*?background: transparent !important/.test(css) &&
  /font-size: 22px/.test(css) && /font-size: 30px/.test(css));
/* 第 283 轮同步版本串（原钉 v188/v214/v12 与已移除的 data-view 导航卡，本轮已改判据故一并对齐） */
ok('A4 版本串 app 209 / style 224 / replay 27 与史蒂夫入口',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html) &&
  /id="steve-replay"/.test(html) && !/data-view="replay"/.test(html));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1500);

const home = await p.evaluate(() => {
  const hv = document.querySelector('.lh-value .lv-h');
  const hero = document.querySelector('.lh-hero');
  return {
    cards: document.querySelectorAll('.cards').length,
    text: document.querySelector('.lh-value')?.textContent,
    fontSize: hv ? parseFloat(getComputedStyle(hv).fontSize) : 0,
    glow: hv ? getComputedStyle(hv).backgroundImage.includes('linear-gradient') && getComputedStyle(hv).filter.includes('drop-shadow') : false,
    rankRows: document.querySelectorAll('.rank-item').length,
    rankText: document.querySelector('.rank-item')?.textContent?.slice(0, 60),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 主界面超大总时长（≥100px + 暖光晕）+ 游戏时长详情',
  home.cards === 0 && home.fontSize >= 100 && home.glow && home.rankRows > 30 && home.overflowX === 0, home);

await p.click('#steve-replay');
await p.waitForTimeout(1000);
const rp = await p.evaluate(() => {
  const cols = [...document.querySelectorAll('.rp-block')].map((e) => {
    const r = e.getBoundingClientRect();
    return { id: e.id, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) };
  });
  const panel = document.querySelector('#rp-root .panel');
  return {
    hash: location.hash,
    cols,
    panelBg: panel ? getComputedStyle(panel).backgroundColor : null,
    panelBorder: panel ? getComputedStyle(panel).borderTopWidth : null,
    titleFont: parseFloat(getComputedStyle(document.querySelector('.rp-title')).fontSize),
    hxCells: document.querySelectorAll('#hx-root .hx-c').length,
    hxClickable: document.querySelectorAll('#hx-root .hx-c[role="button"]').length,
    hxOverflow: document.querySelector('#hx-root').scrollWidth - document.querySelector('#hx-root').clientWidth,
    timeline: document.querySelectorAll('#timeline > *').length,
    report: document.querySelectorAll('#report .rp-cell').length,
    controls: document.querySelectorAll('#view-replay button, #view-replay select, #view-replay a').length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
/* 第 294 轮改判：六栏数据卡退役，左列仅留点阵（#rp-sec-data 空壳隐藏）；
   第 303 轮改判：主栏左右 28→16px，两视图内容左缘同步对齐到 37px */
ok('B2 左列仅点阵、右列「游戏时间轴」独立（第 303 轮）',
  rp.hash === '#/replay' && rp.cols.length === 3 &&
  rp.cols[1].w === 0 && rp.cols[0].x === 37 &&
  rp.cols[2].x > rp.cols[0].x && rp.cols[2].y === rp.cols[0].y &&
  rp.overflowX === 0, rp.cols);
ok('B3 面板去背景填充、字号放大、点阵不溢出',
  rp.panelBg === 'rgba(0, 0, 0, 0)' && rp.panelBorder === '0px' &&
  rp.titleFont >= 20 && rp.hxOverflow === 0, { panelBg: rp.panelBg, panelBorder: rp.panelBorder, titleFont: rp.titleFont, hxOverflow: rp.hxOverflow });
/* 第 283 轮改判：点阵恢复点击下钻，故 hxClickable > 0；其余控件仍为 0 */
ok('B4 三块内容齐全、点阵可点开当日明细（第 283 轮恢复，其余仍纯展示）',
  rp.hxCells > 300 && rp.timeline > 50 && rp.report === 0 && rp.hxClickable > 0 && rp.controls === 0,
  { hxCells: rp.hxCells, timeline: rp.timeline, report: rp.report, hxClickable: rp.hxClickable, controls: rp.controls });

// 第 283 轮改判：点格子选中并展开当天明细，再点同一天收起
await p.locator('#hx-root .hx-c[role="button"]').first().click();
await p.waitForTimeout(250);
ok('B5 点阵格子点击展开当天明细（第 283 轮恢复）', await p.evaluate(() =>
  document.querySelectorAll('#hx-root .hx-c.is-sel').length === 1 &&
  !document.getElementById('hx-day').hidden));

// 史蒂夫双向切换与旧深链
await p.click('#steve-replay'); await p.waitForTimeout(400);
ok('B6 史蒂夫返回主界面', await p.evaluate(() => location.hash) === '#/lifetime');
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now() + '#/recent', { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(800);
ok('B7 旧深链落到汇总页', await p.evaluate(() => location.hash === '#/replay' && document.querySelectorAll('.rp-block').length === 3));
ok('B8 零 JS 异常', errs.length === 0, { errs: errs.slice(0, 3) });

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
