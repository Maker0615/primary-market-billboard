import assert from 'node:assert/strict';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUTPUT = path.resolve('src/lib/deals/market-indices.json');
const BEGIN = process.env.MARKET_INDEX_BEGIN ?? '20241201';
const shanghaiDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
const END = process.env.MARKET_INDEX_END ?? shanghaiDate.replaceAll('-', '');
const OFFLINE_DIR = process.env.MARKET_INDEX_OFFLINE_DIR;

const DEFINITIONS = [
  {
    key: 'star', label: '科创综指', code: '000680', market: 1, secid: '1.000680',
    sourceUrl: 'https://quote.eastmoney.com/zs000680.html',
    offlineFile: 'star-000680-daily-20241201-20261226.json',
  },
  {
    key: 'ndx', label: '纳斯达克100', code: 'NDX', market: 100, secid: '100.NDX',
    sourceUrl: 'https://quote.eastmoney.com/gb/zsNDX.html',
    offlineFile: 'nasdaq-ndx-daily-20241201-20261226.json',
  },
];

export function parseEastmoneyDaily(payload, definition) {
  assert.equal(payload?.rc, 0, `${definition.label} API rc 异常`);
  assert.equal(payload?.data?.code, definition.code, `${definition.label} 返回代码不匹配`);
  assert.equal(payload?.data?.market, definition.market, `${definition.label} 返回市场不匹配`);
  assert.ok(Array.isArray(payload?.data?.klines) && payload.data.klines.length > 0, `${definition.label} 无日 K`);
  const closes = {};
  let previousDate = '';
  for (const row of payload.data.klines) {
    const columns = row.split(',');
    assert.equal(columns.length, 11, `${definition.label} ${row.slice(0, 10)} 字段列数不是 f51—f61`);
    const [date] = columns;
    const close = Number(columns[2]);
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/, `${definition.label} 日期格式异常`);
    assert.ok(date > previousDate, `${definition.label} 日期未严格递增：${date}`);
    assert.ok(Number.isFinite(close) && close > 0, `${definition.label} ${date} 收盘无效`);
    closes[date] = close;
    previousDate = date;
  }
  return closes;
}

function apiUrl(definition) {
  const query = new URLSearchParams({
    secid: definition.secid,
    fields1: 'f1,f2,f3,f4,f5,f6',
    fields2: 'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61',
    klt: '101', fqt: '0', beg: BEGIN, end: END, lmt: '1000000',
  });
  return `https://push2his.eastmoney.com/api/qt/stock/kline/get?${query}`;
}

async function fetchJson(url) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      assert.ok(response.ok, `HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 800));
    }
  }
  throw lastError;
}

function serializeSnapshot(snapshot) {
  const lines = [
    '{',
    `  "schemaVersion": ${snapshot.schemaVersion},`,
    `  "source": ${JSON.stringify(snapshot.source)},`,
    `  "generatedAt": ${JSON.stringify(snapshot.generatedAt)},`,
    `  "range": { "begin": ${JSON.stringify(snapshot.range.begin)}, "end": ${JSON.stringify(snapshot.range.end)} },`,
    '  "indices": [',
  ];
  snapshot.indices.forEach((index, indexPosition) => {
    lines.push('    {');
    for (const key of ['key', 'label', 'code', 'secid', 'sourceUrl']) {
      lines.push(`      ${JSON.stringify(key)}: ${JSON.stringify(index[key])},`);
    }
    lines.push('      "closes": {');
    const entries = Object.entries(index.closes);
    entries.forEach(([date, close], position) => {
      lines.push(`        ${JSON.stringify(date)}: ${close}${position === entries.length - 1 ? '' : ','}`);
    });
    lines.push('      }');
    lines.push(`    }${indexPosition === snapshot.indices.length - 1 ? '' : ','}`);
  });
  lines.push('  ]', '}', '');
  return lines.join('\n');
}

export async function updateMarketIndices() {
  const indices = [];
  for (const definition of DEFINITIONS) {
    const payload = OFFLINE_DIR
      ? JSON.parse(readFileSync(path.resolve(OFFLINE_DIR, definition.offlineFile), 'utf8'))
      : await fetchJson(apiUrl(definition));
    const closes = parseEastmoneyDaily(payload, definition);
    const dates = Object.keys(closes);
    assert.ok(dates[0] <= `${END.slice(0, 4)}-${END.slice(4, 6)}-${END.slice(6)}`, `${definition.label} 首日超过请求截止日`);
    indices.push({
      key: definition.key, label: definition.label, code: definition.code,
      secid: definition.secid, sourceUrl: definition.sourceUrl, closes,
    });
    console.log(`${definition.label}: ${dates.length} 条 · ${dates[0]} — ${dates.at(-1)}`);
  }
  const snapshot = {
    schemaVersion: 1,
    source: '东方财富',
    generatedAt: new Date().toISOString(),
    range: { begin: BEGIN, end: END },
    indices,
  };
  const temporary = `${OUTPUT}.tmp-${process.pid}`;
  writeFileSync(temporary, serializeSnapshot(snapshot), 'utf8');
  renameSync(temporary, OUTPUT);
  console.log(`已写入 ${path.relative(process.cwd(), OUTPUT)}`);
  return snapshot;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  updateMarketIndices().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
