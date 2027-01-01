/* 第 307 轮验证：统一设计 token / 榜单分层（Top 10 + 长尾折叠）/
 * 版本串自动注入 / 汇总视图按需加载。
 * 用法：node tests/index/verify307.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { V, checkRefs } from '../tools/versions.mjs';

const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};

const rd = (f) => fs.readFileSync('docs/' + f, 'utf8');
const html = rd('index.html'), wat = rd('watch.html');
const app = rd('app.js'), style = rd('style.css'), wcss = rd('watch.css'), rp = rd('replay.js');
const tokens = rd('tokens.css'), sw = rd('sw.js');

console.log('== A 静态 ==');
ok('A1 版本串自动注入：stamp:check 通过且两页引用均为内容哈希（第 324 轮门户页已删）',
  (() => { try { execFileSync('node', ['scripts/build/version-stamp.mjs', '--check'], { stdio: 'pipe' }); return true; } catch { return false; } })() &&
  [html, wat].every((h) => checkRefs(h).ok) &&
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && /^[a-f0-9]{8}$/.test(V('app.js')));
ok('A2 设计 token 统一收敛：两页引入 tokens.css，两页不再重复定义结构 token',
  /href="tokens\.css\?v=[a-z0-9]+"/.test(html) && /href="tokens\.css\?v=[a-z0-9]+"/.test(wat) &&
  /--r-md: 12px;/.test(tokens) && /--sp-2: 8px;/.test(tokens) &&
  /--t-surface: var\(--panel\)/.test(tokens) && /--ease: cubic-bezier/.test(tokens) &&
  !/--r-md: 12px;/.test(style) && !/--r-md: 12px;/.test(wcss));
ok('A3 榜单分层：前 15 名直挂 + 剩余游戏单折叠区（长尾与未游玩融合）',
  /const RANK_TOP = 15;/.test(app) && /id="tail-toggle"/.test(app) && /id="tail-list"/.test(app) &&
  !/id="idle-toggle"/.test(app) && !/id="idle-list"/.test(app) &&
  /function bindFoldToggle/.test(app) && /#tail-list \{/.test(style));
ok('A4 按需加载：首屏无 replay.css/replay.js 引用，清单与加载器齐备',
  !/href="replay\.css\?v=/.test(html) && !/src="replay\.js\?v=/.test(html) &&
  new RegExp(String.raw`replayCss: 'replay\.css\?v=${V('replay.css')}'`).test(html) &&
  new RegExp(String.raw`replayJs: 'replay\.js\?v=${V('replay.js')}'`).test(html) &&
  /function ensureReplayAssets\(\)/.test(app) && /window\.__REPLAY__\.mount\(/.test(app) &&
  /window\.__REPLAY__ = \{/.test(rp));
ok('A5 SW 预热支持哈希版本串', /\?v=\[a-z0-9\]\+/.test(sw));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  const reqs = [];
  p.on('request', (r) => reqs.push(r.url()));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForSelector('#lt-list .rank-item', { state: 'visible', timeout: 30000 });
  await p.waitForTimeout(1100);
  const s = await p.evaluate(() => {
    const L = document.getElementById('lt-list');
    const rest = [...document.querySelectorAll('#tail-list .rank-item')];
    return {
      direct: L.querySelectorAll(':scope > .rank-item').length,
      tail: rest.length,
      idle: rest.filter((e) => e.classList.contains('zero')).length,
      tailHidden: document.getElementById('tail-list')?.hidden,
      idleToggle: !!document.getElementById('idle-toggle'),
      idleList: !!document.getElementById('idle-list'),
      tailLabel: document.querySelector('#tail-toggle .idle-label')?.textContent,
      rMd: getComputedStyle(document.documentElement).getPropertyValue('--r-md').trim(),
      sp2: getComputedStyle(document.documentElement).getPropertyValue('--sp-2').trim()
    };
  });
  const gm = Object.values(JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8')).games_lifetime || {});
  const playedN = gm.filter((g) => g.lifetime_minutes > 0).length;
  const idleN = gm.filter((g) => g.lifetime_minutes === 0).length;
  const topN = Math.min(15, playedN);
  const foldN = playedN - topN + idleN;
  ok(`B1 ${w}：首屏零 replay 请求、默认 Top ${topN} + 其余 ${foldN} 款单折叠、总行数不丢`,
    !reqs.some((u) => /replay\.(css|js)/.test(u)) &&
    s.direct === topN && s.tail === foldN && s.idle === idleN &&
    s.tailHidden === true && !s.idleToggle && !s.idleList && s.tailLabel === `其余 ${foldN} ▾`, s);
  ok(`B2 ${w}：共享 token 生效`, s.rMd === '12px' && s.sp2 === '8px', s);

  // 展开/收起长尾
  await p.click('#tail-toggle');
  await p.waitForTimeout(350);
  const opened = await p.evaluate(() => ({
    hidden: document.getElementById('tail-list').hidden,
    expanded: document.getElementById('tail-toggle').getAttribute('aria-expanded'),
    label: document.querySelector('#tail-toggle .idle-label').textContent,
    nums: [...document.querySelectorAll('#tail-list .rank-no')].map((e) => Number(e.textContent))
  }));
  ok(`B3 ${w}：剩余展开后序号 16~57 连续、可收起`,
    !opened.hidden && opened.expanded === 'true' && opened.label === '收起 ▴' &&
    opened.nums.length === 42 && opened.nums.every((n, i) => n === 16 + i), opened);
  await p.click('#tail-toggle');
  await p.waitForTimeout(150);
  ok(`B4 ${w}：收起恢复`, await p.evaluate(() => document.getElementById('tail-list').hidden));

  // 首次进入汇总视图触发按需加载
  await p.click('#steve-replay');
  await p.waitForFunction(() => document.querySelector('.view.active')?.id === 'view-replay', { timeout: 15000 });
  await p.waitForTimeout(500);
  const rpState = await p.evaluate(() => ({
    css: [...document.styleSheets].some((s) => (s.href || '').includes('replay.css?v=')),
    replayApi: !!window.__REPLAY__,
    cells: document.querySelectorAll('.hx-c').length,
    tl: document.querySelectorAll('.tl-item').length,
    fan: document.querySelectorAll('#rp-fan img').length
  }));
  ok(`B5 ${w}：进入汇总视图后按需加载 CSS/JS 并正常渲染`,
    reqs.some((u) => /replay\.css\?v=/.test(u)) && reqs.some((u) => /replay\.js\?v=/.test(u)) &&
    rpState.css && rpState.replayApi && rpState.cells === 365 && rpState.tl > 0 && rpState.fan === 4, rpState);
  await ctx.close();
}

// 观影页语义别名同样生效
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  const v = await p.evaluate(() => ({
    bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
    surface: getComputedStyle(document.documentElement).getPropertyValue('--t-surface').trim(),
    rMd: getComputedStyle(document.documentElement).getPropertyValue('--r-md').trim()
  }));
  ok('B6 观影页语义别名落到影院黑面板', v.bg === '#0b0b0e' && v.surface === '#14141a' && v.rMd === '12px', v);
  await ctx.close();
}
await browser.close();
ok('B7 全程零页面错误', errs.length === 0, errs);
console.log(`\n== ${pass}/${pass + fail} ==`);
process.exit(fail ? 1 : 0);
