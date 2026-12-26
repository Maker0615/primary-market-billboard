import test from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  companyKeys,
  collectDuplicateDeals,
  findDuplicateDeal,
  isDuplicateDeal,
  valuationUSDm,
  defaultCaptureFrom,
  nextDataAsOf,
  assertDailyMarketCoverage,
  assertDailyTrackCoverage,
  isSundayInShanghai,
  shouldWriteWeeklyArticles,
  validateWeeklyResearch,
  validateDeal,
  validateCorrectedEvent,
  findExistingEvent,
} from './daily-update.mjs';
import { commitAtomicFiles } from './atomic-data-commit.mjs';

const base = {
  co: 'Example AI',
  mkt: 'US',
  date: '2026-12-16',
  round: 'C轮',
  theme: 'AI4AI',
  amt: '$100M',
  amtUSDm: 100,
  inv: ['Alpha Capital'],
  investors: 'Alpha Capital 领投',
  progress: '测试交易',
  links: [{ label: '来源', url: 'https://example.com/funding' }],
  hist: [],
};

test('公司名中英文括注可互相匹配', () => {
  const keys = companyKeys('生鹜医药（Biowings Therapeutics）');
  assert.ok(companyKeys('Biowings Therapeutics').some((key) => keys.includes(key)));
});

test('公司名地理括注不会让同城不同公司误判重复', () => {
  const left = new Set(companyKeys('丹诺医药（苏州）股份有限公司'));
  assert.equal(companyKeys('天辰生物医药（苏州）股份有限公司').some((key) => left.has(key)), false);
});

test('估值可按币种与中文数量级统一比较', () => {
  assert.equal(valuationUSDm('$206亿'), 20600);
  assert.equal(valuationUSDm('$20.6B'), 20600);
  assert.equal(valuationUSDm('¥48亿'), 4800 / 7.2);
});

test('保留原有同公司同轮次 45 天查重', () => {
  const candidate = { ...base, date: '2026-12-24' };
  assert.equal(isDuplicateDeal([base], candidate), true);
});

test('历史非标准轮次标签也参与全库查重', () => {
  const existing = { ...base, round: '战略融资' };
  const candidate = { ...base, round: '战略 融资', date: '2026-12-20' };
  assert.equal(isDuplicateDeal([existing], candidate), true);
});

test('Pre-B 与 Pre-B+ 是不同真实轮次，不因去掉加号而误判', () => {
  const existing = { ...base, round: 'Pre-B轮', amt: '近3亿元', amtUSDm: 41.7 };
  const candidate = { ...base, round: 'Pre-B+轮', amt: '近2亿元', amtUSDm: 27.8 };
  assert.equal(isDuplicateDeal([existing], candidate), false);
});

test('Physical Intelligence 的 C/D 轮冲突会被识别为同一交易', () => {
  const d788 = JSON.parse(readFileSync(new URL('../src/lib/deals/d788.json', import.meta.url), 'utf8'));
  const d806 = {
    ...d788,
    id: 806,
    eventKey: undefined,
    round: 'C轮',
    val: '$206亿（投后）',
    links: [{ label: 'TechWatch', url: 'https://techwatch.info/articles/physical-intelligence-round' }],
  };
  const hit = findDuplicateDeal([d788], d806);
  assert.ok(hit);
  assert.equal(hit.existing.id, 788);
  assert.match(hit.reason, /同日、同金额/);
  const all = collectDuplicateDeals([d788, d806]);
  assert.equal(all.length, 1);
  assert.equal(all[0].later.id, 806);
});

test('不同轮次可凭同金额和等值估值识别同日重复', () => {
  const existing = { ...base, round: 'D轮', val: '$1B', inv: [], links: [] };
  const candidate = { ...base, val: '$10亿', inv: [], links: [] };
  assert.equal(isDuplicateDeal([existing], candidate), true);
});

test('不同轮次可凭同金额和相同来源识别近日期重复', () => {
  const existing = { ...base, round: 'D轮', date: '2026-12-14', inv: [] };
  const candidate = { ...base, inv: [], links: [{ label: '来源', url: 'https://example.com/funding#top' }] };
  assert.equal(isDuplicateDeal([existing], candidate), true);
});

test('仅同公司同日同金额但无其他证据时不误并不同轮次', () => {
  const existing = { ...base, round: 'D轮', inv: ['Beta Capital'], links: [{ label: '来源', url: 'https://other.example.com/round' }] };
  const candidate = { ...base, inv: ['Gamma Capital'] };
  assert.equal(isDuplicateDeal([existing], candidate), false);
});

