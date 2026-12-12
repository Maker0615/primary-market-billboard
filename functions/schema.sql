-- astralseek.ai 访问统计（Cloudflare D1）
-- 主键 (day, ip) 保证同一 IP 同一天只记 1 次；ip 为 SHA-256(IP + salt)，不存明文。
-- day 为北京时间 YYYY-MM-DD；WITHOUT ROWID 表按 (day, ip) 聚簇，范围查询无需额外索引。
CREATE TABLE IF NOT EXISTS visits (
  day TEXT NOT NULL,
  ip TEXT NOT NULL,
  ts INTEGER NOT NULL,
  PRIMARY KEY (day, ip)
) WITHOUT ROWID;
