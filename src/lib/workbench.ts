export const WORKBENCH_VIEWS = ['overview', 'financing', 'ipo', 'ma'] as const;
export type WorkbenchView = typeof WORKBENCH_VIEWS[number];

export const WORKBENCH_LABELS: Record<WorkbenchView, string> = {
  overview: '总览',
  financing: '股权融资',
  ipo: 'IPO',
  ma: '收并购',
};

export function parseWorkbenchView(search: string | URLSearchParams): WorkbenchView {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const value = params.get('view');
  return WORKBENCH_VIEWS.includes(value as WorkbenchView) ? value as WorkbenchView : 'overview';
}

export function setWorkbenchViewParam(url: URL, view: WorkbenchView): void {
  if (view === 'overview') url.searchParams.delete('view');
  else url.searchParams.set('view', view);
}
import { dealEventType, type Deal } from './universe';

export const IPO_MARKET_LABELS: Record<string, string> = { A_SHARE: 'A股', HK: '港股', US: '美股' };
export const IPO_STATUS_LABELS: Record<string, string> = { announced: '已宣布', filed: '已递表', hearing: '聆讯', offering: '招股中', priced: '已定价', listed: '已上市', terminated: '已终止' };
export const MA_TYPE_LABELS: Record<string, string> = {
  company_acquisition: '公司收购', merger: '合并', asset_acquisition: '资产收购',
  pipeline_license: '管线许可', option_license: '选择权许可',
};
export const MA_STATUS_LABELS: Record<string, string> = { announced: '已宣布', completed: '已完成', terminated: '已终止' };

export const eventStatusLabel = (deal: Deal): string => dealEventType(deal) === 'ipo'
  ? IPO_STATUS_LABELS[deal.status ?? 'announced'] ?? deal.status ?? '已宣布'
  : dealEventType(deal) === 'ma'
    ? MA_STATUS_LABELS[deal.status ?? 'announced'] ?? deal.status ?? '已宣布'
    : '已完成';
export const maSubtypeLabel = (subtype?: string): string => MA_TYPE_LABELS[subtype ?? ''] ?? subtype ?? '收并购';
export const listingMarketLabel = (market?: string): string => IPO_MARKET_LABELS[market ?? ''] ?? market ?? '未披露';

/** 已上市项目及已定价美股项目的二级市场查询入口；递表、聆讯、招股等更早阶段不伪造交易页面。
 * A/H 股定位东方财富证券行情页；美股定位 Coinglass 中文站对应个股页。
 * Metsera 已被辉瑞收购退市，Coinglass 已移除 MTSR，保留 StockAnalysis 历史行情入口。
 */
export function secondaryMarketUrl(deal: Deal): string | null {
  if (dealEventType(deal) !== 'ipo' || !deal.ticker) return null;
  const canQuery = deal.status === 'listed' || (deal.status === 'priced' && deal.listingMarket === 'US');
  if (!canQuery) return null;
  const raw = deal.ticker.trim().toUpperCase();
  if (!raw) return null;
  if (deal.listingMarket === 'HK') {
    const code = raw.replace(/\.HK$/, '').replace(/\D/g, '');
    return code ? `https://quote.eastmoney.com/hk/${code.padStart(5, '0')}.html` : null;
  }
  if (deal.listingMarket === 'A_SHARE') {
    const code = raw.replace(/\.(SS|SZ|BJ)$/, '').replace(/\D/g, '');
    if (!code) return null;
    const suffix = raw.endsWith('.SS') || raw.endsWith('.SZ') || raw.endsWith('.BJ')
      ? raw.slice(-2).toLowerCase()
      : code.startsWith('6') ? 'sh' : code.startsWith('0') || code.startsWith('3') ? 'sz' : 'bj';
    return `https://quote.eastmoney.com/${suffix}${code}.html`;
  }
  if (raw === 'MTSR') return 'https://stockanalysis.com/stocks/mtsr/';
  return `https://www.coinglass.com/zh/stocks/${encodeURIComponent(raw)}`;
}
