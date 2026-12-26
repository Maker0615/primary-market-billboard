# 历史候选台账规范

检索范围：2025-01-01 至 2026-12-25（含首尾）。仅使用真实公开网页，优先监管公告、交易所文件、公司公告和交易双方新闻稿，其次权威行业媒体。不得凭训练记忆补数。

每个研究代理只写自己获分配的 JSON 文件，不修改现有 `src/lib/deals`、题材配置或应用代码。

输出 JSON 结构：

```json
{
  "track": "ipo-us | ipo-cn-hk | ma-company-us | ma-company-cn | bd-global | bd-cn",
  "coverage": {
    "from": "2025-01-01",
    "to": "2026-12-25",
    "queries": [{ "query": "实际搜索词", "notes": "覆盖的季度/市场/题材" }],
    "limitations": ["未覆盖或无法访问的来源，不能留空冒充完整"]
  },
  "candidates": [
    {
      "co": "标的或被投公司规范名",
      "mkt": "CN | US | CN/US",
      "date": "YYYY-MM-DD",
      "datePrecision": "month（仅原始来源只披露年月时）",
      "eventType": "ipo | ma",
      "eventSubtype": "company_acquisition | merger | asset_acquisition | pipeline_license | option_license",
      "round": "原始事件标签",
      "theme": "现有七大题材之一",
      "dir": "仅沿用现有方向；不适用则省略",
      "amt": "主金额原始文本；未披露则写未披露",
      "amtUSDm": 0,
      "status": "announced | filed | hearing | offering | priced | listed | completed | terminated",
      "counterparty": "交易对手方",
      "targetAsset": "资产/管线（公司收购可省略）",
      "listingMarket": "A_SHARE | HK | US",
      "exchange": "交易所",
      "ticker": "代码",
      "offerPrice": "发行价原文",
      "listingMarketCap": "上市市值原文",
      "considerationUSDm": 0,
      "cashUSDm": 0,
      "stockUSDm": 0,
      "upfrontUSDm": 0,
      "nearTermUSDm": 0,
      "milestoneUSDm": 0,
      "potentialTotalUSDm": 0,
      "royalties": "分成原文",
      "territories": ["权益地区"],
      "inv": [],
      "investors": "融资机构或交易方说明",
      "progress": "一句话事实",
      "links": [{ "label": "来源和日期", "url": "https://..." }],
      "evidence": [{ "url": "https://...", "quote": "支持日期、事件和金额的原文短句" }],
      "hist": [],
      "dedupeHints": ["既有公司别名、同一事件其他名称或可能关联的既有记录"],
      "verification": "high | needs-review"
    }
  ],
  "exclusions": [{ "name": "事件名", "reason": "排除原因", "url": "https://..." }]
}
```

规则：未知数值省略而不是写 0；只有完全未披露主金额时 `amtUSDm` 才写 0。`evidence.quote` 必须是网页中的实际短句或忠实摘录，不得生成虚构引文。港股 `listingMarket=HK`，公司 `mkt` 仍按公司所属市场判断。`verification=high` 仅用于来源直接支持核心事实的候选。

收并购排除纯研发合作、泛商业合作、少数股权投资、传闻及仅洽谈交易。IPO 进程可收录 filed/hearing/offering，但正式 IPO 统计只计 priced/listed；同一上市事件应合并进程而不是重复创造多笔正式 IPO。题材仅限 AI4S、AI4AI、具身智能、Physical AI、生物科技、大健康、脑机接口，维持现有半导体、能源等禁界。
