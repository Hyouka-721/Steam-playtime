/*
 * 第 286 轮验证：appid 292030 名称「巫师3：狂猎 — 重制版」→「巫师3：狂猎」
 * 用法：node tests/index/verify286.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};
const rd = (p) => fs.readFileSync(p, 'utf8');
const OLD = '巫师3：狂猎 — 重制版';
const NEW = '巫师3：狂猎';
const files = [
  'data/overrides/game-names.json',
  'data/overrides/timeline-extra.json',
  'docs/data/achievements.json',
  'docs/data/achievements/292030.json',
  'docs/data/meta.json',
  'docs/index.html'
];

console.log('== A 静态 ==');
ok('A1 六处数据/覆盖表/内联块零旧名残留', files.every((f) => !rd(f).includes(OLD)));
ok('A2 六处均含新名', files.every((f) => rd(f).includes(NEW)));
ok('A3 名称覆盖表与成就拆分文件精确等于新名',
  JSON.parse(rd('data/overrides/game-names.json'))['292030'] === NEW &&
  JSON.parse(rd('docs/data/achievements/292030.json')).name === NEW);
const meta = JSON.parse(rd('docs/data/meta.json'));
const tl = JSON.parse(rd('data/overrides/timeline-extra.json'));
const extra292 = (Array.isArray(tl) ? tl : tl.items || []).filter((e) => e.appid === '292030');
ok('A4 meta 终身榜与时间轴补录均为新名',
  meta.games_lifetime['292030']?.name === NEW &&
  extra292.length === 4 && extra292.every((e) => e.name === NEW),
  { lifetime: meta.games_lifetime['292030']?.name, extra: extra292.length });

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1100);
const r = await p.evaluate(() => ({
  rankNames: [...document.querySelectorAll('.rank-name-t')].map((e) => e.textContent.trim()),
  hasOld: document.body.innerText.includes('巫师3：狂猎 — 重制版')
}));
ok('B1 榜单显示新名且零旧名', r.rankNames.includes('巫师3：狂猎') && !r.hasOld, r);
await p.click('#steve-replay');
await p.waitForTimeout(700);
ok('B2 汇总页零旧名、零异常',
  await p.evaluate(() => !document.body.innerText.includes('巫师3：狂猎 — 重制版')) && errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
