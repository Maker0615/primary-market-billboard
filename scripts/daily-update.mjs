// ─────────────────────────────────────────────────────────────────────────────
// 交易数据更新脚本（每天 08:31 北京时间触发；DEAL FLOW 与 ANALYTICS 每次同步，SUMMARY 仅周日更新）
// 流程：调用 Kimi API + 检索工具全网检索 → 严格 JSON 校验 → 规范轮次/公司名去重
//       → 更新 asOf → 写回 src/lib/deals/ → 重算并审计 ANALYTICS（CI 再验收，失败不提交）
// 环境变量：UPDATE_SUMMARY=false 时只更新交易数据，weekly-editions.json 逐字节保持不变；
//          即使设为 true，也只有北京时间周日实际运行时才允许撰稿，手动触发不能绕过。
// Secrets：MOONSHOT_API_KEY（必需；可填开放平台 key 或 Kimi Code key）
//          TAVILY_API_KEY（可选，配置后优先走 Tavily；未配置自动降级到免密新闻 RSS）
// Variables：MOONSHOT_BASE_URL / MOONSHOT_MODEL（可选覆盖，见下）
// ─────────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatSearchResults, searchKeylessNews } from './news-search.mjs';
import { auditAnalytics } from './check-analytics.mjs';
import {
  buildWeeklyFacts,
  buildWeeklyReportMessages,
  buildExchangeArticleMessages,
  buildFundingArticleMessages,
  validateWeeklyArticle,
  normalizeWeeklyArticle,
  composeWeeklyEdition,
  validateWeeklyEdition,
  upsertWeeklyEdition,
  WEEKLY_ARTICLE_KINDS,
  mondayOf,
  addDays,
} from './weekly-report.mjs';

// 数据层：每笔交易一个文件 src/lib/deals/d{id}.json + meta.json（asOf）
const DATA_DIR = 'src/lib/deals';
const INVESTOR_URLS_FILE = path.join(DATA_DIR, 'investor-urls.json');
// 一周三篇（交易观察/监管动态/资金流向）的往期归档：与交易数据同目录，随现有 workflow 的 git add src/lib/deals/ 一起提交。
const WEEKLY_EDITIONS_FILE = path.join(DATA_DIR, 'weekly-editions.json');
const UPDATE_SUMMARY = !['0', 'false', 'no'].includes(
  String(process.env.UPDATE_SUMMARY ?? 'true').trim().toLowerCase()
);
// 端点可通过仓库 Variables 覆盖：
//   MOONSHOT_BASE_URL（默认开放平台 https://api.moonshot.cn/v1；
//     若用 Kimi Code 订阅 key，设为 https://api.kimi.com/coding/v1，模型会被强制为 kimi-for-coding）
//   MOONSHOT_MODEL（默认 kimi-k2-0905-preview）
// 注意：Kimi Code key 的使用范围官方限定为编码工具，用于本脚本存在权益受限风险，请自行权衡；
//       且 coding 端点若不提供内置 $web_search，脚本会直接失败（宁可断更，不产出无源数据）。
const BASE_URL = process.env.MOONSHOT_BASE_URL || 'https://api.moonshot.cn/v1';
const API_URL = `${BASE_URL}/chat/completions`;
const MODEL = BASE_URL.includes('coding')
  ? 'kimi-for-coding'
  : (process.env.MOONSHOT_MODEL || 'kimi-k2-0905-preview');
// 联网检索：开放平台走内置 $web_search；coding 端点已停用该 builtin（2026-11-30 实测 400
// "builtin_function $web_search is no longer supported"），改由本脚本调外部检索
// 以 function calling 形式回灌，模型侧行为不变（仍然是「先检索、再产出 JSON」）。
// 外部检索优先 Tavily；运行时没有 TAVILY_API_KEY（例如旧云端工作流未注入）时，
// 自动改用必应新闻 RSS 与 Google News RSS 并行检索。两种方式都只返回真实新闻链接与公开摘要。
const USE_BUILTIN_SEARCH =
  !BASE_URL.includes('coding') && process.env.SEARCH_MODE !== 'external';
const TOOLS = USE_BUILTIN_SEARCH
  ? [{ type: 'builtin_function', function: { name: '$web_search' } }]
  : [
      {
        type: 'function',
        function: {
          name: 'web_search',
          description: '全网检索新闻与公告，返回若干网页的标题、URL 和正文摘要。',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: '检索查询串，中英文均可' },
              max_results: { type: 'integer', description: '返回条数 1-8，默认 6' },
            },
            required: ['query'],
          },
        },
      },
    ];
const ALLOWED_THEMES = ['AI4S', 'AI4AI', '具身智能', 'Physical AI', '生物科技', '大健康', '脑机接口'];
const SCIENCE_DIRS = ['AI制药', '虚拟细胞', '泛科学智能'];
const ROBOT_USE_AGENT_DIR = 'robot-use-agent';
const ALLOWED_MKT = ['CN', 'US', 'CN/US'];

// 外部检索凭据：与 moonshot-key.txt 同放仓库 .secrets/（不入仓）
const SECRETS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.secrets');
function readSecret(name) {
  try {
    return readFileSync(path.join(SECRETS_DIR, name), 'utf8').trim();
  } catch {
    return '';
  }
}
const TAVILY_KEY = process.env.TAVILY_API_KEY || readSecret('tavily-key.txt');

