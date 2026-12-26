import { V } from '../tools/versions.mjs';
/*
 * 第 305 轮验证：「最近玩过」封面扇形单独固定用 460 原图（其余封面仍走 320 变体）
 * 用法：node tests/index/verify305.mjs（需本地服务 8895）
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
const js = fs.readFileSync('docs/app.js', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 230 / replay 41',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 扇形渲染只用 CAPSULE 原图、不设 srcset，榜单/时间轴仍用 CAPSULE_SET',
  /function renderReplayFan\(\)/.test(js) &&
  /box\.innerHTML = list\.map\(\(g\) =>\s*`<img src="\$\{CAPSULE\(g\.appid\)\}" alt="" title="\$\{escapeHtml\(g\.name\)\}" loading="eager" decoding="async">`/.test(js) &&
  /CAPSULE_SET\(g\.appid\)/.test(fs.readFileSync('docs/replay.js', 'utf8')));
ok('A3 扇形样式与旋转未变、≤860px 隐藏',
  /\.rp-fan img \{[^}]*width: 150px;[^}]*height: 70px;/.test(rcss) &&
  /\.rp-fan img:nth-child\(4\) \{ transform: rotate\(9deg\)/.test(rcss) &&
  /@media \(max-width: 860px\) \{\s*\.rp-fan \{ display: none; \}/.test(rcss));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h, dpr] of [[1440, 900, 1], [1440, 900, 2], [390, 844, 1]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);
  if (w === 1440) { await p.click('#steve-replay'); await p.waitForTimeout(700); }
  await p.waitForFunction(() => {
    const imgs = [...document.querySelectorAll('#rp-fan img')];
    return imgs.length === 4 && imgs.every((i) => i.complete && i.naturalWidth > 0);
  }, { timeout: 12000 }).catch(() => {});
  const r = await p.evaluate(() => {
    const fan = document.getElementById('rp-fan');
    const imgs = [...fan.querySelectorAll('img')];
    const caps = [...document.querySelectorAll('#lt-list .rank-capsule')];
    return {
      dpr: window.devicePixelRatio,
      fanDisplay: getComputedStyle(fan).display,
      srcs: imgs.map((i) => i.getAttribute('src')),
      currentSrcs: imgs.map((i) => i.currentSrc.split('/').pop()),
      hasSrcset: imgs.map((i) => i.hasAttribute('srcset')),
      naturalWidths: imgs.map((i) => i.naturalWidth),
      naturalHeights: imgs.map((i) => i.naturalHeight),
      loaded: imgs.map((i) => i.classList.contains('is-loaded')),
      listCaps: caps.slice(0, 3).map((i) => (i.currentSrc || i.dataset.src || '').split('/').pop()),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  if (w === 1440) {
    const wanted = [646570, 458710, 431960, 281990].map((id) => `${id}.webp`);
    ok(`B ${w}px @${dpr}x 扇形 4 张均命中 460 原图且无 srcset，榜单 srcset 响应不变`,
      r.fanDisplay === 'flex' &&
      r.srcs.every((s, i) => s.endsWith('/' + r.currentSrcs[i])) && r.currentSrcs.join('|') === wanted.join('|') &&
      r.hasSrcset.every((v) => !v) &&
      r.naturalWidths.every((v) => v === 460) && r.naturalHeights.every((v) => v === 215) &&
      r.loaded.every(Boolean) &&
      r.listCaps.slice(1).every((s) => dpr === 1 ? s.endsWith('-320.webp') : !s.endsWith('-320.webp')) &&
      r.overflowX === 0, r);
  } else {
    ok(`B ${w}px 窄屏扇形隐藏、榜单仍用 320 变体、零溢出`,
      r.fanDisplay === 'none' && r.listCaps.slice(1).every((s) => s.endsWith('-320.webp')) && r.overflowX === 0, r);
  }
  await ctx.close();
}
ok('B4 全程零页面异常', errs.length === 0, errs);
await browser.close();
console.log(`\n=== ${pass} pass / ${fail} fail ===`);
process.exit(fail ? 1 : 0);
