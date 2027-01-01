import { V } from '../tools/versions.mjs';
import { ensureReplay, measureSplit, splitOk } from '../tools/replay-geometry.mjs';
/* 第 269 轮：
 *  1) 主界面柱状图悬停气泡由黑色改为与主题一致的暖阳米色；
 *  2) 「玩了什么」标题区右侧加入「最近玩过」封面扇形叠放（方案 D）。
 * 静态：.lw-tip 不再用黑色 #14141a、改用米色变量；#rp-fan 在 rp-summary-head 内；renderReplayFan 存在
 * 运行时(1440/390)：气泡底色为浅米色且文字深色；扇形 4 张封面在标题右侧、按最近游玩的 4 款填充、
 *                  与内容右边缘对齐、图片加载成功、≤860 隐藏、零溢出零异常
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

console.log('== A 静态 ==');
const tipBlock = (css.match(/\.lw-tip \{[\s\S]*?\}/) || [''])[0];
ok('A1 柱状图气泡改用米色主题变量、不再黑色底',
  /background: var\(--panel-hi\)/.test(tipBlock) && /color: var\(--text-strong\)/.test(tipBlock) &&
  !/#14141a/.test(tipBlock));
ok('A2 #rp-fan 位于 rp-summary-head 内且初始隐藏（注释归档后改用稳定结构锚点「左列上下叠」）',
  /<div class="rp-summary-head">[\s\S]*?<div class="rp-fan" id="rp-fan" aria-hidden="true" hidden><\/div>[\s\S]*?<\/div>\s*<!-- 左列上下叠/.test(html));
ok('A3 渲染函数与样式齐全',
  /function renderReplayFan\(\)/.test(js) && /renderReplayFan\(\);/.test(js) &&
  /\.rp-fan \{[\s\S]*?display: flex/.test(rcss) && /\.rp-fan img:nth-child\(4\)/.test(rcss) &&
  /@media \(max-width: 860px\) \{\s*\.rp-fan \{ display: none; \}/.test(rcss));
ok('A4 版本串 style 230 / replay 26 / app 198',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));

// 期望：按 last_played 倒序（同日按累计时长倒序）取前 4 款已玩游戏
const meta = JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8'));
const expectGames = Object.values(meta.games_lifetime || {})
  .filter((g) => g && g.appid && g.name && (g.lifetime_minutes ?? 0) > 0)
  .sort((a, b) => String(b.last_played ?? '').localeCompare(String(a.last_played ?? '')) ||
    ((b.lifetime_minutes ?? 0) - (a.lifetime_minutes ?? 0)))
  .slice(0, 4)
  .map((g) => [g.name, `img/covers/${g.appid}.webp`]);
console.log('期望扇形封面:', JSON.stringify(expectGames));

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

  // 1) 柱状图气泡颜色（主界面）
  await p.hover('#lh-weeks .lw-bar:nth-of-type(6)');
  await p.waitForTimeout(250);
  const tip = await p.evaluate(() => {
    const t = document.getElementById('lw-tip');
    const cs = getComputedStyle(t);
    const root = getComputedStyle(document.documentElement);
    const rgb = (s) => (s.match(/\d+/g) || []).map(Number);
    const bg = rgb(cs.backgroundColor), fg = rgb(cs.color);
    const lum = (c) => (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114);
    return {
      hidden: t.hidden, bg: cs.backgroundColor, color: cs.color,
      panelHi: root.getPropertyValue('--panel-hi').trim(),
      bgLum: Math.round(lum(bg)), fgLum: Math.round(lum(fg)),
      text: t.innerText.replace(/\s+/g, ' ').trim()
    };
  });
  ok('B ' + w + 'px 气泡为浅米色底、深色文字（非黑底）',
    !tip.hidden && tip.bgLum >= 220 && tip.fgLum <= 110 && tip.bg === 'rgb(255, 248, 238)' && tip.text.length > 0, tip);
  await p.mouse.move(5, 5);

  // 2) 「玩了什么」扇形
  await p.click('#steve-replay');
  await p.waitForTimeout(900);
  if (w === 1440) {
    await p.waitForFunction(() => {
      const imgs = [...document.querySelectorAll('#rp-fan img')];
      return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0);
    }, { timeout: 12000 }).catch(() => {});
  }
  const r = await p.evaluate(() => {
    const fan = document.getElementById('rp-fan');
    const head = document.querySelector('.rp-summary-head');
    const root = document.getElementById('rp-root');
    const imgs = [...fan.querySelectorAll('img')];
    const fr = fan.getBoundingClientRect();
    const rr = root.getBoundingClientRect();
    const hx = document.querySelector('#rp-sec-heatmap').getBoundingClientRect();
    const boxes = imgs.map((i) => i.getBoundingClientRect());
    const fanCenter = boxes.length ? (Math.min(...boxes.map((b) => b.left)) + Math.max(...boxes.map((b) => b.right))) / 2 : 0;
    const cs = getComputedStyle(fan);
    return {
      inHead: fan.closest('.rp-summary-head') === head,
      n: imgs.length,
      titles: imgs.map((i) => i.getAttribute('title')),
      srcs: imgs.map((i) => i.getAttribute('src')),
      loaded: imgs.map((i) => i.complete && i.naturalWidth > 0),
      rotated: imgs.map((i) => getComputedStyle(i).transform !== 'none'),
      display: cs.display,
      centered: Math.abs(fanCenter - (hx.left + hx.right) / 2) <= 1,
      inHeatmapX: boxes.length > 0 && Math.min(...boxes.map((b) => b.left)) >= hx.left &&
        Math.max(...boxes.map((b) => b.right)) <= hx.right,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  if (w === 1440) {
    await ensureReplay(p);
    const sg = await measureSplit(p);
    ok('B 1440px 扇形 4 张封面居中、按最近游玩填充、已加载并旋转（布局遵循第332轮契约）',
      r.inHead && r.n === 4 && r.titles.join('|') === expectGames.map((g) => g[0]).join('|') &&
      r.srcs.join('|') === expectGames.map((g) => g[1]).join('|') &&
      r.loaded.every(Boolean) && r.rotated.every(Boolean) && r.display !== 'none' &&
      splitOk(sg), { fan: r, split: sg });
  } else {
    ok('B 390px 扇形隐藏、零溢出',
      r.inHead && r.display === 'none' && r.overflowX === 0, r);
  }
  await ctx.close();
}
ok('B3 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