async function tavilySearch(query, n) {
  const resp = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TAVILY_KEY}` },
    body: JSON.stringify({
      api_key: TAVILY_KEY,
      query,
      max_results: n,
      search_depth: 'advanced',
      topic: 'news',
      days: 30,
    }),
  });
  if (!resp.ok) throw new Error(`Tavily ${resp.status}: ${await resp.text()}`);
  const data = await resp.json();
  const rows = (data.results ?? []).map(
    (r) => `- ${r.title ?? ''}\n  ${r.url ?? ''}\n  ${String(r.content ?? '').slice(0, 700)}`
  );
  return rows.length ? rows.join('\n') : '(无结果)';
}

async function externalSearch(query, maxResults) {
  const n = Math.min(Math.max(Number(maxResults) || 6, 1), 8);
  if (TAVILY_KEY) {
    try {
      return await tavilySearch(query, n);
    } catch (e) {
      console.warn(`  ! Tavily 检索失败（${e.message}），改用免密新闻 RSS`);
    }
  }
  const { provider, rows } = await searchKeylessNews(query, n);
  console.log(`  ↳ ${provider}: ${rows.length} 条`);
  return formatSearchResults(rows);
}

const todayCN = () =>
  new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });

function isSundayInShanghai(now = new Date()) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', weekday: 'short',
  }).format(now) === 'Sun';
}

function shouldWriteWeeklyArticles(requested, now = new Date()) {
  return Boolean(requested) && isSundayInShanghai(now);
}
function readLastAsOf() {
  try {
    const value = JSON.parse(readFileSync(path.join(DATA_DIR, 'meta.json'), 'utf8')).asOf;
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
  } catch {
    return '';
  }
}

// 正常每日任务从上次 asOf+1 天续扫，避免固定 7 天窗口在长期停更后留下缺口。
// 同一天补跑时仍重扫当天，不产生 from>to；显式 CAPTURE_FROM/TO 用于人工补扫。
function defaultCaptureFrom(asOf, captureTo) {
  if (!asOf) return addDays(captureTo, -6);
  const next = addDays(asOf, 1);
  return next > captureTo ? captureTo : next;
}

function nextDataAsOf(previousAsOf, captureTo) {
  return captureTo > previousAsOf ? captureTo : previousAsOf;
}

const CAPTURE_TO = process.env.CAPTURE_TO || todayCN();
const LAST_ASOF = readLastAsOf();
const CAPTURE_FROM = process.env.CAPTURE_FROM || defaultCaptureFrom(LAST_ASOF, CAPTURE_TO);
if (!/^\d{4}-\d{2}-\d{2}$/.test(CAPTURE_FROM) || !/^\d{4}-\d{2}-\d{2}$/.test(CAPTURE_TO)
  || CAPTURE_FROM > CAPTURE_TO || CAPTURE_TO > todayCN()) {
  throw new Error(`非法检索窗口: ${CAPTURE_FROM} 至 ${CAPTURE_TO}`);
}

function datesBetween(from, to) {
  const dates = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  return dates;
}

function queryMentionsDate(query, date) {
  const text = String(query).normalize('NFKC').toLowerCase().replace(/,/g, ' ');
  const [year, month, day] = date.split('-');
  const m = String(Number(month));
  const d = String(Number(day));
  if (text.includes(`${year}-${month}-${day}`) || text.includes(`${year}/${month}/${day}`)
    || text.includes(`${year}年${m}月${d}日`)) return true;
  const monthName = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }).toLowerCase();
  const shortMonth = monthName.slice(0, 3);
  return [monthName, shortMonth].some((name) =>
    new RegExp(`\\b${name}\\s+${d}\\s+${year}\\b`).test(text)
    || new RegExp(`\\b${d}\\s+${name}\\s+${year}\\b`).test(text));
}

function queryMarket(query) {
  const text = String(query).normalize('NFKC').toLowerCase();
  return {
    cn: /中国|国内|境内|人民币|创投|科创板|china|chinese|\bcn\b/i.test(text),
    us: /美国|美股|united states|american|\bu\.s\.a\.?\b|\bu\.s\.?\b|\busa?\b/i.test(text),
  };
}

/** 模型收尾前必须有逐日、分中美、带明确日期的真实工具调用，不能用“本周”笼统代替。 */
function assertDailyMarketCoverage(queries, from = CAPTURE_FROM, to = CAPTURE_TO) {
  const dates = datesBetween(from, to);
  const missing = [];
  for (const date of dates) {
    const daily = queries.filter((query) => queryMentionsDate(query, date));
    const cn = daily.some((query) => queryMarket(query).cn);
    const us = daily.some((query) => queryMarket(query).us);
    if (!cn || !us) missing.push(`${date} 缺${!cn && !us ? '中国与美国' : !cn ? '中国' : '美国'}检索`);
  }
  if (missing.length) throw new Error(`逐日中美检索覆盖不完整：${missing.join('；')}`);
  return { days: dates.length, queries: queries.length };
}

function readData() {
  const files = readdirSync(DATA_DIR).filter((f) => /^d\d+\.json$/.test(f));
  const deals = files.map((f) => JSON.parse(readFileSync(path.join(DATA_DIR, f), 'utf8')));
  const meta = JSON.parse(readFileSync(path.join(DATA_DIR, 'meta.json'), 'utf8'));
  return { deals, asOf: meta.asOf };
}

function writeDeal(deal) {
  writeFileSync(path.join(DATA_DIR, `d${deal.id}.json`), JSON.stringify(deal) + '\n');
}

function writeMeta(asOf) {
  writeFileSync(path.join(DATA_DIR, 'meta.json'), JSON.stringify({ asOf }) + '\n');
}

const SYSTEM_PROMPT = `你是一级市场融资交易的数据采集员。今天是 ${todayCN()}。

任务：全网检索 ${CAPTURE_FROM} 至 ${CAPTURE_TO}（含首尾）美国、中国新披露的融资交易，并复核既有样本的重大进展（新轮次、IPO、并购、临床里程碑）。
newDeals 的 date 必须落在上述窗口内；窗口外的旧闻即使库中缺失，也不得混入本次新增。

检索方式（硬性要求）：必须调用 web_search 工具发起检索，按细分主题分多次检索（如「AI4S 融资 2026年11月」「AI制药 融资 本周」「脑机接口 融资 2026」「生物科技 融资 公告」等），不得凭记忆或训练数据编造交易。每条交易必须来自检索结果里的真实链接。
- **逐日中美双覆盖（硬性要求）**：窗口内每一天都必须分别发起至少一次中国检索和一次美国检索，即每天至少 2 次独立 web_search。中国查询用中文并以「中国」开头、带「YYYY年M月D日」（如「中国 2026年12月22日 融资 AI 生物医药 机器人」），同时覆盖当日「创投日报」「科创板日报/财联社创投通」；美国查询用英文并明确包含「US」或「United States」与完整英文日期（如「US December 22 2026 funding Series biotech AI robotics」），覆盖公司/投资方公告与英文媒体。不得用一条全球查询、本周/近日等模糊日期或只搜单一国家来冒充双市场覆盖。周末或节假日没有合格交易可以留空，但必须完成两地检索确认。
- **收尾覆盖自查**：输出前按「每一天 × 中国/美国」逐格核对实际检索调用和结果中的合格交易；程序会检查工具查询中的明确日期与市场词，缺任一格即中止。再删除窗口外、金额不达标、赛道不符、未正式完成（仅在洽谈）或无法核验的项目。最终 JSON 只保留规定字段，不输出这份自查清单。

