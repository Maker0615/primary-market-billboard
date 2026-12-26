# Primary Market Billboard v0.1.1 更新与上线记录

日期：2026-12-25  
生产：https://astralseek.ai/  
生产提交：`96fadf232a93af4e59d58a79ae4bca7862ac8a42`  
线上包：`assets/index-B3sHcPOT.js`（页面内含 v0.1.1）

## 一、最终交付

### 1. 一个类型状态驱动整页

- 删除独立 Transaction Universe 卡片及 SUMMARY 中“融资统计样本 + IPO + 收并购”文字。
- 总览 / 股权融资 / IPO / 收并购按钮内嵌 SUMMARY，与 DEAL FLOW 的“交易类型”共用 `researchFilters.eventType`。
- 类型切换同步更新 SUMMARY 周卡、DEAL FLOW、可用筛选、ANALYTICS、DATA SOURCE 当前视图、详情遍历、分享与导出。
- 旧 `?view=financing|ipo|ma` 深链迁移到 `?eventType=`；新链接不再写 `view`。

### 2. IPO“进程中”双层导航

- 点击 SUMMARY“进程中”直接打开当前过滤集合的第一笔详情，不再先展示列表。
- 左右按钮、键盘 ←/→ 与手机滑动只在当前进程中集合内循环。
- 左上返回键进入与行业动态同构的列表弹窗；列表点击任意行重新进入详情；关闭或继续返回退出整层。
- 当前周生产样本为 1 笔进程中；多笔集合遍历逻辑已实现，随数据自动生效。

### 3. IPO 与收并购详情简约化、字体统一

- 与融资详情共用 `.detail-co / .detail-figures / .dsec / HistorySection` 字族、字阶、字重、颜色、金额主值、信息分区与历史融资时间轴。
- 核心字段使用 Lucide 图标 + `sr-only` 无障碍名称，核心值保留完整文本。
- IPO：删除上市市值、上市市场、全球发售；轮次显示 IPO；保留发行募资/价格、交易所/代码、进程、二级市场、进展、历史融资、来源。
- 二级市场链接只在已上市且代码可用时生成，未上市显示“尚未上市，暂无二级市场交易”。
- 收并购：主区只保留金额/潜在总额、子类型、进程、对手方、标的；首付、近期款、里程碑、现金/股票、分成与地区收进 InfoTip。
- MA 进展标签固定“被收购方业务发展情况”，内容只写标的方业务、产品/管线及阶段，不写交易条款。

### 4. IPO / 收并购 ANALYTICS

- 新增“统计日期区间”（全部/近1月/近3月/近6月/近1年），与全局筛选同一状态。
- 新增交易节奏图，可切换周/月/季度；短区间默认周、中期默认月、全部默认季；包含连续零值时间桶，末端锚定 DATA_ASOF。
- IPO 笔数含全部进程，金额只计 priced/listed 发行募资。
- MA 笔数含全部事件，金额分“公司并购公告对价”和“资产/BD 确定付款”两条线；终止事件不计金额，不混算。
- IPO KPI/分布中的“上市市场”改为“覆盖交易所 / 交易所分布”；DEAL FLOW 的 A股/港股/美股筛选保留。

### 5. IPO / 收并购历史融资与标的方业务回填

- 279 个 IPO/MA 项目全部有显式 `hist` 数组；先按批次形成候选研究台账，再通过 `scripts/apply-history-backfill.mjs` 做覆盖、URL、日期、重复、金额字段、标的业务与来源校验，最后经 `commitAtomicFiles` 原子写回。
- IPO 151 个：139 个有公开历史融资（684 条），12 个逐项检索后确认暂无公开股权融资。
- 收并购/BD 128 个：96 个有历史融资（362 条），32 个暂无公开记录；MA 的全部 `progress` 已改为标的方业务发展。
- IPO/MA 合计 235 个有记录、44 个空记录、1046 条历史轮次；全库 `hist` 3169 条。
- 标的方按交易实质：公司收购取被收购公司；License-out/资产出售取授权方/卖方；License-in/选择权取提供资产或权利的授权方，不误用取得权利的上市公司。
- 新增三类事件的 `hist` 为强制字段；MA `progress` 每日提示词和新增校验同步要求标的业务口径。
- 原始研究输入与结果台账已随发布提交保留于 `research/history-backfill/`（26 个发布台账文件）。

