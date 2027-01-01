/* 点阵日期点击辅助：点阵默认落到最新数据年，历史脚本里写死的
 * 2026-xx-xx 格子需要先切回对应年份才可见。年份按日期动态推导，
 * 不再依赖当前快照的「默认年份」，也不改变各脚本对具体日期/游戏数的断言。
 */
export async function clickDay(p, date) {
  const year = String(date).slice(0, 4);
  const cur = await p.evaluate(() =>
    document.querySelector('#hx-root .hx-c[data-date]')?.dataset.date.slice(0, 4) || '');
  if (cur !== year) {
    await p.evaluate((y) => {
      for (let i = 0; i < 12; i++) {
        const c = document.querySelector('#hx-root .hx-c[data-date]');
        if (c && c.dataset.date.slice(0, 4) === y) return;
        const btn = document.getElementById('hx-prev');
        if (btn && !btn.disabled) btn.click();
        else break;
      }
    }, year);
    await p.waitForTimeout(250);
  }
  await p.locator(`#hx-root .hx-c[data-date="${date}"]`).click();
  await p.waitForTimeout(200);
}
