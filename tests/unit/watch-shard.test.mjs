/* 第 91 轮：watch.json 按年分片 + 数据质量守卫（纯 Node，不需要浏览器）
   npm test 会跑它；也可单独 node --test tests/unit/watch-shard.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  ROOT, DATA_FILE, SHARD_DIR, SHARD_VERSION,
  buildShards, rebuildShards, verifyShards, readMaster, yearOf, serialize
} from '../../scripts/watch/shard-lib.mjs';

const MOCK = {
  updated_at: '2026-11-14T11:02:53+08:00',
  items: [
    { id: '2026-10-31-a', title: 'A', watched_at: '2026-10-31', rating: 9 },
    { id: '2026-01-05-b', title: 'B', watched_at: '2026-01-05', rating: 8 },
    { id: '2020-05-01-c', title: 'C', watched_at: '2020-05-01', rating: 7 },
    { id: 'bad-d', title: 'D', watched_at: '时间未知', rating: 6 }
  ]
};

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'watch-shard-91-'));
}

test('A1 yearOf 只认 watched_at 前四位，异常归 0000', () => {
  assert.equal(yearOf({ watched_at: '2020-05-01' }), '2020');
  assert.equal(yearOf({ watched_at: '2026-10' }), '2026');
  assert.equal(yearOf({ watched_at: '时间未知' }), '0000');
  assert.equal(yearOf(null), '0000');
});

test('A2 buildShards：版本 / 来源 / 总数 / 年份降序 / 每片条数', () => {
  const s = buildShards(MOCK);
  assert.equal(s.manifest.version, SHARD_VERSION);
  assert.equal(s.manifest.source, 'watch.json');
  assert.equal(s.manifest.updated_at, MOCK.updated_at);
  assert.equal(s.manifest.total, 4);
  assert.deepEqual(s.manifest.years.map((y) => y.year), ['2026', '2020', '0000']);
  assert.deepEqual(s.manifest.years.map((y) => y.count), [2, 1, 1]);
  assert.deepEqual(s.manifest.years.map((y) => y.file), ['2026.json', '2020.json', '0000.json']);
  assert.equal(s.chunks.length, 3);
  assert.deepEqual(s.chunks[0].items, MOCK.items.slice(0, 2));   // 保持主文件顺序
});

test('A3 重建 → 校验通过；重复重建幂等（第二次一个文件都不写）', () => {
  const dir = tmpDir();
  try {
    const r1 = rebuildShards(MOCK, { dir });
    assert.equal(r1.total, 4);
    assert.equal(r1.written.length, 4);          // 3 个年片 + manifest
    assert.equal(r1.removed.length, 0);
    assert.equal(verifyShards(MOCK, { dir }).ok, true);

    const r2 = rebuildShards(MOCK, { dir });
    assert.deepEqual(r2.written, []);
    assert.equal(r2.unchanged.length, 4);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('A4 分片被改坏 / 缺失 / 多余，校验都要报错', () => {
  const dir = tmpDir();
  try {
    rebuildShards(MOCK, { dir });
    fs.writeFileSync(path.join(dir, '2026.json'), '{"year":"2026","items":[]}\n', 'utf8');
    assert.equal(verifyShards(MOCK, { dir }).ok, false, '内容被改坏应报错');

    rebuildShards(MOCK, { dir });
    fs.unlinkSync(path.join(dir, '2020.json'));
    assert.equal(verifyShards(MOCK, { dir }).ok, false, '缺一个年片应报错');

    rebuildShards(MOCK, { dir });
    fs.writeFileSync(path.join(dir, '1999.json'), serialize({ year: '1999', items: [] }), 'utf8');
    const r = verifyShards(MOCK, { dir });
    assert.equal(r.ok, false, '多余年片应报错');
    assert.ok(r.errors.some((e) => e.includes('1999.json')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('A5 年份被删空时旧分片会被清掉，并写入空片', () => {
  const dir = tmpDir();
  try {
    rebuildShards(MOCK, { dir });
    const fewer = { ...MOCK, items: MOCK.items.slice(0, 2) };
    const r = rebuildShards(fewer, { dir });
    assert.ok(r.removed.includes('2020.json'));
    assert.ok(r.removed.includes('0000.json'));
    assert.equal(verifyShards(fewer, { dir }).ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('A6 真实仓库：分片与主文件逐字一致', () => {
  const data = readMaster(DATA_FILE);
  const r = verifyShards(data, { dir: SHARD_DIR });
  assert.equal(r.ok, true, r.errors.join(' / '));
  assert.equal(r.total, data.items.length);
  /* 第 159 轮：原写死 9 个年份，用户新增 2017 年的《琅琊榜》后变 10 个 → 假红。
     改为从主文件现算年份集合（禁写数据快照），年份增减都不再误报。 */
  const years = new Set(data.items.map((x) => yearOf(x)).filter(Boolean));
  assert.deepEqual(r.years.slice().sort(), [...years].sort());
});

