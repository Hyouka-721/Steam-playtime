import { V } from '../tools/versions.mjs';
/*
 * 第 312 轮验证：折叠条左对齐 + 去掉悬停整页封面底纹，改为行内微反馈
 *   A 静态：无 hero-bg / setHero；.idle-toggle 左对齐；封面悬停 transform 规则
 *   B 运行时：折叠条与榜单左缘对齐；悬停不生成整页底纹、封面微抬；移开复原；
 *            展开/收起仍正常；切汇总视图无异常；版本串同步
 * 用法：node tests/index/verify312.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};

const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');
const idx = fs.readFileSync('docs/index.html', 'utf8');
const app = strip(fs.readFileSync('docs/app.js', 'utf8'));
const rp = strip(fs.readFileSync('docs/replay.js', 'utf8'));
const scss = strip(fs.readFileSync('docs/style.css', 'utf8'));

console.log('== A 静态 ==');
ok('A1 整页封面底纹已删除（无 hero-bg / setHero / heroAppid / ensureHeroLayer）',
  !/hero-bg|setHero|heroAppid|ensureHeroLayer/.test(app) &&
  !/hero-bg/.test(scss) && !/setHero/.test(rp) && !/setHero/.test(idx));
ok('A2 折叠条左对齐：flex-start、左缘无自动外边距、与行内容同 12px 缩进',
  /\.idle-toggle \{[^}]*justify-content: flex-start/.test(scss) &&
  /\.idle-toggle \{[^}]*margin: 8px 0 4px/.test(scss) &&
  /\.idle-toggle \{[^}]*padding: 4px 12px/.test(scss) &&
  !/\.idle-toggle \{[^}]*margin: 8px auto/.test(scss));
ok('A3 替代特效只在行内：封面悬停轻微上浮放大（transform，不改页面背景）',
  /\.rank-capsule-wrap \{ transition: transform var\(--t-2\) var\(--ease\); \}/.test(scss) &&
  /\.rank-item:hover \.rank-capsule-wrap \{ transform: translateY\(-1px\) scale\(1\.035\); \}/.test(scss) &&
  /\.rank-item:hover \{ background: var\(--tint-2\); border-color: var\(--border\); \}/.test(scss));
ok('A4 版本串已同步（app.js / style.css）',
  new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(idx) &&
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(idx));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForSelector('#lt-list .rank-item', { state: 'visible', timeout: 30000 });
  await p.waitForTimeout(1100);

  const geo = await p.evaluate(() => {
    const t = document.getElementById('tail-toggle');
    const row = document.querySelector('#lt-list .rank-item');
    const list = document.getElementById('lt-list');
    const label = t.querySelector('.idle-label');
    const tr = t.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const lr = list.getBoundingClientRect();
    const cs = getComputedStyle(t);
    return {
      label: t.textContent.trim(),
      toggleLeft: +tr.left.toFixed(1), listLeft: +lr.left.toFixed(1), rowLeft: +rr.left.toFixed(1),
      togglePadLeft: cs.paddingLeft, justify: cs.justifyContent,
      textLeft: +label.getBoundingClientRect().left.toFixed(1),
      rowTextLeft: +row.querySelector('.rank-no').getBoundingClientRect().left.toFixed(1)
    };
  });
  ok('B1 折叠条与榜单左缘对齐，文字与行首序号同一 12px 缩进',
    geo.label === '其余 42 ▾' &&
    Math.abs(geo.toggleLeft - geo.listLeft) <= 1.5 &&
    Math.abs(geo.toggleLeft - geo.rowLeft) <= 1.5 &&
    geo.justify === 'flex-start' && geo.togglePadLeft === '12px' &&
    Math.abs(geo.textLeft - geo.rowTextLeft) <= 1.5, geo);

  const before = await p.evaluate(() => {
    const html = getComputedStyle(document.documentElement, '::before');
    const body = getComputedStyle(document.body);
    return { htmlBg: html.backgroundImage, bodyBg: body.backgroundImage, layers: document.querySelectorAll('.hero-bg, #hero-bg').length };
  });
  await p.hover('#lt-list .rank-item');
  await p.waitForTimeout(380);
  const hov = await p.evaluate(() => {
    const row = document.querySelector('#lt-list .rank-item:hover');
    const wrap = row?.querySelector('.rank-capsule-wrap');
    const wrapAt = document.querySelector('#lt-list .rank-item .rank-capsule-wrap');
    const html = getComputedStyle(document.documentElement, '::before');
    return {
      hovered: !!row,
      heroLayers: document.querySelectorAll('.hero-bg, #hero-bg').length,
      heroById: !!document.getElementById('hero-bg'),
      bodyBg: getComputedStyle(document.body).backgroundImage,
      htmlBg: html.backgroundImage,
      wrapTransform: wrap ? getComputedStyle(wrap).transform : 'none',
      rowBg: row ? getComputedStyle(row).backgroundColor : '',
      rowBorder: row ? getComputedStyle(row).borderTopColor : '',
      at: wrap ? +wrap.getBoundingClientRect().top.toFixed(1) : 0,
      total: wrapAt ? +wrapAt.getBoundingClientRect().top.toFixed(1) : 0
    };
  });
  const m = /^matrix\(([^)]+)\)$/.exec(hov.wrapTransform);
  const parts = m ? m[1].split(',').map(Number) : [];
  ok('B2 悬停不再生成整页封面底纹，页面背景层保持不变',
    hov.hovered && hov.heroLayers === 0 && !hov.heroById &&
    hov.bodyBg === before.bodyBg && hov.htmlBg === before.htmlBg && before.layers === 0,
    { heroLayers: hov.heroLayers, bodyBg: hov.bodyBg, htmlBg: before.htmlBg.slice(0, 40) });
  ok('B3 替代反馈：悬停行底色/描边仍在，封面轻微放大上移（scale≈1.035）',
    hov.rowBg !== 'rgba(0, 0, 0, 0)' && parts.length === 6 &&
    Math.abs(parts[0] - 1.035) < 0.01 && Math.abs(parts[3] - 1.035) < 0.01 &&
    parts[5] < -0.3 && parts[5] > -2.5, { bg: hov.rowBg, transform: hov.wrapTransform, parts });

  await p.mouse.move(720, 420);
  await p.waitForTimeout(360);
  const off = await p.evaluate(() => {
    const wrap = document.querySelector('#lt-list .rank-item .rank-capsule-wrap');
    return { transform: getComputedStyle(wrap).transform, hero: !!document.getElementById('hero-bg') };
  });
  ok('B4 鼠标移开后封面恢复原位，仍无任何整页底纹元素',
    off.transform === 'none' && !off.hero, off);

  await p.click('#tail-toggle');
  await p.waitForTimeout(240);
  const open = await p.evaluate(() => {
    const t = document.getElementById('tail-toggle');
    const list = document.getElementById('lt-list');
    const r = t.getBoundingClientRect();
    return {
      label: t.textContent.trim(),
      hidden: document.getElementById('tail-list').hidden,
      rows: document.querySelectorAll('#tail-list .rank-item').length,
      leftGap: +(r.left - list.getBoundingClientRect().left).toFixed(1)
    };
  });
  ok('B5 展开后仍左对齐，文案「收起 ▴」，42 行长尾正常显示',
    open.label === '收起 ▴' && !open.hidden && open.rows === 42 && Math.abs(open.leftGap) <= 1.5, open);
  await p.click('#tail-toggle');
  await p.waitForTimeout(120);

  await p.click('#steve-replay');
  await p.waitForFunction(() => document.querySelector('.view.active')?.id === 'view-replay', { timeout: 15000 });
  await p.waitForTimeout(450);
  const replay = await p.evaluate(() => ({
    active: document.querySelector('.view.active')?.id,
    cards: document.querySelectorAll('#view-replay .hx-c').length,
    err: window.__replayErr || null
  }));
  ok('B6 移除 setHero 注入后汇总视图仍正常挂载（点阵存在）',
    replay.active === 'view-replay' && replay.cards >= 300, { active: replay.active, cards: replay.cards });
  await ctx.close();
}

ok('C 全程零页面异常', errs.length === 0, errs.slice(0, 3));
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
