/* 第 171 轮：录入产生的 blob URL 必须显式回收（纯 Node 静态契约）
 *
 * watch.js 里有 3 处 createObjectURL：
 *   ① 预览图 previewUrl —— 原本就有 revoke（.resetPreview / 重新选图）；
 *   ② 录入成功后的正式海报 —— 塞进 ALL 顶到 Pages 生效，旧版无释放；
 *   ③ 320/480 变体 —— 同上。
 * 本次把 ②③ 登记到 ephemeralUrls，并在 pagehide 统一释放。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const js = fs.readFileSync(ROOT + 'docs/watch.js', 'utf8');

test('三处 createObjectURL 都有对应释放路径（第 171 轮）', () => {
  const creates = js.match(/URL\.createObjectURL\(/g) || [];
  assert.equal(creates.length, 3, `预期 3 处 createObjectURL，实际 ${creates.length}`);
  // ① 预览：原地释放，不动
  assert.match(js, /previewUrl = URL\.createObjectURL\(f\)/);
  assert.match(js, /if \(previewUrl\) URL\.revokeObjectURL\(previewUrl\)/);
  // ② 正式海报 + ③ 变体：登记
  assert.match(js, /ephemeralUrls\.push\(item\.poster\)/);
  assert.match(js, /ephemeralUrls\.push\(item\['poster_' \+ v\.w\]\)/);
  // 退出页面统一释放
  assert.match(js, /window\.addEventListener\('pagehide', function \(\) \{[\s\S]*?URL\.revokeObjectURL\(ephemeralUrls\[i\]\)/);
  assert.match(js, /ephemeralUrls\.length = 0/);
});

test('blob URL 只用于本机即时可见，真实路径仍留底给编辑（第 69/75 轮契约不回归）', () => {
  assert.match(js, /item\.__posterPath = item\.poster/);
  assert.match(js, /item\['__poster' \+ v\.w \+ 'Path'\] = item\['poster_' \+ v\.w\]/);
  // 编辑时按 __posterPath 回写，不应把 blob: 写回仓库
  assert.match(js, /String\(old\.poster \|\| ''\)\.indexOf\('blob:'\) === 0/);
});
