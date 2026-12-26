import { V } from '../tools/versions.mjs';
/* 第 239 轮：影院黑主题下方补三层固定光（左暖/右冷/底部暖），用 fixed 钉在视口，
 *   给海报墙背后的留白添层次；海报卡片实底挡住光，不受影响。
 *   单侧 bump：watch.css v98->99（watch.js 保持 v72）。
 * 判据：静态 5 + 运行时 6 = 11 条。
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';
const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x))); };

const html = rd('watch.html');
const css = rd('watch.css');
const glowBlock = (css.match(/--bg-glow:([^;]+);/) || [])[1] || '';

console.log('== A 静态 ==');
ok('A1 --bg-glow 含 7 层（顶部4 + 下方3）', (glowBlock.match(/gradient\(/g) || []).length === 7, { layers: (glowBlock.match(/gradient\(/g) || []).length });
ok('A2 下方三层固定光存在（左暖/右冷/底部暖）', /at 5% 72%/.test(glowBlock) && /at 95% 76%/.test(glowBlock) && /at 50% 103%/.test(glowBlock));
ok('A3 body attachment = 4×scroll + 3×fixed', /background-attachment: scroll, scroll, scroll, scroll, fixed, fixed, fixed;/.test(css));
ok('A4 页眉含向下延续渐变', /linear-gradient\(180deg, rgba\(232, 176, 75, 0\.11\), transparent 100%\),[\s\S]*?var\(--header-bg\)/.test(css));
ok('A5 css bump 到 v99，js 仍 v72', new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));

console.log('== B 运行时（本地 8895）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });
// 确保第一张海报图片加载完成（懒加载需进视口）
await p.evaluate(() => window.scrollTo(0, 0));
await p.waitForFunction(() => { const img = document.querySelector('.poster img'); return img && img.naturalWidth > 0; }, null, { timeout: 15000 }).catch(() => {});
/* 第 306 轮：等 160ms 淡入真正落定再读 opacity，避免慢机器上 0.999 毛刺 */
await p.waitForFunction(() => { const img = document.querySelector('.poster img'); return img && getComputedStyle(img).opacity === '1'; }, null, { timeout: 5000 }).catch(() => {});
await p.waitForTimeout(300);

const r = await p.evaluate(() => {
  const body = getComputedStyle(document.body);
  const layers = (body.backgroundImage.match(/gradient\(/g) || []).length;
  const attach = body.backgroundAttachment;
  const poster = document.querySelector('.poster');
  const pcs = poster ? getComputedStyle(poster) : null;
  const img = poster && poster.querySelector('img');
  return {
    layers,
    attach,
    fixedCount: (attach.match(/fixed/g) || []).length,
    scrollCount: (attach.match(/scroll/g) || []).length,
    posterBgImage: pcs ? pcs.backgroundImage : null,
    posterImgOpacity: img ? getComputedStyle(img).opacity : null,
    posterImgLoaded: img ? img.naturalWidth > 0 : false,
    posterImgOk: !!img,
    title: document.getElementById('w-title') && document.getElementById('w-title').textContent.trim(),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 body 计算背景 7 层', r.layers === 7, { layers: r.layers });
ok('B2 计算 attachment 4 scroll + 3 fixed', r.scrollCount === 4 && r.fixedCount === 3, { attach: r.attach });
ok('B3 下方光随视口固定（fixed 生效）', r.fixedCount === 3);
ok('B4 海报图片不透明铺满（光不透到海报上）', r.posterImgOpacity === '1' && r.posterImgLoaded, { opacity: r.posterImgOpacity, loaded: r.posterImgLoaded });
ok('B5 海报图片仍在（光未遮挡海报）', r.posterImgOk);
ok('B6 零横向溢出、零 JS 异常', r.overflowX === 0 && errs.length === 0, { overflowX: r.overflowX, errs: errs.slice(0, 3) });

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
