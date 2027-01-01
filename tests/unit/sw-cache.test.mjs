/* 第 169 轮：SW 数据请求必须绕开 HTTP 缓存（纯 Node，不需要浏览器）
 *
 * 背景：Pages 给所有文件 max-age=600。第 144 轮发现导航 HTML 会被旧 HTTP 缓存
 * 坑（发布后 10 分钟内老用户刷新仍拿旧 HTML），修法是导航传 cache:'reload'。
 * 第 169 轮发现同样的问题在数据文件上重演：daily/meta/watch.json 更新后，
 * 普通 fetch 命中浏览器 HTTP 缓存 → 用户看到「昨天数据跑到今天」的旧快照，
 * 必须硬刷才能看到——已重复三次。
 *
 * 守三条数据分支都带 cache:'reload'：导航 / APP_DATA(meta+daily) / DATA(watch.json)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const sw = fs.readFileSync(ROOT + 'docs/sw.js', 'utf8');

test('导航 HTML 网络优先且绕开 HTTP 缓存（第 144 轮）', () => {
  assert.match(sw, /netFirst\(req, SHELL, \{ cache: 'reload' \}\)/);
});

test('APP_DATA（meta + daily）绕开 HTTP 缓存（第 169 轮）', () => {
  // 必须精确匹配该分支，不能只检查文件里别处出现过 reload
  const m = sw.match(/if \(APP_DATA_RE\.test\(url\.pathname\)\) \{[\s\S]*?\n  \}/);
  assert.ok(m, '找不到 APP_DATA 分支');
  assert.match(m[0], /netFirst\(req, APP_DATA, \{ cache: 'reload' \}\)/);
});

test('DATA（watch.json）绕开 HTTP 缓存且复用 netFirst（第 169/171 轮）', () => {
  const m = sw.match(/if \(DATA_RE\.test\(url\.pathname\)\) \{[\s\S]*?\n  \}/);
  assert.ok(m, '找不到 DATA 分支');
  // 第 171 轮改判：原判据要求分支内手写 fetch(req,{cache:'reload'})，
  // 现改为调用与导航/APP_DATA 共用的 netFirst，等价且不会两处逻辑漂移。
  assert.match(m[0], /netFirst\(req, DATA_CACHE, \{ cache: 'reload' \}\)/);
  assert.doesNotMatch(m[0], /fetch\(req/);
});

test('断网回落仍保留（reload 失败时读 Cache Storage）', () => {
  assert.match(sw, /\.catch\(function \(\) \{[\s\S]*?caches\.open\(cacheName\)/);
});

test('SHELL 缓存名随版本戳自动同步，无需人工 bump（第 333 轮）', () => {
  assert.match(sw, /var SHELL = 'app-shell-[a-z0-9]{8}';/);
  const stamper = fs.readFileSync(ROOT + 'scripts/build/version-stamp.mjs', 'utf8');
  assert.match(stamper, /var SHELL = 'app-shell-\$\{shellStamp\}';/);
});