test('不同公司即使金额日期投资方相同也不判重', () => {
  const candidate = { ...base, co: 'Another AI' };
  assert.equal(isDuplicateDeal([base], candidate), false);
});

test('跨轮次没有金额证据时不自动合并', () => {
  const existing = { ...base, round: 'D轮', val: '$1B' };
  const candidate = { ...base, amt: '$120M', amtUSDm: 120, val: '$1B' };
  assert.equal(isDuplicateDeal([existing], candidate), false);
});

test('同轮融资被错置到另一年也能凭月日、金额、轮次组合和投资方识别', () => {
  const existing = {
    ...base,
    date: '2025-12-08',
    round: 'A1+轮、A2轮（同步完成）',
    amt: '10亿元',
    amtUSDm: 138.9,
    inv: ['黄浦江资本'],
  };
  const candidate = {
    ...base,
    date: '2026-12-08',
    round: 'A1+/A2轮',
    amt: '10亿元',
    amtUSDm: 139,
    inv: ['黄浦江资本', '华控基金'],
  };
  const hit = findDuplicateDeal([existing], candidate);
  assert.ok(hit);
  assert.match(hit.reason, /年份可能错置/);
});

test('日常检索从上次 asOf 的次日续扫，同日补跑仍覆盖当天', () => {
  assert.equal(defaultCaptureFrom('2026-12-20', '2026-12-24'), '2026-12-21');
  assert.equal(defaultCaptureFrom('2026-12-24', '2026-12-24'), '2026-12-24');
  assert.equal(defaultCaptureFrom('', '2026-12-24'), '2026-12-18');
});

test('补扫旧窗口不倒退 asOf，正常续扫推进到窗口结束日', () => {
  assert.equal(nextDataAsOf('2026-12-23', '2026-12-24'), '2026-12-24');
  assert.equal(nextDataAsOf('2026-12-24', '2026-12-22'), '2026-12-24');
});

test('窗口内每天的中国和美国检索可分别识别', () => {
  const coverage = assertDailyMarketCoverage([
    '中国 2026年12月23日 融资 生物医药 机器人',
    'US December 23 2026 funding biotech robotics',
    '中国 2026年12月24日 创投日报 科创板日报',
    'United States Dec 24 2026 funding AI Series A',
  ], '2026-12-23', '2026-12-24');
  assert.deepEqual(coverage, { days: 2, queries: 4 });
});

test('任何一天缺中国或美国检索都会中止更新', () => {
  assert.throws(() => assertDailyMarketCoverage([
    '中国 2026年12月23日 融资 生物医药',
    'US December 23 2026 funding biotech',
    '中国 2026年12月24日 融资 生物医药',
  ], '2026-12-23', '2026-12-24'), /2026-12-24 缺美国检索/);
});

function threeTrackQueries(date, englishDate) {
  return [
    { track: 'financing', query: `[financing] 中国 ${date} 股权融资 生物医药` },
    { track: 'financing', query: `[financing] US ${englishDate} funding biotech` },
    { track: 'ma', query: `[ma] 中国 ${date} 并购 收购 许可` },
    { track: 'ma', query: `[ma] US ${englishDate} acquisition licensing` },
    { track: 'ipo', query: `[ipo] 中国 ${date} A股 上交所 IPO` },
    { track: 'ipo', query: `[ipo] US ${englishDate} IPO Nasdaq NYSE` },
    { track: 'ipo', query: `[ipo] Hong Kong ${englishDate} HKEX 港股 IPO` },
  ];
}

test('三轨覆盖逐日逐格验收，并额外覆盖 IPO A股港股美股', () => {
  const coverage = assertDailyTrackCoverage([
    ...threeTrackQueries('2026年12月23日', 'December 23 2026'),
    ...threeTrackQueries('2026年12月24日', 'December 24 2026'),
  ], '2026-12-23', '2026-12-24');
  assert.deepEqual(coverage, { days: 2, cells: 12, queries: 14 });
});

