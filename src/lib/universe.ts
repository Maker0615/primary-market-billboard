// ─────────────────────────────────────────────────────────────────────────────
// 新质生产力一级市场交易样本（美/中）
// 数据来源：每笔交易附公开报道/官方公告链接；金额与估值以链接披露口径为准
// 数据层：每笔交易一个 JSON 文件（src/lib/deals/d{id}.json），周度更新只新增小文件
// ─────────────────────────────────────────────────────────────────────────────

const metaGlob = import.meta.glob('./deals/meta.json', { eager: true }) as Record<string, { default: { asOf: string } }>;
const dealGlob = import.meta.glob('./deals/d*.json', { eager: true }) as Record<string, { default: Deal }>;

export const DATA_ASOF: string = metaGlob['./deals/meta.json'].default.asOf;

export type Theme = 'AI4S' | 'AI4AI' | 'Physical AI' | '生物科技' | '大健康' | '脑机接口';

// AI4S 细分方向（AI4S 为一级类别，AI制药并入其中）
export type ScienceDir = 'AI制药' | '虚拟细胞' | '泛科学智能';
export const SCIENCE_DIRS: ScienceDir[] = ['AI制药', '虚拟细胞', '泛科学智能'];

// 兼容旧数据：theme 为 AI制药 的记录自动归入 AI4S/AI制药
export function dealTheme(d: Pick<Deal, 'theme' | 'dir'>): Theme {
  return d.theme === ('AI制药' as string) ? 'AI4S' : d.theme;
}
export function dealDir(d: Pick<Deal, 'theme' | 'dir'>): ScienceDir | undefined {
  if (d.dir) return d.dir;
  return d.theme === ('AI制药' as string) ? 'AI制药' : undefined;
}
export function themeLabel(d: Pick<Deal, 'theme' | 'dir'>): string {
  const dir = dealDir(d);
  return dir ? `${dealTheme(d)}·${dir}` : dealTheme(d);
}

export interface NewsLink { label: string; url: string }

export interface HistRound {
  date: string;      // 融资时间：YYYY-MM（或仅年份 YYYY）
  round: string;     // 轮次，如 "种子轮" / "A轮" / "B+轮"
  amt: string;       // 原始披露币种金额（数据底稿保留，弹窗不展示）
  amtUSDm?: number;  // 折算美元（百万），用于未披露估值时按 10% 股比稀释推算
  val?: string;      // 该轮公开披露估值，如 "$35亿" / "投前约$90亿"
  investors: string; // 领投与主要跟投机构，如 "GV、Kleiner Perkins领投"
  url?: string;      // 该轮次信息来源链接（点击轮次跳转）
}

export interface Deal {
  id: number;
  co: string;
  mkt: 'CN' | 'US' | 'CN/US';
  date: string;
  round: string;
  theme: Theme;
  dir?: ScienceDir;   // AI4S 细分方向：AI制药 / 虚拟细胞 / 泛科学智能
  amt: string;        // 披露口径金额
  amtUSDm: number;    // 折算美元（百万），用于统计
  val?: string;       // 本轮估值（公开披露口径）；缺失时按股比稀释10%推算投后
  inv: string[];    // 结构化机构名单（活跃机构统计用；空=未披露）
  investors: string;
  progress: string;
  links: NewsLink[];  // 数据来源的具体报道链接
  site?: string;      // 公司官网（如有，经核实）
  hist?: HistRound[]; // 历史融资（按时间从早到晚排列，轮次附来源链接）
}

export const CNY_PER_USD = 7.2;

export const DEALS: Deal[] = Object.values(dealGlob)
  .map((m) => m.default)
  .sort((a, b) => a.id - b.id);

// 本轮估值：公开披露优先，否则按 融资额 ÷ 10% 股比稀释 推算投后
export function dealValuation(d: Deal): { text: string; short: string; estimated: boolean } {
  if (d.val) {
    const m = d.val.match(/[¥$][\d,\.]+[亿万BM]?/);
    return { text: d.val, short: m ? m[0] : d.val, estimated: false };
  }
  const postUSDm = d.amtUSDm * 10;
  const usd = postUSDm >= 1000 ? `$${(postUSDm / 1000).toFixed(1)}B` : `$${postUSDm.toFixed(0)}M`;
  const cny = `¥${(postUSDm * CNY_PER_USD * 0.01).toFixed(0)}亿`;
  return { text: `≈ ${cny} / ${usd} 投后（按股比稀释10%推算）`, short: `≈${usd}`, estimated: true };
}

// 历史轮次估值：公开披露优先，否则按该轮融资额 ÷ 10% 股比稀释推算投后
export function histValuation(h: HistRound): { text: string; estimated: boolean } {
  if (h.val) return { text: `估值 ${h.val}`, estimated: false };
  if (h.amtUSDm && h.amtUSDm > 0) {
    const postUSDm = h.amtUSDm * 10;
    const usd = postUSDm >= 1000 ? `≈$${(postUSDm / 1000).toFixed(1)}B` : `≈$${Math.round(postUSDm)}M`;
    return { text: usd, estimated: true };
  }
  return { text: '估值未披露', estimated: true };
}
