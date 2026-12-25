import { useId, useMemo, useState, type CSSProperties } from 'react';
import { DATA_ASOF, type Deal } from '../lib/universe';
import { certainPaymentUSDm, eventAmountUSDm, ipoDeals, maDeals } from '../lib/stats';
import type { ResearchPeriod } from '../lib/research';
import { formatUSDmCompact } from '../lib/eventDisplay';
import ResponsiveSelect from './ResponsiveSelect';

type EventView = 'ipo' | 'ma';
type Granularity = 'week' | 'month' | 'quarter';

interface EventRhythmChartProps {
  view: EventView;
  rows: Deal[];
  period: ResearchPeriod;
  onPeriodChange: (period: ResearchPeriod) => void;
}

interface RhythmBucket {
  key: string;
  label: string;
  fullLabel: string;
  count: number;
  ipoAmount: number;
  companyAmount: number;
  assetAmount: number;
}

const GRANULARITIES: ReadonlyArray<readonly [Granularity, string]> = [
  ['week', '周度'],
  ['month', '月度'],
  ['quarter', '季度'],
];

const PERIOD_OPTIONS: ReadonlyArray<readonly [ResearchPeriod, string]> = [
  ['all', '全部时间'],
  ['1m', '近1月'],
  ['3m', '近3月'],
  ['6m', '近6月'],
  ['1y', '近1年'],
];

function isResearchPeriod(value: string): value is ResearchPeriod {
  return PERIOD_OPTIONS.some(([period]) => period === value);
}

