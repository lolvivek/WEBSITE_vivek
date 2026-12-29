// Starts a local PostgreSQL instance for development/testing only.
// Production uses the postgres container in docker-compose.yml.
import EmbeddedPostgres from 'embedded-postgres'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = path.join(root, '.pgdata')
const port = Number(process.env.DEV_DB_PORT || 5433)

export async function startDevDb(options = {}) {
  const dir = options.dataDir || dataDir
  await mkdir(dir, { recursive: true })
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: 'postgres',
    password: 'postgres',
    port: options.port || port,
    persistent: true,
    onLog: () => {},
  })
  try {
    await pg.initialise()
  } catch (err) {
    // Already initialised by a previous run.
    if (!String(err?.message || err).toLowerCase().includes('exists')) {
      // initdb fails on a non-empty directory; continue and try to start.
    }
  }
  await pg.start()
  try {
    await pg.createDatabase('project_hub')
  } catch {
    // Database already exists.
  }
  return pg
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pg = await startDevDb()
  console.log(`Local PostgreSQL running on 127.0.0.1:${port}`)
  console.log(`DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:${port}/project_hub`)
  const stop = async () => { await pg.stop(); process.exit(0) }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}