收录范围（全部条件必须满足）：
- 题材仅限（七个一级赛道）：
  · AI4S（AI for Science，含细分方向 dir：AI制药 / 虚拟细胞 / 泛科学智能）
  · AI4AI（服务 AI 产业的 Agent 平台/基础设施软件/AI 软件；不含电子、半导体、芯片/封装、存储硬件、能源/储能企业，也不含以机器人本体、灵巧手或具身大模型为核心的硬件与具身智能公司）
  · 具身智能（机器人本体、人形机器人、灵巧手/执行器、VLA 与具身基座模型、让 AI 在开放物理世界移动与操作的公司；无论是否医疗场景，都单独归入本赛道，不再并入 AI4AI 或 Physical AI）
  · Physical AI（健康/医疗场景的 AI 应用，如临床文书/影像 AI/患者助理/健管护理 AI/AI 原生健康险企；其下新增细分赛道 robot-use-agent：以通用基础模型/智能体通过工具接口与闭环反馈操作真实机器人完成任务，此类交易必须带 dir:"${ROBOT_USE_AGENT_DIR}"）
  · 生物科技、大健康（非 AI 核心的医疗服务与器械）、脑机接口
  不收通用 C 端应用，不收港股（HK）市场，不收 2025 年之前的交易
- **产业排除（2026-12-24 老板令，严格执行）**：电子、半导体、芯片/封装/光互连、存储硬件、能源/储能相关的企业一律不收，且绝不归 AI4AI；即使产品用于 AI、HPC、智算中心、数据中心或超节点，也不因下游用途改变其制造/硬件属性而纳入。医疗器械（如眼科设备、片上超声）按产品本质归大健康，不因含芯片而排除。
- AI4S 交易必须给出 dir 字段标明细分方向；AI制药已并入 AI4S，不再作为独立题材。robot-use-agent 是 Physical AI 的细分方向，输出 theme:"Physical AI"、dir:"${ROBOT_USE_AGENT_DIR}"；其余 Physical AI 不带 dir 或保持空
- 轮次：种子轮、天使轮、Pre-A、A 轮（含 A+/extension）、B 轮、C 轮、创立融资，以及 **D 轮及以后**（D/E/F/G…、D+/D1/D3、Series D+、extension、Pre-IPO 等未上市后期轮次）；**不收录** 上市 IPO/定增、纯债权融资。D 轮及以后与早期轮次适用同样的金额门槛、来源、历史融资与投资机构要求。
- **历史融资（强制执行，老板 2026-12-20 令）**：每笔新增交易都必须同时检索并补齐本轮之前所有公开披露的融资轮次，写入 hist（时间从早到晚，每条含 date/round/amt/investors/url；本轮不写入自己的 hist，历史轮次不受上面新交易轮次限制）。只要查到历史融资就必须补齐，不能只录本轮；查证确无公开历史融资的写 hist: []。不得编造无来源的轮次。
- **历史轮次估值（强制执行，老板 2026-12-20 令）**：有公开披露估值时写 val；该轮估值未披露但融资金额已披露时，必须同时把折算金额写入 amtUSDm（美元直接取百万，人民币按 /7.2 换算，模糊金额按库内既有口径取近似值），前端统一按 amtUSDm × 10 展示「≈」推算投后。该轮融资额本身未披露（或只有无法归属到单轮的累计金额）时，amt 写「未披露」并省略 amtUSDm，不得用累计融资额冒充单轮金额，也不得编造金额。
- **活跃投资机构（每次同步，老板 2026-12-20 令）**：每笔新增交易必须把本轮公开披露的所有机构投资方逐名写入 inv（领投、跟投、参投均列出，只写机构规范名称，不写个人或描述；同一机构沿用统一名称，如 a16z、GV、General Catalyst）。确实未披露才可 inv: []，并在 investors 说明；不得漏填或只写领投。活跃机构榜由全部交易的 inv 实时聚合。对 newDeals 的 inv 中官网可核实的机构，在顶层 investorLinks 填 name（与 inv 完全一致）+ url（仅机构官网首页，不是新闻、数据库或社交链接）；查不到或没有官网就省略，系统会自行去重。
- 金额门槛：单笔 ≥ $1,000 万美元（≈ ¥7,000 万）
- 每笔必须有可验证的公开报道/公告链接（中文交易优先 36氪/腾讯/新浪/网易/亿欧/微信公众号原文 mp.weixin.qq.com；海外交易用英文原始源；财新标注付费墙）
- 信源渠道：网页公开报道、微信公众号（elsewhere别处发生、DeepTech深科技、BioTender 观测日志、清科研究、36氪/投中/动脉网/医药魔方等，经搜狗微信检索）、IT桔子创投日报、科创板日报/财联社创投通、中国基金报、证券时报、Y Combinator 各批次名录、YZi Labs、Fierce Biotech 融资追踪、BioBucks、PR Newswire、Business Wire、公司官方博客、SEC Form D、FinSMEs、PitchBook 档案、WSGR AI医疗交易周报
- **周报对账（每次收尾前必做）**：至少检索一次「清科研究 PEDATA 周报 国内一级市场 投资」或当周等效标题，读取公开正文的融资金额 TOP 企业，逐家与本站已有公司及本轮 newDeals 对账。仅补符合现有七赛道、市场、日期与金额门槛而库中缺失的交易，并回到公司/投资方公告或权威媒体核验；轮次“未披露”不得凭冲突标签猜测。并购、IPO、定增、纯债权、七赛道之外项目不得混入。交易日期按实际事件/公告日填写。
- 宁缺毋滥：找不到可靠链接的交易一律不收

