import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const OUTPUT = path.resolve('src/lib/deals/market-indices.json');
const DEFAULT_ARCHIVE_DIR = path.resolve('research/index-alignment/sector');
const BEGIN = process.env.MARKET_INDEX_BEGIN ?? '20241201';
const shanghaiDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
const END = process.env.MARKET_INDEX_END ?? shanghaiDate.replaceAll('-', '');
const OFFLINE_DIR = process.env.MARKET_INDEX_OFFLINE_DIR;
const BASELINE_RANGE = { begin: '2024-12-01', end: '2026-12-26' };

function compactToIso(value) {
  assert.match(value, /^\d{8}$/, `日期必须为 YYYYMMDD：${value}`);
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`;
}

const REQUEST_RANGE = { begin: compactToIso(BEGIN), end: compactToIso(END) };

export const MARKET_INDEX_DEFINITIONS = [
  {
    key: 'star', market: 'CN', label: '科创综指', legendLabel: '科创综指',
    code: '000680', secid: '1.000680', provider: 'eastmoney', eastmoneyMarket: 1, name: '科创综指',
    sourceUrl: 'https://quote.eastmoney.com/zs000680.html',
    offlineFile: 'star-000680-daily-20241201-20261226.json',
    expectedRows: 503, expectedFirstDate: '2024-12-02', expectedLastDate: '2026-12-25', expectedLastClose: 1418.59,
  },
  {
    key: 'ndx', market: 'US', label: '纳斯达克100', legendLabel: '纳斯达克100',
    code: 'NDX', secid: '100.NDX', provider: 'eastmoney', eastmoneyMarket: 100, name: '纳斯达克',
    sourceUrl: 'https://quote.eastmoney.com/gb/zsNDX.html',
    offlineFile: 'nasdaq-ndx-daily-20241201-20261226.json',
    expectedRows: 518, expectedFirstDate: '2024-12-02', expectedLastDate: '2026-12-24', expectedLastClose: 25187.15,
  },
  {
    key: 'embodied-cn', market: 'CN', label: '中证机器人', legendLabel: '中证机器人',
    code: 'H30590', secid: '2.H30590', provider: 'eastmoney', eastmoneyMarket: 2, name: '机器人',
    sourceUrl: 'https://quote.eastmoney.com/zz/2.H30590.html',
    offlineFile: 'sector/embodied-cn-H30590-daily-20241201-20261226.json',
    expectedRows: 503, expectedFirstDate: '2024-12-02', expectedLastDate: '2026-12-25', expectedLastClose: 1678.95,
  },
  {
    key: 'embodied-us', market: 'US', label: 'ROBO Global 机器人与自动化 ETF', legendLabel: 'ROBO ETF',
    code: 'ROBO', secid: '107.ROBO', provider: 'eastmoney', eastmoneyMarket: 107, name: '全球机器人自动化ETF-ROBO',
    sourceUrl: 'https://stock.finance.sina.com.cn/usstock/quotes/ROBO.html',
    offlineFile: 'sector/embodied-us-ROBO-daily-20241201-20261226.json',
    expectedRows: 518, expectedFirstDate: '2024-12-02', expectedLastDate: '2026-12-24', expectedLastClose: 72.95,
  },
  {
    key: 'bio-cn', market: 'CN', label: '国证生物医药', legendLabel: '生物医药',
    code: '399441', secid: '0.399441', provider: 'eastmoney', eastmoneyMarket: 0, name: '生物医药',
    sourceUrl: 'https://quote.eastmoney.com/zs399441.html',
    offlineFile: 'sector/bio-cn-399441-daily-20241201-20261226.json',
    expectedRows: 503, expectedFirstDate: '2024-12-02', expectedLastDate: '2026-12-25', expectedLastClose: 1914.95,
  },
  {
    key: 'bio-us', market: 'US', label: '纳斯达克生物科技指数', legendLabel: '纳斯达克生物科技',
    code: 'NBI', secid: 'NASDAQ:NBI', provider: 'nasdaq',
    sourceUrl: 'https://quote.eastmoney.com/gb/zsNBI.html',
    offlineFile: 'sector/bio-us-NBI-daily-20241201-20261226.json',
    expectedRows: 518, expectedFirstDate: '2024-12-02', expectedLastDate: '2026-12-24', expectedLastClose: 7552.73,
  },
  {
    key: 'bci-cn', market: 'CN', label: '脑机接口', legendLabel: '脑机接口',
    code: 'BK0706', secid: '90.BK0706', provider: 'eastmoney', eastmoneyMarket: 90, name: '脑机接口',
    sourceUrl: 'https://quote.eastmoney.com/bk/90.BK0706.html',
    offlineFile: 'sector/bci-cn-BK0706-daily-20241201-20261226.json',
    expectedRows: 503, expectedFirstDate: '2024-12-02', expectedLastDate: '2026-12-25', expectedLastClose: 4462.91,
  },
  {
    key: 'ai-cn', market: 'CN', label: '中证人工智能产业指数', legendLabel: '中证人工智能',
    code: '931071', secid: '2.931071', provider: 'eastmoney', eastmoneyMarket: 2, name: '人工智能',
    sourceUrl: 'https://quote.eastmoney.com/zz/2.931071.html',
    offlineFile: 'sector/ai-cn-931071-daily-20241201-20261226.json',
    expectedRows: 503, expectedFirstDate: '2024-12-02', expectedLastDate: '2026-12-25', expectedLastClose: 1920.34,
  },
  {
    key: 'ai-us', market: 'US', label: 'Nasdaq CTA Artificial Intelligence Index', legendLabel: '纳斯达克CTA AI',
    code: 'NQINTEL', secid: 'NASDAQ:NQINTEL', provider: 'nasdaq-giw',
    sourceUrl: 'https://www.msn.com/en-us/money/watchlist?tab=Related&id=bnd8k2&ocid=ansMSNMoney11&duration=1D&src=b_secdans&relatedQuoteId=bnd8k2&relatedSource=MlAl',
    offlineFile: 'sector/ai-us-NQINTEL-giw-daily-20241201-20261226.json',
    expectedRows: 518, expectedFirstDate: '2024-12-02', expectedLastDate: '2026-12-24', expectedLastClose: 4190.21786889134,
  },
];

function assertIsoDate(value, label) {
  assert.match(value, /^\d{4}-\d{2}-\d{2}$/, `${label} 日期格式异常：${value}`);
  const date = new Date(`${value}T00:00:00Z`);
  assert.ok(!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value, `${label} 日期无效：${value}`);
}

function closesFromRows(rows, definition, range = REQUEST_RANGE) {
  assert.ok(rows.length > 0, `${definition.label} 无日 K`);
  const closes = {};
  let previousDate = '';
  for (const [date, close] of rows) {
    assertIsoDate(date, definition.label);
    assert.ok(date >= range.begin && date <= range.end, `${definition.label} ${date} 超出请求范围 ${range.begin}—${range.end}`);
    assert.ok(date > previousDate, `${definition.label} 日期未严格递增或重复：${date}`);
    assert.ok(Number.isFinite(close) && close > 0, `${definition.label} ${date} 收盘无效`);
    closes[date] = close;
    previousDate = date;
  }
  return closes;
}

export function parseEastmoneyDaily(payload, definition, range = REQUEST_RANGE) {
  assert.equal(payload?.rc, 0, `${definition.label} API rc 异常`);
  assert.equal(payload?.data?.code, definition.code, `${definition.label} 返回代码不匹配`);
  assert.equal(payload?.data?.market, definition.eastmoneyMarket, `${definition.label} 返回市场不匹配`);
  if (definition.name !== undefined) {
    assert.equal(payload?.data?.name, definition.name, `${definition.label} 返回名称不匹配`);
  }
  assert.ok(Array.isArray(payload?.data?.klines), `${definition.label} 无日 K 数组`);
  const rows = payload.data.klines.map((row) => {
    assert.equal(typeof row, 'string', `${definition.label} 日 K 行不是字符串`);
    const columns = row.split(',');
    assert.equal(columns.length, 11, `${definition.label} ${row.slice(0, 10)} 字段列数不是 f51—f61`);
    return [columns[0], Number(columns[2])];
  });
  return closesFromRows(rows, definition, range);
}

function nasdaqDateToIso(value, label) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value ?? '');
  assert.ok(match, `${label} Nasdaq 日期不是 MM/DD/YYYY：${value}`);
  const iso = `${match[3]}-${match[1]}-${match[2]}`;
  assertIsoDate(iso, label);
  return iso;
}

function parseNasdaqClose(value, label) {
  assert.equal(typeof value, 'string', `${label} Nasdaq 收盘不是字符串`);
  assert.match(value, /^\d{1,3}(?:,\d{3})*(?:\.\d+)?$|^\d+(?:\.\d+)?$/, `${label} Nasdaq 收盘格式异常：${value}`);
  return Number(value.replaceAll(',', ''));
}

export function parseNasdaqHistorical(payload, definition, range = REQUEST_RANGE) {
  assert.equal(payload?.status?.rCode, 200, `${definition.label} Nasdaq rCode 异常`);
  assert.equal(payload?.data?.symbol, definition.code, `${definition.label} Nasdaq 返回代码不匹配`);
  const rows = payload?.data?.tradesTable?.rows;
  assert.ok(Array.isArray(rows) && rows.length > 0, `${definition.label} Nasdaq 无历史行`);
  assert.equal(payload.data.totalRecords, rows.length, `${definition.label} Nasdaq totalRecords 与返回行数不一致`);
  const ascending = [];
  let previousDate = '';
  for (const row of rows) {
    const date = nasdaqDateToIso(row?.date, definition.label);
    assert.ok(!previousDate || date < previousDate, `${definition.label} Nasdaq 原始行未严格倒序或重复：${date}`);
    ascending.push([date, parseNasdaqClose(row?.close, definition.label)]);
    previousDate = date;
  }
  ascending.reverse();
  return closesFromRows(ascending, definition, range);
}

export function parseNasdaqGiwHistorical(payload, definition, range = REQUEST_RANGE) {
  const rows = payload?.aaData;
  assert.ok(Array.isArray(rows) && rows.length > 0, `${definition.label} Nasdaq GIW 无历史行`);
  assert.equal(payload.iTotalRecords, rows.length, `${definition.label} Nasdaq GIW iTotalRecords 与返回行数不一致`);
  if (payload.iTotalDisplayRecords !== undefined) {
    assert.equal(payload.iTotalDisplayRecords, rows.length, `${definition.label} Nasdaq GIW 显示行数不一致`);
  }
  const ascending = [];
  let previousDate = '';
  for (const row of rows) {
    const match = /^(\d{4}-\d{2}-\d{2})T00:00:00$/.exec(row?.TradeDate ?? '');
    assert.ok(match, `${definition.label} Nasdaq GIW TradeDate 格式异常：${row?.TradeDate}`);
    const date = match[1];
    assertIsoDate(date, definition.label);
    assert.ok(!previousDate || date < previousDate, `${definition.label} Nasdaq GIW 原始行未严格倒序或重复：${date}`);
    assert.equal(row.Close, null, `${definition.label} ${date} GIW Close 应为 null，收盘必须取 Value`);
    ascending.push([date, row.Value]);
    previousDate = date;
  }
  ascending.reverse();
  return closesFromRows(ascending, definition, range);
}

export function marketIndexRequestUrl(definition, range = REQUEST_RANGE) {
  const begin = range.begin;
  const end = range.end;
  if (definition.provider === 'eastmoney') {
    const query = new URLSearchParams({
      secid: definition.secid,
      fields1: 'f1,f2,f3,f4,f5,f6',
      fields2: 'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61',
      klt: '101', fqt: '0', beg: begin.replaceAll('-', ''), end: end.replaceAll('-', ''), lmt: '1000000',
    });
    return `https://push2his.eastmoney.com/api/qt/stock/kline/get?${query}`;
  }
  if (definition.provider === 'nasdaq') {
    return `https://api.nasdaq.com/api/quote/${definition.code}/historical?assetclass=index&fromdate=${begin}&todate=${end}&limit=1000`;
  }
  if (definition.provider === 'nasdaq-giw') {
    return 'https://indexes.nasdaqomx.com/Index/HistoryData';
  }
  throw new Error(`${definition.label} 未知 provider：${definition.provider}`);
}

