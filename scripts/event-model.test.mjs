import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { loadAnalyticsContext } from './check-analytics.mjs';
import { parseEastmoneyDaily } from './update-market-indices.mjs';

const context = await loadAnalyticsContext();
after(async () => context.close());

const {
  DEALS,
  dealEventType,
  dealEventSubtype,
  dealValuation,
  histValuation,
} = context.universe;
const {
  certainPaymentUSDm,
  disclosedCertainPaymentUSDm,
  disclosedEventAmountUSDm,
  eventAmountUSDm,
  eventSample,
  eventSnapshot,
  ipoDeals,
  ipoSnapshot,
  maDeals,
  maSnapshot,
  roundBucket,
  statisticDeals,
  transactionWeekGlance,
} = context.stats;
const {
  DEFAULT_RESEARCH_FILTERS,
  buildDealsCsv,
  buildDealsJson,
  filterDeals,
  parseResearchFilters,
  researchSearch,
} = context.research;
const { eventAmountDisplay } = context.eventDisplay;
const { secondaryMarketUrl } = context.workbench;
const { makeTimeline } = context.rhythm;
const {
  MARKET_INDEX_HISTORIES,
  buildNormalizedIndexSeries,
  normalizedIndexDomain,
  rhythmBucketEnd,
} = context.marketIndices;

let nextId = 900000;
function makeDeal(overrides = {}) {
  return {
    id: nextId++,
    co: '示例公司',
    mkt: 'US',
    date: '2026-12-20',
    round: 'A轮',
    theme: '生物科技',
    amt: '$20M',
    amtUSDm: 20,
    inv: [],
    investors: '',
    progress: '已公告',
    links: [{ label: '公告', url: 'https://example.com/transaction' }],
    ...overrides,
  };
}

const financing = makeDeal({ co: '旧融资', round: 'A轮', amtUSDm: 20 });
const smallFinancing = makeDeal({ co: '小额融资', round: '种子轮', amt: '$5M', amtUSDm: 5 });
const filedIpo = makeDeal({
  co: '递表公司', round: 'IPO', eventType: 'ipo', eventKey: 'ipo:filed', status: 'filed',
  amt: '$500M', amtUSDm: 500, listingMarket: 'HK', exchange: 'HKEX', ticker: '0001',
});
const pricedIpo = makeDeal({
  co: '小额定价IPO', round: 'IPO', eventType: 'ipo', eventKey: 'ipo:priced', status: 'priced',
  amt: '$5M', amtUSDm: 5, listingMarket: 'US', exchange: 'NASDAQ', ticker: 'SMAL',
  offerPrice: '$10.00', listingMarketCap: '$100M',
});
const listedIpo = makeDeal({
  co: '港股上市', round: 'IPO', eventType: 'ipo', eventKey: 'ipo:listed', status: 'listed',
  amt: '$25M', amtUSDm: 25, listingMarket: 'HK', exchange: 'HKEX', ticker: '0002',
});
const terminatedIpo = makeDeal({
  co: '终止IPO', round: 'IPO', eventType: 'ipo', eventKey: 'ipo:terminated', status: 'terminated',
  amt: '$1000M', amtUSDm: 1000, listingMarket: 'US', exchange: 'NYSE',
});
const companyMa = makeDeal({
  co: '公司收购', round: '公司收购', eventType: 'ma', eventSubtype: 'company_acquisition',
  eventKey: 'ma:company', status: 'announced', amt: '$8M', amtUSDm: 8,
  considerationUSDm: 8, cashUSDm: 3, stockUSDm: 5, counterparty: '收购方',
});
const assetMa = makeDeal({
  co: '资产收购', round: '资产收购', eventType: 'ma', eventSubtype: 'asset_acquisition',
  eventKey: 'ma:asset', status: 'completed', amt: '$115M', amtUSDm: 115,
  upfrontUSDm: 10, nearTermUSDm: 5, milestoneUSDm: 100, potentialTotalUSDm: 115,
  counterparty: '资产受让方', targetAsset: '资产A', territories: ['大中华区', '美国'],
});
const pipelineBd = makeDeal({
  co: '管线BD', round: '独家许可', eventType: 'ma', eventSubtype: 'pipeline_license',
  eventKey: 'ma:pipeline', status: 'announced', amt: '$202M', amtUSDm: 202,
  upfrontUSDm: 2, milestoneUSDm: 200, potentialTotalUSDm: 202,
  counterparty: '被授权方', targetAsset: '管线B', royalties: '中个位数分成', territories: ['全球'],
});
const undisclosedBd = makeDeal({
  co: '未披露BD', round: '选择权许可', eventType: 'ma', eventSubtype: 'option_license',
  eventKey: 'ma:option', status: 'announced', amt: '未披露', amtUSDm: 0,
  milestoneUSDm: 300, potentialTotalUSDm: 300, counterparty: '选择权方',
});
const terminatedMa = makeDeal({
  co: '终止并购', round: '公司收购', eventType: 'ma', eventSubtype: 'company_acquisition',
  eventKey: 'ma:terminated', status: 'terminated', amt: '$1000M', amtUSDm: 1000,
  considerationUSDm: 1000, potentialTotalUSDm: 1000, counterparty: '终止买方',
});

