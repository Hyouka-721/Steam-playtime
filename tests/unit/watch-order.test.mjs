/* 第 336 轮：影视列表排序值从 0~5 放开到 ≥0 无上限，仍按数字更小的靠前。
 *
 * 约束点三处保持同步：录入框 (#add-order 去掉 max)、前端读取与排序 (watch.js)、
 * CLI 添加脚本 (scripts/watch/watch-add.mjs)。默认 3、非负整数、越小越靠前不变。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const js = fs.readFileSync(ROOT + 'docs/watch.js', 'utf8');
const html = fs.readFileSync(ROOT + 'docs/watch.html', 'utf8');
const cli = fs.readFileSync(ROOT + 'scripts/watch/watch-add.mjs', 'utf8');

function slice(file, startMark, endMark) {
  const a = file.indexOf(startMark);
  const b = file.indexOf(endMark, a);
  assert.ok(a >= 0 && b > a, `找不到源码区间：${startMark}..${endMark}`);
  return file.slice(a, b);
}

const { ORDER_DEFAULT, orderVal, cmpOrder } = new Function(
  slice(js, 'var ORDER_DEFAULT = 3;', '// 末级兜底：上传时间正序') +
  '\nreturn { ORDER_DEFAULT, orderVal, cmpOrder };'
)();
const cliOrderVal = new Function(
  slice(cli, 'const ORDER_DEFAULT = 3;', '// 第 78 轮：观影时间倒序') + '\nreturn orderVal;'
)();
const readOrderSrc = slice(js, 'var ORDER_ERR =', '// 校验失败时统一动作');
const loadReadOrder = (raw, badInput = false) => new Function('document',
  'var ORDER_DEFAULT = 3;\n' + readOrderSrc + '\nreturn { ORDER_ERR, readOrderField };'
)({ getElementById: () => ({ value: raw, validity: { badInput } }) });

test('前端 orderVal / CLI orderVal：非负整数无上限，非法回默认 3', () => {
  assert.equal(ORDER_DEFAULT, 3);
  for (const fn of [orderVal, cliOrderVal]) {
    assert.equal(fn({ order: 0 }), 0);
    assert.equal(fn({ order: 3 }), 3);
    assert.equal(fn({ order: 6 }), 6);
    assert.equal(fn({ order: 12 }), 12);
    assert.equal(fn({ order: 99 }), 99);
    assert.equal(fn({ order: 1000 }), 1000);
    assert.equal(fn({ order: '42' }), 42);
    assert.equal(fn({}), 3);
    assert.equal(fn({ order: '' }), 3);
    assert.equal(fn({ order: -1 }), 3);
    assert.equal(fn({ order: 2.5 }), 3);
    assert.equal(fn({ order: 'abc' }), 3);
    assert.equal(fn({ order: Infinity }), 3);
  }
});

test('cmpOrder 按数字升序：更小的靠前', () => {
  const rows = [{ order: 99 }, { order: 0 }, { order: 12 }, { order: 3 }, { order: 6 }]
    .sort(cmpOrder);
  assert.deepEqual(rows.map((r) => r.order), [0, 3, 6, 12, 99]);
  assert.equal(cmpOrder({ order: 6 }, { order: 12 }) < 0, true);
});

test('readOrderField 接受任意 ≥0 整数，拒绝负数/小数/badInput，留空按 3', () => {
  for (const [raw, exp] of [['', 3], ['0', 0], ['6', 6], ['12', 12], ['99', 99], ['1000', 1000]]) {
    assert.deepEqual(loadReadOrder(raw).readOrderField(), { ok: true, v: exp }, `输入 ${JSON.stringify(raw)}`);
  }
  for (const raw of ['-1', '2.5', 'abc', '1e9999']) {
    assert.equal(loadReadOrder(raw).readOrderField().ok, false, `应拒绝 ${JSON.stringify(raw)}`);
  }
  assert.equal(loadReadOrder('', true).readOrderField().ok, false, 'badInput 必须显式拒绝');
  assert.match(loadReadOrder('').ORDER_ERR, /不小于 0/);
});

test('静态契约：三处上限已移除，min=0 / step=1 仍在', () => {
  assert.match(html, /<input[^>]*id="add-order"[^>]*min="0"[^>]*step="1"/);
  assert.doesNotMatch(html, /id="add-order"[^>]*max="\d+"/);
  assert.doesNotMatch(js, /n > 5|\^\[0-5\]\$|0~5/);
  assert.doesNotMatch(cli, /o > 5|n > 5|0~5/);
});
