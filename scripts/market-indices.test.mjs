import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import {
  MARKET_INDEX_DEFINITIONS,
  assertExpectedCoverage,
  marketIndexRequestUrl,
  parseEastmoneyDaily,
  parseNasdaqGiwHistorical,
  parseNasdaqHistorical,
} from './update-market-indices.mjs';

const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
});
after(async () => server.close());
const {
  MARKET_INDEX_HISTORIES,
  MARKET_INDEX_SOURCE,
  buildNormalizedIndexSeries,
  selectMarketIndexHistories,
} = await server.ssrLoadModule('/src/lib/marketIndices.ts');

const expected = [
  ['star', 'CN', '东方财富', '000680', '1.000680', '科创综指', 503, '2026-12-25', 1418.59],
  ['ndx', 'US', '东方财富', 'NDX', '100.NDX', '纳斯达克100', 518, '2026-12-24', 25187.15],
  ['embodied-cn', 'CN', '东方财富', 'H30590', '2.H30590', '中证机器人', 503, '2026-12-25', 1678.95],
  ['embodied-us', 'US', '东方财富', 'ROBO', '107.ROBO', 'ROBO ETF', 518, '2026-12-24', 72.95],
  ['bio-cn', 'CN', '东方财富', '399441', '0.399441', '生物医药', 503, '2026-12-25', 1914.95],
  ['bio-us', 'US', 'Nasdaq', 'NBI', 'NASDAQ:NBI', '纳斯达克生物科技', 518, '2026-12-24', 7552.73],
  ['bci-cn', 'CN', '东方财富', 'BK0706', '90.BK0706', '脑机接口', 503, '2026-12-25', 4462.91],
  ['ai-cn', 'CN', '东方财富', '931071', '2.931071', '中证人工智能', 503, '2026-12-25', 1920.34],
  ['ai-us', 'US', 'Nasdaq', 'NQINTEL', 'NASDAQ:NQINTEL', '纳斯达克CTA AI', 518, '2026-12-24', 4190.21786889134],
];

test('九条历史的市场、来源、代码、图例与固定基线完整，允许后续交易日追加', () => {
  assert.equal(MARKET_INDEX_SOURCE, '东方财富 / Nasdaq');
  assert.deepEqual(MARKET_INDEX_HISTORIES.map((history) => history.key), expected.map(([key]) => key));
  expected.forEach(([key, market, provider, code, secid, legendLabel, count, lastDate, lastClose], index) => {
    const history = MARKET_INDEX_HISTORIES[index];
    assert.equal(history.key, key);
    assert.equal(history.market, market);
    assert.equal(history.provider, provider);
    assert.equal(history.code, code);
    assert.equal(history.secid, secid);
    assert.equal(history.legendLabel, legendLabel);
    assert.ok(history.points.length >= count, `${key} 条数不得早于固定基线`);
    assert.equal(history.points[0].date, '2024-12-02', `${key} 首日期`);
    assert.ok(history.points.at(-1).date >= lastDate, `${key} 末日期不得早于固定基线`);
    assert.equal(history.points.find((point) => point.date === lastDate)?.close, lastClose, `${key} 固定基线末收盘`);
    if (history.points.at(-1).date === lastDate) assert.equal(history.points.length, count, `${key} 固定基线条数`);
    for (let pointIndex = 0; pointIndex < history.points.length; pointIndex++) {
      const point = history.points[pointIndex];
      assert.ok(point.close > 0, `${key} ${point.date} 非正数收盘`);
      if (pointIndex > 0) assert.ok(point.date > history.points[pointIndex - 1].date, `${key} 日期未严格递增`);
    }
  });
});