const events = [
  financing, smallFinancing, filedIpo, pricedIpo, listedIpo, terminatedIpo,
  companyMa, assetMa, pipelineBd, undisclosedBd, terminatedMa,
];

test('旧记录显式缺省为 equity financing，融资统计不设最低金额门槛', () => {
  assert.equal(dealEventType(financing), 'financing');
  assert.equal(dealEventSubtype(financing), 'equity');
  assert.deepEqual(statisticDeals(events).map((deal) => deal.co), ['旧融资', '小额融资']);
  const undisclosedFinancing = makeDeal({ co: '未披露融资', amt: '未披露', amtUSDm: 0 });
  assert.deepEqual(statisticDeals([undisclosedFinancing]).map((deal) => deal.co), ['未披露融资']);
  assert.deepEqual(statisticDeals([{ ...smallFinancing, mkt: 'EU' }]), [], '其他市场仍不进入融资统计主样本');
  assert.equal(roundBucket(pricedIpo), 'IPO');
  assert.equal(roundBucket({ round: 'IPO' }), '待确认', '不再仅凭 round 正则识别 IPO');
});

test('非融资事件与历史事件均不按金额 ×10 推估值', () => {
  assert.equal(dealValuation(financing).estimated, true);
  assert.match(dealValuation(financing).short, /\$200M/);
  for (const deal of [pricedIpo, companyMa, pipelineBd]) {
    const valuation = dealValuation(deal);
    assert.equal(valuation.estimated, false);
    assert.equal(valuation.short, '不适用');
    assert.doesNotMatch(valuation.text, /10%/);
  }
  assert.equal(histValuation({ date: '2026-01', round: 'A轮', amt: '$20M', amtUSDm: 20, investors: '' }).estimated, true);
  const historicalMa = histValuation({
    date: '2026-01', round: '资产收购', eventType: 'ma', amt: '$20M', amtUSDm: 20, investors: '',
  });
  assert.equal(historicalMa.estimated, false);
  assert.equal(historicalMa.unavailable, true);
  assert.doesNotMatch(historicalMa.text, /\$200M/);
});

test('通用事件分样和 IPO 快照只将 priced/listed 纳入正式样本且无 $10M 门槛', () => {
  assert.equal(ipoDeals(events).length, 4);
  assert.deepEqual(eventSample(events, { eventType: 'ipo', statuses: ['priced'] }).map((deal) => deal.co), ['小额定价IPO']);
  const pricedSnapshot = eventSnapshot('ipo', events, ['priced']);
  assert.equal(pricedSnapshot.sourceCount, 4);
  assert.equal(pricedSnapshot.statisticCount, 1);
  assert.equal(pricedSnapshot.totalUSDm, 5);

  const snapshot = ipoSnapshot(events);
  assert.equal(snapshot.sourceCount, 4);
  assert.equal(snapshot.statisticCount, 2);
  assert.equal(snapshot.totalUSDm, 30);
  assert.equal(snapshot.inProgressCount, 1);
  assert.equal(snapshot.terminatedCount, 1);
  assert.deepEqual(snapshot.listingMarkets.map((bucket) => [bucket.key, bucket.count, bucket.usdM]), [
    ['HK', 1, 25], ['US', 1, 5],
  ]);
  assert.equal(snapshot.statusFunnel.find((bucket) => bucket.key === 'filed').usdM, 0);
  assert.equal(snapshot.statusFunnel.find((bucket) => bucket.key === 'terminated').usdM, 0);
});

