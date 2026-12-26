import { useSyncExternalStore } from 'react';
import type { RhythmGranularity, RhythmMarket } from './eventRhythm';
import type { ResearchPeriod } from './research';

export interface RhythmSettings {
  granularity: RhythmGranularity;
  market: RhythmMarket;
  sector: string;
}

export function defaultRhythmGranularity(period: ResearchPeriod): RhythmGranularity {
  if (period === '1m' || period === '3m') return 'week';
  if (period === '6m' || period === '1y') return 'month';
  return 'quarter';
}

let snapshot: RhythmSettings = {
  granularity: defaultRhythmGranularity('all'),
  market: '全部',
  sector: '全部板块',
};
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function getSnapshot() {
  return snapshot;
}

export function updateRhythmSettings(patch: Partial<RhythmSettings>) {
  snapshot = { ...snapshot, ...patch };
  for (const listener of listeners) listener();
}

/** 三类 ANALYTICS 共用同一组节奏选项；全屏状态仍由当前图独立持有。 */
export function useRhythmSettings() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
