/*
 * 第 245 轮验证：首页史蒂夫头像 = 氛围快捷开关
 *  - 静态：HTML 头像恢复可点击语义、ambience.js 有头像绑定、CSS 交互样式恢复
 *  - 运行时：点击三态循环 关→流星→雨滴、键盘 Enter/空格、与页脚按钮双向同步、
 *             localStorage 持久化、跨页同步到观影页、reduced-motion 降级、观影页零影响
 * 用法：node tests/index/verify245.mjs（需本地服务 8895）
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
const amb = rd('docs/ambience.js');
const css = rd('docs/style.css');
const watchJs = rd('docs/watch.js');

ok('A1 头像有 id/role/tabindex/aria-label',
  /<div class="header-avatar" id="ambience-avatar" role="button" tabindex="0"\s+aria-label="切换背景氛围，当前：流星"><\/div>/.test(html));
ok('A2 ambience.js 有头像绑定与三态循环',
  /getElementById\('ambience-avatar'\)/.test(amb) && /'off', 'meteor', 'rain'/.test(amb) && /avatar\.addEventListener\('click', cycle\)/.test(amb));
ok('A3 ambience.js sync 回显头像 aria-label',
  /avatar\.setAttribute\('aria-label', '切换背景氛围，当前：' \+ LABEL\[mode\]\)/.test(amb));
ok('A4 CSS 头像交互样式恢复且 transition 契约保留',
  /\.header-avatar \{[^}]*cursor: pointer/.test(css) && /\.header-avatar:hover/.test(css) && /\.header-avatar:focus-visible/.test(css) && /\.header-avatar \{[\s\S]*?transition: transform \.18s ease;/.test(css));
ok('A5 观影页未引入头像氛围绑定（零影响）', !/ambience-avatar/.test(rd('docs/watch.html')) && !/ambience-avatar/.test(watchJs));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const open = async (url, init) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/' + url + '?v=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);
  return { ctx, p, errs };
};
const state = (p) => p.evaluate(() => ({
  mode: window.__ambience ? window.__ambience.mode() : null,
  stored: localStorage.getItem('ambience.mode'),
  avatarLabel: document.getElementById('ambience-avatar')?.getAttribute('aria-label'),
  avatarPressed: document.getElementById('ambience-avatar')?.getAttribute('aria-pressed'),
  footPressed: [...document.querySelectorAll('#ambience-seg button')].map((b) => b.getAttribute('aria-pressed')).join(','),
  footActive: [...document.querySelectorAll('#ambience-seg button')].findIndex((b) => b.getAttribute('aria-pressed') === 'true'),
  cursor: getComputedStyle(document.getElementById('ambience-avatar')).cursor
}));

// 从已知起点 off 开始
const h = await open('index.html', `localStorage.setItem('ambience.mode','off');`);
let s0 = await state(h.p);
ok('B1 初始 off：头像 aria-label 与页脚同步', s0.mode === 'off' && s0.avatarLabel.includes('关') && s0.footActive === 0, s0);

await h.p.click('#ambience-avatar');
await h.p.waitForTimeout(250);
let s1 = await state(h.p);
ok('B2 点1次 → 流星，页脚同步', s1.mode === 'meteor' && s1.stored === 'meteor' && s1.footActive === 1 && s1.avatarLabel.includes('流星'), s1);

await h.p.click('#ambience-avatar');
await h.p.waitForTimeout(250);
let s2 = await state(h.p);
ok('B3 点2次 → 雨滴，页脚同步', s2.mode === 'rain' && s2.stored === 'rain' && s2.footActive === 2 && s2.avatarLabel.includes('雨滴'), s2);

await h.p.click('#ambience-avatar');
await h.p.waitForTimeout(250);
let s3 = await state(h.p);
ok('B4 点3次 → 回关，循环闭合', s3.mode === 'off' && s3.stored === 'off' && s3.footActive === 0, s3);

// 键盘 Enter
await h.p.focus('#ambience-avatar');
await h.p.keyboard.press('Enter');
await h.p.waitForTimeout(250);
let s4 = await state(h.p);
ok('B5 键盘 Enter 可切换', s4.mode === 'meteor', s4);
// 键盘空格
await h.p.keyboard.press('Space');
await h.p.waitForTimeout(250);
let s5 = await state(h.p);
ok('B6 键盘空格可切换', s5.mode === 'rain', s5);

// 页脚反向同步到头像
await h.p.evaluate(() => document.querySelector('#ambience-seg button[data-amb="off"]').click());
await h.p.waitForTimeout(250);
let s6 = await state(h.p);
ok('B7 页脚切换 → 头像 aria-label 反向同步', s6.mode === 'off' && s6.avatarLabel.includes('关') && s6.avatarPressed === 'false', s6);

ok('B8 头像为手型光标、零 JS 异常', s6.cursor === 'pointer' && h.errs.length === 0, { cursor: s6.cursor, errs: h.errs.slice(0, 3) });

// 跨页同步：带着 rain 状态打开观影页
const w = await open('watch.html', `localStorage.setItem('ambience.mode','rain');`);
const ws = await w.p.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  mode: window.__ambience ? window.__ambience.mode() : null,
  footActive: [...document.querySelectorAll('#ambience-seg button')].findIndex((b) => b.getAttribute('aria-pressed') === 'true'),
  avatarIsView: !!document.getElementById('w-avatar'),
  posters: document.querySelectorAll('.poster').length
}));
ok('B9 观影页仍纯 cinema、读到跨页 rain 状态', ws.theme === 'cinema' && ws.mode === 'rain' && ws.footActive === 2, ws);
ok('B10 观影页头像仍是视图按钮、海报正常、零异常', ws.avatarIsView && ws.posters > 0 && w.errs.length === 0, ws);

// reduced-motion 降级
const r = await open('index.html', `localStorage.setItem('ambience.mode','meteor');`);
await r.p.emulateMedia({ reducedMotion: 'reduce' });
await r.p.reload({ waitUntil: 'load' });
await r.p.waitForTimeout(900);
await r.p.click('#ambience-avatar');
await r.p.waitForTimeout(250);
const rs = await state(r.p);
ok('B11 减少动效下点击头像保持 off', rs.mode === 'off', rs);

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