async function curlText(url, options) {
  const args = ['--silent', '--show-error', '--fail', '--location', '--connect-timeout', '10', '--max-time', '30'];
  for (const [name, value] of Object.entries(options.headers)) args.push('--header', `${name}: ${value}`);
  if (options.method === 'POST') args.push('--request', 'POST', '--data', options.body);
  args.push(url);
  const executable = process.platform === 'win32' ? 'curl.exe' : 'curl';
  const { stdout } = await execFileAsync(executable, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return stdout;
}

async function fetchText(url, options) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        method: options.method,
        headers: options.headers,
        body: options.body ?? undefined,
        signal: AbortSignal.timeout(20000),
      });
      assert.ok(response.ok, `HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      lastError = error;
    }
    try {
      return await curlText(url, options);
    } catch (error) {
      lastError = error;
    }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 800));
  }
  throw lastError;
}

function requestOptions(definition, range = REQUEST_RANGE) {
  const headers = { 'User-Agent': 'Mozilla/5.0', Accept: '*/*' };
  let method = 'GET';
  let body = null;
  if (definition.provider === 'nasdaq') {
    headers.Accept = 'application/json, text/plain, */*';
    headers.Origin = 'https://www.nasdaq.com';
    headers.Referer = 'https://www.nasdaq.com/';
  }
  if (definition.provider === 'nasdaq-giw') {
    method = 'POST';
    headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
    headers.Referer = `https://indexes.nasdaqomx.com/Index/History/${definition.code}`;
    body = new URLSearchParams({
      id: definition.code,
      startDate: range.begin,
      endDate: range.end,
      timeOfDay: 'EOD',
    }).toString();
  }
  return { method, headers, body };
}