输出：仅输出一个 JSON 对象，不要任何额外文字：
{
  "newDeals": [
    {
      "co": "公司名", "mkt": "CN|US|CN/US", "date": "YYYY-MM-DD", "round": "轮次",
      "theme": "七大题材之一：AI4S|AI4AI|具身智能|Physical AI|生物科技|大健康|脑机接口",
      "dir": "AI4S 必填：AI制药|虚拟细胞|泛科学智能；Physical AI 的 robot-use-agent 细分填 robot-use-agent；其余省略",
      "amt": "披露口径金额（如 ¥3.3亿 / $4,000万）",
      "amtUSDm": 折算美元百万数字, "val": "本轮估值（公开口径，无则省略此字段）",
      "inv": ["机构名"], "investors": "机构描述", "progress": "项目方发展情况一句话",
      "links": [{ "label": "来源名+日期", "url": "https://..." }],
      "hist": [{ "date": "YYYY-MM", "round": "历史轮次", "amt": "金额（或未披露）", "amtUSDm": "有披露融资额时必填，美元百万数字", "val": "有公开披露估值才写", "investors": "主要投资方", "url": "该轮来源链接" }]
    }
  ],
  "investorLinks": [{ "name": "与 inv 完全一致的机构名", "url": "https://机构官网" }],
  "progressUpdates": [{ "co": "既有公司名", "progress": "更新后的进展全文" }],
  "corrections": [{ "co": "既有公司名", "field": "字段名", "value": "修正值", "reason": "依据" }]
}
发现既有交易 inv 漏填或错填时，可在 corrections 中用 field="inv"、value=["机构名"] 修正。新增交易必须同时带 hist 与 inv；没有新内容时 newDeals 为空数组。`;

async function callKimi(apiKey) {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: '开始检索并输出 JSON。' },
  ];
  const searchQueries = [];
  const minimumSearches = datesBetween(CAPTURE_FROM, CAPTURE_TO).length * 2;
  const MAX_TURNS = Math.max(36, minimumSearches + 20);
  const FORCE_FINAL_TURN = MAX_TURNS - 2; // 倒数第 2 轮起关闭工具，强制基于已有检索结果输出 JSON
  for (let i = 0; i < MAX_TURNS; i++) {
    const forceFinal = i >= FORCE_FINAL_TURN;
    if (i === FORCE_FINAL_TURN) {
      messages.push({
        role: 'user',
        content: '检索收尾：请立即基于已收集到的公开链接整理并输出最终 JSON，不要继续检索；没有可靠来源的宁可不收，无新增则返回空数组。',
      });
    }
    const resp = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODEL,
        messages,
        ...(forceFinal ? {} : { tools: TOOLS }),
      }),
    });
    if (!resp.ok) throw new Error(`Kimi API ${resp.status}: ${await resp.text()}`);
    const data = await resp.json();
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new Error('empty response');
    messages.push(msg);
    const calls = msg.tool_calls ?? [];
    if (!calls.length) {
      const content = msg.content ?? '';
      // 第一轮就无工具调用 = 端点未提供联网检索，拒绝继续（宁可断更，不产出无源数据）
      if (i === 0) {
        const toolName = USE_BUILTIN_SEARCH ? '$web_search' : 'web_search';
        throw new Error(`模型未发起联网检索（${toolName}），中止本次更新`);
      }
      const coverage = assertDailyMarketCoverage(searchQueries);
      console.log(`✓ 逐日中美检索覆盖：${coverage.days} 天 × 中国/美国，共 ${coverage.queries} 次带日期查询`);
      return content;
    }
    if (forceFinal) {
      throw new Error('模型在强制收尾阶段仍请求工具调用，中止本次更新');
    }
    // builtin $web_search 由平台执行，回显 arguments 即可；
    // function 形式的 web_search 由本脚本调外部检索，把结果作为 tool 消息回灌。
    for (const c of calls) {
      const name = c.function?.name ?? '';
      try {
        const args = JSON.parse(c.function?.arguments || '{}');
        const values = Array.isArray(args.queries) ? args.queries : [args.query];
        for (const value of values) if (typeof value === 'string' && value.trim()) searchQueries.push(value.trim());
      } catch { /* 非 JSON 参数不能作为覆盖证明 */ }
      let content;
      if (name === 'web_search') {
        let args = {};
        try {
          args = JSON.parse(c.function.arguments || '{}');
        } catch {
          args = {};
        }
        console.log(`  ↳ web_search: ${args.query ?? '(空查询)'}`);
        content = await externalSearch(args.query, args.max_results);
      } else {
        content = c.function?.arguments || '{}';
      }
      messages.push({
        role: 'tool',
        tool_call_id: c.id,
        name,
        content,
      });
    }
  }
  throw new Error('tool loop exceeded');
}

function extractJson(text) {
  const cleaned = text.replace(/```(?:json)?/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end < 0) throw new Error('no json object found');
  return JSON.parse(cleaned.slice(start, end + 1));
}

function validUrl(u) {
  return typeof u === 'string' && /^https?:\/\//.test(u) && u.length < 500;
}

function validHistEntry(h) {
  if (!h || typeof h !== 'object') return false;
  if (typeof h.date !== 'string' || !/^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(h.date)) return false;
  if (typeof h.round !== 'string' || !h.round.trim()) return false;
  if (typeof h.amt !== 'string' || !h.amt.trim()) return false;
  if (typeof h.investors !== 'string' || !h.investors.trim()) return false;
  if (!validUrl(h.url)) return false;
  if (h.amtUSDm !== undefined && (typeof h.amtUSDm !== 'number' || !(h.amtUSDm > 0))) return false;
  if (h.val !== undefined && typeof h.val !== 'string') return false;
  const amountUndisclosed = /^未(?:披露|公开|公布|透露|知|详)/.test(h.amt.trim());
  if (!h.val && !(h.amtUSDm > 0) && !amountUndisclosed) return false;
  return true;
}

