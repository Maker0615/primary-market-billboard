// ── 黑白金 SVG 图表库：季度双轴图 / 横向条形 / 环形图 ───────────────────────
// 颜色全部走 CSS 变量（style 属性下发，SVG 表现属性不支持 var()），
// 星昼/星夜切换零 JS 重渲染。
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Maximize2, Minimize2, X } from 'lucide-react';
import { monthly, weekly, quarterly, RHYTHM_TRACKS, type Bucket, type QuarterPoint, type RhythmPoint } from '../lib/stats';
import { useIsMobile } from '../lib/useIsMobile';
import { shieldNextClick } from '../lib/overlayDismiss';
import { InfoTip } from './InfoTip';

export const GOLD = 'var(--gold)';
export const GOLD_DIM = 'var(--gold-dim)';
export const IVORY = 'var(--ink)';
export const GRAY = 'var(--ink-50)';
export const HAIRLINE = 'var(--hairline)';
const BG = 'var(--bg)';

// 题材配色：同一题材在环形图与轮次堆叠条中同色（双主题各一套，见 index.css）
export const DONUT_COLORS = [
  'var(--donut-1)', 'var(--donut-2)', 'var(--donut-3)', 'var(--donut-4)',
  'var(--donut-5)', 'var(--donut-6)', 'var(--donut-7)',
];

function fmtUSDm(usdM: number): string {
  return usdM >= 1000 ? `$${(usdM / 1000).toFixed(1)}B` : `$${Math.round(usdM)}M`;
}

// ═══ ① 节奏：中美双柱（笔数）× 中美双线（金额）双轴，支持周/月/季 ══════════
const RANGES = [
  { key: '1m', label: '1个月', unit: '周度', n: 5 },
  { key: '3m', label: '3个月', unit: '周度', n: 13 },
  { key: '6m', label: '6个月', unit: '月度', n: 6 },
  { key: '1y', label: '近 1 年', unit: '月度', n: 12 },
  { key: 'all', label: '全部', unit: '季度', n: 0 },
] as const;

type MobileMenu = 'range' | 'track';

// Screen Orientation 的 lock/unlock 尚未进入 TS 的 DOM 类型；iOS 也不支持，全部按可选能力调用。
type LockableOrientation = { lock?: (orientation: string) => Promise<void>; unlock?: () => void };
const orientationApi = () => screen.orientation as unknown as LockableOrientation | undefined;

