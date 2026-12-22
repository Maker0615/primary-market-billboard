import {
  dealDateLabel,
  dealTheme,
  themeLabel,
  type Deal,
} from './universe';
import {
  amountStatus,
  countedAmount,
  roundBucket,
  type AmountStatus,
} from './stats';

export type ResearchMarket = '全部' | 'CN' | 'US';
export type ResearchPeriod = 'all' | '1m' | '3m' | '6m' | '1y';
export type ResearchRound = 'all' | 'seed' | 'a' | 'b' | 'c' | 'd' | 'growth' | 'combined' | 'unknown';
export type ResearchAmount = 'all' | '10-15' | '15-100' | '100+';
export type ResearchDisclosure = 'all' | 'disclosed' | 'estimated';
export type ResearchSort = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc';

export interface ResearchFilters {
  track: string;
  mkt: ResearchMarket;
  query: string;
  period: ResearchPeriod;
  round: ResearchRound;
  amount: ResearchAmount;
  disclosure: ResearchDisclosure;
  sort: ResearchSort;
}

export const DEFAULT_RESEARCH_FILTERS: ResearchFilters = {
  track: '全部',
  mkt: '全部',
  query: '',
  period: 'all',
  round: 'all',
  amount: 'all',
  disclosure: 'all',
  sort: 'date-desc',
};

const MARKETS: readonly ResearchMarket[] = ['全部', 'CN', 'US'];
const PERIODS: readonly ResearchPeriod[] = ['all', '1m', '3m', '6m', '1y'];
const ROUNDS: readonly ResearchRound[] = ['all', 'seed', 'a', 'b', 'c', 'd', 'growth', 'combined', 'unknown'];
const AMOUNTS: readonly ResearchAmount[] = ['all', '10-15', '15-100', '100+'];
const DISCLOSURES: readonly ResearchDisclosure[] = ['all', 'disclosed', 'estimated'];
const SORTS: readonly ResearchSort[] = ['date-desc', 'date-asc', 'amount-desc', 'amount-asc'];

const ROUND_BUCKETS: Record<Exclude<ResearchRound, 'all'>, string> = {
  seed: '种子/天使轮',
  a: 'A轮',
  b: 'B轮',
  c: 'C轮',
  d: 'D轮及以后',
  growth: '成长/战略轮',
  combined: '合并轮次',
  unknown: '待确认',
};

const ROUND_LABELS: Record<Exclude<ResearchRound, 'all'>, string> = {
  seed: '种子/天使轮',
  a: 'A轮',
  b: 'B轮',
  c: 'C轮',
  d: 'D轮及以后',
  growth: '成长/战略轮',
  combined: '合并轮次',
  unknown: '待确认',
};

const PERIOD_LABELS: Record<Exclude<ResearchPeriod, 'all'>, string> = {
  '1m': '近1个月',
  '3m': '近3个月',
  '6m': '近6个月',
  '1y': '近1年',
};

const AMOUNT_LABELS: Record<Exclude<ResearchAmount, 'all'>, string> = {
  '10-15': '$10–15M',
  '15-100': '$15–100M',
  '100+': '$100M+',
};

const SORT_LABELS: Record<ResearchSort, string> = {
  'date-desc': '日期由近及远',
  'date-asc': '日期由远及近',
  'amount-desc': '金额由高到低',
  'amount-asc': '金额由低到高',
};

export const RESEARCH_AMOUNT_RULE = 'amountUSDm 单位为百万美元；金额筛选与排序使用 countedAmount，区间均为左闭右开（100+ 为大于等于 100）；undisclosed 不进入金额带，CSV 中 amountUSDm 留空、JSON 中为 null。导出保留全部筛选结果，不再按统计样本资格排除交易。';

function choice<T extends string>(value: string | null, choices: readonly T[], fallback: T): T {
  return choices.find((item) => item === value) ?? fallback;
}

function isAllTrack(track: string): boolean {
  const normalized = track.trim();
  return normalized === '' || normalized === 'all' || normalized === '全部' || normalized === '全部板块' || normalized === '全部赛道';
}

/** 解析地址栏查询参数；非法枚举值与空值回退到默认筛选。 */
export function parseResearchFilters(search: string | URLSearchParams): ResearchFilters {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const rawTrack = params.get('track')?.trim() ?? '';
  const rawMarket = params.get('mkt');
  return {
    track: isAllTrack(rawTrack) ? DEFAULT_RESEARCH_FILTERS.track : rawTrack,
    mkt: rawMarket === 'all'
      ? DEFAULT_RESEARCH_FILTERS.mkt
      : choice(rawMarket, MARKETS, DEFAULT_RESEARCH_FILTERS.mkt),
    query: params.get('q')?.trim() ?? '',
    period: choice(params.get('period'), PERIODS, DEFAULT_RESEARCH_FILTERS.period),
    round: choice(params.get('round'), ROUNDS, DEFAULT_RESEARCH_FILTERS.round),
    amount: choice(params.get('amount'), AMOUNTS, DEFAULT_RESEARCH_FILTERS.amount),
    disclosure: choice(params.get('disclosure'), DISCLOSURES, DEFAULT_RESEARCH_FILTERS.disclosure),
    sort: choice(params.get('sort'), SORTS, DEFAULT_RESEARCH_FILTERS.sort),
  };
}

