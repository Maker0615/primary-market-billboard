// 历史 v0.1.0 对照专用：保留当时的 $10M 规则，不得用于现行统计验收。
// 现行口径已取消最低金额门槛，统一使用 check-analytics.mjs；本脚本只读原始交易并重写历史报告。
// 在 app 目录运行：node scripts/audit-data.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(APP_ROOT, 'src', 'lib', 'deals');
const REPORT_PATH = path.join(
  APP_ROOT,
  '..',
  'research',
  'dealroom-2026-12-22',
  'v0.1.0-数据前后对照.md',
);
const MAIN_MARKETS = new Set(['CN', 'US', 'CN/US']);

const files = readdirSync(DATA_DIR, { withFileTypes: true })
  .filter((entry) => entry.isFile() && /^d\d+\.json$/.test(entry.name))
  .map((entry) => entry.name)
  .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));

const deals = files.map((file) => {
  const deal = JSON.parse(readFileSync(path.join(DATA_DIR, file), 'utf8'));
  if (deal.id !== Number(file.match(/\d+/)[0])) {
    throw new Error(`${file}: 文件名与记录 id 不一致`);
  }
  if (!Number.isFinite(deal.amtUSDm)) {
    throw new Error(`${file}: amtUSDm 不是有限数值，无法执行金额审计`);
  }
  return deal;
});

const ids = deals.map((deal) => deal.id);
if (new Set(ids).size !== deals.length) throw new Error('原始记录存在重复 id');

const roundText = (deal) => String(deal.round ?? '').trim();
const isUndisclosed = (deal) => String(deal.amt ?? '').trim() === '未披露';
const isActualIPO = (deal) => roundText(deal) === 'IPO';
const isMainMarket = (deal) => MAIN_MARKETS.has(deal.mkt);
const isSmall = (deal) => deal.amtUSDm < 10;
const hasUnknownRoundText = (deal) => /未披露|未标轮次|未知/.test(roundText(deal));
// “最新一轮”包含“新一轮”字样，但不是“新一轮”轮次标签，需排除误命中。
const hasNewRoundText = (deal) => /(?<!最)新一轮|新增融资/.test(roundText(deal));
const isFoundingRound = (deal) => roundText(deal) === '创立融资';
// 仅匹配以英文 Seed 开头的原始轮次；Pre-seed 和“种子轮（Seed）”另属中文标注。
const hasEnglishSeed = (deal) => /^Seed\b/.test(roundText(deal));

const sumAmount = (rows) => rows.reduce((sum, deal) => sum + deal.amtUSDm, 0);
const round3 = (value) => Math.round((value + Number.EPSILON) * 1000) / 1000;
const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const fmt = (value) => numberFormat.format(round3(value));
const usd = (value) => `$${fmt(value)}M`;
const pct = (part, whole) => `${round3((part / whole) * 100)}%`;
const byId = (a, b) => a.id - b.id;

const emptyInv = deals.filter((deal) => Array.isArray(deal.inv) && deal.inv.length === 0).sort(byId);
const undisclosedPositive = deals.filter((deal) => isUndisclosed(deal) && deal.amtUSDm > 0).sort(byId);
const small = deals.filter(isSmall).sort(byId);
const actualIPO = deals.filter(isActualIPO).sort(byId);
const otherMarket = deals.filter((deal) => !isMainMarket(deal)).sort(byId);
const unknownRound = deals.filter(hasUnknownRoundText).sort(byId);
const newRound = deals.filter(hasNewRoundText).sort(byId);
const foundingRound = deals.filter(isFoundingRound).sort(byId);
const englishSeed = deals.filter(hasEnglishSeed).sort(byId);
const roundReview = deals
  .filter((deal) => hasUnknownRoundText(deal) || hasNewRoundText(deal) || isFoundingRound(deal))
  .sort(byId);
const unknownAndNew = unknownRound.filter((deal) => hasNewRoundText(deal)).sort(byId);

// 排除项按“其他市场 → 实际 IPO → 小额”分派，保证互斥且可加总。
const excludedOtherMarket = deals.filter((deal) => !isMainMarket(deal)).sort(byId);
const excludedIPO = deals.filter((deal) => isMainMarket(deal) && isActualIPO(deal)).sort(byId);
const excludedSmall = deals
  .filter((deal) => isMainMarket(deal) && !isActualIPO(deal) && isSmall(deal))
  .sort(byId);