function readInvestorUrlExtras() {
  try {
    const parsed = JSON.parse(readFileSync(INVESTOR_URLS_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function cleanInvestorLinks(items, names) {
  const wanted = new Set(names);
  const accepted = new Map();
  if (!Array.isArray(items)) return accepted;
  for (const item of items) {
    if (!item || typeof item.name !== 'string' || typeof item.url !== 'string') continue;
    const name = item.name.trim();
    const url = item.url.trim();
    if (!wanted.has(name) || !validUrl(url)) continue;
    accepted.set(name, url);
  }
  return accepted;
}

// 模型常把同一个轮次写成「C轮 / C 轮」、「A轮 / A-2 轮（Series A-2）」。
// 仅用原始字符串查重会漏掉这些同一笔融资的变体，因此落库前统一成规范轮次。
function normalizeRound(value) {
  if (typeof value !== 'string') return null;
  const compact = value.normalize('NFKC').replace(/\s+/g, '');
  const base = compact.replace(/\([^)]*\)/g, '');
  if (/^(?:种子轮|种子|pre-?seed|seed)$/i.test(base)) return '种子轮';
  if (/^(?:天使轮|天使\+轮|angel)$/i.test(base)) return '天使轮';
  if (/^(?:创立融资|创立轮)$/.test(base)) return '创立融资';
  if (/^pre-?a\+?轮?$/i.test(base)) return 'Pre-A轮';
  if (/^a(?:轮|\+轮|\+|\d+轮|-\d+轮)?(?:追加|系列)?$/i.test(base) || /^seriesa(?:-\d+)?$/i.test(base))
    return 'A轮';
  if (/^b(?:轮|\+轮|\+|\d+轮|-\d+轮)?(?:追加|系列)?$/i.test(base) || /^seriesb(?:-\d+)?$/i.test(base))
    return 'B轮';
  if (/^c(?:轮|\+轮|\+|\d+轮|-\d+轮)?(?:追加|系列)?$/i.test(base) || /^seriesc(?:-\d+)?$/i.test(base))
    return 'C轮';
  // D 轮及以后：统一为中文「X轮 / X+轮 / D3轮」等，不再保留与之重复的 Series 英文。
  const late = base.replace(/^series/i, '').match(/^([d-z])(?:轮|[-+]?(\d+)|(\+{1,3}))?(?:轮)?(?:追加|系列|扩展|extension)?$/i);
  if (late) {
    const letter = late[1].toUpperCase();
    const num = late[2] ?? '';
    const plus = late[3] ? '+'.repeat(Math.min(late[3].length, 3)) : '';
    return `${letter}${num}${plus}轮`;
  }
  if (/^pre-?ipo(?:轮|递表)?$/i.test(base)) return /递表/.test(base) ? 'Pre-IPO递表' : 'Pre-IPO轮';
  return null;
}

// 公司名里的中英文括注、空格、标点不参与查重：
// 「生鹜医药（Biowings Therapeutics）」与「生鹜医药」应视为同一主体。
function companyKeys(value) {
  if (typeof value !== 'string') return [];
  const normalized = value.normalize('NFKC').toLowerCase();
  const pieces = new Set([normalized, normalized.replace(/\([^)]*\)/g, '')]);
  for (const m of normalized.matchAll(/\(([^)]+)\)/g)) pieces.add(m[1]);
  return [...new Set(
    [...pieces].map((s) => s.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean)
  )];
}

const DUPLICATE_WINDOW_MS = 45 * 24 * 60 * 60 * 1000;
const CROSS_ROUND_CORROBORATED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function canonicalSourceUrls(deal) {
  return new Set((deal.links ?? [])
    .map((link) => {
      if (!validUrl(link?.url)) return '';
      try {
        const url = new URL(link.url);
        url.hash = '';
        url.search = '';
        return url.toString().replace(/\/$/, '').toLowerCase();
      } catch {
        return '';
      }
    })
    .filter(Boolean));
}

function investorKeys(deal) {
  return new Set((deal.inv ?? [])
    .map((name) => String(name).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean));
}

function hasIntersection(left, right) {
  return [...left].some((value) => right.has(value));
}

// 将 $20.6B、$206亿、¥48亿等估值统一成百万美元，避免仅靠字符串比较漏掉同值变体。
function valuationUSDm(value) {
  if (typeof value !== 'string') return null;
  const text = value.normalize('NFKC').toUpperCase().replace(/[，,\s]/g, '');
  const match = text.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const number = Number(match[1]);
  if (!(number > 0)) return null;
  let multiplier = 1;
  if (text.includes('亿')) multiplier = 100;
  else if (text.includes('万')) multiplier = 0.01;
  else if (/B(?![A-Z])/.test(text)) multiplier = 1000;
  else if (/K(?![A-Z])/.test(text)) multiplier = 0.001;
  const isCNY = /[¥￥]|RMB|CNY/.test(text);
  const isUSD = /\$|USD/.test(text);
  if (!isCNY && !isUSD) return null;
  return number * multiplier / (isCNY ? 7.2 : 1);
}

function amountsMatch(left, right) {
  if (!(left?.amtUSDm > 0) || !(right?.amtUSDm > 0)) return false;
  const scale = Math.max(left.amtUSDm, right.amtUSDm);
  return Math.abs(left.amtUSDm - right.amtUSDm) / scale <= 0.02;
}

function valuationsMatch(left, right) {
  const a = valuationUSDm(left?.val);
  const b = valuationUSDm(right?.val);
  if (!(a > 0) || !(b > 0)) return false;
  return Math.abs(a - b) / Math.max(a, b) <= 0.02;
}

// 历史数据里仍有“战略融资”等旧标签；新增校验仍只接受标准轮次，
// 但全库查重必须能检查这些旧标签，不能直接跳过。
function duplicateRoundKey(value) {
  return normalizeRound(value)
    || String(value ?? '').normalize('NFKC').toLowerCase()
      .replace(/\+/g, 'plus')
      .replace(/[^\p{L}\p{N}]/gu, '');
}

function roundEventKeys(value) {
  const text = String(value ?? '').normalize('NFKC').toLowerCase().replace(/series/g, '');
  return new Set([...text.matchAll(/(?:pre-)?[a-z](?:\d+)?\+{0,3}/gi)].map((m) => m[0]));
}

function sameRoundEvent(left, right) {
  const a = roundEventKeys(left);
  const b = roundEventKeys(right);
  return a.size > 0 && a.size === b.size && [...a].every((key) => b.has(key));
}

function findDuplicateDeal(existingDeals, candidate) {
  const candidateRound = duplicateRoundKey(candidate.round);
  const candidateKeys = new Set(companyKeys(candidate.co));
  const candidateDay = Date.parse(`${candidate.date}T00:00:00Z`);
  if (!candidateRound || !candidateKeys.size || !Number.isFinite(candidateDay)) return null;

  for (const existing of existingDeals) {
    if (!companyKeys(existing.co).some((key) => candidateKeys.has(key))) continue;
    const existingDay = Date.parse(`${existing.date}T00:00:00Z`);
    if (!Number.isFinite(existingDay)) continue;
    const dayDistance = Math.abs(existingDay - candidateDay);
    const sameDay = existingDay === candidateDay;
    const sameRound = duplicateRoundKey(existing.round) === candidateRound;

    if (sameRound && dayDistance <= DUPLICATE_WINDOW_MS) {
      return { existing, reason: '同公司、同轮次近 45 天' };
    }

    const sameAmount = amountsMatch(existing, candidate);
    if (!sameAmount) continue;
    const sharedSource = hasIntersection(canonicalSourceUrls(existing), canonicalSourceUrls(candidate));
    const sameValuation = valuationsMatch(existing, candidate);
    const sharedInvestor = hasIntersection(investorKeys(existing), investorKeys(candidate));
    const hasCorroboration = sharedSource || sameValuation || sharedInvestor;

    // 同月同日 + 同金额 + 同轮次组合，并有独立证据时，不受 45 天限制；
    // 专门拦截转载把同一旧闻错置到另一年而绕过时间窗口的情况。
    if (existing.date.slice(5) === candidate.date.slice(5)
      && (sameRound || sameRoundEvent(existing.round, candidate.round)) && hasCorroboration) {
      return { existing, reason: '同公司、同月同日、同金额、同轮次组合，并有来源/估值/投资方证据（日期年份可能错置）' };
    }

    // 同一天 + 同金额还需一个独立证据，防止把同日发生的不同轮次误合并。
    if (sameDay && hasCorroboration) {
      const evidence = [sharedSource && '相同来源', sameValuation && '相同估值', sharedInvestor && '共同投资方']
        .filter(Boolean).join('、');
      return { existing, reason: `同公司、同日、同金额，且${evidence}（轮次标签可能冲突）` };
    }
    if (!sameRound && dayDistance <= DUPLICATE_WINDOW_MS && sharedSource) {
      return { existing, reason: '同公司、同金额、相同来源（轮次标签冲突）' };
    }
    if (!sameRound && dayDistance <= CROSS_ROUND_CORROBORATED_WINDOW_MS && sameValuation && sharedInvestor) {
      return { existing, reason: '同公司、同金额、同估值、共同投资方且披露日期相近（轮次标签冲突）' };
    }
  }
  return null;
}

function isDuplicateDeal(existingDeals, candidate) {
  return findDuplicateDeal(existingDeals, candidate) !== null;
}

function collectDuplicateDeals(deals) {
  const ordered = [...deals].sort((a, b) => a.id - b.id);
  const duplicates = [];
  for (let i = 0; i < ordered.length; i++) {
    const hit = findDuplicateDeal(ordered.slice(0, i), ordered[i]);
    if (hit) duplicates.push({ ...hit, later: ordered[i] });
  }
  return duplicates;
}

function validateDeal(d) {
  if (!d || typeof d.co !== 'string' || !d.co.trim()) return false;
  if (!ALLOWED_MKT.includes(d.mkt)) return false;
  if (!ALLOWED_THEMES.includes(d.theme)) return false;
  if (d.theme === 'AI4S') {
    if (!SCIENCE_DIRS.includes(d.dir)) return false;
  } else if (d.theme === 'Physical AI') {
    if (d.dir && d.dir !== ROBOT_USE_AGENT_DIR) return false;
  } else if (d.dir) {
    return false;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return false;
  if (d.date < CAPTURE_FROM || d.date > CAPTURE_TO) return false;
  if (typeof d.amt !== 'string' || !d.amt) return false;
  if (typeof d.amtUSDm !== 'number' || !(d.amtUSDm > 0)) return false;
  if (!Array.isArray(d.inv) || !d.inv.every((x) => typeof x === 'string' && x.trim())) return false;
  d.inv = [...new Set(d.inv.map((x) => x.trim()))];
  if (typeof d.investors !== 'string') return false;
  if (typeof d.progress !== 'string') return false;
  if (!Array.isArray(d.links) || !d.links.length) return false;
  if (!d.links.every((l) => l && typeof l.label === 'string' && validUrl(l.url))) return false;
  if (!Array.isArray(d.hist) || !d.hist.every(validHistEntry)) return false;
  const dealMonth = d.date.slice(0, 7);
  if (d.hist.some((h) => h.date.length >= 7 && h.date.slice(0, 7) > dealMonth)) return false;
  d.hist = [...d.hist].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (typeof d.round !== 'string' || !d.round) return false;
  const round = normalizeRound(d.round);
  if (!round) return false;
  d.round = round;
  return true;
}

function readWeeklyArchive() {
  try {
    const parsed = JSON.parse(readFileSync(WEEKLY_EDITIONS_FILE, 'utf8'));
    return parsed && Array.isArray(parsed.editions) ? parsed : { version: 2, editions: [] };
  } catch {
    return { version: 2, editions: [] };
  }
}

function writeWeeklyArchive(archive) {
  writeFileSync(WEEKLY_EDITIONS_FILE, JSON.stringify(archive, null, 2) + '\n');
}

const WEEKLY_MIN_SEARCHES = { trade: 2, exchange: 3, funding: 4 };
const WEEKLY_QUERY_MARKETS = {
  exchange: {
    CN: /A股|中国|证监会|沪深|北交所|CSRC/i,
    US: /美股|美国|SEC|Nasdaq|NYSE|Federal Register/i,
    HK: /港股|香港|港交所|联交所|HKEX/i,
  },
  funding: {
    CN: /中国|人民币|境内|母基金|国资|工行|农行/i,
    US: /美国|美元|\bUS\b|U\.S\.|PE|VC|PitchBook|Preqin/i,
  },
};

function validateWeeklyResearch(kind, queries) {
  const errors = [];
  const normalized = (Array.isArray(queries) ? queries : []).map((q) => String(q ?? '').trim()).filter(Boolean);
  const minimum = WEEKLY_MIN_SEARCHES[kind] ?? 0;
  if (normalized.length < minimum) errors.push(`${WEEKLY_NAMES[kind]}实际检索 ${normalized.length} 次，至少需要 ${minimum} 次`);
  for (const [market, pattern] of Object.entries(WEEKLY_QUERY_MARKETS[kind] ?? {})) {
    if (!normalized.some((query) => pattern.test(query))) errors.push(`${WEEKLY_NAMES[kind]}缺少 ${market} 市场的实际检索`);
  }
  return errors;
}

async function callWeeklyEditor(apiKey, messages, kind) {
  // 周报撰稿前先让模型联网检索本周的投资人观点与行业冷暖；工作副本避免重试时重复拼接消息。
  const conversation = messages.map((m) => ({ ...m }));
  // 多轮检索可能穿插试答；留足 6 次实际检索及收尾轮次，不能在达到硬性检索数前强行交稿。
  const MAX_TURNS = 14;
  const FORCE_FINAL = MAX_TURNS - 2;
  let searchRounds = 0;
  const queries = [];
  for (let i = 0; i < MAX_TURNS; i++) {
    const forceFinal = i >= FORCE_FINAL;
    if (i === FORCE_FINAL) {
      conversation.push({
        role: 'user',
        content: '检索收尾：请停止检索，立即基于已收集到的本周事实与公开报道完成报道，并只输出最终 JSON。',
      });
    }
    const resp = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODEL,
        messages: conversation,
        ...(forceFinal ? {} : { tools: TOOLS }),
      }),
    });
    if (!resp.ok) throw new Error(`Kimi API ${resp.status}: ${await resp.text()}`);
    const data = await resp.json();
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new Error('empty weekly report response');
    conversation.push(msg);
    const calls = msg.tool_calls ?? [];
    if (!calls.length) {
      const content = msg.content ?? '';
      if (!content) throw new Error('empty weekly report content');
      const researchErrors = validateWeeklyResearch(kind, queries);
      if (researchErrors.length && !forceFinal) {
        conversation.push({ role: 'user', content: `检索覆盖尚未达标：${researchErrors.join('；')}。请继续调用 web_search 补足，不要提前输出 JSON。` });
        continue;
      }
      if (researchErrors.length) throw new Error(researchErrors.join('；'));
      return { content, queries };
    }
    if (forceFinal) throw new Error('模型在周报强制收尾阶段仍请求工具调用，中止本轮');
    for (const c of calls) {
      const name = c.function?.name ?? '';
      let content;
      let args = {};
      try { args = JSON.parse(c.function?.arguments || '{}'); } catch { args = {}; }
      if (name === 'web_search') {
        searchRounds++;
        if (searchRounds > 6) {
          content = '本轮检索次数已达上限，请基于已获得的资料完成 JSON，不要继续检索。';
        } else {
          if (String(args.query ?? '').trim()) queries.push(String(args.query).trim());
          console.log(`  ↳ 周报检索: ${args.query ?? '(空查询)'}`);
          content = await externalSearch(args.query, Math.min(Math.max(Number(args.max_results) || 5, 1), 8));
        }
      } else {
        // builtin $web_search 由平台执行，回显 arguments 即可（与 callKimi 同构）
        if (name === '$web_search') {
          searchRounds++;
          if (String(args.query ?? '').trim()) queries.push(String(args.query).trim());
          console.log(`  ↳ 周报内置检索: ${args.query ?? '(无查询词)'}`);
        }
        content = c.function?.arguments || '{}';
      }
      conversation.push({ role: 'tool', tool_call_id: c.id, name, content });
    }
  }
  throw new Error('weekly report tool loop exceeded');
}

