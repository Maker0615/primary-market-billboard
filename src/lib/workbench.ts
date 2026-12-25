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