function defaultGranularity(period: ResearchPeriod): Granularity {
  if (period === '1m' || period === '3m') return 'week';
  if (period === '6m' || period === '1y') return 'month';
  return 'quarter';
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

function bucketStart(value: Date, granularity: Granularity): Date {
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

function advanceBucket(value: Date, granularity: Granularity): Date {
  const next = new Date(value);
  if (granularity === 'week') next.setUTCDate(next.getUTCDate() + 7);
  else next.setUTCMonth(next.getUTCMonth() + (granularity === 'month' ? 1 : 3));
  return next;
}

function bucketLabel(start: Date, granularity: Granularity): { label: string; fullLabel: string } {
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

function makeTimeline(eventRows: Deal[], view: EventView, period: ResearchPeriod, granularity: Granularity) {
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
      ipoAmount: 0,
      companyAmount: 0,
      assetAmount: 0,
    };
    buckets.push(bucket);
    byKey.set(key, bucket);
  }

  for (const deal of eventRows) {
    const key = isoDate(bucketStart(utcDate(deal.date), granularity));
    const bucket = byKey.get(key);
    if (!bucket) continue;
    bucket.count += 1;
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

function countUpperBound(value: number): number {
  if (value <= 4) return 4;
  return Math.ceil(value / 4) * 4;
}

function amountUpperBound(value: number): number {
  if (value <= 1) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return (Math.ceil((value / magnitude) * 4) / 4) * magnitude;
}

function EventRhythmChartView({ view, rows, period, onPeriodChange }: EventRhythmChartProps) {
  const [granularity, setGranularity] = useState<Granularity>(() => defaultGranularity(period));
  const titleId = useId();
  const descriptionId = useId();
  const eventRows = useMemo(() => (view === 'ipo' ? ipoDeals(rows) : maDeals(rows)), [rows, view]);
  const { buckets, rangeStart } = useMemo(
    () => makeTimeline(eventRows, view, period, granularity),
    [eventRows, granularity, period, view],
  );

  const width = Math.max(640, buckets.length * 52 + 126);
  const height = 300;
  const left = 52;
  const right = 72;
  const top = 34;
  const bottom = 48;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const plotBottom = top + plotHeight;
  const step = plotWidth / buckets.length;
  const x = (index: number) => left + step * (index + 0.5);
  const countMax = countUpperBound(Math.max(0, ...buckets.map((bucket) => bucket.count)));
  const amountMax = amountUpperBound(Math.max(0, ...buckets.flatMap((bucket) => (
    view === 'ipo' ? [bucket.ipoAmount] : [bucket.companyAmount, bucket.assetAmount]
  ))));
  const yCount = (count: number) => plotBottom - (count / countMax) * plotHeight;
  const yAmount = (amount: number) => plotBottom - (amount / amountMax) * plotHeight;
  const barWidth = Math.min(24, step * 0.42);
  const labelEvery = buckets.length > 24 ? Math.ceil(buckets.length / 18) : buckets.length > 12 ? 2 : 1;
  const svgStyle = { '--event-rhythm-width': `${width}px` } as CSSProperties;
  const amountSeries = view === 'ipo'
    ? [{ key: 'ipoAmount' as const, label: '发行募资', className: 'event-rhythm-line-primary' }]
    : [
      { key: 'companyAmount' as const, label: '公司并购公告对价', className: 'event-rhythm-line-primary' },
      { key: 'assetAmount' as const, label: '资产 / BD 确定付款', className: 'event-rhythm-line-secondary' },
    ];
  const granularityLabel = GRANULARITIES.find(([key]) => key === granularity)?.[1] ?? '';
  const ticks = [0, 1, 2, 3, 4];

  return (
    <section className="event-rhythm" aria-labelledby={titleId}>
      <h3 id={titleId} className="event-rhythm-sr-only">{view === 'ipo' ? 'IPO' : '收并购'}交易节奏</h3>
      <p id={descriptionId} className="event-rhythm-sr-only">
        {view === 'ipo'
          ? '笔数含全部 IPO 进程；金额仅计已定价 / 已上市发行募资。'
          : '笔数含全部收并购事件；两类确定金额分列，已终止不计金额。'}
      </p>
      <div className="event-rhythm-head">
        <div className="event-period-control">
          <span>日期区间</span>
          <ResponsiveSelect
            label="统计日期区间"
            value={period}
            options={PERIOD_OPTIONS}
            onChange={(value) => { if (isResearchPeriod(value)) onPeriodChange(value); }}
            desktopVariant="range"
            className="event-period-select"
          />
        </div>
        <div className="event-rhythm-granularity" role="group" aria-label="交易节奏时间粒度">
          {GRANULARITIES.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={granularity === key ? 'event-rhythm-granularity-on' : ''}
              aria-pressed={granularity === key}
              onClick={() => setGranularity(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="event-rhythm-meta">
        <div className="event-rhythm-legend" aria-label="图例">
          <span><i className="event-rhythm-legend-bar" aria-hidden="true" />笔数（笔）</span>
          {amountSeries.map((series) => (
            <span key={series.key}>
              <i className={`event-rhythm-legend-line ${series.className}`} aria-hidden="true" />
              {series.label}（USD）
            </span>
          ))}
        </div>
        <span className="event-rhythm-units">{granularityLabel} · 左轴：笔 · 右轴：美元（M / B）</span>
      </div>

      <div className="event-rhythm-scroll" role="region" aria-label={`${granularityLabel}交易节奏图，可横向滚动`} tabIndex={0}>
        <svg
          className="event-rhythm-svg"
          viewBox={`0 0 ${width} ${height}`}
          style={svgStyle}
          role="img"
          aria-labelledby={`${titleId} ${descriptionId}`}
        >
          {ticks.map((tick) => {
            const fraction = tick / 4;
            const y = plotBottom - fraction * plotHeight;
            return (
              <g key={tick}>
                <line className="event-rhythm-grid" x1={left} x2={width - right} y1={y} y2={y} />
                <text className="event-rhythm-axis-label" x={left - 9} y={y + 4} textAnchor="end">
                  {Math.round(countMax * fraction)}
                </text>
                <text className="event-rhythm-axis-label" x={width - right + 9} y={y + 4} textAnchor="start">
                  {formatUSDmCompact(amountMax * fraction)}
                </text>
              </g>
            );
          })}
          <text className="event-rhythm-axis-title" x={left - 9} y={17} textAnchor="end">笔</text>
          <text className="event-rhythm-axis-title" x={width - right + 9} y={17} textAnchor="start">USD</text>

          {buckets.map((bucket, index) => {
            const y = yCount(bucket.count);
            const showLabel = index % labelEvery === 0 || index === buckets.length - 1;
            return (
              <g key={bucket.key}>
                <rect
                  className="event-rhythm-bar"
                  x={x(index) - barWidth / 2}
                  y={y}
                  width={barWidth}
                  height={Math.max(0, plotBottom - y)}
                  rx={Math.min(3, barWidth / 3)}
                >
                  <title>{`${bucket.fullLabel}：${bucket.count} 笔`}</title>
                </rect>
                {bucket.count > 0 && (
                  <text className="event-rhythm-count" x={x(index)} y={Math.max(top + 12, y - 6)} textAnchor="middle">
                    {bucket.count}
                  </text>
                )}
                {showLabel && (
                  <text className="event-rhythm-x-label" x={x(index)} y={height - 17} textAnchor="middle">
                    {bucket.label}
                  </text>
                )}
              </g>
            );
          })}

          {amountSeries.map((series) => {
            const path = buckets.map((bucket, index) => (
              `${index === 0 ? 'M' : 'L'}${x(index)},${yAmount(bucket[series.key])}`
            )).join(' ');
            return (
              <g key={series.key} className={series.className}>
                <path className="event-rhythm-amount-line" d={path} />
                {buckets.map((bucket, index) => bucket[series.key] > 0 && (
                  <circle
                    key={bucket.key}
                    className="event-rhythm-amount-point"
                    cx={x(index)}
                    cy={yAmount(bucket[series.key])}
                    r={3}
                  >
                    <title>{`${bucket.fullLabel} · ${series.label}：${formatUSDmCompact(bucket[series.key])}`}</title>
                  </circle>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="event-rhythm-foot">
        <span>{rangeStart} — {DATA_ASOF} · 时间桶以 DATA_ASOF 为终点，空白周期计为 0</span>
        <span className="event-rhythm-mobile-hint">左右滑动查看完整时间轴</span>
      </div>

      <table className="event-rhythm-sr-only">
        <caption>
          {view === 'ipo' ? 'IPO' : '收并购'}{granularityLabel}交易节奏数据，{rangeStart} 至 {DATA_ASOF}；金额单位为美元。
        </caption>
        <thead>
          <tr>
            <th scope="col">时间桶</th>
            <th scope="col">笔数（笔）</th>
            {amountSeries.map((series) => <th scope="col" key={series.key}>{series.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {buckets.map((bucket) => (
            <tr key={bucket.key}>
              <th scope="row">{bucket.fullLabel}</th>
              <td>{bucket.count}</td>
              {amountSeries.map((series) => <td key={series.key}>{formatUSDmCompact(bucket[series.key])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function EventRhythmChart(props: EventRhythmChartProps) {
  // key 在日期区间变化时重建本地粒度状态；无需 effect，也不会保留上一次手动选择。
  return <EventRhythmChartView key={props.period} {...props} />;
}