const WEEKLY_MESSAGE_BUILDERS = {
  trade: buildWeeklyReportMessages,
  exchange: buildExchangeArticleMessages,
  funding: buildFundingArticleMessages,
};
const WEEKLY_NAMES = { trade: '交易观察', exchange: '监管动态', funding: '资金流向' };

// 每一类分别让模型「先联网检索本周事实 → 输出一篇文章 → 严格校验 → 不合格纠正重试」。
// 三类必须全部通过同一正式版式校验后才写回；任何一篇失败都保留旧归档，不产出占位稿。
async function generateWeeklyArticle(apiKey, facts, kind) {
  const label = WEEKLY_NAMES[kind];
  const messages = WEEKLY_MESSAGE_BUILDERS[kind](facts);
  let lastErrors = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    let raw = '';
    try {
      const researched = await callWeeklyEditor(apiKey, messages, kind);
      raw = researched.content;
      let obj;
      try {
        obj = extractJson(raw);
      } catch (e) {
        lastErrors = [`返回内容不是合法 JSON：${e.message}`];
      }
      if (obj) {
        const errors = [...validateWeeklyArticle(obj, facts, kind), ...validateWeeklyResearch(kind, researched.queries)];
        if (!errors.length) {
          const article = { ...normalizeWeeklyArticle(obj, facts, kind), method: 'kimi' };
          console.log(`✓ 行业动态「${label}」已生成：${article.headline}`);
          return article;
        }
        lastErrors = errors;
      }
      console.warn(`  ! 行业动态「${label}」第 ${attempt} 次输出不合格：${lastErrors.join('；')}`);
    } catch (e) {
      lastErrors = [e.message];
      console.warn(`  ! 行业动态「${label}」第 ${attempt} 次生成失败：${e.message}`);
    }
    if (raw) messages.push({ role: 'assistant', content: raw });
    messages.push({
      role: 'user',
      content: `上一次输出不合格：${lastErrors.join('；')}。请严格按系统要求只输出修正后的合法 JSON，不要输出其他文字。`,
    });
  }
  throw new Error(`行业动态「${label}」连续两次不合格，已保留上一期并中止本周文章发布：${lastErrors.join('；')}`);
}

