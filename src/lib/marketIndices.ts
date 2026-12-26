import snapshot from './deals/market-indices.json';
import { DATA_ASOF } from './universe';
import type { RhythmGranularity } from './eventRhythm';

export interface IndexHistoryPoint {
  date: string;
  close: number;
}

export interface MarketIndexHistory {
  key: string;
  label: string;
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
  label: string;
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
  label: index.label,
  code: index.code,
  secid: index.secid,
  sourceUrl: index.sourceUrl,
  points: Object.entries(index.closes).map(([date, close]) => ({ date, close })),
}));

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
      label: history.label,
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
