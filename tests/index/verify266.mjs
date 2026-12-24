/* 第 266 轮：画面右下角加入三个数据选项
 * 静态：三项文案 / data/meta.json 链接 / app.js v189 / style.css v215 / CSV 导出绑定
 * 运行时(1440/390)：三项可见且固定在右下角、两次下载触发并产出正确 CSV、meta.json 可访问、零溢出零异常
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

console.log('== A 静态 ==');
ok('A1 三个选项文案与 meta.json 链接齐全',
  /下载每日时长 CSV/.test(html) && /下载游戏累计 CSV/.test(html) &&
  /id="corner-meta"[^>]*href="data\/meta\.json"|href="data\/meta\.json"[^>]*id="corner-meta"/.test(html));
ok('A2 版本资源已 bump', /style\.css\?v=215/.test(html) && /app\.js\?v=189/.test(html));
ok('A3 CSV 导出绑定复用已有函数',
  /cornerDaily\.addEventListener\('click', \(\) => download\('daily-minutes\.csv', csvDaily\(\)\)\)/.test(js) &&
  /cornerLifetime\.addEventListener\('click', \(\) => download\('games-lifetime\.csv', csvLifetime\(\)\)\)/.test(js));
ok('A4 角标样式固定右下角且不碰冻结几何', /\.corner-tools \{[\s\S]*?position: fixed; right: 18px; bottom: 18px/.test(css));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now() + w, { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);

  const r = await p.evaluate(() => {
    const box = document.getElementById('corner-tools');
    const st = getComputedStyle(box);
    const rc = box.getBoundingClientRect();
    return {
      texts: [...box.querySelectorAll('button, a')].map(e => e.textContent.trim()),
      metaHref: document.getElementById('corner-meta').getAttribute('href'),
      position: st.position,
      rightGap: Math.round(innerWidth - rc.right),
      bottomGap: Math.round(innerHeight - rc.bottom),
      visible: rc.width > 0 && rc.height > 0 && st.visibility === 'visible',
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('B ' + w + 'px 三项可见且固定右下角',
    r.texts.join('|') === '下载每日时长 CSV|下载游戏累计 CSV|查看 meta.json' &&
    r.metaHref === 'data/meta.json' && r.position === 'fixed' && r.visible &&
    r.rightGap >= 8 && r.rightGap <= 22 && r.overflowX === 0, r);

  const d1 = p.waitForEvent('download', { timeout: 10000 });
  await p.click('#corner-daily');
  const dl1 = await d1;
  const f1 = await dl1.path();
  const txt1 = fs.readFileSync(f1, 'utf8');
  ok('B ' + w + 'px 每日时长 CSV 下载正确',
    dl1.suggestedFilename() === 'daily-minutes.csv' &&
    txt1.replace(/^\ufeff/, '').startsWith('"date","total_minutes"') &&
    txt1.trim().split('\n').length > 30, { name: dl1.suggestedFilename(), lines: txt1.trim().split('\n').length });

  const d2 = p.waitForEvent('download', { timeout: 10000 });
  await p.click('#corner-lifetime');
  const dl2 = await d2;
  const f2 = await dl2.path();
  const txt2 = fs.readFileSync(f2, 'utf8');
  ok('B ' + w + 'px 游戏累计 CSV 下载正确',
    dl2.suggestedFilename() === 'games-lifetime.csv' &&
    txt2.replace(/^\ufeff/, '').startsWith('"appid","name","lifetime_minutes","last_played"') &&
    txt2.trim().split('\n').length > 5, { name: dl2.suggestedFilename(), lines: txt2.trim().split('\n').length });

  const meta = await p.evaluate(async () => {
    const r = await fetch('data/meta.json');
    const j = await r.json();
    return { status: r.status, generated_at: j.generated_at };
  });
  ok('B ' + w + 'px meta.json 可访问', meta.status === 200 && !!meta.generated_at, meta);
  await ctx.close();
}
ok('B3 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
