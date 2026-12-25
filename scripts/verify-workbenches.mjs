import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const endpoint = process.env.CDP_ENDPOINT ?? 'http://127.0.0.1:9223';
const base = process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173';
const out = path.resolve('research', 'historical-2026-12-25', 'ui');
fs.mkdirSync(out, { recursive: true });
const target = await (await fetch(`${endpoint}/json/new?${encodeURIComponent(base)}`, { method: 'PUT' })).json();
if (!target.webSocketDebuggerUrl) throw new Error(`无法创建 CDP 页面：${JSON.stringify(target)}`);
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
let nextId = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (!message.id || !pending.has(message.id)) return;
  const entry = pending.get(message.id);
  pending.delete(message.id);
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
  else entry.resolve(message.result);
});
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const wait = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));
async function evaluate(expression) {
  const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function navigate(search = '', width = 1440, height = 1000, mobile = false) {
  await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await call('Page.navigate', { url: `${base}/${search}` });
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    ready = await evaluate(`Boolean(document.querySelector('.week-band .workbench-nav') && document.querySelector('#deals .trow'))`);
    if (ready) break;
    await wait(250);
  }
  assert.ok(ready, `页面未加载：${base}/${search}`);
  await evaluate('document.fonts.ready');
  await wait(300);
}
async function screenshot(name) {
  const result = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(out, name), Buffer.from(result.data, 'base64'));
}
const passed = [];
const pass = (name) => { passed.push(name); console.log(`PASS ${name}`); };

