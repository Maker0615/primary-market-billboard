// 最小 Cloudflare Pages / D1 类型声明（避免引入 @cloudflare/workers-types 改动依赖锁文件）
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<{ success: boolean }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}
interface D1Database {
  prepare(query: string): D1PreparedStatement;
}
interface PagesFunction<Env = unknown> {
  (context: { request: Request; env: Env; waitUntil: (p: Promise<unknown>) => void }): Promise<Response>;
}
