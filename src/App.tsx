import { useEffect, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import { DealsPanel, StatsPanel, DetailPanel, DataSourcePanel } from './components/panels';
import BgField from './components/BgField';
import ShareDialog from './components/ShareDialog';
import { DATA_ASOF, DEALS, type Deal } from './lib/universe';
import { getTheme, setTheme, type Theme } from './lib/theme';

type VisitStats = { today: number; week: number; days: { day: string; visitors: number }[] };

export default function App() {
  const [selDeal, setSelDeal] = useState<Deal | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [dealFilter, setDealFilter] = useState('全部');
  const [dealList, setDealList] = useState<Deal[]>([]);
  const [clock, setClock] = useState(new Date());
  const [visitors, setVisitors] = useState<VisitStats | null>(null);
  // 数据源卡片默认折叠，点击标题行展开（2026-12-12 老板令）
  const [sourceOpen, setSourceOpen] = useState(false);
  // 星昼/星夜：初值取 boot 脚本写到 <html data-theme> 上的结果
  const [theme, setThemeState] = useState<Theme>(() => getTheme());
  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setThemeState(next);
  };
  // 移动端手势返回：弹窗入栈历史，滑动返回/系统返回键只关弹窗不退出站点
  const pushedRef = useRef(false);
  const shareClosingRef = useRef(false);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // 近 7 天访客数（同一 IP 同一天仅计 1 次）：上报一次并取回统计，接口不可用时静默隐藏
  useEffect(() => {
    fetch('/api/visitors', { method: 'POST', headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: VisitStats | null) => { if (d && typeof d.week === 'number') setVisitors(d); })
      .catch(() => {});
  }, []);

  // 支持 ?deal=<id> 直达某笔交易详情（可分享链接）
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get('deal'));
    if (!id) return;
    const d = DEALS.find((x) => x.id === id);
    if (d) openDeal(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openDeal = (d: Deal) => {
    setShareOpen(false);
    setSelDeal(d);
    if (!pushedRef.current) {
      window.history.pushState({ pmb: 'deal' }, '');
      pushedRef.current = true;
    }
  };
  const closeDeal = (viaPop = false) => {
    setShareOpen(false);
    setSelDeal(null);
    if (pushedRef.current) {
      pushedRef.current = false;
      if (!viaPop) window.history.back();
    }
  };
  // 分享层也单独入栈：手势返回/系统返回先回到交易详情，再次返回才关闭详情
  const openShare = () => {
    if (shareOpen) return;
    window.history.pushState({ pmb: 'share' }, '');
    shareClosingRef.current = false;
    setShareOpen(true);
  };
  const closeShare = () => {
    if (shareClosingRef.current) return;
    setShareOpen(false);
    const layer = (window.history.state as { pmb?: string } | null)?.pmb;
    if (layer === 'share') {
      shareClosingRef.current = true;
      window.history.back();
    }
  };
  // 详情弹窗内左右切换（按当前列表顺序循环）
  const navDeal = (dir: 1 | -1) => {
    setShareOpen(false);
    setSelDeal((cur) => {
      if (!cur || dealList.length < 2) return cur;
      const i = dealList.findIndex((d) => d.id === cur.id);
      if (i < 0) return cur;
      return dealList[(i + dir + dealList.length) % dealList.length];
    });
  };
  const selIdx = selDeal ? dealList.findIndex((d) => d.id === selDeal.id) : -1;

  // 系统返回（含 iOS 边缘滑动手势）按历史层逐级关闭：分享 → 详情 → 主页
  useEffect(() => {
    const onPop = () => {
      shareClosingRef.current = false;
      const layer = (window.history.state as { pmb?: string } | null)?.pmb;
      if (layer === 'share') { setShareOpen(true); return; }
      setShareOpen(false);
      if (layer !== 'deal') {
        setSelDeal(null);
        pushedRef.current = false;
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Esc 先关闭分享、再关闭详情；← / → 切换上/下一笔（分享打开时不穿透）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (shareOpen) closeShare(); else closeDeal(); return; }
      if (shareOpen) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      setSelDeal((cur) => {
        if (!cur || dealList.length < 2) return cur;
        const i = dealList.findIndex((d) => d.id === cur.id);
        if (i < 0) return cur;
        return dealList[(i + dir + dealList.length) % dealList.length];
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dealList, shareOpen]);

  // 弹窗打开时锁定背景滚动
  useEffect(() => {
    document.body.style.overflow = selDeal ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [selDeal]);

  return (
    <div className="term">
      <BgField />
      {/* ── 品牌栏 ── */}
      <header className="brandbar">
        <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M32 12l5.7 14.3L52 32l-14.3 5.7L32 52l-5.7-14.3L12 32l14.3-5.7z" />
        </svg>
        <div className="brand-text">
          <div className="brand-title">Primary Market Billboard</div>
          <div className="brand-sub">
            <span className="brand-date">更新于 {DATA_ASOF}</span>
            {visitors && (
              <span
                className="brand-visitors"
                title={`近 7 天访问人数：${visitors.week} 人（按自然日统计，同一 IP 同一天仅计 1 次）\n${visitors.days.map((d) => `${d.day.slice(5)}  ${d.visitors} 人`).join('\n')}`}
              >
                <i>·</i>今日访问人数：<b>{visitors.today}</b>
              </span>
            )}
          </div>
        </div>
        <nav className="fnkeys">
          <a href="#deals" className="fnkey">01 交易</a>
          <a href="#stats" className="fnkey">02 统计</a>
          <a href="#source" className="fnkey">03 数据源</a>
          <button className="fnkey theme-btn" onClick={toggleTheme} title="切换 星昼 / 星夜">
            {theme === 'dark' ? '星昼' : '星夜'}
          </button>
        </nav>
      </header>

      {/* ── 01 一级市场交易 ── */}
      <section className="section" id="deals">
        <header className="section-head">
          <span className="section-title">DEAL FLOW</span>
        </header>
        <DealsPanel selected={selDeal?.id ?? null} filter={dealFilter} setFilter={setDealFilter} onSelect={openDeal} onList={setDealList} />
      </section>

      {/* ── 02 交易统计 ── */}
      <section className="section" id="stats">
        <header className="section-head">
          <span className="section-title">ANALYTICS</span>
        </header>
        <StatsPanel />
      </section>

      {/* ── 03 数据源（默认折叠） ── */}
      <section className={`section section-collapsible ${sourceOpen ? 'source-open' : 'source-closed'}`} id="source">
        <button
          type="button"
          className="section-head section-toggle"
          onClick={() => setSourceOpen(!sourceOpen)}
          aria-expanded={sourceOpen}
          aria-controls="source-body"
        >
          <span className="section-title">DATA SOURCE</span>
          <span className="collapse-btn" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="13" height="13">
              <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </button>
        <div id="source-body" className="collapse-wrap" inert={!sourceOpen}>
          <div className="collapse-inner">
            <DataSourcePanel />
          </div>
        </div>
      </section>

      {/* ── 状态栏 ── */}
      <footer className="statusbar">
        <span className="status-dot">●</span>
        <span>更新于 {DATA_ASOF} · 每周全网汇总</span>
        <span className="status-right">
          {clock.toLocaleTimeString('zh-CN', { hour12: false })} · 非投资建议
        </span>
      </footer>

      {/* ── 交易详情弹窗 ── */}
      {selDeal && (
        <div className="modal-mask" onClick={() => closeDeal()}>
          {dealList.length > 1 && (
            <button className="modal-nav modal-nav-l" aria-label="上一笔"
              onClick={(e) => { e.stopPropagation(); navDeal(-1); }}>‹</button>
          )}
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => {
              if (touchX.current === null) return;
              const dx = e.changedTouches[0].clientX - touchX.current;
              touchX.current = null;
              if (Math.abs(dx) > 60) navDeal(dx < 0 ? 1 : -1);
            }}
          >
            <div className="modal-head">
              <span className="modal-title">交易详情</span>
              {selIdx >= 0 && dealList.length > 1 && (
                <span className="modal-idx">{selIdx + 1} / {dealList.length}</span>
              )}
              <button className="modal-share" onClick={openShare} title="分享这张交易卡片">
                <Share2 size={12} strokeWidth={1.6} /> 分享
              </button>
              <button className="modal-close" onClick={() => closeDeal()} aria-label="关闭">✕</button>
            </div>
            <div className="modal-body">
              <DetailPanel deal={selDeal} />
            </div>
          </div>
          {dealList.length > 1 && (
            <button className="modal-nav modal-nav-r" aria-label="下一笔"
              onClick={(e) => { e.stopPropagation(); navDeal(1); }}>›</button>
          )}
        </div>
      )}

      {/* ── 交易卡片分享弹窗 ── */}
      {selDeal && shareOpen && <ShareDialog deal={selDeal} onClose={closeShare} />}
    </div>
  );
}