### 6. 三类周报

- 三篇新稿共享本周/上周 IPO、MA facts：覆盖全进程/正式募资、进程中、公司对价、资产/BD 确定付款、里程碑/潜在总额另列、核心事件与来源。
- `validateWeeklyEventCoverage` 在两次生成尝试中校验真实核心公司、IPO/收并购语义、无事件周“暂无”表述，并拦截把潜在总额写成确定付款。
- 历史 `weekly-editions.json` 逐字节未变，SHA-256 仍为 `c70c42159a6f836647be32e4d802ca8e2ad9a72fb33cd85efd95fd214fdeaa13`。

### 7. 角色文档与设计逻辑蒸馏

- `D:\Primary Market Billboard\CFO.md`
  - 更新 v0.1.1 当前基线：1069 原始事件、745 融资统计样本、asOf=2026-12-25、hist=3169。
  - 7.4 网站设计规范升级到 v0.1.1；修正 SUMMARY、DEAL FLOW、ANALYTICS、弹层、文案与质量门槛。
  - 新增 **7.4H v0.1.1 设计逻辑蒸馏**：一个类型状态、金额分型、摘要/列表/统计分工、详情同构、标的方口径、台账原子回填、节奏图范围与口径、状态链验收。
  - 第五节操作日志登记本轮发布、验证与线上资产。
- `D:\Primary Market Billboard\RESEARCHER.md`
  - 新增“事件扩展与历史融资口径（2026-12-25 定稿，v0.1.1）”：三轨事件字段、标的方识别、全类型 hist 强制、279 项回填基线、周报同步、看板联动。
  - 第九节当前状态更新为 1069/745、asOf 与 hist 基线，旧阶段数据明确标为存档。
- 项目维护契约同步在 `docs/transaction-workbenches.md` 与 `README.md`。

## 二、验证记录

- `npm run check:data`：**65/65** 单测通过；全库查重 1069 条通过；ANALYTICS audit 通过；WEEKLY audit 通过。
- `npm run build`：通过，2813 个模块；JS hash `index-DQyozoV3.js`（本地），CSS `index-DzOmdX8E.css`。
- 本地与生产 `scripts/verify-workbenches.mjs`：**9/9**，含：
  - 无 Transaction Universe、无内部样本拼接文字；
  - SUMMARY→IPO 全页同步、导出与 DATA SOURCE；
  - 进程中直接首笔详情→返回列表；
  - 二级市场链接、历史融资展开与真实轮次；
  - MA 业务文案、历史融资展开；
  - ANALYTICS 日期区间与周/月/季节奏；
  - 320px 无横向溢出、旧 view 深链迁移、双主题。
- 融资界面回归 **7/7**、环境光与主题 **8/8**、生产 `verify-analytics.mjs` 全库及 AI4S 联动通过。
- 本轮新增代码 lint 无新增错误；全量 lint 既有基线为 6 errors / 1 warning（原 charts 与分享图 Effect）。

## 三、发布与回滚

- 本地开发提交：`b4df9c6`；因 Git HTTPS 传输重置，通过 GitHub 写权限创建远端树、提交并快进 `main` 到 `96fadf2`，随后本地分支与远端对齐。
- Cloudflare Pages 自动部署工作流 `51733522009`：success。
- 生产最终验证：版本 0.1.1、线上 JS `assets/index-B3sHcPOT.js`、工作台 9/9、ANALYTICS 全库与 AI4S 通过。
- 回滚候选：前一生产提交 `be7a5fa`（第一版 v0.1.1，不含历史回填与详情简化）。数据可由 Git 还原；撰写时未执行回滚。

## 四、边界与说明

- 公开网页检索不能保证穷尽；44 个空历史是逐项检索后的当前结论，不虚构融资。后续若发现新来源，应更新对应 `hist` 并保留 URL。
- 部分 License-in、学术机构许可等按实际提供资产/权利的授权方记录标的业务；部分大型已上市公司仅有 IPO/定增/债权历史，未将上市后融资混入 hist。
- 未改动七大题材、细分方向、半导体/能源等禁界；未发布未经确认的新版本号；未修改冻结周报。
