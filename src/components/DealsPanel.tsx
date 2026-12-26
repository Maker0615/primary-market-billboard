import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, Check, ChevronDown, ChevronUp, Download, Filter, Link2, Search, X } from 'lucide-react';
import {
  DEALS, DATA_ASOF, dealDateLabel, dealEventType, dealValuation, formatMoney, splitTrailingNote, themeLabel,
  type Deal,
} from '../lib/universe';
import { amountStatus, certainPaymentUSDm, countedAmount, eventAmountUSDm, statisticDeals } from '../lib/stats';
import {
  DEFAULT_RESEARCH_FILTERS, filterDeals, hasResearchFilters, researchSearch,
  type ResearchFilters,
} from '../lib/research';
import { GRAY, IVORY, GOLD } from './charts';
import ResponsiveSelect from './ResponsiveSelect';
import { eventStatusLabel, listingMarketLabel, maSubtypeLabel, setWorkbenchViewParam, type WorkbenchView } from '../lib/workbench';
import { compactEventAmount, eventAmountDisplay, formatUSDmCompact } from '../lib/eventDisplay';

const DEFAULT_COUNT = 20;
const TRACKS = ['全部', 'AI4S', 'Physical AI', '大健康', '生物科技', '脑机接口', 'AI4AI', '具身智能'] as const;
const MARKETS = [
  ['全部', '全部市场'], ['CN', '中国'], ['US', '美国'],
] as const;
const PERIODS = [
  ['all', '全部时间'], ['1m', '近1个月'], ['3m', '近3个月'], ['6m', '近6个月'], ['1y', '近1年'],
] as const;
const ROUNDS = [
  ['all', '全部轮次'], ['seed', '种子/天使轮'], ['a', 'A轮'], ['b', 'B轮'], ['c', 'C轮'],
  ['d', 'D轮及以后'], ['growth', '成长/战略轮'], ['combined', '合并轮次'], ['unknown', '待确认'],
] as const;
const AMOUNTS = [
  ['all', '全部金额'], ['0-10', '<$10M'], ['10-15', '$10–15M'], ['15-100', '$15–100M'], ['100+', '$100M+'],
] as const;
const DISCLOSURES = [
  ['all', '含估算'], ['disclosed', '仅公开披露'], ['estimated', '仅估算'],
] as const;
const EVENT_TYPES = [['all', '全部类型'], ['financing', '股权融资'], ['ipo', 'IPO'], ['ma', '收并购']] as const;
const EVENT_SUBTYPES = [
  ['all', '全部子类型'], ['company_acquisition', '公司收购'], ['merger', '合并'],
  ['asset_acquisition', '资产收购'], ['pipeline_license', '管线许可'], ['option_license', '选择权许可'],
] as const;
const LISTING_MARKETS = [['all', '全部上市市场'], ['A_SHARE', 'A股'], ['HK', '港股'], ['US', '美股']] as const;
const IPO_STATUSES = [
  ['all', '全部进程'], ['announced', '已宣布'], ['filed', '已递表'], ['hearing', '聆讯'], ['offering', '招股中'],
  ['priced', '已定价'], ['listed', '已上市'], ['terminated', '已终止'],
] as const;
const MA_STATUSES = [['all', '全部进程'], ['announced', '已宣布'], ['completed', '已完成'], ['terminated', '已终止']] as const;
const SORTS = [
  ['date-desc', '日期 ↓'], ['date-asc', '日期 ↑'], ['amount-desc', '金额 ↓'], ['amount-asc', '金额 ↑'],
] as const;

function optionLabel(options: ReadonlyArray<readonly [string, string]>, value: string) {
  return options.find(([key]) => key === value)?.[1] ?? value;
}

function AmountBadge({ deal }: { deal: Deal }) {
  const status = amountStatus(deal);
  const label = status === 'disclosed' ? '披露' : status === 'estimated' ? '估算' : '未披露';
  return <span className={`amount-badge amount-${status}`}>{label}</span>;
}

