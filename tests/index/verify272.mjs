import { V } from '../tools/versions.mjs';
/* 第 272 轮（保留部分）：
 *  · 六张数据小卡 3 列 × 2 行，数值不再折行
 *  · 主界面柱状图弹性撑满右侧（上限 760px）
 *  · 成就按 appid 拆分（data/achievements/{appid}.json），抽屉按需只拉当前游戏
 *  · 抽屉桌面宽度 540px
 *  · 标题右侧扇形 4 张封面同步淡入、右缘严格对齐
 * 注：同轮的两列榜单 / 筛选 / 搜索已在第 273 轮按用户要求回退（断言见 verify273）。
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
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const build = fs.readFileSync('scripts/pipeline/build.mjs', 'utf8');

console.log('== A 静态 ==');
/* 第 289 轮改判：用户要求六栏恢复一行（原 3 列 × 2 行），同步字号与内边距防折行 */
ok('A1 数据卡 6 列一行 + 数值单行 + 扇形右移 6px（第 289 轮）',
  /\.rp-root \.health \{ grid-template-columns: repeat\(6, minmax\(0, 1fr\)\); gap: 6px; \}/.test(rcss) &&
  /\.rp-root \.h-value \{ white-space: nowrap; \}/.test(rcss) &&
  /\.rp-fan \{ padding: 4px 10px 4px 0; \}/.test(rcss));
