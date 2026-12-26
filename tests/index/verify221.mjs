import { V } from '../tools/versions.mjs';
/* 第 221 轮：单游戏抽屉的成就列表加对应图标
 *   ① app.js gd-ach-row 渲染 a.icon（Steam CDN），复用 onerror 降级为占位块
 *   ② style.css 新增 .gd-ach-icon/.gd-ach-icon-ph（24px），行改为 align-items:center
 *   ③ 数据自带 icon 字段，无需新增接口
 * 判据：静态 5 + 运行时 5 = 10 条。
 * 用法：node tests/index/verify221.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const css = rd('style.css');
const js = rd('app.js');
const html = rd('index.html');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
ok(`A1 版本 style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}`,
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));
ok('A2 抽屉成就行渲染 a.icon',
  /class="gd-ach-icon" src="\$\{escapeHtml\(a\.icon\)\}"/.test(js));
ok('A3 onerror 降级为同尺寸占位块',
  /replaceWith\(Object\.assign\(document\.createElement\('span'\),\{className:'icon-ph gd-ach-icon-ph'\}\)\)/.test(js));
ok('A4 .gd-ach-icon/.gd-ach-icon-ph 尺寸 24px',
  /\.gd-ach-icon, \.gd-ach-icon-ph \{[\s\S]*?width: 24px; height: 24px;/.test(css));
ok('A5 成就行改为居中对齐（容纳图标）',
  /\.gd-ach-row \{[\s\S]*?align-items: center/.test(css));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
const BASE = 'http://127.0.0.1:8895/index.html?t=' + Date.now();
await page.goto(BASE, { waitUntil: 'load', timeout: 40000 });
await page.click('#lt-list .rank-item[data-appid="646570"]');
await page.waitForSelector('#gd.is-open', { timeout: 10000 });
await page.waitForSelector('#gd-ach .gd-ach-row', { timeout: 20000 });
await page.waitForTimeout(1200);
const r = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('#gd-ach .gd-ach-row')];
  const imgs = [...document.querySelectorAll('#gd-ach .gd-ach-icon')];
  const cs = imgs[0] ? getComputedStyle(imgs[0]) : null;
  const first = rows[0];
  const name = first?.querySelector('.gd-ach-name');
  return {
    game: document.getElementById('gd-name')?.textContent,
    rows: rows.length, icons: imgs.length,
    srcOK: (imgs[0]?.getAttribute('src') || '').startsWith('img/ach/'),
    iconW: cs?.width, iconH: cs?.height,
    layoutOK: imgs[0] && name ? imgs[0].getBoundingClientRect().right <= name.getBoundingClientRect().left + 1 : false,
    nameText: name?.textContent,
    truncated: /仅显示最近 40 项/.test(document.getElementById('gd-ach')?.textContent || ''),
    note: document.getElementById('gd-ach-note')?.textContent,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
});
ok('B1 杀戮尖塔抽屉展示全部 46 项成就且每行带图标（无 40 项截断）',
  r.game === '杀戮尖塔' && r.rows === 46 && r.icons === 46 && !r.truncated,
  { game: r.game, rows: r.rows, icons: r.icons, truncated: r.truncated });
ok('B2 图标来自本地镜像（第 222 轮本地化）', r.srcOK, { srcOK: r.srcOK });
ok('B3 图标尺寸 24×24px', r.iconW === '24px' && r.iconH === '24px', { w: r.iconW, h: r.iconH });
ok('B4 图标在名称左侧、名称文案保留', r.layoutOK && !!r.nameText, { layoutOK: r.layoutOK, name: r.nameText });
ok('B5 无横向溢出、无页面异常', !r.overflow && errs.length === 0, { overflow: r.overflow, errs: errs.slice(0, 3) });

console.log(`\n第 221 轮 Index 侧：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
