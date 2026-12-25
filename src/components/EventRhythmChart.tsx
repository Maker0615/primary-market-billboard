import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, X } from 'lucide-react';
import { DATA_ASOF, type Deal } from '../lib/universe';
import { ipoDeals, maDeals, RHYTHM_TRACKS, statisticDeals } from '../lib/stats';
import type { ResearchPeriod } from '../lib/research';
import { makeTimeline, type EventRhythmView, type RhythmGranularity, type RhythmMarket } from '../lib/eventRhythm';
import { formatUSDmCompact } from '../lib/eventDisplay';
import { useIsMobile } from '../lib/useIsMobile';
import ResponsiveSelect from './ResponsiveSelect';
import './eventAnalytics.css';

interface EventRhythmChartProps {
  view: EventRhythmView;
  rows: Deal[];
  period: ResearchPeriod;
  onPeriodChange: (period: ResearchPeriod) => void;
}

const VIEW_LABELS: Record<EventRhythmView, string> = { financing: '股权融资', ipo: 'IPO', ma: '收并购' };
const GRANULARITIES: ReadonlyArray<readonly [RhythmGranularity, string]> = [
  ['week', '周度'],
  ['month', '月度'],
  ['quarter', '季度'],
];
const MARKETS: ReadonlyArray<readonly [RhythmMarket, string]> = [
  ['全部', '全部'],
  ['CN', '中国'],
  ['US', '美国'],
];
const PERIOD_OPTIONS: ReadonlyArray<readonly [ResearchPeriod, string]> = [
  ['all', '全部时间'],
  ['1m', '近1月'],
  ['3m', '近3月'],
  ['6m', '近6月'],
  ['1y', '近1年'],
];
const SECTOR_OPTIONS = RHYTHM_TRACKS.map((sector) => [sector, sector] as const);

function isResearchPeriod(value: string): value is ResearchPeriod {
  return PERIOD_OPTIONS.some(([period]) => period === value);
}