test('三轨每一天每一个 CN/US 格子缺失都会停止', () => {
  const complete = threeTrackQueries('2026年12月23日', 'December 23 2026');
  for (const index of [0, 1, 2, 3, 4, 5]) {
    const queries = complete.filter((_, i) => i !== index);
    assert.throws(
      () => assertDailyTrackCoverage(queries, '2026-12-23', '2026-12-23'),
      /三轨逐日检索覆盖不完整/,
      `删除第 ${index} 条查询必须失败`,
    );
  }
  assert.throws(
    () => assertDailyTrackCoverage(complete.slice(0, 6), '2026-12-23', '2026-12-23'),
    /ipo 缺 HK 上市市场检索/,
  );
});

test('一条同时含中美市场词的查询不能冒充两次独立检索', () => {
  const queries = threeTrackQueries('2026年12月23日', 'December 23 2026');
  queries[0] = { track: 'financing', query: '[financing] 中国 US 2026年12月23日 funding' };
  queries.splice(1, 1);
  assert.throws(
    () => assertDailyTrackCoverage(queries, '2026-12-23', '2026-12-23'),
    /financing 中国与美国必须是两次独立检索/,
  );
});

test('查询前缀与显式轨道冲突不能冒充检索覆盖', () => {
  const queries = threeTrackQueries('2026年12月23日', 'December 23 2026');
  queries[0].track = 'ipo';
  assert.throws(() => assertDailyTrackCoverage(queries, '2026-12-23', '2026-12-23'), /financing/);
});

const validFinancing = {
  ...base,
  eventType: 'financing',
  eventSubtype: 'equity',
  eventKey: 'example-ai-c-2026-12-16',
};
const validationWindow = ['2026-12-01', '2026-12-31'];

test('新记录必须显式 eventType，融资不设最低金额门槛但校验披露金额', () => {
  assert.equal(validateDeal(validFinancing, ...validationWindow), true);
  assert.equal(validateDeal({ ...base }, ...validationWindow), false);
  assert.equal(validateDeal({ ...validFinancing, amt: '$9.99M', amtUSDm: 9.99 }, ...validationWindow), true);
  assert.equal(validateDeal({ ...validFinancing, amt: '$10M', amtUSDm: 10 }, ...validationWindow), true);
  const undisclosedFinancing = { ...validFinancing, amt: '未披露', amtUSDm: undefined };
  assert.equal(validateDeal(undisclosedFinancing, ...validationWindow), true);
  assert.equal(undisclosedFinancing.amtUSDm, 0, '未披露融资金额入库时必须规范化为数值 0');
  assert.equal(validateDeal({ ...validFinancing, amt: '未披露', amtUSDm: 0 }, ...validationWindow), true);
  assert.equal(validateDeal({ ...validFinancing, amt: '未披露', amtUSDm: 20 }, ...validationWindow), false, '未披露文字不得携带正金额旁路入库');
  assert.equal(validateDeal({ ...validFinancing, amt: '$0', amtUSDm: 0 }, ...validationWindow), false);
  assert.equal(validateDeal({ ...validFinancing, amt: '未披露', amtUSDm: -1 }, ...validationWindow), false);
});

test('IPO 与收并购新增同样必须显式提供历史融资数组', () => {
  const ipo = { ...validFinancing, eventType: 'ipo', eventSubtype: undefined, round: '招股', status: 'offering', listingMarket: 'US' };
  assert.equal(validateDeal({ ...ipo, hist: undefined }, ...validationWindow), false);
  assert.equal(validateDeal({ ...ipo, hist: [] }, ...validationWindow), true);
  const ma = { ...validFinancing, eventType: 'ma', eventSubtype: 'company_acquisition', round: '公司收购', status: 'announced', counterparty: 'Buyer' };
  assert.equal(validateDeal({ ...ma, hist: undefined }, ...validationWindow), false);
});

test('IPO 不套融资门槛，且港股必须有独立 listingMarket', () => {
  const ipo = {
    ...validFinancing,
    eventType: 'ipo',
    eventSubtype: undefined,
    round: '招股',
    status: 'offering',
    listingMarket: 'HK',
    amt: '$1M',
    amtUSDm: 1,
    val: undefined,
  };
  assert.equal(validateDeal(ipo, ...validationWindow), true);
  assert.equal(validateDeal({ ...ipo, listingMarket: undefined }, ...validationWindow), false);
  assert.equal(validateDeal({ ...ipo, listingMarket: 'CN' }, ...validationWindow), false);
  assert.equal(validateDeal({ ...ipo, listingMarket: 'A_SHARE' }, ...validationWindow), true);
  assert.equal(validateDeal({ ...ipo, listingMarket: 'US' }, ...validationWindow), true);
  assert.equal(validateDeal({ ...ipo, status: 'completed' }, ...validationWindow), false);
});