function parsePayload(raw, definition) {
  const payload = JSON.parse(raw);
  if (definition.provider === 'eastmoney') return parseEastmoneyDaily(payload, definition);
  if (definition.provider === 'nasdaq-giw') return parseNasdaqGiwHistorical(payload, definition);
  return parseNasdaqHistorical(payload, definition);
}

export function assertExpectedCoverage(closes, definition, range = REQUEST_RANGE) {
  const dates = Object.keys(closes);
  const isBaselineRange = range.begin === BASELINE_RANGE.begin && range.end === BASELINE_RANGE.end;
  const isFutureBaseline = range.begin === BASELINE_RANGE.begin && range.end > BASELINE_RANGE.end;
  if (isBaselineRange) {
    if (definition.expectedRows !== undefined) assert.equal(dates.length, definition.expectedRows, `${definition.label} 条数不匹配`);
    if (definition.expectedFirstDate !== undefined) assert.equal(dates[0], definition.expectedFirstDate, `${definition.label} 首日期不匹配`);
    if (definition.expectedLastDate !== undefined) assert.equal(dates.at(-1), definition.expectedLastDate, `${definition.label} 末日期不匹配`);
    if (definition.expectedLastClose !== undefined) assert.equal(closes[dates.at(-1)], definition.expectedLastClose, `${definition.label} 末收盘不匹配`);
    return;
  }
  if (!isFutureBaseline) return;
  if (definition.expectedRows !== undefined) assert.ok(dates.length >= definition.expectedRows, `${definition.label} 未来更新条数早于固定基线`);
  if (definition.expectedFirstDate !== undefined) assert.equal(dates[0], definition.expectedFirstDate, `${definition.label} 首日期不匹配`);
  if (definition.expectedLastDate !== undefined) {
    assert.ok(dates.at(-1) >= definition.expectedLastDate, `${definition.label} 未来更新末日期早于固定基线`);
    if (dates.at(-1) === definition.expectedLastDate && definition.expectedLastClose !== undefined) {
      assert.equal(closes[dates.at(-1)], definition.expectedLastClose, `${definition.label} 基线末收盘不匹配`);
    }
  }
}

