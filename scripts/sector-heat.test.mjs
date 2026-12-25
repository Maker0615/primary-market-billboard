import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { loadAnalyticsContext } from './check-analytics.mjs';

const context = await loadAnalyticsContext();
after(async () => context.close());

const {
  themeHeatForWeek,
  transactionThemeHeat,
  transactionWeekGlance,
  weekThemeHeat,
} = context.stats;

let nextId = 970000;
function makeDeal(overrides = {}) {
  return {
    id: nextId++,
    co: '热门板块示例',
    mkt: 'US',
    date: '2026-12-22',
    round: 'A轮',
    theme: '生物科技',
    amt: '$20M',
    amtUSDm: 20,
    inv: [],
    investors: '',
    progress: '已公告',
    links: [{ label: '公告', url: 'https://example.com/sector-heat' }],
    ...overrides,
  };
}

function addDays(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// 与生产 API 一样从全局融资主样本取得锚点，但测试事件仍完全隔离。
const { weekStart, weekEnd } = transactionWeekGlance([], 'all');
const currentDate = addDays(weekStart, 1);
const previousDate = addDays(weekStart, -2);
const current = (overrides = {}) => makeDeal({ date: currentDate, ...overrides });
const previous = (overrides = {}) => makeDeal({ date: previousDate, ...overrides });

const onlyBlock = (rows, eventType = 'all') => {
  const heat = transactionThemeHeat(rows, eventType);
  assert.equal(heat.length, 1);
  return heat[0];
};

test('IPO 递表且金额为零仍按一笔进入主题与子方向，正式募资额保持零', () => {
  const filed = current({
    co: '零金额递表', round: 'IPO', eventType: 'ipo', status: 'filed',
    amt: '未披露', amtUSDm: 0, theme: 'AI4S', dir: '虚拟细胞',
  });
  const block = onlyBlock([filed], 'ipo');
  assert.equal(block.key, 'AI4S');
  assert.equal(block.weight, 1);
  assert.equal(block.count, 1);
  assert.equal(block.byType.ipo.count, 1);
  assert.equal(block.byType.ipo.usdM, 0);
  assert.equal(block.byType.financing.count, 0);
  assert.equal(block.byType.ma.count, 0);
  assert.deepEqual(block.children.map((row) => [row.key, row.weight, row.byType.ipo.usdM]), [
    ['虚拟细胞', 1, 0],
  ]);
});

test('MA 未披露且确定付款为零仍按一笔出现', () => {
  const undisclosed = current({
    co: '未披露选择权交易', round: '选择权许可', eventType: 'ma', eventSubtype: 'option_license',
    status: 'announced', amt: '未披露', amtUSDm: 0, milestoneUSDm: 300, potentialTotalUSDm: 300,
  });
  const block = onlyBlock([undisclosed], 'ma');
  assert.equal(block.weight, 1);
  assert.equal(block.count, 1);
  assert.equal(block.byType.ma.count, 1);
  assert.equal(block.byType.ma.companyUsdM, 0);
  assert.equal(block.byType.ma.assetUsdM, 0);
});

test('all 的热力权重等于融资、IPO、MA 三类笔数合计，金额仍按类型保存', () => {
  const financing = current({ co: '本周融资', amtUSDm: 20 });
  const ipo = current({
    co: '本周递表', round: 'IPO', eventType: 'ipo', status: 'filed', amt: '未披露', amtUSDm: 0,
  });
  const ma = current({
    co: '本周公司收购', round: '公司收购', eventType: 'ma', eventSubtype: 'company_acquisition',
    status: 'announced', amt: '$8M', amtUSDm: 8, considerationUSDm: 8,
  });
  const block = onlyBlock([financing, ipo, ma]);
  assert.equal(block.weight, 3);
  assert.equal(block.count, 3);
  assert.equal(block.byType.financing.count, 1);
  assert.equal(block.byType.ipo.count, 1);
  assert.equal(block.byType.ma.count, 1);
  assert.equal(block.byType.financing.usdM, 20);
  assert.equal(block.byType.ipo.usdM, 0);
  assert.equal(block.byType.ma.companyUsdM, 8);
  assert.equal(block.byType.ma.assetUsdM, 0);
});

test('MA 公司对价与资产/BD 确定付款分开，且不混用潜在总额', () => {
  const company = current({
    co: '公司交易', round: '公司收购', eventType: 'ma', eventSubtype: 'company_acquisition',
    status: 'announced', amt: '$80M', amtUSDm: 80, considerationUSDm: 80, cashUSDm: 30, stockUSDm: 50,
  });
  const asset = current({
    co: '资产交易', round: '资产收购', eventType: 'ma', eventSubtype: 'asset_acquisition',
    status: 'completed', amt: '$500M', amtUSDm: 500,
    upfrontUSDm: 10, nearTermUSDm: 5, milestoneUSDm: 485, potentialTotalUSDm: 500,
  });
  const block = onlyBlock([company, asset], 'ma');
  assert.equal(block.count, 2);
  assert.equal(block.byType.ma.companyUsdM, 80);
  assert.equal(block.byType.ma.assetUsdM, 15);
  assert.equal(block.byType.ma.companyUsdM + block.byType.ma.assetUsdM, 95);
});

test('prevCount 与分型 prev 金额取 transactionWeekGlance 的上一自然周', () => {
  const ipo = current({
    co: '本周上市', round: 'IPO', eventType: 'ipo', status: 'listed', amt: '$25M', amtUSDm: 25,
  });
  const financing = previous({ co: '上周融资', amtUSDm: 20 });
  const block = onlyBlock([ipo, financing]);
  assert.equal(block.count, 1);
  assert.equal(block.prevCount, 1);
  assert.equal(block.changePct, 0);
  assert.equal(block.trend, 'flat');
  assert.equal(block.byType.ipo.count, 1);
  assert.equal(block.byType.ipo.usdM, 25);
  assert.equal(block.byType.financing.prevCount, 1);
  assert.equal(block.byType.financing.prevUsdM, 20);
});

test('融资旧热力 API 保持金额语义和统计主样本，新 API 不改 usdM 为笔数', () => {
  const financing = current({ co: '有效融资', amtUSDm: 20 });
  const small = current({ co: '小额融资', round: '种子轮', amt: '$5M', amtUSDm: 5 });
  const ipo = current({
    co: '大额递表', round: 'IPO', eventType: 'ipo', status: 'filed', amt: '$500M', amtUSDm: 500,
  });
  const rows = [financing, small, ipo];
  const legacy = weekThemeHeat(rows);
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].usdM, 20);
  assert.equal('weight' in legacy[0], false);
  assert.equal('count' in legacy[0], false);

  const directLegacy = themeHeatForWeek(rows, weekStart, weekEnd);
  assert.equal(directLegacy[0].usdM, 525, '直接旧 API 仍按传入行累计金额，不新增事件筛选');
  const block = onlyBlock(rows, 'financing');
  assert.equal(block.weight, 1);
  assert.equal(block.count, 1);
  assert.equal(block.byType.financing.usdM, 20);
  assert.equal(block.byType.ipo.count, 0);
});

test('Physical AI 保留 RUA 子方向，等笔数主题按 THEME_KEYS 稳定排序', () => {
  const science = current({
    co: '科学智能 IPO', round: 'IPO', eventType: 'ipo', status: 'filed',
    amt: '未披露', amtUSDm: 0, theme: 'AI4S', dir: 'AI制药',
  });
  const physical = current({
    co: '机器人 MA', round: '公司收购', eventType: 'ma', eventSubtype: 'company_acquisition',
    status: 'announced', amt: '未披露', amtUSDm: 0, theme: 'Physical AI', dir: 'robot-use-agent',
  });
  const heat = transactionThemeHeat([physical, science], 'all');
  assert.deepEqual(heat.map((row) => row.key), ['AI4S', 'Physical AI']);
  assert.deepEqual(heat[0].children.map((row) => row.key), ['AI制药']);
  assert.deepEqual(heat[1].children.map((row) => [row.key, row.label, row.count]), [
    ['robot-use-agent', 'RUA', 1],
  ]);
});
