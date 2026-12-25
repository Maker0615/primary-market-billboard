const TRACKS = ['financing', 'ipo', 'ma'];
const LISTING_MARKETS = ['A_SHARE', 'HK', 'US'];

function datesBetween(from, to, addDays) {
  const dates = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  return dates;
}

export function queryMentionsDate(query, date) {
  const text = String(query).normalize('NFKC').toLowerCase().replace(/,/g, ' ');
  const [year, month, day] = date.split('-');
  const m = String(Number(month));
  const d = String(Number(day));
  if (text.includes(`${year}-${month}-${day}`) || text.includes(`${year}/${month}/${day}`)
    || text.includes(`${year}年${m}月${d}日`)) return true;
  const monthName = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'long', timeZone: 'UTC',
  }).toLowerCase();
  const shortMonth = monthName.slice(0, 3);
  return [monthName, shortMonth].some((name) =>
    new RegExp(`\\b${name}\\s+${d}\\s+${year}\\b`).test(text)
    || new RegExp(`\\b${d}\\s+${name}\\s+${year}\\b`).test(text));
}

export function queryMarket(query) {
  const text = String(query).normalize('NFKC').toLowerCase();
  return {
    cn: /中国|国内|境内|人民币|创投|科创板|china|chinese|\bcn\b/i.test(text),
    us: /美国|美股|united states|american|\bu\.s\.a\.?\b|\bu\.s\.?\b|\busa?\b/i.test(text),
  };
}

export function inferSearchTrack(query) {
  const text = String(query).normalize('NFKC').toLowerCase();
  const explicit = text.match(/^\s*\[(financing|ipo|ma)\]/);
  if (explicit) return explicit[1];
  if (/\bipo\b|首次公开募股|首次公开发行|递表|聆讯|招股/.test(text)) return 'ipo';
  if (/\bm&a\b|\bma\b|并购|收购|合并|许可交易|licen[cs]e|\bbd\b/.test(text)) return 'ma';
  if (/\bfinancing\b|股权融资|融资/.test(text)) return 'financing';
  return '';
}

export function queryListingMarkets(query) {
  const text = String(query).normalize('NFKC').toLowerCase();
  return {
    A_SHARE: /a股|a-share|sse|szse|上交所|深交所|北交所|科创板|创业板|beijing stock exchange/i.test(text),
    HK: /港股|香港|港交所|联交所|hkex|hong kong/i.test(text),
    US: /美股|美国|united states|nasdaq|nyse|\bu\.s\.a\.?\b|\bu\.s\.?\b|\busa?\b/i.test(text),
  };
}

function normalizeQuery(entry) {
  if (typeof entry === 'string') return { query: entry, track: inferSearchTrack(entry) };
  if (!entry || typeof entry !== 'object') return { query: '', track: '' };
  const query = typeof entry.query === 'string' ? entry.query : '';
  const track = TRACKS.includes(entry.track) ? entry.track : inferSearchTrack(query);
  const prefix = query.match(/^\s*\[(financing|ipo|ma)\]/i)?.[1]?.toLowerCase();
  if (prefix && TRACKS.includes(entry.track) && prefix !== entry.track) return { query, track: '' };
  return { query, track };
}

function assertCoverage(queries, from, to, addDays, tracks) {
  const normalized = (Array.isArray(queries) ? queries : []).map(normalizeQuery);
  const dates = datesBetween(from, to, addDays);
  const missing = [];
  const coverageTracks = tracks.length ? tracks : [''];
  for (const date of dates) {
    const daily = normalized.filter((entry) => queryMentionsDate(entry.query, date));
    for (const track of coverageTracks) {
      const tracked = track ? daily.filter((entry) => entry.track === track) : daily;
      const cn = tracked.some((entry) => queryMarket(entry.query).cn);
      const us = tracked.some((entry) => queryMarket(entry.query).us);
      const label = tracks.length ? `${track} ` : '';
      if (!cn || !us) missing.push(`${date} ${label}缺${!cn && !us ? '中国与美国' : !cn ? '中国' : '美国'}检索`);
      const independent = tracked.some((entry, index) => queryMarket(entry.query).cn
        && tracked.some((other, otherIndex) => otherIndex !== index && queryMarket(other.query).us));
      if (cn && us && !independent) missing.push(`${date} ${label}中国与美国必须是两次独立检索`);
    }
    if (tracks.includes('ipo')) {
      const ipo = daily.filter((entry) => entry.track === 'ipo');
      for (const market of LISTING_MARKETS) {
        if (!ipo.some((entry) => queryListingMarkets(entry.query)[market])) {
          missing.push(`${date} ipo 缺 ${market} 上市市场检索`);
        }
      }
    }
  }
  if (missing.length) {
    throw new Error(`${tracks.length ? '三轨逐日' : '逐日中美'}检索覆盖不完整：${missing.join('；')}`);
  }
  return tracks.length
    ? { days: dates.length, cells: dates.length * TRACKS.length * 2, queries: normalized.length }
    : { days: dates.length, queries: normalized.length };
}

/** 新门控：每一天 × financing/ipo/ma × CN/US，另核验 IPO 的 A股/港股/美股。 */
export function assertDailyTrackCoverage(queries, from, to, addDays) {
  return assertCoverage(queries, from, to, addDays, TRACKS);
}

/** 旧 API：保留不带轨道标签的每日中美覆盖检查及其返回形状。 */
export function assertLegacyDailyMarketCoverage(queries, from, to, addDays) {
  return assertCoverage(queries, from, to, addDays, []);
}

export { TRACKS as SEARCH_TRACKS, LISTING_MARKETS as IPO_LISTING_MARKETS };
