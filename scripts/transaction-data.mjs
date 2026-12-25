// 存量治理 + 历史事件候选导入。默认只审计；apply 通过全量校验后才提交，失败自动回滚。
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(APP_ROOT, 'src', 'lib', 'deals');
const RESEARCH_DIR = path.join(APP_ROOT, 'research', 'historical-2026-12-25');
const REPORT_PATH = path.join(RESEARCH_DIR, 'governance-report.json');
const WEEKLY_FILE = path.join(DATA_DIR, 'weekly-editions.json');
const APPLY = process.argv.includes('--apply');
const AS_OF = '2026-12-25';
const THEMES = new Set(['AI4S', 'AI4AI', '具身智能', 'Physical AI', '生物科技', '大健康', '脑机接口']);
const IPO_STATUSES = new Set(['announced', 'filed', 'hearing', 'offering', 'priced', 'listed', 'terminated']);
const MA_STATUSES = new Set(['announced', 'completed', 'terminated']);
const SUBTYPES = new Set(['company_acquisition', 'merger', 'asset_acquisition', 'pipeline_license', 'option_license']);
const IPO_THEME_QA_EXCLUSIONS = new Set([
  '明略科技', '北京五一视界数字孪生科技股份有限公司', '山东极视角科技股份有限公司',
  'Manycore Tech Inc.（群核科技）', '北京深演智能科技股份有限公司', '北京中科闻歌科技股份有限公司',
  '云知声智能科技股份有限公司', '深圳市兆威机电股份有限公司',
]);

const files = readdirSync(DATA_DIR).filter((file) => /^d\d+\.json$/.test(file));
const originals = files.map((file) => ({
  file,
  path: path.join(DATA_DIR, file),
  text: readFileSync(path.join(DATA_DIR, file), 'utf8'),
}));
const deals = originals.map(({ file, text }) => ({ ...JSON.parse(text), __file: file }))
  .sort((a, b) => a.id - b.id);
const maxId = deals.reduce((max, deal) => Math.max(max, deal.id), 0);