function defaultGranularity(period: ResearchPeriod): RhythmGranularity {
  if (period === '1m' || period === '3m') return 'week';
  if (period === '6m' || period === '1y') return 'month';
  return 'quarter';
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
  const [granularity, setGranularity] = useState<RhythmGranularity>(() => defaultGranularity(period));
  const [market, setMarket] = useState<RhythmMarket>('全部');
  const [sector, setSector] = useState('全部板块');
  const [full, setFull] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number } | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const isMobile = useIsMobile();
  const scrollRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const savedScrollRef = useRef(0);
  const eventRows = useMemo(() => {
    if (view === 'financing') return statisticDeals(rows);
    return view === 'ipo' ? ipoDeals(rows) : maDeals(rows);
  }, [rows, view]);
  const { buckets, rangeStart } = useMemo(
    () => makeTimeline(eventRows, view, period, granularity, market, sector),
    [eventRows, granularity, market, period, sector, view],
  );

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (width <= 0 || height <= 0) return;
      setViewportSize((current) => current?.width === width && current.height === height ? current : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, [full]);

  useEffect(() => {
    if (!full) return;
    const root = document.documentElement;
    const previousOverflow = document.body.style.overflow;
    const previousPadding = document.body.style.paddingRight;
    const scrollGap = window.innerWidth - root.clientWidth;
    root.classList.add('rhythm-fs-open');
    document.body.style.overflow = 'hidden';
    if (scrollGap > 0) document.body.style.paddingRight = `${scrollGap}px`;
    const timer = window.setTimeout(() => closeRef.current?.focus({ preventScroll: true }), 40);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setViewportSize(null);
        setFull(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      root.classList.remove('rhythm-fs-open');
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPadding;
      document.removeEventListener('keydown', onKeyDown);
      window.scrollTo({ top: savedScrollRef.current, behavior: 'instant' as ScrollBehavior });
    };
  }, [full]);

  // 普通卡片与全屏都按实测容器重绘；时间桶数量只改变柱宽和标签密度，不再撑宽卡片。
  const width = Math.max(1, Math.floor(viewportSize?.width ?? 640));
  const height = full && viewportSize ? Math.max(300, viewportSize.height) : 300;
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
  const amountMax = amountUpperBound(Math.max(0, ...buckets.flatMap((bucket) => {
    if (view === 'financing') return [bucket.financingAmount];
    return view === 'ipo' ? [bucket.ipoAmount] : [bucket.companyAmount, bucket.assetAmount];
  })));
  const yCount = (count: number) => plotBottom - (count / countMax) * plotHeight;
  const yAmount = (amount: number) => plotBottom - (amount / amountMax) * plotHeight;
  const barWidth = Math.max(1, Math.min(24, step * 0.42));
  const maxLabels = Math.max(2, Math.floor(plotWidth / (granularity === 'quarter' ? 84 : 64)));
  const labelEvery = Math.max(1, Math.ceil(buckets.length / maxLabels));
  const showCounts = step >= 18;
  const showAmountPoints = step >= 12;
  const amountSeries = view === 'financing'
    ? [{ key: 'financingAmount' as const, label: '融资金额', className: 'event-rhythm-line-primary' }]
    : view === 'ipo'
      ? [{ key: 'ipoAmount' as const, label: '发行募资', className: 'event-rhythm-line-primary' }]
      : [
        { key: 'companyAmount' as const, label: '公司并购公告对价', className: 'event-rhythm-line-primary' },
        { key: 'assetAmount' as const, label: '资产 / BD 确定付款', className: 'event-rhythm-line-secondary' },
      ];
  const granularityLabel = GRANULARITIES.find(([key]) => key === granularity)?.[1] ?? '';
  const marketLabel = MARKETS.find(([key]) => key === market)?.[1] ?? '全部';
  const viewLabel = VIEW_LABELS[view];
  const ticks = [0, 1, 2, 3, 4];
  const description = view === 'financing'
    ? '笔数为股权融资统计样本；金额包含有公开披露的融资与估算，未披露金额只计笔数。'
    : view === 'ipo'
      ? '笔数含全部 IPO 进程；金额仅计已定价 / 已上市发行募资。'
      : '笔数含全部收并购事件；两类确定金额分列，已终止不计金额。';

  const chart = (
    <section className="event-rhythm" aria-labelledby={titleId} data-event-view={view} data-market={market} data-sector={sector}>
      <h3 id={titleId} className="event-rhythm-sr-only">{viewLabel}交易节奏</h3>
      <p id={descriptionId} className="event-rhythm-sr-only">{description}</p>
      <div className="event-rhythm-head">
        <div className="event-rhythm-scope">
          <ResponsiveSelect
            label="统计日期区间"
            value={period}
            options={PERIOD_OPTIONS}
            onChange={(value) => { if (isResearchPeriod(value)) onPeriodChange(value); }}
            desktopVariant="range"
            className="event-period-select"
          />
          <ResponsiveSelect
            label="交易板块"
            value={sector}
            options={SECTOR_OPTIONS}
            onChange={setSector}
            desktopVariant="range"
            className="event-sector-select"
          />
        </div>
        <div className="event-rhythm-head-actions">
          <div className="event-rhythm-granularity event-rhythm-market" role="group" aria-label="交易市场范围">
            {MARKETS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={market === key ? 'event-rhythm-granularity-on' : ''}
                aria-pressed={market === key}
                onClick={() => setMarket(key)}
              >
                {label}
              </button>
            ))}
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
          <button
            ref={triggerRef}
            type="button"
            className="q-fs-btn event-rhythm-fullscreen"
            aria-label="全屏查看交易节奏"
            onClick={() => {
              savedScrollRef.current = window.scrollY;
              setViewportSize(null);
              setFull(true);
            }}
          >
            <Maximize2 size={14} aria-hidden="true" />
          </button>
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
        <span className="event-rhythm-units">{marketLabel} · {sector} · {granularityLabel} · 左轴：笔 · 右轴：美元（M / B）</span>
      </div>

      <div ref={scrollRef} className="event-rhythm-scroll" role="region" aria-label={`${marketLabel}${sector}${granularityLabel}交易节奏图`} tabIndex={0}>
        <svg
          className="event-rhythm-svg"
          viewBox={`0 0 ${width} ${height}`}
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
                {showCounts && bucket.count > 0 && (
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
                {showAmountPoints && buckets.map((bucket, index) => bucket[series.key] > 0 && (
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
      </div>

      <table className="event-rhythm-sr-only">
        <caption>
          {viewLabel}{marketLabel}{sector}{granularityLabel}交易节奏数据，{rangeStart} 至 {DATA_ASOF}；金额单位为美元。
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

  if (!full) return <div className="rhythm-root">{chart}</div>;
  return createPortal(
    <div className={`rhythm-fs event-rhythm-fs${isMobile ? ' rhythm-fs-mobile' : ''}`} role="dialog" aria-modal="true" aria-label={`${viewLabel}交易节奏全屏`}>
      <div className="rhythm-fs-inner">
        <div className="rhythm-fs-head">
          <span className="chart-no">01</span>
          <span className="chart-title">交易节奏</span>
          <span className="chart-sub">{viewLabel} · {marketLabel} · {sector} · {granularityLabel}</span>
          <button ref={closeRef} type="button" className="rhythm-fs-close" onClick={() => { setViewportSize(null); setFull(false); }} aria-label="退出全屏">
            <X size={19} aria-hidden="true" />
          </button>
        </div>
        <div className="rhythm-fs-body">{chart}</div>
      </div>
    </div>,
    document.body,
  );
}

export default function EventRhythmChart(props: EventRhythmChartProps) {
  // 日期区间变化时重建本地粒度状态；市场、板块与全屏操作始终保留在当前组件内。
  return <EventRhythmChartView key={props.period} {...props} />;
}