test('公司并购不套融资门槛，主金额与公告总对价一致', () => {
  const acquisition = {
    ...validFinancing,
    eventType: 'ma',
    eventSubtype: 'company_acquisition',
    round: '公司收购',
    status: 'announced',
    counterparty: 'Buyer Inc.',
    considerationUSDm: 2,
    amt: '$2M',
    amtUSDm: 2,
    val: undefined,
  };
  assert.equal(validateDeal(acquisition, ...validationWindow), true);
  assert.equal(validateDeal({ ...acquisition, amtUSDm: 3 }, ...validationWindow), false);
  assert.equal(validateDeal({ ...acquisition, status: 'filed' }, ...validationWindow), false);
  const listed = {
    ...validFinancing, eventType: 'ipo', eventSubtype: undefined, round: '上市', status: 'listed',
    listingMarket: 'US', exchange: 'Nasdaq', ticker: 'TEST', offerPrice: '$10', amtUSDm: 100,
  };
  assert.equal(validateCorrectedEvent(listed), true);
  assert.equal(validateCorrectedEvent({ ...listed, ticker: undefined }), false);
  const sameName = [{ ...listed, id: 1, co: 'Same' }, { ...acquisition, id: 2, co: 'Same', eventKey: 'ma:same' }];
  assert.equal(findExistingEvent(sameName, { co: 'Same' }), null);
  assert.equal(findExistingEvent(sameName, { eventKey: 'ma:same' })?.id, 2);
  assert.equal(findExistingEvent(sameName, { id: 1 })?.co, 'Same');
});

test('BD 主金额仅含 upfront 与近期确定付款，严禁潜在总额冒充', () => {
  const bd = {
    ...validFinancing,
    eventType: 'ma',
    eventSubtype: 'pipeline_license',
    round: '独家许可',
    status: 'announced',
    counterparty: 'Licensee Inc.',
    targetAsset: 'Asset X',
    upfrontUSDm: 20,
    nearTermUSDm: 5,
    milestoneUSDm: 100,
    potentialTotalUSDm: 125,
    amt: '$25M upfront and near-term',
    amtUSDm: 25,
    val: undefined,
  };
  assert.equal(validateDeal(bd, ...validationWindow), true);
  assert.equal(validateDeal({ ...bd, amtUSDm: 125 }, ...validationWindow), false);
  assert.equal(validateDeal({ ...bd, amtUSDm: 20 }, ...validationWindow), false);
  const potentialOnly = {
    ...bd,
    upfrontUSDm: undefined,
    nearTermUSDm: undefined,
    amt: '未披露',
    amtUSDm: undefined,
  };
  assert.equal(validateDeal(potentialOnly, ...validationWindow), true);
  assert.equal(validateDeal({ ...potentialOnly, amt: '$100M', amtUSDm: 100 }, ...validationWindow), false);
});

test('传闻、仅洽谈和纯合作不进入新交易', () => {
  const acquisition = {
    ...validFinancing,
    eventType: 'ma', eventSubtype: 'company_acquisition', status: 'announced',
    counterparty: 'Buyer', considerationUSDm: 20, amtUSDm: 20,
  };
  assert.equal(validateDeal({ ...acquisition, round: '收购传闻' }, ...validationWindow), false);
  assert.equal(validateDeal({ ...acquisition, round: '仅洽谈' }, ...validationWindow), false);
  assert.equal(validateDeal({ ...acquisition, round: '战略合作' }, ...validationWindow), false);
});

test('同一主体的融资、IPO、并购事件不会跨类型误查重', () => {
  const ipo = { ...validFinancing, eventType: 'ipo', round: '上市', status: 'listed', listingMarket: 'US' };
  assert.equal(isDuplicateDeal([validFinancing], ipo), false);
});

