import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { buildWeeklyFacts, validateWeeklyEdition } from './weekly-report.mjs';

const dataDir = path.resolve('src/lib/deals');
const archive = JSON.parse(fs.readFileSync(path.join(dataDir, 'weekly-editions.json'), 'utf8'));
const deals = fs.readdirSync(dataDir)
  .filter((file) => /^d\d+\.json$/.test(file))
  .map((file) => JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8')));

assert.ok(archive.editions.length > 0, '至少需要一期正式行业动态');
for (const edition of archive.editions) {
  const facts = buildWeeklyFacts(deals.filter((deal) => deal.date <= edition.weekEnd), edition.asOf);
  // 归档后的迟补交易可能改变历史周最大单笔或笔数；周日撰稿时会据此重写。
  // 日常闸门只忽略这两项事实漂移，其余结构、来源、日期和覆盖校验仍全部执行。
  const errors = validateWeeklyEdition(edition, facts).filter((error) =>
    !error.includes('正文或标题应提到最大单笔公司') && !error.includes('summary 不应复述卡片内的本周笔数'));
  assert.deepEqual(errors, [], `${edition.weekStart} 文章不符合参考期结构`);
  assert.ok(edition.articles.every((article) => article.method !== 'fallback'), '归档不得包含占位文章');
}

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
try {
  const { DEALS } = await server.ssrLoadModule('/src/lib/universe.ts');
  const { weekGlance } = await server.ssrLoadModule('/src/lib/stats.ts');
  const weekly = await server.ssrLoadModule('/src/lib/weekly.ts');
  const glance = weekGlance(DEALS);
  const latest = archive.editions[0];
  const ticker = weekly.weeklyTickerArticles(glance);
  const list = weekly.weeklyArchiveArticles(glance);
  assert.equal(ticker.length, 3, 'SUMMARY 必须只展示完整三篇正式文章');
  assert.ok(ticker.every((article) => article.weekStart === latest.weekStart && article.weekEnd === latest.weekEnd),
    '当前周未撰稿时必须继续展示最近一期归档，不得生成占位稿');
  assert.equal(list.length, archive.editions.length * 3, '行业动态列表只能包含正式归档');
  assert.ok(list.every((article) => article.body.length === 5 && article.voices.length === 5));
  assert.ok(!/待更新|尚未完成汇整|占位提示/.test(list.map((article) => `${article.headline}${article.dek}`).join('\n')));
  console.log(`WEEKLY audit OK · 最新文章 ${latest.weekStart}—${latest.weekEnd} · 当前交易周 ${glance.weekStart}—${glance.weekEnd} · 归档 ${archive.editions.length} 期`);
} finally {
  await server.close();
}
