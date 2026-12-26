import { useMemo, useState } from 'react';
import { DATA_ASOF, dealTheme, formatMoney, type Deal } from '../lib/universe';
import { certainPaymentUSDm, eventAmountUSDm, ipoDeals, maDeals, type Bucket } from '../lib/stats';
import { IPO_STATUS_LABELS, MA_STATUS_LABELS, MA_TYPE_LABELS } from '../lib/workbench';
import type { ResearchPeriod } from '../lib/research';
import { useIsMobile } from '../lib/useIsMobile';
import AnalyticsTypeSwitch from './AnalyticsTypeSwitch';
import EventRhythmChart from './EventRhythmChart';
import { ChartCard, DONUT_COLORS, HBars, ThemeDonut } from './charts';

const PERIOD_LABELS: Record<ResearchPeriod, string> = {
  all: '全部时间',
  '1m': '近1月',
  '3m': '近3月',
  '6m': '近6月',
  '1y': '近1年',
};

interface StructureGroup {
  key: string;
  title: string;
  rows: Bucket[];
}

function grouped(
  rows: Deal[],
  keyOf: (deal: Deal) => string,
  labels: Record<string, string> = {},
  amountOf: (deal: Deal) => number = () => 0,
): Bucket[] {
  const buckets = new Map<string, Bucket>();
  for (const row of rows) {
    const value = keyOf(row);
    const bucket = buckets.get(value) ?? { key: labels[value] ?? value, count: 0, usdM: 0 };
    bucket.count += 1;
    bucket.usdM += amountOf(row);
    buckets.set(value, bucket);
  }
  return [...buckets.values()].sort((a, b) => b.count - a.count || b.usdM - a.usdM || a.key.localeCompare(b.key));
}

function StructureDistribution({ title, rows }: { title: string; rows: Bucket[] }) {
  return (
    <section className="event-structure-group" aria-label={title}>
      <h3>{title}</h3>
      {rows.length > 0
        ? <HBars data={rows} labelW={82} showUSD={false} />
        : <div className="event-analytics-empty">当前筛选暂无记录</div>}
    </section>
  );
}

export interface EventAnalyticsProps {
  view: 'ipo' | 'ma';
  rows: Deal[];
  period: ResearchPeriod;
  globalSector: string;
  onPeriodChange: (period: ResearchPeriod) => void;
  onViewChange: (view: 'financing' | 'ipo' | 'ma') => void;
}