const mainSample = deals
  .filter((deal) => isMainMarket(deal) && !isActualIPO(deal) && deal.amtUSDm >= 10)
  .sort(byId);
const mainUndisclosed = mainSample.filter(isUndisclosed).sort(byId);
const mainOtherAmounts = mainSample.filter((deal) => !isUndisclosed(deal));

const rawAmount = sumAmount(deals);
const mainBeforeAmount = sumAmount(mainSample);
const avoidedAmount = sumAmount(mainUndisclosed);
const mainAfterAmount = sumAmount(mainOtherAmounts);
const excludedAmount = sumAmount([...excludedOtherMarket, ...excludedIPO, ...excludedSmall]);

if (mainSample.length + excludedOtherMarket.length + excludedIPO.length + excludedSmall.length !== deals.length) {
  throw new Error('主样本与互斥排除项之和不等于原始记录数');
}
if (Math.abs(rawAmount - mainBeforeAmount - excludedAmount) > 1e-7) {
  throw new Error('主样本与排除项金额之和不等于原始金额');
}
if (Math.abs(mainBeforeAmount - mainAfterAmount - avoidedAmount) > 1e-7) {
  throw new Error('未披露金额修正前后不守恒');
}

const idLines = (rows) => {
  const values = rows.map((deal) => String(deal.id));
  const chunks = [];
  for (let i = 0; i < values.length; i += 18) chunks.push(values.slice(i, i + 18).join(', '));
  return chunks.length ? ['```text', ...chunks, '```'].join('\n') : '无';
};

const detailRows = (rows, status = () => '') => rows
  .map((deal) => `| ${deal.id} | ${deal.co} | ${deal.mkt} | ${roundText(deal)} | ${deal.amt} | ${fmt(deal.amtUSDm)} | ${status(deal)} |`)
  .join('\n');

