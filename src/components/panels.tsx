// ── 面板组件：四维统计 / 一级市场交易 / 详情 / 数据源 ───────────────────────
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, ArrowDown, ArrowUp, Building2, ChartLine, ChevronDown, ChevronRight, ChevronUp, DollarSign, Filter, Globe2, Handshake, Landmark, Link2, Megaphone, Package, Search } from 'lucide-react';
import { DEALS, DATA_ASOF, dealDateLabel, dealEventType, dealValuation, histValuation, priorHistory, formatMoney, dealTheme, themeLabel, splitTrailingNote, type Deal } from '../lib/universe';
import {
  byTheme, byScienceDir, topInvestors, totalUSDm, roundThemeMix,
  transactionThemeHeat, changeHeatLevel,
  type TransactionThemeHeat, type TransactionThemeHeatChild, type HeatTrend,
  amountStatus, countedAmount, statisticDeals, analyticsSnapshot, eventAmountUSDm, transactionWeekGlance,
} from '../lib/stats';
import { DEFAULT_RESEARCH_FILTERS, type ResearchFilters } from '../lib/research';
import { moneyShort, weeklyTickerArticles } from '../lib/weekly';
import { HBars, RoundStackedBars, ThemeDonut, ChartCard, GOLD, IVORY, GRAY, DONUT_COLORS } from './charts';
import EventRhythmChart from './EventRhythmChart';
import { useIsMobile } from '../lib/useIsMobile';
import { shieldNextClick } from '../lib/overlayDismiss';
import { InfoTip } from './InfoTip';
import ResponsiveSelect from './ResponsiveSelect';
import { eventStatusLabel, maSubtypeLabel, secondaryMarketUrl, WORKBENCH_LABELS, type WorkbenchView } from '../lib/workbench';
import { eventAmountDisplay } from '../lib/eventDisplay';
import { WorkbenchNav } from './WorkbenchNav';
import AnalyticsTypeSwitch from './AnalyticsTypeSwitch';

