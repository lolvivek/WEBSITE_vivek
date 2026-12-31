import { Pool, type QueryResultRow } from 'pg'

const globalForDb = globalThis as unknown as { __hydraPool?: Pool }

// Serverless (Vercel) runs many short-lived instances, so each instance keeps
// a tiny pool and lets idle clients close. Neon pooled connection strings
// (host contains "-pooler") are the documented default there. A long-lived
// Oracle/Docker process keeps a normal small pool.
function poolConfig(connectionString: string) {
  const serverless = Boolean(process.env.VERCEL)
  let ssl: { rejectUnauthorized: boolean } | undefined
  try {
    const url = new URL(connectionString)
    const host = url.hostname
    const local = host === 'localhost' || host === '127.0.0.1' || host === 'db' || host === 'postgres'
    // Remote Postgres (Neon and friends) requires TLS. Respect an explicit
    // sslmode in the URL; otherwise require verified TLS for remote hosts.
    if (!local && !url.searchParams.has('sslmode')) {
      ssl = { rejectUnauthorized: true }
    }
  } catch {
    // Let pg surface the connection error for a malformed URL.
  }
  return {
    connectionString,
    max: Number(process.env.DB_POOL_MAX || (serverless ? 1 : 5)),
    idleTimeoutMillis: serverless ? 10_000 : 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: serverless,
    ssl,
  }
}

export function getPool(): Pool {
  if (!globalForDb.__hydraPool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) throw new Error('DATABASE_URL is not configured')
    globalForDb.__hydraPool = new Pool(poolConfig(connectionString))
  }
  return globalForDb.__hydraPool
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await getPool().query<T>(text, params)
  return result.rows
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(text, params)
  return rows[0] ?? null
}