async function generateWeeklyEdition(apiKey, deals, asOf) {
  const facts = buildWeeklyFacts(deals, asOf);
  const articles = [];
  for (const kind of WEEKLY_ARTICLE_KINDS) {
    articles.push(await generateWeeklyArticle(apiKey, facts, kind));
  }
  const edition = composeWeeklyEdition(facts, articles, 'kimi');
  const errors = validateWeeklyEdition(edition, facts);
  if (errors.length) throw new Error(`整周行业动态复核失败，归档保持不变：${errors.join('；')}`);
  const archive = readWeeklyArchive();
  const next = upsertWeeklyEdition(archive, edition);
  writeWeeklyArchive(next);
  console.log(`✓ 一周速览行业动态已生成：${edition.articles.map((a) => a.label).join(' / ')}；归档共 ${next.editions.length} 周`);
  return edition;
}

async function main(now = new Date()) {
  const apiKey = process.env.MOONSHOT_API_KEY;
  if (!apiKey) {
    throw new Error('MOONSHOT_API_KEY 未配置，中止本次更新');
  }
  console.log(`endpoint: ${BASE_URL} · model: ${MODEL}`);
  console.log(`检索窗口: ${CAPTURE_FROM} 至 ${CAPTURE_TO}`);
  const data = readData();
  const initialDuplicates = collectDuplicateDeals(data.deals);
  if (initialDuplicates.length) {
    const details = initialDuplicates.map((hit) =>
      `d${hit.existing.id} ↔ d${hit.later.id}（${hit.reason}）`).join('；');
    throw new Error(`历史数据存在 ${initialDuplicates.length} 对重复交易，请先清理：${details}`);
  }
  const raw = await callKimi(apiKey);
  const result = extractJson(raw);

  let nextId = Math.max(...data.deals.map((d) => d.id)) + 1;
  let added = 0, progressed = 0, corrected = 0;
  const investorUrlExtras = readInvestorUrlExtras();
  let linkedInvestors = 0;
  const newInvestorNames = new Set();

  for (const d of result.newDeals ?? []) {
    if (!validateDeal(d)) { console.log('× 校验失败，跳过:', d?.co); continue; }
    const duplicate = findDuplicateDeal(data.deals, d);
    if (duplicate) {
      console.log(`× 重复（${duplicate.reason}；已有 d${duplicate.existing.id}），跳过:`, d.co);
      continue;
    }
    const deal = { id: nextId++, ...d };
    data.deals.push(deal);
    writeDeal(deal);
    for (const name of d.inv) newInvestorNames.add(name);
    added++;
    console.log('✓ 新增:', d.co, d.round, d.amt);
  }

  for (const u of result.progressUpdates ?? []) {
    const hit = data.deals.find((d) => d.co.toLowerCase().includes(String(u.co).toLowerCase()));
    if (hit && typeof u.progress === 'string' && u.progress.length > 10) {
      hit.progress = u.progress;
      writeDeal(hit);
      progressed++;
      console.log('↻ 进展更新:', hit.co);
    }
  }

  const incomingInvestorLinks = cleanInvestorLinks(result.investorLinks, newInvestorNames);
  for (const [name, url] of incomingInvestorLinks) {
    if (investorUrlExtras[name] === url) continue;
    investorUrlExtras[name] = url;
    linkedInvestors++;
    console.log('↗ 机构官网:', name, url);
  }
  if (linkedInvestors > 0) {
    writeFileSync(INVESTOR_URLS_FILE, JSON.stringify(investorUrlExtras, null, 2) + '\n');
  }

  for (const c of result.corrections ?? []) {
    const hit = data.deals.find((d) => d.co.toLowerCase().includes(String(c.co).toLowerCase()));
    if (hit && ['amt', 'round', 'date', 'investors', 'inv'].includes(c.field)) {
      if (c.field === 'inv') {
        if (!Array.isArray(c.value) || !c.value.every((x) => typeof x === 'string' && x.trim())) continue;
        c.value = [...new Set(c.value.map((x) => x.trim()))];
      }
      console.log(`⚠ 修正 ${hit.co}.${c.field}: ${hit[c.field]} → ${c.value}（${c.reason}）`);
      hit[c.field] = c.value;
      writeDeal(hit);
      corrected++;
    }
  }

  const finalDuplicates = collectDuplicateDeals(data.deals);
  if (finalDuplicates.length) {
    const details = finalDuplicates.map((hit) =>
      `d${hit.existing.id} ↔ d${hit.later.id}（${hit.reason}）`).join('；');
    throw new Error(`本次更新产生 ${finalDuplicates.length} 对重复交易，已中止发布：${details}`);
  }

  const changed = added + progressed + corrected + linkedInvestors > 0;
  const previousAsOf = data.asOf;
  data.asOf = nextDataAsOf(data.asOf, CAPTURE_TO);
  if (changed || previousAsOf !== data.asOf) {
    writeMeta(data.asOf);
  }
  // ANALYTICS 不是周更选项：无论是否生成 SUMMARY，每次采集后都必须按最终交易库重算并验收。
  const analytics = await auditAnalytics();
  console.log(`✓ ANALYTICS 已同步复核：原始 ${analytics.sourceCount} 笔，统计 ${analytics.statisticCount} 笔，四图聚合与增删/金额修正检查通过`);
  if (changed) {
    console.log(`完成：新增 ${added}，进展 ${progressed}，修正 ${corrected}，机构官网 ${linkedInvestors}，asOf=${data.asOf}`);
  } else {
    console.log(`无交易内容变更；本次检索已完成，asOf=${data.asOf}`);
  }

  if (shouldWriteWeeklyArticles(UPDATE_SUMMARY, now)) {
    // 周日：数据发生变化（或当前周缺任意一篇）时重新生成并 upsert 进往期归档。
    try {
      const latestWeekStart = mondayOf(data.deals.reduce((a, d) => (d.date > a ? d.date : a), ''));
      const latestWeekEnd = addDays(latestWeekStart, 6);
      const archive = readWeeklyArchive();
      const savedEdition = archive.editions.find((e) => e
        && e.weekStart === latestWeekStart
        && e.weekEnd === latestWeekEnd);
      const latestFacts = buildWeeklyFacts(data.deals, data.asOf);
      const reportStale = !savedEdition
        || savedEdition.method === 'fallback'
        || savedEdition.method === 'mixed'
        || savedEdition.articles?.some((article) => article?.method === 'fallback')
        || validateWeeklyEdition(savedEdition, latestFacts).length > 0;
      if (changed || reportStale) {
        await generateWeeklyEdition(apiKey, data.deals, data.asOf);
      }
    } catch (e) {
      throw new Error(`周日行业动态生成失败，已保留上一期并停止本次发布：${e.message}`, { cause: e });
    }
  } else {
    console.log(UPDATE_SUMMARY
      ? '本次不是北京时间周日：即使 UPDATE_SUMMARY=true 也不撰稿，SUMMARY 归档保持不变。'
      : '本次已同步 DEAL FLOW 与 ANALYTICS；SUMMARY 撰稿与行业动态归档保持不变。');
  }
}

export {
  normalizeRound,
  companyKeys,
  valuationUSDm,
  findDuplicateDeal,
  isDuplicateDeal,
  collectDuplicateDeals,
  validateDeal,
  cleanInvestorLinks,
  defaultCaptureFrom,
  nextDataAsOf,
  assertDailyMarketCoverage,
  isSundayInShanghai,
  shouldWriteWeeklyArticles,
  validateWeeklyResearch,
  main,
};

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