export default function EventAnalytics({ view, rows, period, globalSector, onPeriodChange, onViewChange }: EventAnalyticsProps) {
  const isMobile = useIsMobile();
  const [openChart, setOpenChart] = useState<string | null>(null);
  const [activeTheme, setActiveTheme] = useState<string | null>(null);
  const chartOpen = (no: string) => !isMobile || openChart === no;
  const toggleChart = (no: string) => setOpenChart((current) => (current === no ? null : no));
  const onToggle = (no: string) => isMobile ? () => toggleChart(no) : undefined;

  const data = useMemo(() => {
    if (view === 'ipo') {
      const all = ipoDeals(rows);
      const formal = all.filter((deal) => deal.status === 'priced' || deal.status === 'listed');
      const gross = formal.reduce((sum, deal) => sum + eventAmountUSDm(deal), 0);
      const structures: StructureGroup[] = [
        { key: 'exchange', title: '交易所分布', rows: grouped(all, (deal) => deal.exchange ?? '未披露') },
        { key: 'status', title: 'IPO 进程', rows: grouped(all, (deal) => deal.status ?? 'announced', IPO_STATUS_LABELS) },
      ];
      return {
        all,
        kpis: [
          ['正式 IPO', `${formal.length} 笔`],
          ['发行募资', formatMoney(`$${gross.toFixed(1)}M`)],
          ['进程中', `${all.filter((deal) => !['priced', 'listed', 'terminated'].includes(deal.status ?? '')).length} 笔`],
          ['覆盖交易所', `${new Set(all.map((deal) => deal.exchange).filter(Boolean)).size} 个`],
        ],
        structures,
        themes: grouped(all, dealTheme, {}, (deal) => (
          deal.status === 'priced' || deal.status === 'listed' ? eventAmountUSDm(deal) : 0
        )),
      };
    }

    const all = maDeals(rows);
    const active = all.filter((deal) => deal.status !== 'terminated');
    const company = active.filter((deal) => deal.eventSubtype === 'company_acquisition' || deal.eventSubtype === 'merger');
    const assetBd = active.filter((deal) => !['company_acquisition', 'merger'].includes(deal.eventSubtype ?? ''));
    const companyConsideration = company.reduce((sum, deal) => sum + certainPaymentUSDm(deal), 0);
    const assetCertain = assetBd.reduce((sum, deal) => sum + certainPaymentUSDm(deal), 0);
    const potential = active.reduce((sum, deal) => sum + (deal.potentialTotalUSDm ?? 0), 0);
    const structures: StructureGroup[] = [
      {
        key: 'subtype',
        title: '事件子类型',
        rows: grouped(all, (deal) => deal.eventSubtype ?? '未披露', { ...MA_TYPE_LABELS, 未披露: '未披露' }),
      },
      { key: 'status', title: '交易进程', rows: grouped(all, (deal) => deal.status ?? 'announced', MA_STATUS_LABELS) },
    ];
    return {
      all,
      kpis: [
        ['收并购事件', `${all.length} 笔`],
        ['公司并购公告对价', formatMoney(`$${companyConsideration.toFixed(1)}M`)],
        ['资产 / BD 确定付款', formatMoney(`$${assetCertain.toFixed(1)}M`)],
        ['公司并购 / 合并', `${company.length} 笔`],
        ['资产收购 / 管线 BD', `${assetBd.length} 笔`],
        ['BD 潜在总额（另列）', formatMoney(`$${potential.toFixed(1)}M`)],
      ],
      structures,
      // ThemeDonut 的金额列在 MA 视图隐藏：不在题材层把公司对价与资产 / BD 确定付款相加。
      themes: grouped(all, dealTheme),
    };
  }, [rows, view]);

  const themeOrder = useMemo(() => data.themes.map((theme) => theme.key), [data.themes]);
  const colorOf = (theme: string) => DONUT_COLORS[Math.max(0, themeOrder.indexOf(theme)) % DONUT_COLORS.length];
  const viewLabel = view === 'ipo' ? 'IPO' : '收并购';
  const rhythmNote = view === 'ipo'
    ? `与 DEAL FLOW 当前 rows 同步 · 截至 ${DATA_ASOF}。笔数含全部 IPO 进程；金额仅计已定价 / 已上市发行募资，未披露金额只计笔数。空白时间桶计为 0。`
    : `与 DEAL FLOW 当前 rows 同步 · 截至 ${DATA_ASOF}。笔数含全部收并购事件；公司并购公告对价与资产 / BD 确定付款分线展示，已终止不计金额，潜在总额不计入确定付款。`;
  const structureNote = view === 'ipo'
    ? '交易所与 IPO 进程均按全部 IPO 笔数统计，包含已终止事件；各分类互斥，每条记录只进入一个交易所和一个进程桶。'
    : '事件子类型与交易进程均按全部收并购笔数统计，已终止事件保留在笔数中；金额口径不在结构横条中混合展示。';
  const themeNote = view === 'ipo'
    ? '题材笔数含全部 IPO 进程；题材金额仅汇总已定价 / 已上市发行募资，未披露金额贡献为 0。'
    : '题材环图仅展示全部收并购事件笔数，隐藏金额列，避免公司并购公告对价与资产 / BD 确定付款混算；两类金额详见核心指标。';
  const metricsNote = view === 'ipo'
    ? `截至 ${DATA_ASOF} · 正式 IPO 仅含已定价 / 已上市；进程中不含已定价、已上市与已终止；覆盖交易所不含未披露。`
    : `截至 ${DATA_ASOF} · 收并购事件笔数含已终止；两类确定付款及潜在总额均剔除已终止。潜在总额另列，不计入确定付款；未披露金额只计笔数。`;

  const structureDistribution = (
    <div className="event-structure-grid">
      {data.structures.map((group) => <StructureDistribution key={group.key} title={group.title} rows={group.rows} />)}
    </div>
  );
  const themeDistribution = data.themes.length > 0 ? (
    <div className={`event-theme${view === 'ma' ? ' event-theme-ma' : ''}`}>
      <ThemeDonut data={data.themes} colorOf={colorOf} active={activeTheme} onActive={setActiveTheme} />
    </div>
  ) : <div className="event-analytics-empty">当前筛选暂无记录</div>;
  const metricDistribution = (
    <dl className="event-metrics">
      {data.kpis.map(([label, value]) => (
        <div className="event-metric" key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
  const themeCard = (no: string) => (
    <ChartCard
      no={no}
      title="题材分布"
      sub={`${data.all.length} 笔${view === 'ma' ? ' · 仅笔数' : ''}`}
      open={chartOpen(no)}
      onToggle={onToggle(no)}
      note={themeNote}
    >
      {themeDistribution}
    </ChartCard>
  );

  return (
    <div className={`event-analytics event-analytics-${view}`}>
      <AnalyticsTypeSwitch view={view} onChange={onViewChange} />
      <div className="stats-grid">
        <ChartCard
          no="01"
          title="交易节奏"
          sub={`${data.all.length} 笔 · ${PERIOD_LABELS[period]}`}
          open={chartOpen('01')}
          onToggle={onToggle('01')}
          note={rhythmNote}
        >
          <EventRhythmChart view={view} rows={rows} period={period} globalSector={globalSector} onPeriodChange={onPeriodChange} />
        </ChartCard>

        {isMobile ? (
          <>
            <ChartCard
              no="02"
              title="结构分布"
              sub={`${viewLabel} · 按笔数`}
              open={chartOpen('02')}
              onToggle={onToggle('02')}
              note={structureNote}
            >
              {structureDistribution}
            </ChartCard>
            {themeCard('03')}
            <ChartCard
              no="04"
              title="核心指标"
              sub={`${viewLabel} · 截至 ${DATA_ASOF}`}
              open={chartOpen('04')}
              onToggle={onToggle('04')}
              note={metricsNote}
            >
              {metricDistribution}
            </ChartCard>
          </>
        ) : (
          <>
            {themeCard('02')}
            <ChartCard
              no="03"
              title="核心指标"
              sub={`${viewLabel} · KPI＋结构分布`}
              open
              note={<>{metricsNote}<br /><br />{structureNote}</>}
            >
              <div className="event-core-content">
                {metricDistribution}
                <section className="event-core-structure" aria-label="结构分布">
                  <h3>结构分布</h3>
                  {structureDistribution}
                </section>
              </div>
            </ChartCard>
          </>
        )}
      </div>
    </div>
  );
}
