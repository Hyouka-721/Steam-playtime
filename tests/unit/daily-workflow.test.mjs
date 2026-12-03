/* 第 166 轮：daily.yml 双时段采集契约（纯 Node，不需要浏览器）
 *
 * 背景：GitHub Actions cron 严重延迟/漏采，导致 11-30 数据晚到、12-01 数据丢失。
 * 修复：加北京 6:30（UTC 22:30）错峰时段，用「前一天完整终态」覆盖 23:30 的
 *       「当天 23:30 状态」；通过 github.event.schedule 区分，只让 6:30 带 FORCE。
 *
 * 守三条：① 两个 cron 都在 ② 6:30 带 FORCE ③ 23:30 与手动触发不被强制覆盖
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const yml = fs.readFileSync(ROOT + '.github/workflows/daily.yml', 'utf8');

test(' daily.yml 有 23:30 与 06:30 两个采集时段（UTC 15:30 / 22:30）', () => {
  assert.match(yml, /cron: '30 15 \* \* \*'/);   // 北京 23:30
  assert.match(yml, /cron: '30 22 \* \* \*'/);   // 北京 06:30
});

test('FORCE 只在 6:30 错峰时段生效（用 github.event.schedule 区分）', () => {
  const m = yml.match(/FORCE:\s*\$\{\{([^}]+)\}\}/);
  assert.ok(m, 'FORCE 必须用表达式区分时段');
  assert.match(m[1], /github\.event\.schedule == '30 22 \* \* \*'/);
  assert.match(m[1], /inputs\.force/);           // 手动触发仍用用户选择
});

test('6:30 时段靠 FORCE 覆盖同日快照（槽位保护默认会跳过）', () => {
  // fetch.mjs 的同日快照默认跳过，第二时段必须 FORCE 才有意义
  const fetch = fs.readFileSync(ROOT + 'scripts/pipeline/fetch.mjs', 'utf8');
  assert.match(fetch, /已存在，跳过（需要覆盖请设 FORCE=true）/);
  assert.match(fetch, /process\.env\.FORCE/);
});

test('两个时段归属同一天：6:30 的 hour<12 回退规则仍在', () => {
  const fetch = fs.readFileSync(ROOT + 'scripts/pipeline/fetch.mjs', 'utf8');
  assert.match(fetch, /hour < 12 \? addDays\(today, -1\) : today/);
});

test('第 170 轮改判：外部定时器也走 resolveDataDate（凌晨抓归前一天）', () => {
  /* 第 167 轮原设「固定北京当天」，但定时器每 3 小时跑，凌晨抓的是前一天终态，
     固定当天会把前一天游玩算到当天——正是 11-30/12-01 错位场景。
     resolveDataDate 的 hour<12 规则本就为此设计，external_trigger 不再覆盖日期。 */
  assert.match(yml, /external_trigger:/);
  assert.match(yml, /EXTERNAL_TRIGGER:\s*\$\{\{\s*inputs\.external_trigger/);
  const fetch = fs.readFileSync(ROOT + 'scripts/pipeline/fetch.mjs', 'utf8');
  assert.match(fetch, /process\.env\.OVERRIDE_DATE\?\.trim\(\) \|\| resolveDataDate\(\)/);
  assert.doesNotMatch(fetch, /externalTrigger \? shanghaiDate\(\)/);
});

test('外部定时器触发强制 FORCE 覆盖（否则槽位保护跳过）', () => {
  const m = yml.match(/FORCE:\s*\$\{\{([^}]+)\}\}/);
  assert.match(m[1], /inputs\.external_trigger && 'true'/);
});
