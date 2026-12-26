import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeft, ChartColumn, Database, Eye, Handshake, Moon, Share2, Sun } from 'lucide-react';
import { StatsPanel, DetailPanel, DataSourcePanel, WeekGlanceCard } from './components/panels';
import DealsPanel from './components/DealsPanel';
import ExportDialog from './components/ExportDialog';
import WeeklyArticleDialog from './components/WeeklyArticleDialog';
import ArticlesArchiveDialog from './components/ArticlesArchiveDialog';
import ArticleShareDialog from './components/ArticleShareDialog';
import AmbientField from './components/AmbientField';
import BrandMark from './components/BrandMark';
import EventAnalytics from './components/EventAnalytics';
import { RhythmSectorSync } from './components/EventRhythmChart';
import PullToRefresh from './components/PullToRefresh';
import ShareDialog from './components/ShareDialog';
import TransactionListDialog from './components/TransactionListDialog';
import { DEALS, type Deal } from './lib/universe';
import { weekGlance } from './lib/stats';
import { weeklyArchiveArticles } from './lib/weekly';
import { getTheme, setTheme, type Theme } from './lib/theme';
import { parseResearchFilters, researchSearch, type ResearchFilters, type ResearchPeriod } from './lib/research';
import { parseWorkbenchView, setWorkbenchViewParam, type WorkbenchView } from './lib/workbench';
import { shieldNextClick } from './lib/overlayDismiss';
import { useIsMobile } from './lib/useIsMobile';
import pkg from '../package.json';

type VisitStats = { today: number; week: number; days: { day: string; visitors: number }[] };

// 站点版本：单一来源为 app/package.json 的 version（2026-12-20 起从 0.0.1 开始）
const APP_VERSION = pkg.version;

// 顶栏图标导航：交易=握手、统计=柱状图、数据源=数据库；纯图标 + 当前区块高亮。
const NAV_SECTIONS = [
  { id: 'deals', label: '交易', Icon: Handshake },
  { id: 'stats', label: '统计', Icon: ChartColumn },
  { id: 'source', label: '数据源', Icon: Database },
] as const;
type NavId = (typeof NAV_SECTIONS)[number]['id'];
type ArticleCenterState = { view: 'list' } | { view: 'article'; id: string };

function normalizeEventFilters(filters: ResearchFilters): ResearchFilters {
  const eventType = filters.eventType ?? 'all';
  return {
    ...filters,
    round: eventType === 'ipo' || eventType === 'ma' ? 'all' : filters.round,
    eventSubtype: eventType === 'ma' ? filters.eventSubtype ?? 'all' : 'all',
    status: eventType === 'ipo' || eventType === 'ma' ? filters.status ?? 'all' : 'all',
    listingMarket: eventType === 'ipo' ? filters.listingMarket ?? 'all' : 'all',
  };
}

function filtersFromLocation(): ResearchFilters {
  const params = new URLSearchParams(window.location.search);
  const filters = parseResearchFilters(params);
  // 兼容 v0.1.0 的 ?view= 深链；新链接统一只写 eventType。
  if (!params.has('eventType')) {
    const legacyView = parseWorkbenchView(params);
    if (legacyView !== 'overview') filters.eventType = legacyView;
  }
  return normalizeEventFilters(filters);
}

function revealSourceCard() {
  document.getElementById('source')?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  });
}

