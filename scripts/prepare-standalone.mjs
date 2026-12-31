// Copies static assets into .next/standalone so it can run exactly like the Docker image.
import { cp, mkdir, access } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const standalone = path.join(root, '.next', 'standalone')
// Vercel builds skip standalone output; nothing to prepare there.
try {
  await access(path.join(standalone, 'server.js'))
} catch {
  console.log('no standalone output (Vercel build), skipping standalone preparation')
  process.exit(0)
}
await mkdir(standalone, { recursive: true })
await cp(path.join(root, '.next', 'static'), path.join(standalone, '.next', 'static'), { recursive: true })
await cp(path.join(root, 'public'), path.join(standalone, 'public'), { recursive: true })
console.log('standalone assets prepared')