/** 仅序列化非默认值；track 是主题/方向筛选唯一的 URL 参数名。 */
export function researchSearch(filters: ResearchFilters): string {
  const params = new URLSearchParams();
  if (!isAllTrack(filters.track)) params.set('track', filters.track.trim());
  if (filters.mkt !== DEFAULT_RESEARCH_FILTERS.mkt) params.set('mkt', filters.mkt);
  if (filters.query.trim()) params.set('q', filters.query.trim());
  if (filters.period !== DEFAULT_RESEARCH_FILTERS.period) params.set('period', filters.period);
  if (filters.round !== DEFAULT_RESEARCH_FILTERS.round) params.set('round', filters.round);
  if (filters.amount !== DEFAULT_RESEARCH_FILTERS.amount) params.set('amount', filters.amount);
  if (filters.disclosure !== DEFAULT_RESEARCH_FILTERS.disclosure) params.set('disclosure', filters.disclosure);
  if (filters.sort !== DEFAULT_RESEARCH_FILTERS.sort) params.set('sort', filters.sort);
  const search = params.toString();
  return search ? `?${search}` : '';
}

export function hasResearchFilters(filters: ResearchFilters): boolean {
  return researchSearch(filters) !== '';
}

function directionLabel(d: Deal): string {
  const theme = dealTheme(d);
  const label = themeLabel(d);
  return label.startsWith(`${theme}·`) ? label.slice(theme.length + 1) : '';
}

function inTrack(d: Deal, track: string): boolean {
  if (isAllTrack(track)) return true;
  const normalized = track.trim();
  return dealTheme(d) === normalized || themeLabel(d) === normalized || directionLabel(d) === normalized;
}

function inAmountBand(d: Deal, amount: ResearchAmount): boolean {
  if (amount === 'all') return true;
  const value = countedAmount(d);
  // countedAmount 对 undisclosed 和无效金额返回 0，因此它们不会误入任何金额带。
  if (value <= 0) return false;
  switch (amount) {
    case '10-15': return value >= 10 && value < 15;
    case '15-100': return value >= 15 && value < 100;
    case '100+': return value >= 100;
  }
}

function maxDealDate(deals: readonly Deal[]): string {
  return deals.reduce((latest, d) => (d.date > latest ? d.date : latest), '');
}

function periodStart(end: string, period: Exclude<ResearchPeriod, 'all'>): string {
  const months = period === '1m' ? 1 : period === '3m' ? 3 : period === '6m' ? 6 : 12;
  const endDate = new Date(`${end}T00:00:00Z`);
  const start = new Date(endDate);
  // 先移到目标月 1 日再恢复日，避免 31 日触发 Date 的跨月进位。
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - months);
  const daysInMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  start.setUTCDate(Math.min(endDate.getUTCDate(), daysInMonth));
  return start.toISOString().slice(0, 10);
}

function compareDeals(a: Deal, b: Deal, sort: ResearchSort): number {
  const dateAsc = a.date.localeCompare(b.date);
  const dateDesc = -dateAsc;
  const idAsc = a.id - b.id;
  switch (sort) {
    case 'date-asc': return dateAsc || idAsc;
    case 'date-desc': return dateDesc || idAsc;
    case 'amount-asc': return countedAmount(a) - countedAmount(b) || dateDesc || idAsc;
    case 'amount-desc': return countedAmount(b) - countedAmount(a) || dateDesc || idAsc;
  }
}