test('A7 前端 buildShards 与共享库保持同一套契约', () => {
  const js = fs.readFileSync(path.join(ROOT, 'docs', 'watch.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(js, /function buildShards\(data\)/);
  assert.match(js, /version: 1, source: 'watch\.json'/);
  assert.match(js, /updated_at: data\.updated_at \|\| ''/);
  assert.match(js, /total: \(data\.items \|\| \[\]\)\.length/);
  assert.match(js, /Object\.keys\(by\)\.sort\(\)\.reverse\(\)/);
  assert.match(js, /file: y \+ '\.json', count: by\[y\]\.length/);
});

/* ---------- A5：数据质量守卫 ---------- */
/* 第 108 轮：词表 14 → 15，补「音乐」。
   ⚠️ 这是第 107 轮漏改的一处 —— 当时 `verify80` / `verify91` 的词表已跟着数据补到 15，
   唯独这里的单测还钉着 14，用户在《心灵奇旅》上标「音乐」后 `npm test` 直接红。
   判据本身没放松（仍是「所有标签都在已知词表内」），只是词表跟上真实用法。
   第 354 轮：按用户要求去掉「剧情」；词表 15 → 19（+ 动作 / 运动 / 家庭 / 职场 / 军旅 / 科普）。
   第 355 轮修正：用户澄清「动画」只从番剧类别移除，电影/电视剧的动画作品保留「动画」 →
   词表 19 → 20（加回 动画）；剧情 仍全类别禁用，动画 仅 kind=anime（番剧）禁用。
   第 356 轮：用户在站内手动把《爆裂鼓手》标为「心理」，词表 20 → 21（+ 心理）。 */
const KNOWN_TAGS = new Set(['历史', '战争', '奇幻', '冒险', '温情', '喜剧', '爱情', '灾难', '科幻',
  '悬疑', '犯罪', '纪录', '音乐', '动作', '运动', '家庭', '职场', '军旅', '科普', '动画', '心理']);
const RETIRED_TAGS = ['剧情'];

test('B1 title_en / tags 全覆盖（第 91 轮 A5 已补齐）', () => {
  const d = readMaster(DATA_FILE);
  const noEn = d.items.filter((x) => !x.title_en).map((x) => x.title);
  const noTags = d.items.filter((x) => !Array.isArray(x.tags) || !x.tags.length).map((x) => x.title);
  assert.deepEqual(noEn, [], '缺英文名：' + noEn.join(','));
  assert.deepEqual(noTags, [], '缺标签：' + noTags.join(','));
});

test('B2 所有标签都在既有 21 词词表内（第 354 轮去 剧情，第 355 轮恢复 动画，第 356 轮补 心理）', () => {
  const d = readMaster(DATA_FILE);
  const bad = [];
  d.items.forEach((x) => (x.tags || []).forEach((t) => { if (!KNOWN_TAGS.has(t)) bad.push(x.title + ':' + t); }));
  assert.deepEqual(bad, []);
});

/* 第 354/355 轮：剧情 已全局禁用；第 355 轮澄清 动画 只禁止出现在番剧（kind=anime）上。 */
test('B2c 不再使用已退役标签「剧情」', () => {
  const d = readMaster(DATA_FILE);
  const bad = [];
  d.items.forEach((x) => (x.tags || []).forEach((t) => { if (RETIRED_TAGS.includes(t)) bad.push(x.title + ':' + t); }));
  assert.deepEqual(bad, []);
});

test('B2d 番剧（kind=anime）不带「动画」标签；电影/电视剧允许带', () => {
  const d = readMaster(DATA_FILE);
  const bad = d.items.filter((x) => x.kind === 'anime' && (x.tags || []).includes('动画')).map((x) => x.title);
  assert.deepEqual(bad, []);
  const withAnim = d.items.filter((x) => (x.tags || []).includes('动画'));
  assert.ok(withAnim.every((x) => x.kind === 'movie' || x.kind === 'series'), '动画标签只出现在电影/电视剧');
});

/* 第 353 轮：国家/标签清理约定 —— 国家 1~2 个（主出品国优先），标签 1~2 个（只留最主要）。 */
test('B2b 每条国家 1~2 个、标签 1~2 个', () => {
  const d = readMaster(DATA_FILE);
  const badC = d.items.filter((x) => !Array.isArray(x.countries) || x.countries.length < 1 || x.countries.length > 2)
    .map((x) => x.title + ':' + JSON.stringify(x.countries));
  const badT = d.items.filter((x) => !Array.isArray(x.tags) || x.tags.length < 1 || x.tags.length > 2)
    .map((x) => x.title + ':' + JSON.stringify(x.tags));
  assert.deepEqual(badC, [], '国家超过 2 个或为空：' + badC.join(','));
  assert.deepEqual(badT, [], '标签超过 2 个或为空：' + badT.join(','));
});

test('B3 缺 poster_480 的条目必须主图宽 <480（只缩不放，属合法缺失）', () => {
  const d = readMaster(DATA_FILE);
  const bad = d.items.filter((x) => !x.poster_480 && Number(x.poster_w) >= 480)
    .map((x) => x.title + '(' + x.poster_w + ')');
  assert.deepEqual(bad, [], '主图够宽却没生成 480 变体：' + bad.join(','));
  const legal = d.items.filter((x) => !x.poster_480);
  assert.equal(legal.length, 6, '第 91 轮实测的 6 张窄图');
});

test('B4 release_date 若存在必须是完整 YYYY-MM-DD（A3 只补录入能力，不编造数据）', () => {
  const d = readMaster(DATA_FILE);
  const bad = d.items.filter((x) => x.release_date && !/^\d{4}-\d{2}-\d{2}$/.test(String(x.release_date)));
  assert.deepEqual(bad, []);
});

test('B5 无重复 id、无归一化重名片名（A9 没有历史债）', () => {
  /* 第 204 轮修订 I 放宽：同片不同 watched_at 的记录是合法数据
     （站内可能录入重看，也可能像《天行九歌》那样只是录错日期后补正）。
     所以同名只在「观影日期也相同」时才算重复；id 仍然全库唯一。 */
  const d = readMaster(DATA_FILE);
  const ids = new Set(), names = new Map(), dupI = [], dupT = [];
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, '');
  d.items.forEach((x) => {
    if (ids.has(x.id)) dupI.push(x.id);
    ids.add(x.id);
    const k = norm(x.title) + '@' + String(x.watched_at || '');
    const seen = names.get(k);
    if (seen) dupT.push(`${seen} 与 ${x.title}（${x.watched_at}）同日重名`);
    names.set(k, x.title);
  });
  assert.deepEqual(dupI, []);
  assert.deepEqual(dupT, []);
});
