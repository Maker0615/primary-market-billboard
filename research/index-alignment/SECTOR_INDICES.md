# 板块指数数据层与原始响应验证

验证与抓取时间：2026-12-26 17:08（Asia/Shanghai），对应快照 `generatedAt=2026-12-26T09:08:00.155Z`。请求窗口为 **2024-12-01—2026-12-26**，均为日频。原有 `README.md`、`manifest.json` 与两份指数证据未改写；本轮文件独立保存在 `sector/`。

## 1. 已落盘的九条历史

板块映射只引用这些 key，不复制行情：全部板块与脑机接口的美国曲线均显式复用 `ndx`（纳斯达克100）；脑机接口中国曲线为 `bci-cn`。因此“全部”市场下脑机接口依 CN → US 顺序显示 `bci-cn, ndx`，“美国”市场下只显示 `ndx`。

| key | 市场 | 展示标签 / legendLabel | 代码与 secid | 实际数据源 | 条数 | 首日期 | 末日期 | 末收盘 |
| --- | --- | --- | --- | --- | ---: | --- | --- | ---: |
| `star` | CN | 科创综指 / 科创综指 | `000680`, `1.000680` | 东方财富 | 503 | 2024-12-02 | 2026-12-25 | 1418.59 |
| `ndx` | US | 纳斯达克100 / 纳斯达克100 | `NDX`, `100.NDX` | 东方财富 | 518 | 2024-12-02 | 2026-12-24 | 25187.15 |
| `embodied-cn` | CN | 中证机器人 / 中证机器人 | `H30590`, `2.H30590` | 东方财富 | 503 | 2024-12-02 | 2026-12-25 | 1678.95 |
| `embodied-us` | US | ROBO Global 机器人与自动化 ETF / ROBO ETF | `ROBO`, `107.ROBO` | 东方财富 | 518 | 2024-12-02 | 2026-12-24 | 72.95 |
| `bio-cn` | CN | 国证生物医药 / 生物医药 | `399441`, `0.399441` | 东方财富 | 503 | 2024-12-02 | 2026-12-25 | 1914.95 |
| `bio-us` | US | 纳斯达克生物科技指数 / 纳斯达克生物科技 | `NBI`, `NASDAQ:NBI` | Nasdaq 官方 Historical API | 518 | 2024-12-02 | 2026-12-24 | 7552.73 |
| `bci-cn` | CN | 脑机接口 / 脑机接口 | `BK0706`, `90.BK0706` | 东方财富 | 503 | 2024-12-02 | 2026-12-25 | 4462.91 |
| `ai-cn` | CN | 中证人工智能产业指数 / 中证人工智能 | `931071`, `2.931071` | 东方财富 | 503 | 2024-12-02 | 2026-12-25 | 1920.34 |
| `ai-us` | US | Nasdaq CTA Artificial Intelligence Index / 纳斯达克CTA AI | `NQINTEL`, `NASDAQ:NQINTEL` | Nasdaq GIW | 518 | 2024-12-02 | 2026-12-24 | 4190.21786889134 |

合计 **4,587 条**有效日收盘。东方财富返回名称分别严格校验为：科创综指、纳斯达克、机器人、全球机器人自动化ETF-ROBO、生物医药、脑机接口、人工智能。`ai-us` 不使用 FRED，直接采用 Nasdaq 官方 GIW 原值，不做四舍五入。

## 2. 精确请求

所有请求均无需 Cookie、账号或 API Key。下列 URL 与 `sector/manifest.json` 中保存的本次实际请求一致。

### 东方财富七条 GET

```text
https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=1.000680&fields1=f1%2Cf2%2Cf3%2Cf4%2Cf5%2Cf6&fields2=f51%2Cf52%2Cf53%2Cf54%2Cf55%2Cf56%2Cf57%2Cf58%2Cf59%2Cf60%2Cf61&klt=101&fqt=0&beg=20241201&end=20261226&lmt=1000000
https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=100.NDX&fields1=f1%2Cf2%2Cf3%2Cf4%2Cf5%2Cf6&fields2=f51%2Cf52%2Cf53%2Cf54%2Cf55%2Cf56%2Cf57%2Cf58%2Cf59%2Cf60%2Cf61&klt=101&fqt=0&beg=20241201&end=20261226&lmt=1000000
https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=2.H30590&fields1=f1%2Cf2%2Cf3%2Cf4%2Cf5%2Cf6&fields2=f51%2Cf52%2Cf53%2Cf54%2Cf55%2Cf56%2Cf57%2Cf58%2Cf59%2Cf60%2Cf61&klt=101&fqt=0&beg=20241201&end=20261226&lmt=1000000
https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=107.ROBO&fields1=f1%2Cf2%2Cf3%2Cf4%2Cf5%2Cf6&fields2=f51%2Cf52%2Cf53%2Cf54%2Cf55%2Cf56%2Cf57%2Cf58%2Cf59%2Cf60%2Cf61&klt=101&fqt=0&beg=20241201&end=20261226&lmt=1000000
https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=0.399441&fields1=f1%2Cf2%2Cf3%2Cf4%2Cf5%2Cf6&fields2=f51%2Cf52%2Cf53%2Cf54%2Cf55%2Cf56%2Cf57%2Cf58%2Cf59%2Cf60%2Cf61&klt=101&fqt=0&beg=20241201&end=20261226&lmt=1000000
https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=90.BK0706&fields1=f1%2Cf2%2Cf3%2Cf4%2Cf5%2Cf6&fields2=f51%2Cf52%2Cf53%2Cf54%2Cf55%2Cf56%2Cf57%2Cf58%2Cf59%2Cf60%2Cf61&klt=101&fqt=0&beg=20241201&end=20261226&lmt=1000000
https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=2.931071&fields1=f1%2Cf2%2Cf3%2Cf4%2Cf5%2Cf6&fields2=f51%2Cf52%2Cf53%2Cf54%2Cf55%2Cf56%2Cf57%2Cf58%2Cf59%2Cf60%2Cf61&klt=101&fqt=0&beg=20241201&end=20261226&lmt=1000000
```

