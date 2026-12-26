/* 第 171 轮：氛围控件的两个引擎必须独立就绪（纯 Node，vm 里跑真实 ambience.js）
 *
 * 旧行为：boot() 要求 __fx 与 __rain 同时存在才 apply；任一脚本加载失败时，
 * 另一个即使早已就绪也要等 120×80ms，用户保存的模式迟迟不恢复。
 * 新行为：谁先到谁先应用；ready('fx') / ready('rain') 可单独探测，
 * 无参 ready() 仍保持「两者都就绪」的对外语义（verify120/125 依赖）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const src = fs.readFileSync(ROOT + 'docs/ambience.js', 'utf8');

function fxStub() {
  return { m: 'meteor', mode() { return this.m; }, toggle() { this.m = this.m === 'meteor' ? 'off' : 'meteor'; } };
}
function rainStub() {
  return { on: false, set(v) { this.on = !!v; }, enabled() { return this.on; } };
}

/** setTimeout 故意不真正排程：只靠 boot() 同步执行的第一轮验证「先到先应用」。 */
function load(opt) {
  /* 第 311 轮：三态按钮组改为单颗圆点按钮（#ambience-seg 自身） */
  const nameEl = { textContent: '' };
  const nameAttrs = {};
  const wrap = {
    attrs: nameAttrs,
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
    querySelector(sel) { return sel === '.ambience-name' ? nameEl : null; }
  };
  const segAttrs = {};
  const seg = {
    attrs: segAttrs, disabled: false,
    getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
    setAttribute(k, val) { this.attrs[k] = val; },
    addEventListener() {},
    closest(sel) { return sel === '.ambience-switch' ? wrap : null; }
  };
  const store = new Map();
  if (Object.prototype.hasOwnProperty.call(opt, 'stored')) store.set('ambience.mode', opt.stored);
  const win = {
    matchMedia() { return { matches: false, addEventListener() {} }; }
  };
  if (opt.fx) win.__fx = opt.fx;
  if (opt.rain) win.__rain = opt.rain;
  const sandbox = {
    window: win,
    document: { getElementById(id) { return id === 'ambience-seg' ? seg : null; } },
    localStorage: {
      getItem(k) { return store.has(k) ? store.get(k) : null; },
      setItem(k, v) { store.set(k, String(v)); },
      removeItem(k) { store.delete(k); }
    },
    setTimeout() { return 1; }, clearTimeout() {}, console
  };
  vm.runInNewContext(src, sandbox);
  return { seg, wrap, nameEl, store, win, amb: win.__ambience };
}

test('只有 __fx 时立即恢复已保存模式，不等 __rain（第 171 轮）', () => {
  const fx = fxStub();
  const r = load({ fx, stored: 'rain' });   // 保存的是雨滴 → 流星必须关
  assert.equal(fx.mode(), 'off');
  assert.equal(r.amb.mode(), 'rain');
  assert.equal(r.amb.ready('fx'), true);
  assert.equal(r.amb.ready('rain'), false);
  assert.equal(r.amb.ready(), false, '无参 ready 保持旧语义：两者都就绪才 true');
  assert.equal(r.seg.getAttribute('aria-pressed'), 'true');
  assert.equal(r.nameEl.textContent, '雨滴');
  assert.equal(r.wrap.getAttribute('data-mode'), 'rain');
});

test('只有 __rain 时立即恢复已保存模式，不等 __fx（第 171 轮）', () => {
  const rain = rainStub();
  const r = load({ rain, stored: 'meteor' });   // 保存的是流星 → 雨丝必须关
  assert.equal(rain.enabled(), false);
  assert.equal(r.amb.mode(), 'meteor');
  assert.equal(r.amb.ready('fx'), false);
  assert.equal(r.amb.ready('rain'), true);
});

test('单引擎到位后用户切换仍即时生效并持久化（第 171 轮）', () => {
  const rain = rainStub();
  const r = load({ rain, stored: 'off' });
  r.amb.set('rain');
  assert.equal(rain.enabled(), true);
  assert.equal(r.store.get('ambience.mode'), 'rain');
});

test('两引擎都到位时行为与旧版一致（第 171 轮不回归）', () => {
  const fx = fxStub();
  const rain = rainStub();
  const r = load({ fx, rain, stored: 'meteor' });
  assert.equal(fx.mode(), 'meteor');
  assert.equal(rain.enabled(), false);
  assert.equal(r.amb.ready(), true);
  r.amb.set('rain');
  assert.equal(fx.mode(), 'off');
  assert.equal(rain.enabled(), true);
});