test('七个一级板块与全部板块在全部/CN/US 下严格按 CN 再 US 选择', () => {
  const selections = {
    全部板块: { 全部: ['star', 'ndx'], CN: ['star'], US: ['ndx'] },
    具身智能: { 全部: ['embodied-cn', 'embodied-us'], CN: ['embodied-cn'], US: ['embodied-us'] },
    大健康: { 全部: ['bio-cn', 'bio-us'], CN: ['bio-cn'], US: ['bio-us'] },
    生物科技: { 全部: ['bio-cn', 'bio-us'], CN: ['bio-cn'], US: ['bio-us'] },
    脑机接口: { 全部: ['bci-cn', 'ndx'], CN: ['bci-cn'], US: ['ndx'] },
    AI4S: { 全部: ['ai-cn', 'ai-us'], CN: ['ai-cn'], US: ['ai-us'] },
    AI4AI: { 全部: ['ai-cn', 'ai-us'], CN: ['ai-cn'], US: ['ai-us'] },
    'Physical AI': { 全部: ['ai-cn', 'ai-us'], CN: ['ai-cn'], US: ['ai-us'] },
  };
  assert.equal(Object.keys(selections).length, 8, '七个一级板块加全部板块');
  for (const [sector, byMarket] of Object.entries(selections)) {
    for (const market of ['全部', 'CN', 'US']) {
      assert.deepEqual(
        selectMarketIndexHistories(sector, market).map((history) => history.key),
        byMarket[market],
        `${sector} / ${market}`,
      );
    }
  }
  assert.deepEqual(selectMarketIndexHistories('全部', '全部').map((history) => history.key), ['star', 'ndx']);
  assert.deepEqual(selectMarketIndexHistories('脑机接口', 'US'), [MARKET_INDEX_HISTORIES.find((history) => history.key === 'ndx')], '美国脑机接口必须显式使用 NDX');
  assert.deepEqual(selectMarketIndexHistories('未提供板块', '全部'), [], '未知板块不得回退默认指数');
  assert.deepEqual(selectMarketIndexHistories('AI4S', 'US', []), [], '自定义空历史不得回退全局历史');
});

test('归一化使用桶内最后交易日，首个有效桶为 1，整桶休市留空', () => {
  const history = {
    key: 'custom-cn', market: 'CN', provider: '东方财富', label: '自定义指数', legendLabel: '自定义',
    code: 'CUSTOM', secid: 'CUSTOM', sourceUrl: 'https://example.com/index',
    points: [
      { date: '2024-12-31', close: 100 },
      { date: '2025-01-03', close: 110 },
      { date: '2025-01-06', close: 121 },
      { date: '2025-01-08', close: 132 },
    ],
  };
  const buckets = [{ key: '2024-12-23' }, { key: '2024-12-30' }, { key: '2025-01-06' }, { key: '2025-01-13' }];
  const [series] = buildNormalizedIndexSeries(buckets, 'week', [history], '2025-01-19');
  assert.equal(series.market, 'CN');
  assert.equal(series.provider, '东方财富');
  assert.equal(series.legendLabel, '自定义');
  assert.equal(series.baselineDate, '2025-01-03');
  assert.equal(series.baselineClose, 110);
  assert.equal(series.points[0], null);
  assert.deepEqual(series.points[1], { date: '2025-01-03', close: 110, value: 1 });
  assert.deepEqual(series.points[2], { date: '2025-01-08', close: 132, value: 1.2 });
  assert.equal(series.points[3], null, '休市桶不得借用上一桶');
});

test('Nasdaq NBI 官方 API 严格解析倒序日期、MM/DD/YYYY 与千分位', () => {
  const definition = MARKET_INDEX_DEFINITIONS.find((item) => item.key === 'bio-us');
  const payload = {
    status: { rCode: 200 },
    data: {
      symbol: 'NBI', totalRecords: 2,
      tradesTable: { rows: [
        { date: '12/24/2026', close: '7,552.73' },
        { date: '12/02/2024', close: '4,646.63' },
      ] },
    },
  };
  assert.deepEqual(parseNasdaqHistorical(payload, definition), {
    '2024-12-02': 4646.63,
    '2026-12-24': 7552.73,
  });
  assert.throws(() => parseNasdaqHistorical({
    ...payload,
    data: { ...payload.data, symbol: 'NDX' },
  }, definition), /返回代码不匹配/);
  const requestRange = { begin: '2024-12-01', end: '2026-12-26' };
  assert.match(marketIndexRequestUrl(definition, requestRange), /fromdate=2024-12-01&todate=2026-12-26&limit=1000$/);
  assert.match(marketIndexRequestUrl(definition, { ...requestRange, end: '2026-12-27' }), /todate=2026-12-27&limit=1000$/, '请求截止日必须跟随显式窗口，不得写死基线日');
});

test('Nasdaq GIW 使用 TradeDate 与 Value，保留精度且从不读取空 Close', () => {
  const definition = MARKET_INDEX_DEFINITIONS.find((item) => item.key === 'ai-us');
  const payload = {
    iTotalRecords: 2,
    iTotalDisplayRecords: 2,
    aaData: [
      { TradeDate: '2026-12-24T00:00:00', Close: null, Value: 4190.21786889134 },
      { TradeDate: '2024-12-02T00:00:00', Close: null, Value: 2827.23614570156 },
    ],
  };
  assert.deepEqual(parseNasdaqGiwHistorical(payload, definition), {
    '2024-12-02': 2827.23614570156,
    '2026-12-24': 4190.21786889134,
  });
  assert.throws(() => parseNasdaqGiwHistorical({
    ...payload,
    aaData: [{ ...payload.aaData[0], Close: 4190.22 }, payload.aaData[1]],
  }, definition), /收盘必须取 Value/);
  assert.equal(marketIndexRequestUrl(definition), 'https://indexes.nasdaqomx.com/Index/HistoryData');
});