test('MA 快照无 $10M 门槛，公司不重复加现金股票，BD 仅计确定付款', () => {
  assert.equal(maDeals(events).length, 5);
  assert.equal(certainPaymentUSDm(companyMa), 8);
  assert.equal(certainPaymentUSDm(assetMa), 15);
  assert.equal(eventAmountUSDm(assetMa), 15);
  assert.equal(certainPaymentUSDm(pipelineBd), 2);
  assert.equal(eventAmountDisplay(assetMa).text, '$15M');
  assert.equal(eventAmountDisplay(assetMa).usdM, 15);
  assert.equal(eventAmountDisplay(undisclosedBd).text, '未披露');
  assert.equal(eventAmountDisplay(undisclosedBd).usdM, null);
  assert.equal(disclosedCertainPaymentUSDm(undisclosedBd), null);
  assert.equal(disclosedEventAmountUSDm(undisclosedBd), null);

  const snapshot = maSnapshot(events);
  assert.equal(snapshot.sourceCount, 5);
  assert.equal(snapshot.statisticCount, 4);
  assert.equal(snapshot.terminatedCount, 1);
  assert.equal(snapshot.totalUSDm, 25);
  assert.equal(snapshot.certainPaymentUSDm, 25);
  assert.equal(snapshot.companyConsiderationUSDm, 8);
  assert.equal(snapshot.assetCertainPaymentUSDm, 17);
  assert.equal(snapshot.upfrontUSDm, 12);
  assert.equal(snapshot.nearTermUSDm, 5);
  assert.equal(snapshot.milestoneUSDm, 600);
  assert.equal(snapshot.potentialTotalUSDm, 617);
  assert.equal(snapshot.subtypes.find((bucket) => bucket.key === 'company_acquisition').count, 1);
});

test('research URL 事件筛选可往返，公司市场筛选不把港股并入 CN', () => {
  const filters = {
    ...DEFAULT_RESEARCH_FILTERS,
    eventType: 'ipo', status: 'listed', eventSubtype: 'all', listingMarket: 'HK',
  };
  const search = researchSearch(filters);
  assert.match(search, /eventType=ipo/);
  assert.match(search, /status=listed/);
  assert.match(search, /listingMarket=HK/);
  const parsed = parseResearchFilters(search);
  assert.equal(parsed.eventType, 'ipo');
  assert.equal(parsed.status, 'listed');
  assert.equal(parsed.listingMarket, 'HK');
  assert.deepEqual(filterDeals(events, filters).map((deal) => deal.co), ['港股上市']);

  const cnOnly = filterDeals([listedIpo, pricedIpo], { ...DEFAULT_RESEARCH_FILTERS, mkt: 'CN' });
  assert.deepEqual(cnOnly, [], 'US 公司市场的港股 IPO 不得因 HK 被当成 CN');
  const hkOnly = filterDeals([listedIpo, pricedIpo], { ...DEFAULT_RESEARCH_FILTERS, listingMarket: 'HK' });
  assert.deepEqual(hkOnly.map((deal) => deal.co), ['港股上市']);
  assert.deepEqual(filterDeals(events, { ...DEFAULT_RESEARCH_FILTERS, eventSubtype: 'equity' }).map((deal) => deal.co), ['旧融资', '小额融资']);
});

test('research 金额排序使用 BD 确定付款而非潜在总额', () => {
  const highPotential = { ...pipelineBd, id: 910001, co: '高潜在低首付', upfrontUSDm: 1, potentialTotalUSDm: 1000 };
  const highCertain = { ...assetMa, id: 910002, co: '高确定付款', upfrontUSDm: 30, nearTermUSDm: 0, potentialTotalUSDm: 40 };
  const rows = filterDeals([highPotential, highCertain], {
    ...DEFAULT_RESEARCH_FILTERS, eventType: 'ma', sort: 'amount-desc',
  });
  assert.deepEqual(rows.map((deal) => deal.co), ['高确定付款', '高潜在低首付']);
});

test('research 提供小于 $10M 筛选并可恢复 URL，未披露不进入金额带', () => {
  const filters = { ...DEFAULT_RESEARCH_FILTERS, eventType: 'financing', amount: '0-10' };
  assert.deepEqual(filterDeals(events, filters).map((deal) => deal.co), ['小额融资']);
  const search = researchSearch(filters);
  assert.match(search, /amount=0-10/);
  assert.equal(parseResearchFilters(search).amount, '0-10');
  const undisclosedFinancing = makeDeal({ co: '未披露融资', amt: '未披露', amtUSDm: 0 });
  assert.deepEqual(filterDeals([undisclosedFinancing], filters), []);
});

