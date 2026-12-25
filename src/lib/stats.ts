// ── 一级市场交易四维统计聚合 ────────────────────────────────────────────────
import {
  DEALS, DATA_ASOF, THEME_KEYS, type Deal, type Theme, dealTheme, dealDir, SCIENCE_DIRS,
  ROBOT_USE_AGENT_DIR, RUA_LABEL,
  DEAL_STATUSES, dealEventType, dealEventSubtype,
  type DealEventType, type DealEventSubtype, type DealStatus,
} from './universe';

// 自动化更新可在 data 层追加新机构官网；人工逐家核实的 INVESTOR_URLS 始终优先。
const investorUrlGlob = import.meta.glob('./deals/investor-urls.json', { eager: true }) as Record<string, { default: Record<string, string> }>;
const INVESTOR_URL_ADDITIONS = investorUrlGlob['./deals/investor-urls.json']?.default ?? {};

export type AmountStatus = 'disclosed' | 'estimated' | 'undisclosed';

/** 原始披露文案决定金额是否可计入；未披露记录即使保留了推算值也不贡献金额。 */
export function amountStatus(d: Pick<Deal, 'amt'>): AmountStatus {
  const amt = d.amt.trim();
  if (!amt || amt.startsWith('未披露')) return 'undisclosed';
  if (/约|近|超|数|亿级|千万级|估算|数据库口径|数据库|库记|测算|推算|预计|左右|上下|以上|以下|逾|≈|~|～/.test(amt)) {
    return 'estimated';
  }
  return 'disclosed';
}

export function countedAmount(d: Pick<Deal, 'amt' | 'amtUSDm'>): number {
  return amountStatus(d) === 'undisclosed' || d.amtUSDm <= 0 ? 0 : d.amtUSDm;
}

export const IPO_OFFICIAL_STATUSES = ['priced', 'listed'] as const satisfies readonly DealStatus[];
export const IPO_IN_PROGRESS_STATUSES = ['announced', 'filed', 'hearing', 'offering'] as const satisfies readonly DealStatus[];

export interface EventSampleOptions {
  eventType?: DealEventType;
  statuses?: readonly DealStatus[];
  subtypes?: readonly DealEventSubtype[];
}

/** 通用事件分样：类型、进程、子类型均按结构化字段判断，缺省 eventType 兼容为 financing。 */
export function eventSample(deals: readonly Deal[] = DEALS, options: EventSampleOptions = {}): Deal[] {
  return deals.filter((d) => {
    if (options.eventType && dealEventType(d) !== options.eventType) return false;
    if (options.statuses && (!d.status || !options.statuses.includes(d.status))) return false;
    if (options.subtypes) {
      const subtype = dealEventSubtype(d);
      if (!subtype || !options.subtypes.includes(subtype)) return false;
    }
    return true;
  });
}

export function ipoDeals(deals: readonly Deal[] = DEALS, statuses?: readonly DealStatus[]): Deal[] {
  return eventSample(deals, { eventType: 'ipo', statuses });
}

export function maDeals(deals: readonly Deal[] = DEALS, statuses?: readonly DealStatus[]): Deal[] {
  return eventSample(deals, { eventType: 'ma', statuses });
}

export function isIPOStatisticDeal(d: Pick<Deal, 'eventType' | 'status'>): boolean {
  return dealEventType(d) === 'ipo'
    && !!d.status
    && (IPO_OFFICIAL_STATUSES as readonly DealStatus[]).includes(d.status);
}

type EventAmountDeal = Pick<Deal,
  'amt' | 'amtUSDm' | 'eventType' | 'eventSubtype' | 'considerationUSDm' | 'upfrontUSDm' | 'nearTermUSDm'
>;

function validAmount(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function compatibleDisclosedAmount(d: Pick<Deal, 'amt' | 'amtUSDm'>): number | null {
  return amountStatus(d) === 'undisclosed' ? null : validAmount(d.amtUSDm);
}

/**
 * 收并购确定对价的可空导出口径：公司交易取公告总对价；资产 / BD 只取 upfront + 明确非或有近期付款。
 * 结构化字段存在时优先于兼容 amtUSDm，cash/stock、milestone、potentialTotal 均不重复累加。
 */
export function disclosedCertainPaymentUSDm(d: EventAmountDeal): number | null {
  if (dealEventType(d) !== 'ma') return null;
  const subtype = dealEventSubtype(d);
  if (subtype === 'company_acquisition' || subtype === 'merger') {
    return validAmount(d.considerationUSDm) ?? compatibleDisclosedAmount(d);
  }
  const upfront = validAmount(d.upfrontUSDm);
  const nearTerm = validAmount(d.nearTermUSDm);
  if (upfront !== null || nearTerm !== null) return (upfront ?? 0) + (nearTerm ?? 0);
  return compatibleDisclosedAmount(d);
}

/** 统计用确定付款，未披露事件保留笔数、金额贡献为 0。 */
export function certainPaymentUSDm(d: EventAmountDeal): number {
  return disclosedCertainPaymentUSDm(d) ?? 0;
}

/** 各事件自己的主金额；调用方仍须先按 eventType/status 分样，禁止跨类型汇总。 */
export function eventAmountUSDm(d: EventAmountDeal): number {
  return dealEventType(d) === 'ma' ? certainPaymentUSDm(d) : countedAmount(d);
}

/** 导出用主金额：未披露保持 null，显式披露的 0 不伪造成未披露。 */
export function disclosedEventAmountUSDm(d: EventAmountDeal): number | null {
  return dealEventType(d) === 'ma' ? disclosedCertainPaymentUSDm(d) : compatibleDisclosedAmount(d);
}

/** 统计主样本不改变 DEAL FLOW 原始数据，只过滤统计口径外的记录。 */
export function isStatisticDeal(d: Pick<Deal, 'mkt' | 'eventType' | 'amtUSDm'>): boolean {
  return (d.mkt === 'CN' || d.mkt === 'US' || d.mkt === 'CN/US')
    && dealEventType(d) === 'financing'
    && d.amtUSDm >= 10;
}

export function statisticDeals(deals: readonly Deal[] = DEALS): Deal[] {
  return deals.filter(isStatisticDeal);
}

export interface Bucket { key: string; count: number; usdM: number }
export interface MarketStat { count: number; usdM: number }
export interface RhythmPoint { label: string; fullLabel: string; cn: MarketStat; us: MarketStat }
export type QuarterPoint = RhythmPoint;

const emptyMarket = (): MarketStat => ({ count: 0, usdM: 0 });

function accumulate(target: MarketStat, usdM: number) {
  target.count++; target.usdM += usdM;
}

function pushDeal(p: RhythmPoint, d: Deal) {
  // CN/US 跨境项目沿用列表筛选口径，中美两侧同时计入；欧洲等其他市场不计入中美曲线
  const usdM = countedAmount(d);
  if (d.mkt === 'CN' || d.mkt === 'CN/US') accumulate(p.cn, usdM);
  if (d.mkt === 'US' || d.mkt === 'CN/US') accumulate(p.us, usdM);
}

const maxDealDate = (deals: readonly Deal[]) => deals.reduce((a, d) => (d.date > a ? d.date : a), '');

// 所有筛选视图共享全库最新数据周/月；筛选结果自己的最近日期不会把“本周”带回历史。
const dateAnchor = () => maxDealDate(statisticDeals());

// 交易节奏的板块筛选只列一级题材；RUA 保留为 Physical AI 下的方向细分，不单独作为板块标签。
export const RHYTHM_TRACKS = [
  '全部板块', 'AI4S', 'Physical AI', '大健康', '生物科技', '脑机接口', 'AI4AI', '具身智能',
] as const;

export function inRhythmTrack(d: Deal, track: string): boolean {
  if (!track || track === '全部板块' || track === '全部赛道') return true;
  return dealTheme(d) === track;
}

function quarterOf(date: string): string {
  const [y, m] = date.split('-').map(Number);
  return `${y}Q${Math.ceil(m / 3)}`;
}

// ① 季度交易事件数量 + 融资金额（$M）
export function quarterly(track = '全部板块', deals: readonly Deal[] = DEALS): QuarterPoint[] {
  const map = new Map<string, QuarterPoint>();
  for (const d of statisticDeals(deals)) {
    if (!inRhythmTrack(d, track)) continue;
    const q = quarterOf(d.date);
    const p = map.get(q) ?? { label: q, fullLabel: q, cn: emptyMarket(), us: emptyMarket() };
    pushDeal(p, d);
    map.set(q, p);
  }
  const keys = [...map.keys()].sort();
  if (!keys.length) return [];
  // 补齐断档季度，保证时间轴连续
  const out: QuarterPoint[] = [];
  let [y, q] = [Number(keys[0].slice(0, 4)), Number(keys[0].slice(-1))];
  const [ey, eq] = [Number(keys[keys.length - 1].slice(0, 4)), Number(keys[keys.length - 1].slice(-1))];
  while (y < ey || (y === ey && q <= eq)) {
    const k = `${y}Q${q}`;
    out.push(map.get(k) ?? { label: k, fullLabel: k, cn: emptyMarket(), us: emptyMarket() });
    q++; if (q > 4) { q = 1; y++; }
  }
  return out;
}

// ①b 月度节奏：最近 n 个自然月（含最新数据月）
export function monthly(n: number, track = '全部板块', deals: readonly Deal[] = DEALS): RhythmPoint[] {
  const sample = statisticDeals(deals);
  const endYm = dateAnchor().slice(0, 7);
  let [y, m] = endYm.split('-').map(Number);
  const keys: string[] = [];
  for (let i = 0; i < n; i++) {
    keys.unshift(`${y}-${String(m).padStart(2, '0')}`);
    m--; if (m < 1) { m = 12; y--; }
  }
  const map = new Map<string, RhythmPoint>();
  for (const d of sample) {
    if (!inRhythmTrack(d, track)) continue;
    const ym = d.date.slice(0, 7);
    if (ym < keys[0] || ym > endYm) continue;
    const p = map.get(ym) ?? { label: ym.slice(2), fullLabel: ym, cn: emptyMarket(), us: emptyMarket() };
    pushDeal(p, d);
    map.set(ym, p);
  }
  return keys.map((k) => map.get(k) ?? { label: k.slice(2), fullLabel: k, cn: emptyMarket(), us: emptyMarket() });
}

function mondayOf(date: string): string {
  const dt = new Date(`${date}T00:00:00Z`);
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() - day + 1);
  return dt.toISOString().slice(0, 10);
}

