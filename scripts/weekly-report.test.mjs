import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as weekly from './weekly-report.mjs';

const dataDir = fileURLToPath(new URL('../src/lib/deals/', import.meta.url));
const archive = JSON.parse(fs.readFileSync(path.join(dataDir, 'weekly-editions.json'), 'utf8'));
const edition = archive.editions[0];
const deals = fs.readdirSync(dataDir)
  .filter((file) => /^d\d+\.json$/.test(file))
  .map((file) => JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8')));
const facts = weekly.buildWeeklyFacts(deals.filter((deal) => deal.date <= edition.weekEnd), edition.asOf, { legacyRaw: true });
const byKind = Object.fromEntries(edition.articles.map((article) => [article.kind, article]));

test('12/14–12/20 参考期三篇文章全部通过现行硬校验', () => {
  assert.deepEqual(edition.articles.map((article) => article.kind), ['trade', 'exchange', 'funding']);
  assert.deepEqual(weekly.validateWeeklyEdition(edition, facts), []);
});

test('参考期固定为每篇 5 段正文、5 条声音，并按栏目固定来源数', () => {
  for (const article of edition.articles) {
    const format = weekly.WEEKLY_REFERENCE_FORMAT[article.kind];
    assert.equal(article.body.length, format.paragraphs, article.kind);
    assert.equal(article.voices.length, format.voices, article.kind);
    assert.equal(article.sources.length, format.sources, article.kind);
  }
});

for (const kind of weekly.WEEKLY_ARTICLE_KINDS) {
  test(`${kind} 少一段或多一段正文都退稿`, () => {
    const short = structuredClone(byKind[kind]);
    short.body = short.body.slice(0, 4);
    assert.ok(weekly.validateWeeklyArticle(short, facts, kind).some((error) => error.includes('5 段')));
    const long = structuredClone(byKind[kind]);
    long.body.push(long.body[0]);
    assert.ok(weekly.validateWeeklyArticle(long, facts, kind).some((error) => error.includes('5 段')));
  });

  test(`${kind} 少一条关键声音就退稿`, () => {
    const bad = structuredClone(byKind[kind]);
    bad.voices = bad.voices.slice(0, 4);
    assert.ok(weekly.validateWeeklyArticle(bad, facts, kind).some((error) => error.includes('5 条')));
  });

  test(`${kind} 来源数偏离参考期就退稿`, () => {
    const bad = structuredClone(byKind[kind]);
    bad.sources = bad.sources.slice(1);
    assert.ok(weekly.validateWeeklyArticle(bad, facts, kind).some((error) => error.includes('恰好为')));
  });
}

test('资金流向的中美来源均至少两条，coverage 顺序也与参考期一致', () => {
  const bad = structuredClone(byKind.funding);
  bad.sources = bad.sources.map((source) => ({ ...source, market: 'CN' }));
  assert.ok(weekly.validateWeeklyArticle(bad, facts, 'funding').some((error) => error.includes('两条 US')));
  bad.coverage = ['US', 'CN'];
  assert.ok(weekly.validateWeeklyArticle(bad, facts, 'funding').some((error) => error.includes('coverage')));
});

test('三类提示词均明确要求与参考期相同的固定结构', () => {
  const messages = [
    weekly.buildWeeklyReportMessages(facts)[0].content,
    weekly.buildExchangeArticleMessages(facts)[0].content,
    weekly.buildFundingArticleMessages(facts)[0].content,
  ];
  for (const prompt of messages) {
    assert.match(prompt, /恰好(?:写|记录)? ?5|恰好 5/);
  }
  assert.match(messages[0], /sources 恰好 5 条/);
  assert.match(messages[1], /sources 必须恰好 7 条/);
  assert.match(messages[2], /sources 必须恰好 8 条/);
});

test('生产工具不再导出占位文章生成器', () => {
  assert.equal('fallbackWeeklyArticle' in weekly, false);
  assert.equal('fallbackWeeklyReport' in weekly, false);
});

test('新周报包含小额与未披露融资，未披露金额不计入金额', () => {
  const sample = [
    { id: 1, co: '融资', mkt: 'US', date: '2026-12-15', round: 'A轮', theme: 'AI4AI', amt: '$100M', amtUSDm: 100, inv: [], investors: '', progress: '', links: [] },
    { id: 2, co: '未披露', mkt: 'US', date: '2026-12-16', round: 'B轮', theme: '生物科技', amt: '未披露', amtUSDm: 20, inv: [], investors: '', progress: '', links: [] },
    { id: 3, co: '小额', mkt: 'US', date: '2026-12-17', round: '种子轮', theme: 'AI4S', amt: '$5M', amtUSDm: 5, inv: [], investors: '', progress: '', links: [] },
    { id: 4, co: 'IPO', mkt: 'US', date: '2026-12-18', round: 'IPO', eventType: 'ipo', status: 'listed', theme: '生物科技', amt: '$1B', amtUSDm: 1000, inv: [], investors: '', progress: '', links: [] },
    { id: 5, co: '并购', mkt: 'US', date: '2026-12-19', round: '收购', eventType: 'ma', eventSubtype: 'company_acquisition', status: 'completed', theme: '生物科技', amt: '$300M', amtUSDm: 300, inv: [], investors: '', progress: '', links: [] },
  ];
  const current = weekly.buildWeeklyFacts(sample, '2026-12-20');
  assert.equal(current.thisWeek.count, 3);
  assert.equal(current.thisWeek.totalUSDm, 105);
  assert.equal(current.thisWeek.medianUSDm, 52.5);
  assert.equal(current.topDeal.company, '融资');
});

const makeEventDeal = (id, eventType, date, extra) => ({
  id,
  co: `公司${id}`,
  mkt: 'US',
  date,
  eventType,
  round: eventType === 'financing' ? 'A轮' : '事件',
  theme: '生物科技',
  amt: '未披露',
  inv: [],
  investors: '',
  progress: '',
  links: [{ label: `来源${id}`, url: `https://example.com/${id}` }],
  ...extra,
});

const eventDeals = [
  makeEventDeal(1, 'financing', '2026-12-15', { co: '本周融资', amt: '$20M', amtUSDm: 20 }),
  makeEventDeal(2, 'financing', '2026-12-08', { co: '上周融资', amt: '$10M', amtUSDm: 10 }),
  makeEventDeal(10, 'ipo', '2026-12-14', { co: '上市甲', status: 'listed', listingMarket: 'HK', exchange: 'HKEX', ticker: '0001.HK', amt: '$100M', amtUSDm: 100 }),
  makeEventDeal(11, 'ipo', '2026-12-15', { co: '定价乙', status: 'priced', listingMarket: 'US', exchange: 'Nasdaq', ticker: 'PRIC', amt: '$50M', amtUSDm: 50 }),
  makeEventDeal(12, 'ipo', '2026-12-16', { co: '递表丙', status: 'filed', listingMarket: 'A_SHARE', amtUSDm: 0 }),
  makeEventDeal(13, 'ipo', '2026-12-17', { co: '招股丁', status: 'offering', listingMarket: 'US', amt: '拟募资$500M', amtUSDm: 500 }),
  makeEventDeal(14, 'ipo', '2026-12-18', { co: '终止戊', status: 'terminated', listingMarket: 'US', amt: '$999M', amtUSDm: 999 }),
  makeEventDeal(15, 'ipo', '2026-12-08', { co: '上周上市', status: 'listed', listingMarket: 'US', amt: '$20M', amtUSDm: 20 }),
  makeEventDeal(20, 'ma', '2026-12-14', { co: '收购甲', eventSubtype: 'company_acquisition', status: 'announced', counterparty: '买方甲', considerationUSDm: 300, amtUSDm: 300 }),
  makeEventDeal(21, 'ma', '2026-12-15', { co: '合并乙', eventSubtype: 'merger', status: 'completed', counterparty: '买方乙', considerationUSDm: 200, upfrontUSDm: 150, nearTermUSDm: 10, milestoneUSDm: 40, potentialTotalUSDm: 200, amtUSDm: 200 }),
  makeEventDeal(22, 'ma', '2026-12-16', { co: '资产丙', eventSubtype: 'asset_acquisition', status: 'announced', counterparty: '买方丙', targetAsset: '资产A', upfrontUSDm: 20, nearTermUSDm: 5, milestoneUSDm: 100, potentialTotalUSDm: 125, amtUSDm: 25 }),
  makeEventDeal(23, 'ma', '2026-12-17', { co: '授权丁', eventSubtype: 'pipeline_license', status: 'announced', counterparty: '被授权方丁', targetAsset: '管线B', potentialTotalUSDm: 80, amtUSDm: 0 }),
  makeEventDeal(24, 'ma', '2026-12-18', { co: '终止授权戊', eventSubtype: 'option_license', status: 'terminated', counterparty: '对方戊', upfrontUSDm: 40, nearTermUSDm: 10, milestoneUSDm: 60, potentialTotalUSDm: 110, amtUSDm: 50 }),
  makeEventDeal(25, 'ma', '2026-12-08', { co: '上周收购', eventSubtype: 'company_acquisition', status: 'completed', counterparty: '买方', considerationUSDm: 100, amtUSDm: 100 }),
  makeEventDeal(26, 'ma', '2026-12-09', { co: '上周授权', eventSubtype: 'pipeline_license', status: 'completed', counterparty: '对方', upfrontUSDm: 10, milestoneUSDm: 20, potentialTotalUSDm: 30, amtUSDm: 10 }),
];
const eventFacts = weekly.buildWeeklyFacts(eventDeals, '2026-12-20');

test('IPO 与 MA facts 按周、状态、子类型和金额口径分别统计', () => {
  assert.equal(eventFacts.weekStart, '2026-12-14');
  assert.deepEqual(eventFacts.ipo.thisWeek, {
    eventCount: 5,
    processCount: 5,
    activeEventCount: 4,
    inProcessCount: 2,
    pricedListedCount: 2,
    pricedListedProceedsUSDm: 150,
    events: eventFacts.ipo.thisWeek.events,
  });
  assert.equal(eventFacts.ipo.thisWeek.events.find((event) => event.company === '招股丁').proceedsUSDm, null);
  assert.equal(eventFacts.ipo.thisWeek.events.find((event) => event.company === '上市甲').exchange, 'HKEX');
  assert.equal(eventFacts.ipo.thisWeek.events[0].sources[0].url, 'https://example.com/10');
  assert.equal(eventFacts.ipo.lastWeek.eventCount, 1);
  assert.equal(eventFacts.ipo.lastWeek.pricedListedProceedsUSDm, 20);

  const ma = eventFacts.ma.thisWeek;
  assert.equal(ma.eventCount, 5);
  assert.equal(ma.activeEventCount, 4);
  assert.equal(ma.companyAcquisitionMergerCount, 2);
  assert.equal(ma.assetBdCount, 2);
  assert.equal(ma.companyConsiderationUSDm, 500);
  assert.equal(ma.assetBdCertainPaymentUSDm, 25);
  assert.equal(ma.milestoneUSDm, 140);
  assert.equal(ma.potentialTotalUSDm, 405);
  const asset = ma.events.find((event) => event.company === '资产丙');
  assert.equal(asset.certainPaymentUSDm, 25);
  assert.equal(asset.potentialTotalUSDm, 125);
  assert.equal(asset.counterparty, '买方丙');
  assert.equal(asset.eventSubtype, 'asset_acquisition');
  assert.equal(ma.events.find((event) => event.company === '授权丁').certainPaymentUSDm, 0);
  assert.equal(ma.events.find((event) => event.company === '终止授权戊').active, false);
  assert.equal(eventFacts.ma.lastWeek.activeEventCount, 2);
  assert.equal(eventFacts.ma.lastWeek.companyConsiderationUSDm, 100);
  assert.equal(eventFacts.ma.lastWeek.assetBdCertainPaymentUSDm, 10);
  assert.equal(eventFacts.ma.lastWeek.potentialTotalUSDm, 30);
});

test('legacyRaw 保留融资旧口径，同时附带相同的结构化 IPO/MA facts', () => {
  const legacy = weekly.buildWeeklyFacts(eventDeals, '2026-12-20', { legacyRaw: true });
  assert.deepEqual(legacy.thisWeek, eventFacts.thisWeek);
  assert.deepEqual(legacy.ipo, eventFacts.ipo);
  assert.deepEqual(legacy.ma, eventFacts.ma);
});

test('三类提示词都收到完整 IPO/MA facts，并要求简洁覆盖与分口径表达', () => {
  const builders = [
    weekly.buildWeeklyReportMessages,
    weekly.buildExchangeArticleMessages,
    weekly.buildFundingArticleMessages,
  ];
  for (const build of builders) {
    const messages = build(eventFacts);
    const prompt = messages.map((message) => message.content).join('\n');
    assert.match(prompt, /IPO/);
    assert.match(prompt, /收并购/);
    assert.match(prompt, /priced\/listed/);
    assert.match(prompt, /upfrontUSDm \+ nearTermUSDm/);
    assert.match(prompt, /potentialTotalUSDm/);
    assert.match(prompt, /本周样本暂无IPO事件/);
    assert.match(prompt, /本周样本暂无收并购事件/);
    const delivered = JSON.parse(messages[1].content.match(/<facts>\n([\s\S]*?)\n<\/facts>/)[1]);
    assert.deepEqual(delivered.ipo, eventFacts.ipo);
    assert.deepEqual(delivered.ma, eventFacts.ma);
    assert.ok(messages[1].content.includes('上市甲'));
    assert.ok(messages[1].content.includes('收购甲'));
  }
});

test('新稿覆盖校验拒绝漏写 IPO 或收并购，但接受真实核心公司', () => {
  const valid = { body: ['上市甲本周完成上市。', '收购甲的收购事项已经公告。'] };
  assert.deepEqual(weekly.validateWeeklyEventCoverage(valid, eventFacts), []);
  const noIpo = { body: ['收购甲的收购事项已经公告。'] };
  assert.ok(weekly.validateWeeklyEventCoverage(noIpo, eventFacts).some((error) => error.includes('IPO')));
  const noMa = { body: ['上市甲本周完成上市。'] };
  assert.ok(weekly.validateWeeklyEventCoverage(noMa, eventFacts).some((error) => error.includes('收并购')));
  const invented = { body: ['不存在公司完成IPO和收购。'] };
  assert.equal(weekly.validateWeeklyEventCoverage(invented, eventFacts).length, 2);
});

test('无事件周允许暂无表述，潜在总额不能写成确定付款', () => {
  const emptyFacts = structuredClone(eventFacts);
  emptyFacts.ipo.thisWeek.events = [];
  emptyFacts.ma.thisWeek.events = [];
  const empty = { body: ['本周样本暂无IPO事件。本周样本暂无收并购事件。'] };
  assert.deepEqual(weekly.validateWeeklyEventCoverage(empty, emptyFacts), []);
  const omitted = weekly.validateWeeklyEventCoverage({ body: ['本周继续观察市场。'] }, emptyFacts);
  assert.ok(omitted.some((error) => error.includes('暂无IPO事件')));
  assert.ok(omitted.some((error) => error.includes('暂无收并购事件')));

  const bad = { body: ['上市甲完成上市。', '授权丁的确定首付款为0.8亿美元。'] };
  assert.ok(weekly.validateWeeklyEventCoverage(bad, eventFacts).some((error) => error.includes('潜在总额')));
  const good = { body: ['上市甲完成上市。', '授权丁的0.8亿美元为潜在总额，首付款未披露，并非确定付款。'] };
  assert.deepEqual(weekly.validateWeeklyEventCoverage(good, eventFacts), []);
});

test('历史参考期继续只走原校验，不受新稿覆盖门控影响', () => {
  assert.ok(facts.ipo.thisWeek.events.length > 0);
  assert.ok(facts.ma.thisWeek.events.length > 0);
  assert.deepEqual(weekly.validateWeeklyEdition(edition, facts), []);
  for (const kind of weekly.WEEKLY_ARTICLE_KINDS) {
    assert.deepEqual(weekly.validateWeeklyArticle(byKind[kind], facts, kind), []);
  }
});

test('daily-update 在两次新稿尝试中执行独立事件覆盖校验', () => {
  const dailyPath = fileURLToPath(new URL('./daily-update.mjs', import.meta.url));
  const source = fs.readFileSync(dailyPath, 'utf8');
  assert.match(source, /validateWeeklyEventCoverage,\s*\n\s*normalizeWeeklyArticle/);
  const start = source.indexOf('async function generateWeeklyArticle');
  const end = source.indexOf('async function generateWeeklyEdition', start);
  const generator = source.slice(start, end);
  assert.match(generator, /for \(let attempt = 1; attempt <= 2; attempt\+\+\)/);
  assert.match(generator, /\.\.\.validateWeeklyEventCoverage\(obj, facts\)/);
});
