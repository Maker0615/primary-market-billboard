import { useEffect, useRef, useState, type FocusEvent as ReactFocusEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { CalendarDays, ChartColumn, Database, Eye, Handshake, Moon, Share2, Sun } from 'lucide-react';
import { DealsPanel, StatsPanel, DetailPanel, DataSourcePanel, WeekGlanceCard } from './components/panels';
import WeeklyReportDialog from './components/WeeklyReportDialog';
import BgField from './components/BgField';
import BrandMark from './components/BrandMark';
import ShareDialog from './components/ShareDialog';
import { DATA_ASOF, DEALS, type Deal } from './lib/universe';
import { getTheme, setTheme, type Theme } from './lib/theme';
import { AUTO_HIDE_MS, shieldNextClick } from './lib/overlayDismiss';
import pkg from '../package.json';

type VisitStats = { today: number; week: number; days: { day: string; visitors: number }[] };

// 站点版本：单一来源为 app/package.json 的 version（2026-12-20 起从 0.0.1 开始）
const APP_VERSION = pkg.version;

// 顶栏图标导航（2026-12-20）：交易=握手（钱/商业合作），统计=柱状图，数据源=数据库
const NAV_SECTIONS = [
  { id: 'deals', label: '交易', Icon: Handshake },
  { id: 'stats', label: '统计', Icon: ChartColumn },
  { id: 'source', label: '数据源', Icon: Database },
] as const;
type NavId = (typeof NAV_SECTIONS)[number]['id'];
type TipKey = NavId | 'theme';
type NavTipState = { key: TipKey; autoHide: boolean };

export default function App() {
  const [selDeal, setSelDeal] = useState<Deal | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [dealFilter, setDealFilter] = useState('全部');
  // 在「一周速览」卡切换题材时重置交易表（换 key 重挂载，清空搜索 / 市场筛选与展开状态）
  const [dealViewReset, setDealViewReset] = useState(0);
  const [weekReportOpen, setWeekReportOpen] = useState(false);
  const [dealList, setDealList] = useState<Deal[]>([]);
  const [clock, setClock] = useState(new Date());
  const [visitors, setVisitors] = useState<VisitStats | null>(null);
  // 访客明细：眼睛图标 + 数字，点按展开近 7 天明细
  const [visOpen, setVisOpen] = useState(false);
  // 顶栏图标导航当前区块（随滚动联动）
  const [activeSection, setActiveSection] = useState<NavId>('deals');
  const headerRef = useRef<HTMLElement>(null);
  const navLockRef = useRef<NavId | null>(null);
  const sourceIntentRef = useRef(false);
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
  // 顶栏图标提示：桌面鼠标悬停常驻；窄屏 / 触屏出现后 2 秒自动收起
  const [navTip, setNavTip] = useState<NavTipState | null>(null);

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

  // 访客明细弹层：点空白处收起
  useEffect(() => {
    if (!visOpen) return;
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest('.brand-visitors-wrap')) return;
      setVisOpen(false);
      shieldNextClick();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [visOpen]);

  // 提示计时：同一时刻只保留一个；每次触发都换新对象，旧计时自动清掉并从头计 2 秒
  useEffect(() => {
    if (!navTip?.autoHide) return;
    const timer = window.setTimeout(() => {
      setNavTip((cur) => (cur === navTip ? null : cur));
    }, AUTO_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, [navTip]);
  const mobileTipAutoHide = () =>
    window.matchMedia('(max-width: 900px), (hover: none), (pointer: coarse)').matches;
  const showNavTip = (key: TipKey, autoHide: boolean) => {
    setNavTip({ key, autoHide });
  };
  const tipPointerEnter = (key: TipKey) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    showNavTip(key, mobileTipAutoHide());
  };
  const tipPointerLeave = (key: TipKey) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    setNavTip((cur) => (cur?.key === key ? null : cur));
  };
  const tipPointerDown = (key: TipKey) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse') return;
    showNavTip(key, true);
  };
  const tipFocus = (key: TipKey) => (e: ReactFocusEvent<HTMLElement>) => {
    if (!e.currentTarget.matches(':focus-visible')) return;
    showNavTip(key, mobileTipAutoHide());
  };
  const tipBlur = (e: ReactFocusEvent<HTMLElement>) => {
    // 轻触后浏览器会立刻 blur；此时交给 2 秒计时器，不要提前熄灭
    if (navTip?.autoHide) return;
    if (e.currentTarget.matches(':hover')) return;
    setNavTip(null);
  };
  useEffect(() => {
    if (!navTip) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest('.fnkeys .fnkey')) return;
      setNavTip(null);
      // 鼠标悬停提示不是浮窗；只有触屏轻点展开的提示才拦截背景的本次点击。
      if (e.pointerType !== 'mouse') shieldNextClick();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setNavTip(null); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [navTip]);

  // 吸顶栏高度写进 CSS 变量：锚点跳转与 scrollspy 用同一把尺，区块标题不被吸顶栏遮住
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const root = document.documentElement;
    const apply = () => root.style.setProperty('--header-h', `${el.offsetHeight}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--header-h');
    };
  }, []);

  // 点导航先把高亮锁到目标区块 1.1 秒：锚点平滑滚动期间、以及手机短页滚不到目标顶部时，
  // 不会被 scrollspy 抢走；用户自己滚轮/触摸/按键时立即释放锁，交还滚动联动。
  const pinNav = (id: NavId) => {
    navLockRef.current = id;
    sourceIntentRef.current = id === 'source';
    setActiveSection(id);
    window.setTimeout(() => { if (navLockRef.current === id) navLockRef.current = null; }, 1100);
  };

  // 导航当前项（滚动联动）：桌面看「吸顶栏 + 24px」线，到页底算数据源；
  // 手机页尾很短：在「顶部 ≤ 视口 55%」的候选里取离吸顶栏最近者；展开数据源时以数据源为准
  useEffect(() => {
    const ids: NavId[] = ['deals', 'stats', 'source'];
    let frame = 0;
    const update = () => {
      frame = 0;
      if (navLockRef.current) return;
      const mobile = window.matchMedia('(max-width: 900px)').matches;
      const barH = headerRef.current?.offsetHeight ?? 0;
      const anchor = barH + 24;
      let cur: NavId = 'deals';
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (mobile) {
        // 手机页尾短：在「顶部 ≤ 视口 55%」的候选区块里，取离吸顶栏下沿最近的那个；
        // 这样页底小屏也能高亮统计，展开数据源后点统计也不会被下面的数据源抢走。
        const line = window.innerHeight * 0.55;
        let best = Infinity;
        for (const id of ids) {
          const el = document.getElementById(id);
          if (!el) continue;
          const top = el.getBoundingClientRect().top;
          if (top > line) continue;
          const dist = Math.abs(top - anchor);
          if (dist < best) { best = dist; cur = id; }
        }
      } else {
        for (const id of ids) {
          const el = document.getElementById(id);
          if (el && el.getBoundingClientRect().top <= anchor) cur = id;
        }
        if (atBottom) cur = 'source';
      }
      if (sourceOpen && sourceIntentRef.current) {
        const src = document.getElementById('source');
        if (src && src.getBoundingClientRect().top < window.innerHeight - 80) cur = 'source';
      }
      setActiveSection(cur);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    const release = () => { navLockRef.current = null; };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.addEventListener('wheel', release, { passive: true });
    window.addEventListener('touchmove', release, { passive: true });
    window.addEventListener('keydown', release);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('wheel', release);
      window.removeEventListener('touchmove', release);
      window.removeEventListener('keydown', release);
    };
  }, [sourceOpen]);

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
    setWeekReportOpen(false);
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
  // 一周速览的综述弹窗：同样入历史栈，手机手势返回 / 浏览器返回优先关闭周报
  const openWeekReport = () => {
    if (weekReportOpen) return;
    setShareOpen(false);
    setSelDeal(null);
    window.history.pushState({ pmb: 'report' }, '');
    setWeekReportOpen(true);
  };
  const closeWeekReport = (viaPop = false) => {
    setWeekReportOpen(false);
    if (!viaPop && (window.history.state as { pmb?: string } | null)?.pmb === 'report') window.history.back();
  };
  // 一周速览卡的「热门题材」与交易表共用题材筛选；再次点击取消
  const selectWeekTheme = (t: string) => {
    setDealFilter((cur) => (cur === t ? '全部' : t));
    setDealViewReset((n) => n + 1);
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
      if (layer === 'report') {
        setShareOpen(false);
        setSelDeal(null);
        pushedRef.current = false;
        setWeekReportOpen(true);
        return;
      }
      setShareOpen(false);
      setWeekReportOpen(false);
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
      if (e.key === 'Escape') {
        if (shareOpen) closeShare();
        else if (weekReportOpen) closeWeekReport();
        else closeDeal();
        return;
      }
      if (shareOpen || weekReportOpen) return;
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
  }, [dealList, shareOpen, weekReportOpen]);

  // 弹窗打开时锁定背景滚动
  useEffect(() => {
    document.body.style.overflow = selDeal || weekReportOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [selDeal, weekReportOpen]);

  return (
    <div className="term">
      <BgField />
      {/* ── 品牌栏 ── */}
      <header ref={headerRef} className="brandbar">
        <BrandMark variant="coin" className="brand-mark" />
        <div className="brand-text">
          <div className="brand-title">Primary Market Billboard</div>
          <div className="brand-sub">
            <span className="brand-date" title={`数据更新于 ${DATA_ASOF}`} aria-label={`数据更新于 ${DATA_ASOF}`}>
              <CalendarDays size={12} aria-hidden="true" /> {DATA_ASOF.slice(5)}
            </span>
            {visitors && (
              <span className="brand-visitors-wrap">
                <button
                  type="button"
                  className="brand-visitors"
                  onClick={() => setVisOpen((v) => !v)}
                  aria-expanded={visOpen}
                  aria-label={`今日访问人数 ${visitors.today}，点按查看近 7 天`}
                >
                  <Eye size={12} aria-hidden="true" /> {visitors.today}
                </button>
                {visOpen && (
                  <span className="vis-pop" role="note">
                    <span className="vis-pop-head">近 7 天访问 <b>{visitors.week}</b></span>
                    <span className="vis-pop-list">
                      {visitors.days.map((d) => (
                        <span key={d.day} className="vis-pop-row">
                          <span>{d.day.slice(5)}</span><b>{d.visitors}</b>
                        </span>
                      ))}
                    </span>
                    <span className="vis-pop-foot">同一 IP 同一天仅计 1 次</span>
                  </span>
                )}
              </span>
            )}
          </div>
        </div>
        <nav className="fnkeys" aria-label="站内导航">
          {NAV_SECTIONS.map(({ id, label, Icon }) => {
            const current = activeSection === id;
            return (
              <a
                key={id}
                href={`#${id}`}
                className={`fnkey fnkey-icon${current ? ' fnkey-current' : ''}${navTip?.key === id ? ' fnkey-tip-open' : ''}`}
                aria-label={label}
                aria-current={current ? 'true' : undefined}
                data-tip={label}
                onPointerEnter={tipPointerEnter(id)}
                onPointerLeave={tipPointerLeave(id)}
                onPointerDown={tipPointerDown(id)}
                onFocus={tipFocus(id)}
                onBlur={tipBlur}
                onClick={() => pinNav(id)}
              >
                <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
              </a>
            );
          })}
          <button
            type="button" className={`fnkey fnkey-icon theme-btn${navTip?.key === 'theme' ? ' fnkey-tip-open' : ''}`} onClick={toggleTheme}
            aria-label={theme === 'dark' ? '切换到星昼' : '切换到星夜'}
            data-tip={theme === 'dark' ? '切到星昼' : '切到星夜'}
            onPointerEnter={tipPointerEnter('theme')}
            onPointerLeave={tipPointerLeave('theme')}
            onPointerDown={tipPointerDown('theme')}
            onFocus={tipFocus('theme')}
            onBlur={tipBlur}
          >
            {theme === 'dark'
              ? <Sun size={14} strokeWidth={1.8} aria-hidden="true" />
              : <Moon size={14} strokeWidth={1.8} aria-hidden="true" />}
          </button>
        </nav>
      </header>

      {/* ── 00 一周速览（独立卡片）── */}
      <WeekGlanceCard
        onSelect={openDeal}
        filter={dealFilter}
        onTheme={selectWeekTheme}
        onReadReport={openWeekReport}
      />

      {/* ── 01 一级市场交易 ── */}
      <section className="section" id="deals">
        <header className="section-head">
          <span className="section-title">DEAL FLOW</span>
        </header>
        <DealsPanel
          key={dealViewReset}
          selected={selDeal?.id ?? null}
          filter={dealFilter}
          setFilter={setDealFilter}
          onSelect={openDeal}
          onList={setDealList}
        />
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
          onClick={() => { setSourceOpen(!sourceOpen); pinNav('source'); }}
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
        <BrandMark variant="core" className="status-mark" />
        <span className="status-credit">
          <span className="status-by">by</span>
          <a
            className="status-lab"
            href="https://astralseek.bio/brand"
            target="_blank"
            rel="noopener noreferrer"
            title="在新标签页打开 AstralSeek 品牌页"
            aria-label="AstralSeek Lab（在新标签页打开 astralseek.bio/brand）"
          >
            <span className="status-lab-main">ASTRAL<em>SEEK</em></span>{' '}
            <span className="status-lab-tail">Lab</span>
          </a>
        </span>
        <span className="status-version" title="AstralSeek Lab 网站版本">v{APP_VERSION}</span>
        <span className="status-right">
          <span className="status-time">{clock.toLocaleTimeString('zh-CN', { hour12: false })}</span>
        </span>
      </footer>

      {/* ── 一周速览 · 本周融资综述 ── */}
      {weekReportOpen && <WeeklyReportDialog onClose={() => closeWeekReport()} />}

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
              <button className="modal-share" onClick={openShare} aria-label="分享这张交易卡片" title="分享这张交易卡片">
                <Share2 size={14} strokeWidth={1.7} aria-hidden="true" />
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
