// ── 面板组件：四维统计 / 一级市场交易 / 详情 / 数据源 ───────────────────────
import { useEffect, useMemo, useState } from 'react';
import { DEALS, DATA_ASOF, dealValuation, histValuation, formatMoney, dealTheme, dealDir, themeLabel, type Deal, type HistRound } from '../lib/universe';
import { quarterly, byTheme, byScienceDir, topInvestors, totalUSDm, roundThemeMix } from '../lib/stats';
import { QuarterlyChart, HBars, RoundStackedBars, ThemeDonut, ChartCard, GOLD, IVORY, GRAY, DONUT_COLORS } from './charts';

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
  // 轮次 × 题材 联动：悬停任一侧的分段/扇区，另一侧同步高亮
  const [activeTheme, setActiveTheme] = useState<string | null>(null);
  const investors = useMemo(() => topInvestors(invAll ? 200 : 10), [invAll]);
  const total = totalUSDm();
  return (
    <div className="stats-grid">
      <ChartCard no="01" title="交易节奏" sub={rhythmUnit}>
        <QuarterlyChart data={q} onUnitChange={setRhythmUnit} />
        <div className="chart-foot">
          样本 {DEALS.length} 笔 · 披露金额合计 ≈ ${(total / 1000).toFixed(1)}B · 未披露按样本估计
        </div>
      </ChartCard>
      <ChartCard no="02" title="轮次分布">
        <RoundStackedBars data={roundMix} colorOf={colorOf} active={activeTheme} onActive={setActiveTheme} />
      </ChartCard>
      <ChartCard no="03" title="题材分布">
        <ThemeDonut data={themes} colorOf={colorOf} active={activeTheme} onActive={setActiveTheme} />
        <div className="chart-foot">
          AI4S 细分：{dirs.map((b) => `${b.key} ${b.count}笔`).join(' · ')}
        </div>
      </ChartCard>
      <ChartCard no="04" title="活跃投资机构" sub={`按参与样本交易笔数排名${invAll ? '（全部）' : ' TOP10'}`}>
        <HBars data={investors} labelW={150} />
        <div className="chart-foot" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>仅统计已披露机构 · 同一机构跨多笔重复计数</span>
          <button className="more-btn" onClick={() => setInvAll(!invAll)}>
            {invAll ? '缩小 −' : '更多 +'}
          </button>
        </div>
      </ChartCard>
    </div>
  );
}

// ═══ 一级市场交易 ════════════════════════════════════════════════════════════
// 一级分类页签（虚拟细胞并入 AI4S，不再单独成页签；顺序：AI4S/Physical AI/大健康/生物科技/脑机接口/AI4AI）
const THEME_TABS = ['全部', 'AI4S', 'Physical AI', '大健康', '生物科技', '脑机接口', 'AI4AI'] as const;
const SUB_DIR_TABS: readonly string[] = [];
// deal flow 默认显示条数，其余经「更多」展开
const DEFAULT_COUNT = 20;

function matchThemeTab(d: Deal, f: string): boolean {
  if (f === '全部') return true;
  const t = dealTheme(d);
  if (SUB_DIR_TABS.includes(f)) return t === 'AI4S' && dealDir(d) === f;
  return t === f;
}

