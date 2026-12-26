import { V } from '../tools/versions.mjs';
/* 第 158 轮：完善项合集
 *   ① 年度影视海报补 srcset + sizes（DPR2 清晰）
 *   ② 历史旧红清零：verify57 自造素材、太平年评分现算、爆裂鼓手 tags 数据已补齐
 *   ③ 页眉 1px 差（第 132 轮已修，文档过时）
 *   ④ 歌单防缓存 + 封面去重校验（tests/unit/watch-songs.test.mjs，npm test 57/0）
 *
 * 复验：静态 3 + 运行时 4（srcset 选图 / DPR 分档 / 无异常）
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SITE = 'http://127.0.0.1:8895/';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

const html = rd('watch.html'), js = rd('watch.js');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

/* ================= A 静态 ================= */
console.log('== A 静态 ==');
ok(`A1 版本：watch.js\?v=${V('watch.js')}（本轮只改 js）`,
  new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html), (html.match(/watch\.js\?v=\d+/g)||[]).join(' '));

ok('A2 年度影视海报用了 posterSrcset + SIZES_ATTR',
  /var topSrcset = it \? posterSrcset\(it\) : ''/.test(js) &&
  /class="st-top-img" src=[\s\S]{0,200}sizes="' \+ SIZES_ATTR/.test(js));

ok('A3 verify57 自造 PNG、不再依赖临时目录',
  !/AppData\/Local\/Temp\/fx_verify/.test(fs.readFileSync(ROOT + 'tests/watch/verify57.mjs','utf8')) &&
  /sharp\(\{ create: \{ width: 800, height: 1200/.test(fs.readFileSync(ROOT + 'tests/watch/verify57.mjs','utf8')));

/* ================= B 运行时 ================= */
console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
async function probe(dpr) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'load' });
  await p.waitForSelector('#w-avatar', { timeout: 20000 });
  await p.waitForTimeout(1000);
  await p.click('#w-avatar');
  await p.waitForSelector('#w-tl .tl-item', { timeout: 20000 });
  await p.click('#w-avatar');
  await p.waitForSelector('.st-top-item', { timeout: 15000 });
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => {
    const imgs = [...document.querySelectorAll('.st-top-img')].filter(e => e.tagName === 'IMG');
    return {
      n: imgs.length,
      withSrcset: imgs.filter(i => i.srcset).length,
      sizes: imgs[0]?.getAttribute('sizes') || '',
      srcset: imgs[0]?.getAttribute('srcset') || '',
      picked: imgs.map(i => (i.currentSrc || '').split('/').pop())
    };
  });
  await ctx.close();
  return r;
}

const d1 = await probe(1), d2 = await probe(2);
ok('B1 9 张年度影视海报全部带 srcset + sizes',
  d1.n === 9 && d1.withSrcset === 9 && /min-width: 1440px/.test(d1.sizes) &&
  /320w/.test(d1.srcset) && /640w/.test(d1.srcset),
  `n=${d1.n} srcset=${d1.withSrcset}`);

ok('B2 DPR1 选 320w 小图',
  d1.picked.some(x => /-320\.webp$/.test(x)), d1.picked[0]);

ok('B3 DPR2 选 640w 原图（不再模糊）',
  d2.picked.some(x => /-320\.webp$/.test(x) === false && /\.webp$/.test(x)), d2.picked[0]);

ok('B4 全程零 JS 异常', errs.length === 0, `err=${errs.length}`);

await browser.close();
console.log(`\n第 158 轮 完善项合集：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
