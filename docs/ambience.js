/* ============================================================================
 * 氛围总控 · ambience.js   v=1
 * ---------------------------------------------------------------------------
 * 第 125 轮：把首页的「关 / 流星」与单独的「雨滴 开/关」合并成一个三态控件
 *   关 / 流星 / 雨滴；并把同一控件与同一状态带到 watch 页。
 *
 * 状态只存一个键：localStorage['ambience.mode'] = 'off' | 'meteor' | 'rain'
 *   - 切换页面时读同一个键 → 氛围保持不变
 *   - 旧数据迁移：没有新键时依次读 'fx-mode'、'rain.enabled'
 *
 * 本文件不直接画任何东西：流星交给 window.__fx，雨丝交给 window.__rain；
 *   两者独立探测、谁先到谁先应用（rain.js 是 async 引入，可能晚到或不来）。
 * ========================================================================== */
(function () {
  'use strict';

  var KEY = 'ambience.mode';
  var seg = document.getElementById('ambience-seg');
  if (!seg) return;
  /* 第 245 轮：首页史蒂夫头像 = 氛围快捷开关（观影页无此元素，自动跳过）。
     三态循环顺序与页脚按钮从左到右一致：关 → 流星 → 雨滴 → 关。 */
  var avatar = document.getElementById('ambience-avatar');
  var ORDER = ['off', 'meteor', 'rain'];
  var LABEL = { off: '关', meteor: '流星', rain: '雨滴' };

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mode = 'off';
  var buttons = [].slice.call(seg.querySelectorAll('button'));
  var bootTimer = 0, bootTries = 0;
  /* 第 171 轮：两个引擎分别记账。原实现要求 __fx 与 __rain 同时就绪才 apply，
     任一脚本加载失败时另一个也要等满 120×80ms 才恢复设置（或被放弃）。
     现在谁先到谁先应用，彼此不再互相阻塞。 */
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
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      var on = b.getAttribute('data-amb') === mode;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.disabled = reduced.matches && b.getAttribute('data-amb') !== 'off';
    }
    /* 头像回显：aria-label 报当前态，press 态用于视觉/无障碍一致。 */
    if (avatar) {
      avatar.setAttribute('aria-label', '切换背景氛围，当前：' + LABEL[mode]);
      avatar.setAttribute('aria-pressed', mode === 'off' ? 'false' : 'true');
    }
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
    /* 用户点击时两个引擎可能都已就绪，因此这里不靠 seen 标记，直接同步两者。 */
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

  /* 可传 'fx' / 'rain' 单独探测；不传参时保持旧语义（两者都就绪），
     既有套件用 ready() 等待完整初始化，行为不变。 */
  function ready(name) {
    if (name === 'fx') return !!window.__fx;
    if (name === 'rain') return !!window.__rain;
    return !!(window.__fx && window.__rain);
  }

  /* rain.js 是 async 引入，可能晚到；但即使它永远不来，__fx 也该按用户设置恢复。
     __rain.set(true) 在 build() 完成前只会记账，后续按 on 显示，不必等它 ready。 */
  function boot() {
    mode = readStored();
    if (reduced.matches && mode !== 'off') mode = 'off';
    sync();                 // 按钮状态先就绪，不等脚本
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

  seg.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || b.disabled) return;
    var next = b.getAttribute('data-amb');
    if (next !== mode) set(next);
  });

  /* 第 245 轮：史蒂夫头像快捷切换。点击 / Enter / 空格 → 切到三态里的下一档；
     系统要求减少动效时只允许 off，点它保持 off（与页脚按钮禁用逻辑一致）。 */
  if (avatar) {
    var cycle = function () {
      if (reduced.matches) { if (mode !== 'off') set('off'); return; }
      set(ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length]);
    };
    avatar.addEventListener('click', cycle);
    avatar.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cycle(); }
    });
  }

  function onReducedChange() {
    if (reduced.matches) apply('off', false);
    else sync();
  }
  if (reduced.addEventListener) reduced.addEventListener('change', onReducedChange);
  else if (reduced.addListener) reduced.addListener(onReducedChange);

  window.__ambience = {
    mode: function () { return mode; },
    set: set,
    ready: ready
  };

  boot();
})();
