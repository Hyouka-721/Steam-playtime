/* ============================================================================
 * 氛围总控 · ambience.js   v=2
 * ---------------------------------------------------------------------------
 * 第 311 轮：三态按钮组缩成一颗小圆点（#ambience-seg 自身就是按钮）。
 *   点击按 关 → 流星 → 雨滴 → 关 循环；悬停/聚焦时只显示当前名称。
 *   状态仍只存一个键：localStorage['ambience.mode'] = 'off' | 'meteor' | 'rain'，
 *   两页共用；旧数据迁移顺序不变（'fx-mode' → 'rain.enabled'）。
 *   本文件不画东西：流星交给 window.__fx，雨丝交给 window.__rain。
 * ========================================================================== */
(function () {
  'use strict';

  var KEY = 'ambience.mode';
  var seg = document.getElementById('ambience-seg');
  if (!seg) return;
  var wrap = seg.closest ? seg.closest('.ambience-switch') : null;
  var nameEl = wrap ? wrap.querySelector('.ambience-name') : null;

  var ORDER = ['off', 'meteor', 'rain'];
  var NAMES = { off: '关', meteor: '流星', rain: '雨滴' };
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mode = 'off';
  var bootTimer = 0, bootTries = 0;
  /* 第 171 轮：两个引擎分别记账，谁先到谁先应用，彼此不阻塞。 */
  var fxSeen = false, rainSeen = false;

  function valid(v) { return v === 'off' || v === 'meteor' || v === 'rain'; }

  function readStored() {
    try {
      var v = localStorage.getItem(KEY);
      if (valid(v)) return v;
      var fx = localStorage.getItem('fx-mode');
      if (fx === 'off' || fx === 'meteor') return fx;
      if (localStorage.getItem('rain.enabled') === '1') return 'rain';
    } catch (e) {}
    return 'meteor';   // 与首页原默认一致
  }

  function sync() {
    if (wrap) wrap.setAttribute('data-mode', mode);
    if (nameEl) nameEl.textContent = NAMES[mode];
    seg.setAttribute('aria-pressed', mode === 'off' ? 'false' : 'true');
    seg.setAttribute('aria-label', '氛围：' + NAMES[mode] + '（点击切换）');
    seg.disabled = reduced.matches;
  }

  /* 单引擎接管：先到的引擎按当前 mode 立即恢复，不等另一个。 */
  function applyFx() {
    if (fxSeen || !window.__fx) return;
    fxSeen = true;
    var want = mode === 'meteor' ? 'meteor' : 'off';
    if (window.__fx.mode() !== want) window.__fx.toggle();
  }
  function applyRain() {
    if (rainSeen || !window.__rain) return;
    rainSeen = true;
    window.__rain.set(mode === 'rain');
  }

  function apply(next, persist) {
    mode = valid(next) ? next : 'off';
    if (reduced.matches && mode !== 'off') mode = 'off';
    if (persist !== false) {
      try { localStorage.setItem(KEY, mode); } catch (e) {}
    }
    /* 用户点击时两个引擎可能都已就绪，直接同步两者。 */
    if (window.__fx) {
      var wantFx = mode === 'meteor' ? 'meteor' : 'off';
      if (window.__fx.mode() !== wantFx) window.__fx.toggle();
    }
    if (window.__rain) window.__rain.set(mode === 'rain');
    fxSeen = !!window.__fx;
    rainSeen = !!window.__rain;
    sync();
    return mode;
  }

  function set(next) { return apply(next, true); }

  function cycle() {
    var i = ORDER.indexOf(mode);
    return set(ORDER[(i + 1) % ORDER.length]);
  }

  /* 可传 'fx' / 'rain' 单独探测；不传参时保持旧语义（两者都就绪）。 */
  function ready(name) {
    if (name === 'fx') return !!window.__fx;
    if (name === 'rain') return !!window.__rain;
    return !!(window.__fx && window.__rain);
  }

  function boot() {
    mode = readStored();
    if (reduced.matches && mode !== 'off') mode = 'off';
    sync();
    step();
  }

  function step() {
    applyFx();
    applyRain();
    if ((fxSeen && rainSeen) || bootTries >= 120) {
      clearTimeout(bootTimer);
      return;
    }
    bootTries++;
    bootTimer = setTimeout(step, 80);
  }

  seg.addEventListener('click', function () {
    if (seg.disabled) return;
    cycle();
  });

  function onReducedChange() {
    if (reduced.matches) apply('off', false);
    else sync();
  }
  if (reduced.addEventListener) reduced.addEventListener('change', onReducedChange);
  else if (reduced.addListener) reduced.addListener(onReducedChange);

  window.__ambience = {
    mode: function () { return mode; },
    set: set,
    cycle: cycle,
    ready: ready
  };

  boot();
})();