function atomicWrite(file, text) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp-${process.pid}`;
  try {
    writeFileSync(temporary, text, 'utf8');
    renameSync(temporary, file);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

function archiveRaw(raw, definition, archiveDir, runId) {
  mkdirSync(archiveDir, { recursive: true });
  const offlineName = path.basename(definition.offlineFile);
  const extension = path.extname(offlineName);
  const stem = offlineName.slice(0, -extension.length);
  let target = path.join(archiveDir, offlineName);
  if (existsSync(target)) {
    if (readFileSync(target, 'utf8') === raw) return target;
    target = path.join(archiveDir, `${stem}-${runId}${extension}`);
  }
  writeFileSync(target, raw, { encoding: 'utf8', flag: 'wx' });
  return target;
}

function offlinePath(definition) {
  const nested = path.resolve(OFFLINE_DIR, definition.offlineFile);
  if (existsSync(nested)) return nested;
  const flat = path.resolve(OFFLINE_DIR, path.basename(definition.offlineFile));
  if (existsSync(flat)) return flat;
  throw new Error(`${definition.label} 离线文件不存在：${nested}`);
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
    for (const key of ['key', 'market', 'provider', 'label', 'legendLabel', 'code', 'secid', 'sourceUrl']) {
      if (index[key] !== undefined) lines.push(`      ${JSON.stringify(key)}: ${JSON.stringify(index[key])},`);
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
  const files = [];
  const generatedAt = new Date().toISOString();
  const runId = generatedAt.replaceAll('-', '').replaceAll(':', '').replace(/[.Z]/g, '');
  const archiveDir = process.env.MARKET_INDEX_ARCHIVE_DIR
    ? path.resolve(process.env.MARKET_INDEX_ARCHIVE_DIR)
    : DEFAULT_ARCHIVE_DIR;

  for (const definition of MARKET_INDEX_DEFINITIONS) {
    const request = marketIndexRequestUrl(definition);
    const options = requestOptions(definition);
    const inputPath = OFFLINE_DIR ? offlinePath(definition) : null;
    const raw = inputPath ? readFileSync(inputPath, 'utf8') : await fetchText(request, options);
    const closes = parsePayload(raw, definition);
    assertExpectedCoverage(closes, definition, REQUEST_RANGE);
    const dates = Object.keys(closes);
    const archivedPath = archiveRaw(raw, definition, archiveDir, runId);
    const sourceRows = dates.length;
    files.push({
      key: definition.key,
      provider: definition.provider,
      request: { url: request, ...options },
      referenceUrl: definition.sourceUrl,
      inputMode: OFFLINE_DIR ? 'offline' : 'network',
      inputPath: inputPath ? path.relative(process.cwd(), inputPath).replaceAll('\\', '/') : null,
      path: path.relative(process.cwd(), archivedPath).replaceAll('\\', '/'),
      bytes: Buffer.byteLength(raw, 'utf8'),
      sha256: createHash('sha256').update(raw, 'utf8').digest('hex'),
      sourceRows,
      rows: dates.length,
      firstDate: dates[0],
      lastDate: dates.at(-1),
      lastClose: closes[dates.at(-1)],
      validation: {
        targetIdentityMatched: true,
        requestedDateRangeMatched: true,
        datesStrictlyAscendingAndUnique: true,
        positiveCloses: true,
        expectedCoverageMatched: true,
      },
    });
    indices.push({
      key: definition.key,
      market: definition.market,
      provider: definition.provider === 'eastmoney' ? '东方财富' : 'Nasdaq',
      label: definition.label,
      legendLabel: definition.legendLabel,
      code: definition.code,
      secid: definition.secid,
      sourceUrl: definition.sourceUrl,
      closes,
    });
    console.log(`${definition.key} ${definition.label}: ${dates.length} 条 · ${dates[0]} — ${dates.at(-1)} · ${dates.at(-1) ? closes[dates.at(-1)] : ''}`);
  }

  const snapshot = {
    schemaVersion: 1,
    source: '东方财富 / Nasdaq',
    generatedAt,
    range: { begin: BEGIN, end: END },
    indices,
  };
  atomicWrite(OUTPUT, serializeSnapshot(snapshot));
  const manifest = {
    schemaVersion: 1,
    generatedAt,
    range: snapshot.range,
    mode: OFFLINE_DIR ? 'offline' : 'network',
    snapshot: path.relative(process.cwd(), OUTPUT).replaceAll('\\', '/'),
    files,
  };
  const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
  const runManifest = path.join(archiveDir, `manifest-${runId}.json`);
  writeFileSync(runManifest, manifestText, { encoding: 'utf8', flag: 'wx' });
  atomicWrite(path.join(archiveDir, 'manifest.json'), manifestText);
  console.log(`已写入 ${path.relative(process.cwd(), OUTPUT)}；原始响应与清单：${path.relative(process.cwd(), archiveDir)}`);
  return snapshot;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  updateMarketIndices().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
