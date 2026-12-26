import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadAnalyticsContext } from './check-analytics.mjs';

const analyticsContext = await loadAnalyticsContext();
const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
const { DEALS, DATA_ASOF } = analyticsContext.universe;
const { statisticDeals, transactionWeekGlance } = analyticsContext.stats;
const { DEFAULT_RESEARCH_FILTERS, filterDeals } = analyticsContext.research;
const rawCount = DEALS.length;
const statisticCount = statisticDeals().length;
const currentWeek = transactionWeekGlance(DEALS, 'all');

const endpoint = process.env.CDP_ENDPOINT ?? 'http://127.0.0.1:9223';
const base = process.env.PREVIEW_URL ?? 'http://127.0.0.1:4174';
const out = path.resolve('..', 'research', 'dealroom-2026-12-22', 'v0.1.0-preview');
fs.mkdirSync(out, { recursive: true });
const targets = await (await fetch(`${endpoint}/json/list`)).json();
const target = targets.find((item) => item.url.startsWith(base));
if (!target) throw new Error(`No preview target at ${base}`);
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
let nextId = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (!message.id) return;
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
  else entry.resolve(message.result);
});
function call(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
const wait = (ms = 350) => new Promise((resolve) => setTimeout(resolve, ms));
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
    ready = await evaluate(`Boolean(document.querySelector('.status-version') && document.querySelector('#deals .trow'))`);
    if (ready) break;
    await wait(250);
  }
  assert.ok(ready, `页面未完成加载：${base}/${search}`);
  await wait(250);
}
async function screenshot(name) {
  const result = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(out, name), Buffer.from(result.data, 'base64'));
}
const results = [];
function pass(name) { results.push(name); console.log(`PASS ${name}`); }

await call('Page.enable');
await call('Runtime.enable');

await navigate();
let state = await evaluate(`({
  text: document.body.innerText,
  version: document.querySelector('.status-version')?.textContent,
  range: document.querySelector('[aria-label="统计日期区间"]')?.value,
  roundRange: document.querySelector('[aria-label="轮次分布时间范围"]')?.value,
  rows: document.querySelectorAll('.trow').length,
  overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
})`);
assert.equal(state.version, `v${pkg.version}`);
assert.equal(state.range, 'all');
assert.equal(state.roundRange, '1y');
assert.equal(state.rows, 20);
assert.equal(state.overflow, false);
assert.doesNotMatch(await evaluate(`document.querySelector('#deals')?.textContent ?? ''`), /743 条计入统计|787 条记录/);
assert.match(state.text, new RegExp(`${currentWeek.count} 笔`));
await screenshot('desktop-final.png');
pass('桌面默认视图、当前版本、精简统计文案、全部时间与轮次近1年');

await evaluate(`document.querySelector('#stats').scrollIntoView()`);
await wait(150);
assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-svg').length > 0`), true);
assert.equal(await evaluate(`document.querySelectorAll('.round-metric button').length`), 2);
await screenshot('analytics-final.png');
pass('分析区交易节奏与轮次笔数/金额控件');

await evaluate(`document.querySelector('a[href="#source"]').click()`);
await wait(500);
assert.match(await evaluate(`document.querySelector('#source')?.textContent ?? ''`), /DEAL FLOW 和 ANALYTICS/);
assert.match(await evaluate(`document.querySelector('#source')?.textContent ?? ''`), /行业动态仅周日/);
assert.match(await evaluate(`document.querySelector('#source')?.textContent ?? ''`), /不设最低金额门槛/);
assert.doesNotMatch(await evaluate(`document.querySelector('#source')?.textContent ?? ''`), /单笔\s*≥\s*\$1,000\s*万/);
assert.match(await evaluate(`document.querySelector('#source')?.textContent ?? ''`), new RegExp(`${rawCount}.*${statisticCount}`, 's'));
await screenshot('source-final.png');
pass(`数据来源展示${rawCount}条保留记录、${statisticCount}条主样本与DEAL FLOW/ANALYTICS同步`);

state = await evaluate(`(() => { const el=document.querySelector('.heat-tile'); el.focus(); return true; })()`);
await wait(100);
assert.match(await evaluate(`document.querySelector('.heat-tooltip')?.textContent ?? ''`), /本周.*上周/s);
pass('热门板块金额对照提示');

const combinedFilterCount = filterDeals(DEALS, {
  ...DEFAULT_RESEARCH_FILTERS,
  track: 'AI4S', mkt: 'CN', period: '1y', amount: '15-100',
}).length;
await navigate('?track=AI4S&mkt=CN&period=1y&amount=15-100#deals');
state = await evaluate(`({
  range: document.querySelector('.week-range')?.textContent,
  rows: document.querySelectorAll('.trow').length,
  count: document.querySelector('.deal-result-count')?.textContent,
  track: document.querySelector('[aria-label="题材板块"]')?.value,
  market: document.querySelector('[aria-label="市场"]')?.value,
  amount: document.querySelector('[aria-label="金额范围"]')?.value,
})`);
assert.equal(state.range, `${currentWeek.weekStart.slice(5).replace('-', '/')}–${currentWeek.weekEnd.slice(5).replace('-', '/')}`);
assert.equal(state.rows, Math.min(20, combinedFilterCount));
assert.match(state.count, new RegExp(`${combinedFilterCount} 条`));
assert.equal(state.track, 'AI4S');
assert.equal(state.market, 'CN');
assert.equal(state.amount, '15-100');
pass('URL恢复组合筛选，本周锚定全库最新周');