test('CSV/JSON 保留旧列并追加完整事件、进程、交易方与权益金额字段', () => {
  const payload = JSON.parse(buildDealsJson([assetMa, pricedIpo, undisclosedBd], DEFAULT_RESEARCH_FILTERS, '2026-12-25'));
  const assetRow = payload.deals[0];
  assert.equal(assetRow.eventType, 'ma');
  assert.equal(assetRow.eventSubtype, 'asset_acquisition');
  assert.equal(assetRow.eventKey, 'ma:asset');
  assert.equal(assetRow.status, 'completed');
  assert.equal(assetRow.counterparty, '资产受让方');
  assert.equal(assetRow.targetAsset, '资产A');
  assert.equal(assetRow.eventAmountUSDm, 15);
  assert.equal(assetRow.certainPaymentUSDm, 15);
  assert.equal(assetRow.upfrontUSDm, 10);
  assert.equal(assetRow.nearTermUSDm, 5);
  assert.equal(assetRow.milestoneUSDm, 100);
  assert.equal(assetRow.potentialTotalUSDm, 115);
  assert.deepEqual(assetRow.territories, ['大中华区', '美国']);

  const ipoRow = payload.deals[1];
  assert.equal(ipoRow.listingMarket, 'US');
  assert.equal(ipoRow.exchange, 'NASDAQ');
  assert.equal(ipoRow.ticker, 'SMAL');
  assert.equal(ipoRow.offerPrice, '$10.00');
  assert.equal(ipoRow.listingMarketCap, '$100M');
  assert.equal(payload.deals[2].eventAmountUSDm, null);
  assert.equal(payload.deals[2].certainPaymentUSDm, null);

  const csv = buildDealsCsv([assetMa], DEFAULT_RESEARCH_FILTERS, '2026-12-25');
  const header = csv.replace(/^\uFEFF/, '').split('\r\n')[0].split(',');
  assert.deepEqual(header.slice(0, 16), [
    'id', 'date', 'company', 'market', 'roundRaw', 'roundBucket', 'theme', 'direction',
    'amountRaw', 'amountStatus', 'amountUSDm', 'valuation', 'investors', 'progress', 'sourceURLs', 'site',
  ]);
  for (const field of [
    'eventType', 'eventSubtype', 'eventKey', 'status', 'listingMarket', 'exchange', 'ticker',
    'counterparty', 'targetAsset', 'certainPaymentUSDm', 'milestoneUSDm', 'potentialTotalUSDm', 'territories',
  ]) assert.ok(header.includes(field), field);
  assert.match(csv, /asset_acquisition/);
  assert.match(csv, /资产受让方/);
  assert.match(csv, /"大中华区\n美国"/);
});

test('SUMMARY 类型切换共用自然周且融资、IPO、并购金额不混算', () => {
  const currentFinancing = makeDeal({ co: '本周融资', date: '2026-12-22', amtUSDm: 20 });
  const currentFiled = { ...filedIpo, co: '本周递表', date: '2026-12-22' };
  const currentPriced = { ...listedIpo, co: '本周上市', date: '2026-12-23', amtUSDm: 25 };
  const previousPriced = { ...pricedIpo, co: '上周上市', date: '2026-12-18', amtUSDm: 10 };
  const currentCompany = { ...companyMa, co: '本周公司并购', date: '2026-12-22', considerationUSDm: 8 };
  const currentAsset = { ...assetMa, co: '本周资产交易', date: '2026-12-23' };
  const currentTerminated = { ...terminatedMa, co: '本周终止并购', date: '2026-12-23' };
  const rows = [currentFinancing, currentFiled, currentPriced, previousPriced, currentCompany, currentAsset, currentTerminated];

  const ipo = transactionWeekGlance(rows, 'ipo');
  assert.equal(ipo.count, 2);
  assert.equal(ipo.usdM, 25);
  assert.equal(ipo.prevUsdM, 10);
  assert.equal(ipo.inProgressCount, 1);
  assert.equal(ipo.topDeal.co, '本周上市');

  const ma = transactionWeekGlance(rows, 'ma');
  assert.equal(ma.count, 3, '终止事件保留在本周事件笔数');
  assert.equal(ma.companyMaUsdM, 8);
  assert.equal(ma.assetMaUsdM, 15, '资产/BD只计确定付款，不计里程碑和终止交易');
  assert.equal(ma.topDeal.co, '本周资产交易');

  const overview = transactionWeekGlance(rows, 'all');
  assert.equal(overview.count, 6);
  assert.equal(overview.usdM, 20);
  assert.equal(overview.ipoUsdM, 25);
  assert.equal(overview.companyMaUsdM, 8);
  assert.equal(overview.assetMaUsdM, 15);
  assert.equal(overview.topDeal, null);
});

