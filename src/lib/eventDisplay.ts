import { dealEventType, formatMoney, type Deal } from './universe';
import { disclosedEventAmountUSDm } from './stats';

export function formatUSDmCompact(value: number): string {
  if (!(value > 0)) return '$0M';
  return value >= 1000 ? `$${(value / 1000).toFixed(value >= 100000 ? 0 : 1)}B` : `$${Number(value.toFixed(1))}M`;
}

export function compactEventAmount(deal: Deal): string {
  const usdM = disclosedEventAmountUSDm(deal);
  return usdM === null ? '未披露' : formatUSDmCompact(usdM);
}

/** 列表、详情、分享和导出预览共用；兼容记录不得把潜在总额显示成确定付款。 */
export function eventAmountDisplay(deal: Deal): { text: string; usdM: number | null; converted: boolean } {
  const usdM = disclosedEventAmountUSDm(deal);
  if (usdM === null) return { text: '未披露', usdM: null, converted: false };
  const rawUSDm = typeof deal.amtUSDm === 'number' ? deal.amtUSDm : 0;
  const converted = dealEventType(deal) === 'ma' && Math.abs(rawUSDm - usdM) > 0.000001;
  if (converted || !deal.amt || deal.amt.trim().startsWith('未披露')) {
    return { text: formatMoney(`$${usdM.toFixed(1)}M`), usdM, converted: true };
  }
  return { text: formatMoney(deal.amt), usdM, converted: false };
}
