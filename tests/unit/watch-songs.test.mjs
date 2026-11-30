/* 第 158 轮：补上 CONTINUE-WATCH §九 的两条欠账
 *   ① normalizeSongs/loadSongs 的 ?t= 防缓存与 sw.js 的关系没有测试守着
 *   ② 同曲共用封面靠人工、无校验 —— 补「不同歌不得共用同一封面」的检查
 *
 * 纯 Node，不需要浏览器；npm test 会跑它。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const JS = rd('docs/watch.js');
const SW = rd('docs/sw.js');
const SONGS = JSON.parse(rd('docs/data/songs.json'));

/* ---------- ① 防缓存链路 ---------- */
test('歌单 fetch 走 no-store + ?t= 时间戳（不吃 SW / HTTP 缓存）', () => {
  assert.match(JS, /fetch\(SONGS_URL \+ '\?t=' \+ Date\.now\(\), \{ cache: 'no-store' \}\)/,
    'loadSongs 必须同时带 ?t= 与 cache:no-store');
  assert.match(JS, /var SONGS_URL = 'data\/songs\.json';/);
});

test('sw.js 不拦截 songs.json（DATA_RE 只匹配 watch.json，非缓存类资源）', () => {
  // DATA_RE 只认 watch.json；APP_DATA_RE 只认 meta/daily；ACH_RE 只认 achievements
  assert.match(SW, /data\/watch\.json/);
  assert.doesNotMatch(SW, /songs\.json/,
    'sw.js 不应出现 songs.json —— 它必须由浏览器原生 no-store 处理');
});

/* ---------- ② 封面去重校验 ---------- */
test('所有歌单封面都指向存在的本地文件', () => {
  const missing = [];
  SONGS.years.forEach((g) => g.songs.forEach((s) => {
    if (!s.cover) return;
    const p = path.join(ROOT, 'docs', s.cover.split('?')[0]);
    if (!fs.existsSync(p)) missing.push(s.cover);
  }));
  assert.deepEqual(missing, [], '不存在的封面：' + missing.join(', '));
});

test('不同歌曲不得共用同一封面（同名歌跨年复用是合法的）', () => {
  const byCover = {};
  SONGS.years.forEach((g) => g.songs.forEach((s) => {
    if (!s.cover) return;
    (byCover[s.cover] = byCover[s.cover] || new Set()).add(s.title);
  }));
  const bad = Object.entries(byCover)
    .filter(([, titles]) => titles.size > 1)
    .map(([cover, titles]) => cover + ' => ' + [...titles].join('/'));
  assert.deepEqual(bad, [], '不同歌共用封面：' + bad.join('; '));
});

test('同曲跨年复用封面时，封面 URL 完全一致（不是近似路径）', () => {
  const byTitle = {};
  SONGS.years.forEach((g) => g.songs.forEach((s) => {
    if (!s.cover) return;
    (byTitle[s.title] = byTitle[s.title] || new Set()).add(s.cover);
  }));
  const bad = Object.entries(byTitle)
    .filter(([, covers]) => covers.size > 1)
    .map(([title, covers]) => title + ' => ' + [...covers].join('/'));
  assert.deepEqual(bad, [], '同曲用了多个封面：' + bad.join('; '));
});
