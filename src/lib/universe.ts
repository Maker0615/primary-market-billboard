// ─────────────────────────────────────────────────────────────────────────────
// 新质生产力一级市场交易样本（美/中）
// 数据来源：每笔交易附公开报道/官方公告链接；金额与估值以链接披露口径为准
// 数据层：每笔交易一个 JSON 文件（src/lib/deals/d{id}.json），周度更新只新增小文件
// ─────────────────────────────────────────────────────────────────────────────

const metaGlob = import.meta.glob('./deals/meta.json', { eager: true }) as Record<string, { default: { asOf: string } }>;
const dealGlob = import.meta.glob('./deals/d*.json', { eager: true }) as Record<string, { default: Deal }>;

export const DATA_ASOF: string = metaGlob['./deals/meta.json'].default.asOf;

export const THEME_KEYS = ['AI4S', 'AI4AI', '具身智能', 'Physical AI', '生物科技', '大健康', '脑机接口'] as const;
export type Theme = typeof THEME_KEYS[number];

// AI4S 细分方向（AI4S 为一级类别，AI制药并入其中）
export type ScienceDir = 'AI制药' | '虚拟细胞' | '泛科学智能';
export const SCIENCE_DIRS: ScienceDir[] = ['AI制药', '虚拟细胞', '泛科学智能'];
// Physical AI 下的前沿细分方向：通过工具/接口/通用智能体操作真实机器人
export const ROBOT_USE_AGENT_DIR = 'robot-use-agent' as const;
export const RUA_LABEL = 'RUA' as const;
export type PhysicalAiDir = typeof ROBOT_USE_AGENT_DIR;
export type DealDir = ScienceDir | PhysicalAiDir;

// 兼容旧数据：theme 为 AI制药 的记录自动归入 AI4S/AI制药
export function dealTheme(d: Pick<Deal, 'theme' | 'dir'>): Theme {
  return d.theme === ('AI制药' as string) ? 'AI4S' : d.theme;
}
export function dealDir(d: Pick<Deal, 'theme' | 'dir'>): DealDir | undefined {
  if (d.dir) return d.dir;
  return d.theme === ('AI制药' as string) ? 'AI制药' : undefined;
}
export function themeLabel(d: Pick<Deal, 'theme' | 'dir'>): string {
  const dir = dealDir(d);
  const shownDir = dir === ROBOT_USE_AGENT_DIR ? RUA_LABEL : dir;
  return shownDir ? `${dealTheme(d)}·${shownDir}` : dealTheme(d);
}

export interface NewsLink { label: string; url: string }

export const DEAL_EVENT_TYPES = ['financing', 'ipo', 'ma'] as const;
export type DealEventType = typeof DEAL_EVENT_TYPES[number];
export const DEAL_EVENT_SUBTYPES = [
  'equity', 'company_acquisition', 'merger', 'asset_acquisition', 'pipeline_license', 'option_license',
] as const;
export type DealEventSubtype = typeof DEAL_EVENT_SUBTYPES[number];
export const DEAL_STATUSES = [
  'announced', 'filed', 'hearing', 'offering', 'priced', 'listed', 'completed', 'terminated',
] as const;
export type DealStatus = typeof DEAL_STATUSES[number];
export const LISTING_MARKETS = ['A_SHARE', 'HK', 'US'] as const;
export type ListingMarket = typeof LISTING_MARKETS[number];

export interface HistRound {
  date: string;      // 融资时间：YYYY-MM（或仅年份 YYYY）
  round: string;     // 轮次，如 "种子轮" / "A轮" / "B+轮"
  amt: string;       // 原始披露币种金额（数据底稿保留，弹窗不展示）
  amtUSDm?: number;  // 折算美元（百万）；未披露估值时必有，用于按 10% 股比稀释推算
  eventType?: DealEventType; // 缺省为 financing；非融资历史事件不得按股比稀释推算估值
  val?: string;      // 该轮公开披露估值，如 "$35亿" / "投前约$90亿"
  investors: string; // 领投与主要跟投机构，如 "GV、Kleiner Perkins领投"
  url?: string;      // 该轮次信息来源链接（点击轮次跳转）
}

