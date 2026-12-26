import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, X } from 'lucide-react';
import { DATA_ASOF, type Deal } from '../lib/universe';
import { ipoDeals, maDeals, RHYTHM_TRACKS, statisticDeals } from '../lib/stats';
import type { ResearchPeriod } from '../lib/research';
import { makeTimeline, type EventRhythmView, type RhythmGranularity, type RhythmMarket } from '../lib/eventRhythm';
import { defaultRhythmGranularity, updateRhythmSettings, useRhythmSettings } from '../lib/rhythmSettings';
import { buildNormalizedIndexSeries, MARKET_INDEX_SOURCE, normalizedIndexDomain, selectMarketIndexHistories } from '../lib/marketIndices';
import { formatUSDmCompact } from '../lib/eventDisplay';
import { useIsMobile } from '../lib/useIsMobile';
import ResponsiveSelect from './ResponsiveSelect';
import './eventAnalytics.css';

interface EventRhythmChartProps {
  view: EventRhythmView;
  rows: Deal[];
  period: ResearchPeriod;
  globalSector?: string;
  onPeriodChange: (period: ResearchPeriod) => void;
}

const RhythmSectorChangeContext = createContext<((sector: string) => void) | null>(null);

/** 让节奏图的板块选择复用 App 的全局题材筛选；独立图表未接 Provider 时仍保留本地行为。 */
export function RhythmSectorSync({ onSectorChange, children }: { onSectorChange: (sector: string) => void; children: ReactNode }) {
  return <RhythmSectorChangeContext.Provider value={onSectorChange}>{children}</RhythmSectorChangeContext.Provider>;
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

function countUpperBound(value: number): number {
  if (value <= 4) return 4;
  return Math.ceil(value / 4) * 4;
}

function amountUpperBound(value: number): number {
  if (value <= 1) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return (Math.ceil((value / magnitude) * 4) / 4) * magnitude;
}

function EventRhythmChartView({ view, rows, period, globalSector = '全部', onPeriodChange }: EventRhythmChartProps) {
  const { granularity, market, sector: localSector } = useRhythmSettings();
  const onGlobalSectorChange = useContext(RhythmSectorChangeContext);
  const sector = onGlobalSectorChange
    ? (['全部', '全部板块'].includes(globalSector) ? '全部板块' : globalSector)
    : localSector;
  const [full, setFull] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number } | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const isMobile = useIsMobile();
  const scrollRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const savedScrollRef = useRef(0);
  const previousPeriodRef = useRef(period);
  const eventRows = useMemo(() => {
    if (view === 'financing') return statisticDeals(rows);
    return view === 'ipo' ? ipoDeals(rows) : maDeals(rows);
  }, [rows, view]);
  const { buckets, rangeStart } = useMemo(
    () => makeTimeline(eventRows, view, period, granularity, market, sector),
    [eventRows, granularity, market, period, sector, view],
  );
  // App 内由 Provider 统一板块；独立图表仍保留原逻辑：本地“全部板块”可继承显式 globalSector 的指数。
  const indexSector = sector === '全部板块' && !['全部', '全部板块'].includes(globalSector) ? globalSector : sector;
  const indexHistories = useMemo(
    () => selectMarketIndexHistories(indexSector, market),
    [indexSector, market],
  );
  const indexSeries = useMemo(
    () => buildNormalizedIndexSeries(buckets, granularity, indexHistories),
    [buckets, granularity, indexHistories],
  );
  const showIndices = indexSeries.length > 0;
  const indexDomain = normalizedIndexDomain(indexSeries);
  const indexSource = [...new Set(indexSeries.map((series) => series.provider))].filter(Boolean).join(' / ') || MARKET_INDEX_SOURCE;

  useEffect(() => {
    if (previousPeriodRef.current === period) return;
    previousPeriodRef.current = period;
    updateRhythmSettings({ granularity: defaultRhythmGranularity(period) });
  }, [period]);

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
    // 全屏挂载后 useEffect 才会锁定页面滚动并补偿滚动条宽度；下一帧及补偿落地后复量。
    const frame = window.requestAnimationFrame(measure);
    const settleTimer = window.setTimeout(measure, 80);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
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
  const height = full && viewportSize ? Math.max(300, viewportSize.height) : showIndices ? 470 : 300;
  const left = 52;
  const right = 72;
  const top = 34;
  const bottom = 14;
  const xAxisHeight = 34;
  const plotWidth = width - left - right;
  const plotAreaHeight = height - top - bottom - xAxisHeight;
  const plotHeight = showIndices ? plotAreaHeight / 2 : plotAreaHeight;
  const indexBandHeight = showIndices ? plotHeight : 0;
  const plotBottom = top + plotHeight;
  const xAxisLabelY = showIndices ? plotBottom + 18 : height - 17;
  const indexTop = plotBottom + (showIndices ? xAxisHeight : 0);
  const indexBottom = indexTop + indexBandHeight;
  const step = plotWidth / buckets.length;
  const x = (index: number) => left + step * (index + 0.5);
  const countMax = countUpperBound(Math.max(0, ...buckets.map((bucket) => bucket.count)));
  const amountMax = amountUpperBound(Math.max(0, ...buckets.flatMap((bucket) => {
    if (view === 'financing') return [bucket.financingAmount];
    return view === 'ipo' ? [bucket.ipoAmount] : [bucket.companyAmount, bucket.assetAmount];
  })));
  const yCount = (count: number) => plotBottom - (count / countMax) * plotHeight;
  const yAmount = (amount: number) => plotBottom - (amount / amountMax) * plotHeight;
  const yIndex = (value: number) => indexBottom - ((value - indexDomain.min) / (indexDomain.max - indexDomain.min)) * indexBandHeight;
  const indexTickIntervals = Math.max(1, Math.round((indexDomain.max - indexDomain.min) / 0.1));
  const indexAxisTicks = Array.from(
    { length: indexTickIntervals + 1 },
    (_, index) => Number((indexDomain.max - index * 0.1).toFixed(1)),
  );
  // 0.1 小刻度与刻度域始终保留；空间不足时只抽稀文字，1.0 基线始终标注。
  const maxIndexAxisLabels = Math.max(2, Math.floor(indexBandHeight / 12) + 1);
  const indexAxisLabelStep = Math.max(1, Math.ceil((indexAxisTicks.length - 1) / (maxIndexAxisLabels - 1)));
  const visibleIndexAxisTicks = indexAxisTicks.filter((value) => Math.round((value - 1) * 10) % indexAxisLabelStep === 0);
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
  const indexDescription = showIndices
    ? `下方相对指数来自${indexSource}，每条指数独立取桶内最后交易日收盘，整桶无行情留空，首个有数据时间桶归一化为 1.00${indexSeries.length > 1 ? '；各指数共用相对数值轴' : ''}。`
    : '';
  const stackIndexLegend = indexSeries.length > 1 && width < 520;

  const chart = (
    <section className="event-rhythm" aria-labelledby={titleId} data-event-view={view} data-market={market} data-sector={sector} data-index-sector={indexSector} data-index-keys={indexSeries.map((series) => series.key).join(',')} data-index-visible={showIndices}>
      <h3 id={titleId} className="event-rhythm-sr-only">{viewLabel}交易节奏</h3>
      <p id={descriptionId} className="event-rhythm-sr-only">{description}{indexDescription}</p>
      <div className="event-rhythm-head">
        <div className="event-rhythm-scope">
          <ResponsiveSelect
            label="统计日期区间"
            value={period}
            options={PERIOD_OPTIONS}
            onChange={(value) => {
              if (!isResearchPeriod(value)) return;
              updateRhythmSettings({ granularity: defaultRhythmGranularity(value) });
              onPeriodChange(value);
            }}
            desktopVariant="range"
            className="event-period-select"
          />
          <ResponsiveSelect
            label="交易板块"
            value={sector}
            options={SECTOR_OPTIONS}
            onChange={(value) => {
              if (onGlobalSectorChange) onGlobalSectorChange(value);
              else updateRhythmSettings({ sector: value });
            }}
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
                onClick={() => updateRhythmSettings({ market: key })}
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
                onClick={() => updateRhythmSettings({ granularity: key })}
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
                  <text className="event-rhythm-x-label" x={x(index)} y={xAxisLabelY} textAnchor="middle">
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

          {showIndices && (
            <g className="event-rhythm-index-panel" aria-label="相对指数，首个可见时间桶等于 1.00">
              <line className="event-rhythm-index-divider" x1={left} x2={width - right} y1={indexTop - 4} y2={indexTop - 4} />
              {indexAxisTicks.map((value) => (
                <line
                  key={`tick-${value}`}
                  className="event-rhythm-index-axis-tick"
                  x1={left - 4}
                  x2={left}
                  y1={yIndex(value)}
                  y2={yIndex(value)}
                />
              ))}
              {visibleIndexAxisTicks.map((value) => (
                <text
                  key={value}
                  className={`event-rhythm-axis-label event-rhythm-index-axis-label${Math.abs(value - 1) < 0.001 ? ' event-rhythm-index-axis-baseline-label' : ''}`}
                  x={left - 9}
                  y={yIndex(value) + 3}
                  textAnchor="end"
                >
                  {value.toFixed(1)}
                </text>
              ))}
              <line className="event-rhythm-index-baseline" x1={left} x2={width - right} y1={yIndex(1)} y2={yIndex(1)} />
              {indexSeries.map((series) => {
                let drawing = false;
                const path = series.points.map((point, index) => {
                  if (!point) {
                    drawing = false;
                    return '';
                  }
                  const command = drawing ? 'L' : 'M';
                  drawing = true;
                  return `${command}${x(index)},${yIndex(point.value)}`;
                }).join(' ');
                return (
                  <path
                    key={series.key}
                    className={`event-rhythm-index-line event-rhythm-index-${series.key} event-rhythm-index-${series.market.toLowerCase()}`}
                    data-index-key={series.key}
                    data-market={series.market}
                    data-index-points={series.points.filter(Boolean).length}
                    d={path}
                  />
                );
              })}
              {/* 图例最后绘制，文字底色光晕可隔开穿过附近的指数曲线。 */}
              <g className="event-rhythm-index-legend" aria-label="指数图例">
                {indexSeries.map((series) => {
                  const isUS = series.market === 'US';
                  const alignRight = isUS && !stackIndexLegend;
                  const label = series.legendLabel ?? series.label;
                  const legendY = indexTop + 13 + (stackIndexLegend && isUS ? 14 : 0);
                  return (
                    <g
                      key={series.key}
                      className={`event-rhythm-index-legend-item event-rhythm-index-${series.market.toLowerCase()}`}
                      data-index-key={series.key}
                      data-market={series.market}
                    >
                      {alignRight ? (
                        <>
                          <text className="event-rhythm-index-legend-text" x={width - right - 23} y={legendY} textAnchor="end">{label}</text>
                          <line className="event-rhythm-index-legend-swatch" x1={width - right - 17} x2={width - right} y1={legendY - 3} y2={legendY - 3} />
                        </>
                      ) : (
                        <>
                          <line className="event-rhythm-index-legend-swatch" x1={left} x2={left + 17} y1={legendY - 3} y2={legendY - 3} />
                          <text className="event-rhythm-index-legend-text" x={left + 23} y={legendY} textAnchor="start">{label}</text>
                        </>
                      )}
                    </g>
                  );
                })}
              </g>
            </g>
          )}
        </svg>
      </div>
      <div className="event-rhythm-foot">
        <span>{rangeStart} — {DATA_ASOF} · 时间桶以 DATA_ASOF 为终点，空白周期计为 0</span>
        {showIndices && <span>指数：{indexSource} · 桶内最后交易日 · 首桶=1.00</span>}
      </div>

      <table className="event-rhythm-sr-only">
        <caption>
          {viewLabel}{marketLabel}{sector}{granularityLabel}交易节奏数据，{rangeStart} 至 {DATA_ASOF}；金额单位为美元。{indexDescription}
        </caption>
        <thead>
          <tr>
            <th scope="col">时间桶</th>
            <th scope="col">笔数（笔）</th>
            {amountSeries.map((series) => <th scope="col" key={series.key}>{series.label}</th>)}
            {indexSeries.map((series) => (
              <th scope="col" key={series.key}>{series.label}（归一化 / 行情日期）</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {buckets.map((bucket, index) => (
            <tr key={bucket.key}>
              <th scope="row">{bucket.fullLabel}</th>
              <td>{bucket.count}</td>
              {amountSeries.map((series) => <td key={series.key}>{formatUSDmCompact(bucket[series.key])}</td>)}
              {indexSeries.map((series) => {
                const point = series.points[index];
                return <td key={series.key}>{point ? `${point.value.toFixed(4)} / ${point.date}` : '暂无'}</td>;
              })}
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
  return <EventRhythmChartView {...props} />;
}
