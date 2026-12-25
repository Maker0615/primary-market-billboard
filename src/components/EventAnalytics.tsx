import { useMemo } from 'react';
import { DATA_ASOF, dealTheme, formatMoney, type Deal } from '../lib/universe';
import { certainPaymentUSDm, eventAmountUSDm, ipoDeals, maDeals } from '../lib/stats';
import { IPO_MARKET_LABELS, IPO_STATUS_LABELS, MA_STATUS_LABELS, MA_TYPE_LABELS } from '../lib/workbench';

function Distribution({ title, rows }: { title: string; rows: Array<{ key: string; label: string; count: number }> }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <div className="event-distribution">
      <div className="event-distribution-title">{title}</div>
      {rows.length === 0 && <div className="event-distribution-empty">当前筛选暂无记录</div>}
      {rows.map((row) => (
        <div className="event-distribution-row" key={row.key}>
          <span>{row.label}</span>
          <i aria-hidden="true"><b style={{ width: `${(row.count / max) * 100}%` }} /></i>
          <strong>{row.count}</strong>
        </div>
      ))}
    </div>
  );
}

function grouped(rows: Deal[], key: (deal: Deal) => string, labels: Record<string, string> = {}) {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  return [...counts.entries()].map(([value, count]) => ({ key: value, label: labels[value] ?? value, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export default function EventAnalytics({ view, rows }: { view: 'ipo' | 'ma'; rows: Deal[] }) {
  const data = useMemo(() => {
    if (view === 'ipo') {
      const all = ipoDeals(rows);
      const formal = all.filter((deal) => deal.status === 'priced' || deal.status === 'listed');
      const gross = formal.reduce((sum, deal) => sum + eventAmountUSDm(deal), 0);
      return {
        all,
        kpis: [
          ['正式 IPO', `${formal.length} 笔`],
          ['发行募资', formatMoney(`$${gross.toFixed(1)}M`)],
          ['进程中', `${all.filter((deal) => !['priced', 'listed', 'terminated'].includes(deal.status ?? '')).length} 笔`],
          ['上市市场', `${new Set(all.map((deal) => deal.listingMarket).filter(Boolean)).size} 个`],
        ],
        distributions: [
          { title: '上市市场', rows: grouped(all, (deal) => deal.listingMarket ?? '未披露', { ...IPO_MARKET_LABELS, 未披露: '未披露' }) },
          { title: 'IPO 进程', rows: grouped(all, (deal) => deal.status ?? 'announced', IPO_STATUS_LABELS) },
          { title: '题材分布', rows: grouped(all, dealTheme) },
        ],
      };
    }
    const all = maDeals(rows);
    const active = all.filter((deal) => deal.status !== 'terminated');
    const company = active.filter((deal) => deal.eventSubtype === 'company_acquisition' || deal.eventSubtype === 'merger');
    const assetBd = active.filter((deal) => !['company_acquisition', 'merger'].includes(deal.eventSubtype ?? ''));
    const companyConsideration = company.reduce((sum, deal) => sum + certainPaymentUSDm(deal), 0);
    const assetCertain = assetBd.reduce((sum, deal) => sum + certainPaymentUSDm(deal), 0);
    const potential = active.reduce((sum, deal) => sum + (deal.potentialTotalUSDm ?? 0), 0);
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
      distributions: [
          { title: '事件子类型', rows: grouped(all, (deal) => deal.eventSubtype ?? '未披露', { ...MA_TYPE_LABELS, 未披露: '未披露' }) },
          { title: '交易进程', rows: grouped(all, (deal) => deal.status ?? 'announced', MA_STATUS_LABELS) },
        { title: '题材分布', rows: grouped(all, dealTheme) },
      ],
    };
  }, [rows, view]);
  return (
    <div className="event-analytics">
      <div className="event-kpis">
        {data.kpis.map(([label, value]) => <div className="event-kpi" key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </div>
      <div className="event-distribution-grid">
        {data.distributions.map((distribution) => <Distribution key={distribution.title} {...distribution} />)}
      </div>
      <div className="event-analytics-note">截至 {DATA_ASOF} · 未披露金额只计笔数 · 潜在总额不计入确定付款</div>
    </div>
  );
}
