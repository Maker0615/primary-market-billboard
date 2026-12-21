// 一周速览 · 每周三篇：交易观察、监管动态、资金流向。
// 所有往期文章存放在 src/lib/deals/weekly-editions.json（每周更新追加一条 edition），随自动更新一并入库。
import rawArchive from './deals/weekly-editions.json';
import type { WeekGlance } from './stats';
import { DATA_ASOF } from './universe';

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
    && Array.isArray(a.voices) && Array.isArray(a.sources);
}

function usableEditions(): WeeklyEdition[] {
  return (Array.isArray(archive.editions) ? archive.editions : [])
    .filter((e) => e && typeof e.weekStart === 'string' && typeof e.weekEnd === 'string'
      && Array.isArray(e.articles) && e.articles.some(isUsableArticle))
    .map((e) => ({ ...e, articles: e.articles.filter(isUsableArticle) }))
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

// 当前周的归档缺失或某类文章尚未生成时，补齐可点击的兜底文章，保证一周始终有三篇可读。
function editionForDisplay(g: WeekGlance): WeeklyEdition {
  const saved = weeklyEditionFor(g);
  if (saved && WEEKLY_KINDS.every((kind) => saved.articles.some((a) => a.kind === kind))) return saved;
  const fallback = buildFallbackWeeklyEdition(g);
  if (!saved) return fallback;
  const byKind = new Map(saved.articles.map((a) => [a.kind, a]));
  return {
    ...saved,
    articles: WEEKLY_KINDS.map((kind) => byKind.get(kind) ?? fallback.articles.find((a) => a.kind === kind)!),
  };
}

export function weeklyTickerArticles(g: WeekGlance): WeeklyArticleEntry[] {
  const edition = editionForDisplay(g);
  return WEEKLY_KINDS
    .map((kind) => edition.articles.find((a) => a.kind === kind))
    .filter((a): a is WeeklyArticle => !!a)
    .map((a) => asEntry(edition, a));
}

// 行业动态列表：包含当前周（必要时为兜底版）和所有已归档的历史周。
export function weeklyEditionsFor(g: WeekGlance): WeeklyEdition[] {
  const stored = weeklyEditions();
  if (weeklyEditionFor(g)) {
    const complete = editionForDisplay(g);
    return stored.map((edition) => (edition.weekStart === g.weekStart && edition.weekEnd === g.weekEnd ? complete : edition));
  }
  return g.count ? [editionForDisplay(g), ...stored] : stored;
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

function fallbackArticle(
  g: WeekGlance,
  kind: WeeklyArticleKind,
  headline: string,
  dek: string,
  body: string[],
): WeeklyArticle {
  return {
    id: `${g.weekStart}-${kind}`,
    kind,
    label: WEEKLY_KIND_META[kind].label,
    headline,
    dek,
    body,
    voicesTitle: WEEKLY_KIND_META[kind].voicesTitle,
    voices: [],
    sources: [],
    method: 'fallback',
  };
}

// 生成失败或尚未随数据更新时的三篇兜底文章：交易观察仍按本周项目库事实生成；另两篇明确标注“待更新”。
export function buildFallbackWeeklyEdition(g: WeekGlance): WeeklyEdition {
  const total = moneyShort(g.usdM);
  const prev = moneyShort(g.prevUsdM);
  const amountPct = g.prevUsdM > 0 ? Math.round((g.usdM / g.prevUsdM - 1) * 100) : null;
  const countPct = g.prevCount > 0 ? Math.round((g.count / g.prevCount - 1) * 100) : null;
  const trend = amountPct === null
    ? ''
    : `，金额较上周的 ${prev} ${amountPct >= 0 ? '增长' : '下降'}约 ${Math.abs(amountPct)}%`;
  const countTrend = countPct === null
    ? ''
    : `，笔数较上周的 ${g.prevCount} 笔${countPct >= 0 ? '增加' : '减少'} ${Math.abs(countPct)}%`;
  const topTheme = g.topTheme ? `${g.topTheme.key}以 ${g.topTheme.count} 笔成为本周最活跃赛道` : '本周没有可统计的题材';
  const topDeal = g.topDeal
    ? `最大单笔为 ${g.topDeal.co} 的${g.topDeal.round}，金额约 ${moneyShort(g.topDeal.amtUSDm)}`
    : '本周暂无单笔交易';
  const summary = fallbackSummary(g);
  const trade = fallbackArticle(
    g,
    'trade',
    `${g.count} 笔融资合计约 ${total}：${g.topTheme?.key ?? '本周'}最活跃`,
    `本周共收录 ${g.count} 笔融资${trend}${countTrend}；${topTheme}。`,
    [
      `据 Primary Market Billboard 样本统计，${g.weekStart} 至 ${g.weekEnd} 共收录 ${g.count} 笔一级市场融资，金额合计约 ${total}，上一周为 ${g.prevCount} 笔、${prev}。`,
      `${topTheme}；${topDeal}。周度统计会随公开披露持续更新，单笔金额与估值口径以项目库记录为准。`,
    ],
  );
  trade.summary = summary;
  const exchange = fallbackArticle(
    g,
    'exchange',
    '交易所动态待更新：本周的监管与市场线索仍在整理',
    '本期「监管动态」尚未完成汇整。可以先阅读交易观察与资金流向，了解本周一级市场样本中的热度、估值与资金变化。',
    [
      `按当前项目库口径，${g.weekStart} 至 ${g.weekEnd} 共收录 ${g.count} 笔交易。交易所公告、监管表态与跨境规则变化将在下一次更新时补入本篇。`,
      '本文为自动更新尚未完成时的占位提示，不构成投资建议；具体规则以各地监管机构和交易所原文为准。',
    ],
  );
  const funding = fallbackArticle(
    g,
    'funding',
    '资金流向待更新：本周 LP 与募资线索仍在整理',
    '本期「资金流向」尚未完成汇整。可以先阅读交易观察与监管动态，了解本周一级市场交易与规则变化。',
    [
      `本期中国与美国市场的新增募资、LP 出资与基金关账线索仍在整理。当前仅能确认本周样本中的交易金额约 ${total}、笔数 ${g.count} 笔，不能替代对资金面的独立观察。`,
      '本文为自动更新尚未完成时的占位提示，不构成投资建议；后续将以公开报道补齐。',
    ],
  );
  return {
    weekStart: g.weekStart,
    weekEnd: g.weekEnd,
    asOf: DATA_ASOF,
    summary,
    articles: [trade, exchange, funding],
    method: 'fallback',
  };
}
