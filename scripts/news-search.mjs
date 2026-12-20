// 免密新闻检索兜底：当运行时没有注入 TAVILY_API_KEY 时，用必应/Google News 的公开 RSS 完成 web_search。
// 只做“检索与摘录”，不生成任何交易事实；最终每条交易仍由模型按原始链接输出、脚本再校验。
const REQUEST_TIMEOUT_MS = 20_000;
const USER_AGENT = 'Mozilla/5.0 (compatible; PrimaryMarketBillboard/1.0; +https://astralseek.ai/)';
const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(value) {
  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
    (match, name) => {
      const lower = name.toLowerCase();
      if (lower in NAMED_ENTITIES) return NAMED_ENTITIES[lower];
      const code = lower.startsWith('#x') ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
  );
}

function plainText(raw) {
  let value = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  // RSS 的 description 常把 HTML 再转义一层；解两次再做去标签。
  value = decodeEntities(decodeEntities(value));
  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(item, name) {
  const m = item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return m ? m[1] : '';
}

function cleanLink(raw) {
  return decodeEntities(raw).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
}

function unwrapBingLink(link) {
  try {
    const u = new URL(link);
    const target = u.searchParams.get('url');
    if (target && /^https?:\/\//i.test(target)) return target;
  } catch {
    // 非标准链接按原样校验，不合格的会在 finish() 被丢弃。
  }
  return link;
}

function finish(rows, limit) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    if (!row.title || !/^https?:\/\//i.test(row.url) || row.url.length >= 500) continue;
    const key = `${row.title.toLowerCase()}|${row.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...row, snippet: row.snippet.slice(0, 700) });
    if (out.length >= limit) break;
  }
  return out;
}

export function parseBingRss(xml, limit = 8) {
  const items = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) ?? [];
  const rows = items.map((item) => {
    const link = cleanLink(tag(item, 'link'));
    return {
      title: plainText(tag(item, 'title')),
      url: unwrapBingLink(link),
      snippet: plainText(tag(item, 'description')),
      date: plainText(tag(item, 'pubDate')),
    };
  });
  return finish(rows, limit);
}

export function parseGoogleNewsRss(xml, limit = 8) {
  const items = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) ?? [];
  const rows = items.map((item) => {
    const description = plainText(tag(item, 'description'));
    return {
      title: plainText(tag(item, 'title')),
      url: cleanLink(tag(item, 'link')),
      // Google News 的 description 通常只有标题 + 来源，没有正文摘要；保留可得的标题信息。
      snippet: description || plainText(tag(item, 'title')),
      date: plainText(tag(item, 'pubDate')),
    };
  });
  return finish(rows, limit);
}

async function fetchFeed(url) {
  const resp = await fetch(url, {
    headers: {
      Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      'User-Agent': USER_AGENT,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.text();
}

export async function searchKeylessNews(query, maxResults = 6) {
  const limit = Math.min(Math.max(Number(maxResults) || 6, 1), 8);
  const chinese = /[\u3400-\u9fff]/.test(query);
  const bing = new URL('https://www.bing.com/news/search');
  bing.searchParams.set('q', query);
  bing.searchParams.set('format', 'rss');
  bing.searchParams.set('setlang', chinese ? 'zh-cn' : 'en-us');

  const google = new URL('https://news.google.com/rss/search');
  google.searchParams.set('q', query);
  google.searchParams.set('hl', chinese ? 'zh-CN' : 'en-US');
  google.searchParams.set('gl', chinese ? 'CN' : 'US');
  google.searchParams.set('ceid', chinese ? 'CN:zh-Hans' : 'US:en');

  // 两个公开源并行查，取满 n 条真实结果；某个源超时/限流不影响另一个。
  const [bingResult, googleResult] = await Promise.allSettled([
    fetchFeed(bing).then((xml) => parseBingRss(xml, limit)),
    fetchFeed(google).then((xml) => parseGoogleNewsRss(xml, limit)),
  ]);
  const errors = [];
  const rows = [];
  let providersResponded = 0;
  if (bingResult.status === 'fulfilled') {
    providersResponded++;
    rows.push(...bingResult.value);
  } else {
    errors.push(`Bing RSS: ${bingResult.reason.message}`);
  }
  if (googleResult.status === 'fulfilled') {
    providersResponded++;
    rows.push(...googleResult.value);
  } else {
    errors.push(`Google News RSS: ${googleResult.reason.message}`);
  }

  // 同一篇报道在两个源里的标题常相差一个“ - 来源”后缀；按去后缀标题去重。
  const seenTitle = new Set();
  const seenUrl = new Set();
  const merged = [];
  for (const row of rows) {
    const titleKey = row.title
      .toLowerCase()
      .replace(/\s+[-–—|]\s+[^-–—|]{1,40}$/u, '')
      .replace(/[^\p{L}\p{N}]/gu, '');
    if (seenTitle.has(titleKey) || seenUrl.has(row.url)) continue;
    seenTitle.add(titleKey);
    seenUrl.add(row.url);
    merged.push(row);
    if (merged.length >= limit) break;
  }
  if (merged.length) return { provider: 'bing + google news RSS', rows: merged };
  if (!providersResponded) throw new Error(`免密新闻检索失败（${errors.join('；')}）`);
  // 某个/两个源正常响应但没有结果，是合法的“这一问本周没有新报道”，交回模型继续。
  return { provider: 'news RSS', rows: [] };
}

export function formatSearchResults(rows) {
  if (!rows.length) return '(无结果)';
  return rows
    .map((r) => `- ${r.title}${r.date ? `（${r.date}）` : ''}\n  ${r.url}\n  ${r.snippet}`)
    .join('\n');
}
