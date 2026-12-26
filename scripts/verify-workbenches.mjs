import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const endpoint = process.env.CDP_ENDPOINT ?? 'http://127.0.0.1:9223';
const base = process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173';
const out = path.resolve('research', 'historical-2026-12-25', 'ui');
fs.mkdirSync(out, { recursive: true });
const dataAsOf = JSON.parse(fs.readFileSync(path.resolve('src/lib/deals/meta.json'), 'utf8')).asOf;
const indexSnapshot = JSON.parse(fs.readFileSync(path.resolve('src/lib/deals/market-indices.json'), 'utf8'));
const indexCloses = new Map(indexSnapshot.indices.map((index) => [index.key, index.closes]));
const target = await (await fetch(`${endpoint}/json/new?${encodeURIComponent(base)}`, { method: 'PUT' })).json();
if (!target.webSocketDebuggerUrl) throw new Error(`无法创建 CDP 页面：${JSON.stringify(target)}`);
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
let nextId = 0;
const pending = new Map();
const runtimeErrors = [];
const badResponses = [];
const expectedLocalResponses = [];
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') runtimeErrors.push(message.params.exceptionDetails);
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') runtimeErrors.push(message.params.args);
  if (message.method === 'Network.responseReceived' && message.params.response.status >= 400) {
    const response = { status: message.params.response.status, url: message.params.response.url };
    const baseUrl = new URL(base);
    const responseUrl = new URL(response.url);
    const isLocalVisitorFallback = ['127.0.0.1', 'localhost'].includes(baseUrl.hostname)
      && responseUrl.origin === baseUrl.origin && responseUrl.pathname === '/api/visitors' && response.status === 404;
    if (isLocalVisitorFallback) expectedLocalResponses.push(response);
    else badResponses.push(response);
  }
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
let quadrantBaseline = null;
async function assertQuadrantGeometry(view, compareBaseline = true) {
  const geometry = await evaluate(`[...document.querySelectorAll('#stats .chart-card')].map((card) => {
    const rect = card.getBoundingClientRect();
    const body = card.querySelector('.chart-body');
    return { width: rect.width, height: rect.height, bodyClient: body.clientHeight, bodyScroll: body.scrollHeight };
  })`);
  assert.equal(geometry.length, 3, `${view} 桌面必须为整行节奏图加两张半行卡`);
  assert.ok(Math.abs(geometry[0].width - geometry[1].width * 2) < 1, `${view} 交易节奏必须拉宽至半行卡的两倍`);
  assert.ok(Math.abs(geometry[1].width - geometry[2].width) < 1, `${view} 下行卡片必须等宽`);
  assert.ok(Math.abs(geometry[1].height - geometry[2].height) < 1, `${view} 下行卡片必须同高`);
  const expectedRows = await evaluate(`window.innerWidth <= 1280 ? [770, 480] : [670, 425]`);
  assert.ok(Math.abs(geometry[0].height - expectedRows[0]) < 1, `${view} 上行必须使用统一行高`);
  assert.ok(Math.abs(geometry[2].height - expectedRows[1]) < 1, `${view} 下行必须使用统一行高`);
  for (const [index, card] of geometry.entries()) {
      assert.ok(card.bodyScroll <= card.bodyClient + 1, `${view} 第 ${index + 1} 张卡内容不得溢出固定卡片`);
  }
  const signature = geometry.map(({ width, height }) => ({ width, height }));
  if (compareBaseline) {
    if (!quadrantBaseline) quadrantBaseline = signature;
    else assert.deepEqual(signature, quadrantBaseline, `${view} 三卡尺寸必须与股权融资一致`);
  }
}
async function assertRhythmGeometry(view, granularity, full = false) {
  const geometry = await evaluate(`(() => {
    const root = document.querySelector('${full ? '.rhythm-fs ' : ''}.event-rhythm');
    const svg = root.querySelector('.event-rhythm-svg');
    const scroll = root.querySelector('.event-rhythm-scroll');
    const rect = svg.getBoundingClientRect();
    const mainGridYs = [...root.querySelectorAll('.event-rhythm-grid')].map((line) => Number(line.getAttribute('y1')));
    const indexTickYs = [...root.querySelectorAll('.event-rhythm-index-axis-tick')].map((line) => Number(line.getAttribute('y1')));
    const mainTop = Math.min(...mainGridYs);
    const mainBottom = Math.max(...mainGridYs);
    const indexTop = indexTickYs.length ? Math.min(...indexTickYs) : null;
    const indexBottom = indexTickYs.length ? Math.max(...indexTickYs) : null;
    const timeLabel = root.querySelector('.event-rhythm-x-label');
    return {
      width: rect.width,
      height: rect.height,
      viewBoxWidth: Number(svg.getAttribute('viewBox').split(' ')[2]),
      scrollWidth: scroll.scrollWidth,
      clientWidth: scroll.clientWidth,
      indexVisible: root.getAttribute('data-index-visible') === 'true',
      mainPlotHeight: mainBottom - mainTop,
      indexPlotHeight: indexTop === null ? 0 : indexBottom - indexTop,
      mainBottom,
      indexTop,
      timeAxisY: timeLabel ? Number(timeLabel.getAttribute('y')) : null,
    };
  })()`);
  if (full) assert.ok(geometry.height >= 300, `${view} ${granularity}全屏图高度不得小于 300px`);
  else {
    const expectedHeight = geometry.indexVisible ? 470 : 300;
    assert.ok(Math.abs(geometry.height - expectedHeight) < 1, `${view} ${granularity}图高度必须保持 ${expectedHeight}px，实际 ${geometry.height}`);
  }
  assert.ok(Math.abs(geometry.width - geometry.viewBoxWidth) < 1, `${view} ${granularity}图不得按卡片宽度整体缩小`);
  assert.ok(Math.abs(geometry.width - geometry.clientWidth) < 1, `${view} ${granularity}图宽必须等于可用容器，实际 ${geometry.width}/${geometry.clientWidth}`);
  assert.ok(geometry.scrollWidth <= geometry.clientWidth + 1, `${view} ${granularity}不得再生成超宽时间轴`);
  if (geometry.indexVisible) {
    assert.ok(Math.abs(geometry.mainPlotHeight - geometry.indexPlotHeight) < 1, `${view} ${granularity}主图与指数图必须等高`);
    assert.ok(geometry.timeAxisY > geometry.mainBottom && geometry.timeAxisY < geometry.indexTop, `${view} ${granularity}时间轴必须位于主图下方、指数图上方`);
    await assertIndexAxisLabels(`${view} ${granularity}`);
  } else {
    assert.ok(Math.abs(geometry.timeAxisY - (geometry.height - 17)) < 1, `${view} ${granularity}无指数时必须保留原时间轴位置`);
  }
}
async function assertIndexAxisLabels(view) {
  const labels = await evaluate(`[...document.querySelectorAll('.event-rhythm-index-axis-label')].map((label) => {
    const rect = label.getBoundingClientRect();
    return { text: label.textContent, value: Number(label.textContent), top: rect.top, bottom: rect.bottom };
  })`);
  if (labels.length === 0) return;
  assert.ok(labels.some((label) => label.text === '1.0'), `${view} 抽稀后仍必须显示 1.0`);
  let interval = null;
  for (let index = 0; index < labels.length; index++) {
    if (index > 0) {
      assert.ok(labels[index].top >= labels[index - 1].bottom - 1, `${view} 指数文字刻度不得重叠`);
      const difference = Number((labels[index - 1].value - labels[index].value).toFixed(1));
      assert.ok(difference >= 0.1 && Math.abs(difference / 0.1 - Math.round(difference / 0.1)) < 1e-9, `${view} 文字刻度必须保持 0.1 的整数倍`);
      if (interval === null) interval = difference;
      else assert.equal(difference, interval, `${view} 抽稀后的相邻文字刻度间隔必须一致`);
    }
  }
}
async function assertIndexLegendLayout(view) {
  const geometry = await evaluate(`(() => {
    const svg = document.querySelector('.event-rhythm-svg').getBoundingClientRect();
    return {
      svg: { left: svg.left, right: svg.right, top: svg.top, bottom: svg.bottom },
      labels: [...document.querySelectorAll('.event-rhythm-index-panel .event-rhythm-index-legend-text')].map((label) => {
        const rect = label.getBoundingClientRect();
        return { text: label.textContent, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      }),
    };
  })()`);
  for (const label of geometry.labels) {
    assert.ok(label.left >= geometry.svg.left - 1 && label.right <= geometry.svg.right + 1, `${view} 指数图例 ${label.text} 不得超出 SVG`);
    assert.ok(label.top >= geometry.svg.top - 1 && label.bottom <= geometry.svg.bottom + 1, `${view} 指数图例 ${label.text} 不得纵向溢出`);
  }
  for (let index = 1; index < geometry.labels.length; index++) {
    const previous = geometry.labels[index - 1];
    const current = geometry.labels[index];
    const overlaps = previous.left < current.right && previous.right > current.left && previous.top < current.bottom && previous.bottom > current.top;
    assert.equal(overlaps, false, `${view} 指数图例不得重叠：${previous.text} / ${current.text}`);
  }
}
async function assertRhythmSectors(view) {
  const count = () => evaluate(`[...document.querySelectorAll('.event-rhythm-sr-only tbody tr')].reduce((sum, row) => sum + Number(row.children[1].textContent), 0)`);
  const summaryState = () => evaluate(`document.querySelector('.week-cards').textContent + '|' + document.querySelector('.week-heat').textContent`);
  const roundState = () => evaluate(`document.querySelector('#chart-body-02 .hbars')?.textContent ?? ''`);
  const defaultSummaryState = await summaryState();
  const defaultRoundState = view === '股权融资' ? await roundState() : '';
  let aiChartState = null;
  assert.equal(await evaluate(`document.querySelectorAll('select[aria-label="交易板块"] option').length`), 8, `${view} 应提供全部板块与七个一级板块`);
  const indexColumn = view === '收并购' ? 4 : 3;
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-visible')`), 'true', `${view} 全部板块应显示指数`);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-index-line').length`), 2, `${view} 应有两条指数虚线`);
  assert.match(await evaluate(`document.querySelector('.event-rhythm-index-legend').textContent`), /科创综指.*纳斯达克100/);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-meta .event-rhythm-index-legend-item').length`), 0, `${view} 指数图例不得留在主图图例行`);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-index-panel .event-rhythm-index-legend-item').length`), 2, `${view} 指数图例必须移入下图`);
  await assertIndexLegendLayout(`${view} 默认指数`);
  assert.equal(await evaluate(`[...document.querySelectorAll('.event-rhythm-index-line')].every((path) => getComputedStyle(path).strokeDasharray !== 'none')`), true);
  assert.doesNotMatch(await evaluate(`document.querySelector('.event-rhythm-index-panel').textContent`), /相对指数 · 首桶=1\.00/);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-index-panel .event-rhythm-axis-title').length`), 0, `${view} 不得显示指数图内标题`);
  const indexTicks = await evaluate(`(() => {
    const gridLeft = Number(document.querySelector('.event-rhythm-grid').getAttribute('x1'));
    return [...document.querySelectorAll('.event-rhythm-index-axis-label')].map((label) => ({
      text: label.textContent,
      value: Number(label.textContent),
      x: Number(label.getAttribute('x')),
      anchor: label.getAttribute('textAnchor') || label.getAttribute('text-anchor'),
      gridLeft,
    }));
  })()`);
  assert.ok(indexTicks.some((tick) => tick.text === '1.0'), `${view} 指数轴必须明确显示 1.0`);
  assert.ok(indexTicks.every((tick) => /^-?\d+\.\d$/.test(tick.text)), `${view} 指数刻度必须保留一位小数`);
  assert.ok(indexTicks.every((tick) => tick.x < tick.gridLeft && tick.anchor === 'end'), `${view} 指数刻度必须左置并右对齐`);
  assert.equal(await evaluate(`(() => {
    const labels = [...document.querySelectorAll('.event-rhythm-index-axis-label')].map((label) => label.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    return labels.every((rect, index) => index === 0 || rect.top >= labels[index - 1].bottom - 1);
  })()`), true, `${view} 指数刻度不得重叠`);
  await assertRhythmGeometry(view, '指数布局');
  const firstIndexValues = await evaluate(`(() => { const cells = document.querySelector('.event-rhythm-sr-only tbody tr').children; return [cells[${indexColumn}].textContent, cells[${indexColumn + 1}].textContent]; })()`);
  assert.ok(firstIndexValues.every((value) => value.startsWith('1.0000 / 20')), `${view} 两条指数首个有效桶均应为 1.00 并保留行情日`);
  const lastIndexValues = await evaluate(`(() => { const rows = document.querySelectorAll('.event-rhythm-sr-only tbody tr'); const cells = rows[rows.length - 1].children; return [cells[${indexColumn}].textContent, cells[${indexColumn + 1}].textContent]; })()`);
  const granularityLabel = await evaluate(`document.querySelector('.event-rhythm-granularity:not(.event-rhythm-market) button[aria-pressed="true"]').textContent`);
  const lastBucketStart = new Date(`${dataAsOf}T00:00:00Z`);
  if (granularityLabel === '周度') {
    lastBucketStart.setUTCDate(lastBucketStart.getUTCDate() - (lastBucketStart.getUTCDay() || 7) + 1);
  } else {
    lastBucketStart.setUTCDate(1);
    if (granularityLabel === '季度') lastBucketStart.setUTCMonth(Math.floor(lastBucketStart.getUTCMonth() / 3) * 3);
  }
  const lastBucketKey = lastBucketStart.toISOString().slice(0, 10);
  ['star', 'ndx'].forEach((key, index) => {
    const expectedDate = Object.keys(indexCloses.get(key)).filter((date) => date >= lastBucketKey && date <= dataAsOf).at(-1);
    if (!expectedDate) {
      assert.equal(lastIndexValues[index], '暂无', `${view} ${key} 最后桶无行情时必须留空，不得借用上一桶`);
    } else {
      assert.match(lastIndexValues[index], new RegExp(`${expectedDate}$`), `${view} ${key} 最后桶必须取桶内最后交易日`);
    }
  });
  const all = await count();
  const legendLabels = {
    star: '科创综指', ndx: '纳斯达克100',
    'embodied-cn': '中证机器人', 'embodied-us': 'ROBO ETF',
    'bio-cn': '生物医药', 'bio-us': '纳斯达克生物科技',
    'bci-cn': '脑机接口', 'ai-cn': '中证人工智能', 'ai-us': '纳斯达克CTA AI',
  };
  const expectations = [
    ['全部板块', { 全部: ['star', 'ndx'], CN: ['star'], US: ['ndx'] }],
    ['AI4S', { 全部: ['ai-cn', 'ai-us'], CN: ['ai-cn'], US: ['ai-us'] }],
    ['Physical AI', { 全部: ['ai-cn', 'ai-us'], CN: ['ai-cn'], US: ['ai-us'] }],
    ['AI4AI', { 全部: ['ai-cn', 'ai-us'], CN: ['ai-cn'], US: ['ai-us'] }],
    ['具身智能', { 全部: ['embodied-cn', 'embodied-us'], CN: ['embodied-cn'], US: ['embodied-us'] }],
    ['大健康', { 全部: ['bio-cn', 'bio-us'], CN: ['bio-cn'], US: ['bio-us'] }],
    ['生物科技', { 全部: ['bio-cn', 'bio-us'], CN: ['bio-cn'], US: ['bio-us'] }],
    ['脑机接口', { 全部: ['bci-cn', 'ndx'], CN: ['bci-cn'], US: ['ndx'] }],
  ];
  for (const [sector, markets] of expectations) {
    await evaluate(`document.querySelector('select[aria-label="交易板块"]').value = '${sector}'`);
    await evaluate(`document.querySelector('select[aria-label="交易板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
    await wait();
    assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-sector')`), sector);
    for (const [market, keys] of Object.entries(markets)) {
      const label = market === 'CN' ? '中国' : market === 'US' ? '美国' : '全部';
      await evaluate(`[...document.querySelectorAll('[aria-label="交易市场范围"] button')].find((button) => button.textContent === '${label}').click()`);
      await wait();
      assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-market')`), market);
      assert.deepEqual(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-keys').split(',').filter(Boolean)`), keys, `${view} ${sector}/${market} 指数选择错误`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.event-rhythm-index-line')].map((path) => path.getAttribute('data-index-key'))`), keys, `${view} ${sector}/${market} 曲线与映射不一致`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.event-rhythm-index-panel .event-rhythm-index-legend-item')].map((item) => item.getAttribute('data-index-key'))`), keys, `${view} ${sector}/${market} 下图例与曲线不一致`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.event-rhythm-index-panel .event-rhythm-index-legend-text')].map((item) => item.textContent)`), keys.map((key) => legendLabels[key]), `${view} ${sector}/${market} 图例名称不准确`);
      if (keys.length > 0) {
        const providers = [...new Set(keys.map((key) => ['bio-us', 'ai-us'].includes(key) ? 'Nasdaq' : '东方财富'))];
        assert.match(await evaluate(`document.querySelector('.event-rhythm-foot').textContent`), new RegExp(`指数：${providers.join(' / ')}`), `${view} ${sector}/${market} 页脚来源必须匹配当前曲线`);
      }
      assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-visible')`), String(keys.length > 0), `${view} ${sector}/${market} 指数显隐错误`);
      assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-meta .event-rhythm-index-legend-item').length`), 0);
      await assertRhythmGeometry(view, `${sector}/${market}`);
      await assertIndexLegendLayout(`${view} ${sector}/${market}`);
      if (sector === 'AI4S' && market === '全部') {
        const selected = await count();
        assert.ok(selected > 0 && selected < all, `${view} AI4S 必须筛选出真实子集`);
        aiChartState = await evaluate(`({
          summary: document.querySelector('.week-cards').textContent + '|' + document.querySelector('.week-heat').textContent,
          dealCount: document.querySelector('.deal-result-count').textContent,
          roundCount: document.querySelector('#chart-body-02 .hbars')?.textContent ?? '',
        })`);
        if (view === '股权融资') {
          assert.ok(aiChartState.roundCount && aiChartState.roundCount !== defaultRoundState, '板块选择必须重算轮次分布笔数与金额');
          await evaluate(`[...document.querySelectorAll('[aria-label="轮次分布指标"] button')].find((button) => button.textContent === '金额').click()`);
          await wait();
          aiChartState.roundAmount = await roundState();
          await evaluate(`[...document.querySelectorAll('[aria-label="轮次分布指标"] button')].find((button) => button.textContent === '笔数').click()`);
          await wait();
        }
      }
      if (sector === '脑机接口' && market === 'US') {
        assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-index-panel').length`), 1, `${view} 美国脑机接口必须显示指数图`);
        assert.match(await evaluate(`document.querySelector('.event-rhythm-index-legend').textContent`), /纳斯达克100/, `${view} 美国脑机接口必须显示 NDX 图例`);
      }
    }
    const expectedTrack = sector === '全部板块' ? null : sector;
    assert.equal(await evaluate(`new URL(location.href).searchParams.get('track')`), expectedTrack, `${view} ${sector} 必须写入 DEAL FLOW 全局筛选`);
    assert.equal(await evaluate(`document.querySelector('select[aria-label="题材板块"]').value`), sector === '全部板块' ? '全部' : sector, `${view} ${sector} 必须同步 DEAL FLOW 板块选择器`);
  }
  await evaluate(`document.querySelector('select[aria-label="交易板块"]').value = '全部板块'`);
  await evaluate(`document.querySelector('select[aria-label="交易板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await evaluate(`[...document.querySelectorAll('[aria-label="交易市场范围"] button')].find((button) => button.textContent === '全部').click()`);
  await wait();
  assert.equal(await count(), all, `${view} 恢复全部板块后笔数必须还原`);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-index-line').length`), 2, `${view} 恢复全部板块后指数应还原`);
  assert.ok(aiChartState, `${view} 应记录 AI4S 图表驱动的联动状态`);
  await evaluate(`document.querySelector('select[aria-label="题材板块"]').value = 'AI4S'`);
  await evaluate(`document.querySelector('select[aria-label="题材板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await wait();
  assert.equal(await summaryState(), aiChartState.summary, `${view} 节奏图与 DEAL FLOW 选择 AI4S 后 SUMMARY 必须一致`);
  assert.equal(await evaluate(`document.querySelector('.deal-result-count').textContent`), aiChartState.dealCount, `${view} 节奏图与 DEAL FLOW 选择 AI4S 后列表结果必须一致`);
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-sector')`), 'AI4S', `${view} DEAL FLOW 板块也必须反向同步节奏图`);
  if (view === '股权融资') {
    assert.equal(await roundState(), aiChartState.roundCount, '节奏图与 DEAL FLOW 选择 AI4S 后轮次分布笔数视图必须一致');
    await evaluate(`[...document.querySelectorAll('[aria-label="轮次分布指标"] button')].find((button) => button.textContent === '金额').click()`);
    await wait();
    assert.equal(await roundState(), aiChartState.roundAmount, '节奏图与 DEAL FLOW 选择 AI4S 后轮次分布金额视图必须一致');
    await evaluate(`[...document.querySelectorAll('[aria-label="轮次分布指标"] button')].find((button) => button.textContent === '笔数').click()`);
    await wait();
  }
  await evaluate(`document.querySelector('select[aria-label="题材板块"]').value = '全部'`);
  await evaluate(`document.querySelector('select[aria-label="题材板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await wait();
  assert.equal(await summaryState(), defaultSummaryState, `${view} 恢复全部板块后 SUMMARY 必须还原`);
  if (view === '股权融资') assert.equal(await roundState(), defaultRoundState, '恢复全部板块后轮次分布必须还原');
}
async function assertRhythmMarkets(view) {
  const globalMarket = await evaluate(`new URL(location.href).searchParams.get('mkt')`);
  const countFor = async (market, label) => {
    await evaluate(`[...document.querySelectorAll('[aria-label="交易市场范围"] button')].find((button) => button.textContent === '${label}').click()`);
    await wait();
    assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-market')`), market);
    assert.equal(await evaluate(`[...document.querySelectorAll('[aria-label="交易市场范围"] button')].find((button) => button.textContent === '${label}').getAttribute('aria-pressed')`), 'true');
    return evaluate(`[...document.querySelectorAll('.event-rhythm-sr-only tbody tr')].reduce((sum, row) => sum + Number(row.children[1].textContent), 0)`);
  };
  const all = await countFor('全部', '全部');
  const cn = await countFor('CN', '中国');
  const us = await countFor('US', '美国');
  assert.ok(all > 0 && cn > 0 && us > 0, `${view} 中美市场均应有真实数据`);
  assert.ok(cn <= all && us <= all, `${view} 单市场笔数不得大于全部市场`);
  await countFor('全部', '全部');
  assert.equal(await evaluate(`new URL(location.href).searchParams.get('mkt')`), globalMarket, `${view} 图内市场选择不得改写 DEAL FLOW 全局筛选`);
}
async function assertRhythmFullscreen(view, filename, exitWithEscape = false, denseAI = false) {
  const previousWidth = denseAI ? await evaluate('window.innerWidth') : null;
  if (denseAI) await call('Emulation.setDeviceMetricsOverride', { width: previousWidth, height: 500, deviceScaleFactor: 1, mobile: false });
  await evaluate(`document.querySelector('.event-rhythm-fullscreen').click()`);
  await wait(500);
  assert.equal(await evaluate(`Boolean(document.querySelector('.rhythm-fs[role="dialog"] .event-rhythm'))`), true);
  assert.equal(await evaluate(`document.querySelectorAll('.rhythm-fs [aria-label="交易市场范围"] button').length`), 3);
  assert.equal(await evaluate(`document.querySelectorAll('.rhythm-fs [aria-label="交易节奏时间粒度"] button').length`), 3);
  assert.equal(await evaluate(`document.querySelectorAll('.rhythm-fs select[aria-label="交易板块"], .rhythm-fs button[aria-label^="交易板块"]').length`), 1);
  assert.equal(await evaluate(`document.body.style.overflow`), 'hidden');
  await evaluate(`[...document.querySelectorAll('.rhythm-fs [aria-label="交易市场范围"] button')].find((button) => button.textContent === '中国').click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelector('.rhythm-fs .event-rhythm').getAttribute('data-market')`), 'CN');
  await evaluate(`[...document.querySelectorAll('.rhythm-fs [aria-label="交易市场范围"] button')].find((button) => button.textContent === '全部').click()`);
  await wait();
  if (await evaluate(`Boolean(document.querySelector('.rhythm-fs select[aria-label="交易板块"]'))`)) {
    await evaluate(`document.querySelector('.rhythm-fs select[aria-label="交易板块"]').value = 'AI4S'`);
    await evaluate(`document.querySelector('.rhythm-fs select[aria-label="交易板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
    await wait();
    assert.equal(await evaluate(`document.querySelector('.rhythm-fs .event-rhythm').getAttribute('data-sector')`), 'AI4S');
    await evaluate(`document.querySelector('.rhythm-fs select[aria-label="交易板块"]').value = '全部板块'`);
    await evaluate(`document.querySelector('.rhythm-fs select[aria-label="交易板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
    await wait();
  }
  await evaluate(`[...document.querySelectorAll('.rhythm-fs [aria-label="交易节奏时间粒度"] button')].find((button) => button.textContent === '周度').click()`);
  await wait();
  await assertRhythmGeometry(view, '全屏周度', true);
  await screenshot(filename);
  if (denseAI) {
    await evaluate(`document.querySelector('.rhythm-fs select[aria-label="交易板块"]').value = 'AI4S'`);
    await evaluate(`document.querySelector('.rhythm-fs select[aria-label="交易板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
    await wait();
    assert.equal(await evaluate(`document.querySelector('.rhythm-fs .event-rhythm').getAttribute('data-index-keys')`), 'ai-cn,ai-us');
    await assertRhythmGeometry(view, '1440×500 全屏 AI 周度', true);
    await assertIndexLegendLayout(`${view} 矮全屏 AI 双指数`);
    await screenshot(filename.replace('.png', '-ai.png'));
    await evaluate(`document.querySelector('.rhythm-fs select[aria-label="交易板块"]').value = '全部板块'`);
    await evaluate(`document.querySelector('.rhythm-fs select[aria-label="交易板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
    await wait();
  }
  if (exitWithEscape) await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  else await evaluate(`document.querySelector('.rhythm-fs-close').click()`);
  await wait();
  assert.equal(await evaluate(`Boolean(document.querySelector('.rhythm-fs'))`), false);
  assert.notEqual(await evaluate(`document.body.style.overflow`), 'hidden');
  if (denseAI) await call('Emulation.setDeviceMetricsOverride', { width: previousWidth, height: 1000, deviceScaleFactor: 1, mobile: false });
}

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

  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm').length`), 1);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-market button').length`), 3);
  await assertQuadrantGeometry('股权融资');
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('#stats .chart-title')].map((el) => el.textContent)`), ['交易节奏', '题材 × 轮次', '活跃投资机构']);
  assert.equal(await evaluate(`document.querySelectorAll('.financing-distribution-grid > section').length`), 2);
  const financingThemeLayout = await evaluate(`(() => {
    const panel = document.querySelector('.financing-theme-panel');
    const wrap = panel.querySelector('.donut-wrap');
    const donut = panel.querySelector('.donut').getBoundingClientRect();
    const legend = panel.querySelector('.donut-legend').getBoundingClientRect();
    return {
      direction: getComputedStyle(wrap).flexDirection,
      donutBottom: donut.bottom,
      legendTop: legend.top,
      donutWidth: donut.width,
      legendWidth: legend.width,
      panelWidth: panel.getBoundingClientRect().width,
    };
  })()`);
  assert.equal(financingThemeLayout.direction, 'column', '融资题材必须使用饼图上、板块列表下的上下布局');
  assert.ok(financingThemeLayout.donutBottom <= financingThemeLayout.legendTop, '饼图必须完整位于板块列表上方');
  assert.ok(financingThemeLayout.legendWidth > financingThemeLayout.donutWidth, '板块列表必须使用饼图下方的可用横向空间');
  assert.ok(financingThemeLayout.legendWidth <= financingThemeLayout.panelWidth + 1, '板块列表不得溢出题材栏');
  await assertRhythmSectors('股权融资');
  for (const granularity of ['周度', '月度', '季度']) {
    await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity:not(.event-rhythm-market) button')].find((button) => button.textContent === '${granularity}').click()`);
    await wait();
    await assertRhythmGeometry('股权融资', granularity);
    if (granularity !== '季度') {
      await evaluate(`document.querySelector('.event-rhythm').scrollIntoView({ block: 'center' })`);
      await wait(500);
      await screenshot(`rhythm-financing-${granularity === '周度' ? 'week' : 'month'}-desktop-dark.png`);
    }
  }
  await assertRhythmMarkets('股权融资');
  await assertRhythmFullscreen('股权融资', 'rhythm-financing-fullscreen-dark.png', false, true);

  await evaluate(`[...document.querySelectorAll('.week-band .workbench-tab')].find((button) => button.textContent === 'IPO').click()`);
  await wait();
  assert.equal(await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity:not(.event-rhythm-market) button')].find((button) => button.textContent === '周度').getAttribute('aria-pressed')`), 'true', '融资到 IPO 必须同步粒度');
  assert.match(await evaluate(`document.querySelector('.week-cards').textContent`), /IPO 发行募资.*进程中.*最大单笔/);
  assert.match(await evaluate(`document.querySelector('#deals .thead').textContent`), /上市市场.*发行募资.*交易所/);
  assert.equal(await evaluate(`document.querySelectorAll('.event-metric').length`), 4);
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics .chart-card').length`), 3);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm').length`), 1);
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-granularity:not(.event-rhythm-market) button').length`), 3);
  assert.equal(await evaluate(`document.querySelector('select[aria-label="统计日期区间"]').value`), 'all');
  await assertQuadrantGeometry('IPO');
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.event-analytics .chart-title')].map((el) => el.textContent)`), ['交易节奏', '题材分布', '核心指标']);
  assert.equal(await evaluate(`document.querySelectorAll('.event-core-content > .event-metrics, .event-core-structure > .event-structure-grid').length`), 2);
  await assertRhythmSectors('IPO');
  await assertRhythmMarkets('IPO');
  await assertRhythmFullscreen('IPO', 'rhythm-ipo-fullscreen-dark.png', true);
  assert.match(await evaluate(`document.querySelector('.event-analytics').textContent`), /覆盖交易所/);
  assert.match(await evaluate(`document.querySelector('.event-analytics').textContent`), /交易所分布/);
  await evaluate(`document.querySelector('select[aria-label="统计日期区间"]').value = '3m'`);
  await evaluate(`document.querySelector('select[aria-label="统计日期区间"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await wait();
  assert.equal(await evaluate(`document.querySelector('select[aria-label="时间范围"]').value`), '3m');
  assert.equal(await evaluate(`document.querySelector('.event-rhythm-granularity:not(.event-rhythm-market) button').getAttribute('aria-pressed')`), 'true');
  await assertRhythmGeometry('IPO', '周度');
  await evaluate(`document.querySelector('select[aria-label="时间范围"]').value = '6m'`);
  await evaluate(`document.querySelector('select[aria-label="时间范围"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await wait();
  assert.equal(await evaluate(`[...document.querySelectorAll('[aria-label="交易节奏时间粒度"] button')].find((button) => button.textContent === '月度').getAttribute('aria-pressed')`), 'true', 'DEAL FLOW 改日期也必须同步默认粒度');
  await evaluate(`document.querySelector('select[aria-label="时间范围"]').value = '3m'`);
  await evaluate(`document.querySelector('select[aria-label="时间范围"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await wait();
  assert.equal(await evaluate(`[...document.querySelectorAll('[aria-label="交易节奏时间粒度"] button')].find((button) => button.textContent === '周度').getAttribute('aria-pressed')`), 'true');
  await evaluate(`document.querySelector('.event-rhythm').scrollIntoView({ block: 'center' })`);
  await screenshot('analytics-ipo-week-desktop-dark.png');
  for (const granularity of ['月度', '季度']) {
    await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity:not(.event-rhythm-market) button')].find((button) => button.textContent === '${granularity}').click()`);
    await wait();
    assert.equal(await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity:not(.event-rhythm-market) button')].find((button) => button.textContent === '${granularity}').getAttribute('aria-pressed')`), 'true');
    await assertRhythmGeometry('IPO', granularity);
  }
  await evaluate(`document.querySelector('.event-rhythm').scrollIntoView({ block: 'center' })`);
  await screenshot('analytics-ipo-quarter-desktop-dark.png');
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
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-visible')`), 'true', '全局具体板块应显示其对应指数');
  const selectedGlobalTrack = await evaluate(`new URL(location.href).searchParams.get('track')`);
  const globalIndexKeys = {
    AI4S: 'ai-cn,ai-us', 'Physical AI': 'ai-cn,ai-us', AI4AI: 'ai-cn,ai-us',
    具身智能: 'embodied-cn,embodied-us', 大健康: 'bio-cn,bio-us', 生物科技: 'bio-cn,bio-us', 脑机接口: 'bci-cn,ndx',
  };
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-sector')`), selectedGlobalTrack, '全局板块必须驱动对应指数');
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-keys')`), globalIndexKeys[selectedGlobalTrack], '全局板块不得回退为默认指数');
  await evaluate(`document.querySelector('.heat-tile.heat-selected').click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-visible')`), 'true', '取消全局板块后默认指数恢复');
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-keys')`), 'star,ndx');
  await evaluate(`document.querySelector('select[aria-label="题材板块"]').value = '脑机接口'`);
  await evaluate(`document.querySelector('select[aria-label="题材板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await wait();
  await evaluate(`[...document.querySelectorAll('[aria-label="交易市场范围"] button')].find((button) => button.textContent === '美国').click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-sector')`), '脑机接口');
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-keys')`), 'ndx');
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-visible')`), 'true', '全局脑机接口＋美国必须显示 NDX');
  assert.equal(await evaluate(`document.querySelectorAll('.event-rhythm-index-panel').length`), 1);
  assert.match(await evaluate(`document.querySelector('.event-rhythm-index-legend').textContent`), /纳斯达克100/);
  await assertRhythmGeometry('IPO', '全局脑机接口/美国');
  await evaluate(`document.querySelector('select[aria-label="题材板块"]').value = '全部'`);
  await evaluate(`document.querySelector('select[aria-label="题材板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await evaluate(`[...document.querySelectorAll('[aria-label="交易市场范围"] button')].find((button) => button.textContent === '全部').click()`);
  await wait();
  await evaluate(`[...document.querySelectorAll('.analytics-type-switch .workbench-tab')].find((button) => button.textContent === '收并购').click()`);
  await wait();
  assert.equal(await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity:not(.event-rhythm-market) button')].find((button) => button.textContent === '季度').getAttribute('aria-pressed')`), 'true', 'IPO 到收并购必须同步粒度');
  assert.equal(await evaluate(`new URL(location.href).searchParams.get('eventType')`), 'ma');
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics-ma .chart-card').length`), 3);
  await assertQuadrantGeometry('收并购');
  await assertRhythmSectors('收并购');
  await assertRhythmMarkets('收并购');
  await assertRhythmFullscreen('收并购', 'rhythm-ma-fullscreen-dark.png');
  for (const granularity of ['周度', '月度', '季度']) {
    await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity:not(.event-rhythm-market) button')].find((button) => button.textContent === '${granularity}').click()`);
    await wait();
    await assertRhythmGeometry('收并购', granularity);
  }
  await evaluate(`document.querySelector('select[aria-label="交易板块"]').value = 'AI4S'`);
  await evaluate(`document.querySelector('select[aria-label="交易板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await evaluate(`[...document.querySelectorAll('[aria-label="交易市场范围"] button')].find((button) => button.textContent === '中国').click()`);
  await evaluate(`[...document.querySelectorAll('[aria-label="交易节奏时间粒度"] button')].find((button) => button.textContent === '月度').click()`);
  await wait();
  await evaluate(`[...document.querySelectorAll('.analytics-type-switch .workbench-tab')].find((button) => button.textContent === 'IPO').click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-sector')`), 'AI4S', '收并购到 IPO 必须同步板块');
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-market')`), 'CN', '收并购到 IPO 必须同步市场');
  assert.equal(await evaluate(`[...document.querySelectorAll('[aria-label="交易节奏时间粒度"] button')].find((button) => button.textContent === '月度').getAttribute('aria-pressed')`), 'true', '收并购到 IPO 必须同步粒度');
  assert.equal(await evaluate(`document.querySelector('select[aria-label="统计日期区间"]').value`), '3m', '三类节奏必须同步日期区间');
  assert.equal(await evaluate(`document.querySelectorAll('.rhythm-fs').length`), 0, '切换类型不得同步弹出其他全屏浮层');
  await evaluate(`document.querySelector('select[aria-label="交易板块"]').value = '全部板块'`);
  await evaluate(`document.querySelector('select[aria-label="交易板块"]').dispatchEvent(new Event('change', { bubbles: true }))`);
  await evaluate(`[...document.querySelectorAll('[aria-label="交易市场范围"] button')].find((button) => button.textContent === '全部').click()`);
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
  assert.match(await evaluate(`document.querySelector('#source').textContent`), /不设最低金额门槛/);
  assert.doesNotMatch(await evaluate(`document.querySelector('#source').textContent`), /单笔\s*≥\s*\$1,000\s*万/);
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
  assert.equal(await evaluate(`[...document.querySelectorAll('.event-terms .event-term')].every((term) => ['flex-start', 'flow-start'].includes(getComputedStyle(term).justifyContent) && getComputedStyle(term.querySelector('strong, a')).textAlign === 'left')`), true, 'IPO 条款正文必须左对齐');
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
  for (const granularity of ['周度', '月度', '季度']) {
    await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity:not(.event-rhythm-market) button')].find((button) => button.textContent === '${granularity}').click()`);
    await wait();
    await assertRhythmGeometry('收并购', granularity);
  }
  await evaluate(`document.querySelector('.event-rhythm').scrollIntoView({ block: 'center' })`);
  await screenshot('analytics-ma-quarter-desktop-dark.png');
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
  assert.equal(await evaluate(`[...document.querySelectorAll('.event-terms .event-term')].every((term) => ['flex-start', 'flow-start'].includes(getComputedStyle(term).justifyContent) && getComputedStyle(term.querySelector('strong, a')).textAlign === 'left')`), true, '收并购条款正文必须左对齐');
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

  for (const width of [1024, 1280]) {
    for (const view of ['financing', 'ipo', 'ma']) {
      await navigate(`?eventType=${view}`, width, 1000, false);
      await assertQuadrantGeometry(`${view} ${width}px`, false);
    }
  }
  pass('1024/1280px 三类整行节奏图与双半行卡尺寸统一且内容不溢出');

  await navigate('?eventType=ma', 390, 900, true);
  assert.equal(await evaluate(`document.documentElement.scrollWidth`), 390);
  assert.equal(await evaluate(`document.querySelector('.event-analytics > .analytics-type-switch').getBoundingClientRect().top < document.querySelector('.event-analytics > .stats-grid').getBoundingClientRect().top`), true);
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics .chart-card').length`), 4, '移动端仍保留四张独立折叠卡');
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.event-analytics .chart-title')].map((el) => el.textContent)`), ['交易节奏', '结构分布', '题材分布', '核心指标']);
  await evaluate(`document.querySelector('.deal-mobile-actions .m-filter-btn').click()`);
  await wait();
  assert.match(await evaluate(`document.querySelector('#m-filter-sheet').textContent`), /公司收购/);
  assert.match(await evaluate(`document.querySelector('#m-filter-sheet').textContent`), /管线许可/);
  await evaluate(`document.querySelector('.m-filter-sheet-head .modal-close').click()`);
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics .chart-card-open').length`), 0);
  await evaluate(`document.querySelectorAll('.event-analytics .chart-toggle')[0].click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelectorAll('.event-analytics .chart-card-open').length`), 1);
  await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity:not(.event-rhythm-market) button')].find((button) => button.textContent === '周度').click()`);
  await wait();
  await assertRhythmGeometry('移动端收并购', '周度');
  assert.equal(await evaluate(`document.documentElement.scrollWidth`), 390, '交易节奏内部横向滚动不得撑宽页面');
  await evaluate(`document.querySelector('button[aria-label^="交易板块"]').click()`);
  await wait();
  await evaluate(`[...document.querySelectorAll('.q-range-pop[aria-label="交易板块"] button')].find((button) => button.textContent === 'AI4S').click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-sector')`), 'AI4S');
  await evaluate(`document.querySelector('button[aria-label^="交易板块"]').click()`);
  await wait();
  await evaluate(`[...document.querySelectorAll('.q-range-pop[aria-label="交易板块"] button')].find((button) => button.textContent === '全部板块').click()`);
  await wait();
  assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-sector')`), '全部板块');
  await assertRhythmFullscreen('移动端收并购', 'rhythm-ma-mobile-fullscreen-dark.png');
  assert.equal(await evaluate(`document.documentElement.scrollWidth`), 390, '退出全屏后页面不得横向溢出');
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
    if (view === 'financing' || view === 'ipo') {
      const expectedTitles = view === 'financing'
        ? ['交易节奏', '轮次分布', '题材分布', '活跃投资机构']
        : ['交易节奏', '结构分布', '题材分布', '核心指标'];
      assert.equal(await evaluate(`document.querySelectorAll('#stats .chart-card').length`), 4, `${view} 移动端必须保留四张独立卡`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#stats .chart-title')].map((el) => el.textContent)`), expectedTitles);
      assert.equal(await evaluate(`document.querySelectorAll('#stats .chart-card-open').length`), 0);
      await evaluate(`document.querySelectorAll('#stats .chart-toggle')[0].click()`);
      await wait();
      assert.equal(await evaluate(`document.querySelectorAll('#stats .chart-card-open').length`), 1, `${view} 移动端只能展开一张卡`);
      await evaluate(`document.querySelectorAll('#stats .chart-toggle')[1].click()`);
      await wait();
      assert.equal(await evaluate(`document.querySelectorAll('#stats .chart-card-open').length`), 1, `${view} 切换展开时仍只能展开一张卡`);
      assert.equal(await evaluate(`document.querySelectorAll('#stats .chart-card')[1].classList.contains('chart-card-open')`), true);
    }
  }
  for (const width of [320, 360, 390, 430, 768]) {
    await navigate('?eventType=ma', width, 900, true);
    await evaluate(`document.querySelectorAll('.event-analytics .chart-toggle')[0].click()`);
    await wait();
    await evaluate(`[...document.querySelectorAll('.event-rhythm-granularity:not(.event-rhythm-market) button')].find((button) => button.textContent === '周度').click()`);
    await wait();
    await assertRhythmGeometry(`收并购 ${width}px`, '周度');
    assert.equal(await evaluate(`document.documentElement.scrollWidth`), width, `${width}px 页面不得横向溢出`);
    assert.equal(await evaluate(`(() => {
      const labels = [...document.querySelectorAll('.event-rhythm-index-axis-label')].map((label) => label.getBoundingClientRect()).sort((a, b) => a.top - b.top);
      return labels.every((rect, index) => index === 0 || rect.top >= labels[index - 1].bottom - 1);
    })()`), true, `${width}px 指数刻度不得重叠`);
    await assertIndexLegendLayout(`收并购 ${width}px 默认指数`);
    await evaluate(`document.querySelector('button[aria-label^="交易板块"]').click()`);
    await wait();
    await evaluate(`[...document.querySelectorAll('.q-range-pop[aria-label="交易板块"] button')].find((button) => button.textContent === 'AI4S').click()`);
    await wait();
    assert.equal(await evaluate(`document.querySelector('.event-rhythm').getAttribute('data-index-keys')`), 'ai-cn,ai-us');
    await assertRhythmGeometry(`收并购 ${width}px`, 'AI 双指数周度');
    await assertIndexLegendLayout(`收并购 ${width}px AI 双指数`);
  }
  pass('四类统一页面与 320–768px 最密指数图均无横向溢出、刻度重叠');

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

  assert.deepEqual(runtimeErrors, [], '浏览器 console / runtime 不得有错误');
  assert.deepEqual(badResponses, [], '页面及静态资源不得有 HTTP 错误响应');

  fs.writeFileSync(path.join(out, 'verification.json'), `${JSON.stringify({ base, passed, runtimeErrors, badResponses, expectedLocalResponses, checkedAt: new Date().toISOString() }, null, 2)}\n`);
  console.log(`\n${passed.length} 项工作台验收通过。截图：${out}`);
} finally {
  ws.close();
}