test('IPO 二级市场链接在已上市及已定价美股开放，并按市场生成代码', () => {
  assert.equal(secondaryMarketUrl(filedIpo), null);
  assert.equal(secondaryMarketUrl(pricedIpo), 'https://www.coinglass.com/zh/stocks/SMAL');
  assert.equal(secondaryMarketUrl({ ...pricedIpo, listingMarket: 'HK' }), null);
  assert.equal(secondaryMarketUrl(listedIpo), 'https://quote.eastmoney.com/hk/00002.html');
  assert.equal(
    secondaryMarketUrl({ ...listedIpo, listingMarket: 'US', ticker: 'MTSR' }),
    'https://stockanalysis.com/stocks/mtsr/',
  );
  assert.equal(
    secondaryMarketUrl({ ...listedIpo, listingMarket: 'A_SHARE', ticker: '600000' }),
    'https://quote.eastmoney.com/sh600000.html',
  );
  assert.equal(
    secondaryMarketUrl({ ...listedIpo, listingMarket: 'A_SHARE', ticker: '000001' }),
    'https://quote.eastmoney.com/sz000001.html',
  );
  assert.equal(
    secondaryMarketUrl({ ...listedIpo, listingMarket: 'A_SHARE', ticker: '920001.BJ' }),
    'https://quote.eastmoney.com/bj920001.html',
  );
  for (const deal of [listedIpo, { ...listedIpo, listingMarket: 'US', ticker: 'MTSR' }]) {
    assert.doesNotMatch(secondaryMarketUrl(deal), /finance\.yahoo\.com/);
  }
  const eligibleUsDeals = DEALS.filter((deal) => dealEventType(deal) === 'ipo' && deal.listingMarket === 'US' && deal.ticker && (deal.status === 'listed' || deal.status === 'priced'));
  assert(eligibleUsDeals.length > 1, '必须覆盖多个真实美股 IPO，而非只检查 ANT');
  for (const deal of eligibleUsDeals) {
    const ticker = deal.ticker.trim().toUpperCase();
    const expected = ticker === 'MTSR' ? 'https://stockanalysis.com/stocks/mtsr/' : `https://www.coinglass.com/zh/stocks/${ticker}`;
    assert.equal(secondaryMarketUrl(deal), expected, `${deal.co} 必须直达自己的个股页，退市项目使用历史行情页`);
  }
});

test('三类交易节奏均支持中美筛选，跨境项目双侧计入且全部视图不重复', () => {
  for (const view of ['financing', 'ipo', 'ma']) {
    const source = view === 'financing' ? financing : view === 'ipo' ? listedIpo : companyMa;
    const rows = ['CN', 'US', 'CN/US'].map((mkt, index) => ({ ...source, id: 920000 + index, mkt }));
    const count = (market) => makeTimeline(rows, view, 'all', 'quarter', market).buckets.reduce((sum, bucket) => sum + bucket.count, 0);
    assert.equal(count('全部'), 3, `${view} 全部市场不得重复`);
    assert.equal(count('CN'), 2, `${view} 中国包含 CN/US 跨境项目`);
    assert.equal(count('US'), 2, `${view} 美国包含 CN/US 跨境项目`);
  }
});

test('三类交易节奏均支持一级板块筛选，并与市场条件按 AND 组合', () => {
  for (const view of ['financing', 'ipo', 'ma']) {
    const source = view === 'financing' ? financing : view === 'ipo' ? listedIpo : companyMa;
    const rows = [
      { ...source, id: 921000, mkt: 'CN', theme: 'AI4S', dir: '泛科学智能' },
      { ...source, id: 921001, mkt: 'US', theme: 'AI4S', dir: 'AI制药' },
      { ...source, id: 921002, mkt: 'CN/US', theme: 'Physical AI', dir: 'robot-use-agent' },
      { ...source, id: 921003, mkt: 'US', theme: '大健康' },
    ];
    const count = (market, sector) => makeTimeline(rows, view, 'all', 'month', market, sector)
      .buckets.reduce((sum, bucket) => sum + bucket.count, 0);
    assert.equal(count('全部', 'AI4S'), 2, `${view} AI4S 应包含不同细分方向`);
    assert.equal(count('CN', 'AI4S'), 1, `${view} 板块与市场必须同时满足`);
    assert.equal(count('US', 'AI4S'), 1, `${view} 美国 AI4S 只保留对应记录`);
    assert.equal(count('CN', 'Physical AI'), 1, `${view} RUA 归入 Physical AI，不单独列板块`);
    assert.equal(count('US', 'Physical AI'), 1, `${view} 跨境 Physical AI 同时计入美国`);
    assert.equal(count('全部', 'Physical AI'), 1, `${view} 全部市场的跨境项目不得重复`);
    assert.equal(count('全部', '脑机接口'), 0, `${view} 空板块保留零值结果`);
    assert.equal(count('全部', '全部板块'), 4, `${view} 全部板块不过滤事件`);
  }
});