共同参数含义：`klt=101` 日 K、`fqt=0` 不复权、收盘取 `f53`（每行第 3 列）。每行必须恰有 `f51—f61` 的 11 列。

### NBI Nasdaq 官方 GET

```text
https://api.nasdaq.com/api/quote/NBI/historical?assetclass=index&fromdate=2024-12-01&todate=2026-12-26&limit=1000
```

校验 `status.rCode=200`、`data.symbol=NBI`、`totalRecords=518` 与实际行数一致。原始 `rows` 严格倒序，日期为 `MM/DD/YYYY`，收盘字符串含千分位；解析后转为严格递增 ISO 日期。

### NQINTEL Nasdaq GIW POST

```text
POST https://indexes.nasdaqomx.com/Index/HistoryData
Referer: https://indexes.nasdaqomx.com/Index/History/NQINTEL
Content-Type: application/x-www-form-urlencoded; charset=UTF-8

id=NQINTEL&startDate=2024-12-01&endDate=2026-12-26&timeOfDay=EOD
```

本次 `iTotalRecords=518`、`iTotalDisplayRecords=518`、`aaData.length=518`。`aaData` 严格倒序，逐行以 `TradeDate` 取日期、以 `Value` 取收盘；`Close=null`，实现明确拒绝误取 `Close`。首条原始行为 2026-12-24，末条原始行为 2024-12-02，解析后日期严格递增。

用户提供的 NQINTEL 参考页（MSN `bnd8k2`）保留在快照 `sourceUrl`：<https://www.msn.com/en-us/money/watchlist?tab=Related&id=bnd8k2&ocid=ansMSNMoney11&duration=1D&src=b_secdans&relatedQuoteId=bnd8k2&relatedSource=MlAl>。实际历史数据请求以以上 Nasdaq GIW 为准。

## 3. 原响应、哈希与防覆盖

| key | 本次原响应 |
| --- | --- |
| `star` | `sector/star-000680-daily-20241201-20261226.json` |
| `ndx` | `sector/nasdaq-ndx-daily-20241201-20261226.json` |
| `embodied-cn` | `sector/embodied-cn-H30590-daily-20241201-20261226.json` |
| `embodied-us` | `sector/embodied-us-ROBO-daily-20241201-20261226.json` |
| `bio-cn` | `sector/bio-cn-399441-daily-20241201-20261226.json` |
| `bio-us` | `sector/bio-us-NBI-daily-20241201-20261226.json` |
| `bci-cn` | `sector/bci-cn-BK0706-daily-20241201-20261226.json` |
| `ai-cn` | `sector/ai-cn-931071-daily-20241201-20261226.json` |
| `ai-us` | `sector/ai-us-NQINTEL-giw-daily-20241201-20261226.json` |

`sector/manifest.json` 为最近一次清单，`sector/manifest-20261226T090800155.json` 保留本次网络运行清单。每个条目含精确 URL、方法、请求头、POST body、参考页、文件路径、字节数、SHA-256、条数、首末日期、末收盘及验证结果。归档遇到同名不同内容时追加运行时间后缀，不覆盖旧响应。

## 4. 可复现更新与验证规则

在 `app/` 运行：

```powershell
$env:MARKET_INDEX_BEGIN='20241201'
$env:MARKET_INDEX_END='20261226'
npm run update:indices
```

- `MARKET_INDEX_OFFLINE_DIR=research/index-alignment` 可读取原有 `star/ndx` 文件及 `sector/` 新文件；也支持全部为平铺文件的 `MARKET_INDEX_OFFLINE_DIR=research/index-alignment/sector`。
- `MARKET_INDEX_ARCHIVE_DIR` 可覆盖默认归档目录 `research/index-alignment/sector`。
- 所有来源统一校验日期位于请求区间、有效日期严格递增且无重复、收盘为有限正数、首末日与预期覆盖。NBI 与 GIW 另外校验原始倒序及总行数。
- 固定基线窗口和离线基线执行精确条数、首末日期、末收盘断言。相同 begin 的未来联网窗口允许新增交易日和末收盘变化，但不得早于基线；自定义非基线 begin 不套固定基线。
- 所有九条均解析并验证成功后，才通过同目录临时文件和 `renameSync` 原子替换 `src/lib/deals/market-indices.json`。

## 5. 每周日自动更新（2026-12-26 后续规则）

- 唯一自动入口为 `.github/workflows/daily-update.yml`。交易更新完成后、构建与提交之前执行 `npm run update:indices`；任一九条失败即停止，不提交、不部署。
- 步骤用 `TZ=Asia/Shanghai date +%u` 独立判断实际周日，不依赖 `UPDATE_SUMMARY`：周日手动运行即使不撰稿也更新指数，非周日不执行。
- bot 同批暂存 `src/lib/deals/` 和 `research/index-alignment/sector/`；周日提交信息明确包含 `indices`。
- 固定基线测试允许基线后的真实交易日追加；离线原响应测试只比较截至 2026-12-26 的基线前缀，避免下周更新后被旧的 503／518 条数阻断。工作流门控、执行顺序和提交路径由 `scripts/market-indices.test.mjs` 固定验证。