const report = `# v0.1.0 数据修改前 / 修改后对照

> 本报告由 \`app/scripts/audit-data.mjs\` 独立读取全部原始交易 JSON 生成。复现方式：在 \`app\` 目录运行 \`node scripts/audit-data.mjs\`。

## 1. 审计边界与规则

- **${deals.length} 是原始保留记录数**：本次读取 \`app/src/lib/deals/d*.json\` 共 ${files.length} 个文件、${deals.length} 条记录，文件名与 \`id\` 一致且无重复 id。它不是清洗后的主样本数。
- 脚本只读原始 JSON，**不改写任何原始 JSON**；唯一写入目标是本报告。本报告是规则模拟对照，不代表原始数据已被清洗。
- 金额单位均为 USDm（$M，百万美元）。计算保留原始 \`amtUSDm\`，展示最多三位小数。
- 修改后新主样本同时满足：\`mkt ∈ {CN, US, CN/US}\`、\`round.trim() !== 'IPO'\`、\`amtUSDm >= 10\`。
- 新主样本内，\`amt.trim() === '未披露'\` 的记录保留笔数、金额按 0 计；其他记录仍按原 \`amtUSDm\` 计入。
- 排除记录按“其他市场 → 实际 IPO → 小额”分派，三项互斥；\`Pre-IPO\`、\`Pre-IPO递表\` 不等于实际 IPO。

## 2. 修改前 / 修改后总对照

| 口径 | 笔数 | 金额（$M） | 金额有值笔数 | 未披露笔数 | 未披露计入金额（$M） |
|---|---:|---:|---:|---:|---:|
| **修改前：原始保留记录直接汇总** | **${deals.length}** | **${fmt(rawAmount)}** | **${deals.filter((deal) => deal.amtUSDm > 0).length}** | **${undisclosedPositive.length}** | **${fmt(sumAmount(undisclosedPositive))}** |
| 中间口径：筛成新主样本，未披露仍按原值计入 | ${mainSample.length} | ${fmt(mainBeforeAmount)} | ${mainSample.filter((deal) => deal.amtUSDm > 0).length} | ${mainUndisclosed.length} | ${fmt(avoidedAmount)} |
| **修改后：新主样本，未披露金额按 0** | **${mainSample.length}** | **${fmt(mainAfterAmount)}** | **${mainOtherAmounts.length}** | **${mainUndisclosed.length}** | **0** |

### 排除记录（互斥口径）

| 排除原因 | 笔数 | 原 amtUSDm 合计（$M） | 判定 |
|---|---:|---:|---|
| 小额 | ${excludedSmall.length} | ${fmt(sumAmount(excludedSmall))} | 目标市场、非实际 IPO，且 \`amtUSDm < 10\` |
| 实际 IPO | ${excludedIPO.length} | ${fmt(sumAmount(excludedIPO))} | 目标市场，且 \`round.trim() === 'IPO'\` |
| 其他市场 | ${excludedOtherMarket.length} | ${fmt(sumAmount(excludedOtherMarket))} | \`mkt\` 不属于 CN / US / CN/US |
| **合计排除** | **${excludedOtherMarket.length + excludedIPO.length + excludedSmall.length}** | **${fmt(excludedAmount)}** | ${deals.length} − ${excludedOtherMarket.length + excludedIPO.length + excludedSmall.length} = **${mainSample.length} 笔主样本** |

### 金额桥接与未披露影响

- 原始金额 ${usd(rawAmount)} − 排除金额 ${usd(excludedAmount)} = 新主样本修正前 ${usd(mainBeforeAmount)}。
- 新主样本修正前 ${usd(mainBeforeAmount)} − 未披露避免计入 ${usd(avoidedAmount)} = **修改后 ${usd(mainAfterAmount)}**。
- 主样本内未披露共 **${mainUndisclosed.length} 笔**，避免计入 **${usd(avoidedAmount)}**，金额有值笔数因此为 **${mainOtherAmounts.length}/${mainSample.length}**。
- 全库“未披露但 amtUSDm>0”原为 **${undisclosedPositive.length} 笔 / ${usd(sumAmount(undisclosedPositive))}**；其中 ${undisclosedPositive.length - mainUndisclosed.length} 笔、${usd(sumAmount(undisclosedPositive) - avoidedAmount)} 同时属于小额并已退出主样本，不能再从主样本重复扣减。
- 修改前到修改后金额净减少 ${usd(rawAmount - mainAfterAmount)} = 排除金额 ${usd(excludedAmount)} + 主样本未披露避免计入 ${usd(avoidedAmount)}。

## 3. 原始数据异常盘点

异常类别可能重叠，**不同行数量不可直接相加**。

| 审计项 | 结果 | 说明 |
|---|---:|---|
| 原始保留记录 | ${deals.length} | 全部 \`d*.json\` 原始记录 |
| 空 \`inv\` | ${emptyInv.length}（${pct(emptyInv.length, deals.length)}） | \`Array.isArray(inv) && inv.length === 0\` |
| \`amt=未披露\` 但 \`amtUSDm>0\` | ${undisclosedPositive.length}，合计 ${usd(sumAmount(undisclosedPositive))} | 全库口径；主样本内为 ${mainUndisclosed.length} 笔 / ${usd(avoidedAmount)} |
| 小于 $10M | ${small.length} | 全库原始条件计数；互斥排除表也是 ${excludedSmall.length} 笔 |
| 实际 IPO | ${actualIPO.length} | 严格使用 \`round.trim() === 'IPO'\` |
| 非 CN / US / CN/US | ${otherMarket.length} | ${[...new Set(otherMarket.map((deal) => deal.mkt))].sort().join(' / ')} |
| 轮次含“未披露 / 未标轮次 / 未知” | ${unknownRound.length} | 疑似未知文字规则，需逐条复核；含明确轮次与括注冲突时也列出 |
| 轮次含“新一轮 / 新增融资” | ${newRound.length} | 排除“最新一轮”的文字误命中；含明确 A/B 轮时也仍在此原始文字清单 |
| 轮次严格等于“创立融资” | ${foundingRound.length} | 精确匹配 |
| 上述三类轮次合并去重 | ${roundReview.length} | ${unknownRound.length} + ${newRound.length} + ${foundingRound.length} − ${unknownAndNew.length} 个“未知∩新一轮”重叠 |
| 英文 Seed 开头 | ${englishSeed.length} | \`/^Seed\\b/\`；不含 Pre-seed 或中文“种子轮（Seed）” |

## 4. 异常 id 清单

### 4.1 空 inv（${emptyInv.length} 笔）

${idLines(emptyInv)}

### 4.2 amt 未披露但 amtUSDm>0（${undisclosedPositive.length} 笔 / ${usd(sumAmount(undisclosedPositive))}）

| id | 公司 | 市场 | 轮次 | amt | amtUSDm | 新主样本处理 |
|---:|---|---|---|---|---:|---|
${detailRows(undisclosedPositive, (deal) => mainSample.includes(deal) ? '保留笔数，金额归零' : '因小额排除')}

主样本内 ${mainUndisclosed.length} 笔 id：${mainUndisclosed.map((deal) => deal.id).join(', ')}；避免计入 ${usd(avoidedAmount)}。

### 4.3 小于 $10M（${small.length} 笔）

${idLines(small)}

| id | 公司 | 市场 | 轮次 | amt | amtUSDm | 新主样本处理 |
|---:|---|---|---|---|---:|---|
${detailRows(small, () => '排除')}

### 4.4 实际 IPO（${actualIPO.length} 笔）

${idLines(actualIPO)}

| id | 公司 | 市场 | 轮次 | amt | amtUSDm | 新主样本处理 |
|---:|---|---|---|---|---:|---|
${detailRows(actualIPO, () => '排除')}

### 4.5 非 CN / US / CN-US（${otherMarket.length} 笔）

${idLines(otherMarket)}

| id | 公司 | 市场 | 轮次 | amt | amtUSDm | 新主样本处理 |
|---:|---|---|---|---|---:|---|
${detailRows(otherMarket, () => '排除')}

### 4.6 疑似未知轮次文字（${unknownRound.length} 笔）

规则：\`round.trim()\` 含“未披露”“未标轮次”或“未知”。这是指定文字审计，不等同于全部非标准轮次。

${idLines(unknownRound)}

### 4.7 新一轮 / 新增融资文字（${newRound.length} 笔）

规则：含“新一轮”或“新增融资”，但排除“最新一轮”误命中。该清单保留原始文字命中的记录，不主张把已有明确 A/B 轮括注的记录一律归为 UNKNOWN。

${idLines(newRound)}

未知文字与新一轮文字重叠 ${unknownAndNew.length} 笔：${unknownAndNew.map((deal) => deal.id).join(', ')}。

### 4.8 创立融资（${foundingRound.length} 笔）

${idLines(foundingRound)}

| id | 公司 | 市场 | 轮次 | amt | amtUSDm | 备注 |
|---:|---|---|---|---|---:|---|
${detailRows(foundingRound, () => '轮次需显式归类，不能默认 A 轮')}

### 4.9 英文 Seed 开头（${englishSeed.length} 笔）

${idLines(englishSeed)}

| id | 公司 | 市场 | 轮次 | amt | amtUSDm | 备注 |
|---:|---|---|---|---|---:|---|
${detailRows(englishSeed, () => '应按 Seed / 多轮原始语义处理，不能归入 D+')}

## 5. 复核结论

1. 原始保留记录仍为 **${deals.length} 笔**；本审计没有修改任何原始 JSON。
2. 新规则得到 **${mainSample.length} 笔主样本、${usd(mainAfterAmount)}、金额有值 ${mainOtherAmounts.length} 笔**；排除 **小额 ${excludedSmall.length} / 实际 IPO ${excludedIPO.length} / 其他市场 ${excludedOtherMarket.length}**。
3. 主样本保留 **${mainUndisclosed.length} 笔未披露记录**但金额归零，避免计入 **${usd(avoidedAmount)}**；其他金额照常。
4. 原始质量清单保留空投资方、异常金额、小额、IPO、其他市场及轮次异常 id，供后续修数或显式映射使用，而不是在本脚本中静默改写。
`;

writeFileSync(REPORT_PATH, report, 'utf8');

console.log(`审计完成：原始 ${deals.length} 笔；主样本 ${mainSample.length} 笔；修改后 ${usd(mainAfterAmount)}。`);
console.log(`排除：小额 ${excludedSmall.length} / 实际 IPO ${excludedIPO.length} / 其他市场 ${excludedOtherMarket.length}。`);
console.log(`主样本未披露 ${mainUndisclosed.length} 笔，避免计入 ${usd(avoidedAmount)}。`);
console.log(`报告已重写：${path.relative(APP_ROOT, REPORT_PATH)}`);
