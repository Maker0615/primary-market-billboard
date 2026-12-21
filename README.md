# Primary Market Billboard · 一级市场交易看板

黑底 · 白字 · 金线的新质生产力一级市场交易监控看板，覆盖美国 / 中国两个市场。

## 收录范围

- 题材（7 个一级赛道）：AI4S（AI for Science，含细分方向：AI制药 / 虚拟细胞 / 泛科学智能）/ AI4AI（Agent 平台、AI 软件基础设施、算力芯片等，不含机器人本体与具身模型）/ 具身智能（机器人本体、人形机器人、灵巧手/执行器、VLA 与具身基座模型）/ Physical AI（健康/医疗场景 AI 应用；细分方向对外简称 RUA，不单独设一级页签，数据字段为 robot-use-agent：通用智能体通过工具接口与闭环反馈操作真实机器人）/ 生物科技 / 大健康 / 脑机接口
- AI制药已并入 AI4S，作为细分方向标记
- 轮次：全轮次，重点关注种子轮 / 天使轮 / A 轮
- 市场：US / CN（含 CN/US 双重总部），不收港股，不收 2025 年之前交易
- 每笔交易附具体公开报道/公告链接；估值缺失时按融资额 ÷10% 股比稀释推算投后（带 * 标注）。历史轮次按该轮 `amtUSDm × 10` 展示 ≈ 推算投后；单轮融资额未披露或仅有累计口径时无法推算，明确标注「单轮融资额未披露」。

## 数据与自动更新

- 数据文件：`src/lib/deals/`（每笔交易一个文件 d{id}.json，`meta.json` 记录数据截止日期；`weekly-report.json` 是最新一周的媒体文风综述）
- 数据补全（2026-12-20）：在原有样本上补回 2025Q1–2026Q2 遗漏轮次与后续新赛道交易，共 770 笔（asOf 2026-12-20），并加入同公司/近月/同轮次重复清洗。
- **云端自动更新**：由 GitHub Actions 工作流 `.github/workflows/daily-update.yml` 执行，每周六 09:00（北京时间）自动启动，无需本机开机或 DSH 定时任务。
- 执行链路：Kimi + 联网检索 → 校验、规范轮次并按公司+轮次去重后写入数据 → 生成「一周速览」周报 → `npm run build` 构建把关 → 仅在数据有变化时提交并推送 main → Cloudflare Pages 重建。无变化时不产生空提交。
- **每次更新同步范围**：每笔新增交易强制同时补齐此前全部公开历史融资 `hist`（有融资金额但无公开估值的轮次必须写折算金额 `amtUSDm`，由界面按 ×10 显示推算估值），并逐名填写公开披露的机构投资方 `inv`；活跃投资机构榜由 `inv` 实时重算。新出现且可核实官网的机构写入 `src/lib/deals/investor-urls.json`，由更新脚本一并提交。
- **一周速览（独立卡片）**：位于交易表上方，标题「一周速览」，含 4 项等宽指标和一行周更文字总结。总结优先取当周周报的 `summary`（一句聚焦行业冷暖/资金风向/投资人态度的话，不复述下方四项统计；周报缺失时由 `weekGlance()` 生成不带具体数字的兜底观察句），行首为 Megaphone 喇叭图标；点击整行打开「本周融资观察」弹窗。报道头不再铺深色底：沿用明暗主题，仅保留金色小标签「本周融资观察」（火焰图标）+ 喇叭图标 + 粗体主标题 + 导语/署名；正文后附「投资人与产业观点」引用卡（姓名、职务、原话、来源日期、可新页面打开的原文链接）与「公开报道来源」列表。周报由 `daily-update.mjs` 在数据变化或当前周缺周报时调用 Kimi，并要求它先用 `web_search` 在本周时间窗（周一至周日）内检索行业动向与一线投资人观点；交易数字只能来自 `facts`，外部资料只写冷暖/机构态度/观点。`validateWeeklyReport` 校验 `summary/voices/sources`、来源日期必须在周内、URL 合法、来源覆盖观点；连续不合格先纠正重试，仍失败退到数据模板兜底，不阻断交易数据更新。产物写入 `src/lib/deals/weekly-report.json`（`weekStart/weekEnd/asOf/summary/headline/dek/body/voices/sources`），随既有 `git add src/lib/deals/` 一起提交。前端只在周报周范围与数据一致时使用它，否则显示数据兜底综述。
- 检索降级：配置 `TAVILY_API_KEY` 时优先走 Tavily；未配置或 Tavily 请求失败时，自动并行查询必应新闻 RSS 与 Google News RSS 并合并去重。召回内容仍只包含真实新闻标题、链接与公开摘要。
- 仓库配置：Secrets 需要 `MOONSHOT_API_KEY`，可选 `TAVILY_API_KEY`；Variables 可选 `MOONSHOT_BASE_URL`、`MOONSHOT_MODEL`。手动执行入口：Actions → daily-update → Run workflow。
- 构建失败或数据采集/模型异常时该次运行标红，不会提交半成品数据；周报撰稿模型异常会退回数据模板兜底，不阻断数据更新。是否新增、更新或修正了交易以运行日志为准。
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