export function QuarterlyChart({ data, onUnitChange, note }: { data: QuarterPoint[]; onUnitChange?: (unit: string) => void; note?: ReactNode }) {
  const [rangeKey, setRangeKey] = useState<string>('all');
  const [track, setTrack] = useState<string>('全部赛道');
  const [mktFilter, setMktFilter] = useState<'CN' | 'US' | null>(null);
  // 移动端的赛道与时间范围共用同一套浮窗状态、定位和样式；浮窗挂 body（fixed），
  // 不被后一张玻璃卡片盖住，也不占用图表排版。
  const [menu, setMenu] = useState<(CSSProperties & { kind: MobileMenu; up: boolean }) | null>(null);
  const rangeOpen = menu?.kind === 'range';
  const trackOpen = menu?.kind === 'track';
  const rangeAnchorRef = useRef<HTMLDivElement>(null);
  const trackAnchorRef = useRef<HTMLDivElement>(null);
  const menuPopRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  // 全屏浮层：null=正常；mobile=手机端（含原生全屏 + 尝试横屏）；desktop=保留 banner 的整屏浮层。
  // 进入时锁定布局模式，横竖屏切换 / 视口跨过 900px 断点后仍保持同一套控件，不闪回桌面样式。
  const [fullMode, setFullMode] = useState<'mobile' | 'desktop' | null>(null);
  const full = fullMode !== null;
  const fullMobile = fullMode === 'mobile';
  // 全屏后保持进入时的控件形态，旋屏或跨过 900px 断点时不会突然换一套控件。
  const mobileControls = full ? fullMobile : isMobile;
  const fullRef = useRef(false);
  fullRef.current = full;
  const fsCloseRef = useRef<HTMLButtonElement>(null);
  const chartFrameRef = useRef<HTMLDivElement>(null);
  const [fsFrameSize, setFsFrameSize] = useState<{ w: number; h: number } | null>(null);
  // 手机端锁 body 滚动时浏览器会把 scrollY 夹到新的最大可滚动位置；退出全屏要回到进入前的位置。
  const savedScrollRef = useRef(0);
  // 双击（鼠标 dblclick / 触屏 double-tap）统一用 pointerup 计时判定，避免浏览器只对鼠标派发 dblclick。
  const lastTapRef = useRef<{ x: number; y: number; t: number; type: string } | null>(null);
  const swipeRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const range = RANGES.find((r) => r.key === rangeKey) ?? RANGES[RANGES.length - 1];
  const quarterData = useMemo(
    () => (track === '全部赛道' ? data : quarterly(track)),
    [data, track],
  );
  const view: RhythmPoint[] = useMemo(() => {
    if (range.unit === '周度') return weekly(range.n, track);
    if (range.unit === '月度') return monthly(range.n, track);
    return range.n > 0 ? quarterData.slice(-range.n) : quarterData;
  }, [range, track, quarterData]);
  // 移动端选择浮窗：点空白 / 滚动 / Esc 收起；下方空间不足时向上展开。
  // 两个触发器互相点击时直接切换，不吞掉这一下点击。
  useEffect(() => {
    if (!menu) return;
    const onDown = (ev: PointerEvent) => {
      if (!(ev.target instanceof Node)) return;
      if (rangeAnchorRef.current?.contains(ev.target) || trackAnchorRef.current?.contains(ev.target) ||
          menuPopRef.current?.contains(ev.target)) return;
      setMenu(null);
      shieldNextClick();
    };
    const onScroll = (ev: Event) => {
      // 矮屏上的赛道菜单会在浮窗内部滚动，不能因此把菜单收起。
      if (ev.target instanceof Node && menuPopRef.current?.contains(ev.target)) return;
      setMenu(null);
    };
    const onResize = () => setMenu(null);
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setMenu(null); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [menu]);
  const selectRange = (next: (typeof RANGES)[number]) => {
    setRangeKey(next.key);
    onUnitChange?.(next.unit);
    setMenu(null);
  };
  const selectTrack = (next: string) => {
    setTrack(next);
    setMenu(null);
  };
  const toggleMenu = (kind: MobileMenu) => {
    if (menu?.kind === kind) {
      setMenu(null);
      return;
    }
    const anchor = kind === 'track' ? trackAnchorRef.current : rangeAnchorRef.current;
    const r = anchor?.getBoundingClientRect();
    if (!r) return;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const below = vh - r.bottom;
    const up = below - 21 < 400 && r.top > below;
    // 给浮窗留出 12px 的视口安全边距；矮屏时缩短并允许列表内部滚动。
    const maxHeight = Math.max(160, Math.min(400, up ? r.top - 21 : below - 21));
    // 菜单默认右缘对齐自己的触发器；极窄屏时夹在左右各 12px 的安全区内。
    const width = Math.min(220, vw - 24);
    const right = Math.max(12, Math.min(vw - r.right, vw - width - 12));
    setMenu(up
      ? { kind, position: 'fixed', left: 'auto', right, bottom: vh - r.top + 9, top: 'auto', up: true, maxHeight }
      : { kind, position: 'fixed', left: 'auto', right, top: r.bottom + 9, bottom: 'auto', up: false, maxHeight });
  };

  // ── 交易节奏全屏查看 ────────────────────────────────────────────────────────
  // 桌面：不进浏览器原生全屏，浮层从吸顶栏下沿铺到视口底部（banner 仍可见、不遮挡）；
  // 手机：双指点按进入，尝试原生全屏 + 锁定横屏，失败时退化为铺满视口的浮层。
  const isInteractive = (target: EventTarget | null) =>
    target instanceof Element && !!target.closest('button, a, select, option, input, textarea, label, [role="button"]');

  const enterFull = () => {
    if (fullRef.current) return;
    const mode = isMobile ? 'mobile' : 'desktop';
    savedScrollRef.current = window.scrollY;
    lastTapRef.current = null;
    swipeRef.current = null;
    setMenu(null);
    setFullMode(mode);
    if (mode === 'mobile') {
      try {
        const el = document.documentElement;
        if (typeof el.requestFullscreen === 'function') {
          void el.requestFullscreen().then(() => {
            try { void orientationApi()?.lock?.('landscape')?.catch(() => {}); } catch { /* ignore */ }
          }).catch(() => {});
        }
      } catch { /* 原生全屏不可用时用页面内浮层兜底 */ }
    }
  };
  const exitFull = () => {
    if (!fullRef.current) return;
    fullRef.current = false;
    lastTapRef.current = null;
    swipeRef.current = null;
    setMenu(null);
    setFullMode(null);
    try { orientationApi()?.unlock?.(); } catch { /* ignore */ }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };

  // 双击进入 / 退出：鼠标与触屏统一用 pointerup 的时间 + 距离判定（触屏不一定会派发 dblclick）。
  const handleRhythmPointerUp = (e: React.PointerEvent<HTMLDivElement>, action: () => void) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (isInteractive(e.target)) { lastTapRef.current = null; return; }
    const now = performance.now();
    const prev = lastTapRef.current;
    const isDouble = !!prev && prev.type === e.pointerType && now - prev.t < 380 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 32;
    if (isDouble) {
      lastTapRef.current = null;
      action();
    } else {
      lastTapRef.current = { x: e.clientX, y: e.clientY, t: now, type: e.pointerType };
    }
  };
  const onFsPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isInteractive(e.target)) { swipeRef.current = null; lastTapRef.current = null; return; }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    swipeRef.current = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  const onFsPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = swipeRef.current;
    swipeRef.current = null;
    if (isInteractive(e.target)) { lastTapRef.current = null; return; }
    if (s && e.pointerType !== 'mouse') {
      const dy = e.clientY - s.y;
      const dx = e.clientX - s.x;
      if (performance.now() - s.t < 900 && dy > 64 && Math.abs(dy) > Math.abs(dx) * 1.25) {
        lastTapRef.current = null;
        exitFull();
        return;
      }
    }
    handleRhythmPointerUp(e, exitFull);
  };

  // 全屏期间：锁背景滚动（补偿滚动条宽度）、隐藏长列表浮钮、聚焦关闭按钮。
  useEffect(() => {
    if (!full) return;
    const root = document.documentElement;
    root.classList.add('rhythm-fs-open');
    const prevOverflow = document.body.style.overflow;
    const prevPad = document.body.style.paddingRight;
    const scrollGap = window.innerWidth - root.clientWidth;
    document.body.style.overflow = 'hidden';
    if (scrollGap > 0) document.body.style.paddingRight = `${scrollGap}px`;
    const focusTimer = window.setTimeout(() => fsCloseRef.current?.focus({ preventScroll: true }), 40);
    const savedY = savedScrollRef.current;
    return () => {
      window.clearTimeout(focusTimer);
      root.classList.remove('rhythm-fs-open');
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPad;
      // 锁滚动期间移动端 scrollY 会被浏览器夹小；退出后恢复用户原来的阅读位置。
      window.scrollTo({ top: savedY, behavior: 'instant' as ScrollBehavior });
    };
  }, [full]);
  // 全屏图表按实际可用画布比例绘制，而不是固定 560:246 后在剩余空间里居中留白：
  // 手机竖屏画布会旋转 90°，量到的是旋转前的逻辑画布；平板/桌面则按横向画布铺满。
  useLayoutEffect(() => {
    if (!full) { setFsFrameSize(null); return; }
    const el = chartFrameRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w <= 0 || h <= 0) return;
      setFsFrameSize((prev) => (prev?.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, [full, fullMode]);
  useEffect(() => {
    if (!full) return;
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !menu) exitFull(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [full, menu]);
  // 用户用系统返回 / 原生全屏自身手势退出时，同步收起浮层。
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && fullRef.current) {
        fullRef.current = false;
        setFullMode(null);
        setMenu(null);
        lastTapRef.current = null;
        swipeRef.current = null;
        try { orientationApi()?.unlock?.(); } catch { /* ignore */ }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const W = 560;
  const H = full && fsFrameSize ? Math.round((W * fsFrameSize.h / fsFrameSize.w) * 100) / 100 : 246;
  const PL = full ? 22 : 34, PR = full ? 24 : 46, PT = full ? 20 : 26, PB = full ? 26 : 30;
  const iw = W - PL - PR, ih = H - PT - PB;
  const showCN = mktFilter !== 'US';
  const showUS = mktFilter !== 'CN';
  const maxC = Math.max(1, ...view.flatMap((d) => [showCN ? d.cn.count : 0, showUS ? d.us.count : 0]));
  const maxA = Math.max(1, ...view.flatMap((d) => [showCN ? d.cn.usdM : 0, showUS ? d.us.usdM : 0]));
  // 13 周这类密集周度窗：柱子/折线/悬浮明细保留每一周，金额牌与横轴刻度隔周标，
  // 避免 46 宽的金额牌在 37 的周间距里互相压住（端点必标）。
  const dense = view.length > 8;
  const labeled = (i: number) => !dense || i % 2 === 0 || i === view.length - 1;
  const bw = Math.min(26, (iw / view.length) * 0.32);
  const gap = 3;
  const x = (i: number) => PL + (iw / view.length) * (i + 0.5);
  const yC = (c: number) => PT + ih - (c / maxC) * ih;
  const yA = (a: number) => PT + ih - (a / maxA) * ih;
  const CN_RED = 'var(--cn-red)', US_BLUE = 'var(--us-blue)';
  const CN_RED_INK = 'var(--cn-red-ink)', US_BLUE_INK = 'var(--us-blue-ink)';
  const series = [
    ...(showCN ? [{ m: 'cn' as const, color: CN_RED, ink: CN_RED_INK, badge: 'var(--mkt-badge-cn)', label: '中国' }] : []),
    ...(showUS ? [{ m: 'us' as const, color: US_BLUE, ink: US_BLUE_INK, badge: 'var(--mkt-badge-us)', label: '美国' }] : []),
  ];
  const ON_BAR = 'var(--on-mkt-bar)';
  // 短柱笔数标签仍用底色光晕；金额标签用圆角小底牌，压柱时更清晰
  const halo = { paintOrder: 'stroke', stroke: 'var(--bg-raise)', strokeWidth: 3, strokeLinejoin: 'round' } as const;
  const chartBody = (
    <>
      <div className="q-legend">
        <button
          type="button"
          className={`q-legend-item q-legend-btn ${showCN ? '' : 'q-legend-off'}`}
          aria-pressed={mktFilter === 'CN'}
          title="点击仅看中国，再次点击恢复全部"
          onClick={() => setMktFilter((cur) => (cur === 'CN' ? null : 'CN'))}
        >
          <i style={{ background: CN_RED }} />中国
        </button>
        <button
          type="button"
          className={`q-legend-item q-legend-btn ${showUS ? '' : 'q-legend-off'}`}
          aria-pressed={mktFilter === 'US'}
          title="点击仅看美国，再次点击恢复全部"
          onClick={() => setMktFilter((cur) => (cur === 'US' ? null : 'US'))}
        >
          <i style={{ background: US_BLUE }} />美国
        </button>
      </div>
      <div className="q-chart-stage">
        <div className="q-chart-frame" ref={chartFrameRef}>
          <svg viewBox={`0 0 ${W} ${H}`} className="chart">
            {/* 网格 */}
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <line key={f} x1={PL} x2={W - PR} y1={PT + ih * (1 - f)} y2={PT + ih * (1 - f)} style={{ stroke: HAIRLINE }} strokeWidth="0.6" />
            ))}
            {view.map((d, i) => (
              <g key={d.label}>
                {series.map(({ m: mk, color, ink, label }) => {
                  const m = d[mk];
                  const cx = x(i) + (series.length === 2 ? (mk === 'cn' ? -(bw + gap) / 2 : (bw + gap) / 2) : 0);
                  const bh = PT + ih - yC(m.count);
                  return (
                    <g key={label}>
                      <rect x={cx - bw / 2} y={yC(m.count)} width={bw} height={Math.max(bh, m.count > 0 ? 2 : 0)}
                        style={{ fill: m.count ? color : 'transparent' }} opacity={0.88}>
                        <title>{`${d.fullLabel} ${label}：${m.count} 笔 · ${fmtUSDm(m.usdM)}`}</title>
                      </rect>
                      {m.count > 0 && bh >= 18 && (
                        <text x={cx} y={yC(m.count) + 13} textAnchor="middle" fontSize="11" fontWeight="600" style={{ fill: ON_BAR }}>{m.count}</text>
                      )}
                      {m.count > 0 && bh < 18 && (
                        <text x={cx} y={yC(m.count) - 4} textAnchor="middle" fontSize="10.5" fontWeight="600" style={{ fill: ink, ...halo }}>{m.count}</text>
                      )}
                    </g>
                  );
                })}
                {labeled(i) && <text x={x(i)} y={H - 10} textAnchor="middle" fontSize="11.5" style={{ fill: GRAY }}>{d.label}</text>}
              </g>
            ))}
            {series.map(({ m: mk, color }) => (
              <path key={mk} d={view.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${yA(d[mk].usdM)}`).join(' ')} fill="none" style={{ stroke: color }} strokeWidth="1.4" />
            ))}
            {view.map((d, i) => {
              const usHigher = d.us.usdM >= d.cn.usdM;
              return (
                <g key={i}>
                  {series.map(({ m: mk, color, badge, label }) => {
                    const m = d[mk];
                    const rawDy = series.length === 1 ? -8 : (mk === 'us' ? (usHigher ? -8 : 14) : (usHigher ? 14 : -8));
                    // 贴底点下方标签会压横轴季度文字，改放上方
                    const dy = rawDy > 0 && yA(m.usdM) + rawDy > H - 26 ? -8 : rawDy;
                    // 单市场置顶时若压顶边则改放下方
                    const dyFinal = series.length === 1 && yA(m.usdM) + dy < PT - 4 ? 14 : dy;
                    return (
                      <g key={label}>
                        <circle cx={x(i)} cy={yA(m.usdM)} r={2.5} style={{ fill: BG, stroke: color }} strokeWidth="1.3">
                          <title>{`${d.fullLabel} ${label}金额：${fmtUSDm(m.usdM)}`}</title>
                        </circle>
                        {m.usdM > 0 && labeled(i) && (
                          <g>
                            <rect
                              x={x(i) - 23} y={yA(m.usdM) + dyFinal - 11} width={46} height={15} rx={3}
                              style={{ fill: 'var(--mkt-badge-bg)', stroke: 'var(--gold-dim)' }} strokeWidth="0.5"
                            />
                            <text x={x(i)} y={yA(m.usdM) + dyFinal} textAnchor="middle" fontSize="10.5" fontWeight="600" style={{ fill: badge }}>{fmtUSDm(m.usdM)}</text>
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
      <div className="q-toolbar">
        {mobileControls ? (
          <div className="q-range-anchor" ref={trackAnchorRef}>
            <button
              type="button"
              className="q-range-trigger q-track-trigger"
              aria-label={`选择交易赛道，当前 ${track}`}
              aria-expanded={trackOpen}
              aria-controls="q-track-drawer"
              aria-haspopup="dialog"
              onClick={() => toggleMenu('track')}
            >
              <span>{track}</span>
              <ChevronDown size={12} strokeWidth={2} className={trackOpen ? 'q-range-chev-open' : ''} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <select
            className="q-range-select q-theme-select"
            aria-label="选择赛道，筛选交易节奏"
            title="按赛道筛选交易节奏"
            value={track}
            onChange={(e) => setTrack(e.target.value)}
          >
            {RHYTHM_TRACKS.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        )}
        {mobileControls ? (
          <div className="q-range-anchor" ref={rangeAnchorRef}>
            <button
              type="button"
              className="q-range-trigger"
              aria-label={`调整时间轴范围，当前 ${range.label}，${range.unit}`}
              aria-expanded={rangeOpen}
              aria-controls="q-range-drawer"
              aria-haspopup="dialog"
              onClick={() => toggleMenu('range')}
            >
              <span>{range.label}</span>
              <ChevronDown size={12} strokeWidth={2} className={rangeOpen ? 'q-range-chev-open' : ''} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <select
            className="q-range-select"
            aria-label="调整时间轴范围"
            value={rangeKey}
            onChange={(e) => {
              const next = RANGES.find((r) => r.key === e.target.value) ?? RANGES[RANGES.length - 1];
              selectRange(next);
            }}
          >
            {RANGES.map((r) => (
              <option key={r.key} value={r.key}>{r.label}</option>
            ))}
          </select>
        )}
        {!mobileControls && (
          <button
            ref={fsCloseRef}
            type="button"
            className="q-fs-btn"
            onClick={() => (full ? exitFull() : enterFull())}
            aria-label={full ? '退出全屏' : '全屏查看交易节奏'}
            title={full ? '退出全屏' : '全屏查看交易节奏'}
          >
            {full ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
          </button>
        )}
      </div>
      {menu && createPortal(
        <div
          ref={menuPopRef}
          id={menu.kind === 'track' ? 'q-track-drawer' : 'q-range-drawer'}
          className={`q-range-pop${menu.kind === 'track' ? ' q-track-pop' : ''}${menu.up ? ' q-range-pop-up' : ''}${full ? ' q-range-pop-fs' : ''}`}
          role="dialog" aria-label={menu.kind === 'track' ? '选择交易赛道' : '选择时间范围'}
          style={{ position: 'fixed', left: 'auto', right: menu.right, top: menu.top, bottom: menu.bottom, maxHeight: menu.maxHeight }}
        >
          <div className="q-range-pop-head">
            <span className="q-range-pop-title">{menu.kind === 'track' ? '交易赛道' : '时间范围'}</span>
          </div>
          {menu.kind === 'range' ? (
            <div className="q-range-list">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  className={`q-range-opt${rangeKey === r.key ? ' q-range-opt-on' : ''}`}
                  aria-pressed={rangeKey === r.key}
                  onClick={() => selectRange(r)}
                >
                  <span>{r.label}</span>
                  <span className="q-range-unit">{r.unit}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="q-range-list q-track-list">
              {RHYTHM_TRACKS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`q-range-opt${track === t ? ' q-range-opt-on' : ''}`}
                  aria-pressed={track === t}
                  onClick={() => selectTrack(t)}
                >
                  <span>{t}</span>
                </button>
              ))}
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );

  if (full) {
    return createPortal(
      <div
        className={`rhythm-fs${fullMobile ? ' rhythm-fs-mobile' : ''}`}
        role="dialog" aria-label="交易节奏全屏"
        onPointerDown={onFsPointerDown}
        onPointerUp={onFsPointerUp}
      >
        <div className="rhythm-fs-inner">
          <div className="rhythm-fs-head">
            <span className="chart-no">01</span>
            <span className="chart-title">交易节奏</span>
            {note ? <InfoTip label="交易节奏口径说明">{note}</InfoTip> : null}
            <span className="chart-sub">{range.unit}</span>
            {fullMobile && (
              <button
                ref={fsCloseRef}
                type="button"
                className="rhythm-fs-close"
                onClick={exitFull}
                aria-label="退出全屏"
                title="退出全屏"
              >
                <X size={19} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="rhythm-fs-body">{chartBody}</div>
          {fullMobile && <p className="rhythm-fs-hint">双击屏幕或向下滑动退出全屏</p>}
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <div
      className="rhythm-root"
      onPointerUp={(e) => handleRhythmPointerUp(e, enterFull)}
    >
      {chartBody}
    </div>
  );
}

// ═══ 横向条形（机构，官网可点击） ═══════════════════════════════════════════
export function HBars({ data, labelW = 132, showUSD = true }: { data: Array<Bucket & { url?: string }>; labelW?: number; showUSD?: boolean }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="hbars">
      <div className="hbar-row hbar-head" aria-hidden="true">
        <span className="hbar-label" style={{ width: labelW }} />
        <span className="hbar-track hbar-track-head" />
        <span className="hbar-val">笔</span>
        {showUSD && <span className="hbar-usd" />}
      </div>
      {data.map((d) => (
        <div key={d.key} className="hbar-row">
          {d.url ? (
            <a className="hbar-label hbar-link" style={{ width: labelW }} href={d.url} target="_blank" rel="noreferrer">
              {d.key}<span className="hbar-ext">↗</span>
            </a>
          ) : (
            <span className="hbar-label" style={{ width: labelW }}>{d.key}</span>
          )}
          <span className="hbar-track">
            <span className="hbar-fill" style={{ width: `${(d.count / max) * 100}%` }} />
          </span>
          <span className="hbar-val">{d.count}</span>
          {showUSD && <span className="hbar-usd">{fmtUSDm(d.usdM)}</span>}
        </div>
      ))}
    </div>
  );
}

// ═══ 轮次 × 题材 堆叠条形（分段宽度=题材占比，与环形图联动高亮） ═══════════
export function RoundStackedBars({ data, colorOf, active, onActive, labelW = 132 }: {
  data: Array<Bucket & { segs: Array<{ theme: string; count: number }> }>;
  colorOf: (theme: string) => string;
  active?: string | null;
  onActive?: (t: string | null) => void;
  labelW?: number;
}) {
  const [hoverSeg, setHoverSeg] = useState<string | null>(null);
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="hbars">
      <div className="hbar-row hbar-head" aria-hidden="true">
        <span className="hbar-label" style={{ width: labelW }} />
        <span className="hbar-track hbar-track-head" />
        <span className="hbar-val">笔</span>
        <span className="hbar-usd" />
      </div>
      {data.map((d) => (
        <div key={d.key} className="hbar-row">
          <span className="hbar-label" style={{ width: labelW }}>{d.key}</span>
          <span className="hbar-track hbar-track-stack">
            {d.segs.map((s) => {
              const segId = `${d.key}|${s.theme}`;
              const dim = active != null && s.theme !== active;
              return (
                <span
                  key={s.theme}
                  className="hbar-seg"
                  style={{ width: `${(s.count / max) * 100}%`, background: colorOf(s.theme), opacity: dim ? 0.15 : 1 }}
                  onMouseEnter={() => { setHoverSeg(segId); onActive?.(s.theme); }}
                  onMouseLeave={() => { setHoverSeg(null); onActive?.(null); }}
                  onClick={(e) => {
                    e.stopPropagation();
                    const open = hoverSeg !== segId;
                    setHoverSeg(open ? segId : null);
                    onActive?.(open ? s.theme : null);
                  }}
                >
                  {hoverSeg === segId && <span className="seg-tag">{s.theme} {s.count}笔</span>}
                </span>
              );
            })}
          </span>
          <span className="hbar-val">{d.count}</span>
          <span className="hbar-usd">{fmtUSDm(d.usdM)}</span>
        </div>
      ))}
    </div>
  );
}

// ═══ ③ 题材环形图（受控联动：与轮次堆叠条共享 active 题材） ═══════════════
export function ThemeDonut({ data, colorOf, active, onActive }: {
  data: Bucket[];
  colorOf: (theme: string) => string;
  active?: string | null;
  onActive?: (t: string | null) => void;
}) {
  const activeIdx = active == null ? null : data.findIndex((d) => d.key === active);
  const setKey = (k: string | null) => onActive?.(k);
  const R = 62, CX = 86, CY = 86, TH = 20;
  const total = data.reduce((s, d) => s + d.count, 0) || 1;
  const segs = useMemo(() => {
    let a0 = -Math.PI / 2;
    return data.map((d) => {
      const a1 = a0 + (d.count / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a: number, r: number) => `${CX + r * Math.cos(a)},${CY + r * Math.sin(a)}`;
      const path = `M${p(a0, R)} A${R},${R} 0 ${large} 1 ${p(a1, R)} L${p(a1, R - TH)} A${R - TH},${R - TH} 0 ${large} 0 ${p(a0, R - TH)} Z`;
      const mid = (a0 + a1) / 2;
      const s = { path, mid, d };
      a0 = a1;
      return s;
    });
  }, [data, total]);
  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 172 172" className="donut">
        {segs.map((s, i) => {
          const on = activeIdx === i;
          const dx = on ? Math.cos(s.mid) * 7 : 0;
          const dy = on ? Math.sin(s.mid) * 7 : 0;
          return (
            <path
              key={i}
              d={s.path}
              opacity={activeIdx === null || activeIdx < 0 || on ? 0.95 : 0.3}
              transform={`translate(${dx},${dy})${on ? ` scale(1.04)` : ''}`}
              style={{
                fill: colorOf(s.d.key),
                transformOrigin: '86px 86px', transition: 'transform 0.18s, opacity 0.18s', cursor: 'pointer',
              }}
              onMouseEnter={() => setKey(s.d.key)}
              onMouseLeave={() => setKey(null)}
              onClick={() => setKey(on ? null : s.d.key)}
            />
          );
        })}
        <text x={CX} y={CY} textAnchor="middle" fontSize="30" style={{ fill: IVORY }} className="donut-num">
          {activeIdx === null || activeIdx < 0 ? total : segs[activeIdx].d.count}
        </text>
        <text x={CX} y={CY + 21} textAnchor="middle" fontSize="11" style={{ fill: GRAY }} letterSpacing="1">
          {activeIdx === null || activeIdx < 0 ? '笔交易' : segs[activeIdx].d.key}
        </text>
      </svg>
      <div className="donut-legend">
        <div className="donut-li donut-li-head" aria-hidden="true">
          <span className="donut-dot" style={{ visibility: 'hidden' }} />
          <span className="donut-key" />
          <span className="donut-val">笔</span>
          <span className="donut-usd" />
        </div>
        {segs.map((s, i) => (
          <div
            key={i}
            className={`donut-li ${activeIdx === i ? 'donut-li-on' : ''}`}
            onMouseEnter={() => setKey(s.d.key)}
            onMouseLeave={() => setKey(null)}
            onClick={() => setKey(activeIdx === i ? null : s.d.key)}
          >
            <span className="donut-dot" style={{ background: colorOf(s.d.key) }} />
            <span className="donut-key">{s.d.key}</span>
            <span className="donut-val">{s.d.count}</span>
            <span className="donut-usd">{fmtUSDm(s.d.usdM)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ═══ 图表卡片容器 ════════════════════════════════════════════════════════════
export function ChartCard({ no, title, sub, note, open, onToggle, rootRef, children }: {
  no: string; title: string; sub?: string; note?: ReactNode;
  /** 移动端折叠态（桌面始终展开）；不传 onToggle 时始终展开 */
  open?: boolean; onToggle?: () => void;
  /** 卡片根节点引用：长列表收起后把卡片滚回视口 */
  rootRef?: React.Ref<HTMLElement>;
  children: React.ReactNode;
}) {
  const expanded = open !== false;
  return (
    <section ref={rootRef} className={`chart-card${expanded ? ' chart-card-open' : ''}`}>
      <header className="chart-head">
        {onToggle ? (
          <button
            type="button"
            className="chart-toggle"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-controls={`chart-body-${no}`}
          >
            <span className="chart-no">{no}</span>
            <span className="chart-title">{title}</span>
            {sub ? <span className="chart-sub">{sub}</span> : null}
          </button>
        ) : (
          <div className="chart-toggle">
            <span className="chart-no">{no}</span>
            <span className="chart-title">{title}</span>
            {sub ? <span className="chart-sub">{sub}</span> : null}
          </div>
        )}
        {note ? <InfoTip label={`${title}口径说明`}>{note}</InfoTip> : null}
        {onToggle ? (
          <span className="chart-chev-btn" aria-hidden="true" onClick={onToggle}>
            <ChevronDown size={15} className={`chart-chev${expanded ? ' chart-chev-open' : ''}`} />
          </span>
        ) : null}
      </header>
      <div className="chart-body" id={`chart-body-${no}`}>
        {children}
      </div>
    </section>
  );
}
