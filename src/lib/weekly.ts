// 一周速览 · 周报：卡片一行摘要 + 每周更新生成的媒体文风综述。
// 周报 JSON 放在 src/lib/deals/ 下，随既有的自动更新提交（git add src/lib/deals/）一起入库。
import rawReport from './deals/weekly-report.json';
import type { WeekGlance } from './stats';
import { DATA_ASOF } from './universe';

export interface WeeklyReport {
  weekStart: string;
  weekEnd: string;
  asOf: string;
  headline: string;
  dek: string;
  body: string[];
  generatedAt?: string;
  method?: string;
}

const savedReport = rawReport as WeeklyReport;

export function moneyShort(usdM: number): string {
  return usdM >= 1000 ? `$${(usdM / 1000).toFixed(1)}B` : `$${Math.round(usdM)}M`;
}

// 卡片中的“一行文字总结”始终由本周数据实时算出，避免周报文案与数据口径漂移。
export function buildWeekSummary(g: WeekGlance): string {
  if (!g.count) return '';
  const parts = [`本周共 ${g.count} 笔融资，合计 ≈${moneyShort(g.usdM)}`];
  if (g.topTheme) parts.push(`${g.topTheme.key} ${g.topTheme.count} 笔最活跃`);
  if (g.topDeal) parts.push(`最大单笔 ${g.topDeal.co} ${moneyShort(g.topDeal.amtUSDm)}`);
  return `${parts.join('；')}。`;
}

// 只把与当前周范围一致的周报交给界面；数据周切换而周报未更新时退回数据摘要。
export function weeklyReportFor(g: Pick<WeekGlance, 'weekStart' | 'weekEnd'>): WeeklyReport | null {
  if (savedReport.weekStart !== g.weekStart || savedReport.weekEnd !== g.weekEnd) return null;
  if (!savedReport.headline || !savedReport.dek || !Array.isArray(savedReport.body) || !savedReport.body.length) return null;
  return savedReport;
}

// 兜底综述：周报生成失败或尚未随数据更新时，仍让用户点开读到一篇完全由本周数据拼成的短文。
export function buildFallbackWeeklyReport(g: WeekGlance): WeeklyReport {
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
  return {
    weekStart: g.weekStart,
    weekEnd: g.weekEnd,
    asOf: DATA_ASOF,
    headline: `${g.count} 笔融资合计约 ${total}：${g.topTheme?.key ?? '本周'}最活跃`,
    dek: `本周共收录 ${g.count} 笔融资${trend}${countTrend}；${topTheme}。`,
    body: [
      `据 Primary Market Billboard 样本统计，${g.weekStart} 至 ${g.weekEnd} 共收录 ${g.count} 笔一级市场融资，金额合计约 ${total}，上一周为 ${g.prevCount} 笔、${prev}。`,
      `${topTheme}；${topDeal}。周度统计会随公开披露持续更新，单笔金额与估值口径以项目库记录为准。`,
    ],
    method: 'fallback',
  };
}