try {
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setCacheDisabled', { cacheDisabled: true });

  // /json/new 会在页面真正提交导航前返回；先建立源站上下文，再写主题并 reload，避免 about:blank 的 localStorage 安全异常。
  await navigate();
  await evaluate(`localStorage.setItem('astralseek.theme','dark')`);
  await navigate();
  assert.equal(await evaluate(`document.querySelectorAll('.week-band .workbench-tab').length`), 4);
  assert.equal(await evaluate(`document.querySelectorAll('.analytics-type-switch .workbench-tab').length`), 3);
  assert.equal(await evaluate(`document.querySelectorAll('.workbench-card, .workbench-overview').length`), 0);
  assert.match(await evaluate(`document.querySelector('.week-cards').textContent`), /股权融资.*IPO 发行募资.*公司并购公告对价/);
  assert.doesNotMatch(await evaluate(`document.querySelector('.week-cards').textContent`), /融资统计样本 \+ IPO \+ 收并购/);
  assert.equal(await evaluate(`document.querySelector('select[aria-label="交易类型"]').value`), 'all');
  assert.equal(await evaluate(`document.querySelectorAll('.ambientField').length`), 1);
  assert.match(await evaluate(`document.querySelector('.heat-tile')?.getAttribute('aria-label') ?? ''`), /股权融资.*IPO.*收并购/);
  await screenshot('overview-dark.png');
  pass('独立 Transaction Universe 已移除，Summary 分类型汇总且保留光晕');

  await evaluate(`[...document.querySelectorAll('.week-band .workbench-tab')].find((button) => button.textContent === '股权融资').click()`);
  await wait();
  assert.match(await evaluate(`document.querySelector('#deals .thead').textContent`), /融资金额.*本轮估值/);
  assert.equal(await evaluate(`Boolean(document.querySelector('.week-band'))`), true);
  assert.equal(await evaluate(`new URL(location.href).searchParams.get('eventType')`), 'financing');
  assert.equal(await evaluate(`new URL(location.href).searchParams.get('view')`), null);
  assert.equal(await evaluate(`document.querySelector('select[aria-label="交易类型"]').value`), 'financing');
  pass('Summary 融资按钮同步 Deal Flow、筛选与 ANALYTICS');

  await evaluate(`[...document.querySelectorAll('.week-band .workbench-tab')].find((button) => button.textContent === 'IPO').click()`);
  await wait();
  assert.match(await evaluate(`document.querySelector('.week-cards').textContent`), /IPO 发行募资.*进程中.*最大单笔/);
  assert.match(await evaluate(`document.querySelector('#deals .thead').textContent`), /上市市场.*发行募资.*交易所/);
  assert.equal(await evaluate(`document.querySelectorAll('.event-metric').length`), 4);
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics .chart-card').length`), 4);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm').length`), 1);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-granularity button').length`), 3);
  assert.equal(await evaluate(`document.querySelector('select[aria-label="统计日期区间"]').value`), 'all');
  assert.match(await evaluate(`document.querySelector('.event-analytics').textContent`), /覆盖交易所/);
  assert.match(await evaluate(`document.querySelector('.event-analytics').textContent`), /交易所分布/);
  await evaluate(`document.querySelector('select[aria-label="统计日期区间"]').value = '3m'`);
  await evaluate(`document.querySelector('select[aria-label="统计日期区间"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await wait();
  assert.equal(await evaluate(`document.querySelector('select[aria-label="时间范围"]').value`), '3m');
  assert.equal(await evaluate(`document.querySelector('.event-rhythm-granularity button').getAttribute('aria-pressed')`), 'true');
  await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity button')].find((button) => button.textContent === '月度').click()`);
  await wait();
  assert.equal(await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity button')].find((button) => button.textContent === '月度').getAttribute('aria-pressed')`), 'true');
  assert.equal(await evaluate(`document.querySelectorAll('.stats-grid').length`), 1);
  assert.equal(await evaluate(`document.querySelectorAll('.week-heat').length`), 1);
  assert.match(await evaluate(`document.querySelector('.heat-tile')?.getAttribute('aria-label') ?? ''`), /IPO \d+ 笔，发行募资/);
  await evaluate(`document.querySelector('.heat-tile').focus()`);
  await wait();
  assert.match(await evaluate(`document.querySelector('.heat-tooltip')?.textContent ?? ''`), /IPO.*发行募资/);
  await evaluate(`document.querySelector('.heat-tile').blur(); document.querySelector('.heat-tile').click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelector('select[aria-label="交易类型"]').value`), 'ipo');
  assert.notEqual(await evaluate(`new URL(location.href).searchParams.get('track')`), null);
  await evaluate(`document.querySelector('.heat-tile.heat-selected').click()`);
  await wait();
  await evaluate(`[...document.querySelectorAll('.analytics-type-switch .workbench-tab')].find((button) => button.textContent === '收并购').click()`);
  await wait();
  assert.equal(await evaluate(`new URL(location.href).searchParams.get('eventType')`), 'ma');
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics-ma .chart-card').length`), 4);
  await evaluate(`[...document.querySelectorAll('.analytics-type-switch .workbench-tab')].find((button) => button.textContent === 'IPO').click()`);
  await wait();
  await evaluate(`document.querySelector('#stats').scrollIntoView()`);
  await wait();
  await screenshot('analytics-ipo-desktop-dark.png');
  await evaluate(`document.querySelector('.week-band').scrollIntoView()`);
  assert.match(await evaluate(`document.querySelector('.deal-desktop-filters').textContent`), /上市市场/);
  assert.equal(await evaluate(`document.querySelector('select[aria-label="交易类型"]').value`), 'ipo');
  assert.equal(await evaluate(`new URL(location.href).searchParams.get('eventType')`), 'ipo');
  await evaluate(`[...document.querySelectorAll('.week-card-btn')].find((button) => button.textContent.includes('进程中')).click()`);
  await wait();
  assert.equal(await evaluate(`Boolean(document.querySelector('.modal-back'))`), true);
  assert.match(await evaluate(`document.querySelector('.modal').textContent`), /IPO/);
  await evaluate(`document.querySelector('.modal-back').click()`);
  await wait();
  assert.match(await evaluate(`document.querySelector('.articles-archive-modal').textContent`), /IPO 进程中 · 1 笔/);
  assert.equal(await evaluate(`document.querySelectorAll('.articles-archive-row').length`), 1);
  await evaluate(`document.querySelector('.articles-archive-row').click()`);
  await wait();
  assert.equal(await evaluate(`Boolean(document.querySelector('.modal-back'))`), true);
  await evaluate(`document.querySelector('.modal-back').click()`);
  await wait();
  assert.equal(await evaluate(`Boolean(document.querySelector('.articles-archive-modal'))`), true);
  await evaluate(`document.querySelector('.articles-archive-head .modal-close').click()`);
  await wait();
  await evaluate(`document.querySelector('.deal-export-action').click()`);
  await wait();
  assert.match(await evaluate(`document.querySelector('.export-dialog').textContent`), /IPO · 正式 IPO 发行募资/);
  await evaluate(`document.querySelector('.export-close').click()`);
  await evaluate(`document.querySelector('#source .section-toggle').click()`);
  await wait(350);
  assert.match(await evaluate(`document.querySelector('#source').textContent`), /当前视图 · IPO/);
  assert.match(await evaluate(`document.querySelector('#source').textContent`), /正式 IPO \d+ 笔 · 发行募资/);
  await evaluate(`document.querySelector('#source .section-toggle').click()`);
  await screenshot('ipo-dark.png');
  pass('Summary 选择 IPO 后周卡、列表、筛选、统计、导出与数据源全链路同步');

  await navigate('?eventType=ipo&deal=29');
  assert.equal(await evaluate(`Boolean(document.querySelector('.modal'))`), true);
  const ipoDetail = await evaluate(`document.querySelector('.modal').textContent`);
  assert.match(ipoDetail, /IPO 发行募资/);
  assert.match(ipoDetail, /发行价格/);
  assert.match(ipoDetail, /MTSR/);
  assert.match(ipoDetail, /二级市场/);
  assert.match(ipoDetail, /历史融资/);
  assert.doesNotMatch(ipoDetail, /上市市值|上市市场|全球发售/);
  assert.equal(await evaluate(`document.querySelector('.event-term a[href*="stockanalysis.com"]')?.getAttribute('href') ?? ''`), 'https://stockanalysis.com/stocks/mtsr/');
  assert.equal(await evaluate(`[...document.querySelectorAll('.event-terms .event-term')].every((term, index, terms) => index === 0 || term.getBoundingClientRect().top > terms[index - 1].getBoundingClientRect().top)`), true);
  assert.doesNotMatch(ipoDetail, /股比稀释10%推算/);
  await evaluate(`document.querySelector('.hist-toggle').click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelectorAll('.hist-list .hist-item').length`), 2);
  assert.match(await evaluate(`document.querySelector('.hist-list').textContent`), /A轮.*B轮/);
  await screenshot('ipo-detail-dark.png');
  await evaluate(`document.querySelector('.modal-close').click()`);
  pass('IPO 详情不显示融资估值推算');

  await navigate('?eventType=ipo&deal=1037');
  const pricedUsDetail = await evaluate(`document.querySelector('.modal').textContent`);
  assert.match(pricedUsDetail, /Anthropic PBC/);
  assert.match(pricedUsDetail, /已定价/);
  assert.match(pricedUsDetail, /Coinglass ANT/);
  assert.doesNotMatch(pricedUsDetail, /尚未上市，暂无二级市场交易/);
  assert.equal(await evaluate(`document.querySelector('.event-term a[href*="coinglass.com"]')?.getAttribute('href') ?? ''`), 'https://www.coinglass.com/zh/stocks/ANT');
  await screenshot('ipo-priced-us-detail-dark.png');
  await evaluate(`document.querySelector('.modal-close').click()`);

  await evaluate(`document.querySelector('select[aria-label="交易类型"]').value = 'ma'`);
  await evaluate(`document.querySelector('select[aria-label="交易类型"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await wait();
  assert.match(await evaluate(`document.querySelector('.week-cards').textContent`), /公司并购公告对价.*资产 \/ BD 确定付款/);
  assert.match(await evaluate(`document.querySelector('#deals .thead').textContent`), /子类型.*公告对价.*对手方/);
  assert.match(await evaluate(`document.querySelector('.event-analytics').textContent`), /潜在总额（另列）/);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm').length`), 1);
  assert.match(await evaluate(`document.querySelector('.event-rhythm-legend').textContent`), /公司并购公告对价.*资产 \/ BD 确定付款/);
  assert.equal(await evaluate(`document.querySelectorAll('.week-heat').length`), 1);
  await evaluate(`document.querySelector('.heat-tile').focus()`);
  await wait();
  assert.match(await evaluate(`document.querySelector('.heat-tooltip')?.textContent ?? ''`), /公司并购公告对价.*资产 \/ BD 确定付款/);
  await evaluate(`document.querySelector('.heat-tile').blur()`);
  await evaluate(`document.querySelector('#deals .trow').click()`);
  await wait();
  const maDetail = await evaluate(`document.querySelector('.modal').textContent`);
  assert.match(maDetail, /事件子类型/);
  assert.match(maDetail, /交易对手方/);
  assert.match(maDetail, /潜在总额/);
  assert.match(maDetail, /被收购方业务发展情况/);
  assert.match(maDetail, /历史融资/);
  assert.equal(await evaluate(`[...document.querySelectorAll('.event-terms .event-term')].every((term, index, terms) => index === 0 || term.getBoundingClientRect().top > terms[index - 1].getBoundingClientRect().top)`), true);
  await screenshot('ma-detail-dark.png');
  await evaluate(`document.querySelector('.modal-close').click()`);
  await wait();
  await navigate('?eventType=ma&deal=1038');
  const enrichedMa = await evaluate(`document.querySelector('.modal').textContent`);
  assert.match(enrichedMa, /被收购方业务发展情况/);
  assert.doesNotMatch(enrichedMa, /BioNTech于.*完成收购/);
  await evaluate(`document.querySelector('.hist-toggle').click()`);
  await wait();
  assert.ok(await evaluate(`document.querySelectorAll('.hist-list .hist-item').length`) >= 4);
  await screenshot('ma-dark.png');
  pass('Deal Flow 切换收并购后 Summary、统计与条款详情同步');

  await navigate('?eventType=ma', 390, 900, true);
  assert.equal(await evaluate(`document.documentElement.scrollWidth`), 390);
  assert.equal(await evaluate(`document.querySelector('.event-analytics > .analytics-type-switch').getBoundingClientRect().top < document.querySelector('.event-analytics > .stats-grid').getBoundingClientRect().top`), true);
  await evaluate(`document.querySelector('.deal-mobile-actions .m-filter-btn').click()`);
  await wait();
  assert.match(await evaluate(`document.querySelector('#m-filter-sheet').textContent`), /公司收购/);
  assert.match(await evaluate(`document.querySelector('#m-filter-sheet').textContent`), /管线许可/);
  await evaluate(`document.querySelector('.m-filter-sheet-head .modal-close').click()`);
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics .chart-card-open').length`), 0);
  await evaluate(`document.querySelectorAll('.event-analytics .chart-toggle')[0].click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics .chart-card-open').length`), 1);
  await evaluate(`document.querySelectorAll('.event-analytics .chart-toggle')[1].click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics .chart-card-open').length`), 1);
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics .chart-card')[1].classList.contains('chart-card-open')`), true);
  await evaluate(`document.querySelector('#stats').scrollIntoView()`);
  await wait();
  await screenshot('analytics-ma-mobile-dark.png');
  await evaluate(`document.querySelectorAll('.event-analytics .chart-card')[1].scrollIntoView()`);
  await wait();
  await screenshot('analytics-ma-mobile-structure-dark.png');
  await evaluate(`document.querySelector('.week-band').scrollIntoView()`);
  await screenshot('ma-mobile-dark.png');
  pass('移动收并购卡片与筛选抽屉无横向溢出');

  for (const view of ['all', 'financing', 'ipo', 'ma']) {
    await navigate(view === 'all' ? '' : `?eventType=${view}`, 320, 900, true);
    assert.equal(await evaluate(`document.documentElement.scrollWidth`), 320, view);
  }
  pass('四类统一页面 320px 视口均无横向溢出');

  await navigate('?view=ipo');
  assert.equal(await evaluate(`document.querySelector('select[aria-label="交易类型"]').value`), 'ipo');
  assert.equal(await evaluate(`new URL(location.href).searchParams.get('view')`), null);
  assert.equal(await evaluate(`new URL(location.href).searchParams.get('eventType')`), 'ipo');
  pass('旧 view 深链自动迁移到统一 eventType 状态');

  await evaluate(`localStorage.setItem('astralseek.theme','light')`);
  await navigate('?eventType=ipo', 390, 900, true);
  assert.equal(await evaluate(`document.documentElement.dataset.theme`), 'light');
  await screenshot('ipo-mobile-light.png');
  pass('IPO 星昼主题可独立显示');

  fs.writeFileSync(path.join(out, 'verification.json'), `${JSON.stringify({ base, passed, checkedAt: new Date().toISOString() }, null, 2)}\n`);
  console.log(`\n${passed.length} 项工作台验收通过。截图：${out}`);
} finally {
  ws.close();
}