test('事务提交在最终审计通过后才保留全部正式修改', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'daily-update-commit-'));
  try {
    const deal = path.join(dir, 'd1.json');
    const meta = path.join(dir, 'meta.json');
    writeFileSync(deal, '{"id":1}\n');
    writeFileSync(meta, '{"asOf":"old"}\n');
    const writes = new Map([[deal, '{"id":2}\n'], [meta, '{"asOf":"new"}\n']]);
    let audited = false;
    const result = await commitAtomicFiles(writes, async () => {
      audited = true;
      assert.equal(readFileSync(deal, 'utf8'), '{"id":2}\n');
      assert.equal(readFileSync(meta, 'utf8'), '{"asOf":"new"}\n');
    });
    assert.equal(audited, true);
    assert.deepEqual(result, { files: 2 });
    assert.equal(readFileSync(deal, 'utf8'), '{"id":2}\n');
    assert.equal(readFileSync(meta, 'utf8'), '{"asOf":"new"}\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('最终审计失败不留下新交易、meta 或机构链接的部分修改', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'daily-update-rollback-'));
  try {
    const deal = path.join(dir, 'd1.json');
    const added = path.join(dir, 'd2.json');
    const meta = path.join(dir, 'meta.json');
    const investors = path.join(dir, 'investor-urls.json');
    const weekly = path.join(dir, 'weekly-editions.json');
    const originals = new Map([
      [deal, Buffer.from('{"id":1}\n')],
      [meta, Buffer.from('{"asOf":"old"}\n')],
      [investors, Buffer.from('{"Old":"https://old.example"}\n')],
      [weekly, Buffer.from('{"version":2,"editions":[]}\n')],
    ]);
    for (const [file, bytes] of originals) writeFileSync(file, bytes);
    const beforeNames = readdirSync(dir).sort();
    const writes = new Map([
      [deal, '{"id":1,"progress":"changed"}\n'],
      [added, '{"id":2}\n'],
      [meta, '{"asOf":"new"}\n'],
      [investors, '{"New":"https://new.example"}\n'],
    ]);
    await assert.rejects(commitAtomicFiles(writes, async () => {
      throw new Error('final analytics failed');
    }), /final analytics failed/);
    for (const [file, bytes] of originals) assert.deepEqual(readFileSync(file), bytes, file);
    assert.equal(existsSync(added), false);
    assert.deepEqual(readdirSync(dir).sort(), beforeNames, '暂存和备份文件也必须清理');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('行业动态只允许北京时间周日撰写，手动开启也不能绕过', () => {
  const sunday = new Date('2026-12-20T00:31:00Z');
  const monday = new Date('2026-12-21T00:31:00Z');
  const saturday = new Date('2026-12-19T00:31:00Z');
  assert.equal(isSundayInShanghai(sunday), true);
  assert.equal(isSundayInShanghai(monday), false);
  assert.equal(isSundayInShanghai(saturday), false);
  assert.equal(shouldWriteWeeklyArticles(true, sunday), true);
  assert.equal(shouldWriteWeeklyArticles(true, monday), false);
  assert.equal(shouldWriteWeeklyArticles(true, saturday), false);
  assert.equal(shouldWriteWeeklyArticles(false, sunday), false);
});

test('UTC 周六而北京时间已入周日时按北京时间正确放行', () => {
  const utcSaturday = new Date('2026-12-19T16:31:00Z');
  assert.equal(utcSaturday.getUTCDay(), 6);
  assert.equal(isSundayInShanghai(utcSaturday), true);
  assert.equal(shouldWriteWeeklyArticles(true, utcSaturday), true);
});

test('撰稿程序核验实际检索次数，直接返回 JSON 不能绕过检索', () => {
  assert.ok(validateWeeklyResearch('trade', []).some((error) => error.includes('至少需要 2 次')));
  assert.deepEqual(validateWeeklyResearch('trade', ['一级市场 投资人 观点', 'AI 融资 估值']), []);
  assert.ok(validateWeeklyResearch('funding', ['中国 母基金', '中国 LP 出资', '美国 PE 募资']).some((error) => error.includes('至少需要 4 次')));
});

test('监管与资金撰稿必须实际检索各自覆盖的市场', () => {
  assert.ok(validateWeeklyResearch('exchange', ['中国 证监会', '美国 SEC', '中国 上交所']).some((error) => error.includes('HK')));
  assert.deepEqual(validateWeeklyResearch('exchange', ['中国 证监会', '美国 SEC', '香港 港交所']), []);
  assert.ok(validateWeeklyResearch('funding', ['中国 母基金', '中国 国资', '中国 LP', '中国 子基金']).some((error) => error.includes('US')));
  assert.deepEqual(validateWeeklyResearch('funding', ['中国 母基金', '中国 子基金', '美国 PE 募资', '美国 LP 观点']), []);
});
