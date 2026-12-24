import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  companyKeys,
  collectDuplicateDeals,
  findDuplicateDeal,
  isDuplicateDeal,
  valuationUSDm,
  defaultCaptureFrom,
  nextDataAsOf,
  assertDailyMarketCoverage,
} from './daily-update.mjs';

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
