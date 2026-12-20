# GitHub 配置目录

- `workflows/daily-update.yml`：已启用的每周云端数据更新（每周六 09:00 北京时间，支持手动触发）。
- `workflows/cf-deploy.yml`：main 收到普通推送后触发 Cloudflare Pages 重建。

云端更新所需仓库 Secrets：`MOONSHOT_API_KEY`（必需）、`TAVILY_API_KEY`（可选，未注入时脚本自动降级到新闻 RSS）；可选 Variables：`MOONSHOT_BASE_URL`、`MOONSHOT_MODEL`。
