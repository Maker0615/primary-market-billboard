import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

/** 通过 Vite SSR 加载真实 TS 聚合函数，禁止在审计脚本里复制另一套统计口径。 */
export async function loadAnalyticsContext() {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });
  try {
    const universe = await server.ssrLoadModule('/src/lib/universe.ts');
    const stats = await server.ssrLoadModule('/src/lib/stats.ts');
    const research = await server.ssrLoadModule('/src/lib/research.ts');
    const eventDisplay = await server.ssrLoadModule('/src/lib/eventDisplay.ts');
    const workbench = await server.ssrLoadModule('/src/lib/workbench.ts');
    const rhythm = await server.ssrLoadModule('/src/lib/eventRhythm.ts');
    return { universe, stats, research, eventDisplay, workbench, rhythm, close: () => server.close() };
  } catch (error) {
    await server.close();
    throw error;
  }
}

const sum = (rows, key) => Number(rows.reduce((total, row) => total + row[key], 0).toFixed(4));

export async function auditAnalytics() {
  const context = await loadAnalyticsContext();
  try {
    const { DEALS } = context.universe;
    const {
      analyticsSnapshot, statisticDeals, countedAmount, roundBucket, topInvestors,
    } = context.stats;
    const snapshot = analyticsSnapshot(DEALS);
    const sample = statisticDeals(DEALS);

    assert.equal(snapshot.sourceCount, DEALS.length, '原始交易数未同步');
    assert.equal(snapshot.statisticCount, sample.length, '统计主样本未同步');
    assert.equal(sum(snapshot.themes, 'count'), sample.length, '题材分布笔数不守恒');
    assert.equal(sum(snapshot.rounds, 'count'), sample.length, '轮次分布笔数不守恒');
    assert.equal(sum(snapshot.themes, 'usdM'), snapshot.totalUSDm, '题材金额与总额不一致');
    assert.equal(sum(snapshot.rounds, 'usdM'), snapshot.totalUSDm, '轮次金额与总额不一致');

    const quarterCN = sum(snapshot.rhythm.quarterly.map((point) => point.cn), 'count');
    const quarterUS = sum(snapshot.rhythm.quarterly.map((point) => point.us), 'count');
    assert.equal(quarterCN, sample.filter((d) => d.mkt === 'CN' || d.mkt === 'CN/US').length, '季度中国交易数不一致');
    assert.equal(quarterUS, sample.filter((d) => d.mkt === 'US' || d.mkt === 'CN/US').length, '季度美国交易数不一致');
    const latest = sample.reduce((date, deal) => deal.date > date ? deal.date : date, '');
    assert.ok(snapshot.rhythm.weekly.at(-1)?.fullLabel.includes(latest.slice(0, 4)), '周度节奏未更新到最新年份');
    assert.equal(snapshot.rhythm.monthly.at(-1)?.fullLabel, latest.slice(0, 7), '月度节奏未更新到最新交易月');
    assert.ok(snapshot.rhythm.quarterly.at(-1)?.label.startsWith(latest.slice(0, 4)), '季度节奏未更新到最新交易季度');

    // 删除一笔真实统计交易后，四张图必须同步变化；随后恢复并确认结果逐字段还原。
    const removed = [...sample].reverse().find((deal) => countedAmount(deal) > 0);
    assert.ok(removed, '至少需要一笔有金额的统计交易用于同步回归');
    const reduced = DEALS.filter((deal) => deal.id !== removed.id);
    const afterRemoval = analyticsSnapshot(reduced);
    assert.equal(afterRemoval.sourceCount, snapshot.sourceCount - 1, '删除交易后原始数未减少');
    assert.equal(afterRemoval.statisticCount, snapshot.statisticCount - 1, '删除交易后统计数未减少');
    assert.equal(afterRemoval.totalUSDm, Number((snapshot.totalUSDm - countedAmount(removed)).toFixed(4)), '删除交易后总金额未减少');
    assert.equal(
      afterRemoval.themes.find((bucket) => bucket.key === removed.theme)?.count,
      snapshot.themes.find((bucket) => bucket.key === removed.theme).count - 1,
      '删除交易后题材分布未减少',
    );
    const removedRound = roundBucket(removed);
    assert.equal(
      afterRemoval.rounds.find((bucket) => bucket.key === removedRound)?.count,
      snapshot.rounds.find((bucket) => bucket.key === removedRound).count - 1,
      '删除交易后轮次分布未减少',
    );
    const investorsBefore = new Map(topInvestors(100000, DEALS).map((bucket) => [bucket.key, bucket.count]));
    const investorsAfter = new Map(topInvestors(100000, reduced).map((bucket) => [bucket.key, bucket.count]));
    for (const investor of removed.inv) {
      assert.equal(investorsAfter.get(investor) ?? 0, (investorsBefore.get(investor) ?? 0) - 1, `机构榜未同步减少：${investor}`);
    }
    assert.deepEqual(analyticsSnapshot(DEALS), snapshot, '恢复交易后统计结果未还原');

    // 修正金额也必须传导到总额、题材和轮次，而不是只改交易详情。
    const changedDeals = DEALS.map((deal) => deal.id === removed.id
      ? { ...deal, amtUSDm: deal.amtUSDm + 100 }
      : deal);
    const afterCorrection = analyticsSnapshot(changedDeals);
    assert.equal(afterCorrection.totalUSDm, Number((snapshot.totalUSDm + 100).toFixed(4)), '金额修正未传导到总金额');
    assert.equal(
      afterCorrection.themes.find((bucket) => bucket.key === removed.theme)?.usdM,
      Number((snapshot.themes.find((bucket) => bucket.key === removed.theme).usdM + 100).toFixed(4)),
      '金额修正未传导到题材分布',
    );
    assert.equal(
      afterCorrection.rounds.find((bucket) => bucket.key === removedRound)?.usdM,
      Number((snapshot.rounds.find((bucket) => bucket.key === removedRound).usdM + 100).toFixed(4)),
      '金额修正未传导到轮次分布',
    );

    console.log(`ANALYTICS audit OK · asOf=${snapshot.asOf} · raw=${snapshot.sourceCount} · statistic=${snapshot.statisticCount} · total=$${snapshot.totalUSDm}M`);
    console.log(`题材: ${snapshot.themes.map((bucket) => `${bucket.key} ${bucket.count}`).join(' / ')}`);
    console.log(`轮次: ${snapshot.rounds.map((bucket) => `${bucket.key} ${bucket.count}`).join(' / ')}`);
    console.log(`机构 TOP3: ${snapshot.investors.slice(0, 3).map((bucket) => `${bucket.key} ${bucket.count}`).join(' / ')}`);
    return snapshot;
  } finally {
    await context.close();
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  auditAnalytics().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