await navigate('?track=AI4S&mkt=US#deals');
await evaluate(`(() => {
  const el=document.querySelector('.deal-search');
  const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  setter.call(el,'Isomorphic'); el.dispatchEvent(new Event('input',{bubbles:true}));
})()`);
await wait(150);
assert.ok(await evaluate(`document.querySelectorAll('.trow').length`) > 0);
assert.equal(await evaluate(`[...document.querySelectorAll('.trow')].every((row)=>row.textContent.includes('Isomorphic'))`), true);
await evaluate(`(() => {
  const el=document.querySelector('.deal-search');
  const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  setter.call(el,'生霆'); el.dispatchEvent(new Event('input',{bubbles:true}));
})()`);
await wait(150);
assert.equal(await evaluate(`document.querySelectorAll('.trow').length`), 0);
pass('搜索与题材、市场条件执行AND');

await navigate();
await evaluate(`document.querySelector('.deal-export-action').click()`);
await wait(150);
assert.equal(await evaluate(`document.querySelector('.export-summary-count strong')?.textContent`), String(rawCount));
await screenshot('export-final.png');
await call('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: out });
await evaluate(`(() => {
  const buttons=[...document.querySelectorAll('.export-format button')];
  buttons.find((el)=>el.textContent.trim()==='JSON').click();
})()`);
await wait(100);
await evaluate(`document.querySelector('.export-actions .export-primary').click()`);
await wait(700);
const exported = JSON.parse(fs.readFileSync(path.join(out, `astralseek-overview-${DATA_ASOF}.json`), 'utf8'));
assert.equal(exported.count, rawCount);
assert.equal(exported.deals.length, rawCount);
assert.equal(exported.deals.find((deal) => deal.id === 14).amountUSDm, null);
assert.equal(exported.deals.find((deal) => deal.id === 14).amountStatus, 'undisclosed');
assert.equal(exported.deals.find((deal) => deal.id === 805).amountUSDm, 86.67);
assert.equal(exported.deals.find((deal) => deal.id === 805).amountStatus, 'estimated');
await evaluate(`document.querySelector('.export-close').click()`);
pass(`完整${rawCount}条JSON导出、未披露空值与数据库估算金额`);

await evaluate(`(() => { const row=document.querySelector('.trow'); row.focus(); row.click(); })()`);
await wait(150);
state = await evaluate(`({
  company: document.querySelector('.detail-co')?.textContent,
  progress: document.querySelector('.project-progress-full')?.textContent,
  clamp: getComputedStyle(document.querySelector('.project-progress-full')).webkitLineClamp,
  modal: !!document.querySelector('.modal'),
})`);
assert.equal(state.modal, true);
assert.ok(state.progress.length > 10);
assert.ok(DEALS.some((deal) => deal.co === state.company && deal.progress === state.progress));
assert.ok(state.clamp === 'unset' || state.clamp === 'none');
await screenshot('detail-final.png');
await evaluate(`document.querySelector('.modal-close').click()`);
await wait(100);
assert.equal(await evaluate(`document.activeElement?.classList.contains('trow')`), true);
pass('项目发展正文逐字完整、无截断、关闭详情焦点返回');

await navigate('', 390, 1000, true);
state = await evaluate(`({
  client: document.documentElement.clientWidth,
  scroll: document.documentElement.scrollWidth,
  amountRight: document.querySelector('.trow-m-amt').getBoundingClientRect().right,
  filter: !!document.querySelector('.deal-mobile-actions .m-filter-btn'),
})`);
assert.equal(state.client, 390);
assert.equal(state.scroll, 390);
assert.ok(state.amountRight <= 390);
assert.equal(state.filter, true);
await screenshot('mobile-final.png');
await evaluate(`document.querySelector('.deal-mobile-actions .m-filter-btn').click()`);
await wait(120);
assert.equal(await evaluate(`!!document.querySelector('#m-filter-sheet')`), true);
await screenshot('mobile-filter-final.png');
await evaluate(`(() => {
  const buttons=[...document.querySelectorAll('#m-filter-sheet .m-filter-opt')];
  buttons.find((el)=>el.textContent.trim()==='AI4S').click();
})()`);
await wait(100);
await evaluate(`document.querySelector('.m-filter-sheet-actions .export-primary').click()`);
await wait(200);
assert.match(await evaluate(`location.search`), /track=AI4S/);
assert.equal(await evaluate(`document.documentElement.scrollWidth`), 390);
pass('390px无横向溢出、金额可见、移动筛选草稿应用与URL同步');

for (const width of [320, 430]) {
  await navigate('', width, 900, true);
  assert.equal(await evaluate(`document.documentElement.scrollWidth`), width);
  assert.ok(await evaluate(`document.querySelector('.trow-m-amt').getBoundingClientRect().right`) <= width);
  if (width === 320) await screenshot('mobile-320-final.png');
}
pass('320px与430px窄屏无横向溢出且金额完整可见');

await navigate();
const beforeTheme = await evaluate(`document.documentElement.dataset.theme`);
await evaluate(`document.querySelector('.theme-btn').click()`);
await wait(100);
const afterTheme = await evaluate(`document.documentElement.dataset.theme`);
assert.notEqual(beforeTheme, afterTheme);
await screenshot('desktop-dark-final.png');
pass('明暗主题切换');

fs.writeFileSync(path.join(out, 'verification.json'), JSON.stringify({ passed: results, checkedAt: new Date().toISOString() }, null, 2));
console.log(`\n${results.length} checks passed. Artifacts: ${out}`);
ws.close();
await analyticsContext.close();