// ═══ 四维统计 ═══════════════════════════════════════════════════════════════
export function StatsPanel({ rows = DEALS, filters = DEFAULT_RESEARCH_FILTERS, setFilters, onViewChange }: {
  rows?: Deal[];
  filters?: ResearchFilters;
  setFilters?: (filters: ResearchFilters) => void;
  onViewChange?: (view: 'financing' | 'ipo' | 'ma') => void;
}) {
  const statsRows = useMemo(() => statisticDeals(rows), [rows]);
  const themes = useMemo(() => byTheme(statsRows), [statsRows]);
  const dirs = useMemo(() => byScienceDir(statsRows), [statsRows]);
  const themeOrder = useMemo(() => themes.map((t) => t.key), [themes]);
  const colorOf = useMemo(() => {
    return (t: string) => DONUT_COLORS[Math.max(0, themeOrder.indexOf(t)) % DONUT_COLORS.length];
  }, [themeOrder]);
  const [roundRange, setRoundRange] = useState<'6m' | '1y' | 'all'>('1y');
  const [roundMetric, setRoundMetric] = useState<'count' | 'amount'>('count');
  const roundRows = useMemo(() => {
    if (roundRange === 'all') return statsRows;
    const end = statisticDeals(DEALS).reduce((latest, deal) => deal.date > latest ? deal.date : latest, '');
    const date = new Date(`${end}T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - (roundRange === '1y' ? 12 : 6));
    const start = date.toISOString().slice(0, 10);
    return statsRows.filter((deal) => deal.date >= start && deal.date <= end);
  }, [statsRows, roundRange]);
  const roundMix = useMemo(() => roundThemeMix(themeOrder, roundRows), [themeOrder, roundRows]);
  const [invAll, setInvAll] = useState(false);
  // 移动端：四张图收成标题行，点哪张展开哪张（同一时间只展开一张）
  const isMobile = useIsMobile();
  const [openChart, setOpenChart] = useState<string | null>(null);
  const chartOpen = (no: string) => !isMobile || openChart === no;
  const toggleChart = (no: string) => setOpenChart((cur) => (cur === no ? null : no));
  // 轮次 × 题材 联动：悬停任一侧的分段/扇区，另一侧同步高亮
  const [activeTheme, setActiveTheme] = useState<string | null>(null);
  const investors = useMemo(() => topInvestors(invAll ? 200 : 10, statsRows), [invAll, statsRows]);
  // 发布验收探针：值与四张图使用同一批 rows 和同一套聚合函数；不包含 rhythm 的完整点列，避免重复挂载大对象。
  const analyticsProbe = useMemo(() => {
    return JSON.stringify({ ...analyticsSnapshot(rows), rhythm: undefined });
  }, [rows]);
  const invCardRef = useRef<HTMLElement>(null);
  // 展开全部机构后「更多」按钮会落到长榜底部：给一个始终可见的收起入口，收回时回到机构榜顶部。
  const collapseInvestors = () => {
    setInvAll(false);
    window.requestAnimationFrame(() => {
      invCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  const total = totalUSDm(statsRows);
  const knownAmounts = statsRows.map(countedAmount).filter((value) => value > 0).sort((a, b) => a - b);
  const median = knownAmounts.length
    ? knownAmounts.length % 2
      ? knownAmounts[(knownAmounts.length - 1) / 2]
      : (knownAmounts[knownAmounts.length / 2 - 1] + knownAmounts[knownAmounts.length / 2]) / 2
    : 0;
  const maxAmount = knownAmounts.at(-1) ?? 0;
  const rhythmNote = `${statsRows.length} 笔 · ${knownAmounts.length} 笔有金额 · 截至 ${DATA_ASOF}`;
  const roundRangeLabel = roundRange === '1y' ? '近1年' : roundRange === '6m' ? '近6个月' : '全部';
  const roundNote = `${roundRows.length} 笔 · ${roundRangeLabel} · ${DATA_ASOF}`;
  const roundTools = (
    <div className="round-chart-tools">
      <div className="round-metric" aria-label="轮次分布指标">
        <button type="button" className={roundMetric === 'count' ? 'round-metric-on' : ''} onClick={() => setRoundMetric('count')}>笔数</button>
        <button type="button" className={roundMetric === 'amount' ? 'round-metric-on' : ''} onClick={() => setRoundMetric('amount')}>金额</button>
      </div>
      <ResponsiveSelect
        label="轮次分布时间范围"
        value={roundRange}
        options={[['1y', '近1年'], ['6m', '近6个月'], ['all', '全部']] as const}
        desktopVariant="range"
        onChange={(value) => setRoundRange(value as typeof roundRange)}
      />
    </div>
  );
  const roundDistribution = (
    <>
      <RoundStackedBars data={roundMix} metric={roundMetric} colorOf={colorOf} active={activeTheme} onActive={setActiveTheme} />
      <div className="amount-overview">
        <span>中位数 <b>{moneyShort(median)}</b></span>
        <span>最大单笔 <b>{total ? Math.round((maxAmount / total) * 100) : 0}%</b></span>
        <span>剔除最大单笔后金额 <b>{moneyShort(Math.max(0, total - maxAmount))}</b></span>
      </div>
    </>
  );
  const themeDistribution = <ThemeDonut data={themes} colorOf={colorOf} active={activeTheme} onActive={setActiveTheme} />;
  const investorDistribution = (
    <>
      <HBars data={investors} labelW={150} />
      <div className="chart-foot chart-foot-end">
        <button
          className="more-btn" onClick={() => (invAll ? collapseInvestors() : setInvAll(true))} aria-expanded={invAll}
          aria-label={invAll ? '收起机构榜' : '展开全部机构'}
        >
          {invAll ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
      </div>
    </>
  );
  const roundCard = (no: string) => (
    <ChartCard no={no} title="轮次分布" sub={roundNote} open={chartOpen(no)} onToggle={isMobile ? () => toggleChart(no) : undefined}>
      {roundTools}
      {roundDistribution}
    </ChartCard>
  );
  const themeCard = (no: string) => (
    <ChartCard
      no={no} title="题材分布" open={chartOpen(no)}
      onToggle={isMobile ? () => toggleChart(no) : undefined}
      note={`AI4S 细分：${dirs.map((b) => `${b.key} ${b.count}笔`).join(' · ')}`}
    >
      {themeDistribution}
    </ChartCard>
  );
  const investorCard = (no: string) => (
    <ChartCard
      no={no} title="活跃投资机构" sub={`按参与样本交易笔数排名${invAll ? '（全部）' : ' TOP10'}`}
      open={chartOpen(no)} onToggle={isMobile ? () => toggleChart(no) : undefined}
      note="仅统计已披露机构 · 同一机构跨多笔重复计数"
      rootRef={invCardRef}
    >
      {investorDistribution}
    </ChartCard>
  );
  return (
    <>
    {onViewChange && <AnalyticsTypeSwitch view="financing" onChange={onViewChange} />}
    <div className="stats-grid" data-analytics={analyticsProbe}>
      <ChartCard
        no="01" title="交易节奏" sub={`${statsRows.length} 笔`} open={chartOpen('01')}
        onToggle={isMobile ? () => toggleChart('01') : undefined}
        note={rhythmNote}
      >
        <EventRhythmChart
          view="financing"
          rows={statsRows}
          period={filters.period}
          globalSector={filters.track}
          onPeriodChange={(period) => setFilters?.({ ...filters, period })}
        />
      </ChartCard>
      {isMobile ? (
        <>{roundCard('02')}{themeCard('03')}{investorCard('04')}</>
      ) : (
        <>
          <ChartCard
            no="02" title="题材 × 轮次"
            sub={`题材全部时间 · 轮次${roundRangeLabel}`}
            open
            note={`AI4S 细分：${dirs.map((b) => `${b.key} ${b.count}笔`).join(' · ')}`}
          >
            <div className="financing-distribution-grid">
              <section className="financing-theme-panel" aria-label="题材分布">
                <h3>题材分布</h3>
                {themeDistribution}
              </section>
              <section className="financing-round-panel" aria-label="轮次分布">
                <div className="analytics-panel-heading">
                  <h3>轮次分布</h3>
                  {roundTools}
                </div>
                {roundDistribution}
              </section>
            </div>
          </ChartCard>
          {investorCard('03')}
        </>
      )}
    </div>
    {invAll && chartOpen('04') && investors.length > 10 && createPortal(
      <button
        type="button"
        className="collapse-fab investors-collapse-fab"
        onClick={collapseInvestors}
        aria-label="收起机构列表并回到顶部"
      >
        <ChevronUp size={15} strokeWidth={2} aria-hidden="true" />
        收起机构列表
      </button>,
      document.body,
    )}
    </>
  );
}

// ═══ SUMMARY（原“一周速览”）：4 项周度摘要 + 热门板块 + 一行周更总结（点击读周报）═══
type TrendDir = 'up' | 'down' | null;
const trendDir = (cur: number, prev: number): TrendDir => (cur === prev ? null : cur > prev ? 'up' : 'down');
// 与周报文案同口径：整数百分比，以上周为基数；上周为 0 时没有可比的百分比。
const weekChangePct = (cur: number, prev: number): number | null => (prev > 0 ? Math.round((cur / prev - 1) * 100) : null);

function TrendArrow({ dir, pct }: { dir: TrendDir; pct: number | null }) {
  if (!dir) return null;
  const Icon = dir === 'up' ? ArrowUp : ArrowDown;
  const change = pct === null ? '新增' : `${Math.abs(pct)}%`;
  const label = pct === null
    ? '较上周新增'
    : `较上周${dir === 'up' ? '上升' : '下降'} ${change}`;
  return (
    <span className={`week-trend week-trend-${dir}`} role="img" aria-label={label}>
      <Icon size={20} strokeWidth={2.2} aria-hidden="true" />
      <span className="week-trend-pct" aria-hidden="true">{change}</span>
    </span>
  );
}

const WEEK_TICKER_ICONS = { trade: Megaphone, exchange: Landmark, funding: DollarSign };

function heatChangeLabel(trend: HeatTrend, pct: number | null): string {
  if (pct === null) return '较上周新增';
  if (pct === 0) return '与上周持平';
  return `较上周${trend === 'up' ? '上升' : '下降'} ${Math.abs(pct)}%`;
}

function HeatChange({ trend, pct }: { trend: HeatTrend; pct: number | null }) {
  const text = pct === null ? '新增' : pct === 0 ? '0%' : `${pct > 0 ? '+' : '-'}${Math.abs(pct)}%`;
  return (
    <span className="heat-change" role="img" aria-label={heatChangeLabel(trend, pct)}>
      {text}
    </span>
  );
}

type TransactionHeatItem = TransactionThemeHeat | TransactionThemeHeatChild;

function HeatTypeBreakdown({ item, view }: { item: TransactionHeatItem; view: WorkbenchView }) {
  const { financing, ipo, ma } = item.byType;
  return (
    <>
      {(view === 'overview' || view === 'financing') && (
        <div><span>股权融资 · {financing.count} 笔</span><b>{moneyShort(financing.usdM)}</b></div>
      )}
      {(view === 'overview' || view === 'ipo') && (
        <div><span>IPO · {ipo.count} 笔</span><b>发行募资 {moneyShort(ipo.usdM)}</b></div>
      )}
      {(view === 'overview' || view === 'ma') && (
        <>
          <div><span>收并购</span><b>{ma.count} 笔</b></div>
          <div className="heat-tooltip-sub"><span>公司并购公告对价</span><b>{moneyShort(ma.companyUsdM)}</b></div>
          <div className="heat-tooltip-sub"><span>资产 / BD 确定付款</span><b>{moneyShort(ma.assetUsdM)}</b></div>
        </>
      )}
    </>
  );
}

function heatTypeAria(item: TransactionHeatItem, view: WorkbenchView): string {
  const { financing, ipo, ma } = item.byType;
  const parts: string[] = [];
  if (view === 'overview' || view === 'financing') parts.push(`股权融资 ${financing.count} 笔，融资额 ${moneyShort(financing.usdM)}`);
  if (view === 'overview' || view === 'ipo') parts.push(`IPO ${ipo.count} 笔，发行募资 ${moneyShort(ipo.usdM)}`);
  if (view === 'overview' || view === 'ma') {
    parts.push(`收并购 ${ma.count} 笔，公司并购公告对价 ${moneyShort(ma.companyUsdM)}，资产/BD 确定付款 ${moneyShort(ma.assetUsdM)}`);
  }
  return parts.join('；');
}

function ThemeHeatStrip({ themes, active, view, onSelect }: {
  themes: TransactionThemeHeat[];
  active: string;
  view: WorkbenchView;
  onSelect: (theme: string) => void;
}) {
  const [tip, setTip] = useState<{ item: TransactionHeatItem; label: string; x: number; y: number } | null>(null);
  const showTip = (theme: TransactionThemeHeat, x: number, y: number) => setTip({ item: theme, label: theme.key, x, y });
  const showChildTip = (theme: TransactionThemeHeat, row: TransactionThemeHeatChild, x: number, y: number) => {
    const label = row.label ?? '其他';
    setTip({ item: row, label: `${theme.key} · ${label}`, x, y });
  };
  return (
    <>
    <div className="week-heat">
      <div className="week-heat-head">
        <span className="week-label week-heat-title">热门板块</span>
        <span className="week-heat-swipe" aria-hidden="true">左右滑动查看<ChevronRight size={13} strokeWidth={1.8} /></span>
      </div>
      <div className="week-heat-scroll">
        {themes.length === 0 && <div className="week-heat-empty">当前筛选本周暂无交易</div>}
        {themes.length > 0 && (
        <div
          className="week-heat-strip"
          data-has-selection={themes.some((theme) => theme.key === active) ? 'true' : undefined}
          role="group"
          aria-label="本期题材板块交易周环比热力图，面积表示本周交易笔数，绿涨红跌"
        >
          {themes.map((theme) => {
            const level = changeHeatLevel(theme.changePct);
            const children = theme.children;
            const selected = active === theme.key;
            const childNotes = children?.map((row) => (
              `${row.label ?? '其余'} ${row.count} 笔，${heatChangeLabel(row.trend, row.changePct)}`
            )).join('、');
            const label = `${theme.key}，本周交易 ${theme.count} 笔，上周 ${theme.prevCount} 笔，${heatChangeLabel(theme.trend, theme.changePct)}；${heatTypeAria(theme, view)}${childNotes ? `；${childNotes}` : ''}。点击${selected ? '取消筛选' : '筛选'}交易`;
            return (
              <button
                key={theme.key}
                type="button"
                className={`heat-tile${children ? ' has-rows' : ''}${selected ? ' heat-selected' : ''}`}
                data-trend={theme.trend}
                data-heat={level}
                style={{ flexGrow: theme.weight, flexBasis: 0 }}
                onClick={() => onSelect(theme.key)}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') showTip(theme, event.clientX + 12, event.clientY + 12);
                }}
                onPointerMove={(event) => {
                  if (event.target instanceof Element && event.target.closest('.heat-row')) return;
                  if (event.pointerType === 'mouse') showTip(theme, event.clientX + 12, event.clientY + 12);
                }}
                onPointerLeave={() => setTip(null)}
                onFocus={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  showTip(theme, rect.left + 8, rect.bottom + 8);
                }}
                onBlur={() => setTip(null)}
                aria-pressed={selected}
                aria-label={label}
              >
                <span className="heat-tile-head">
                  <span className="heat-tile-name">{theme.key}</span>
                  <HeatChange trend={theme.trend} pct={theme.changePct} />
                </span>
                {children && (
                  <span className="heat-tile-rows">
                    {children.map((row) => (
                      <span
                        key={row.key}
                        className={`heat-row${row.label ? '' : ' heat-row-unlabeled'}`}
                        data-trend={row.trend}
                        data-heat={changeHeatLevel(row.changePct)}
                        style={{ flexGrow: row.weight, flexBasis: 0 }}
                        onPointerEnter={(event) => {
                          if (event.pointerType === 'mouse') showChildTip(theme, row, event.clientX + 12, event.clientY + 12);
                        }}
                        onPointerMove={(event) => {
                          if (event.pointerType === 'mouse') showChildTip(theme, row, event.clientX + 12, event.clientY + 12);
                        }}
                      >
                        {row.label && <span className="heat-row-label">{row.label}</span>}
                        <HeatChange trend={row.trend} pct={row.changePct} />
                      </span>
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        )}
      </div>
    </div>
    {tip && createPortal(
      <div className="heat-tooltip" role="status" style={{ left: Math.max(8, Math.min(tip.x, window.innerWidth - 250)), top: Math.max(8, Math.min(tip.y, window.innerHeight - 300)) }}>
        <div className="heat-tooltip-head"><b>{tip.label}</b><span>{tip.item.count} 笔</span></div>
        <div><span>本周交易</span><b>{tip.item.count} 笔</b></div>
        <div><span>上周交易</span><b>{tip.item.prevCount} 笔</b></div>
        <div><span>环比</span><b>{tip.item.changePct === null ? '新增' : `${tip.item.changePct > 0 ? '+' : ''}${tip.item.changePct}%`}</b></div>
        <HeatTypeBreakdown item={tip.item} view={view} />
        {tip.item.prevCount > 0 && tip.item.prevCount < 3 && <span className="heat-low-base">低基数，幅度仅供参考</span>}
      </div>, document.body,
    )}
    </>
  );
}

export function WeekGlanceCard({ onSelect, filter, rows = DEALS, view, onViewChange, onOpenProcess, onTheme, onOpenArticle, onOpenArticles }: {
  onSelect: (d: Deal) => void;
  filter: string;
  rows?: Deal[];
  view: WorkbenchView;
  onViewChange: (view: WorkbenchView) => void;
  onOpenProcess: () => void;
  onTheme: (t: string) => void;
  onOpenArticle: (id: string) => void;
  onOpenArticles: () => void;
}) {
  const g = useMemo(() => transactionWeekGlance(rows, view === 'overview' ? 'all' : view), [rows, view]);
  const heat = useMemo(() => transactionThemeHeat(rows, view === 'overview' ? 'all' : view), [rows, view]);
  const ticker = useMemo(() => weeklyTickerArticles(g), [g]);
  const tickerKey = ticker.map((a) => `${a.id}:${a.headline}`).join('|');
  const [tickIndex, setTickIndex] = useState(0);
  const [tickerPaused, setTickerPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReducedMotion(mq.matches);
    apply();
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, []);

  // 三篇文章共用一行轮播，每 5 秒滚动替换；鼠标悬停或键盘聚焦时暂停，方便阅读和点击。
  useEffect(() => {
    if (ticker.length < 2 || tickerPaused || reducedMotion) return;
    const timer = window.setInterval(() => {
      setTickIndex((i) => (i + 1) % ticker.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [ticker.length, tickerKey, tickerPaused, reducedMotion]);

  const { topDeal } = g;
  const dmy = (iso: string) => iso.slice(5).replace('-', '/');
  const active = ticker[Math.min(tickIndex, Math.max(0, ticker.length - 1))];
  const ActiveIcon = active ? (WEEK_TICKER_ICONS[active.kind] ?? Megaphone) : Megaphone;
  const topDealMeta = topDeal
    ? view === 'ipo' ? eventStatusLabel(topDeal)
      : view === 'ma' ? `${maSubtypeLabel(topDeal.eventSubtype)} · ${topDeal.counterparty ?? '未披露'}`
        : topDeal.round
    : '';
  const topDealAmount = topDeal ? (view === 'financing' ? countedAmount(topDeal) : eventAmountUSDm(topDeal)) : 0;
  return (
    <section className="section week-band" aria-labelledby="week-title">
      <div className="week-head">
        <div className="week-heading">
          <h2 id="week-title" className="week-title">SUMMARY</h2>
          <span className="week-range">{dmy(g.weekStart)}–{dmy(g.weekEnd)}</span>
        </div>
        <WorkbenchNav view={view} onChange={onViewChange} />
      </div>
      {active && (
        <div
          className="week-ticker"
          onPointerEnter={() => setTickerPaused(true)}
          onPointerLeave={() => setTickerPaused(false)}
          onFocusCapture={() => setTickerPaused(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTickerPaused(false);
          }}
        >
          <button
            type="button"
            className="week-ticker-main"
            onClick={() => onOpenArticle(active.id)}
            aria-haspopup="dialog"
            aria-label={`${active.label}：${active.headline}，打开文章`}
          >
            <ActiveIcon className="week-ticker-icon" size={16} strokeWidth={1.9} aria-hidden="true" />
            <span className={`week-ticker-tag week-ticker-tag-${active.kind}`}>{active.label}</span>
            <span key={active.id} className="week-ticker-copy">
              <span className="week-ticker-headline">{active.headline}</span>
            </span>
          </button>
          <button type="button" className="week-archive-cta" onClick={onOpenArticles} aria-haspopup="dialog">
            行业动态
          </button>
        </div>
      )}
      <div className="week-cards">
        <div className="week-card">
          <span className="week-label">本周交易</span>
          <span className="week-value week-value-trend">
            <span className="week-value-txt">{g.count} 笔</span>
            <TrendArrow dir={trendDir(g.count, g.prevCount)} pct={weekChangePct(g.count, g.prevCount)} />
          </span>
        </div>
        {view === 'overview' && (
          <>
            <div className="week-card">
              <span className="week-label">股权融资 <span className="amount-badge amount-estimated">含估算</span></span>
              <span className="week-value week-value-trend">
                <span className="week-value-txt">≈{moneyShort(g.usdM)}</span>
                <TrendArrow dir={trendDir(g.usdM, g.prevUsdM)} pct={weekChangePct(g.usdM, g.prevUsdM)} />
              </span>
              <span className="week-sub">中位数 {moneyShort(g.medianUsdM)}</span>
            </div>
            <div className="week-card">
              <span className="week-label">IPO 发行募资</span>
              <span className="week-value week-value-trend">
                <span className="week-value-txt">≈{moneyShort(g.ipoUsdM)}</span>
                <TrendArrow dir={trendDir(g.ipoUsdM, g.prevIpoUsdM)} pct={weekChangePct(g.ipoUsdM, g.prevIpoUsdM)} />
              </span>
              <button type="button" className="week-sub week-sub-link" onClick={onOpenProcess} disabled={g.inProgressCount === 0}
                aria-label={`查看本周 ${g.inProgressCount} 笔 IPO 进程中项目`}>{g.inProgressCount} 笔进程中</button>
            </div>
            <div className="week-card">
              <span className="week-label">公司并购公告对价</span>
              <span className="week-value week-value-trend">
                <span className="week-value-txt">≈{moneyShort(g.companyMaUsdM)}</span>
                <TrendArrow dir={trendDir(g.companyMaUsdM, g.prevCompanyMaUsdM)} pct={weekChangePct(g.companyMaUsdM, g.prevCompanyMaUsdM)} />
              </span>
              <span className="week-sub">资产/BD {moneyShort(g.assetMaUsdM)} 另列</span>
            </div>
          </>
        )}
        {view === 'financing' && (
          <>
            <div className="week-card">
              <span className="week-label">交易金额 <span className="amount-badge amount-estimated">含估算</span></span>
              <span className="week-value week-value-trend">
                <span className="week-value-txt">≈{moneyShort(g.usdM)}</span>
                <TrendArrow dir={trendDir(g.usdM, g.prevUsdM)} pct={weekChangePct(g.usdM, g.prevUsdM)} />
              </span>
              <span className="week-sub">中位数 {moneyShort(g.medianUsdM)}</span>
            </div>
            <div className="week-card">
              <span className="week-label">剔除最大单笔后金额</span>
              <span className="week-value">≈{moneyShort(g.exMaxUsdM)}</span>
              <span className="week-sub">Top1 {Math.round(g.top1Share * 100)}% · Top5 {Math.round(g.top5Share * 100)}%</span>
            </div>
          </>
        )}
        {view === 'ipo' && (
          <>
            <div className="week-card">
              <span className="week-label">IPO 发行募资</span>
              <span className="week-value week-value-trend">
                <span className="week-value-txt">≈{moneyShort(g.ipoUsdM)}</span>
                <TrendArrow dir={trendDir(g.ipoUsdM, g.prevIpoUsdM)} pct={weekChangePct(g.ipoUsdM, g.prevIpoUsdM)} />
              </span>
              <span className="week-sub">仅已定价 / 已上市计入</span>
            </div>
            <button type="button" className="week-card week-card-btn" onClick={onOpenProcess} disabled={g.inProgressCount === 0}
              aria-label={`查看本周 ${g.inProgressCount} 笔 IPO 进程中项目`}>
              <span className="week-label">进程中</span>
              <span className="week-value week-value-trend">
                <span className="week-value-txt">{g.inProgressCount} 笔</span>
                <TrendArrow dir={trendDir(g.inProgressCount, g.prevInProgressCount)} pct={weekChangePct(g.inProgressCount, g.prevInProgressCount)} />
              </span>
              <span className="week-sub">递表 / 聆讯 / 招股等</span>
            </button>
          </>
        )}
        {view === 'ma' && (
          <>
            <div className="week-card">
              <span className="week-label">公司并购公告对价</span>
              <span className="week-value week-value-trend">
                <span className="week-value-txt">≈{moneyShort(g.companyMaUsdM)}</span>
                <TrendArrow dir={trendDir(g.companyMaUsdM, g.prevCompanyMaUsdM)} pct={weekChangePct(g.companyMaUsdM, g.prevCompanyMaUsdM)} />
              </span>
              <span className="week-sub">不含资产 / 管线 BD</span>
            </div>
            <div className="week-card">
              <span className="week-label">资产 / BD 确定付款</span>
              <span className="week-value week-value-trend">
                <span className="week-value-txt">≈{moneyShort(g.assetMaUsdM)}</span>
                <TrendArrow dir={trendDir(g.assetMaUsdM, g.prevAssetMaUsdM)} pct={weekChangePct(g.assetMaUsdM, g.prevAssetMaUsdM)} />
              </span>
              <span className="week-sub">里程碑与潜在总额另列</span>
            </div>
          </>
        )}
        {view !== 'overview' && topDeal && (
          <button
            type="button"
            className="week-card week-card-btn"
            onClick={() => onSelect(topDeal)}
          >
            <span className="week-label">
              最大单笔<ChevronRight size={12} strokeWidth={1.8} className="week-arrow" aria-hidden="true" />
            </span>
            <span className="week-value">{moneyShort(topDealAmount)}</span>
            <span className="week-sub">{topDeal.co} · {topDealMeta}</span>
          </button>
        )}
        {view !== 'overview' && !topDeal && <div className="week-card"><span className="week-label">最大单笔</span><span className="week-value">—</span></div>}
      </div>
      <ThemeHeatStrip themes={heat} active={filter} view={view} onSelect={onTheme} />
    </section>
  );
}

// ═══ 一级市场交易 ════════════════════════════════════════════════════════════
// 一级分类页签。RUA 只是 Physical AI 的方向细分，不单独占用一级赛道页签。
const THEME_TABS = ['全部', 'AI4S', 'Physical AI', '大健康', '生物科技', '脑机接口', 'AI4AI', '具身智能'] as const;
// deal flow 默认显示条数，其余经「更多」展开
const DEFAULT_COUNT = 20;
function matchThemeTab(d: Deal, f: string): boolean {
  if (f === '全部') return true;
  return dealTheme(d) === f;
}

export function DealsPanel({ onSelect, selected, filter, setFilter, onList }: {
  onSelect: (d: Deal) => void; selected: number | null;
  filter: string; setFilter: (f: string) => void;
  onList?: (rows: Deal[]) => void;
}) {
  const [mkt, setMkt] = useState<'全部' | 'CN' | 'US'>('全部');
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  // 全量筛选结果（题材/市场/搜索，不含显示条数截断）——弹窗左右切换的遍历域
  const all = useMemo(() => {
    let r = [...DEALS].sort((a, b) => b.date.localeCompare(a.date));
    // 有搜索词时全库检索：忽略题材页签与市场筛选
    const q = query.trim().toLowerCase();
    if (q) {
      return r.filter((d) =>
        d.co.toLowerCase().includes(q) || d.investors.toLowerCase().includes(q) ||
        d.inv.some((n) => n.toLowerCase().includes(q)) || themeLabel(d).toLowerCase().includes(q) ||
        (d.dir ?? '').includes(query.trim()) || (d.progress ?? '').includes(query.trim())
      );
    }
    if (filter !== '全部') r = r.filter((d) => matchThemeTab(d, filter));
    if (mkt !== '全部') r = r.filter((d) => d.mkt === mkt || d.mkt.includes(mkt));
    return r;
  }, [filter, mkt, query]);
  // 默认只显示最新 20 笔，更早的经「更多」展开；搜索时直接给全量结果
  const rows = useMemo(
    () => (showAll || query.trim() ? all : all.slice(0, DEFAULT_COUNT)),
    [all, showAll, query],
  );
  const hiddenCount = all.length - rows.length;
  const totalUSDmRows = all.reduce((s, d) => s + d.amtUSDm, 0);
  // 移动端金额细金条：相对当前可见列表最大单笔（同屏可比）
  const maxRowUSDm = Math.max(1, ...rows.map((d) => d.amtUSDm));
  // 展开后按钮会随长列表落到屏幕外：给用户一个始终可见的收起入口，收回时回到列表顶部。
  const collapseDeals = () => {
    setShowAll(false);
    window.requestAnimationFrame(() => {
      panelRef.current?.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  // 移动端：题材 7 页签 + 市场 3 页签收进一行筛选按钮，点开才显示
  const [mFilterOpen, setMFilterOpen] = useState(false);
  const [mFilterUp, setMFilterUp] = useState(false);
  const mFilterRef = useRef<HTMLDivElement>(null);
  const filterSummary = filter === '全部'
    ? (mkt === '全部' ? '全部' : mkt)
    : `${filter}${mkt === '全部' ? '' : ` · ${mkt}`}`;
  const tabsNote = `${query.trim() ? '全库搜索 · ' : ''}${all.length} 笔 · 合计 ≈ $${(totalUSDmRows / 1000).toFixed(1)}B`;
  // 移动端筛选抽屉：选择或点空白 / 滚动 / Esc 收起；空间不足时向上展开
  useEffect(() => {
    if (!mFilterOpen) return;
    const onDown = (ev: PointerEvent) => {
      const anchor = mFilterRef.current;
      if (anchor && ev.target instanceof Node && anchor.contains(ev.target)) return;
      setMFilterOpen(false);
      shieldNextClick();
    };
    const close = () => setMFilterOpen(false);
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setMFilterOpen(false); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [mFilterOpen]);
  const toggleMFilter = () => {
    if (mFilterOpen) {
      setMFilterOpen(false);
      return;
    }
    const r = mFilterRef.current?.getBoundingClientRect();
    const below = r ? window.innerHeight - r.bottom : 0;
    setMFilterUp(!!r && below < 320 && r.top > below);
    setMFilterOpen(true);
  };
  // 全量筛选列表上抛：详情弹窗左右切换可切到未展开的项目（本质全项目可切换）
  useEffect(() => { onList?.(all); }, [all, onList]);
  const handleRowClick = (d: Deal) => {
    onSelect(d);
  };
  return (
    <div className="panel" ref={panelRef}>
      <div className="search-box">
        <Search size={15} className="search-ico" aria-hidden="true" />
        <input
          className="deal-search"
          placeholder="搜索"
          aria-label="搜索项目 / 机构"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          spellCheck={false}
        />
      </div>
      <div className="m-filter-row">
        <div className="m-filter-anchor" ref={mFilterRef}>
          <button
            type="button" className="m-filter-btn" onClick={toggleMFilter}
            aria-expanded={mFilterOpen} aria-controls="m-filter-drawer" aria-haspopup="dialog"
            aria-label="筛选题材板块与市场"
          >
            <Filter size={13} aria-hidden="true" />
            <span>{filterSummary}</span>
            <ChevronDown size={13} className={mFilterOpen ? 'm-filter-chev-open' : ''} aria-hidden="true" />
          </button>
          {mFilterOpen && isMobile && (
            <div
              id="m-filter-drawer"
              className={`m-filter-pop${mFilterUp ? ' m-filter-pop-up' : ''}`}
              role="dialog" aria-label="筛选交易"
            >
              <div className="m-filter-pop-head">
                <span className="m-filter-pop-title">筛选交易</span>
              </div>
              <div className="m-filter-group">
                <span className="m-filter-group-label">题材板块</span>
                <div className="m-filter-opts">
                  {THEME_TABS.map((t) => (
                    <button
                      key={t} type="button"
                      className={`m-filter-opt${filter === t ? ' m-filter-opt-on' : ''}`}
                      aria-pressed={filter === t}
                      onClick={() => { setFilter(t); setMFilterOpen(false); }}
                    >{t}</button>
                  ))}
                </div>
              </div>
              <div className="m-filter-group">
                <span className="m-filter-group-label">市场</span>
                <div className="m-filter-opts">
                  {(['全部', 'CN', 'US'] as const).map((t) => (
                    <button
                      key={t} type="button"
                      className={`m-filter-opt${mkt === t ? ' m-filter-opt-on' : ''}`}
                      aria-pressed={mkt === t}
                      onClick={() => { setMkt(t); setMFilterOpen(false); }}
                    >{t}</button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
        <span className="tabs-note tabs-note-m">{tabsNote}</span>
      </div>
      <div className="tabs-wrap">
        <div className="tabs" style={{ flexWrap: 'wrap' }}>
          {THEME_TABS.map((t) => (
            <button
              key={t} className={`tab ${filter === t ? 'tab-on' : ''}`}
              onClick={() => { setFilter(t); setMFilterOpen(false); }}
            >{t}</button>
          ))}
        </div>
        <div className="tabs">
          {(['全部', 'CN', 'US'] as const).map((t) => (
            <button
              key={t} className={`tab ${mkt === t ? 'tab-on' : ''}`}
              onClick={() => { setMkt(t); setMFilterOpen(false); }}
            >{t}</button>
          ))}
          <span className="tabs-note tabs-note-d">{tabsNote}</span>
        </div>
      </div>
      <div className="thead">
        <span className="c-date">日期</span><span className="c-co">公司</span>
        <span className="c-mkt">市场</span><span className="c-round">轮次</span>
        <span className="c-theme">题材板块</span><span className="c-amt">融资金额</span>
        <span className="c-val">本轮估值</span>
      </div>
      <div className="tbody">
        {rows.map((d) => {
          const v = dealValuation(d);
          const themeTxt = themeLabel(d);
          const amtTxt = formatMoney(d.amt);
          const valTxt = `${v.short}${v.estimated ? '*' : ''}`;
          const barW = Math.max(1.5, (d.amtUSDm / maxRowUSDm) * 100);
          return (
            <div
              key={d.id}
              className={`trow ${selected === d.id ? 'trow-on' : ''}`}
              data-theme-filter-keep
              onClick={() => handleRowClick(d)}
            >
              <span className="c-date" style={{ color: GRAY }}>{dealDateLabel(d)}</span>
              <span className="c-co ellipsis" style={{ color: IVORY }}>{d.co}</span>
              <span className="c-mkt" style={{ color: GRAY }}>{d.mkt}</span>
              <span className="c-round ellipsis" style={{ color: IVORY }}>{d.round}</span>
              <span className="c-theme ellipsis">{themeTxt}</span>
              <span className="c-amt num ellipsis" style={{ color: IVORY }}>{amtTxt}</span>
              <span className="c-val num ellipsis" style={{ color: v.estimated ? IVORY : GOLD }}>{valTxt}</span>
              {/* 移动端 OKX 式两行行：公司+金额 / 轮次·题材·日期+估值 / 金额细金条（桌面隐藏） */}
              <div className="trow-m">
                <div className="trow-m-main">
                  <span className="trow-m-co ellipsis" style={{ color: IVORY }}>{d.co}</span>
                  <span className="trow-m-amt" style={{ color: IVORY }}>{amtTxt}</span>
                </div>
                <div className="trow-m-meta">
                  <span className="trow-m-round">{d.round}</span>
                  <span className="trow-m-sep" aria-hidden="true">·</span>
                  <span className="trow-m-theme ellipsis">{themeTxt}</span>
                  <span className="trow-m-sep" aria-hidden="true">·</span>
                  <span className="trow-m-date">{dealDateLabel(d).slice(5)}</span>
                  <span className={`trow-m-val${v.estimated ? ' trow-m-val-est' : ''}`}>
                    估值 {v.short}{v.estimated ? '*' : ''}
                  </span>
                </div>
                <span className="trow-amtbar" aria-hidden="true"><i style={{ width: `${barW}%` }} /></span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="panel-foot" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
        {(hiddenCount > 0 || showAll) && (
          <button
            className="more-btn" onClick={() => (showAll ? collapseDeals() : setShowAll(true))} aria-expanded={showAll}
            aria-label={showAll ? '收起交易列表' : '展开全部交易'}
          >
            {showAll ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>
        )}
      </div>
      {showAll && !query.trim() && all.length > DEFAULT_COUNT && createPortal(
        <button
          type="button"
          className="collapse-fab deals-collapse-fab"
          onClick={collapseDeals}
          aria-label="收起交易列表并回到顶部"
        >
          <ChevronUp size={15} strokeWidth={2} aria-hidden="true" />
          收起交易列表
        </button>,
        document.body,
      )}
    </div>
  );
}

// ═══ 交易详情 ═══════════════════════════════════════════════════════════════
export function DetailPanel({ deal }: { deal: Deal | null }) {
  if (!deal) {
    return (
      <div className="panel detail">
        <div className="dsec-label">交易详情</div>
        <div style={{ color: GRAY, marginTop: 10 }}>点击「一级市场交易」中任意一笔查看详情</div>
      </div>
    );
  }
  const v = dealValuation(deal);
  const displayAmount = eventAmountDisplay(deal);
  const amtFmt = displayAmount.text;
  const amtParts = splitTrailingNote(amtFmt);
  const status = amountStatus(deal);
  const plainUsd = displayAmount.usdM === null ? '' : `$${displayAmount.usdM}M`;
  const amtSub = `≈${plainUsd}`;
  // 与下方 ≈$xxxM 重复的币种换算注释不重复挂图标；其余口径一律收进 ⓘ 气泡
  const amtNote = amtParts.main === plainUsd ? amtParts.note : undefined;
  const roundParts = splitTrailingNote(deal.round);
  const valNote = v.estimated ? undefined : splitTrailingNote(v.text).note;
  const eventType = dealEventType(deal);
  const amountLabel = eventType === 'ipo' ? 'IPO 发行募资' : eventType === 'ma' ? '公告对价 / 确定付款' : '融资金额';
  const usdDetail = (value?: number) => value === undefined ? '未披露' : formatMoney(`$${value.toFixed(1)}M`);
  const eventTerms = eventType === 'ipo' ? [
    { label: '交易所 / 代码', value: `${deal.exchange ?? '未披露'}${deal.ticker ? ` / ${deal.ticker}` : ''}`, Icon: Landmark },
    { label: '交易进程', value: eventStatusLabel(deal), Icon: Activity },
  ] : eventType === 'ma' ? [
    { label: '事件子类型', value: maSubtypeLabel(deal.eventSubtype), Icon: Building2 },
    { label: '交易进程', value: eventStatusLabel(deal), Icon: Activity },
    { label: '交易对手方', value: deal.counterparty ?? '未披露', Icon: Handshake },
    { label: '标的资产 / 管线', value: deal.targetAsset ?? '公司股权 / 控制权', Icon: Package },
  ] : [];
  const extraMaTerms = eventType === 'ma' ? [
    ['首付款', usdDetail(deal.upfrontUSDm)],
    ['确定近期付款', usdDetail(deal.nearTermUSDm)],
    ['或有里程碑', usdDetail(deal.milestoneUSDm)],
    ['现金 / 股票对价', `${usdDetail(deal.cashUSDm)} / ${usdDetail(deal.stockUSDm)}`],
    ['销售分成', deal.royalties ?? '未披露'],
    ['权益地区', deal.territories?.join('、') || '未披露'],
  ] : [];
  const secondaryUrl = eventType === 'ipo' ? secondaryMarketUrl(deal) : null;
  const secondarySource = secondaryUrl?.includes('coinglass.com') ? 'Coinglass' : secondaryUrl?.includes('stockanalysis.com') ? 'StockAnalysis' : '东方财富';
  return (
    <div className="panel detail">
      <div className="detail-co">{deal.co}</div>
      <div className="detail-meta">
        <span>{deal.mkt}</span><i>·</i><span>{themeLabel(deal)}</span><i>·</i><span>{dealDateLabel(deal)}</span><i>·</i>
        <span className="detail-round">
          {eventType === 'ipo' ? 'IPO' : roundParts.main}
          {eventType !== 'ipo' && roundParts.note && <InfoTip small label="轮次补充说明">{roundParts.note}</InfoTip>}
          {eventType === 'ma' && <InfoTip small label="完整收并购条款"><span className="event-extra-terms">{extraMaTerms.map(([label, value]) => <span className="event-extra-row" key={label}><span>{label}</span><strong>{value}</strong></span>)}</span></InfoTip>}
        </span>
      </div>
      <div className="detail-figures">
        <div className="dfig">
          <div className="dfig-label">{amountLabel} <span className={`amount-badge amount-${status}`}>{status === 'disclosed' ? '公开披露' : status === 'estimated' ? '估算' : '未披露'}</span></div>
          <div className="dfig-val">
            {amtParts.main}
            {amtNote && <InfoTip small label="融资金额口径">{amtNote}</InfoTip>}
          </div>
          {displayAmount.usdM !== null && status !== 'undisclosed' && amtParts.main !== plainUsd && <div className="dfig-sub">{amtSub}</div>}
        </div>
        {eventType === 'financing' ? (
          <div className="dfig">
            <div className="dfig-label">本轮估值</div>
            <div className="dfig-val dfig-val-bold" style={{ color: v.estimated ? IVORY : GOLD }}>
              {v.short}
              {valNote && <InfoTip small label="本轮估值口径">{valNote}</InfoTip>}
            </div>
          </div>
        ) : (
          <div className="dfig">
            <div className="dfig-label">{eventType === 'ipo' ? '发行价格' : '潜在总额（非确定付款）'}</div>
            <div className="dfig-val dfig-val-bold" style={{ color: GOLD }}>
              {eventType === 'ipo' ? deal.offerPrice ?? '未披露' : usdDetail(deal.potentialTotalUSDm)}
            </div>
          </div>
        )}
      </div>
      {eventTerms.length > 0 && (
        <div className="event-terms" aria-label="事件条款">
          {eventTerms.map(({ label, value, Icon }) => <div className="event-term" key={label}><span className="event-term-label" aria-label={label}><Icon size={15} strokeWidth={1.8} /><span className="sr-only">{label}</span></span><strong>{value}</strong></div>)}
          {eventType === 'ipo' && (
            <div className="event-term"><span className="event-term-label" aria-label="二级市场"><ChartLine size={15} strokeWidth={1.8} /><span className="sr-only">二级市场</span></span>{secondaryUrl
              ? <a className="newslink" href={secondaryUrl} target="_blank" rel="noopener noreferrer" aria-label={`在${secondarySource}查看 ${deal.ticker} 的二级市场行情与市值（新窗口打开）`}>{secondarySource} {deal.ticker} ↗</a>
              : <strong>{deal.status === 'listed' ? '行情链接未披露' : '尚未上市，暂无二级市场交易'}</strong>}</div>
          )}
        </div>
      )}
      {eventType === 'financing' && <div className="dsec"><div className="dsec-label">本轮参与机构</div><div className="dsec-body">{deal.investors}</div></div>}
      <div className="dsec">
        <div className="dsec-label">{eventType === 'ma' ? '被收购方业务发展情况' : '项目发展情况'}</div>
        <div className="dsec-body project-progress-full">{deal.progress}</div>
        {deal.site && (
          <div className="dsec-body" style={{ marginTop: 6 }}>
            <a href={deal.site} target="_blank" rel="noreferrer" className="newslink detail-icon-link" aria-label="公司官网（新窗口打开）"><Globe2 size={15} aria-hidden="true" /></a>
          </div>
        )}
      </div>
      <HistorySection deal={deal} />
      <div className="dsec">
        <div className="dsec-label">数据来源链接</div>
        {deal.links.length === 0 && <div className="dsec-body" style={{ color: GRAY }}>暂无公开链接（统计口径样本）</div>}
        {deal.links.map((l) => (
          <div key={l.url} className="dsec-body">
            <a href={l.url} target="_blank" rel="noreferrer" className="newslink detail-source-link"><Link2 size={13} aria-hidden="true" /><span>{l.label}</span></a>
          </div>
        ))}
      </div>
      <div className="panel-foot detail-foot">
        <InfoTip label="数据说明" up>公开披露整理 · 数据截止 {DATA_ASOF} · 非投资建议</InfoTip>
      </div>
    </div>
  );
}

// 历史融资：仅展示本轮之前的早期融资，按时间从早到晚排列，轮次文字可点击跳转对应来源
function HistorySection({ deal }: { deal: Deal }) {
  const items = useMemo(() => priorHistory(deal), [deal]);
  // 历史融资默认收起（只留标题 + 条数），点开才展开时间轴
  const [open, setOpen] = useState(false);

  return (
    <div className={`dsec hist-sec${open ? ' hist-sec-open' : ''}`}>
      <button
        type="button" className="hist-toggle" onClick={() => setOpen(!open)}
        aria-expanded={open} aria-controls="hist-list"
      >
        <span className="dsec-label hist-toggle-label">历史融资</span>
        <span className="hist-count">{items.length} 条</span>
        <ChevronDown size={14} className={`hist-chev${open ? ' hist-chev-open' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div id="hist-list">
          {items.length === 0 && (
            <div className="dsec-body" style={{ color: GRAY }}>暂无更早公开融资记录</div>
          )}
          <div className="hist-list">
            {items.map((h, i) => {
              const hv = histValuation(h);
              return (
                <div key={`${h.date}-${h.round}-${i}`} className="hist-item">
                  <span className="hist-date">{h.date}</span>
                  <span className="hist-dot" aria-hidden="true" />
                  <div className="hist-body">
                    {h.url ? (
                      <a href={h.url} target="_blank" rel="noreferrer" className="hist-round newslink">{h.round}</a>
                    ) : (
                      <span className="hist-round">{h.round}</span>
                    )}
                    <span className={hv.estimated ? 'hist-val est' : hv.unavailable ? 'hist-val unavailable' : 'hist-val'}>
                      {hv.text}
                    </span>
                    <span className="hist-sep">·</span>
                    <span className="hist-inv">{h.investors}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ═══ 数据源说明 ══════════════════════════════════════════════════════════════
export function DataSourcePanel({ view = 'overview', rows = DEALS }: { view?: WorkbenchView; rows?: Deal[] }) {
  const included = statisticDeals().length;
  const ipoCount = DEALS.filter((deal) => dealEventType(deal) === 'ipo').length;
  const maCount = DEALS.filter((deal) => dealEventType(deal) === 'ma').length;
  const formalIpo = rows.filter((deal) => dealEventType(deal) === 'ipo' && (deal.status === 'priced' || deal.status === 'listed'));
  const activeMa = rows.filter((deal) => dealEventType(deal) === 'ma' && deal.status !== 'terminated');
  const companyMaUSDm = activeMa.filter((deal) => ['company_acquisition', 'merger'].includes(deal.eventSubtype ?? ''))
    .reduce((sum, deal) => sum + eventAmountUSDm(deal), 0);
  const assetMaUSDm = activeMa.filter((deal) => !['company_acquisition', 'merger'].includes(deal.eventSubtype ?? ''))
    .reduce((sum, deal) => sum + eventAmountUSDm(deal), 0);
  const currentMetric = view === 'ipo'
    ? `正式 IPO ${formalIpo.length} 笔 · 发行募资 ${formatMoney(`$${formalIpo.reduce((sum, deal) => sum + eventAmountUSDm(deal), 0).toFixed(1)}M`)}`
    : view === 'ma'
      ? `活跃收并购 ${activeMa.length} 笔 · 公司对价 ${formatMoney(`$${companyMaUSDm.toFixed(1)}M`)} · 资产/BD ${formatMoney(`$${assetMaUSDm.toFixed(1)}M`)}`
      : view === 'financing'
        ? `融资统计样本 ${statisticDeals(rows).length} 笔`
        : '各类型金额独立汇总，不跨类型混算';
  return (
    <div className="panel detail">
      <div className="dsec">
        <div className="dsec-label">当前视图 · {WORKBENCH_LABELS[view]}</div>
        <div className="dsec-body">当前筛选 <b style={{ color: GOLD }}>{rows.length}</b> 条原始事件 · {currentMetric}</div>
      </div>
      <div className="dsec">
        <div className="dsec-label">数据集</div>
        <div className="dsec-body">
          保留 <b style={{ color: GOLD }}>{DEALS.length}</b> 条原始事件 · 股权融资统计样本 {included} 条 · IPO {ipoCount} 条 · 收并购 / BD {maCount} 条
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">更新机制</div>
        <div className="dsec-body">
          数据截止 <b style={{ color: GOLD }}>{DATA_ASOF}</b> · 融资、IPO、收并购 / 资产与管线 BD 三条独立检索轨道同步 SUMMARY 周度指标、DEAL FLOW 和 ANALYTICS；行业动态仅周日撰稿，九条市场指数也在北京时间周日统一更新。仅收录有可验证公开来源的事件。
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">收录范围</div>
        <div className="dsec-body">
          股权融资：种子轮至 C轮，以及 <b style={{ color: GOLD }}>D轮及以后</b>（含 Pre-IPO 未上市后期轮次），不设最低金额门槛；不含定增和纯债权。IPO：A股、港股、美股递表至上市进程，正式统计只计已定价 / 已上市。收并购：公司收购、合并、资产 / 产品 / 知识产权 / 管线权益收购及有明确权益转移的独家许可或选择权；排除纯合作、少数股权投资、传闻和仅洽谈。
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">统计口径</div>
        <div className="dsec-body">
          融资、IPO 募资、公司并购对价、资产 / BD 确定付款分别汇总，不跨类型混算。三类事件均不设最低金额门槛。未披露金额保留笔数、金额计 0；BD 里程碑和潜在总额另列，不视为到账；非融资事件不使用融资额 ×10 推估值。
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">来源口径</div>
        <div className="dsec-body">
          监管与交易所文件、公司及交易双方公告、公开媒体报道与微信公众号新闻；每笔事件附具体链接。仅股权融资在估值缺失时按融资额÷10%股比稀释推算投后，仅供量级参考；IPO、并购和 BD 不使用该公式。
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">微信公众号信息源</div>
        <div className="dsec-body">
          <span style={{ color: GOLD }}>▸ </span>elsewhere别处发生<br />
          <span style={{ color: GOLD }}>▸ </span>DeepTech深科技<br />
          <span style={{ color: GOLD }}>▸ </span>BioTender 观测日志<br />
          <span style={{ color: GOLD }}>▸ </span>清科研究（PEDATA 周报 · 现有赛道融资交易交叉对账）<br />
          <span style={{ color: GOLD }}>▸ </span>36氪 / 投中 / 动脉网 / 医药魔方 等
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">网页信息源</div>
        <div className="dsec-body">
          <span style={{ color: GOLD }}>▸ </span>Y Combinator（ycombinator.com · 各批次生物/医疗/AI4S项目）<br />
          <span style={{ color: GOLD }}>▸ </span>YZi Labs（yzilabs.com · AI/生物科技早期投资）<br />
          <span style={{ color: GOLD }}>▸ </span>Fierce Biotech / Fierce Healthcare 融资追踪 / BioBucks / PR Newswire / Business Wire<br />
          <span style={{ color: GOLD }}>▸ </span>TechCrunch / Crunchbase News / FinSMEs<br />
          <span style={{ color: GOLD }}>▸ </span>36氪 / 投资界 / 亿欧 / 新浪财经 / 新华报业 等
          <br /><span style={{ color: GOLD }}>▸ </span>SEC / 港交所 / 上交所 / 深交所 / 北交所及公司并购、许可公告
        </div>
      </div>
    </div>
  );
}
