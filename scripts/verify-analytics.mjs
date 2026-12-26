import assert from 'node:assert/strict';
import { loadAnalyticsContext } from './check-analytics.mjs';

const endpoint = process.env.CDP_ENDPOINT ?? 'http://127.0.0.1:9223';
const base = process.env.PREVIEW_URL ?? 'https://astralseek.ai';
const context = await loadAnalyticsContext();
let ws;
try {
  const { DEALS, dealTheme } = context.universe;
  const { analyticsSnapshot } = context.stats;
  const { DEFAULT_RESEARCH_FILTERS, filterDeals } = context.research;
  const target = await (await fetch(`${endpoint}/json/new?${encodeURIComponent(`${base}/`)}`, { method: 'PUT' })).json();
  if (!target.webSocketDebuggerUrl) throw new Error(`无法创建验收页面：${JSON.stringify(target)}`);
  ws = new WebSocket(target.webSocketDebuggerUrl);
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
  const evaluate = async (expression) => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const probe = (deals) => {
    return JSON.parse(JSON.stringify({ ...analyticsSnapshot(deals), rhythm: undefined }));
  };
  async function verify(search, deals, label) {
    const expected = probe(deals);
    await call('Page.navigate', { url: `${base}/${search}` });
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      // Page.navigate 返回时上一页探针可能仍在；必须等筛选后的预期样本数就绪。
      ready = await evaluate(`(() => {
        const probe = document.querySelector('.stats-grid[data-analytics]');
        if (!probe || document.querySelectorAll('.trow').length === 0) return false;
        const actual = JSON.parse(probe.getAttribute('data-analytics'));
        return actual.sourceCount === ${expected.sourceCount} && actual.statisticCount === ${expected.statisticCount};
      })()`);
      if (ready) break;
      await wait(250);
    }
    assert.ok(ready, `${label} 页面未完成加载`);
    const actual = await evaluate(`JSON.parse(document.querySelector('.stats-grid').getAttribute('data-analytics'))`);
    assert.deepEqual(actual, probe(deals), `${label} ANALYTICS 与当前交易库不一致`);
    const text = await evaluate(`document.querySelector('#stats').textContent`);
    assert.match(text, new RegExp(`${actual.statisticCount}\\s*笔交易`), `${label} 题材分布样本数未同步`);
    assert.ok(text.includes(actual.asOf), `${label} 数据截止日期未同步`);
    console.log(`PASS ${label}: raw=${actual.sourceCount}, statistic=${actual.statisticCount}, asOf=${actual.asOf}`);
    console.log(`  ${actual.themes.map((bucket) => `${bucket.key} ${bucket.count}`).join(' / ')}`);
  }

  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setCacheDisabled', { cacheDisabled: true });
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await verify(`?analytics-check=${Date.now()}`, DEALS, '全库四图');
  await verify(`?track=AI4S&analytics-check=${Date.now()}`, DEALS.filter((deal) => dealTheme(deal) === 'AI4S'), 'AI4S 筛选联动');
  const smallFinancing = filterDeals(DEALS, { ...DEFAULT_RESEARCH_FILTERS, eventType: 'financing', amount: '0-10' });
  await verify(`?eventType=financing&amount=0-10&analytics-check=${Date.now()}`, smallFinancing, '<$10M 小额融资筛选');
  assert.equal(await evaluate(`document.querySelector('select[aria-label="金额范围"]').value`), '0-10');
  assert.equal(await evaluate(`document.querySelector('select[aria-label="金额范围"] option[value="0-10"]').textContent`), '<$10M');
  console.log(`ANALYTICS UI verification OK: ${base}`);
} finally {
  if (ws) ws.close();
  await context.close();
}