/** 所有条件按 AND 组合；日期窗口始终从传入全集的最大交易日倒推。 */
export function filterDeals(
  deals: readonly Deal[],
  filters: ResearchFilters = DEFAULT_RESEARCH_FILTERS,
): Deal[] {
  if (deals.length === 0) return [];
  const end = maxDealDate(deals);
  const start = filters.period === 'all' ? null : periodStart(end, filters.period);
  const query = filters.query.trim().toLowerCase();

  return deals
    .filter((d) => {
      if (!inTrack(d, filters.track)) return false;
      if (filters.mkt !== '全部' && d.mkt !== filters.mkt && d.mkt !== 'CN/US') return false;
      if (start !== null && (d.date < start || d.date > end)) return false;
      if (filters.round !== 'all' && roundBucket(d) !== ROUND_BUCKETS[filters.round]) return false;
      if (!inAmountBand(d, filters.amount)) return false;
      if (filters.disclosure !== 'all' && amountStatus(d) !== filters.disclosure) return false;
      if (query) {
        const haystack = [
          d.co,
          d.investors,
          ...d.inv,
          d.theme,
          dealTheme(d),
          themeLabel(d),
          d.dir ?? '',
          d.progress,
        ].join('\n').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => compareDeals(a, b, filters.sort));
}

/** 非默认筛选项的简短中文标签。 */
export function researchChips(filters: ResearchFilters): string[] {
  const chips: string[] = [];
  if (!isAllTrack(filters.track)) chips.push(`赛道：${filters.track.trim()}`);
  if (filters.mkt !== '全部') chips.push(`市场：${filters.mkt === 'CN' ? '中国' : '美国'}`);
  if (filters.query.trim()) chips.push(`搜索：${filters.query.trim()}`);
  if (filters.period !== 'all') chips.push(`时间：${PERIOD_LABELS[filters.period]}`);
  if (filters.round !== 'all') chips.push(`轮次：${ROUND_LABELS[filters.round]}`);
  if (filters.amount !== 'all') chips.push(`金额：${AMOUNT_LABELS[filters.amount]}`);
  if (filters.disclosure !== 'all') chips.push(`金额口径：${filters.disclosure === 'disclosed' ? '明确披露' : '估算'}`);
  if (filters.sort !== DEFAULT_RESEARCH_FILTERS.sort) chips.push(`排序：${SORT_LABELS[filters.sort]}`);
  return chips;
}

export const chips = researchChips;

export function filterSummary(filters: ResearchFilters, count?: number): string {
  const active = researchChips(filters);
  const summary = active.length > 0 ? active.join(' · ') : '全部交易';
  return count === undefined ? summary : `${count} 笔 · ${summary}`;
}

export interface DealExportRow {
  id: number;
  date: string;
  company: string;
  market: Deal['mkt'];
  roundRaw: string;
  roundBucket: string;
  theme: string;
  direction: string | null;
  amountRaw: string;
  amountStatus: AmountStatus;
  amountUSDm: number | null;
  valuation: string | null;
  investors: string;
  progress: string;
  sourceURLs: string[];
  site: string | null;
}

function exportRow(d: Deal): DealExportRow {
  const status = amountStatus(d);
  const direction = directionLabel(d);
  return {
    id: d.id,
    date: dealDateLabel(d),
    company: d.co,
    market: d.mkt,
    roundRaw: d.round,
    roundBucket: roundBucket(d),
    theme: dealTheme(d),
    direction: direction || null,
    amountRaw: d.amt,
    amountStatus: status,
    amountUSDm: status === 'undisclosed' ? null : countedAmount(d),
    valuation: d.val ?? null,
    investors: d.investors,
    progress: d.progress,
    sourceURLs: d.links.map((link) => link.url),
    site: d.site ?? null,
  };
}

function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** filters/asOf 仅用于与 JSON 导出保持一致的调用签名；CSV 严格保持约定的数据列。 */
export function buildDealsCsv(
  rows: readonly Deal[],
  filters: ResearchFilters = DEFAULT_RESEARCH_FILTERS,
  asOf?: string,
): string {
  void filters;
  void asOf;
  const header = [
    'id', 'date', 'company', 'market', 'roundRaw', 'roundBucket', 'theme', 'direction',
    'amountRaw', 'amountStatus', 'amountUSDm', 'valuation', 'investors', 'progress', 'sourceURLs', 'site',
  ];
  const lines = rows.map((d) => {
    const row = exportRow(d);
    return [
      row.id,
      row.date,
      row.company,
      row.market,
      row.roundRaw,
      row.roundBucket,
      row.theme,
      row.direction,
      row.amountRaw,
      row.amountStatus,
      row.amountUSDm,
      row.valuation,
      row.investors,
      row.progress,
      row.sourceURLs.join('\n'),
      row.site,
    ].map(csvCell).join(',');
  });
  return `\uFEFF${[header.join(','), ...lines].join('\r\n')}`;
}

export function buildDealsJson(
  rows: readonly Deal[],
  filters: ResearchFilters = DEFAULT_RESEARCH_FILTERS,
  asOf: string = maxDealDate(rows),
): string {
  return JSON.stringify({
    asOf,
    filters: { ...filters },
    count: rows.length,
    amountRule: RESEARCH_AMOUNT_RULE,
    deals: rows.map(exportRow),
  }, null, 2);
}

export function downloadTextFile(
  filename: string,
  content: string,
  mime = 'text/plain;charset=utf-8',
): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 0);
}
