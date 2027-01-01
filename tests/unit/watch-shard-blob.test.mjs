/* 第 333 轮：分片同步不得吃到录入态的 blob: 临时海报地址（第 331 轮事故根因）
 *
 * submitAdd 保存 watch.json 后调用 maybeSyncShards(data)，随后立刻把共享的
 * item.poster 顶成 URL.createObjectURL(pic.blob) 供本机即时可见。旧版
 * putShardFile 等到 ghGet 回来才 stringify，于是 blob 顺着共享引用写进年度分片。
 * 契约：buildShards 产出与入参完全隔离的深拷贝，putShardFile 入口即序列化快照，
 * 且对任何 "blob:" 值直接拒绝写入。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const js = fs.readFileSync(ROOT + 'docs/watch.js', 'utf8');

test('putShardFile 在异步 ghGet 之前序列化快照，并拦截 blob 值', () => {
  const m = /function putShardFile\(rel, obj, message\) \{([\s\S]*?)\n  \}/.exec(js);
  assert.ok(m, '找不到 putShardFile');
  const body = m[1];
  const serAt = body.indexOf('JSON.stringify(obj');
  const getAt = body.indexOf('ghGet(');
  assert.ok(serAt >= 0 && getAt >= 0 && serAt < getAt,
    '序列化必须在 ghGet 之前，避免异步期间对象被改写');
  assert.match(body, /text\.indexOf\('"blob:'\) >= 0/);
});

test('buildShards 深拷贝：随后把 item.poster 改成 blob 也不污染分片', () => {
  const start = js.indexOf('function shardYearOf(it)');
  const end = js.indexOf('function putShardFile(');
  assert.ok(start >= 0 && end > start);
  const src = js.slice(start, end);
  const buildShards = new Function(src + '\nreturn buildShards;')();

  const item = { id: '2027-01-01-hobbit', title: '霍比特人', watched_at: '2027-01-01', poster: 'img/watch/hobbit.webp' };
  const data = { updated_at: '2027-01-01 10:00', items: [item] };
  const shards = buildShards(data);

  // 模拟 submitAdd 的下一步：本机立刻顶 blob URL
  item.poster = 'blob:http://127.0.0.1:8895/deadbeef';
  item.poster_320 = 'blob:http://127.0.0.1:8895/cafebabe';

  const text = JSON.stringify(shards);
  assert.ok(!text.includes('blob:'), '分片快照不得包含 blob:');
  assert.equal(shards.chunks[0].items[0].poster, 'img/watch/hobbit.webp');
  assert.equal(shards.manifest.total, 1);
});