test('东方财富真实指数按各自交易日对齐周/月桶，NDX 不伪造圣诞收盘', () => {
  const defaultIndices = MARKET_INDEX_HISTORIES.filter((history) => ['star', 'ndx'].includes(history.key));
  const week = buildNormalizedIndexSeries([{ key: '2026-12-21' }], 'week', defaultIndices, '2026-12-26');
  assert.equal(week[0].baselineDate, '2026-12-25');
  assert.equal(week[0].baselineClose, 1418.59);
  assert.equal(week[1].baselineDate, '2026-12-24');
  assert.equal(week[1].baselineClose, 25187.15);
  assert.deepEqual(week.map((series) => series.points[0].value), [1, 1]);

  const month = buildNormalizedIndexSeries([{ key: '2025-01-01' }], 'month', defaultIndices, '2026-12-26');
  assert.equal(month[0].baselineDate, '2025-01-27');
  assert.equal(month[0].baselineClose, 1101.8);
  assert.equal(month[1].baselineDate, '2025-01-31');
  assert.equal(month[1].baselineClose, 19627.44);
});

test('指数起点随可见区间重置，整桶休市留空且不借用更早收盘', () => {
  const history = {
    key: 'sample', label: '示例指数', code: 'TEST', market: 'CN', provider: '东方财富', secid: '1.TEST', sourceUrl: 'https://quote.eastmoney.com/test',
    points: [
      { date: '2025-01-31', close: 100 },
      { date: '2025-02-28', close: 110 },
      { date: '2025-04-30', close: 99 },
    ],
  };
  const buckets = [{ key: '2025-01-01' }, { key: '2025-02-01' }, { key: '2025-03-01' }, { key: '2025-04-01' }];
  const [series] = buildNormalizedIndexSeries(buckets, 'month', [history], '2025-04-30');
  assert.deepEqual(series.points.map((point) => point?.value ?? null), [1, 1.1, null, 0.99]);
  const [rebased] = buildNormalizedIndexSeries(buckets.slice(1), 'month', [history], '2025-04-30');
  assert.deepEqual(rebased.points.map((point) => point?.value ?? null), [1, null, 0.9]);
  assert.deepEqual(normalizedIndexDomain([series]), { min: 0.9, max: 1.2 });
});

test('指数时间桶右边界使用自然周/月/季并受数据截止日约束', () => {
  assert.equal(rhythmBucketEnd('2026-12-21', 'week', '2026-12-26'), '2026-12-26');
  assert.equal(rhythmBucketEnd('2026-12-21', 'week', '2026-12-23'), '2026-12-23');
  assert.equal(rhythmBucketEnd('2025-01-01', 'month', '2026-12-26'), '2025-01-31');
  assert.equal(rhythmBucketEnd('2025-10-01', 'quarter', '2026-12-26'), '2025-12-31');
});

test('东方财富日 K 解析严格取 f51 日期与 f53 收盘', () => {
  const definition = { label: '科创综指', code: '000680', eastmoneyMarket: 1 };
  const payload = {
    rc: 0,
    data: {
      code: '000680', market: 1,
      klines: [
        '2026-12-24,1460.00,1459.62,1470.00,1450.00,1,2,1.00,0.10,1.00,1.00',
        '2026-12-25,1449.66,1418.59,1464.38,1408.71,1,2,3.81,-2.81,-41.03,1.66',
      ],
    },
  };
  assert.deepEqual(parseEastmoneyDaily(payload, definition), {
    '2026-12-24': 1459.62,
    '2026-12-25': 1418.59,
  });
  assert.throws(() => parseEastmoneyDaily({
    ...payload,
    data: { ...payload.data, klines: [payload.data.klines[0], payload.data.klines[0]] },
  }, definition), /日期未严格递增/);
});
