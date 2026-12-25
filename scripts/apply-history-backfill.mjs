import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { commitAtomicFiles } from './atomic-data-commit.mjs';

const dataDir = path.resolve('src/lib/deals');
const researchDir = path.resolve('research/history-backfill');
const batches = [
  'ipo-1', 'ipo-2', 'ipo-3', 'ipo-4', 'ma-1',
  'ma-2-a', 'ma-2-b', 'ma-2-c', 'ma-2-d',
  'ma-3-a', 'ma-3-b', 'ma-3-c', 'ma-3-d',
];
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const deals = fs.readdirSync(dataDir).filter((file) => /^d\d+\.json$/.test(file)).map((file) => readJson(path.join(dataDir, file)));
const targets = deals.filter((deal) => deal.eventType === 'ipo' || deal.eventType === 'ma');
const byId = new Map(targets.map((deal) => [deal.id, deal]));
const results = batches.flatMap((batch) => {
  const file = path.join(researchDir, `${batch}-result.json`);
  assert.ok(fs.existsSync(file), `缺少研究台账 ${file}`);
  return readJson(file);
});

assert.equal(results.length, targets.length, `研究结果 ${results.length} 项，目标 ${targets.length} 项`);
const seen = new Set();
for (const result of results) {
  assert.ok(Number.isInteger(result.id), '结果缺少数字 id');
  assert.ok(byId.has(result.id), `结果包含非目标 id=${result.id}`);
  assert.ok(!seen.has(result.id), `结果重复 id=${result.id}`);
  seen.add(result.id);
  assert.ok(Array.isArray(result.queries) && result.queries.length > 0, `d${result.id} 缺少实际查询记录`);
  assert.ok(Array.isArray(result.hist), `d${result.id} hist 不是数组`);
  assert.ok(['verified', 'no-public-history'].includes(result.researchStatus), `d${result.id} researchStatus 非法`);
  const deal = byId.get(result.id);
  const currentMonth = deal.date.slice(0, 7);
  for (const [index, hist] of result.hist.entries()) {
    const label = `d${result.id}.hist[${index}]`;
    assert.ok(/^\d{4}(?:-\d{2})?$/.test(hist.date ?? ''), `${label} 日期格式错误`);
    const monthKey = hist.date.length === 4 ? `${hist.date}-06` : hist.date;
    assert.ok(monthKey < currentMonth, `${label} 不得等于或晚于当前事件 ${currentMonth}`);
    for (const field of ['round', 'amt', 'investors', 'url']) assert.ok(typeof hist[field] === 'string' && hist[field].trim(), `${label} 缺少 ${field}`);
    assert.ok(/^https?:\/\//i.test(hist.url), `${label} 来源 URL 非法`);
    assert.ok(!/^\s*(?:IPO|首次公开募股|上市发行)\s*$/i.test(hist.round), `${label} 不是股权融资轮次`);
    if (hist.amtUSDm !== undefined) assert.ok(Number.isFinite(hist.amtUSDm) && hist.amtUSDm >= 0, `${label} amtUSDm 非法`);
    if (hist.val !== undefined) assert.ok(typeof hist.val === 'string' && hist.val.trim(), `${label} val 非法`);
  }
  if (deal.eventType === 'ma') {
    const business = String(result.businessProgress ?? '').trim();
    const targetName = String(result.targetName ?? deal.co).trim();
    assert.ok(business.length >= 20, `d${result.id} 缺少被收购方业务说明`);
    assert.ok(targetName.length >= 2, `d${result.id} 缺少标的方名称`);
    const targetPlain = targetName.replace(/[（(][^）)]*[）)]/g, '').trim() || targetName;
    const targetShort = targetName.split(/[（(]/)[0].trim();
    const targetCandidates = new Set([
      targetName,
      targetPlain,
      targetShort,
      ...[...targetName.matchAll(/[（(]([^）)]+)[）)]/g)].map((match) => match[1].trim()),
      [...targetShort].slice(0, 4).join(''),
      targetShort.replace(/(?:股份有限公司|有限责任公司|有限公司|集团公司|集团|控股|公司)$/i, '').trim(),
      targetPlain.replace(/(?:股份有限公司|有限责任公司|有限公司|集团公司|集团|控股|公司)$/i, '').trim(),
      targetPlain.replace(/\b(?:incorporated|corporation|corp|inc|ltd|limited|holdings|holding|llc|plc|co)\b\.?/gi, '').split(/[\s,，]/)[0].trim(),
    ]);
    for (const base of [targetShort, targetShort.replace(/(?:股份有限公司|有限责任公司|有限公司|集团公司|集团|控股|公司)$/i, '')]) {
      for (let length = 2; length <= 4; length++) targetCandidates.add([...base].slice(0, length).join(''));
    }
    if (result.targetName && result.targetName.trim() !== deal.co) {
      assert.ok([...targetCandidates].some((name) => name.length >= 2 && business.includes(name)), `d${result.id} businessProgress 应明确标的方「${targetName}」`);
    }
    assert.ok(!/收购对价|首付款|里程碑|潜在总额|本次交易|被收购|买方|卖方|交易完成后|收购方/.test(business), `d${result.id} businessProgress 仍写交易条款`);
    assert.ok(Array.isArray(result.businessSources) && result.businessSources.length > 0, `d${result.id} 缺少被收购方业务来源`);
  }
  for (const source of result.businessSources ?? []) {
    assert.ok(typeof source.label === 'string' && source.label.trim(), `d${result.id} 业务来源缺少名称`);
    assert.ok(/^https?:\/\//i.test(source.url ?? ''), `d${result.id} 业务来源 URL 非法`);
  }
}
assert.equal(seen.size, targets.length, '研究结果未覆盖全部 IPO/收并购目标');

const historyKey = (hist) => [hist.date, hist.round, hist.amt, hist.investors].map((value) => String(value).trim().toLowerCase()).join('|');
const writes = new Map();
let historyRows = 0;
for (const result of results) {
  const deal = byId.get(result.id);
  const merged = [...(deal.hist ?? []), ...result.hist];
  const unique = new Map();
  for (const hist of merged) {
    const normalized = {
      date: hist.date,
      round: hist.round,
      amt: hist.amt,
      ...(hist.amtUSDm !== undefined ? { amtUSDm: hist.amtUSDm } : {}),
      ...(hist.val ? { val: hist.val } : {}),
      investors: hist.investors,
      url: hist.url,
    };
    if (!unique.has(historyKey(normalized))) unique.set(historyKey(normalized), normalized);
  }
  const hist = [...unique.values()].sort((a, b) => a.date.localeCompare(b.date) || a.round.localeCompare(b.round));
  const links = [...deal.links];
  const urls = new Set(links.map((link) => link.url));
  for (const source of result.businessSources ?? []) {
    if (!urls.has(source.url)) {
      links.push({ label: source.label, url: source.url });
      urls.add(source.url);
    }
  }
  const next = {
    ...deal,
    hist,
    links,
    ...(deal.eventType === 'ma' ? { progress: result.businessProgress.trim() } : {}),
  };
  historyRows += hist.length;
  writes.set(path.join(dataDir, `d${deal.id}.json`), `${JSON.stringify(next)}\n`);
}

const stats = {
  targets: targets.length,
  withPublicHistory: results.filter((result) => result.hist.length > 0).length,
  noPublicHistory: results.filter((result) => result.hist.length === 0).length,
  historyRows,
};
console.log(JSON.stringify(stats, null, 2));
if (!process.argv.includes('--apply')) {
  console.log('校验通过；使用 --apply 原子写回全部目标文件。');
} else {
  await commitAtomicFiles(writes, async () => {
    for (const result of results) {
      const file = path.join(dataDir, `d${result.id}.json`);
      const saved = readJson(file);
      assert.ok(Array.isArray(saved.hist));
      if (saved.eventType === 'ma') assert.equal(saved.progress, result.businessProgress.trim());
    }
  });
  console.log(`已原子更新 ${writes.size} 个 IPO/收并购项目。`);
}
