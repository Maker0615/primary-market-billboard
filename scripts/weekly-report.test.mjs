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
const facts = weekly.buildWeeklyFacts(deals.filter((deal) => deal.date <= edition.weekEnd), edition.asOf);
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
