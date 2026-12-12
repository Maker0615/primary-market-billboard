/**
 * GET  /api/visitors  → 只读查询近 7 天访客统计
 * POST /api/visitors  → 记录当前访问（同一 IP 同一天仅计 1 次）并返回近 7 天统计
 *
 * 口径：按北京时间（UTC+8）划自然日；每日对 IP 加盐 SHA-256 哈希去重（不存明文 IP），
 *       近 7 天访问人数 = 最近 7 个自然日（含今日）每日独立访客数之和。
 * 存储：Cloudflare D1（binding: DB，表 visits PRIMARY KEY(day, ip)），原子去重无并发丢数。
 */

interface Env {
  DB: D1Database;
  IP_SALT?: string;
}

interface DayRow {
  day: string;
  visitors: number;
}

const DAY_MS = 86_400_000;
const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|pingdom|uptimerobot|statuscake|monitor/i;

function beijingDay(offsetDays = 0): string {
  return new Date(Date.now() + 8 * 3_600_000 - offsetDays * DAY_MS).toISOString().slice(0, 10);
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function readStats(db: D1Database) {
  const today = beijingDay(0);
  const since = beijingDay(6);
  const { results } = await db
    .prepare('SELECT day, COUNT(*) AS visitors FROM visits WHERE day >= ?1 AND day <= ?2 GROUP BY day')
    .bind(since, today)
    .all<DayRow>();

  const byDay = new Map(results.map((r) => [r.day, Number(r.visitors)]));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = beijingDay(6 - i);
    return { day: d, visitors: byDay.get(d) ?? 0 };
  });
  return {
    today: byDay.get(today) ?? 0,
    week: days.reduce((s, d) => s + d.visitors, 0),
    days,
  };
}

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  if (!env.DB) return json({ today: 0, week: 0, days: [] });
  return json(await readStats(env.DB));
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DB) return json({ today: 0, week: 0, days: [] });

  const ua = request.headers.get('User-Agent') ?? '';
  if (!BOT_RE.test(ua)) {
    const ip = request.headers.get('CF-Connecting-IP')
      || request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim()
      || 'unknown';
    const salt = env.IP_SALT || 'pmb-visit-salt-202612-7c4e91a3b8';
    const ipHash = await sha256Hex(`${ip}|${salt}`);
    const today = beijingDay(0);
    await env.DB
      .prepare('INSERT OR IGNORE INTO visits (day, ip, ts) VALUES (?1, ?2, ?3)')
      .bind(today, ipHash, Date.now())
      .run();
    // 约 1/25 请求顺手清理 8 天前的明细，表体始终 <1MB，无需额外 Cron
    if (Math.random() < 0.04) {
      await env.DB.prepare('DELETE FROM visits WHERE day < ?1').bind(beijingDay(7)).run();
    }
  }

  return json(await readStats(env.DB));
};