test('东方财富校验目标名称并拒绝重复日期', () => {
  const definition = { label: '测试指数', code: 'TEST', eastmoneyMarket: 1, name: '目标指数' };
  const row = '2024-12-02,100,101,102,99,1,1,1,1,1,1';
  const payload = { rc: 0, data: { code: 'TEST', market: 1, name: '目标指数', klines: [row, row] } };
  assert.throws(() => parseEastmoneyDaily(payload, definition), /重复/);
  assert.throws(() => parseEastmoneyDaily({
    ...payload,
    data: { ...payload.data, name: '错误指数', klines: [row] },
  }, definition), /返回名称不匹配/);
});

test('未来联网窗口允许新增交易日，不错误套用固定基线末日期与末收盘', () => {
  const definition = {
    label: '未来指数', expectedRows: 2, expectedFirstDate: '2024-12-02',
    expectedLastDate: '2026-12-24', expectedLastClose: 4190.21786889134,
  };
  const futureCloses = {
    '2024-12-02': 2827.23614570156,
    '2026-12-24': 4190.21786889134,
    '2026-12-28': 4300.123456789,
  };
  assert.doesNotThrow(() => assertExpectedCoverage(futureCloses, definition, {
    begin: '2024-12-01', end: '2026-12-31',
  }));
  assert.throws(() => assertExpectedCoverage({
    '2024-12-02': 2827.23614570156,
    '2026-12-24': 1,
  }, definition, {
    begin: '2024-12-01', end: '2026-12-26',
  }), /末收盘不匹配/);
  assert.doesNotThrow(() => assertExpectedCoverage({ '2025-01-02': 100 }, definition, {
    begin: '2025-01-01', end: '2025-12-31',
  }), '自定义非基线 begin 不套固定基线');
});

test('OFFLINE_DIR 目录结构中的九份原响应可复现同一快照', () => {
  for (const definition of MARKET_INDEX_DEFINITIONS) {
    const file = new URL(`../research/index-alignment/${definition.offlineFile}`, import.meta.url);
    const payload = JSON.parse(readFileSync(file, 'utf8'));
    const closes = definition.provider === 'eastmoney'
      ? parseEastmoneyDaily(payload, definition)
      : definition.provider === 'nasdaq-giw'
        ? parseNasdaqGiwHistorical(payload, definition)
        : parseNasdaqHistorical(payload, definition);
    assertExpectedCoverage(closes, definition, {
      begin: '2024-12-01', end: '2026-12-26',
    });
    const history = MARKET_INDEX_HISTORIES.find((item) => item.key === definition.key);
    const baselineHistory = history.points.filter((point) => point.date <= '2026-12-26');
    assert.deepEqual(closes, Object.fromEntries(baselineHistory.map((point) => [point.date, point.close])), definition.key);
  }
});

test('GitHub Actions 仅在北京时间周日更新全部指数并提交快照和原响应', () => {
  const workflow = readFileSync(new URL('../.github/workflows/daily-update.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const step = workflow.match(/      - name: 周日更新全部九条指数\n[\s\S]*?(?=\n      - name:)/)?.[0];
  assert.ok(step, '缺少周日指数更新步骤');
  assert.match(step, /if \[ "\$\(TZ=Asia\/Shanghai date \+%u\)" -eq 7 \]/, '必须使用北京时间周日硬门控');
  assert.match(step, /npm run update:indices/, '周日必须执行全部九条指数更新');
  assert.doesNotMatch(step, /UPDATE_SUMMARY/, '指数更新不得依赖是否撰稿');
  const captureAt = workflow.indexOf('- name: Capture new deals');
  const indicesAt = workflow.indexOf('- name: 周日更新全部九条指数');
  const buildAt = workflow.indexOf('- name: Build gate');
  const commitAt = workflow.indexOf('- name: Commit data update');
  assert.ok(captureAt < indicesAt && indicesAt < buildAt && buildAt < commitAt, '指数更新必须位于交易更新之后、构建和提交之前');
  assert.match(workflow, /git add src\/lib\/deals\/ research\/index-alignment\/sector\//, '快照和原始响应必须同批提交');
  assert.match(workflow, /deal flow \+ summary \+ indices update/);
  assert.match(workflow, /deal flow \+ analytics \+ indices update/);
});