function FilterSelect({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: ReadonlyArray<readonly [string, string]>;
  onChange: (value: string) => void;
}) {
  return <ResponsiveSelect label={label} value={value} options={options} onChange={onChange} />;
}

export default function DealsPanel({ onSelect, selected, filters, setFilters, onList, onExport, view }: {
  onSelect: (deal: Deal) => void;
  selected: number | null;
  filters: ResearchFilters;
  setFilters: (filters: ResearchFilters) => void;
  onList?: (rows: Deal[]) => void;
  onExport: () => void;
  view: WorkbenchView;
}) {
  const [showAll, setShowAll] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [notice, setNotice] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  // 移动筛选抽屉入栈历史：手势返回/系统返回键只关抽屉回主页，不退出站点（2026-12-22 老板令）
  const mobilePushedRef = useRef(false);

  const viewDeals = useMemo(() => view === 'overview' ? DEALS : DEALS.filter((deal) => dealEventType(deal) === view), [view]);
  const all = useMemo(() => filterDeals(viewDeals, filters), [filters, viewDeals]);
  const statRows = useMemo(() => statisticDeals(all), [all]);
  const activeMaRows = all.filter((deal) => dealEventType(deal) === 'ma' && deal.status !== 'terminated');
  const maCompanyUSDm = activeMaRows.filter((deal) => deal.eventSubtype === 'company_acquisition' || deal.eventSubtype === 'merger')
    .reduce((sum, deal) => sum + certainPaymentUSDm(deal), 0);
  const maAssetUSDm = activeMaRows.filter((deal) => !['company_acquisition', 'merger'].includes(deal.eventSubtype ?? ''))
    .reduce((sum, deal) => sum + certainPaymentUSDm(deal), 0);
  const totalUSDm = view === 'ipo'
    ? all.filter((deal) => deal.status === 'priced' || deal.status === 'listed').reduce((sum, deal) => sum + eventAmountUSDm(deal), 0)
    : view === 'ma'
      ? maCompanyUSDm
      : statRows.reduce((sum, deal) => sum + countedAmount(deal), 0);
  const totalLabel = view === 'overview' ? '各类型金额独立汇总' : view === 'ipo' ? '发行募资' : view === 'ma' ? '公司并购公告对价' : '披露融资额';
  const totalMeta = view === 'overview' ? `${totalLabel} · 截至 ${DATA_ASOF}` : view === 'ma'
    ? `${totalLabel} ≈ ${formatMoney(`$${totalUSDm.toFixed(1)}M`)} · 资产/BD确定付款 ≈ ${formatMoney(`$${maAssetUSDm.toFixed(1)}M`)} · 截至 ${DATA_ASOF}`
    : `${totalLabel} ≈ ${formatMoney(`$${totalUSDm.toFixed(1)}M`)} · 截至 ${DATA_ASOF}`;
  const mobileTotalMeta = view === 'ma'
    ? `公司对价 ${formatUSDmCompact(maCompanyUSDm)} · 资产/BD ${formatUSDmCompact(maAssetUSDm)}`
    : view === 'overview' ? totalMeta : `${totalLabel} ${formatUSDmCompact(totalUSDm)}`;
  const rows = showAll ? all : all.slice(0, DEFAULT_COUNT);
  const maxRowUSDm = Math.max(1, ...rows.map(eventAmountUSDm));
  const hiddenCount = all.length - rows.length;
  const draftRows = useMemo(() => filterDeals(viewDeals, draft), [draft, viewDeals]);
  const activeCount = [
    filters.track !== '全部', filters.mkt !== '全部', filters.period !== 'all', filters.round !== 'all',
    filters.amount !== 'all', filters.disclosure !== 'all', filters.sort !== 'date-desc', !!filters.query.trim(),
    (filters.eventType ?? 'all') !== 'all', (filters.eventSubtype ?? 'all') !== 'all', (filters.status ?? 'all') !== 'all', (filters.listingMarket ?? 'all') !== 'all',
  ].filter(Boolean).length;

  const openMobile = () => {
    setDraft(filters);
    mobilePushedRef.current = true;
    window.history.pushState({ pmb: 'mfilter' }, '');
    setMobileOpen(true);
  };
  const closeMobile = (viaPop = false) => {
    setMobileOpen(false);
    if (mobilePushedRef.current) {
      mobilePushedRef.current = false;
      if (!viaPop) window.history.back();
    }
  };
  // 「查看 N 条」应用筛选：抽屉层被新筛选 URL 取代（replaceState 覆盖），不再 history.back——
  // 否则 back 会退回打开抽屉前的旧 URL，App 的 popstate 把刚应用的筛选冲掉；同时清掉 pmb 标记防误认层。
  const applyMobile = () => {
    setFilters(draft);
    mobilePushedRef.current = false;
    const url = new URL(window.location.href);
    url.search = researchSearch(draft);
    setWorkbenchViewParam(url, view);
    url.searchParams.delete('deal');
    url.searchParams.delete('article');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    setMobileOpen(false);
  };

  useEffect(() => { onList?.(all); }, [all, onList]);
  useEffect(() => {
    const onPop = () => {
      const layer = (window.history.state as { pmb?: string } | null)?.pmb;
      if (layer === 'mfilter') return;
      mobilePushedRef.current = false;
      setMobileOpen(false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    const trigger = mobileTriggerRef.current;
    document.body.style.overflow = 'hidden';
    mobileCloseRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMobile();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
      trigger?.focus({ preventScroll: true });
    };
  }, [mobileOpen]);

  const update = <K extends keyof ResearchFilters>(key: K, value: ResearchFilters[K]) => {
    setFilters({ ...filters, [key]: value });
  };
  const updateDraft = <K extends keyof ResearchFilters>(key: K, value: ResearchFilters[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };
  // 系统返回（含 iOS 边缘滑动/安卓返回手势）逐级关层：当前层是抽屉则保持，否则收起抽屉
  useEffect(() => {
    const onPop = () => {
      const layer = (window.history.state as { pmb?: string } | null)?.pmb;
      if (layer === 'mfilter') return;
      mobilePushedRef.current = false;
      setMobileOpen(false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const collapse = () => {
    setShowAll(false);
    window.requestAnimationFrame(() => panelRef.current?.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const copyLink = async () => {
    const url = new URL(window.location.href);
    url.search = researchSearch(filters);
    setWorkbenchViewParam(url, view);
    url.searchParams.delete('deal');
    url.searchParams.delete('article');
    url.hash = 'deals';
    try {
      await navigator.clipboard.writeText(url.toString());
      setNotice('链接已复制');
    } catch {
      setNotice('复制失败，请使用浏览器地址栏');
    }
  };
  const chips: Array<{ key: keyof ResearchFilters; label: string }> = [];
  if (filters.track !== '全部') chips.push({ key: 'track', label: filters.track });
  if (filters.mkt !== '全部') chips.push({ key: 'mkt', label: optionLabel(MARKETS, filters.mkt) });
  if (filters.period !== 'all') chips.push({ key: 'period', label: optionLabel(PERIODS, filters.period) });
  if (filters.round !== 'all') chips.push({ key: 'round', label: optionLabel(ROUNDS, filters.round) });
  if (filters.amount !== 'all') chips.push({ key: 'amount', label: optionLabel(AMOUNTS, filters.amount) });
  if (filters.disclosure !== 'all') chips.push({ key: 'disclosure', label: optionLabel(DISCLOSURES, filters.disclosure) });
  if ((filters.eventType ?? 'all') !== 'all') chips.push({ key: 'eventType', label: optionLabel(EVENT_TYPES, filters.eventType ?? 'all') });
  if ((filters.eventSubtype ?? 'all') !== 'all') chips.push({ key: 'eventSubtype', label: optionLabel(EVENT_SUBTYPES, filters.eventSubtype ?? 'all') });
  if ((filters.status ?? 'all') !== 'all') chips.push({ key: 'status', label: optionLabel(view === 'ma' ? MA_STATUSES : IPO_STATUSES, filters.status ?? 'all') });
  if ((filters.listingMarket ?? 'all') !== 'all') chips.push({ key: 'listingMarket', label: optionLabel(LISTING_MARKETS, filters.listingMarket ?? 'all') });
  if (filters.query.trim()) chips.push({ key: 'query', label: filters.query.trim() });

  const filterGroups = (target: ResearchFilters, change: <K extends keyof ResearchFilters>(key: K, value: ResearchFilters[K]) => void) => (
    <>
      <div className="m-filter-group">
        <span className="m-filter-group-label">题材板块</span>
        <div className="m-filter-opts">
          {TRACKS.map((track) => (
            <button key={track} type="button" className={`m-filter-opt${target.track === track ? ' m-filter-opt-on' : ''}`}
              aria-pressed={target.track === track} onClick={() => change('track', track)}>{track}</button>
          ))}
        </div>
      </div>
      <div className="m-filter-group">
        <span className="m-filter-group-label">市场与事件</span>
        <div className="m-filter-opts">
          {MARKETS.filter(([key]) => key !== '全部').map(([key, text]) => (
            <button key={key} type="button" className={`m-filter-opt${target.mkt === key ? ' m-filter-opt-on' : ''}`}
              aria-pressed={target.mkt === key} onClick={() => change('mkt', target.mkt === key ? '全部' : key)}>{text}</button>
          ))}
          {EVENT_TYPES.filter(([key]) => key !== 'all').map(([key, text]) => (
            <button key={key} type="button" className={`m-filter-opt${target.eventType === key ? ' m-filter-opt-on' : ''}`}
              aria-pressed={target.eventType === key} onClick={() => change('eventType', target.eventType === key ? 'all' : key)}>{text}</button>
          ))}
          {(view === 'overview' || view === 'financing') && ROUNDS.filter(([key]) => key !== 'all').map(([key, text]) => (
            <button key={key} type="button" className={`m-filter-opt${target.round === key ? ' m-filter-opt-on' : ''}`}
              aria-pressed={target.round === key} onClick={() => change('round', target.round === key ? 'all' : key)}>{text}</button>
          ))}
          {view === 'ipo' && LISTING_MARKETS.filter(([key]) => key !== 'all').map(([key, text]) => (
            <button key={key} type="button" className={`m-filter-opt${target.listingMarket === key ? ' m-filter-opt-on' : ''}`}
              aria-pressed={target.listingMarket === key} onClick={() => change('listingMarket', target.listingMarket === key ? 'all' : key)}>{text}</button>
          ))}
          {view === 'ma' && EVENT_SUBTYPES.filter(([key]) => key !== 'all').map(([key, text]) => (
            <button key={key} type="button" className={`m-filter-opt${target.eventSubtype === key ? ' m-filter-opt-on' : ''}`}
              aria-pressed={target.eventSubtype === key} onClick={() => change('eventSubtype', target.eventSubtype === key ? 'all' : key)}>{text}</button>
          ))}
          {(view === 'ipo' || view === 'ma') && (view === 'ma' ? MA_STATUSES : IPO_STATUSES).filter(([key]) => key !== 'all').map(([key, text]) => (
            <button key={key} type="button" className={`m-filter-opt${target.status === key ? ' m-filter-opt-on' : ''}`}
              aria-pressed={target.status === key} onClick={() => change('status', target.status === key ? 'all' : key)}>{text}</button>
          ))}
        </div>
      </div>
      <div className="m-filter-group m-filter-selects">
        <FilterSelect label="时间范围" value={target.period} options={PERIODS} onChange={(value) => change('period', value as ResearchFilters['period'])} />
        <FilterSelect label="金额范围" value={target.amount} options={AMOUNTS} onChange={(value) => change('amount', value as ResearchFilters['amount'])} />
        <FilterSelect label="金额口径" value={target.disclosure} options={DISCLOSURES} onChange={(value) => change('disclosure', value as ResearchFilters['disclosure'])} />
      </div>
      <div className="m-filter-group">
        <span className="m-filter-group-label">排序</span>
        <div className="m-filter-opts">
          {SORTS.map(([key, text]) => (
            <button key={key} type="button" className={`m-filter-opt${target.sort === key ? ' m-filter-opt-on' : ''}`}
              aria-pressed={target.sort === key} onClick={() => change('sort', key)}>{text}</button>
          ))}
        </div>
      </div>
    </>
  );

  return (
    <div className="panel" ref={panelRef}>
      <div className="deal-search-row">
        <div className="search-box">
          <Search size={15} className="search-ico" aria-hidden="true" />
          <input className="deal-search" placeholder="搜索公司、机构或题材" aria-label="搜索公司、机构或题材"
            value={filters.query} onChange={(event) => update('query', event.target.value)} spellCheck={false} />
        </div>
        <button type="button" className="deal-icon-action" onClick={copyLink} aria-label="复制当前筛选链接"><Link2 size={16} /></button>
        <button type="button" className="deal-export-action" onClick={onExport} aria-label={`导出当前 ${all.length} 条结果`}>
          <Download size={15} /><span>导出</span>
        </button>
      </div>

      <div className="deal-desktop-filters">
        <FilterSelect label="题材板块" value={filters.track} options={TRACKS.map((track) => [track, track] as const)} onChange={(value) => update('track', value)} />
        <FilterSelect label="市场" value={filters.mkt} options={MARKETS} onChange={(value) => update('mkt', value as ResearchFilters['mkt'])} />
        <FilterSelect label="时间范围" value={filters.period} options={PERIODS} onChange={(value) => update('period', value as ResearchFilters['period'])} />
        <FilterSelect label="交易类型" value={filters.eventType ?? 'all'} options={EVENT_TYPES} onChange={(value) => update('eventType', value as ResearchFilters['eventType'])} />
        {(view === 'overview' || view === 'financing') && <FilterSelect label="轮次" value={filters.round} options={ROUNDS} onChange={(value) => update('round', value as ResearchFilters['round'])} />}
        {view === 'ipo' && <FilterSelect label="上市市场" value={filters.listingMarket ?? 'all'} options={LISTING_MARKETS} onChange={(value) => update('listingMarket', value as ResearchFilters['listingMarket'])} />}
        {view === 'ma' && <FilterSelect label="事件子类型" value={filters.eventSubtype ?? 'all'} options={EVENT_SUBTYPES} onChange={(value) => update('eventSubtype', value as ResearchFilters['eventSubtype'])} />}
        {(view === 'ipo' || view === 'ma') && <FilterSelect label="交易进程" value={filters.status ?? 'all'} options={view === 'ma' ? MA_STATUSES : IPO_STATUSES} onChange={(value) => update('status', value as ResearchFilters['status'])} />}
        <FilterSelect label="金额范围" value={filters.amount} options={AMOUNTS} onChange={(value) => update('amount', value as ResearchFilters['amount'])} />
        <FilterSelect label="金额口径" value={filters.disclosure} options={DISCLOSURES} onChange={(value) => update('disclosure', value as ResearchFilters['disclosure'])} />
        <FilterSelect label="排序" value={filters.sort} options={SORTS} onChange={(value) => update('sort', value as ResearchFilters['sort'])} />
        <span className="deal-result-count">{all.length} 条</span>
        <span className="deal-list-meta deal-list-meta-desktop">{totalMeta}</span>
      </div>

      <div className="deal-mobile-actions">
        <button ref={mobileTriggerRef} type="button" className="m-filter-btn" aria-expanded={mobileOpen} aria-controls="m-filter-sheet"
          onClick={openMobile}>
          <Filter size={14} /><span>筛选{activeCount ? ` · ${activeCount}` : ''}</span>
        </button>
        <button type="button" className="deal-mobile-sort" onClick={() => update('sort', filters.sort === 'date-desc' ? 'amount-desc' : 'date-desc')}>
          {filters.sort === 'date-desc' ? '日期 ↓' : filters.sort === 'amount-desc' ? '金额 ↓' : optionLabel(SORTS, filters.sort)}
        </button>
        <span className="deal-result-count">{all.length} 条</span>
      </div>

      {(chips.length > 0 || hasResearchFilters(filters)) && (
        <div className="deal-filter-chips" aria-label="当前筛选条件">
          {chips.map((chip) => (
            <button key={chip.key} type="button" className="deal-filter-chip" onClick={() => update(chip.key, DEFAULT_RESEARCH_FILTERS[chip.key])}
              aria-label={`移除筛选 ${chip.label}`}>
              {chip.label}<X size={11} />
            </button>
          ))}
          <button type="button" className="deal-filter-clear" onClick={() => setFilters(DEFAULT_RESEARCH_FILTERS)}><X size={12} />清空</button>
        </div>
      )}

      <div className="deal-list-meta deal-list-meta-mobile">
        <span>{mobileTotalMeta}</span>
      </div>
      <div className="thead">
        <span className="c-date">日期</span><span className="c-co">公司</span>
        <span className="c-mkt">{view === 'ipo' ? '上市市场' : '市场'}</span><span className="c-round">{view === 'ma' ? '子类型' : view === 'ipo' ? '进程' : '轮次 / 事件'}</span>
        <span className="c-theme">题材板块</span><span className="c-amt">{view === 'ipo' ? '发行募资' : view === 'ma' ? '公告对价 / 确定付款' : view === 'overview' ? '主金额' : '融资金额'}</span><span className="c-val">{view === 'ipo' ? '交易所 / 代码' : view === 'ma' ? '对手方' : view === 'overview' ? '估值 / 进程 / 对手方' : '本轮估值'}</span>
      </div>
      <div className="tbody">
        {rows.length === 0 && <div className="deal-empty">没有符合当前条件的记录</div>}
        {rows.map((deal) => {
          const eventType = dealEventType(deal);
          const valuation = dealValuation(deal);
          const valueText = `${valuation.short}${valuation.estimated ? '*' : ''}`;
          // 表格只显示金额主值；括号内的口径注释（老股转让、多轮合计等）仅详情保留
          const amountText = splitTrailingNote(eventAmountDisplay(deal).text).main;
          const mobileAmountText = eventType === 'financing' ? amountText : compactEventAmount(deal);
          const barWidth = Math.max(1.5, (eventAmountUSDm(deal) / maxRowUSDm) * 100);
          const marketText = view === 'ipo' && eventType === 'ipo' ? listingMarketLabel(deal.listingMarket) : deal.mkt;
          const roundText = eventType === 'ma' ? maSubtypeLabel(deal.eventSubtype) : eventType === 'ipo' ? (view === 'ipo' ? eventStatusLabel(deal) : 'IPO') : deal.round;
          const trailingText = eventType === 'ipo'
            ? `${deal.exchange ?? '未披露'}${deal.ticker ? ` / ${deal.ticker}` : ''}`
            : eventType === 'ma' ? deal.counterparty ?? '未披露' : valueText;
          const mobileTrailing = eventType === 'ipo'
            ? `${listingMarketLabel(deal.listingMarket)} · ${eventStatusLabel(deal)}`
            : eventType === 'ma' ? `${eventStatusLabel(deal)} · ${deal.counterparty ?? '未披露'}` : `估值 ${valueText}`;
          return (
            <div key={deal.id} className={`trow${selected === deal.id ? ' trow-on' : ''}`} data-theme-filter-keep
              role="button" tabIndex={0} aria-label={`查看 ${deal.co} ${deal.round} 交易详情`}
              onClick={() => onSelect(deal)} onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(deal); }
              }}>
              <span className="c-date" style={{ color: GRAY }}>{dealDateLabel(deal)}</span>
              <span className="c-co ellipsis" style={{ color: IVORY }}>{deal.co}</span>
              <span className="c-mkt" style={{ color: GRAY }}>{marketText}</span>
              <span className="c-round ellipsis" style={{ color: IVORY }}>{roundText}</span>
              <span className="c-theme ellipsis">{themeLabel(deal)}</span>
              <span className="c-amt num ellipsis" style={{ color: IVORY }}>{amountText}<AmountBadge deal={deal} /></span>
              <span className="c-val num ellipsis" style={{ color: eventType === 'financing' && valuation.estimated ? IVORY : GOLD }}>{trailingText}</span>
              <div className="trow-m">
                <div className="trow-m-main">
                  <span className="trow-m-co ellipsis" style={{ color: IVORY }}>{deal.co}</span>
                  <span className="trow-m-amt" style={{ color: IVORY }}>{mobileAmountText}<AmountBadge deal={deal} /></span>
                </div>
                <div className="trow-m-meta">
                  <span className="trow-m-round">{roundText}</span><span className="trow-m-sep">·</span>
                  <span className="trow-m-theme ellipsis">{themeLabel(deal)}</span><span className="trow-m-sep">·</span>
                  <span className="trow-m-date">{dealDateLabel(deal).slice(5)}</span>
                  <span className={`trow-m-val${eventType === 'financing' && valuation.estimated ? ' trow-m-val-est' : ''}`}>{mobileTrailing}</span>
                </div>
                <span className="trow-amtbar" aria-hidden="true"><i style={{ width: `${barWidth}%` }} /></span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="panel-foot deal-panel-foot">
        {(hiddenCount > 0 || showAll) && (
          <button type="button" className="more-btn" onClick={() => (showAll ? collapse() : setShowAll(true))} aria-expanded={showAll}
            aria-label={showAll ? '收起交易列表' : '展开全部交易'}>
            {showAll ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </div>
      {showAll && all.length > DEFAULT_COUNT && createPortal(
        <button type="button" className="collapse-fab deals-collapse-fab" onClick={collapse} aria-label="收起交易列表并回到顶部">
          <ChevronUp size={15} />收起交易列表
        </button>, document.body,
      )}
      {notice && <div className="deal-toast" role="status"><Check size={14} />{notice}</div>}

      {mobileOpen && createPortal(
        <div className="m-filter-sheet-mask" role="presentation" onClick={() => closeMobile()}>
          <div id="m-filter-sheet" className="m-filter-sheet" role="dialog" aria-modal="true" aria-label="筛选交易"
            onClick={(event) => event.stopPropagation()}>
            <div className="m-filter-sheet-head">
              <span><Filter size={16} />筛选</span>
              <button ref={mobileCloseRef} type="button" className="modal-close" onClick={() => closeMobile()} aria-label="关闭筛选"><X size={18} /></button>
            </div>
            <div className="m-filter-sheet-body">{filterGroups(draft, updateDraft)}</div>
            <div className="m-filter-sheet-actions">
              <button type="button" className="export-secondary" onClick={() => setDraft(DEFAULT_RESEARCH_FILTERS)}><X size={14} />清空</button>
              <button type="button" className="export-primary" onClick={applyMobile}>
                查看 {draftRows.length} 条<ArrowDown size={14} />
              </button>
            </div>
          </div>
        </div>, document.body,
      )}
    </div>
  );
}