const normalize = (value) => String(value ?? '').normalize('NFKC').toLowerCase()
  .replace(/[（(].*?(?:inc|llc|ltd|limited|company|co\.|corp|corporation).*?[）)]/gi, '')
  .replace(/[\s\-_—–·.,，。'"‘’“”/\\|]+/g, '')
  .replace(/(?:inc|llc|ltd|limited|therapeutics|biosciences|biopharma|pharmaceuticals)$/g, '');
const roundKey = (value) => String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const monthKey = (value) => String(value ?? '').length === 4 ? `${value}-06` : String(value ?? '').slice(0, 7);
const eventKey = (deal) => `${deal.eventType}:${normalize(deal.co)}:${deal.date}:${roundKey(deal.round)}:${normalize(deal.targetAsset)}:${normalize(deal.counterparty)}`;
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const cleanRecord = (deal) => Object.fromEntries(Object.entries(deal).filter(([key, value]) => !key.startsWith('__') && value !== undefined));

const report = {
  asOf: AS_OF,
  mode: APPLY ? 'apply' : 'audit',
  before: { deals: deals.length, weeklySha256: existsSync(WEEKLY_FILE) ? sha256(readFileSync(WEEKLY_FILE, 'utf8')) : null },
  removedHistory: [],
  undisclosedAmountsZeroed: [],
  investorNamesRecovered: [],
  reclassified: [],
  imported: [],
  normalizedCompanyConsideration: [],
  skippedCandidates: [],
  warnings: [],
};

function prepareExisting(deal) {
  const next = { ...deal };
  const isIPO = next.eventType ? next.eventType === 'ipo' : next.id === 29 || /Pre[-\s]?IPO递表/i.test(next.round);
  next.eventType = next.eventType ?? (isIPO ? 'ipo' : 'financing');
  next.eventSubtype = next.eventSubtype ?? (next.eventType === 'financing' ? 'equity' : undefined);
  next.status = next.status ?? (isIPO ? (next.id === 29 ? 'listed' : 'filed') : 'completed');
  if (next.id === 14 || next.id === 15) {
    report.reclassified.push({ id: next.id, from: next.round, to: 'ipo/filed/HK' });
    next.round = '港股递表';
    next.listingMarket = 'HK';
    next.exchange = '香港交易所';
    next.amt = '未披露';
    next.amtUSDm = 0;
    // F 轮估值是历史股权融资估值，不能冒充 IPO 上市市值。
    if (next.val) {
      next.progress = `${next.progress}；历史F轮估值口径：${next.val}`;
      next.val = undefined;
    }
  }
  if (next.id === 29) {
    next.amt = '$3.162亿（含超额配售，最终总募资）';
    next.amtUSDm = 316.2;
    next.listingMarket = 'US';
    next.exchange = 'Nasdaq';
    next.ticker = 'MTSR';
    next.offerPrice = '$18.00/share';
    next.listingMarketCap = '首日收盘市值约$27亿';
    next.status = 'listed';
    const finalSource = {
      label: 'Metsera / SEC 2025-03-26（最终IPO总募资，含超额配售）',
      url: 'https://www.sec.gov/Archives/edgar/data/2040807/000119312525063157/d947474dex991.htm',
    };
    if (!next.links.some((link) => link.url === finalSource.url)) next.links.push(finalSource);
  }
  if (next.id === 256 && Array.isArray(next.hist)) {
    next.hist = next.hist.map((hist) => hist.date === '2021-01' && /Series A/i.test(hist.round)
      ? {
          ...hist,
          round: 'A轮及合作首付款（合计口径）',
          amt: '未披露（A轮与Biogen、Genentech合作首付款合计$110M）',
          amtUSDm: undefined,
          val: undefined,
        }
      : hist);
  }
  if (String(next.amt ?? '').trim().startsWith('未披露') && next.amtUSDm > 0) {
    report.undisclosedAmountsZeroed.push({ id: next.id, co: next.co, previousUSDm: next.amtUSDm });
    next.amtUSDm = 0;
  }
  return next;
}

function cleanHistory(deal) {
  const currentMonth = deal.date.slice(0, 7);
  const kept = [];
  for (const hist of deal.hist ?? []) {
    const sameMonth = monthKey(hist.date) === currentMonth;
    const sameRound = roundKey(hist.round) === roundKey(deal.round);
    let reason = '';
    if (!hist.url) reason = 'missing-url';
    else if (monthKey(hist.date) > currentMonth) reason = 'future-round';
    else if (sameMonth && sameRound) reason = 'self-duplicate';
    else if (deal.eventType === 'ipo' && /(^|\s)IPO$/i.test(hist.round) && sameMonth) reason = 'ipo-self-duplicate';
    if (reason) report.removedHistory.push({ dealId: deal.id, co: deal.co, reason, hist });
    else kept.push(hist);
  }
  deal.hist = kept;
}

const prepared = deals.map(prepareExisting);
// 机构名只从本条已有 investors 文本恢复；候选词严格限于已核实官网名录。
// 同官网的中英文简称/全称归一，括号别名只保留一个，避免机构榜重复计算。
const statsSource = readFileSync(path.join(APP_ROOT, 'src', 'lib', 'stats.ts'), 'utf8');
const verifiedInvestorUrls = {
  ...JSON.parse(readFileSync(path.join(DATA_DIR, 'investor-urls.json'), 'utf8')),
  ...Object.fromEntries(
    [...statsSource.matchAll(/^  '([^']+)': '([^']+)'/gm)].map((match) => [match[1], match[2]]),
  ),
};
const investorFrequency = new Map();
for (const deal of prepared) for (const name of deal.inv ?? []) {
  investorFrequency.set(name, (investorFrequency.get(name) ?? 0) + 1);
}
const knownInvestors = Object.keys(verifiedInvestorUrls)
  .filter((name) => name.trim().length >= 2 && !/未披露|现有股东/.test(name))
  .sort((a, b) => b.length - a.length);
for (const deal of prepared) {
  cleanHistory(deal);
  if (!Array.isArray(deal.inv) || deal.inv.length > 0 || !deal.investors || /^(未披露|未公开)/.test(deal.investors.trim())) continue;
  const text = deal.investors.normalize('NFKC').toLowerCase();
  const matched = knownInvestors.filter((name) => {
    const needle = name.normalize('NFKC').toLowerCase();
    if (/^[\u3400-\u9fff·（）()]+$/u.test(name)) return text.includes(needle);
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text);
  });
  const byUrl = new Map();
  for (const name of matched) {
    const url = verifiedInvestorUrls[name];
    const current = byUrl.get(url);
    if (!current || (investorFrequency.get(name) ?? 0) > (investorFrequency.get(current) ?? 0)
      || ((investorFrequency.get(name) ?? 0) === (investorFrequency.get(current) ?? 0) && name.length > current.length)) {
      byUrl.set(url, name);
    }
  }
  let recovered = [...byUrl.values()];
  recovered = recovered.filter((name, index) => !recovered.some((other, otherIndex) => otherIndex !== index
    && (text.includes(`${name}（${other}）`.toLowerCase()) || text.includes(`${other}（${name}）`.toLowerCase())
      || text.includes(`${name}(${other})`.toLowerCase()) || text.includes(`${other}(${name})`.toLowerCase()))
    && ((investorFrequency.get(other) ?? 0) > (investorFrequency.get(name) ?? 0)
      || ((investorFrequency.get(other) ?? 0) === (investorFrequency.get(name) ?? 0) && other.length > name.length))));
  if (recovered.length) {
    deal.inv = recovered;
    report.investorNamesRecovered.push({ id: deal.id, co: deal.co, recovered, sourceText: deal.investors });
  }
}

function semanticKey(deal) {
  const date = deal.datePrecision === 'month' ? deal.date.slice(0, 7) : deal.date;
  return [deal.eventType, normalize(deal.co), date, normalize(deal.counterparty), normalize(deal.targetAsset), deal.ticker ?? ''].join('|');
}
const existingKeys = new Set(prepared.map((deal) => semanticKey(deal)));
const candidateFiles = readdirSync(RESEARCH_DIR).filter((file) => /^(ipo|ma|bd)-.*\.json$/.test(file))
  .sort((a, b) => (a === 'bd-cn.json' ? -1 : b === 'bd-cn.json' ? 1 : a.localeCompare(b)));
const importedAssetEvents = [];
const assetTokens = (deal) => {
  const text = String(deal.targetAsset ?? '').normalize('NFKC');
  const tokens = text.match(/[a-zA-Z]+[-]?\d+[a-zA-Z0-9]*/g)?.map((token) => token.toLowerCase().replace(/-/g, '')) ?? [];
  const normalized = text.toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]/g, '');
  if (!tokens.length && normalized.length >= 6) tokens.push(normalized);
  return new Set(tokens);
};
const sameAssetEvent = (a, b) => {
  if (!['asset_acquisition', 'pipeline_license', 'option_license'].includes(a.eventSubtype)
    || a.eventSubtype !== b.eventSubtype) return false;
  const sharedUrl = (a.links ?? []).some((link) => (b.links ?? []).some((other) => other.url === link.url));
  if (a.date !== b.date && !sharedUrl) return false;
  const aTokens = assetTokens(a);
  const bTokens = assetTokens(b);
  if ([...aTokens].some((token) => bTokens.has(token))) return true;
  const aText = String(a.targetAsset ?? '').toLowerCase().replace(/\s/g, '');
  const bText = String(b.targetAsset ?? '').toLowerCase().replace(/\s/g, '');
  return aText.length >= 8 && bText.length >= 8 && (aText.includes(bText) || bText.includes(aText));
};
let nextId = maxId;
for (const file of candidateFiles) {
  const payload = JSON.parse(readFileSync(path.join(RESEARCH_DIR, file), 'utf8'));
  for (const candidate of payload.candidates ?? []) {
    const skip = (reason) => report.skippedCandidates.push({ file, co: candidate.co, date: candidate.date, reason });
    if (file === 'ipo-cn-hk.json' && IPO_THEME_QA_EXCLUSIONS.has(candidate.co)) { skip('independent-theme-qa-excluded'); continue; }
    if (candidate.verification !== 'high') { skip('verification-not-high'); continue; }
    if (!candidate.co || !THEMES.has(candidate.theme) || !['CN', 'US', 'CN/US'].includes(candidate.mkt)) { skip('missing-company-or-invalid-theme-market'); continue; }
    if (candidate.theme === 'AI4S' && !['AI制药', '虚拟细胞', '泛科学智能'].includes(candidate.dir)) { skip('ai4s-missing-dir'); continue; }
    if (typeof candidate.amt !== 'string' || !candidate.amt.trim()) { skip('missing-amount-text'); continue; }
    if (!['ipo', 'ma'].includes(candidate.eventType)) { skip('invalid-event-type'); continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate.date) || candidate.date < '2025-01-01' || candidate.date > AS_OF) { skip('invalid-date'); continue; }
    if (candidate.eventType === 'ipo' && !IPO_STATUSES.has(candidate.status)) { skip('invalid-ipo-status'); continue; }
    if (candidate.eventType === 'ipo' && ['priced', 'listed'].includes(candidate.status)
      && (!candidate.listingMarket || !candidate.exchange || !candidate.ticker)) { skip('official-ipo-missing-listing-fields'); continue; }
    if (candidate.eventType === 'ma' && (!SUBTYPES.has(candidate.eventSubtype) || !MA_STATUSES.has(candidate.status))) { skip('invalid-ma-subtype-or-status'); continue; }
    if (!Array.isArray(candidate.links) || candidate.links.length === 0 || candidate.links.some((link) => !/^https?:\/\//.test(link.url))) { skip('missing-source'); continue; }
    if (!Array.isArray(candidate.evidence) || candidate.evidence.length === 0 || candidate.evidence.some((item) => !/^https?:\/\//.test(item.url) || !String(item.quote ?? '').trim())) { skip('missing-evidence'); continue; }
    if (!Number.isFinite(candidate.amtUSDm) || candidate.amtUSDm < 0) { skip('invalid-primary-amount'); continue; }
    if (String(candidate.amt).trim().startsWith('未披露') && candidate.amtUSDm !== 0) { skip('undisclosed-positive-amount'); continue; }
    if (candidate.eventType === 'ma' && !candidate.counterparty) { skip('ma-missing-counterparty'); continue; }
    if (['asset_acquisition', 'pipeline_license', 'option_license'].includes(candidate.eventSubtype) && !candidate.targetAsset) { skip('asset-bd-missing-target'); continue; }
    if (['company_acquisition', 'merger'].includes(candidate.eventSubtype) && candidate.amtUSDm > 0
      && Number.isFinite(candidate.considerationUSDm) && candidate.considerationUSDm < candidate.amtUSDm
      && candidate.potentialTotalUSDm === candidate.amtUSDm) {
      report.normalizedCompanyConsideration.push({ file, co: candidate.co, fixedUSDm: candidate.considerationUSDm, announcedTotalUSDm: candidate.amtUSDm });
      candidate.considerationUSDm = candidate.amtUSDm;
    }
    if (['company_acquisition', 'merger'].includes(candidate.eventSubtype) && candidate.amtUSDm > 0
      && (!Number.isFinite(candidate.considerationUSDm) || candidate.considerationUSDm !== candidate.amtUSDm)) { skip('company-consideration-mismatch'); continue; }
    if (['asset_acquisition', 'pipeline_license', 'option_license'].includes(candidate.eventSubtype)
      && (candidate.upfrontUSDm !== undefined || candidate.nearTermUSDm !== undefined)
      && candidate.amtUSDm !== (candidate.upfrontUSDm ?? 0) + (candidate.nearTermUSDm ?? 0)) { skip('bd-certain-payment-mismatch'); continue; }
    const key = semanticKey(candidate);
    if (existingKeys.has(key)) { skip('semantic-duplicate'); continue; }
    if (importedAssetEvents.some((other) => sameAssetEvent(candidate, other))) { skip('cross-ledger-asset-duplicate'); continue; }
    const record = cleanRecord(candidate);
    delete record.evidence;
    delete record.dedupeHints;
    delete record.verification;
    record.id = ++nextId;
    record.inv = Array.isArray(record.inv) ? record.inv : [];
    record.investors = record.investors || record.counterparty || '未披露';
    record.progress = record.progress || `${record.round}，交易进程：${record.status}`;
    record.hist = Array.isArray(record.hist) ? record.hist : [];
    if (record.amtUSDm === 0 && !String(record.amt).trim().startsWith('未披露')) {
      record.amt = `未披露（${record.amt}）`;
    }
    record.eventKey = eventKey(record);
    prepared.push(record);
    importedAssetEvents.push(record);
    existingKeys.add(key);
    report.imported.push({ file, id: record.id, co: record.co, eventType: record.eventType, eventSubtype: record.eventSubtype, date: record.date });
  }
}

for (const deal of prepared) {
  deal.eventKey = eventKey(deal);
  if (deal.eventType === 'ipo' && ['priced', 'listed'].includes(deal.status) && !deal.listingMarket) {
    report.warnings.push(`d${deal.id} 正式 IPO 缺 listingMarket`);
  }
  if (deal.eventType === 'ma' && /^(asset|pipeline|option)/.test(deal.eventSubtype ?? '')
    && (deal.upfrontUSDm !== undefined || deal.nearTermUSDm !== undefined)
    && deal.potentialTotalUSDm > 0 && deal.amtUSDm > (deal.upfrontUSDm ?? 0) + (deal.nearTermUSDm ?? 0)) {
    throw new Error(`d${deal.id} ${deal.co} BD 主金额超过确定付款，拒绝导入`);
  }
}
report.after = {
  deals: prepared.length,
  financing: prepared.filter((deal) => deal.eventType === 'financing').length,
  ipo: prepared.filter((deal) => deal.eventType === 'ipo').length,
  ma: prepared.filter((deal) => deal.eventType === 'ma').length,
  emptyInvestorArrays: prepared.filter((deal) => deal.inv?.length === 0).length,
};
report.warnings.push('d60 与 d668 的 Gero 记录需保留人工复核标记；本次仅清除 d60 的未来历史轮次和未披露正金额，不擅自删除主记录。');
mkdirSync(RESEARCH_DIR, { recursive: true });

if (!APPLY) {
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`审计完成：${JSON.stringify(report.after)}；历史移除 ${report.removedHistory.length}；机构恢复 ${report.investorNamesRecovered.length}；候选导入 ${report.imported.length}。`);
  process.exit(0);
}

const weeklyBefore = existsSync(WEEKLY_FILE) ? readFileSync(WEEKLY_FILE, 'utf8') : null;
const tempRoot = mkdtempSync(path.join(APP_ROOT, 'node_modules', '.tmp', 'pmb-transaction-data-'));
const backups = new Map();
const committed = [];
let preserveTemp = false;
try {
  for (const original of originals) {
    const deal = prepared.find((item) => item.id === Number(original.file.match(/\d+/)[0]));
    if (!deal) throw new Error(`原记录在提交映射中丢失：${original.file}`);
    const output = `${JSON.stringify(cleanRecord(deal))}\n`;
    const staged = path.join(tempRoot, original.file);
    writeFileSync(staged, output);
    // 回读和 JSON 解析在替换正式文件前完成。
    JSON.parse(readFileSync(staged, 'utf8'));
  }
  for (const deal of prepared.filter((item) => !originals.some((original) => original.file === `d${item.id}.json`))) {
    const file = `d${deal.id}.json`;
    writeFileSync(path.join(tempRoot, file), `${JSON.stringify(cleanRecord(deal))}\n`);
  }
  for (const original of originals) {
    const backup = path.join(tempRoot, `${original.file}.bak`);
    copyFileSync(original.path, backup);
    backups.set(original.path, backup);
    renameSync(path.join(tempRoot, original.file), original.path);
    committed.push(original.path);
  }
  for (const deal of prepared.filter((item) => !originals.some((original) => original.file === `d${item.id}.json`))) {
    const target = path.join(DATA_DIR, `d${deal.id}.json`);
    renameSync(path.join(tempRoot, `d${deal.id}.json`), target);
    committed.push(target);
  }
  const weeklyAfter = existsSync(WEEKLY_FILE) ? readFileSync(WEEKLY_FILE, 'utf8') : null;
  if (weeklyBefore !== weeklyAfter) throw new Error('weekly-editions.json 在交易导入中发生变化');
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`提交完成：${JSON.stringify(report.after)}；导入 ${report.imported.length}；跳过 ${report.skippedCandidates.length}。`);
} catch (error) {
  const rollbackErrors = [];
  for (const target of committed.reverse()) {
    try {
      if (backups.has(target)) copyFileSync(backups.get(target), target);
      else rmSync(target, { force: true });
    } catch (rollbackError) {
      rollbackErrors.push(rollbackError);
    }
  }
  if (rollbackErrors.length) {
    preserveTemp = true;
    throw new AggregateError([error, ...rollbackErrors], `导入失败且回滚未完整完成；备份目录保留：${tempRoot}`);
  }
  throw error;
} finally {
  if (!preserveTemp) rmSync(tempRoot, { recursive: true, force: true });
}
