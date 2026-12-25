import { DATA_ASOF, type Deal } from './universe';
import { certainPaymentUSDm, eventAmountUSDm, inRhythmTrack } from './stats';
import type { ResearchPeriod } from './research';

export type EventRhythmView = 'financing' | 'ipo' | 'ma';
export type RhythmGranularity = 'week' | 'month' | 'quarter';
export type RhythmMarket = '全部' | 'CN' | 'US';

interface RhythmBucket {
  key: string;
  label: string;
  fullLabel: string;
  count: number;
  financingAmount: number;
  ipoAmount: number;
  companyAmount: number;
  assetAmount: number;
}

function utcDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function subtractMonths(end: Date, months: number): Date {
  const endDay = end.getUTCDate();
  const start = new Date(end);
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - months);
  const daysInMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  start.setUTCDate(Math.min(endDay, daysInMonth));
  return start;
}

function bucketStart(value: Date, granularity: RhythmGranularity): Date {
  const start = new Date(value);
  if (granularity === 'week') {
    const day = start.getUTCDay() || 7;
    start.setUTCDate(start.getUTCDate() - day + 1);
  } else {
    start.setUTCDate(1);
    if (granularity === 'quarter') start.setUTCMonth(Math.floor(start.getUTCMonth() / 3) * 3);
  }
  return start;
}

function advanceBucket(value: Date, granularity: RhythmGranularity): Date {
  const next = new Date(value);
  if (granularity === 'week') next.setUTCDate(next.getUTCDate() + 7);
  else next.setUTCMonth(next.getUTCMonth() + (granularity === 'month' ? 1 : 3));
  return next;
}

function bucketLabel(start: Date, granularity: RhythmGranularity): { label: string; fullLabel: string } {
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth() + 1;
  if (granularity === 'week') {
    const key = isoDate(start);
    return { label: `${String(month).padStart(2, '0')}/${key.slice(8)}`, fullLabel: `${key} 起当周` };
  }
  if (granularity === 'month') {
    return {
      label: `${String(year).slice(2)}-${String(month).padStart(2, '0')}`,
      fullLabel: `${year}年${month}月`,
    };
  }
  const quarter = Math.floor(start.getUTCMonth() / 3) + 1;
  return { label: `${year} Q${quarter}`, fullLabel: `${year}年第${quarter}季度` };
}

export function inEventRhythmMarket(deal: Deal, market: RhythmMarket): boolean {
  // 跨境项目沿用既有中美双侧统计口径；选择“全部”时仍只计一笔，避免重复。
  return market === '全部' || deal.mkt === market || deal.mkt === 'CN/US';
}

export function makeTimeline(
  eventRows: Deal[],
  view: EventRhythmView,
  period: ResearchPeriod,
  granularity: RhythmGranularity,
  market: RhythmMarket = '全部',
  sector = '全部板块',
) {
  const end = utcDate(DATA_ASOF);
  const months = period === '1m' ? 1 : period === '3m' ? 3 : period === '6m' ? 6 : 12;
  const earliest = eventRows.reduce((value, deal) => (deal.date < value ? deal.date : value), DATA_ASOF);
  const rangeStart = period === 'all' ? isoDate(utcDate(earliest)) : isoDate(subtractMonths(end, months));
  const first = bucketStart(utcDate(rangeStart), granularity);
  const last = bucketStart(end, granularity);
  const buckets: RhythmBucket[] = [];
  const byKey = new Map<string, RhythmBucket>();

  for (let cursor = first; cursor.getTime() <= last.getTime(); cursor = advanceBucket(cursor, granularity)) {
    const key = isoDate(cursor);
    const labels = bucketLabel(cursor, granularity);
    const bucket: RhythmBucket = {
      key,
      ...labels,
      count: 0,
      financingAmount: 0,
      ipoAmount: 0,
      companyAmount: 0,
      assetAmount: 0,
    };
    buckets.push(bucket);
    byKey.set(key, bucket);
  }

  for (const deal of eventRows) {
    if (!inEventRhythmMarket(deal, market)) continue;
    // 三类事件共用一级题材口径；RUA 仍是 Physical AI 的细分，不另列板块。
    if (!inRhythmTrack(deal, sector)) continue;
    const key = isoDate(bucketStart(utcDate(deal.date), granularity));
    const bucket = byKey.get(key);
    if (!bucket) continue;
    bucket.count += 1;
    if (view === 'financing') {
      bucket.financingAmount += eventAmountUSDm(deal);
      continue;
    }
    if (view === 'ipo') {
      if (deal.status === 'priced' || deal.status === 'listed') bucket.ipoAmount += eventAmountUSDm(deal);
      continue;
    }
    if (deal.status === 'terminated') continue;
    if (deal.eventSubtype === 'company_acquisition' || deal.eventSubtype === 'merger') {
      bucket.companyAmount += certainPaymentUSDm(deal);
    } else {
      bucket.assetAmount += certainPaymentUSDm(deal);
    }
  }
  return { buckets, rangeStart };
}
