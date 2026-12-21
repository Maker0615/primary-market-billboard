// ── 面板组件：四维统计 / 一级市场交易 / 详情 / 数据源 ───────────────────────
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ChevronUp, Filter, Landmark, Megaphone, Search, Waves } from 'lucide-react';
import { DEALS, DATA_ASOF, dealDateLabel, dealValuation, histValuation, priorHistory, formatMoney, dealTheme, themeLabel, splitTrailingNote, type Deal } from '../lib/universe';
import { quarterly, byTheme, byScienceDir, topInvestors, totalUSDm, roundThemeMix, weekGlance } from '../lib/stats';
import { moneyShort, weeklyTickerArticles } from '../lib/weekly';
import { QuarterlyChart, HBars, RoundStackedBars, ThemeDonut, ChartCard, GOLD, IVORY, GRAY, DONUT_COLORS } from './charts';
import { useIsMobile } from '../lib/useIsMobile';
import { shieldNextClick } from '../lib/overlayDismiss';
import { InfoTip } from './InfoTip';

// ═══ 四维统计 ═══════════════════════════════════════════════════════════════
export function StatsPanel() {
  const q = useMemo(quarterly, []);
  const [rhythmUnit, setRhythmUnit] = useState('季度');
  const themes = useMemo(byTheme, []);
  const dirs = useMemo(byScienceDir, []);
  const themeOrder = useMemo(() => themes.map((t) => t.key), [themes]);
  const colorOf = useMemo(() => {
    return (t: string) => DONUT_COLORS[Math.max(0, themeOrder.indexOf(t)) % DONUT_COLORS.length];
  }, [themeOrder]);
  const roundMix = useMemo(() => roundThemeMix(themeOrder), [themeOrder]);
  const [invAll, setInvAll] = useState(false);
  // 移动端：四张图收成标题行，点哪张展开哪张（同一时间只展开一张）
  const isMobile = useIsMobile();
  const [openChart, setOpenChart] = useState<string | null>(null);
  const chartOpen = (no: string) => !isMobile || openChart === no;
  const toggleChart = (no: string) => setOpenChart((cur) => (cur === no ? null : no));
  // 轮次 × 题材 联动：悬停任一侧的分段/扇区，另一侧同步高亮
  const [activeTheme, setActiveTheme] = useState<string | null>(null);
  const investors = useMemo(() => topInvestors(invAll ? 200 : 10), [invAll]);
  const invCardRef = useRef<HTMLElement>(null);
  // 展开全部机构后「更多」按钮会落到长榜底部：给一个始终可见的收起入口，收回时回到机构榜顶部。
  const collapseInvestors = () => {
    setInvAll(false);
    window.requestAnimationFrame(() => {
      invCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  const total = totalUSDm();
  const rhythmNote = `样本 ${DEALS.length} 笔 · 融资金额合计 ≈ $${(total / 1000).toFixed(1)}B · 未披露按样本估计`;
  return (
    <>
    <div className="stats-grid">
      <ChartCard
        no="01" title="交易节奏" sub={rhythmUnit} open={chartOpen('01')}
        onToggle={isMobile ? () => toggleChart('01') : undefined}
        note={rhythmNote}
      >
        <QuarterlyChart data={q} onUnitChange={setRhythmUnit} note={rhythmNote} />
      </ChartCard>
      <ChartCard no="02" title="轮次分布" open={chartOpen('02')} onToggle={isMobile ? () => toggleChart('02') : undefined}>
        <RoundStackedBars data={roundMix} colorOf={colorOf} active={activeTheme} onActive={setActiveTheme} />
      </ChartCard>
      <ChartCard
        no="03" title="题材分布" open={chartOpen('03')}
        onToggle={isMobile ? () => toggleChart('03') : undefined}
        note={`AI4S 细分：${dirs.map((b) => `${b.key} ${b.count}笔`).join(' · ')}`}
      >
        <ThemeDonut data={themes} colorOf={colorOf} active={activeTheme} onActive={setActiveTheme} />
      </ChartCard>
      <ChartCard
        no="04" title="活跃投资机构" sub={`按参与样本交易笔数排名${invAll ? '（全部）' : ' TOP10'}`}
        open={chartOpen('04')} onToggle={isMobile ? () => toggleChart('04') : undefined}
        note="仅统计已披露机构 · 同一机构跨多笔重复计数"
        rootRef={invCardRef}
      >
        <HBars data={investors} labelW={150} />
        <div className="chart-foot chart-foot-end">
          <button
            className="more-btn" onClick={() => (invAll ? collapseInvestors() : setInvAll(true))} aria-expanded={invAll}
            aria-label={invAll ? '收起机构榜' : '展开全部机构'} title={invAll ? '收起' : '展开全部机构'}
          >
            {invAll ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>
        </div>
      </ChartCard>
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

// ═══ 一周速览（2026-12-21 起独立成卡）：首屏 4 项周度摘要 + 一行周更总结（点击读周报）═══
type TrendDir = 'up' | 'down' | null;
const trendDir = (cur: number, prev: number): TrendDir => (cur === prev ? null : cur > prev ? 'up' : 'down');

function TrendArrow({ dir }: { dir: TrendDir }) {
  if (!dir) return null;
  const Icon = dir === 'up' ? ArrowUp : ArrowDown;
  const label = dir === 'up' ? '较上周上升' : '较上周下降';
  return (
    <span className={`week-trend week-trend-${dir}`} role="img" aria-label={label} title={label}>
      <Icon size={20} strokeWidth={2.2} aria-hidden="true" />
    </span>
  );
}

const WEEK_TICKER_ICONS = { trade: Megaphone, exchange: Landmark, funding: Waves };

export function WeekGlanceCard({ onSelect, filter, onTheme, onOpenArticle, onOpenArticles }: {
  onSelect: (d: Deal) => void;
  filter: string;
  onTheme: (t: string) => void;
  onOpenArticle: (id: string) => void;
  onOpenArticles: () => void;
}) {
  const g = useMemo(() => weekGlance(), []);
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

  if (!g.count) return null;
  const { topTheme, topDeal } = g;
  const dmy = (iso: string) => iso.slice(5).replace('-', '/');
  const themeOn = !!topTheme && filter === topTheme.key;
  const active = ticker[Math.min(tickIndex, Math.max(0, ticker.length - 1))];
  const ActiveIcon = active ? (WEEK_TICKER_ICONS[active.kind] ?? Megaphone) : Megaphone;
  const pickTick = (i: number) => setTickIndex(((i % ticker.length) + ticker.length) % ticker.length);
  return (
    <section className="section week-band" aria-labelledby="week-title">
      <div className="week-head">
        <h2 id="week-title" className="week-title">一周速览</h2>
        <span className="week-range">{dmy(g.weekStart)}–{dmy(g.weekEnd)}</span>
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
            title={`打开${active.label}`}
          >
            <ActiveIcon className="week-ticker-icon" size={16} strokeWidth={1.9} aria-hidden="true" />
            <span className={`week-ticker-tag week-ticker-tag-${active.kind}`}>{active.label}</span>
            <span key={active.id} className="week-ticker-copy">
              <span className="week-ticker-headline">{active.headline}</span>
            </span>
            <ChevronRight className="week-ticker-arrow" size={15} strokeWidth={2} aria-hidden="true" />
          </button>
          <div className="week-ticker-dots" role="group" aria-label="切换本周三篇文章">
            {ticker.map((article, i) => (
              <button
                key={article.id}
                type="button"
                className={`week-ticker-dot${i === tickIndex ? ' is-on' : ''}`}
                onClick={() => pickTick(i)}
                aria-label={`切换到${article.label}：${article.headline}`}
                aria-pressed={i === tickIndex}
                title={article.label}
              />
            ))}
          </div>
          <button type="button" className="week-archive-cta" onClick={onOpenArticles} aria-haspopup="dialog">
            行业动态<ChevronRight size={13} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="week-cards">
        <div className="week-card">
          <span className="week-label">本周交易</span>
          <span className="week-value week-value-trend">
            <span className="week-value-txt">{g.count} 笔</span>
            <TrendArrow dir={trendDir(g.count, g.prevCount)} />
          </span>
        </div>
        <div className="week-card">
          <span className="week-label">交易金额</span>
          <span className="week-value week-value-trend">
            <span className="week-value-txt">≈{moneyShort(g.usdM)}</span>
            <TrendArrow dir={trendDir(g.usdM, g.prevUsdM)} />
          </span>
        </div>
        {topTheme && (
          <button
            type="button"
            className={`week-card week-card-btn${themeOn ? ' week-card-on' : ''}`}
            onClick={() => onTheme(topTheme.key)}
            aria-pressed={themeOn}
            title={themeOn ? '恢复全部题材' : `只看 ${topTheme.key} 题材`}
          >
            <span className="week-label">
              热门题材<ChevronRight size={12} strokeWidth={1.8} className="week-arrow" aria-hidden="true" />
            </span>
            <span className="week-value">{topTheme.key}</span>
            <span className="week-sub">{topTheme.count} 笔 · 占 {Math.round((topTheme.count / g.count) * 100)}%</span>
          </button>
        )}
        {topDeal && (
          <button
            type="button"
            className="week-card week-card-btn"
            onClick={() => onSelect(topDeal)}
            title={`查看 ${topDeal.co} 交易详情`}
          >
            <span className="week-label">
              最大单笔<ChevronRight size={12} strokeWidth={1.8} className="week-arrow" aria-hidden="true" />
            </span>
            <span className="week-value">{moneyShort(topDeal.amtUSDm)}</span>
            <span className="week-sub">{topDeal.co} · {topDeal.round}</span>
          </button>
        )}
      </div>
    </section>
  );
}

// ═══ 一级市场交易 ════════════════════════════════════════════════════════════
// 一级分类页签。RUA 只是 Physical AI 的方向细分，不单独占用一级赛道页签。
const THEME_TABS = ['全部', 'AI4S', 'Physical AI', '大健康', '生物科技', '脑机接口', 'AI4AI', '具身智能'] as const;
// deal flow 默认显示条数，其余经「更多」展开
const DEFAULT_COUNT = 20;
// 截断文本 hover 的气泡：fixed + portal，尺寸/位置都不参与表格布局
type CellTip = { text: string; anchor: HTMLElement; style: CSSProperties };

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
  const [cellTip, setCellTip] = useState<CellTip | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  // 失焦/滚动/缩放/Esc 即收起；提示层挂 body，不挤占行高也不撑开表格
  useEffect(() => {
    if (!cellTip) return;
    const anchor = cellTip.anchor;
    const onDown = (ev: PointerEvent) => {
      if (ev.target instanceof Node && anchor.contains(ev.target)) return;
      setCellTip(null);
    };
    const close = () => setCellTip(null);
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setCellTip(null); };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [cellTip]);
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
  // 真被截断的单元格：鼠标 hover 显示全文气泡（触屏不触发）；点击一律打开交易详情
  const openCellTip = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const el = e.currentTarget;
    if (el.scrollWidth <= el.clientWidth + 1) return;
    const text = el.dataset.full ?? el.textContent ?? '';
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxWidth = Math.min(360, vw - 16);
    const left = Math.max(8, Math.min(r.left, vw - maxWidth - 8));
    const above = vh - r.bottom < 132 && r.top > vh - r.bottom;
    const style: CSSProperties = above
      ? { left, bottom: vh - r.top + 8, maxWidth }
      : { left, top: r.bottom + 8, maxWidth };
    setCellTip({ text, anchor: el, style });
  };
  const closeCellTip = (e: ReactPointerEvent<HTMLElement>) => {
    const el = e.currentTarget;
    setCellTip((cur) => (cur?.anchor === el ? null : cur));
  };
  const handleRowClick = (d: Deal) => {
    setCellTip(null);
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
            aria-label="筛选题材与市场"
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
                <span className="m-filter-group-label">题材</span>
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
        <span className="c-theme">方向</span><span className="c-amt">融资金额</span>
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
            <div key={d.id} className={`trow ${selected === d.id ? 'trow-on' : ''}`} onClick={() => handleRowClick(d)}>
              <span className="c-date" style={{ color: GRAY }}>{dealDateLabel(d)}</span>
              <span className="c-co ellipsis" data-expandable="1" data-field="co" data-full={d.co} style={{ color: IVORY }} onPointerEnter={openCellTip} onPointerLeave={closeCellTip}>{d.co}</span>
              <span className="c-mkt" style={{ color: GRAY }}>{d.mkt}</span>
              <span className="c-round ellipsis" data-expandable="1" data-field="round" data-full={d.round} style={{ color: IVORY }} onPointerEnter={openCellTip} onPointerLeave={closeCellTip}>{d.round}</span>
              <span className="c-theme ellipsis" data-expandable="1" data-field="theme" data-full={themeTxt} onPointerEnter={openCellTip} onPointerLeave={closeCellTip}>{themeTxt}</span>
              <span className="c-amt num ellipsis" data-expandable="1" data-field="amt" data-full={amtTxt} style={{ color: IVORY }} onPointerEnter={openCellTip} onPointerLeave={closeCellTip}>{amtTxt}</span>
              <span className="c-val num ellipsis" data-expandable="1" data-field="val" data-full={valTxt} style={{ color: v.estimated ? IVORY : GOLD }} onPointerEnter={openCellTip} onPointerLeave={closeCellTip}>{valTxt}</span>
              {/* 移动端 OKX 式两行行：公司+金额 / 轮次·方向·日期+估值 / 金额细金条（桌面隐藏） */}
              <div className="trow-m">
                <div className="trow-m-main">
                  <span className="trow-m-co ellipsis" data-expandable="1" data-field="m-co" data-full={d.co} style={{ color: IVORY }} onPointerEnter={openCellTip} onPointerLeave={closeCellTip}>{d.co}</span>
                  <span className="trow-m-amt" data-expandable="1" data-field="m-amt" data-full={amtTxt} style={{ color: IVORY }} onPointerEnter={openCellTip} onPointerLeave={closeCellTip}>{amtTxt}</span>
                </div>
                <div className="trow-m-meta">
                  <span className="trow-m-round" data-expandable="1" data-field="m-round" data-full={d.round} onPointerEnter={openCellTip} onPointerLeave={closeCellTip}>{d.round}</span>
                  <span className="trow-m-sep" aria-hidden="true">·</span>
                  <span className="trow-m-theme ellipsis" data-expandable="1" data-field="m-theme" data-full={themeTxt} onPointerEnter={openCellTip} onPointerLeave={closeCellTip}>{themeTxt}</span>
                  <span className="trow-m-sep" aria-hidden="true">·</span>
                  <span className="trow-m-date">{dealDateLabel(d).slice(5)}</span>
                  <span
                    className={`trow-m-val${v.estimated ? ' trow-m-val-est' : ''}`}
                    title={v.estimated ? '未披露估值时，按融资额 ÷ 10% 股比稀释推算投后' : '公开披露估值'}
                  >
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
            aria-label={showAll ? '收起交易列表' : '展开全部交易'} title={showAll ? '收起' : '展开全部交易'}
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
      {cellTip && createPortal(
        <span className="cell-tip" role="tooltip" style={cellTip.style}>{cellTip.text}</span>,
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
  const amtFmt = formatMoney(deal.amt);
  const amtParts = splitTrailingNote(amtFmt);
  const plainUsd = `$${deal.amtUSDm}M`;
  const amtSub = `≈${plainUsd}`;
  // 与下方 ≈$xxxM 重复的币种换算注释不重复挂图标；其余口径一律收进 ⓘ 气泡
  const amtNote = amtParts.main === plainUsd ? amtParts.note : undefined;
  const roundParts = splitTrailingNote(deal.round);
  const valNote = v.estimated ? undefined : splitTrailingNote(v.text).note;
  return (
    <div className="panel detail">
      <div className="detail-co">{deal.co}</div>
      <div className="detail-meta">
        <span>{deal.mkt}</span><i>·</i><span>{themeLabel(deal)}</span><i>·</i><span>{dealDateLabel(deal)}</span><i>·</i>
        <span className="detail-round">
          {roundParts.main}
          {roundParts.note && <InfoTip small label="轮次补充说明">{roundParts.note}</InfoTip>}
        </span>
      </div>
      <div className="detail-figures">
        <div className="dfig">
          <div className="dfig-label">融资金额</div>
          <div className="dfig-val">
            {amtParts.main}
            {amtNote && <InfoTip small label="融资金额口径">{amtNote}</InfoTip>}
          </div>
          {amtParts.main !== plainUsd && <div className="dfig-sub">{amtSub}</div>}
        </div>
        <div className="dfig">
          <div className="dfig-label">本轮估值</div>
          <div className="dfig-val dfig-val-bold" style={{ color: v.estimated ? IVORY : GOLD }}>
            {v.short}
            {valNote && <InfoTip small label="本轮估值口径">{valNote}</InfoTip>}
          </div>
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">本轮参与机构</div>
        <div className="dsec-body">{deal.investors}</div>
      </div>
      <div className="dsec">
        <div className="dsec-label">项目发展情况</div>
        <div className="dsec-body">{deal.progress}</div>
        {deal.site && (
          <div className="dsec-body" style={{ marginTop: 6 }}>
            <span style={{ color: GOLD }}>▸ </span>
            <a href={deal.site} target="_blank" rel="noreferrer" className="newslink">公司官网 ↗</a>
          </div>
        )}
      </div>
      <HistorySection deal={deal} />
      <div className="dsec">
        <div className="dsec-label">数据来源链接</div>
        {deal.links.length === 0 && <div className="dsec-body" style={{ color: GRAY }}>暂无公开链接（统计口径样本）</div>}
        {deal.links.map((l) => (
          <div key={l.url} className="dsec-body">
            <span style={{ color: GOLD }}>▸ </span>
            <a href={l.url} target="_blank" rel="noreferrer" className="newslink">{l.label}</a>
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
                    <span
                      className={hv.estimated ? 'hist-val est' : hv.unavailable ? 'hist-val unavailable' : 'hist-val'}
                      title={hv.estimated
                        ? '未披露估值时，按该轮融资额 ÷ 10% 股比稀释推算投后'
                        : hv.unavailable ? '该轮融资金额未披露或仅有累计口径，无法按规则推算估值' : '公开披露估值'}
                    >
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
export function DataSourcePanel() {
  return (
    <div className="panel detail">
      <div className="dsec">
        <div className="dsec-label">数据集</div>
        <div className="dsec-body">
          样本 <b style={{ color: GOLD }}>{DEALS.length}</b> 笔 · 覆盖 美国 / 中国
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">更新机制</div>
        <div className="dsec-body">
          数据截止 <b style={{ color: GOLD }}>{DATA_ASOF}</b> · 每周六 08:30 全网检索汇总刷新：捕捉新披露融资交易并复核既有样本进展，仅收录有可验证公开报道链接的交易。
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">来源口径</div>
        <div className="dsec-body">
          公开融资披露、公司及投资方公告、公开媒体报道与微信公众号融资新闻（经搜狗微信检索）；每笔交易详情附具体报道/公告链接。估值缺失时按融资额÷10%股比稀释推算投后，仅供量级参考。
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">微信公众号信息源</div>
        <div className="dsec-body">
          <span style={{ color: GOLD }}>▸ </span>elsewhere别处发生<br />
          <span style={{ color: GOLD }}>▸ </span>DeepTech深科技<br />
          <span style={{ color: GOLD }}>▸ </span>BioTender 观测日志<br />
          <span style={{ color: GOLD }}>▸ </span>36氪 / 投中 / 动脉网 / 医药魔方 等
        </div>
      </div>
      <div className="dsec">
        <div className="dsec-label">网页信息源</div>
        <div className="dsec-body">
          <span style={{ color: GOLD }}>▸ </span>Y Combinator（ycombinator.com · 各批次生物/医疗/AI4S项目）<br />
          <span style={{ color: GOLD }}>▸ </span>YZi Labs（yzilabs.com · AI/生物科技早期投资）<br />
          <span style={{ color: GOLD }}>▸ </span>Fierce Biotech / BioBucks 融资追踪 / PR Newswire / Business Wire<br />
          <span style={{ color: GOLD }}>▸ </span>36氪 / 亿欧 / 新浪财经 / 新华报业 等
        </div>
      </div>
    </div>
  );
}