export interface Deal {
  id: number;
  co: string;
  mkt: 'CN' | 'US' | 'CN/US';
  date: string;
  datePrecision?: 'month'; // 历史补录若原始来源仅披露年月，date 存当月 1 日但界面只显示到月
  round: string;
  theme: Theme;
  dir?: DealDir;      // AI4S：AI制药 / 虚拟细胞 / 泛科学智能；Physical AI：robot-use-agent
  eventType?: DealEventType;       // 旧数据缺省视为 financing；正式数据迁移可显式补齐
  eventSubtype?: DealEventSubtype;
  eventKey?: string;               // 稳定事件键，跨融资、IPO、收并购事件查重
  status?: DealStatus;             // 交易进程，与 progress 原始文案并存
  counterparty?: string;           // 收购方 / 合并方 / 资产受让方 / 被授权方
  targetAsset?: string;            // 产品、管线、知识产权或其他资产
  listingMarket?: ListingMarket;   // IPO 上市市场，HK 独立于公司所属 mkt
  exchange?: string;
  ticker?: string;
  offerPrice?: string;
  listingMarketCap?: string;
  considerationUSDm?: number;      // 公司收购 / 合并的公告总对价
  cashUSDm?: number;
  stockUSDm?: number;
  upfrontUSDm?: number;
  nearTermUSDm?: number;           // 仅明确、非或有的近期付款
  milestoneUSDm?: number;
  potentialTotalUSDm?: number;     // 含或有里程碑，不并入确定付款
  royalties?: string;
  territories?: string[];
  amt: string;        // 披露口径金额
  amtUSDm: number;    // 折算美元（百万），用于统计；未披露统一为 0，仅保留事件笔数
  val?: string;       // 本轮估值（公开披露口径）；仅融资缺失时按股比稀释10%推算投后
  inv: string[];    // 结构化机构名单（活跃机构统计用；空=未披露）
  investors: string;
  progress: string;
  links: NewsLink[];  // 数据来源的具体报道链接
  site?: string;      // 公司官网（如有，经核实）
  hist?: HistRound[]; // 历史融资（按时间从早到晚排列，轮次附来源链接）
}

/** 旧记录没有事件字段时仍是股权融资，不用 round 文案反推事件类型。 */
export function dealEventType(d: Pick<Deal, 'eventType'>): DealEventType {
  return d.eventType ?? 'financing';
}

export function dealEventSubtype(d: Pick<Deal, 'eventType' | 'eventSubtype'>): DealEventSubtype | undefined {
  return d.eventSubtype ?? (dealEventType(d) === 'financing' ? 'equity' : undefined);
}

export const CNY_PER_USD = 7.2;

export const DEALS: Deal[] = Object.values(dealGlob)
  .map((m) => m.default)
  .sort((a, b) => a.id - b.id);

function trimNum(n: number): string {
  return parseFloat(n.toFixed(4)).toString();
}

// 统一金额与估值单位：美元采用 M / B（与推算估值一致），人民币保留 亿、万换算为 M；去掉「万 / 元」中文字
export function formatMoney(s: string): string {
  if (!s) return s;
  let out = s.trim();
  out = out
    .replace(/超\s*1\s*亿元人民币|超\s*亿人民币|超\s*亿\s*元/g, '超¥1亿')
    .replace(/近\s*亿人民币|近\s*亿\s*元/g, '近¥1亿')
    .replace(/约\s*([\d,]+(?:\.\d+)?)\s*亿\s*元/g, '约¥$1亿')
    .replace(/([超近约])\s*([\d,]+(?:\.\d+)?)\s*亿\s*元/g, '$1¥$2亿')
    .replace(/数\s*十\s*亿\s*美元/g, '~$1B+')
    .replace(/数\s*亿\s*美\s*元/g, '~$100M+')
    .replace(/数\s*亿\s*元?\s*人民币|数\s*亿\s*元/g, '~¥100M+')
    .replace(/亿\s*元\s*级\s*人民币/g, '~¥100M')
    .replace(/超\s*千\s*万\s*人民币/g, '超¥10M')
    .replace(/千\s*万\s*元?\s*级\s*人民币|千\s*万\s*元\s*级/g, '~¥10M')
    .replace(/¥\s*数\s*千\s*万/g, '~¥10M+')
    .replace(/近\s*千\s*万\s*级?\s*美元/g, '近$10M')
    .replace(/数\s*千\s*万\s*美元/g, '~$10M+')
    .replace(/数\s*百\s*万\s*美元/g, '~$1M+')
    .replace(/千\s*万\s*级?\s*美元/g, '~$10M')
    .replace(/数\s*千\s*万\s*元?\s*人民币|数\s*千\s*万\s*元|数\s*千\s*万/g, '~¥10M+')
    .replace(/数\s*百\s*万\s*元?\s*人民币|数\s*百\s*万\s*元|数\s*百\s*万/g, '~¥1M+');

  out = out.replace(/([$¥€£])\s*([\d,]+(?:\.\d+)?)\s*([万亿BM])?/g, (m, cur: string, num: string, unit?: string) => {
    const n = parseFloat(num.replace(/,/g, ''));
    if (!Number.isFinite(n)) return m;
    if (unit === 'M') return `${cur}${trimNum(n)}M`;
    if (unit === 'B') return `${cur}${trimNum(n)}B`;
    if (unit === '万') return `${cur}${trimNum(n / 100)}M`;
    if (unit === '亿') {
      if (cur === '¥') return `¥${trimNum(n)}亿`;
      const mVal = n * 100;
      return mVal >= 1000 ? `$${trimNum(mVal / 1000)}B` : `$${trimNum(mVal)}M`;
    }
    return m;
  });

  out = out.replace(/([\d,]+(?:\.\d+)?)\s*万\s*元/g, (m, num: string) => {
    const n = parseFloat(num.replace(/,/g, ''));
    return Number.isFinite(n) ? `¥${trimNum(n / 100)}M` : m;
  });
  return out;
}

