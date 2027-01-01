/* 第 333 轮：汇总页几何契约的唯一事实源（第 332 轮定版）
 *
 * 历史第 315~323 轮脚本写死了旧布局的 820px / fanLeft 54.5 / tlToFanTop 0 等数值，
 * 分界居中后全部假红。这里抽出与 verify332 同源的测量与判据：
 *   分界线 = 画面正中；点阵与扇形在左半区居中；时间轴在右半区居中；零溢出。
 * 任何后续改动只需维护这一个文件，历史套件的「布局不回归」断言自动跟随。
 */
export const REPLAY_BASE = process.env.REPLAY_BASE || 'http://127.0.0.1:8895';

export async function ensureReplay(p, base = REPLAY_BASE) {
  const active = await p.evaluate(() => !!document.querySelector('#view-replay.active'));
  if (active) return;
  await p.goto(base + '/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => !!window.__LAZY__, null, { timeout: 60000 });
  await p.waitForTimeout(800);
  await p.click('#steve-replay');
  await p.waitForSelector('#view-replay.active #rp-fan img', { timeout: 30000 });
  await p.waitForTimeout(400);
}

export async function measureSplit(p) {
  return p.evaluate(() => {
    const box = (s) => {
      const e = document.querySelector(s);
      if (!e) return null;
      const b = e.getBoundingClientRect();
      return { l: b.left, r: b.right, cx: (b.left + b.right) / 2, top: b.top, bottom: b.bottom };
    };
    const cols = box('.rp-cols'), stack = box('.rp-stack'), blk = box('.rp-cols > .rp-block');
    const hx = box('#hx-root'), tl = box('#rp-sec-timeline .timeline');
    const fboxes = [...document.querySelectorAll('#rp-fan img')].map((e) => e.getBoundingClientRect());
    const fan = fboxes.length
      ? { l: Math.min(...fboxes.map((b) => b.left)), r: Math.max(...fboxes.map((b) => b.right)) }
      : { l: 0, r: 0 };
    fan.cx = (fan.l + fan.r) / 2;
    const half = cols.r - cols.l;
    return {
      vw: window.innerWidth,
      mid: cols.l + half / 2,
      leftCx: cols.l + half / 4,
      rightCx: cols.l + half * 0.75,
      split: blk.l,
      borderW: getComputedStyle(document.querySelector('.rp-cols > .rp-block')).borderLeftWidth,
      cols, stack, blk, hx, tl, fan,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
}

export function splitOk(r) {
  if (!r || !r.cols || !r.stack || !r.blk || !r.hx || !r.tl) return false;
  const d = (a, b) => Math.abs(a - b);
  return (
    d(r.split, r.vw / 2) <= 1 &&
    d(r.split, r.mid) <= 1 &&
    r.borderW === '1px' &&
    d(r.hx.cx, r.leftCx) <= 1 &&
    d(r.fan.cx, r.leftCx) <= 2 &&
    r.fan.l >= r.stack.l && r.fan.r <= r.split &&
    r.hx.l >= r.stack.l && r.hx.r <= r.split &&
    d(r.tl.cx, r.rightCx) <= 2 &&
    r.tl.l >= r.split && r.tl.r <= r.blk.r &&
    r.overflow === 0
  );
}
