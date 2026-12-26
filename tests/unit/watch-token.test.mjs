/* 第 171 轮：PAT 默认不持久化，勾选「记住本机」才写盘（纯 Node 静态契约）
 *
 * 旧行为：点「保存」无条件 localStorage.setItem(TOKEN_KEY)。
 * 新行为：输入先进 sessionToken（刷新即失效）；只有勾选框为 true 才落盘，
 * 取消勾选/点「清除」会同时清掉会话态与本机副本；旧用户已存的 token 仍可读。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const js = fs.readFileSync(ROOT + 'docs/watch.js', 'utf8');
const html = fs.readFileSync(ROOT + 'docs/watch.html', 'utf8');

test('录入弹窗有「记住本机」勾选，默认不勾选（第 171 轮）', () => {
  assert.match(html, /id="add-token-remember"/);
  assert.match(html, /<input type="checkbox" id="add-token-remember"> 记住本机/);
  /* 第 311 轮：弹窗里的隐私说明整段删除；「记住本机」能力与下方 JS 契约保留 */
  assert.doesNotMatch(html, /默认只在本次页面会话使用|不写 localStorage|页面源码里不含任何密钥/);
  assert.doesNotMatch(html, /它只存在这台设备的 localStorage/);
});

test('会话态优先、落盘需显式勾选（第 171 轮）', () => {
  assert.match(js, /var sessionToken = ''/);
  assert.match(js, /function getToken\(\) \{ return sessionToken \|\| storedToken\(\); \}/);
  assert.match(js, /function captureToken\(\)/);
  assert.match(js, /if \(tokenRememberEl && tokenRememberEl\.checked\) \{\s*try \{ localStorage\.setItem\(TOKEN_KEY, typed\); \}/);
  // 三个提交入口都要先 capture，否则输入了却没点「使用」会判成无 Token
  // 第 324 轮：注释归档去掉了行尾轮次标记，断言改为不依赖注释的调用计数
  const calls = js.split('\n').filter((l) => /^\s*captureToken\(\);/.test(l));
  assert.equal(calls.length, 3);
});

test('取消勾选与「清除」都会移除本机副本（第 171 轮）', () => {
  assert.match(js, /\} else \{\s*try \{ localStorage\.removeItem\(TOKEN_KEY\); \}/);
  assert.match(js, /sessionToken = '';\s*if \(tokenEl\) tokenEl\.value = '';/);
  assert.match(js, /tokenRememberEl\.checked = false/);
});