/** 拆分末尾括号口径（如「$180M（三轮早期融资合计…）」→ 主值「$180M」+ 注释）。拆不出则原样返回。 */
export function splitTrailingNote(s: string): { main: string; note?: string } {
  const m = s.match(/^(.*?)\s*[（(]([^（）()]*)[）)]\s*$/);
  const main = m?.[1]?.trim() ?? '';
  const note = m?.[2]?.trim() ?? '';
  if (!main || !note) return { main: s };
  return { main, note };
}

// 本轮估值：公开披露优先，否则按 融资额 ÷ 10% 股比稀释 推算投后
export function dealValuation(d: Deal): { text: string; short: string; estimated: boolean } {
  if (d.val) {
    const formatted = formatMoney(d.val);
    const m = formatted.match(/[¥$][\d,.]+[亿BM]?/);
    return { text: formatted, short: m ? m[0] : formatted, estimated: false };
  }
  if (dealEventType(d) !== 'financing') {
    return { text: '非股权融资事件不按股比稀释推算估值', short: '不适用', estimated: false };
  }
  if (d.amt.trim().startsWith('未披露')) {
    return { text: '本轮融资额与估值均未披露', short: '未披露', estimated: false };
  }
  const postUSDm = d.amtUSDm * 10;
  const usd = postUSDm >= 1000 ? `$${(postUSDm / 1000).toFixed(1)}B` : `$${postUSDm.toFixed(0)}M`;
  const cny = `¥${(postUSDm * CNY_PER_USD * 0.01).toFixed(0)}亿`;
  return { text: `≈ ${cny} / ${usd} 投后（按股比稀释10%推算）`, short: `≈${usd}`, estimated: true };
}

// 历史轮次估值：公开披露优先，否则按该轮融资额 ÷ 10% 股比稀释推算投后。
// 只有该轮融资金额本身未披露（含仅有累计融资口径）时才无法推算。
export function histValuation(h: HistRound): { text: string; estimated: boolean; unavailable?: boolean } {
  if (h.val) return { text: `估值 ${formatMoney(h.val)}`, estimated: false };
  if (dealEventType(h) !== 'financing') {
    return { text: '非融资事件不按融资额推算估值', estimated: false, unavailable: true };
  }
  if (h.amtUSDm && h.amtUSDm > 0) {
    const postUSDm = h.amtUSDm * 10;
    const usd = postUSDm >= 1000 ? `≈$${(postUSDm / 1000).toFixed(1)}B` : `≈$${Math.round(postUSDm)}M`;
    return { text: usd, estimated: true };
  }
  return { text: '单轮融资额未披露', estimated: false, unavailable: true };
}

// 历史融资（详情页与各端分享卡片共用同一口径）：只取早于本轮月份的公开轮次，按时间从早到晚。
// 仅给出年份的记录按当年 6 月参与比较，避免把“早于本轮”的旧记录误排除。
export function priorHistory(deal: Pick<Deal, 'date' | 'hist'>): HistRound[] {
  const currentMonth = deal.date.slice(0, 7);
  const monthKey = (h: HistRound) => (h.date.length === 4 ? `${h.date}-06` : h.date);
  return [...(deal.hist ?? [])]
    .filter((h) => monthKey(h) < currentMonth)
    .sort((a, b) => monthKey(a).localeCompare(monthKey(b)));
}

/** 列表、详情与分享卡统一日期显示：历史轮次只披露到月份的记录不伪造“日”。 */
export function dealDateLabel(d: Pick<Deal, 'date' | 'datePrecision'>): string {
  return d.datePrecision === 'month' ? d.date.slice(0, 7) : d.date;
}
