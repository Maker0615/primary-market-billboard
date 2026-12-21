# Primary Market Billboard · 一级市场交易看板

黑底 · 白字 · 金线的新质生产力一级市场交易监控看板，覆盖美国 / 中国两个市场。

## 收录范围

- 题材（7 个一级赛道）：AI4S（AI for Science，含细分方向：AI制药 / 虚拟细胞 / 泛科学智能）/ AI4AI（Agent 平台、AI 软件基础设施、算力芯片等，不含机器人本体与具身模型）/ 具身智能（机器人本体、人形机器人、灵巧手/执行器、VLA 与具身基座模型）/ Physical AI（健康/医疗场景 AI 应用；细分方向对外简称 RUA，不单独设一级页签，数据字段为 robot-use-agent：通用智能体通过工具接口与闭环反馈操作真实机器人）/ 生物科技 / 大健康 / 脑机接口
- AI制药已并入 AI4S，作为细分方向标记
- 轮次：全轮次，重点关注种子轮 / 天使轮 / A 轮
- 市场：US / CN（含 CN/US 双重总部），不收港股，不收 2025 年之前交易
- 每笔交易附具体公开报道/公告链接；估值缺失时按融资额 ÷10% 股比稀释推算投后（带 * 标注）。历史轮次按该轮 `amtUSDm × 10` 展示 ≈ 推算投后；单轮融资额未披露或仅有累计口径时无法推算，明确标注「单轮融资额未披露」。

## 数据与自动更新

- 数据文件：`src/lib/deals/`（每笔交易一个文件 d{id}.json，`meta.json` 记录数据截止日期；`weekly-editions.json` 是「行业动态」的往期归档，每周追加一条 edition、内含三篇文章）
- 数据补全（2026-12-20）：在原有样本上补回 2025Q1–2026Q2 遗漏轮次与后续新赛道交易，共 770 笔（asOf 2026-12-20），并加入同公司/近月/同轮次重复清洗。
- **云端自动更新**：由 GitHub Actions 工作流 `.github/workflows/daily-update.yml` 执行，每周六 09:00（北京时间）自动启动，无需本机开机或 DSH 定时任务。
- 执行链路：Kimi + 联网检索 → 校验、规范轮次并按公司+轮次去重后写入数据 → 生成一周三篇「行业动态」→ `npm run build` 构建把关 → 仅在数据或行业动态有变化时提交并推送 main → Cloudflare Pages 重建。无变化时不产生空提交。
- **每次更新同步范围**：每笔新增交易强制同时补齐此前全部公开历史融资 `hist`（有融资金额但无公开估值的轮次必须写折算金额 `amtUSDm`，由界面按 ×10 显示推算估值），并逐名填写公开披露的机构投资方 `inv`；活跃投资机构榜由 `inv` 实时重算。新出现且可核实官网的机构写入 `src/lib/deals/investor-urls.json`，由更新脚本一并提交。
- **一周速览 + 行业动态**：交易表上方的「一周速览」仍是 4 项等宽指标；指标上方是一行 ticker，每 5 秒在同一行滚动替换三篇文章：类型图标/标签 `交易观察 / 监管动态 / 资金流向` + 当期标题，右侧纯文字「行业动态」打开往期列表（按周区间倒序）。悬停/键盘聚焦时 ticker 暂停，支持 `prefers-reduced-motion`；轮播不显示右箭头和三段进度横条，往期列表不显示篇数、「最新在前」「每周三篇…」等内部提示。文章弹窗顶栏为类型 + `MM/DD–MM/DD`，左侧返回图标回文章列表，右侧为「分享」与关闭；支持左右圆形按钮、←/→ 键、手机左右滑动切换（首尾循环，切篇后回到顶部）。三篇共用「导语 + 4–5 段正文 + 关键声音 + 信息来源」版式，各类型栏目名为「投资人与产业观点」「监管与市场声音」「LP 与机构观点」；来源区标题统一「信息来源」，不显示中国/美国/香港等市场徽标，每行是绿色 `▸` + 点线绿色链接 + `YYYY-MM-DD`（与交易详情「数据来源链接」同格式），资金流向图标用 `$`（不是 Waves）。分享弹窗同时支持复制 `?article=<id>` 链接、保存当前明/暗主题的 1200px 宽 PNG 分享图，以及支持文件分享的系统分享。顶栏保留玻璃模糊与阴影：桌面 72px 单行，mark 30px、字标 26px、文字导航 15px/40px、主题按钮 40px，`日期 · 访客数`（如 `12-20 · ◉86`）位于「交易」左侧；移动端两行，mark 24px、字标 20px（窄屏自适应），日期/访客在标题下。favicon 去掉外圈方底，圆形星星钱币放大铺满透明画布（明暗主题分别深绿/亮绿）。
- **一周三篇的生产与归档**：`daily-update.mjs` 在数据变化或当前周缺任一篇时，按类型分别调用 Kimi（交易观察沿用 `buildWeeklyReportMessages`；监管动态用 `buildExchangeArticleMessages`；资金流向用 `buildFundingArticleMessages`）。每类都要求模型先 `web_search` 检索本周信息：交易观察至少 2 次并只用本库 `facts` 报交易数字；监管动态至少 3 次，必须覆盖 A股/美股/港股且 source 标 `market=CN/US/HK`；资金流向至少 4 次，必须覆盖中国/美国，中国来源优先 `fofweekly.com` 与 `china-fof.com`、并至少引用其一，美国来源可参考 PE Professional / PitchBook / Preqin 等。`validateWeeklyArticle` 校验日期窗、覆盖市场、观点条数/来源、URL 与正文约束；单篇不合格先纠正重试，仍失败只对该篇退占位稿，不阻断另外两篇和交易数据。提示词同时约定：`sources[].label` 只写「媒体/机构：文章标题」，不加国别前缀；`market` 仅用于覆盖校验，不在前端展示；来源区固定称「信息来源」。三篇结果 upsert 进 `src/lib/deals/weekly-editions.json`（`version:2`，`editions[]`：`weekStart/weekEnd/asOf/summary/articles[]`，随既有 `git add src/lib/deals/` 入库）。前端只把数据周匹配的归档当最新周，缺失时用三篇兜底稿（交易观察按项目库生成、另两篇明确“待更新”）；往期归档全部可读。
- 检索降级：配置 `TAVILY_API_KEY` 时优先走 Tavily；未配置或 Tavily 请求失败时，自动并行查询必应新闻 RSS 与 Google News RSS 并合并去重。召回内容仍只包含真实新闻标题、链接与公开摘要。
- 仓库配置：Secrets 需要 `MOONSHOT_API_KEY`，可选 `TAVILY_API_KEY`；Variables 可选 `MOONSHOT_BASE_URL`、`MOONSHOT_MODEL`。手动执行入口：Actions → daily-update → Run workflow。
- 构建失败或数据采集/模型异常时该次运行标红，不会提交半成品数据；某篇行业动态生成异常时只对该篇退回占位稿，不阻断数据更新。是否新增、更新或修正了交易以运行日志为准。
- 注意：Kimi Code key 官方使用范围限定为编码工具；coding 端点由脚本执行 Tavily 或免密新闻 RSS 外部检索，缺少检索结果时宁可跳过该条，不产出无源数据

## 技术栈

React 19 + TypeScript + Vite + Tailwind CSS，SVG 手绘图表，移动端响应式。

## 本地开发

```bash
npm install
npm run dev
npm run build
```

数据为公开披露整理，非投资建议。
