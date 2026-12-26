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
    const marketIndices = await server.ssrLoadModule('/src/lib/marketIndices.ts');
    return { universe, stats, research, eventDisplay, workbench, rhythm, marketIndices, close: () => server.close() };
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
      analyticsSnapshot, statisticDeals, ipoDeals, maDeals, countedAmount, certainPaymentUSDm,
      eventAmountUSDm, roundBucket, topInvestors, RHYTHM_TRACKS,
    } = context.stats;
    const { dealTheme } = context.universe;
    const { makeTimeline } = context.rhythm;
    const { MARKET_INDEX_HISTORIES, buildNormalizedIndexSeries, rhythmBucketEnd } = context.marketIndices;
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

    // 每日写回后，三类节奏都要按真实交易验证周/月/季、市场和一级板块；UI 不得另存快照。
    const eventSets = { financing: sample, ipo: ipoDeals(DEALS), ma: maDeals(DEALS) };
    const rhythmAmount = (view, rows) => Number(rows.reduce((total, deal) => {
      if (view === 'financing') return total + eventAmountUSDm(deal);
      if (view === 'ipo') {
        return total + (deal.status === 'priced' || deal.status === 'listed' ? eventAmountUSDm(deal) : 0);
      }
      return total + (deal.status === 'terminated' ? 0 : certainPaymentUSDm(deal));
    }, 0).toFixed(4));
    for (const [view, rows] of Object.entries(eventSets)) {
      for (const granularity of ['week', 'month', 'quarter']) {
        const timeline = makeTimeline(rows, view, 'all', granularity);
        assert.ok(timeline.buckets.length > 0, `${view} ${granularity} 时间桶不得为空`);
        assert.equal(sum(timeline.buckets, 'count'), rows.length, `${view} ${granularity} 总笔数未同步`);
        const amountKeys = view === 'ma' ? ['companyAmount', 'assetAmount'] : [view === 'ipo' ? 'ipoAmount' : 'financingAmount'];
        const actualAmount = Number(amountKeys.reduce((total, key) => total + sum(timeline.buckets, key), 0).toFixed(4));
        assert.equal(actualAmount, rhythmAmount(view, rows), `${view} ${granularity} 分型金额未同步`);
      }
      for (const market of ['CN', 'US']) {
        const expected = rows.filter((deal) => deal.mkt === market || deal.mkt === 'CN/US');
        const timeline = makeTimeline(rows, view, 'all', 'quarter', market);
        assert.equal(sum(timeline.buckets, 'count'), expected.length, `${view} ${market} 笔数未同步`);
      }
      for (const sector of RHYTHM_TRACKS.slice(1)) {
        const expected = rows.filter((deal) => dealTheme(deal) === sector);
        const timeline = makeTimeline(rows, view, 'all', 'quarter', '全部', sector);
        assert.equal(sum(timeline.buckets, 'count'), expected.length, `${view} ${sector} 板块笔数未同步`);
        const amountKeys = view === 'ma' ? ['companyAmount', 'assetAmount'] : [view === 'ipo' ? 'ipoAmount' : 'financingAmount'];
        const actualAmount = Number(amountKeys.reduce((total, key) => total + sum(timeline.buckets, key), 0).toFixed(4));
        assert.equal(actualAmount, rhythmAmount(view, expected), `${view} ${sector} 板块金额未同步`);
      }
    }

    const expectedIndices = {
      star: ['CN', '1.000680', 'quote.eastmoney.com'],
      ndx: ['US', '100.NDX', 'quote.eastmoney.com'],
      'embodied-cn': ['CN', '2.H30590', 'quote.eastmoney.com'],
      'embodied-us': ['US', '107.ROBO', 'stock.finance.sina.com.cn'],
      'bio-cn': ['CN', '0.399441', 'quote.eastmoney.com'],
      'bio-us': ['US', 'NASDAQ:NBI', 'quote.eastmoney.com'],
      'bci-cn': ['CN', '90.BK0706', 'quote.eastmoney.com'],
      'ai-cn': ['CN', '2.931071', 'quote.eastmoney.com'],
      'ai-us': ['US', 'NASDAQ:NQINTEL', 'www.msn.com'],
    };
    assert.deepEqual(MARKET_INDEX_HISTORIES.map((index) => index.key), Object.keys(expectedIndices), '九条市场/板块指数必须完整且顺序稳定');
    for (const history of MARKET_INDEX_HISTORIES) {
      const [market, secid, sourceHost] = expectedIndices[history.key];
      assert.equal(history.market, market, `${history.label} 国家市场不匹配`);
      assert.equal(history.secid, secid, `${history.label} 行情标识不匹配`);
      assert.equal(new URL(history.sourceUrl).hostname, sourceHost, `${history.label} 必须保留用户指定参考页`);
      assert.ok(history.points.length > 400, `${history.label} 历史收盘覆盖不足`);
      for (let index = 0; index < history.points.length; index++) {
        const point = history.points[index];
        assert.ok(point.close > 0, `${history.label} ${point.date} 收盘无效`);
        if (index > 0) assert.ok(point.date > history.points[index - 1].date, `${history.label} 日期未严格递增`);
      }
      for (const granularity of ['week', 'month', 'quarter']) {
        const timeline = makeTimeline(eventSets.financing, 'financing', 'all', granularity);
        const [series] = buildNormalizedIndexSeries(timeline.buckets, granularity, [history]);
        assert.ok(series, `${history.label} ${granularity} 缺少归一化序列`);
        const closeByDate = new Map(history.points.map((point) => [point.date, point.close]));
        series.points.forEach((point, bucketIndex) => {
          if (!point) return;
          const bucket = timeline.buckets[bucketIndex];
          assert.ok(point.date >= bucket.key && point.date <= rhythmBucketEnd(bucket.key, granularity), `${history.label} 行情日落在时间桶之外`);
          assert.equal(point.close, closeByDate.get(point.date), `${history.label} ${point.date} 收盘被改写`);
          assert.equal(point.value, point.close / series.baselineClose, `${history.label} 归一化公式不一致`);
        });
        assert.equal(series.points.find(Boolean)?.value, 1, `${history.label} 首个有效时间桶必须为 1.00`);
      }
    }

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
    console.log('三类交易节奏：周/月/季、全部/中国/美国及七个一级板块的真实数据守恒检查通过');
    console.log(`指数对齐：${MARKET_INDEX_HISTORIES.map((index) => `${index.label} ${index.points[0].date}—${index.points.at(-1).date}`).join(' / ')}`);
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