export function DealsPanel({ onSelect, selected, filter, setFilter, onList }: {
  onSelect: (d: Deal) => void; selected: number | null;
  filter: string; setFilter: (f: string) => void;
  onList?: (rows: Deal[]) => void;
}) {
  const [mkt, setMkt] = useState<'全部' | 'CN' | 'US'>('全部');
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState('');
  // 全量筛选结果（题材/市场/搜索，不含显示条数截断）——弹窗左右切换的遍历域
  const all = useMemo(() => {
    let r = [...DEALS].sort((a, b) => b.date.localeCompare(a.date));
    // 有搜索词时全库检索：忽略题材页签与市场筛选
    const q = query.trim().toLowerCase();
    if (q) {
      return r.filter((d) =>
        d.co.toLowerCase().includes(q) || d.investors.toLowerCase().includes(q) ||
        d.inv.some((n) => n.toLowerCase().includes(q)) || d.theme.includes(query.trim()) ||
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
  // 全量筛选列表上抛：详情弹窗左右切换可切到未展开的项目（本质全项目可切换）
  useEffect(() => { onList?.(all); }, [all, onList]);
  return (
    <div className="panel">
      <input
        className="deal-search"
        placeholder="搜索项目 / 机构…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        spellCheck={false}
      />
      <div className="tabs" style={{ flexWrap: 'wrap' }}>
        {THEME_TABS.map((t) => (
          <button key={t} className={`tab ${filter === t ? 'tab-on' : ''}`} onClick={() => setFilter(t)}>{t}</button>
        ))}
      </div>
      <div className="tabs">
        {(['全部', 'CN', 'US'] as const).map((t) => (
          <button key={t} className={`tab ${mkt === t ? 'tab-on' : ''}`} onClick={() => setMkt(t)}>{t}</button>
        ))}
        <span className="tabs-note">{query.trim() ? '全库搜索 · ' : ''}{all.length} 笔 · 合计 ≈ ${(totalUSDmRows / 1000).toFixed(1)}B</span>
      </div>
      <div className="thead">
        <span className="c-date">日期</span><span className="c-co">公司</span>
        <span className="c-mkt hide-sm">市场</span><span className="c-round">轮次</span>
        <span className="c-theme hide-sm">方向</span><span className="c-amt">融资金额</span>
        <span className="c-val hide-sm">本轮估值</span>
      </div>
      <div className="tbody">
        {rows.map((d) => {
          const v = dealValuation(d);
          return (
            <div key={d.id} className={`trow ${selected === d.id ? 'trow-on' : ''}`} onClick={() => onSelect(d)}>
              <span className="c-date d-full" style={{ color: GRAY }}>{d.date}</span>
              <span className="c-date d-ym" style={{ color: GRAY }}>{d.date.slice(0, 7)}</span>
              <span className="c-co ellipsis" style={{ color: IVORY }}>{d.co}</span>
              <span className="c-mkt hide-sm" style={{ color: GRAY }}>{d.mkt}</span>
              <span className="c-round ellipsis" style={{ color: GOLD }}>{d.round}</span>
              <span className="c-theme hide-sm ellipsis">{themeLabel(d)}</span>
              <span className="c-amt num" style={{ color: IVORY }}>{formatMoney(d.amt)}</span>
              <span className="c-val hide-sm num ellipsis" style={{ color: v.estimated ? GRAY : GOLD }}>
                {v.short}{v.estimated ? '*' : ''}
              </span>
            </div>
          );
        })}
      </div>
      <div className="panel-foot" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span>* 估值为推算值（融资额÷10%股比稀释）· 点击查看机构 / 进展 / 来源链接</span>
        {(hiddenCount > 0 || showAll) && (
          <button className="more-btn" onClick={() => setShowAll(!showAll)}>
            {showAll ? '缩小 −' : '更多 +'}
          </button>
        )}
      </div>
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
  const plainUsd = `$${deal.amtUSDm}M`;
  const amtSub = `≈${plainUsd}`;
  return (
    <div className="panel detail">
      <div className="detail-co">{deal.co}</div>
      <div className="detail-meta">
        <span>{deal.mkt}</span><i>·</i><span>{themeLabel(deal)}</span><i>·</i><span>{deal.date}</span><i>·</i><span>{deal.round}</span>
      </div>
      <div className="detail-figures">
        <div className="dfig">
          <div className="dfig-label">披露金额</div>
          <div className="dfig-val">{amtFmt}</div>
          {amtFmt !== plainUsd && <div className="dfig-sub">{amtSub}</div>}
        </div>
        <div className="dfig">
          <div className="dfig-label">本轮估值</div>
          <div className="dfig-val dfig-val-bold" style={{ color: v.estimated ? GRAY : GOLD }}>{v.short}</div>
          <div className="dfig-sub">{v.estimated ? '推算 · 融资额÷10%股比' : '公开披露口径'}</div>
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
      <div className="panel-foot">公开披露整理 · 数据截止 {DATA_ASOF} · 非投资建议</div>
    </div>
  );
}

// 历史融资：仅展示本轮之前的早期融资，按时间从早到晚排列，轮次文字可点击跳转对应来源
function HistorySection({ deal }: { deal: Deal }) {
  const currentMonth = deal.date.slice(0, 7);
  const items = useMemo(() => {
    const key = (h: HistRound) => (h.date.length === 4 ? `${h.date}-06` : h.date);
    return [...(deal.hist ?? [])]
      .filter((h) => key(h) < currentMonth)
      .sort((a, b) => key(a).localeCompare(key(b)));
  }, [deal.hist, currentMonth]);

  return (
    <div className="dsec">
      <div className="dsec-label">历史融资</div>
      {items.length === 0 && (
        <div className="dsec-body" style={{ color: GRAY }}>暂无更早公开融资记录</div>
      )}
      <div className="hist-list">
        {items.map((h, i) => {
          const hv = histValuation(h);
          return (
            <div key={`${h.date}-${h.round}-${i}`} className="hist-item">
              <span className="hist-dot" />
              <div className="hist-body">
                <span className="hist-date">{h.date}</span>
                {h.url ? (
                  <a href={h.url} target="_blank" rel="noreferrer" className="hist-round newslink">{h.round}</a>
                ) : (
                  <span className="hist-round">{h.round}</span>
                )}
                <span
                  className={hv.estimated ? 'hist-val est' : 'hist-val'}
                  title={hv.estimated ? '未披露估值时，按该轮融资额 ÷ 10% 股比稀释推算投后' : '公开披露估值'}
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
      {items.some((h) => histValuation(h).estimated && histValuation(h).text !== '估值未披露') && (
        <div className="hist-note">* 估值优先取公开披露口径；标注 ≈ 者按该轮融资额 ÷ 10% 股比稀释推算投后</div>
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