export default function App() {
  const isMobile = useIsMobile();
  const [selDeal, setSelDeal] = useState<Deal | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [researchFilters, setResearchFilters] = useState<ResearchFilters>(filtersFromLocation);
  const workbenchView: WorkbenchView = researchFilters.eventType === 'financing' || researchFilters.eventType === 'ipo' || researchFilters.eventType === 'ma'
    ? researchFilters.eventType
    : 'overview';
  const dealFilter = researchFilters.track;
  // 在「一周速览」卡切换题材时重置交易表（换 key 重挂载，清空搜索 / 市场筛选与展开状态）
  const [dealViewReset, setDealViewReset] = useState(0);
  // 只记录从周卡/热门板块点进去的筛选；DEAL FLOW 页签自己设的筛选不被空白点击误清。
  const weekThemePickedRef = useRef(false);
  const weekSnapshot = useMemo(() => weekGlance(), []);
  const weeklyArchiveList = useMemo(() => weeklyArchiveArticles(weekSnapshot), [weekSnapshot]);
  // 行业动态：列表 / 文章两态共用同一个弹窗历史层；分享层叠在文章之上。
  // ?article=<id> 在首帧直接确定文章，避免 effect 里同步 setState 引发额外渲染。
  const [articleCenter, setArticleCenter] = useState<ArticleCenterState | null>(() => {
    const id = new URLSearchParams(window.location.search).get('article');
    return id && weeklyArchiveList.some((article) => article.id === id) ? { view: 'article', id } : null;
  });
  const [articleShareOpen, setArticleShareOpen] = useState(false);
  const [dealList, setDealList] = useState<Deal[]>(DEALS);
  const [processListOpen, setProcessListOpen] = useState(false);
  const [processRows, setProcessRows] = useState<Deal[]>([]);
  const [customDealRows, setCustomDealRows] = useState<Deal[] | null>(null);
  const [visitors, setVisitors] = useState<VisitStats | null>(null);
  // 访客明细：眼睛图标 + 数字，点按展开近 7 天明细
  const [visOpen, setVisOpen] = useState(false);
  // 顶栏图标导航当前区块（随滚动联动）
  const [activeSection, setActiveSection] = useState<NavId>('deals');
  const headerRef = useRef<HTMLElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const navLockRef = useRef<NavId | null>(null);
  const sourceIntentRef = useRef(false);
  const sourceRevealRef = useRef(false);
  // 数据源卡片默认折叠，点击标题行展开（2026-12-12 老板令）
  const [sourceOpen, setSourceOpen] = useState(false);
  // 星昼/星夜：初值取 boot 脚本写到 <html data-theme> 上的结果
  const [theme, setThemeState] = useState<Theme>(() => getTheme());
  // 本地视觉预览可用 ?glow=off 对照；不增加或移动任何页面控件。
  const ambientPreviewEnabled = useMemo(() => {
    const value = new URLSearchParams(window.location.search).get('glow');
    return value !== 'off' && value !== '0' && value !== 'false';
  }, []);
  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setThemeState(next);
  };
  // 移动端手势返回：弹窗入栈历史，滑动返回/系统返回键只关弹窗不退出站点
  const pushedRef = useRef(false);
  const processPushedRef = useRef(false);
  const shareClosingRef = useRef(false);
  const touchX = useRef<number | null>(null);
  const titleTapRef = useRef(0);
  const scrollPageTop = () => {
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    window.scrollTo({ top: 0, behavior });
  };
  // 手机端双击站名回顶：dblclick 兜底 + 触屏双点检测（360ms 内两次 pointerup）。
  const onBrandTitlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || !window.matchMedia('(max-width: 900px)').matches) return;
    const now = performance.now();
    if (now - titleTapRef.current <= 360) {
      titleTapRef.current = 0;
      scrollPageTop();
    } else {
      titleTapRef.current = now;
    }
  };
  const onBrandTitleDoubleClick = () => {
    if (window.matchMedia('(max-width: 900px)').matches) scrollPageTop();
  };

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
  // 数据源是折叠卡片：点顶栏数据库图标直接展开；点其他顶栏图标则收起。
  // 鼠标移出数据源卡片（前往其他卡片）也收起，触屏指针抬起不触发，避免手机点标题后被误关。
  const onNavClick = (id: NavId) => {
    // 首次展开后再滚动一次：浏览器默认锚点只能量到折叠时的高度，展开的内容会留在屏外。
    if (id === 'source') {
      if (sourceOpen) revealSourceCard();
      else sourceRevealRef.current = true;
    }
    setSourceOpen(id === 'source');
    pinNav(id);
  };
  const onSourcePointerLeave = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse') setSourceOpen(false);
  };
  useEffect(() => {
    if (!sourceOpen) {
      sourceRevealRef.current = false;
      return;
    }
    if (!sourceRevealRef.current) return;
    // 等 0fr→1fr 的展开过渡走完再滚动；过早调用会被折叠时尚短的页面高度截住。
    const timer = window.setTimeout(() => {
      sourceRevealRef.current = false;
      revealSourceCard();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [sourceOpen]);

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
  }, []);

  // 支持 ?article=<id> 直达某篇行业动态：首帧状态已给出文章；这里只给浏览器返回补上历史层。
  useEffect(() => {
    if (!articleCenter || articleCenter.view !== 'article') return;
    if ((window.history.state as { pmb?: string } | null)?.pmb === 'articles') return;
    window.history.pushState({ pmb: 'articles', view: 'article', id: articleCenter.id }, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openDeal(d: Deal, rows?: Deal[]) {
    setShareOpen(false);
    setArticleCenter(null);
    setArticleShareOpen(false);
    setProcessListOpen(false);
    setCustomDealRows(rows ?? null);
    setSelDeal(d);
    if (!pushedRef.current) {
      window.history.pushState({ pmb: 'deal' }, '');
      pushedRef.current = true;
    }
  }
  const closeDeal = (viaPop = false) => {
    setShareOpen(false);
    setSelDeal(null);
    setCustomDealRows(null);
    setProcessListOpen(false);
    if (pushedRef.current) {
      pushedRef.current = false;
      if (!viaPop) {
        if (processPushedRef.current) {
          processPushedRef.current = false;
          window.history.go(-2);
        } else window.history.back();
      }
    }
  };
  const openProcessList = () => {
    const rows = dealList.filter((deal) => deal.eventType === 'ipo'
      && ['announced', 'filed', 'hearing', 'offering'].includes(deal.status ?? 'announced')
      && deal.date >= weekSnapshot.weekStart && deal.date <= weekSnapshot.weekEnd);
    setProcessRows(rows);
    if (!processPushedRef.current) {
      window.history.pushState({ pmb: 'process-list' }, '');
      processPushedRef.current = true;
    }
    if (rows.length > 0) openDeal(rows[0], rows);
    else setProcessListOpen(true);
  };
  const closeProcessList = () => {
    setProcessListOpen(false);
    if (processPushedRef.current) {
      processPushedRef.current = false;
      window.history.back();
    }
  };
  const backToProcessList = () => {
    setShareOpen(false);
    setCustomDealRows(null);
    setSelDeal(null);
    pushedRef.current = false;
    if (processPushedRef.current) window.history.back();
    else setProcessListOpen(true);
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
  // 行业动态：列表 ⇄ 文章共用同一历史层；在层内切换只 replaceState，浏览器返回时才关闭整层。
  const showArticleCenter = (next: ArticleCenterState) => {
    setShareOpen(false);
    setSelDeal(null);
    setCustomDealRows(null);
    setProcessListOpen(false);
    setArticleShareOpen(false);
    const state = { pmb: 'articles', ...next };
    if (articleCenter) window.history.replaceState(state, '');
    else window.history.pushState(state, '');
    setArticleCenter(next);
  };
  const openArticleList = () => showArticleCenter({ view: 'list' });
  const openArticle = (id: string) => showArticleCenter({ view: 'article', id });
  const openArticleArchive = () => showArticleCenter({ view: 'list' });
  // 行业动态正文左右切换：沿用往期列表顺序，首尾循环；列表/文章共用历史层。
  const navArticle = (dir: 1 | -1) => {
    if (articleCenter?.view !== 'article' || weeklyArchiveList.length < 2) return;
    const i = weeklyArchiveList.findIndex((article) => article.id === articleCenter.id);
    if (i < 0) return;
    openArticle(weeklyArchiveList[(i + dir + weeklyArchiveList.length) % weeklyArchiveList.length].id);
  };
  const closeArticleCenter = (viaPop = false) => {
    setArticleShareOpen(false);
    setArticleCenter(null);
    if (!viaPop && (window.history.state as { pmb?: string } | null)?.pmb === 'articles') window.history.back();
  };
  // 一周速览卡的「热门板块」与交易表共用题材板块筛选；再次点击或点页面空白处取消。
  const selectWeekTheme = (t: string) => {
    const next = dealFilter === t ? '全部' : t;
    weekThemePickedRef.current = next !== '全部';
    setResearchFilters((current) => normalizeEventFilters({ ...current, eventType: current.eventType ?? 'all', track: next }));
    setDealViewReset((n) => n + 1);
  };
  const selectWorkbenchView = (view: WorkbenchView) => {
    setSourceOpen(false);
    const eventType = view === 'overview' ? 'all' : view;
    setResearchFilters((current) => normalizeEventFilters({ ...current, eventType, round: 'all' }));
    setDealViewReset((n) => n + 1);
  };
  const updateResearchFilters = (filters: ResearchFilters) => setResearchFilters(normalizeEventFilters(filters));
  const selectRhythmSector = (sector: string) => {
    // 从 ANALYTICS 改板块与从 DEAL FLOW 改题材等价，不沿用热门板块的“点空白取消”规则。
    weekThemePickedRef.current = false;
    setResearchFilters((current) => normalizeEventFilters({
      ...current,
      track: sector === '全部板块' ? '全部' : sector,
    }));
  };
  useEffect(() => {
    const url = new URL(window.location.href);
    const search = researchSearch(researchFilters);
    const deal = url.searchParams.get('deal');
    const article = url.searchParams.get('article');
    const glow = url.searchParams.get('glow');
    url.search = search;
    setWorkbenchViewParam(url, 'overview');
    if (deal) url.searchParams.set('deal', deal);
    if (article) url.searchParams.set('article', article);
    if (glow) url.searchParams.set('glow', glow);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }, [researchFilters]);
  useEffect(() => {
    if (dealFilter === '全部' || !weekThemePickedRef.current) return;
    const onBlankClick = (e: MouseEvent) => {
      if (!weekThemePickedRef.current) return;
      const target = e.target;
      if (!(target instanceof Element)) return;
      // 控件、项目行、链接、输入、弹层内点击都不属于“点空白处”，交给各自的原生行为。
      if (target.closest('button, a, input, textarea, select, label, summary, [role="button"], [role="tab"], [contenteditable="true"], [data-theme-filter-keep]')) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]')) return;
      weekThemePickedRef.current = false;
      setResearchFilters((current) => ({ ...current, track: '全部' }));
      setDealViewReset((n) => n + 1);
    };
    document.addEventListener('click', onBlankClick, true);
    return () => document.removeEventListener('click', onBlankClick, true);
  }, [dealFilter]);
  // 详情弹窗内左右切换（按当前列表顺序循环）
  const modalDealList = customDealRows ?? dealList;
  const navDeal = (dir: 1 | -1) => {
    setShareOpen(false);
    setSelDeal((cur) => {
      if (!cur || modalDealList.length < 2) return cur;
      const i = modalDealList.findIndex((d) => d.id === cur.id);
      if (i < 0) return cur;
      return modalDealList[(i + dir + modalDealList.length) % modalDealList.length];
    });
  };
  const selIdx = selDeal ? modalDealList.findIndex((d) => d.id === selDeal.id) : -1;

  // 系统返回（含 iOS 边缘滑动手势）按历史层逐级关闭：分享 → 文章/列表 → 交易详情 → 主页
  useEffect(() => {
    const onPop = () => {
      setResearchFilters(filtersFromLocation());
      shareClosingRef.current = false;
      const historyState = window.history.state as { pmb?: string; view?: 'list' | 'article'; id?: string } | null;
      const layer = historyState?.pmb;
      if (layer === 'share') { setShareOpen(true); return; }
      if (layer === 'articles') {
        setShareOpen(false);
        setSelDeal(null);
        pushedRef.current = false;
        setArticleShareOpen(false);
        setArticleCenter(historyState?.view === 'article' && historyState.id
          ? { view: 'article', id: historyState.id }
          : { view: 'list' });
        return;
      }
      if (layer === 'process-list') {
        setShareOpen(false);
        setArticleCenter(null);
        setArticleShareOpen(false);
        setSelDeal(null);
        setCustomDealRows(null);
        pushedRef.current = false;
        processPushedRef.current = true;
        setProcessListOpen(true);
        return;
      }
      setShareOpen(false);
      setArticleCenter(null);
      setArticleShareOpen(false);
      setProcessListOpen(false);
      processPushedRef.current = false;
      setCustomDealRows(null);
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
        else if (articleShareOpen) setArticleShareOpen(false);
        else if (articleCenter) closeArticleCenter();
        else if (processListOpen) closeProcessList();
        else closeDeal();
        return;
      }
      if (articleShareOpen) return;
      if (articleCenter?.view === 'article') {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        navArticle(e.key === 'ArrowRight' ? 1 : -1);
        return;
      }
      if (shareOpen || articleCenter) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      setSelDeal((cur) => {
        if (!cur || modalDealList.length < 2) return cur;
        const i = modalDealList.findIndex((d) => d.id === cur.id);
        if (i < 0) return cur;
        return modalDealList[(i + dir + modalDealList.length) % modalDealList.length];
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalDealList, shareOpen, articleCenter, articleShareOpen, processListOpen]);

  // 弹窗打开时锁定背景滚动
  useEffect(() => {
    document.body.style.overflow = selDeal || articleCenter || processListOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [selDeal, articleCenter, processListOpen]);

  // 交易详情：打开后聚焦关闭按钮，Tab 不离开弹窗，关闭后回到触发交易行。
  const detailOpen = selDeal !== null;
  useEffect(() => {
    if (!detailOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => modalRef.current?.querySelector<HTMLElement>('.modal-close')?.focus({ preventScroll: true }), 0);
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !modalRef.current) return;
      const focusable = Array.from(modalRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', trapFocus, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', trapFocus, true);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [detailOpen]);

  return (
    <div className="term">
      <AmbientField disabled={!ambientPreviewEnabled || Boolean(selDeal || articleCenter || processListOpen || exportOpen || shareOpen || articleShareOpen)} />
      <PullToRefresh />
      {/* ── 品牌栏 ── */}
      <header ref={headerRef} className="brandbar">
        <BrandMark variant="coin" className="brand-mark" />
        <div className="brand-text">
          <div
            className="brand-title"
            onPointerUp={onBrandTitlePointerUp}
            onDoubleClick={onBrandTitleDoubleClick}
          >Primary Market Billboard</div>
          <div className="brand-sub">
            {visitors && (
              <span className="brand-visitors-wrap">
                {/* 移动端取消点击👁：只保留今日人数纯展示，不弹近 7 天明细（2026-12-22 老板令） */}
                {isMobile ? (
                  <span className="brand-visitors brand-visitors-static" aria-label={`今日访问人数 ${visitors.today}`}>
                    <Eye size={12} aria-hidden="true" /> {visitors.today}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="brand-visitors"
                    onClick={() => { setSourceOpen(false); setVisOpen((v) => !v); }}
                    aria-expanded={visOpen}
                    aria-label={`今日访问人数 ${visitors.today}，点按查看近 7 天`}
                  >
                    <Eye size={12} aria-hidden="true" /> {visitors.today}
                  </button>
                )}
                {!isMobile && visOpen && (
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
        <div className="brand-actions">
          <nav className="fnkeys" aria-label="站内导航">
            {NAV_SECTIONS.map(({ id, label, Icon }) => {
              const current = activeSection === id;
              return (
                <a
                  key={id}
                  href={`#${id}`}
                  className={`fnkey fnkey-icon${current ? ' fnkey-current' : ''}`}
                  aria-label={label}
                  aria-current={current ? 'true' : undefined}
                  onClick={(e) => {
                    // 数据源展开由上面的 effect 在高度到位后统一滚动，避免和默认锚点抢滚动目标。
                    if (id === 'source') e.preventDefault();
                    onNavClick(id);
                  }}
                  aria-expanded={id === 'source' ? sourceOpen : undefined}
                  aria-controls={id === 'source' ? 'source-body' : undefined}
                >
                  <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                </a>
              );
            })}
          </nav>
          <button
            type="button" className="fnkey theme-btn" onClick={() => { setSourceOpen(false); toggleTheme(); }}
            aria-label={theme === 'dark' ? '切换到星昼' : '切换到星夜'}
          >
            {theme === 'dark'
              ? <Sun size={16} strokeWidth={1.8} aria-hidden="true" />
              : <Moon size={16} strokeWidth={1.8} aria-hidden="true" />}
          </button>
        </div>
      </header>

      {/* ── 00 一周速览（独立卡片）── */}
      <WeekGlanceCard
        onSelect={openDeal}
        filter={dealFilter}
        rows={dealList}
        view={workbenchView}
        onViewChange={selectWorkbenchView}
        onOpenProcess={openProcessList}
        onTheme={selectWeekTheme}
        onOpenArticle={openArticle}
        onOpenArticles={openArticleList}
      />

      {/* ── 01 一级市场交易 ── */}
      <section className="section" id="deals">
        <header className="section-head">
          <span className="section-title">DEAL FLOW</span>
        </header>
        <DealsPanel
          key={dealViewReset}
          selected={selDeal?.id ?? null}
          filters={researchFilters}
          setFilters={updateResearchFilters}
          view={workbenchView}
          onSelect={openDeal}
          onList={setDealList}
          onExport={() => setExportOpen(true)}
        />
      </section>

      {/* ── 02 交易统计 ── */}
      <RhythmSectorSync onSectorChange={selectRhythmSector}>
        <section className="section" id="stats">
          <header className="section-head">
            <span className="section-title">ANALYTICS</span>
          </header>
          {(workbenchView === 'overview' || workbenchView === 'financing') && <StatsPanel rows={dealList} filters={researchFilters} setFilters={updateResearchFilters} onViewChange={selectWorkbenchView} />}
          {(workbenchView === 'ipo' || workbenchView === 'ma') && <EventAnalytics view={workbenchView} rows={dealList} period={researchFilters.period} globalSector={researchFilters.track} onPeriodChange={(period: ResearchPeriod) => updateResearchFilters({ ...researchFilters, period })} onViewChange={selectWorkbenchView} />}
        </section>
      </RhythmSectorSync>

      {/* ── 03 数据源（默认折叠） ── */}
      <section
        className={`section section-collapsible ${sourceOpen ? 'source-open' : 'source-closed'}`}
        id="source"
        onPointerLeave={onSourcePointerLeave}
      >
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
            <DataSourcePanel view={workbenchView} rows={dealList} />
          </div>
        </div>
      </section>

      {/* ── 状态栏 ── */}
      <footer className="statusbar">
        <BrandMark variant="core" className="status-mark" />
        <span className="status-credit">
          <span className="status-by">powered by</span>
          <a
            className="status-lab"
            href="https://astralseek.bio/brand"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="AstralSeek Lab（在新标签页打开 astralseek.bio/brand）"
          >
            <span className="status-lab-main">ASTRAL<em>SEEK</em></span>{' '}
            <span className="status-lab-tail">Lab</span>
          </a>
        </span>
        <span className="status-version">v{APP_VERSION}</span>
      </footer>

      {/* ── 行业动态：往期列表 + 文章详情 + 分享 ── */}
      {articleCenter?.view === 'list' && (
        <ArticlesArchiveDialog articles={weeklyArchiveList} onSelect={openArticle} onClose={() => closeArticleCenter()} />
      )}
      {articleCenter?.view === 'article' && (() => {
        const currentArticle = weeklyArchiveList.find((article) => article.id === articleCenter.id);
        if (!currentArticle) {
          return <ArticlesArchiveDialog articles={weeklyArchiveList} onSelect={openArticle} onClose={() => closeArticleCenter()} />;
        }
        return (
          <>
            <WeeklyArticleDialog
              article={currentArticle}
              onClose={() => closeArticleCenter()}
              onShare={() => setArticleShareOpen(true)}
              onBack={openArticleArchive}
              onPrev={() => navArticle(-1)}
              onNext={() => navArticle(1)}
              canNavigate={weeklyArchiveList.length > 1}
            />
            {articleShareOpen && (
              <ArticleShareDialog article={currentArticle} onClose={() => setArticleShareOpen(false)} />
            )}
          </>
        );
      })()}

      {processListOpen && (
        <TransactionListDialog title="IPO 进程中" deals={processRows} onSelect={(deal) => openDeal(deal, processRows)} onClose={closeProcessList} />
      )}

      {/* ── 交易详情弹窗 ── */}
      {selDeal && (
        <div className="modal-mask" role="dialog" aria-modal="true" aria-label="交易详情" onClick={() => closeDeal()}>
          {modalDealList.length > 1 && (
            <button className="modal-nav modal-nav-l" aria-label="上一笔"
              onClick={(e) => { e.stopPropagation(); navDeal(-1); }}>‹</button>
          )}
          <div
            ref={modalRef}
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
              {customDealRows && <button type="button" className="modal-back" onClick={backToProcessList} aria-label="返回 IPO 进程中列表"><ArrowLeft size={16} /></button>}
              <span className="modal-title">交易详情</span>
              {selIdx >= 0 && modalDealList.length > 1 && (
                <span className="modal-idx">{selIdx + 1} / {modalDealList.length}</span>
              )}
              <button className="modal-share" onClick={openShare} aria-label="分享这张交易卡片">
                <Share2 size={14} strokeWidth={1.7} aria-hidden="true" />
              </button>
              <button className="modal-close" onClick={() => closeDeal()} aria-label="关闭">✕</button>
            </div>
            <div className="modal-body">
              <DetailPanel deal={selDeal} />
            </div>
          </div>
          {modalDealList.length > 1 && (
            <button className="modal-nav modal-nav-r" aria-label="下一笔"
              onClick={(e) => { e.stopPropagation(); navDeal(1); }}>›</button>
          )}
        </div>
      )}

      {/* ── 交易卡片分享弹窗 ── */}
      {selDeal && shareOpen && <ShareDialog deal={selDeal} onClose={closeShare} />}
      {exportOpen && <ExportDialog rows={dealList} filters={researchFilters} view={workbenchView} onClose={() => setExportOpen(false)} />}
    </div>
  );
}
