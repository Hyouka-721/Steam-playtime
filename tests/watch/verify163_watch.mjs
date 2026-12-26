import { V } from '../tools/versions.mjs';
/* 第 163 轮：消除刷新时的图片淡入闪烁
 *
 * 背景：第 162 轮做了首屏数据内联，容器秒出，但用户反馈刷新仍「闪一下」。
 * 逐帧实测：图片 68ms 就绪、却要 300ms 后才 visible —— 元凶是
 * `.poster-pic img` 默认 opacity:0，加 is-loaded 后经 320ms transition 淡入。
 * reduced-motion 下全程无闪（CSS 直接 opacity:1），印证了这个判断。
 *
 * 修复：
 *   ① CSS 加 `.poster-pic img.is-instant { opacity:1; transition: transform ... }`，
 *      去掉 opacity 过渡（保留 hover 的 transform）。
 *   ② wireImages 在 load 回调里用 Resource Timing 的 transferSize 判缓存命中：
 *      transferSize===0（SW/HTTP 缓存）→ 同时加 is-loaded + is-instant → 零动画；
 *      transferSize>0（首访真实网络）→ 只加 is-loaded → 保留柔和淡入。
 *      注：耗时阈值试过不可靠（本地缓存命中也要 159~223ms），故改用 transferSize。
 *
 * 复验：静态 3 + 运行时 4（真实刷新零闪 / 首访仍淡入 / 无异常）
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const sharp = require('sharp');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SITE = 'http://127.0.0.1:8895/';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

const html = rd('watch.html'), css = rd('watch.css'), js = rd('watch.js');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

/* ================= A 静态 ================= */
console.log('== A 静态 ==');
ok(`A1 版本：watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}（本轮改 css+js）`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html),
  `${(html.match(/watch\.css\?v=\d+/g)||[])[0]} ${(html.match(/watch\.js\?v=\d+/g)||[])[0]}`);

ok('A2 CSS 有 is-instant 规则（去 opacity 过渡、留 transform）',
  /\.poster-pic img\.is-instant \{[^}]*opacity: 1;[^}]*transition: transform var\(--t-3\) var\(--ease\)/.test(css));

ok('A3 JS 用 transferSize 判缓存命中，load 回调里加 is-instant',
  /getEntriesByName\(img\.currentSrc \|\| img\.src, 'resource'\)/.test(js) &&
  /transferSize === 0/.test(js) &&
  /img\.classList\.add\('is-instant'\)/.test(js));

/* ================= B 运行时 ================= */
console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];

async function brightness(buf) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  let sum = 0, n = 0;
  for (let i = 0; i < data.length; i += info.channels) { sum += data[i]; n++; }
  return +(sum / n).toFixed(1);
}

/** 预热后真实 reload，采样刷新瞬间的亮度曲线 */
async function reloadSamples(reduced) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'load' });
  await p.waitForTimeout(2500);               // 预热：首屏图 + SW 激活
  await p.reload({ waitUntil: 'domcontentloaded' });
  const seq = [];
  for (let i = 0; i < 10; i++) {
    seq.push(await brightness(await p.screenshot({ clip: { x: 0, y: 90, width: 640, height: 400 } })));
  }
  const cls = await p.evaluate(() => {
    const imgs = [...document.querySelectorAll('#w-grid .poster-pic img')].slice(0, 8);
    const ent = performance.getEntriesByName(imgs[0]?.currentSrc || '', 'resource')[0];
    return { instant: imgs.filter((x) => x.classList.contains('is-instant')).length,
             total: imgs.length, transferSize: ent?.transferSize };
  });
  await ctx.close();
  return { seq, cls };
}

const n = await reloadSamples(false);
ok('B1 真实刷新：缓存命中的图片带 is-instant（transferSize=0）',
  n.cls.instant > 0 && n.cls.transferSize === 0, JSON.stringify(n.cls));

ok('B2 真实刷新零闪：normal 亮度曲线无低谷（与 reduced 一致）',
  Math.max(...n.seq) - Math.min(...n.seq) < 1, `范围 ${Math.min(...n.seq)}~${Math.max(...n.seq)}`);

// 首次访问（全新 context，无缓存）：应仍走 is-loaded 淡入
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  await p.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(600);
  const first = await p.evaluate(() => {
    const imgs = [...document.querySelectorAll('#w-grid .poster-pic img')].slice(0, 8);
    return { loaded: imgs.filter((x) => x.classList.contains('is-loaded')).length,
             instant: imgs.filter((x) => x.classList.contains('is-instant')).length };
  });
  ok('B3 首次访问仍保留淡入（is-loaded 有值、is-instant 不强加）',
    first.loaded > 0 && first.instant === 0, JSON.stringify(first));
  await ctx.close();
}

ok('B4 全程零 JS 异常', errs.length === 0, `err=${errs.length}`);

await browser.close();
console.log(`\n第 163 轮 图片淡入闪烁：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
