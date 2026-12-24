// 一周速览 · 每周三篇：交易观察、监管动态、资金流向。
// 所有往期文章存放在 src/lib/deals/weekly-editions.json（每周更新追加一条 edition），随自动更新一并入库。
import rawArchive from './deals/weekly-editions.json';
import type { WeekGlance } from './stats';

export type WeeklyArticleKind = 'trade' | 'exchange' | 'funding';
export type WeeklyMarket = 'CN' | 'US' | 'HK';

export const WEEKLY_KINDS: WeeklyArticleKind[] = ['trade', 'exchange', 'funding'];

// 类型名与文章内“关键声音”的栏目标题由前端统一管理；生成脚本文案不覆盖。
export const WEEKLY_KIND_META: Record<WeeklyArticleKind, { label: string; voicesTitle: string }> = {
  trade: { label: '交易观察', voicesTitle: '投资人与产业观点' },
  exchange: { label: '监管动态', voicesTitle: '监管与市场声音' },
  funding: { label: '资金流向', voicesTitle: 'LP 与机构观点' },
};

export interface WeeklyVoice {
  name: string;
  title: string;
  view: string;
  context?: string;
  date?: string;
  sourceLabel: string;
  url: string;
  note?: string;
}

export interface WeeklySource {
  label: string;
  url: string;
  date?: string;
  market?: WeeklyMarket;
}

export interface WeeklyArticle {
  id: string;
  kind: WeeklyArticleKind;
  label: string;
  coverage?: WeeklyMarket[];
  headline: string;
  dek: string;
  body: string[];
  voicesTitle?: string;
  voices: WeeklyVoice[];
  sources: WeeklySource[];
  summary?: string;
  generatedAt?: string;
  method?: string;
}

export interface WeeklyEdition {
  weekStart: string;
  weekEnd: string;
  asOf: string;
  summary: string;
  articles: WeeklyArticle[];
  generatedAt?: string;
  method?: string;
}

export interface WeeklyArticleEntry extends WeeklyArticle {
  weekStart: string;
  weekEnd: string;
  asOf: string;
}

interface WeeklyArchiveFile {
  editions?: WeeklyEdition[];
}

const archive = rawArchive as unknown as WeeklyArchiveFile;

const isKind = (value: unknown): value is WeeklyArticleKind => value === 'trade' || value === 'exchange' || value === 'funding';
const kindIndex = (kind: WeeklyArticleKind) => WEEKLY_KINDS.indexOf(kind);

function isUsableArticle(value: unknown): value is WeeklyArticle {
  if (!value || typeof value !== 'object') return false;
  const a = value as Partial<WeeklyArticle>;
  return typeof a.id === 'string' && isKind(a.kind) && typeof a.headline === 'string'
    && typeof a.dek === 'string' && Array.isArray(a.body) && a.body.length > 0
    && Array.isArray(a.voices) && Array.isArray(a.sources)
    && a.method !== 'fallback'
    && !/待更新|尚未完成汇整|占位提示/.test(`${a.headline}\n${a.dek}`);
}

function usableEditions(): WeeklyEdition[] {
  return (Array.isArray(archive.editions) ? archive.editions : [])
    .filter((e) => e && typeof e.weekStart === 'string' && typeof e.weekEnd === 'string'
      && Array.isArray(e.articles)
      && WEEKLY_KINDS.every((kind) => e.articles.some((a) => a.kind === kind && isUsableArticle(a))))
    .map((e) => ({
      ...e,
      articles: WEEKLY_KINDS.map((kind) => e.articles.find((a) => a.kind === kind && isUsableArticle(a))!),
    }))
    .sort((a, b) => b.weekEnd.localeCompare(a.weekEnd) || b.weekStart.localeCompare(a.weekStart));
}

function orderedArticles(edition: WeeklyEdition): WeeklyArticle[] {
  return [...edition.articles].sort((a, b) => kindIndex(a.kind) - kindIndex(b.kind));
}

function asEntry(edition: WeeklyEdition, article: WeeklyArticle): WeeklyArticleEntry {
  const meta = WEEKLY_KIND_META[article.kind];
  return {
    ...article,
    label: meta?.label ?? article.label,
    voicesTitle: article.voicesTitle || meta?.voicesTitle || '关键声音',
    weekStart: edition.weekStart,
    weekEnd: edition.weekEnd,
    asOf: edition.asOf,
  };
}

// 所有往期：先按周区间倒序，再按“交易观察 → 监管动态 → 资金流向”的固定顺序展示。
export function weeklyEditions(): WeeklyEdition[] {
  return usableEditions();
}

export function weeklyEditionFor(g: Pick<WeekGlance, 'weekStart' | 'weekEnd'>): WeeklyEdition | null {
  return usableEditions().find((e) => e.weekStart === g.weekStart && e.weekEnd === g.weekEnd && e.summary?.trim()) ?? null;
}

export function weeklyTickerArticles(g: WeekGlance): WeeklyArticleEntry[] {
  // 行业动态只展示已经正式归档的完整一期。新周尚未到周日撰稿时，继续展示上一期，
  // 绝不按进行中的交易数据即时拼出“待更新”文章。
  const edition = weeklyEditionFor(g) ?? weeklyEditions()[0];
  if (!edition) return [];
  return WEEKLY_KINDS
    .map((kind) => edition.articles.find((a) => a.kind === kind))
    .filter((a): a is WeeklyArticle => !!a)
    .map((a) => asEntry(edition, a));
}

// 行业动态列表只来自正式归档；进行中的自然周不会生成客户端占位文章。
export function weeklyEditionsFor(g: WeekGlance): WeeklyEdition[] {
  void g;
  return weeklyEditions();
}

export function weeklyArchiveArticles(g: WeekGlance): WeeklyArticleEntry[] {
  return weeklyEditionsFor(g).flatMap((edition) => orderedArticles(edition).map((article) => asEntry(edition, article)));
}

export function weeklyArticleForDisplay(g: WeekGlance, id: string): WeeklyArticleEntry | null {
  return weeklyArchiveArticles(g).find((article) => article.id === id) ?? null;
}

export function moneyShort(usdM: number): string {
  return usdM >= 1000 ? `$${(usdM / 1000).toFixed(1)}B` : `$${Math.round(usdM)}M`;
}

function fallbackSummary(g: WeekGlance): string {
  const topShare = g.topDeal && g.usdM > 0 ? g.topDeal.amtUSDm / g.usdM : 0;
  if (topShare >= 0.4) return '超级融资撑起热度，机构却更看重基本面与估值；资金正更集中地流向少数头部项目。';
  if (g.usdM >= g.prevUsdM) return '融资额回升，机构更关注行业冷暖与估值纪律，资金继续向少数领先项目集中。';
  return '融资额回落，机构更看重基本面与长期价值，热门赛道的冷热分化仍在继续。';
}

// 卡片 ticker 的兜底洞察句；正常情况优先取当周归档的 summary。
export function buildWeekSummary(g: WeekGlance): string {
  if (!g.count) return '';
  const edition = weeklyEditionFor(g);
  if (edition?.summary?.trim()) return edition.summary.trim();
  const trade = edition?.articles.find((a) => a.kind === 'trade');
  if (trade?.summary?.trim()) return trade.summary.trim();
  return fallbackSummary(g);
}