// ①c 周度节奏：最近 n 个自然周（周一至周日，以最新数据周为末尾）
export function weekly(n: number, track = '全部板块', deals: readonly Deal[] = DEALS): RhythmPoint[] {
  const sample = statisticDeals(deals);
  const endMonday = mondayOf(dateAnchor());
  const startDt = new Date(`${endMonday}T00:00:00Z`);
  startDt.setUTCDate(startDt.getUTCDate() - 7 * (n - 1));
  const startMonday = startDt.toISOString().slice(0, 10);
  const buckets: Array<{ key: string; label: string; fullLabel: string; cn: MarketStat; us: MarketStat }> = [];
  for (let i = 0; i < n; i++) {
    const dt = new Date(`${startMonday}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + 7 * i);
    const key = dt.toISOString().slice(0, 10);
    const mmdd = `${Number(key.slice(5, 7))}/${Number(key.slice(8, 10))}`;
    buckets.push({ key, label: mmdd, fullLabel: `${key} 当周`, cn: emptyMarket(), us: emptyMarket() });
  }
  for (const d of sample) {
    if (!inRhythmTrack(d, track)) continue;
    const wk = mondayOf(d.date);
    const b = buckets.find((x) => x.key === wk);
    if (b) pushDeal(b, d);
  }
  return buckets;
}

// IPO 保留独立标签供 DEAL FLOW 使用，但只由 eventType 识别，且不进入融资统计主样本。
export const ROUND_ORDER = ['种子/天使轮', 'A轮', 'B轮', 'C轮', 'D轮及以后', '成长/战略轮', '合并轮次', '待确认'] as const;
export type RoundBucket = typeof ROUND_ORDER[number] | 'IPO';
export const ROUND_FILTERS = {
  seed: '种子/天使轮', a: 'A轮', b: 'B轮', c: 'C轮', d: 'D轮及以后',
  growth: '成长/战略轮', combined: '合并轮次', unknown: '待确认', ipo: 'IPO',
} as const satisfies Record<string, RoundBucket>;

function isCombinedRound(round: string): boolean {
  if (/合并|合计|多轮|两轮连续|连续两轮|同步完成|轮.*累计|累计.*轮/.test(round)) return true;
  if (/系列[（(][^）)]*[/／+]/.test(round)) return true;
  // 括号中的 Series X / 媒体别名通常是同轮注释，不作为另一轮；括号外的多个轮次才归合并轮次。
  const primary = round.replace(/[（(][^）)]*[）)]/g, '');
  const labels = primary.match(/Series\s+[A-Z]|Pre-?[A-Z](?:\d*\+*)?(?=轮|\/|$)|[A-Z](?:\d*\+*)(?=轮|\/|及|\+|$)|种子|天使|\bSeed\b/g);
  return (labels?.length ?? 0) > 1;
}

function letterRound(letter: string): RoundBucket {
  const normalized = letter.toUpperCase();
  if (normalized === 'A') return 'A轮';
  if (normalized === 'B') return 'B轮';
  if (normalized === 'C') return 'C轮';
  return 'D轮及以后';
}

export function roundBucket(d: Pick<Deal, 'round' | 'eventType'>): RoundBucket {
  if (dealEventType(d) === 'ipo') return 'IPO';
  const r = d.round.trim();
  if (/Pre[-\s]?IPO/i.test(r)) return 'D轮及以后';
  if (isCombinedRound(r)) return '合并轮次';
  if (/成长|战略|后期|Growth/i.test(r)) return '成长/战略轮';
  // 必须先识别英文 Seed，避免按字母 S 错归为 D 轮及以后。
  if (/种子|天使|Pre[-\s]?Seed|(?:^|\b)Seed\b/i.test(r)) return '种子/天使轮';

  // Series X、中文 X 轮及 Pre-X 都按实际字母归桶；D/E/F…归 D 轮及以后。
  const pre = r.match(/^Pre-?([A-Z])/i);
  if (pre) return letterRound(pre[1]);
  const direct = r.match(/^(?:Series\s+([A-Z])|([A-Z])(?=\d|\+|-|轮|系列|及|\/|$))/i);
  if (direct) return letterRound(direct[1] ?? direct[2]);
  const embedded = r.match(/[（(]\s*(?:Series\s+)?([A-Z])(?:\d*\+*)\s*轮/i);
  if (embedded) return letterRound(embedded[1]);

  // 未披露、泛称“新一轮”和创立融资不猜测具体轮次，保留原称并进入待确认。
  return '待确认';
}

// ② 轮次数量统计
export function byRound(deals: readonly Deal[] = DEALS): Bucket[] {
  const m = new Map<string, Bucket>();
  for (const d of statisticDeals(deals)) {
    const k = roundBucket(d);
    const b = m.get(k) ?? { key: k, count: 0, usdM: 0 };
    b.count++; b.usdM += countedAmount(d); m.set(k, b);
  }
  // 保留全部档位（含 0 笔），让早期轮次结构可见
  return ROUND_ORDER.map((k) => m.get(k) ?? { key: k, count: 0, usdM: 0 });
}

// ③ 题材数量统计（AI4S 为合并口径，AI制药已并入）
export function byTheme(deals: readonly Deal[] = DEALS): Bucket[] {
  const m = new Map<string, Bucket>();
  for (const d of statisticDeals(deals)) {
    const t = dealTheme(d);
    const b = m.get(t) ?? { key: t, count: 0, usdM: 0 };
    b.count++; b.usdM += countedAmount(d); m.set(t, b);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || b.usdM - a.usdM);
}

// ③b AI4S 细分方向统计（AI制药 / 虚拟细胞 / 泛科学智能）
export function byScienceDir(deals: readonly Deal[] = DEALS): Bucket[] {
  const m = new Map<string, Bucket>();
  for (const d of statisticDeals(deals)) {
    if (dealTheme(d) !== 'AI4S') continue;
    const dir = dealDir(d);
    if (!dir) continue;
    const b = m.get(dir) ?? { key: dir, count: 0, usdM: 0 };
    b.count++; b.usdM += countedAmount(d); m.set(dir, b);
  }
  return SCIENCE_DIRS.map((k) => m.get(k) ?? { key: k, count: 0, usdM: 0 });
}

// ④ 活跃投资机构（按参与交易笔数，附官网链接）
// 2026-12-20：逐一核实补齐官网：榜单 TOP200 中除 未披露 / 龙磐投资 / Euclidean Capital / 国汽投资
// 四项目前无公开可用的官网外，全部可点击直达；同一机构的简称、全称与中英文别名共用同一官网。
const INVESTOR_URLS: Record<string, string> = {
  'a16z': 'https://a16z.com',
  'Thrive Capital': 'https://thrivecap.com',
  'Kleiner Perkins': 'https://www.kleinerperkins.com',
  'GV': 'https://www.gv.com',
  'RA Capital': 'https://www.racap.com',
  'Founders Fund': 'https://foundersfund.com',
  'General Catalyst': 'https://www.generalcatalyst.com',
  'Greenoaks': 'https://www.greenoakscap.com',
  'Lightspeed': 'https://www.lsvp.com',
  'Index Ventures': 'https://www.indexventures.com',
  'Bessemer Venture Partners': 'https://www.bvp.com',
  'Accel': 'https://www.accel.com',
  'ARCH Venture Partners': 'https://www.archventure.com',
  'Spark Capital': 'https://www.sparkcapital.com',
  'Triatomic Capital': 'https://www.triatomic.vc',
  'Forerunner Ventures': 'https://www.forerunnerventures.com',
  'Forbion': 'https://www.forbion.com',
  'General Atlantic': 'https://www.generalatlantic.com',
  'Oak HC/FT': 'https://www.oakhcft.com',
  'OrbiMed': 'https://www.orbimed.com',
  'QIA': 'https://www.qia.qa',
  'ARK Invest': 'https://www.ark-invest.com',
  'DFJ Growth': 'https://dfjgrowth.com',
  'Playground Global': 'https://www.playground.vc',
  'Regeneron Ventures': 'https://www.regeneronventures.com',
  'Amplify Partners': 'https://www.amplifypartners.com',
  'Zetta Venture Partners': 'https://www.zettavp.com',
  'Boldstart': 'https://www.boldstart.vc',
  'Threshold': 'https://www.threshold.vc',
  'redalpine': 'https://www.redalpine.com',
  'Cambium Capital': 'https://www.cambiumcapital.com',
  'Walden Catalyst': 'https://www.waldencatalyst.com',
  'Dimension': 'https://www.dimensioncap.com',
  'Bain Capital Ventures': 'https://www.baincapitalventures.com',
  'Battery Ventures': 'https://www.battery.com',
  'Baillie Gifford': 'https://www.bailliegifford.com',
  'Sapphire Ventures': 'https://www.sapphireventures.com',
  'Menlo Ventures Anthology Fund': 'https://www.menlovc.com',
  'Anthropic': 'https://www.anthropic.com',
  'OpenAI': 'https://openai.com',
  'Y Combinator': 'https://www.ycombinator.com',
  'NVentures': 'https://www.nvidia.com/en-us/startups/nventures/',
  'Coatue': 'https://www.coatue.com',
  'Quiet Capital': 'https://www.quiet.com',
  'Valor Equity Partners': 'https://www.valorep.com',
  'Vista Equity Partners': 'https://www.vistaequitypartners.com',
  'Flying Fish Partners': 'https://www.flyingfish.vc',
  'Omega Funds': 'https://www.omegafunds.net',
  'EQT Life Sciences': 'https://eqtgroup.com/private-capital/eqt-life-sciences',
  'Medicxi': 'https://www.medicxi.com',
  'Janus Henderson': 'https://www.janushenderson.com',
  'Fidelity': 'https://www.fidelity.com',
  'VitaDAO': 'https://www.vitadao.com',
  'Pillar VC': 'https://www.pillar.vc',
  'Susa Ventures': 'https://www.susaventures.com',
  'Hawktail VC': 'https://www.hawktail.vc',
  'Day One Ventures': 'https://www.dayoneventures.com',
  'Winklevoss Capital': 'https://www.winklevosscapital.com',
  'Long Journey Ventures': 'https://www.longjourney.vc',
  'BoxGroup': 'https://www.boxgroup.com',
  'Gradient': 'https://www.gradient.com',
  'Frst': 'https://www.frst.vc',
  'Air Street Capital': 'https://www.airstreet.com',
  'Neo': 'https://www.neo.com',
  'G42': 'https://www.g42.ai',
  'StepStone': 'https://www.stepstonegroup.com',
  'Square Peg': 'https://www.squarepeg.vc',
  'Pear VC': 'https://www.pear.vc',
  'Bristol-Myers Squibb': 'https://www.bms.com',
  'Parker Institute for Cancer Immunotherapy': 'https://www.parkerici.org',
  'Stanford University': 'https://www.stanford.edu',
  'University of Pennsylvania': 'https://www.upenn.edu',
  'Eli Lilly Ventures': 'https://www.lilly.com',
  'Sanofi Ventures': 'https://www.sanofiventures.com',
  'Takeda': 'https://www.takeda.com',
  'GSK': 'https://www.gsk.com',
  'Merck GHIF': 'https://www.merck.com',
  'Goldman Sachs Alternatives': 'https://www.goldmansachs.com',
  'Granite Asia': 'https://www.graniteasia.com',
  'TLV Partners': 'https://www.tlv.partners',
  'Vintage Investment Partners': 'https://www.vintage-ip.com',
  'Bezos Expeditions': 'https://www.bezosexpeditions.com',
  'Gates Frontier': 'https://www.gatesfrontier.com',
  'Bulba Ventures': 'https://bulba.vc',
  'Conviction': 'https://www.conviction.com',
  'SV Angel': 'https://www.svangel.com',
  '腾讯': 'https://www.tencent.com',
  '红杉': 'https://www.hongshan.com',
  '中科创星': 'https://www.casstar.com.cn',
  '启明创投': 'https://www.qimingvc.com',
  '五源资本': 'https://www.5ycapital.com',
  '真格基金': 'https://www.zhenfund.com',
  '达晨财智': 'https://www.fortunevc.com',
  '联想创投': 'https://www.lenovocapital.com',
  '联想之星': 'https://www.legendstar.cn',
  '中金资本': 'https://www.cicc.com',
  '中国移动': 'https://www.chinamobile.com',
  '阿里巴巴': 'https://www.alibabagroup.com',
  '顺为资本': 'https://www.shunwei.com',
  '蚂蚁集团': 'https://www.antgroup.com',
  '经纬创投': 'https://www.matrixpartners.com.cn',
  '奇绩创坛': 'https://www.miracleplus.com',
  '惠理集团': 'https://www.valuepartners-group.com',
  '济峰资本': 'https://www.jifengventures.com',
  '携程': 'https://www.trip.com',
  '金蝶': 'https://www.kingdee.com',
  '晶科能源': 'https://www.jinkosolar.com',
  '壁仞科技': 'https://www.birentech.com',
  '中国石化': 'https://www.sinopec.com',
  '4BIO Capital': 'https://www.4biocapital.com',
  '5Y Capital': 'https://www.5ycapital.com',
  '8VC': 'https://8vc.com',
  'Abingworth': 'https://www.abingworth.com',
  'abrdn': 'https://www.abrdn.com',
  'Adage Capital Management': 'https://www.adagecapital.com',
  'Alexandria Venture Investments': 'https://www.are.com/venture-investments.html',
  'Alphabet': 'https://abc.xyz',
  'Andreessen Horowitz': 'https://a16z.com',
  'Andreessen Horowitz（a16z）': 'https://a16z.com',
  'Atlas Venture': 'https://atlasventure.com',
  'B Capital': 'https://b.capital',
  'Bain Capital Life Sciences': 'https://www.baincapitallifesciences.com',
  'Balyasny Asset Management': 'https://www.bamfunds.com',
  'BlackRock': 'https://www.blackrock.com',
  'BVF Partners': 'https://www.bvflp.com',
  'BV百度风投': 'https://www.baidu-venture.com',
  'CapitalG': 'https://capitalg.com',
  'Catalio Capital Management': 'https://cataliocapital.com',
  'Cormorant Asset Management': 'https://www.cormorant-asset.com',
  'CVS Health Ventures': 'https://www.cvshealthventures.com',
  'DCVC Bio': 'https://www.dcvc.com/bio/',
  'Deep Track Capital': 'https://www.deeptrackcapital.com',
  'Deerfield Management': 'https://deerfield.com',
  'Define Ventures': 'https://www.definevc.com',
  'Dimension Capital': 'https://www.dimensioncap.com',
  'Eclipse': 'https://eclipse.capital',
  'Eli Lilly': 'https://www.lilly.com',
  'Enavate Sciences': 'https://enavatesciences.com',
  'F-Prime': 'https://www.fprimecapital.com',
  'F-Prime Capital': 'https://www.fprimecapital.com',
  'Felicis': 'https://www.felicis.com',
  'Fidelity Management & Research': 'https://www.fidelity.com',
  'First Round Capital': 'https://firstround.com',
  'Forbion Capital Partners': 'https://www.forbion.com',
  'Foresite Capital': 'https://www.foresitecapital.com',
  'Frazier Life Sciences': 'https://frazierls.com',
  'Google': 'https://www.google.com',
  'Greylock': 'https://greylock.com',
  'HBM Healthcare Investments': 'https://www.hbmhealthcare.com',
  'HSG': 'https://www.hsgcap.com',
  'ICONIQ': 'https://www.iconiqcapital.com',
  'IDG资本': 'https://idgcapital.com',
  'Insight Partners': 'https://www.insightpartners.com',
  'Invus': 'https://www.invus.com',
  'Jane Street': 'https://www.janestreet.com',
  'Janus Henderson Investors': 'https://www.janushenderson.com',
  'Jeito Capital': 'https://www.jeito.life',
  'Khosla Ventures': 'https://www.khoslaventures.com',
  'LG Technology Ventures': 'https://www.lgtechventures.com',
  'Lightspeed Venture Partners': 'https://www.lsvp.com',
  'Lilly Asia Ventures': 'https://www.lavfund.com',
  'Longitude Capital': 'https://www.longitudecapital.com',
  'Lux Capital': 'https://www.luxcapital.com',
  'Menlo Ventures': 'https://www.menlovc.com',
  'Mubadala Capital': 'https://www.mubadalacapital.ae',
  'NEA': 'https://www.nea.com',
  'NEA（New Enterprise Associates）': 'https://www.nea.com',
  'New Enterprise Associates': 'https://www.nea.com',
  'Nextech Invest': 'https://www.nextechinvest.com',
  'Norwest': 'https://www.nvp.com',
  'Novartis Venture Fund': 'https://www.nvfund.com',
  'Novartis Venture Fund (NVF)': 'https://www.nvfund.com',
  'Novo Holdings': 'https://novoholdings.com',
  'NVIDIA': 'https://www.nvidia.com',
  'Perceptive Advisors': 'https://www.perceptivelife.com',
  'Pfizer Ventures': 'https://www.pfizer.com/about/partners/venture-investments',
  'Prosperity7': 'https://www.prosperity7vc.com',
  'Prosperity7 Ventures': 'https://www.prosperity7vc.com',
  'Prysm Capital': 'https://www.prysmcapital.com',
  'Qatar Investment Authority': 'https://qia.qa',
  'Qiming Venture Partners': 'https://www.qimingvc.com',
  'RA Capital Management': 'https://www.racap.com',
  'Redmile Group': 'https://www.redmilegroup.com',
  'RiverVest Venture Partners': 'https://rivervest.com',
  'RTW Investments': 'https://www.rtwfunds.com',
  'Salesforce Ventures': 'https://salesforceventures.com',
  'Samsara BioCapital': 'https://www.samsaracap.com',
  'Samsung Next': 'https://www.samsungnext.com',
  'Sanofi': 'https://www.sanofi.com',
  'Sequoia Capital': 'https://sequoiacap.com',
  'SoftBank Group': 'https://group.softbank/en/',
  'SR One': 'https://srone.com',
  'Surveyor Capital': 'https://www.citadel.com/what-we-do/equities/surveyor-capital/',
  'SymBiosis': 'https://symbiosis.vc',
  'T. Rowe Price': 'https://www.troweprice.com',
  'TCGX': 'https://www.thecolumngroup.com',
  'Temasek': 'https://www.temasek.com.sg',
  'The Column Group': 'https://www.thecolumngroup.com',
  'Third Rock Ventures': 'https://www.thirdrockventures.com',
  'Threshold Ventures': 'https://www.threshold.vc',
  'Tiger Global': 'https://www.tigerglobal.com',
  'Versant Ventures': 'https://www.versantventures.com',
  'Vida Ventures': 'https://vidaventures.com',
  'Vivo Capital': 'https://www.vivocapital.com',
  'Wellington Management': 'https://www.wellington.com',
  'Wing Venture Capital': 'https://www.wing.vc',
  'YK Bioventures': 'https://www.ykbioventures.com',
  '上海未来产业基金': 'https://www.sh-ssci.com',
  '东方嘉富': 'http://www.orcapital.cn',
  '东方富海': 'http://www.ofcapital.com',
  '中关村科学城公司': 'https://www.zgccity.com',
  '中国生物制药': 'https://www.sbpgroup.com',
  '九合创投': 'http://www.unityvc.com',
  '云启资本': 'https://yunqi.vc',
  '今日资本': 'https://capitaltoday.com',
  '倚锋资本': 'https://www.efungcapital.com',
  '元生创投': 'https://www.bioventure.com.cn',
  '元禾原点': 'http://www.oriza.com/p/busi/bid-3qsi17uihssi.html',
  '元禾控股': 'http://www.oriza.com',
  '元禾璞华': 'http://hua-capital.com',
  '光合创投': 'https://luminousvc.com',
  '凯辉基金': 'https://www.cathaycapital.com',
  '北京市人工智能产业投资基金': 'https://www.bscomc.com',
  '北京市医药健康产业投资基金': 'https://www.bscomc.com',
  '北京机器人产业基金': 'https://www.bscomc.com',
  '北汽产投': 'https://www.baiccapital.com',
  '华控基金': 'https://www.thcapital.com.cn',
  '华映资本': 'https://www.meridiancapital.com.cn',
  '华泰紫金': 'https://www.htzjtz.com.cn',
  '华盖资本': 'http://huagaicapital.com',
  '南山战新投': 'http://www.nsseii.com',
  '博远资本': 'https://www.biotrackcapital.com',
  '合肥产投': 'https://hfctjt.com',
  '君联资本': 'https://www.legendcapital.com.cn',
  '国开金融': 'https://www.cdb-capital.com',
  '国泰海通': 'https://www.gtht.com',
  '国科投资': 'https://casim.cn',
  '基石资本': 'https://stonevc.com',
  '复星锐正': 'https://www.frzcapital.cn',
  '奥博资本': 'https://www.orbimed.com',
  '奥博资本（OrbiMed）': 'https://www.orbimed.com',
  '广发信德': 'https://www.gfinvestment.cn',
  '广州产投': 'https://www.gz-chantou.com',
  '弘晖基金': 'https://www.hlc.com.cn',
  '敦鸿资产': 'https://www.dh-capital.cn',
  '星连资本': 'https://www.linkxcap.com',
  '春华资本': 'https://www.primavera-capital.com',
  '松禾资本': 'http://www.pinevc.com.cn',
  '正心谷资本': 'https://www.loyalvalleycapital.com',
  '毅达资本': 'https://www.addorcapital.com',
  '洪泰基金': 'https://www.apluscap.com',
  '浦东创投': 'http://www.pdvc.com',
  '深创投': 'https://www.szvc.com.cn',
  '清流资本': 'http://crystalstreamcap.cn',
  '源码资本': 'https://sourcecodecap.com',
  '礼来亚洲基金': 'https://www.lavfund.com',
  '红杉中国': 'https://www.hongshan.com',
  '红杉资本': 'https://www.hongshan.com',
  '线性资本': 'https://www.linear.vc',
  '美团': 'https://www.meituan.com',
  '美团战投': 'https://www.meituan.com',
  '美团龙珠': 'https://www.meituan.com',
  '苏创投': 'https://www.suzhoucg.com.cn',
  '英诺天使基金': 'https://www.innoangel.com',
  '蓝思科技': 'https://www.hnlens.com',
  '蓝驰创投': 'https://www.lanchivc.com',
  '蔚来资本': 'https://www.niocapital.com',
  '襄禾资本': 'https://www.xianghecap.com',
  '锡创投': 'https://www.wuxicapital.com.cn',
  '顺禧基金': 'https://www.bscomc.com',
  '高榕创投': 'https://www.gaorongvc.com',
  '高榕资本': 'https://www.gaorongvc.com',
  '高瓴': 'https://hillhouseinvestment.cn',
  '高瓴创投': 'https://hillhouseinvestment.cn',
  '鲁信创投': 'https://www.600783.cn',
  '黄浦江资本': 'http://hprpe.com',
  '鼎晖VGC': 'https://www.cdhfund.com/business/venture-growth/',
  '鼎晖投资': 'https://www.cdhfund.com',
};

export interface InvestorBucket extends Bucket { url?: string }

export function topInvestors(n = 10, deals: readonly Deal[] = DEALS): InvestorBucket[] {
  const m = new Map<string, InvestorBucket>();
  for (const d of statisticDeals(deals)) {
    for (const name of d.inv) {
      const b = m.get(name) ?? { key: name, count: 0, usdM: 0 };
      b.count++; b.usdM += countedAmount(d); m.set(name, b);
    }
  }
  return [...m.values()]
    .sort((a, b) => b.count - a.count || b.usdM - a.usdM)
    .slice(0, n)
    .map((b) => ({ ...b, url: INVESTOR_URLS[b.key] ?? INVESTOR_URL_ADDITIONS[b.key] }));
}

// ⑤ 轮次 × 题材矩阵（轮次条按题材占比分段着色）
export interface RoundMix extends Bucket { segs: Array<{ theme: string; count: number; usdM: number }> }

export function roundThemeMix(themeOrder: string[], deals: readonly Deal[] = DEALS): RoundMix[] {
  const sample = statisticDeals(deals);
  return byRound(sample).map((r) => {
    const m = new Map<string, { count: number; usdM: number }>();
    for (const d of sample) {
      if (roundBucket(d) === r.key) {
        const t = dealTheme(d);
        const current = m.get(t) ?? { count: 0, usdM: 0 };
        current.count += 1;
        current.usdM += countedAmount(d);
        m.set(t, current);
      }
    }
    const segs = themeOrder
      .filter((t) => m.has(t))
      .map((t) => ({ theme: t, ...m.get(t)! }));
    return { ...r, segs };
  });
}

export function totalUSDm(deals: readonly Deal[] = DEALS): number {
  return statisticDeals(deals).reduce((s, d) => s + countedAmount(d), 0);
}

export interface AnalyticsSnapshot {
  asOf: string;
  sourceCount: number;
  statisticCount: number;
  totalUSDm: number;
  themes: Bucket[];
  scienceDirs: Bucket[];
  rounds: Bucket[];
  investors: InvestorBucket[];
  rhythm: {
    weekly: RhythmPoint[];
    monthly: RhythmPoint[];
    quarterly: QuarterPoint[];
  };
}

const stableAmount = (value: number) => Number(value.toFixed(4));
const stableBucket = <T extends Bucket>(bucket: T): T => ({ ...bucket, usdM: stableAmount(bucket.usdM) });
const stableMarket = (market: MarketStat): MarketStat => ({ ...market, usdM: stableAmount(market.usdM) });
const stableRhythm = <T extends RhythmPoint>(point: T): T => ({
  ...point,
  cn: stableMarket(point.cn),
  us: stableMarket(point.us),
});

export interface EventSnapshot {
  asOf: string;
  eventType: DealEventType;
  sourceCount: number;
  statisticCount: number;
  totalUSDm: number;
  statuses: Bucket[];
  subtypes: Bucket[];
  themes: Bucket[];
}

export interface IpoSnapshot extends EventSnapshot {
  eventType: 'ipo';
  inProgressCount: number;
  terminatedCount: number;
  /** 全部 IPO 的进程漏斗；只有 priced/listed 桶包含正式募资额。 */
  statusFunnel: Bucket[];
  listingMarkets: Bucket[];
  exchanges: Bucket[];
}

export interface MaSnapshot extends EventSnapshot {
  eventType: 'ma';
  terminatedCount: number;
  companyConsiderationUSDm: number;
  assetCertainPaymentUSDm: number;
  certainPaymentUSDm: number;
  upfrontUSDm: number;
  nearTermUSDm: number;
  milestoneUSDm: number;
  potentialTotalUSDm: number;
  counterparties: Bucket[];
}

function eventBuckets(
  deals: readonly Deal[],
  keyOf: (deal: Deal) => string | null | undefined,
  amountOf: (deal: Deal) => number = eventAmountUSDm,
): Bucket[] {
  const buckets = new Map<string, Bucket>();
  for (const deal of deals) {
    const key = keyOf(deal);
    if (!key) continue;
    const bucket = buckets.get(key) ?? { key, count: 0, usdM: 0 };
    bucket.count++;
    bucket.usdM += amountOf(deal);
    buckets.set(key, bucket);
  }
  return [...buckets.values()]
    .sort((a, b) => b.count - a.count || b.usdM - a.usdM || a.key.localeCompare(b.key))
    .map(stableBucket);
}

function eventStatusBuckets(
  deals: readonly Deal[],
  amountOf: (deal: Deal) => number = eventAmountUSDm,
): Bucket[] {
  const buckets = new Map(eventBuckets(deals, (deal) => deal.status, amountOf).map((bucket) => [bucket.key, bucket]));
  return DEAL_STATUSES.map((status) => buckets.get(status) ?? { key: status, count: 0, usdM: 0 });
}

/** 通用单事件类型快照； statuses 只限制正式样本，sourceCount 始终保留该类型全部事件。 */
export function eventSnapshot(
  eventType: DealEventType,
  deals: readonly Deal[] = DEALS,
  statuses?: readonly DealStatus[],
): EventSnapshot {
  const source = eventSample(deals, { eventType });
  const sample = statuses ? eventSample(source, { statuses }) : source;
  return {
    asOf: DATA_ASOF,
    eventType,
    sourceCount: source.length,
    statisticCount: sample.length,
    totalUSDm: stableAmount(sample.reduce((sum, deal) => sum + eventAmountUSDm(deal), 0)),
    statuses: eventStatusBuckets(sample),
    subtypes: eventBuckets(sample, dealEventSubtype),
    themes: eventBuckets(sample, dealTheme),
  };
}

/** IPO 正式金额与节奏只含 priced/listed；递表、聆讯、招股仅保留在进程漏斗。 */
export function ipoSnapshot(deals: readonly Deal[] = DEALS): IpoSnapshot {
  const all = ipoDeals(deals);
  const official = all.filter(isIPOStatisticDeal);
  return {
    ...eventSnapshot('ipo', deals, IPO_OFFICIAL_STATUSES),
    eventType: 'ipo',
    inProgressCount: all.filter((deal) => !!deal.status && (IPO_IN_PROGRESS_STATUSES as readonly DealStatus[]).includes(deal.status)).length,
    terminatedCount: all.filter((deal) => deal.status === 'terminated').length,
    statusFunnel: eventStatusBuckets(all, (deal) => isIPOStatisticDeal(deal) ? eventAmountUSDm(deal) : 0),
    listingMarkets: eventBuckets(official, (deal) => deal.listingMarket ?? '未披露'),
    exchanges: eventBuckets(official, (deal) => deal.exchange ?? '未披露'),
  };
}

/** 收并购不设融资额门槛；确定付款与里程碑、潜在总额分别汇总。 */
export function maSnapshot(deals: readonly Deal[] = DEALS): MaSnapshot {
  const all = maDeals(deals);
  const sample = maDeals(deals, ['announced', 'completed']);
  const base = eventSnapshot('ma', deals, ['announced', 'completed']);
  const sumField = (field: 'upfrontUSDm' | 'nearTermUSDm' | 'milestoneUSDm' | 'potentialTotalUSDm') => (
    stableAmount(sample.reduce((sum, deal) => sum + (validAmount(deal[field]) ?? 0), 0))
  );
  const companyConsiderationUSDm = stableAmount(sample
    .filter((deal) => dealEventSubtype(deal) === 'company_acquisition' || dealEventSubtype(deal) === 'merger')
    .reduce((sum, deal) => sum + certainPaymentUSDm(deal), 0));
  const assetCertainPaymentUSDm = stableAmount(sample
    .filter((deal) => !['company_acquisition', 'merger'].includes(dealEventSubtype(deal) ?? ''))
    .reduce((sum, deal) => sum + certainPaymentUSDm(deal), 0));
  return {
    ...base,
    eventType: 'ma',
    terminatedCount: all.filter((deal) => deal.status === 'terminated').length,
    companyConsiderationUSDm,
    assetCertainPaymentUSDm,
    certainPaymentUSDm: base.totalUSDm,
    upfrontUSDm: sumField('upfrontUSDm'),
    nearTermUSDm: sumField('nearTermUSDm'),
    milestoneUSDm: sumField('milestoneUSDm'),
    potentialTotalUSDm: sumField('potentialTotalUSDm'),
    counterparties: eventBuckets(sample, (deal) => deal.counterparty ?? '未披露'),
  };
}

/**
 * ANALYTICS 的唯一统计快照：始终从传入的当前 DEALS 重新聚合，不读静态统计文件。
 * 每日更新、构建闸门和线上验收共用此函数，防止只更新交易列表而漏更新四张图。
 */
export function analyticsSnapshot(deals: readonly Deal[] = DEALS): AnalyticsSnapshot {
  const sample = statisticDeals(deals);
  return {
    asOf: DATA_ASOF,
    sourceCount: deals.length,
    statisticCount: sample.length,
    totalUSDm: stableAmount(totalUSDm(sample)),
    themes: byTheme(sample).map(stableBucket),
    scienceDirs: byScienceDir(sample).map(stableBucket),
    rounds: byRound(sample).map(stableBucket),
    investors: topInvestors(10, sample).map(stableBucket),
    rhythm: {
      weekly: weekly(13, '全部板块', sample).map(stableRhythm),
      monthly: monthly(12, '全部板块', sample).map(stableRhythm),
      quarterly: quarterly('全部板块', sample).map(stableRhythm),
    },
  };
}

// ⑥ 本周速览：以最新一笔交易所在的自然周（周一至周日）为「本周」，对比上一周。
// 笔数使用统计主样本；金额仅累计 countedAmount，题材按合并后的 dealTheme。
export interface WeekGlance {
  weekStart: string;
  weekEnd: string;
  count: number;
  prevCount: number;
  usdM: number;
  prevUsdM: number;
  topTheme: { key: string; count: number } | null;
  topDeal: Deal | null;
  medianUsdM: number;
  exMaxUsdM: number;
  prevExMaxUsdM: number;
  top1Share: number;
  top5Share: number;
  amountKnownCount: number;
}

function addDays(date: string, days: number): string {
  const dt = new Date(`${date}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function summarizeWeekAmounts(deals: readonly Deal[], amountOf: (deal: Deal) => number = countedAmount) {
  const amounts = deals.map(amountOf).filter((amount) => amount > 0).sort((a, b) => b - a);
  const usdM = amounts.reduce((sum, amount) => sum + amount, 0);
  const middle = Math.floor(amounts.length / 2);
  const medianUsdM = amounts.length === 0 ? 0 : amounts.length % 2 === 1
    ? amounts[middle]
    : (amounts[middle - 1] + amounts[middle]) / 2;
  const top1 = amounts[0] ?? 0;
  const top5 = amounts.slice(0, 5).reduce((sum, amount) => sum + amount, 0);
  return {
    usdM,
    medianUsdM,
    exMaxUsdM: usdM - top1,
    top1Share: usdM > 0 ? top1 / usdM : 0,
    top5Share: usdM > 0 ? top5 / usdM : 0,
    amountKnownCount: amounts.length,
  };
}

export function weekGlance(deals: readonly Deal[] = DEALS): WeekGlance {
  const sample = statisticDeals(deals);
  const weekStart = mondayOf(dateAnchor());
  const weekEnd = addDays(weekStart, 6);
  const prevStart = addDays(weekStart, -7);
  const cur = sample.filter((d) => d.date >= weekStart && d.date <= weekEnd);
  const prev = sample.filter((d) => d.date >= prevStart && d.date < weekStart);
  const curAmounts = summarizeWeekAmounts(cur);
  const prevAmounts = summarizeWeekAmounts(prev);
  const themeCount = new Map<string, number>();
  for (const d of cur) {
    const t = dealTheme(d);
    themeCount.set(t, (themeCount.get(t) ?? 0) + 1);
  }
  const topTheme = [...themeCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const topDeal = cur.filter((d) => countedAmount(d) > 0).reduce<Deal | null>(
    (best, d) => (best === null || countedAmount(d) > countedAmount(best) ? d : best),
    null,
  );
  return {
    weekStart,
    weekEnd,
    count: cur.length,
    prevCount: prev.length,
    usdM: curAmounts.usdM,
    prevUsdM: prevAmounts.usdM,
    topTheme: topTheme ? { key: topTheme[0], count: topTheme[1] } : null,
    topDeal,
    medianUsdM: curAmounts.medianUsdM,
    exMaxUsdM: curAmounts.exMaxUsdM,
    prevExMaxUsdM: prevAmounts.exMaxUsdM,
    top1Share: curAmounts.top1Share,
    top5Share: curAmounts.top5Share,
    amountKnownCount: curAmounts.amountKnownCount,
  };
}

export type SummaryEventType = 'all' | DealEventType;

/** SUMMARY 的统一周度快照：所有类型共用融资主样本锚定的自然周，金额始终按事件类型分列。 */
export interface TransactionWeekGlance extends WeekGlance {
  eventType: SummaryEventType;
  ipoUsdM: number;
  prevIpoUsdM: number;
  inProgressCount: number;
  prevInProgressCount: number;
  companyMaUsdM: number;
  prevCompanyMaUsdM: number;
  assetMaUsdM: number;
  prevAssetMaUsdM: number;
}

function typedWeekGlance(deals: readonly Deal[], eventType: 'ipo' | 'ma'): TransactionWeekGlance {
  const weekStart = mondayOf(dateAnchor());
  const weekEnd = addDays(weekStart, 6);
  const prevStart = addDays(weekStart, -7);
  const typed = deals.filter((deal) => dealEventType(deal) === eventType);
  const cur = typed.filter((deal) => deal.date >= weekStart && deal.date <= weekEnd);
  const prev = typed.filter((deal) => deal.date >= prevStart && deal.date < weekStart);
  const countable = (rows: readonly Deal[]) => rows.filter((deal) => eventType === 'ipo'
    ? isIPOStatisticDeal(deal)
    : deal.status !== 'terminated');
  const curCountable = countable(cur);
  const prevCountable = countable(prev);
  const curAmounts = summarizeWeekAmounts(curCountable, eventAmountUSDm);
  const prevAmounts = summarizeWeekAmounts(prevCountable, eventAmountUSDm);
  const company = (rows: readonly Deal[]) => rows.filter((deal) => dealEventSubtype(deal) === 'company_acquisition' || dealEventSubtype(deal) === 'merger');
  const asset = (rows: readonly Deal[]) => rows.filter((deal) => !['company_acquisition', 'merger'].includes(dealEventSubtype(deal) ?? ''));
  const sum = (rows: readonly Deal[]) => rows.reduce((total, deal) => total + eventAmountUSDm(deal), 0);
  const inProgress = (rows: readonly Deal[]) => rows.filter((deal) => eventType === 'ipo'
    && (IPO_IN_PROGRESS_STATUSES as readonly DealStatus[]).includes(deal.status ?? 'announced')).length;
  const topDeal = curCountable.filter((deal) => eventAmountUSDm(deal) > 0).reduce<Deal | null>(
    (best, deal) => best === null || eventAmountUSDm(deal) > eventAmountUSDm(best) ? deal : best,
    null,
  );
  const themeCount = new Map<string, number>();
  for (const deal of cur) {
    const theme = dealTheme(deal);
    themeCount.set(theme, (themeCount.get(theme) ?? 0) + 1);
  }
  const topTheme = [...themeCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const companyMaUsdM = eventType === 'ma' ? sum(company(curCountable)) : 0;
  const prevCompanyMaUsdM = eventType === 'ma' ? sum(company(prevCountable)) : 0;
  const assetMaUsdM = eventType === 'ma' ? sum(asset(curCountable)) : 0;
  const prevAssetMaUsdM = eventType === 'ma' ? sum(asset(prevCountable)) : 0;
  return {
    eventType,
    weekStart,
    weekEnd,
    count: cur.length,
    prevCount: prev.length,
    usdM: curAmounts.usdM,
    prevUsdM: prevAmounts.usdM,
    topTheme: topTheme ? { key: topTheme[0], count: topTheme[1] } : null,
    topDeal,
    medianUsdM: curAmounts.medianUsdM,
    exMaxUsdM: curAmounts.exMaxUsdM,
    prevExMaxUsdM: prevAmounts.exMaxUsdM,
    top1Share: curAmounts.top1Share,
    top5Share: curAmounts.top5Share,
    amountKnownCount: curAmounts.amountKnownCount,
    ipoUsdM: eventType === 'ipo' ? curAmounts.usdM : 0,
    prevIpoUsdM: eventType === 'ipo' ? prevAmounts.usdM : 0,
    inProgressCount: inProgress(cur),
    prevInProgressCount: inProgress(prev),
    companyMaUsdM,
    prevCompanyMaUsdM,
    assetMaUsdM,
    prevAssetMaUsdM,
  };
}

export function transactionWeekGlance(deals: readonly Deal[] = DEALS, eventType: SummaryEventType = 'all'): TransactionWeekGlance {
  if (eventType === 'ipo' || eventType === 'ma') return typedWeekGlance(deals, eventType);
  const financing = weekGlance(deals);
  if (eventType === 'financing') {
    return {
      ...financing,
      eventType,
      ipoUsdM: 0,
      prevIpoUsdM: 0,
      inProgressCount: 0,
      prevInProgressCount: 0,
      companyMaUsdM: 0,
      prevCompanyMaUsdM: 0,
      assetMaUsdM: 0,
      prevAssetMaUsdM: 0,
    };
  }
  const ipo = typedWeekGlance(deals, 'ipo');
  const ma = typedWeekGlance(deals, 'ma');
  const count = financing.count + ipo.count + ma.count;
  const prevCount = financing.prevCount + ipo.prevCount + ma.prevCount;
  return {
    ...financing,
    eventType,
    count,
    prevCount,
    topDeal: null,
    ipoUsdM: ipo.usdM,
    prevIpoUsdM: ipo.prevUsdM,
    inProgressCount: ipo.inProgressCount,
    prevInProgressCount: ipo.prevInProgressCount,
    companyMaUsdM: ma.companyMaUsdM,
    prevCompanyMaUsdM: ma.prevCompanyMaUsdM,
    assetMaUsdM: ma.assetMaUsdM,
    prevAssetMaUsdM: ma.prevAssetMaUsdM,
  };
}

// ⑦ SUMMARY 的热门板块：与 weekGlance() 同取最新交易日所在自然周，并对比上一周。
// 面积仍表示本期融资额；涨绿跌红及颜色深浅表示周度环比涨跌幅。
export type HeatTrend = 'up' | 'down' | 'flat';
export interface ThemeHeatChild {
  key: string;
  label: string | null;
  usdM: number;
  prevUsdM: number;
  changePct: number | null;
  trend: HeatTrend;
}
export interface ThemeHeat extends Omit<ThemeHeatChild, 'label'> {
  children: ThemeHeatChild[] | null;
}

// 固定百分比档位（绝对值）：<10 / <30 / <60 / <100 / <200 / ≥200%，对应 1–6 档。
// 上周为 0、本周新增时没有有限百分比，用「新增」和最高档上涨色表示。
const CHANGE_HEAT_LIMITS = [10, 30, 60, 100, 200] as const;
export function changeHeatLevel(changePct: number | null): number {
  if (changePct === null) return CHANGE_HEAT_LIMITS.length + 1;
  const magnitude = Math.abs(changePct);
  if (magnitude === 0) return 0;
  const at = CHANGE_HEAT_LIMITS.findIndex((limit) => magnitude < limit);
  return at < 0 ? CHANGE_HEAT_LIMITS.length + 1 : at + 1;
}

// 与 SUMMARY 卡片同为「本周 / 上周 - 1」，但周环比保留符号和小幅变动的方向：
// ≥10% 取整数，<10% 保留一位小数；上周为 0 时返回 null（界面显示「新增」）。
function heatChange(cur: number, prev: number): Pick<ThemeHeat, 'prevUsdM' | 'changePct' | 'trend'> {
  if (prev <= 0) {
    return cur > 0
      ? { prevUsdM: 0, changePct: null, trend: 'up' }
      : { prevUsdM: 0, changePct: 0, trend: 'flat' };
  }
  const raw = (cur / prev - 1) * 100;
  const rounded = Math.abs(raw) >= 10 ? Math.round(raw) : Math.round(raw * 10) / 10;
  const changePct = rounded === 0 ? 0 : rounded;
  return { prevUsdM: prev, changePct, trend: changePct > 0 ? 'up' : changePct < 0 ? 'down' : 'flat' };
}

function heatPart(theme: Theme, d: Pick<Deal, 'theme' | 'dir'>): string {
  const dir = dealDir(d);
  if (theme === 'AI4S') return dir && (SCIENCE_DIRS as readonly string[]).includes(dir) ? dir : '__other';
  if (theme === 'Physical AI') return dir === ROBOT_USE_AGENT_DIR ? ROBOT_USE_AGENT_DIR : '__other';
  return '__all';
}

export function themeHeatForWeek(
  deals: ReadonlyArray<Pick<Deal, 'date' | 'theme' | 'dir' | 'amtUSDm'> & Partial<Pick<Deal, 'amt'>>>,
  weekStart: string,
  weekEnd: string,
): ThemeHeat[] {
  const collect = (start: string, end: string) => {
    const totals = new Map<Theme, number>();
    const parts = new Map<Theme, Map<string, number>>();
    for (const d of deals) {
      if (d.date < start || d.date > end) continue;
      // 兼容旧调用方仅传 amtUSDm 的签名；完整 Deal 一律按 countedAmount 口径处理。
      const usdM = d.amt === undefined ? Math.max(0, d.amtUSDm) : countedAmount({ amt: d.amt, amtUSDm: d.amtUSDm });
      if (usdM <= 0) continue;
      const theme = dealTheme(d);
      totals.set(theme, (totals.get(theme) ?? 0) + usdM);
      const part = heatPart(theme, d);
      const byPart = parts.get(theme) ?? new Map<string, number>();
      byPart.set(part, (byPart.get(part) ?? 0) + usdM);
      parts.set(theme, byPart);
    }
    return { totals, parts };
  };
  const cur = collect(weekStart, weekEnd);
  const prev = collect(addDays(weekStart, -7), addDays(weekStart, -1));

  // 本期没有融资的题材不进入热力图：没有面积，不再保留占位的 $0 灰块。
  const blocks: ThemeHeat[] = THEME_KEYS.flatMap((key) => {
    const usdM = cur.totals.get(key) ?? 0;
    if (usdM <= 0) return [];
    const prevUsdM = prev.totals.get(key) ?? 0;
    const byPart = cur.parts.get(key);
    const prevByPart = prev.parts.get(key);
    let children: ThemeHeatChild[] | null = null;
    if (byPart && key === 'AI4S') {
      const rows: ThemeHeatChild[] = [];
      for (const dir of SCIENCE_DIRS) {
        const partUSDm = byPart.get(dir) ?? 0;
        if (partUSDm > 0) rows.push({ key: dir, label: dir, usdM: partUSDm, ...heatChange(partUSDm, prevByPart?.get(dir) ?? 0) });
      }
      const other = byPart.get('__other') ?? 0;
      if (other > 0) rows.push({ key: 'other', label: null, usdM: other, ...heatChange(other, prevByPart?.get('__other') ?? 0) });
      if (rows.some((row) => row.label)) children = rows;
    } else if (byPart && key === 'Physical AI') {
      const rows: ThemeHeatChild[] = [];
      const rua = byPart.get(ROBOT_USE_AGENT_DIR) ?? 0;
      if (rua > 0) rows.push({ key: ROBOT_USE_AGENT_DIR, label: RUA_LABEL, usdM: rua, ...heatChange(rua, prevByPart?.get(ROBOT_USE_AGENT_DIR) ?? 0) });
      const other = byPart.get('__other') ?? 0;
      if (other > 0) rows.push({ key: 'other', label: null, usdM: other, ...heatChange(other, prevByPart?.get('__other') ?? 0) });
      if (rows.some((row) => row.label)) children = rows;
    }
    return [{ key, usdM, ...heatChange(usdM, prevUsdM), children }];
  });

  // 有融资的题材从左到右按本期融资额由大到小；无融资题材已排除。
  return blocks.sort((a, b) => b.usdM - a.usdM);
}

export function weekThemeHeat(deals: readonly Deal[] = DEALS): ThemeHeat[] {
  const sample = statisticDeals(deals);
  const weekStart = mondayOf(dateAnchor());
  return themeHeatForWeek(sample, weekStart, addDays(weekStart, 6));
}

// ⑧ SUMMARY 跨事件热门板块：面积与周环比统一使用事件笔数，金额只作分类型元数据。
// 与 transactionWeekGlance 一致：融资采用统计主样本；IPO / MA 的全部进程均计入笔数，
// IPO 金额仅含 priced/listed，MA 金额不含 terminated，且公司对价与资产/BD 确定付款分列。
export interface TransactionHeatFinancingMetric {
  count: number;
  prevCount: number;
  usdM: number;
  prevUsdM: number;
}

export type TransactionHeatIpoMetric = TransactionHeatFinancingMetric;

export interface TransactionHeatMaMetric {
  count: number;
  prevCount: number;
  companyUsdM: number;
  prevCompanyUsdM: number;
  assetUsdM: number;
  prevAssetUsdM: number;
}

export interface TransactionHeatByType {
  financing: TransactionHeatFinancingMetric;
  ipo: TransactionHeatIpoMetric;
  ma: TransactionHeatMaMetric;
}

export interface TransactionThemeHeatChild {
  key: string;
  label: string | null;
  /** 热力面积权重；始终等于本周事件笔数 count，不是金额。 */
  weight: number;
  count: number;
  prevCount: number;
  changePct: number | null;
  trend: HeatTrend;
  /** 金额不可跨键相加；ma 内的 company/asset 也只能分线展示。 */
  byType: TransactionHeatByType;
}

export interface TransactionThemeHeat extends Omit<TransactionThemeHeatChild, 'label'> {
  children: TransactionThemeHeatChild[] | null;
}

interface TransactionHeatTotals {
  total: TransactionHeatByType;
  parts: Map<string, TransactionHeatByType>;
}

function emptyTransactionHeatByType(): TransactionHeatByType {
  return {
    financing: { count: 0, prevCount: 0, usdM: 0, prevUsdM: 0 },
    ipo: { count: 0, prevCount: 0, usdM: 0, prevUsdM: 0 },
    ma: {
      count: 0,
      prevCount: 0,
      companyUsdM: 0,
      prevCompanyUsdM: 0,
      assetUsdM: 0,
      prevAssetUsdM: 0,
    },
  };
}

function accumulateTransactionHeat(target: TransactionHeatByType, deal: Deal): void {
  const eventType = dealEventType(deal);
  if (eventType === 'financing') {
    target.financing.count++;
    target.financing.usdM += countedAmount(deal);
    return;
  }
  if (eventType === 'ipo') {
    target.ipo.count++;
    if (isIPOStatisticDeal(deal)) target.ipo.usdM += eventAmountUSDm(deal);
    return;
  }
  target.ma.count++;
  if (deal.status === 'terminated') return;
  const company = dealEventSubtype(deal) === 'company_acquisition' || dealEventSubtype(deal) === 'merger';
  if (company) target.ma.companyUsdM += eventAmountUSDm(deal);
  else target.ma.assetUsdM += eventAmountUSDm(deal);
}

function mergeTransactionHeatByType(
  current: TransactionHeatByType | undefined,
  previous: TransactionHeatByType | undefined,
): TransactionHeatByType {
  const cur = current ?? emptyTransactionHeatByType();
  const prev = previous ?? emptyTransactionHeatByType();
  return {
    financing: {
      count: cur.financing.count,
      prevCount: prev.financing.count,
      usdM: stableAmount(cur.financing.usdM),
      prevUsdM: stableAmount(prev.financing.usdM),
    },
    ipo: {
      count: cur.ipo.count,
      prevCount: prev.ipo.count,
      usdM: stableAmount(cur.ipo.usdM),
      prevUsdM: stableAmount(prev.ipo.usdM),
    },
    ma: {
      count: cur.ma.count,
      prevCount: prev.ma.count,
      companyUsdM: stableAmount(cur.ma.companyUsdM),
      prevCompanyUsdM: stableAmount(prev.ma.companyUsdM),
      assetUsdM: stableAmount(cur.ma.assetUsdM),
      prevAssetUsdM: stableAmount(prev.ma.assetUsdM),
    },
  };
}

function transactionHeatCount(
  byType: TransactionHeatByType,
  eventType: SummaryEventType,
  previous = false,
): number {
  const key = previous ? 'prevCount' : 'count';
  if (eventType !== 'all') return byType[eventType][key];
  return byType.financing[key] + byType.ipo[key] + byType.ma[key];
}

/**
 * 跨融资 / IPO / 收并购的周度热门板块。weekStart 与 transactionWeekGlance 完全同源；
 * eventType 同时限定笔数和 byType 元数据，未选中的类型保持全 0。
 */
export function transactionThemeHeat(
  deals: readonly Deal[] = DEALS,
  eventType: SummaryEventType = 'all',
): TransactionThemeHeat[] {
  const weekStart = mondayOf(dateAnchor());
  const weekEnd = addDays(weekStart, 6);
  const sample = deals.filter((deal) => {
    const type = dealEventType(deal);
    if (eventType !== 'all' && type !== eventType) return false;
    return type !== 'financing' || isStatisticDeal(deal);
  });
  const collect = (start: string, end: string) => {
    const themes = new Map<Theme, TransactionHeatTotals>();
    for (const deal of sample) {
      if (deal.date < start || deal.date > end) continue;
      const theme = dealTheme(deal);
      const totals = themes.get(theme) ?? { total: emptyTransactionHeatByType(), parts: new Map<string, TransactionHeatByType>() };
      accumulateTransactionHeat(totals.total, deal);
      const part = heatPart(theme, deal);
      const byPart = totals.parts.get(part) ?? emptyTransactionHeatByType();
      accumulateTransactionHeat(byPart, deal);
      totals.parts.set(part, byPart);
      themes.set(theme, totals);
    }
    return themes;
  };
  const cur = collect(weekStart, weekEnd);
  const prev = collect(addDays(weekStart, -7), addDays(weekStart, -1));

  const blocks = THEME_KEYS.flatMap((key): TransactionThemeHeat[] => {
    const current = cur.get(key);
    if (!current) return [];
    const previous = prev.get(key);
    const byType = mergeTransactionHeatByType(current.total, previous?.total);
    const count = transactionHeatCount(byType, eventType);
    if (count <= 0) return [];
    const prevCount = transactionHeatCount(byType, eventType, true);
    const change = heatChange(count, prevCount);
    const partRow = (partKey: string, label: string | null, part: string): TransactionThemeHeatChild | null => {
      const partByType = mergeTransactionHeatByType(current.parts.get(part), previous?.parts.get(part));
      const partCount = transactionHeatCount(partByType, eventType);
      if (partCount <= 0) return null;
      const partPrevCount = transactionHeatCount(partByType, eventType, true);
      const partChange = heatChange(partCount, partPrevCount);
      return {
        key: partKey,
        label,
        weight: partCount,
        count: partCount,
        prevCount: partPrevCount,
        changePct: partChange.changePct,
        trend: partChange.trend,
        byType: partByType,
      };
    };
    let children: TransactionThemeHeatChild[] | null = null;
    if (key === 'AI4S') {
      const rows = [
        ...SCIENCE_DIRS.map((dir) => partRow(dir, dir, dir)),
        partRow('other', null, '__other'),
      ].filter((row): row is TransactionThemeHeatChild => row !== null);
      if (rows.some((row) => row.label)) children = rows;
    } else if (key === 'Physical AI') {
      const rows = [
        partRow(ROBOT_USE_AGENT_DIR, RUA_LABEL, ROBOT_USE_AGENT_DIR),
        partRow('other', null, '__other'),
      ].filter((row): row is TransactionThemeHeatChild => row !== null);
      if (rows.some((row) => row.label)) children = rows;
    }
    return [{
      key,
      weight: count,
      count,
      prevCount,
      changePct: change.changePct,
      trend: change.trend,
      byType,
      children,
    }];
  });

  // 等笔数时保持 THEME_KEYS 的既定顺序，避免金额或区域设置影响热力图稳定性。
  return blocks.sort((a, b) => b.weight - a.weight || THEME_KEYS.indexOf(a.key as Theme) - THEME_KEYS.indexOf(b.key as Theme));
}