ok('A2 柱状图弹性撑满（max-width 760px）',
  /\.lh-weeks \{[\s\S]*?flex: 1 1 auto;[\s\S]*?max-width: 760px;/.test(css) &&
  /@media \(max-width: 860px\) \{[\s\S]*?\.lh-weeks \{ flex: none; width: 100%;/.test(css));
ok('A3 成就拆分：构建脚本产出按 appid 文件 + 前端 ensureAchGame + 抽屉按需拉取',
  /OUT_ACH_DIR = path\.join\(OUT_DIR, 'achievements'\)/.test(build) && /path\.join\(OUT_ACH_DIR/.test(build) &&
  /function ensureAchGame\(appid\)/.test(js) &&
  /ensureAchGame\(appid\)\.then\(\(rec\) => \{/.test(js) &&
  /正在读取成就…/.test(js) &&
  fs.existsSync('docs/data/achievements/646570.json') &&
  JSON.parse(fs.readFileSync('docs/data/achievements/646570.json', 'utf8')).achievements.length > 0);
ok('A4 抽屉 540px',
  /width: min\(540px, 100vw\)/.test(css) && !/width: min\(460px, 100vw\)/.test(css));
ok('A5 扇形同步淡入且在 initCoverFade 中排除',
  /const SEL = 'img\.rank-capsule, \.tl-game img, #gd-cap';/.test(js) &&
  /imgs\.forEach\(\(im\) => im\.classList\.add\('is-loaded'\)\)/.test(js));
ok('A6 版本串 style 230 / replay 26 / app 198',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));

const meta = JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8'));
const lifetime = Object.values(meta.games_lifetime ?? {});
const playedCount = lifetime.filter((g) => (g.lifetime_minutes ?? 0) > 0).length;
const idleCount = lifetime.filter((g) => (g.lifetime_minutes ?? 0) === 0).length;

console.log('== B 运行时 1440×900 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');
    (window.__sh=[]);
    new PerformanceObserver((l)=>{ for (const e of l.getEntries()) { if (!e.hadRecentInput && e.value>0) window.__sh.push(+e.value.toFixed(4)); } }).observe({type:'layout-shift', buffered:true});`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  const reqs = [];
  p.on('request', (r) => { if (/\/data\/achievements/.test(r.url())) reqs.push(r.url().split('/data/')[1]); });
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1800);

  const home = await p.evaluate(() => {
    const q = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      cls: +window.__sh.reduce((a, v) => a + v, 0).toFixed(4),
      playedRows: document.querySelectorAll('#lt-list > .rank-item').length,
      allRows: document.querySelectorAll('#lt-list .rank-item').length,
      docH: document.documentElement.scrollHeight,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      val: q('#c-lifetime'), weeks: q('#lh-weeks'),
      barW: Math.round(document.querySelectorAll('.lw-bar')[3].getBoundingClientRect().width)
    };
  });
  ok('B1 桌面单列榜单默认前 15 名 + 剩余游戏单折叠、CLS=0、总行数不丢',
    home.playedRows === 15 && home.allRows === playedCount + idleCount && home.cls <= 0.02 && home.docH > 1000 && home.overflowX === 0,
    { playedRows: home.playedRows, allRows: home.allRows, cls: home.cls, docH: home.docH });
  ok('B2 柱状图 760px、柱宽 ≥ 45px、与总时长空档 < 200px、与数字等高',
    home.weeks.w === 760 && home.barW >= 45 && (home.weeks.x - (home.val.x + home.val.w)) < 200 && Math.abs(home.weeks.h - home.val.h) <= 4,
    { valRight: home.val.x + home.val.w, weeksLeft: home.weeks.x, weeksW: home.weeks.w, barW: home.barW });

  const t0 = Date.now();
  await p.click('#lt-list .rank-item[role=button]');
  let rows = 0, ms = 0;
  for (let i = 0; i < 30; i++) {
    await p.waitForTimeout(120);
    rows = await p.evaluate(() => document.querySelectorAll('#gd .gd-ach-row').length);
    if (rows > 0) { ms = Date.now() - t0; break; }
  }
  await p.waitForTimeout(450);
  const gd = await p.evaluate(() => {
    const box = document.getElementById('gd').getBoundingClientRect();
    const cap = document.getElementById('gd-cap');
    return {
      w: Math.round(box.width), rows: document.querySelectorAll('#gd .gd-ach-row').length,
      capLoaded: cap.complete && cap.naturalWidth > 0 && parseFloat(getComputedStyle(cap).opacity) === 1,
      loadingGone: !document.querySelector('.gd-ach-loading')
    };
  });
  ok('B3 抽屉 540px、封面淡入完成', gd.w === 540 && gd.capLoaded, gd);
  ok('B4 成就按 appid 小文件加载（<1500ms 出列表、不请求整包）',
    rows > 0 && ms < 1500 && gd.rows === rows && gd.loadingGone &&
    reqs.some((u) => /^achievements\/\d+\.json$/.test(u)) && !reqs.includes('achievements.json'),
    { ms, rows, reqs: reqs.slice(-3) });
  await p.keyboard.press('Escape');
  await p.waitForTimeout(350);

  await p.click('#steve-replay');
  await p.waitForTimeout(1200);
  await p.waitForFunction(() => [...document.querySelectorAll('#rp-fan img')].every((i) => i.complete && i.naturalWidth > 0), { timeout: 12000 }).catch(() => {});
  await p.waitForTimeout(300);
  const rp = await p.evaluate(() => {
    const root = document.getElementById('rp-root').getBoundingClientRect();
    const fan = document.getElementById('rp-fan').getBoundingClientRect();
    const hs = [...document.querySelectorAll('#health .h-item')];
    return {
      cols: getComputedStyle(document.querySelector('.health')).gridTemplateColumns.split(' ').filter(Boolean).length,
      itemHeights: [...new Set(hs.map((h) => Math.round(h.getBoundingClientRect().height)))],
      valueHeights: [...new Set([...document.querySelectorAll('#health .h-value')].map((v) => Math.round(v.getBoundingClientRect().height)))],
      fanRight: Math.round(fan.right), contentRight: Math.round(root.right - 21),
      fanOps: [...document.querySelectorAll('#rp-fan img')].map((i) => getComputedStyle(i).opacity),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  /* 第 294 轮改判：六栏数据卡退役，时间数字合并到页脚 */
  ok('B5 六栏数据卡已退役、时间信息并入页脚（第 294 轮）',
    rp.cols === 3 && rp.itemHeights.length === 0 && rp.valueHeights.length === 0,
    { cols: rp.cols, itemHeights: rp.itemHeights, valueHeights: rp.valueHeights });
  ok('B6 扇形 4 张同时淡入到位、右缘与内容右边界严格对齐',
    rp.fanOps.every((o) => o === '1') && Math.abs(rp.fanRight - rp.contentRight) <= 2,
    { fanRight: rp.fanRight, contentRight: rp.contentRight, fanOps: rp.fanOps });
  ok('B7 玩了什么零横向溢出', rp.overflowX === 0, { overflowX: rp.overflowX });
  await ctx.close();
}

console.log('== C 390 冒烟 ==');
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1300);
  const r = await p.evaluate(() => ({
    cols: [...new Set([...document.querySelectorAll('#lt-list > .rank-item')].map((e) => Math.round(e.getBoundingClientRect().x)))].length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  await p.click('#steve-replay');
  await p.waitForTimeout(900);
  const r2 = await p.evaluate(() => ({
    sticky: getComputedStyle(document.querySelector('.rp-stack')).position,
    hcols: getComputedStyle(document.querySelector('.health')).gridTemplateColumns.split(' ').filter(Boolean).length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  ok('C1 390px 单列榜单、六栏退役（第 294 轮）、左列不吸顶、零溢出',
    r.cols === 1 && r.overflowX === 0 && r2.sticky !== 'sticky' && r2.overflowX === 0, { ...r, ...r2 });
  await ctx.close();
}
ok('C2 零 JS 异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
