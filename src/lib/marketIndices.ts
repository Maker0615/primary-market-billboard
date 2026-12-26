import snapshot from './deals/market-indices.json';
import { DATA_ASOF } from './universe';
import type { RhythmGranularity } from './eventRhythm';

export interface IndexHistoryPoint {
  date: string;
  close: number;
}

export type MarketIndexMarket = 'CN' | 'US';
export type MarketIndexProvider = '东方财富' | 'Nasdaq';
export type MarketIndexMarketFilter = MarketIndexMarket | '全部';

export interface MarketIndexHistory {
  key: string;
  market: MarketIndexMarket;
  provider: MarketIndexProvider;
  label: string;
  legendLabel?: string;
  code: string;
  secid: string;
  sourceUrl: string;
  points: readonly IndexHistoryPoint[];
}

export interface IndexTimelineBucket {
  key: string;
}

export interface NormalizedIndexPoint extends IndexHistoryPoint {
  value: number;
}

export interface NormalizedIndexSeries {
  key: string;
  market: MarketIndexMarket;
  provider: MarketIndexProvider;
  label: string;
  legendLabel?: string;
  sourceUrl: string;
  baselineDate: string;
  baselineClose: number;
  points: readonly (NormalizedIndexPoint | null)[];
}

interface MarketIndexSnapshot {
  schemaVersion: number;
  source: string;
  generatedAt: string;
  indices: Array<Omit<MarketIndexHistory, 'points'> & { closes: Record<string, number> }>;
}

const parsedSnapshot = snapshot as unknown as MarketIndexSnapshot;

export const MARKET_INDEX_SOURCE = parsedSnapshot.source;
export const MARKET_INDEX_GENERATED_AT = parsedSnapshot.generatedAt;
export const MARKET_INDEX_HISTORIES: readonly MarketIndexHistory[] = parsedSnapshot.indices.map((index) => ({
  key: index.key,
  market: index.market,
  provider: index.provider,
  label: index.label,
  legendLabel: index.legendLabel,
  code: index.code,
  secid: index.secid,
  sourceUrl: index.sourceUrl,
  points: Object.entries(index.closes).map(([date, close]) => ({ date, close })),
}));

/** 一级板块到指数的显式映射；未知组合保持为空，不回退到全市场指数。 */
export const SECTOR_MARKET_INDEX_KEYS = {
  全部: ['star', 'ndx'],
  全部板块: ['star', 'ndx'],
  具身智能: ['embodied-cn', 'embodied-us'],
  大健康: ['bio-cn', 'bio-us'],
  生物科技: ['bio-cn', 'bio-us'],
  脑机接口: ['bci-cn', 'ndx'],
  AI4S: ['ai-cn', 'ai-us'],
  AI4AI: ['ai-cn', 'ai-us'],
  'Physical AI': ['ai-cn', 'ai-us'],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export function selectMarketIndexHistories(
  sector: string,
  market: MarketIndexMarketFilter,
  histories: readonly MarketIndexHistory[] = MARKET_INDEX_HISTORIES,
): MarketIndexHistory[] {
  const keys: readonly string[] = SECTOR_MARKET_INDEX_KEYS[sector as keyof typeof SECTOR_MARKET_INDEX_KEYS] ?? [];
  const markets: readonly MarketIndexMarket[] = market === '全部' ? ['CN', 'US'] : market === 'CN' || market === 'US' ? [market] : [];
  return markets.flatMap((currentMarket) => keys.flatMap((key) => {
    const history = histories.find((item) => item.key === key && item.market === currentMarket);
    return history ? [history] : [];
  }));
}

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** 时间桶右边界与交易节奏保持一致，且不超过全站数据截止日。 */
export function rhythmBucketEnd(key: string, granularity: RhythmGranularity, asOf = DATA_ASOF): string {
  const end = new Date(`${key}T00:00:00Z`);
  if (granularity === 'week') end.setUTCDate(end.getUTCDate() + 6);
  else {
    end.setUTCMonth(end.getUTCMonth() + (granularity === 'month' ? 1 : 3));
    end.setUTCDate(end.getUTCDate() - 1);
  }
  const candidate = isoDate(end);
  return candidate > asOf ? asOf : candidate;
}

/**
 * 每条指数独立取“桶内最后一个真实交易日”的收盘，不把中美不同休市日伪造成同日。
 * 整桶无行情时留空，不借用上一桶；桶右边界不超过 DATA_ASOF。
 * 首个有数据的可见时间桶归一化为 1.00；原始绝对点位只留在快照，不进入图表语义。
 */
export function buildNormalizedIndexSeries(
  buckets: readonly IndexTimelineBucket[],
  granularity: RhythmGranularity,
  histories: readonly MarketIndexHistory[] = MARKET_INDEX_HISTORIES,
  asOf = DATA_ASOF,
): NormalizedIndexSeries[] {
  const bucketEnds = buckets.map((bucket) => rhythmBucketEnd(bucket.key, granularity, asOf));
  return histories.flatMap((history) => {
    let cursor = 0;
    const rawPoints = buckets.map((bucket, bucketIndex): IndexHistoryPoint | null => {
      const bucketEnd = bucketEnds[bucketIndex];
      let latest: IndexHistoryPoint | null = null;
      while (cursor < history.points.length && history.points[cursor].date <= bucketEnd) {
        if (history.points[cursor].date >= bucket.key) latest = history.points[cursor];
        cursor += 1;
      }
      if (!latest) return null;
      return latest;
    });
    const baseline = rawPoints.find((point): point is IndexHistoryPoint => point !== null);
    if (!baseline) return [];
    const points = rawPoints.map((point) => point ? { ...point, value: point.close / baseline.close } : null);
    return [{
      key: history.key,
      market: history.market,
      provider: history.provider,
      label: history.label,
      legendLabel: history.legendLabel,
      sourceUrl: history.sourceUrl,
      baselineDate: baseline.date,
      baselineClose: baseline.close,
      points,
    }];
  });
}

/** 纵轴上下限与 0.1 固定刻度对齐，并为极值留出绘图空间。 */
export function normalizedIndexDomain(series: readonly NormalizedIndexSeries[]): { min: number; max: number } {
  const values = series.flatMap((item) => item.points.flatMap((point) => point ? [point.value] : []));
  const actualMin = Math.min(1, ...values);
  const actualMax = Math.max(1, ...values);
  let min = Math.floor((actualMin - 0.02) * 10) / 10;
  let max = Math.ceil((actualMax + 0.02) * 10) / 10;
  if (min === max) {
    min = 0.9;
    max = 1.1;
  }
  return { min, max };
}
