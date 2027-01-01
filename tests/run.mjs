// End-to-end security and functional test suite.
// Requires: local PostgreSQL on 127.0.0.1:5433 (npm run db:dev) and a production build (npm run build).
// Run: node tests/run.mjs
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { hash as argonHash } from '@node-rs/argon2'
import { TOTP, Secret } from 'otpauth'
import { migrate } from '../scripts/migrate.mjs'
import { seed } from '../scripts/seed.mjs'
import { buildZip, validZip, pngBytes } from './zip-builder.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = 3100
const BASE = `http://127.0.0.1:${PORT}`
const ADMIN_PATH = 'hydra-test-9f3a7c1e5b2d'
const SETUP_TOKEN = 'test-setup-token-0123456789abcdef'
const APP_SECRET = 'test-app-secret-0123456789abcdef0123456789abcdef'
const DB_ADMIN_URL = process.env.TEST_PG_ADMIN_URL || 'postgresql://postgres:postgres@127.0.0.1:5433/postgres'
const TEST_DB_URL = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5433/project_hydra_test'
const STORAGE_DIR = path.join(root, '.test-storage')
const BLOB_MOCK_DIR = path.join(root, '.test-blob-mock')

const OWNER = { username: 'owner', password: 'Owner-Passw0rd-2026!x', display: 'Hub Owner' }
const EDITOR = { username: 'editor', password: 'Editor-Passw0rd-2026!x', display: 'Hub Editor' }

let passed = 0
let failed = 0
const failures = []
const results = []

function assert(cond, msg = 'assertion failed') {
  if (!cond) throw new Error(msg)
}
function eq(actual, expected, msg = 'values differ') {
  if (actual !== expected) throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}
async function test(name, fn) {
  try {
    await fn()
    passed++
    results.push({ name, ok: true })
    console.log(`  PASS  ${name}`)
  } catch (err) {
    failed++
    const message = err instanceof Error ? err.message : String(err)
    failures.push({ name, message })
    results.push({ name, ok: false, message })
    console.log(`  FAIL  ${name}\n        ${message}`)
  }
}
function section(title) {
  console.log(`\n=== ${title} ===`)
}

// ---------- HTTP client with cookie jar ----------
function makeClient() {
  const jar = new Map()
  return {
    jar,
    cookieHeader() {
      return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    },
    async raw(method, urlPath, { body, headers = {}, csrf = true } = {}) {
      const h = { ...headers }
      if (jar.size) h.cookie = this.cookieHeader()
      if (csrf && jar.has('hydra_csrf') && !('x-csrf-token' in h)) h['x-csrf-token'] = jar.get('hydra_csrf')
      const res = await fetch(BASE + urlPath, { method, headers: h, body, redirect: 'manual' })
      this.storeCookies(res.headers.getSetCookie())
      return res
    },
    async req(method, urlPath, { json, body: rawBody, headers = {}, csrf = true, cookies = true } = {}) {
      const h = { ...headers }
      if (cookies && jar.size) h.cookie = this.cookieHeader()
      let body = rawBody
      if (json !== undefined) {
        h['content-type'] = 'application/json'
        body = JSON.stringify(json)
      }
      if (csrf && jar.has('hydra_csrf') && !('x-csrf-token' in h)) h['x-csrf-token'] = jar.get('hydra_csrf')
      const res = await fetch(BASE + urlPath, { method, headers: h, body, redirect: 'manual' })
      const setCookies = res.headers.getSetCookie()
      this.storeCookies(setCookies)
      const text = await res.text()
      let data = null
      try { data = JSON.parse(text) } catch { /* not json */ }
      return { status: res.status, headers: res.headers, setCookies, text, data }
    },
    storeCookies(setCookies = []) {
      for (const sc of setCookies) {
        const [pair] = sc.split(';')
        const idx = pair.indexOf('=')
        const k = pair.slice(0, idx).trim()
        const v = pair.slice(idx + 1)
        if (!v) jar.delete(k)
        else jar.set(k, v)
      }
    },
  }
}

function totpCode(secretBase32) {
  return new TOTP({ issuer: 'HYDRA', label: OWNER.username, algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secretBase32) }).generate()
}

function encryptTestSecret(plain, secret = APP_SECRET) {
  const key = crypto.createHash('sha256').update(secret).digest()
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString('base64')
}

function cookieAttr(setCookies, name) {
  return setCookies.find((c) => c.startsWith(`${name}=`)) || ''
}

async function login(client, username, password, codeFn, ip = '198.51.100.10') {
  const r1 = await client.req('POST', '/api/auth/login', { json: { username, password }, headers: { 'x-forwarded-for': ip } })
  if (r1.data?.step === 'totp') {
    const r2 = await client.req('POST', '/api/auth/2fa', { json: { code: codeFn() }, headers: { 'x-forwarded-for': ip } })
    return { first: r1, final: r2 }
  }
  return { first: r1, final: r1 }
}

function projectPayload(overrides = {}) {
  return {
    slug: 'test-project',
    name: 'Test Project',
    short_description: 'A project created by the automated test suite.',
    description: 'Line one.\nLine two.',
    status: 'in_progress',
    tech_stack: ['TypeScript', 'PostgreSQL'],
    features: ['Feature A', 'Feature B'],
    featured: false,
    version_info: 'Test build',
    install_instructions: 'Step 1. Unzip.\nStep 2. Run.',
    sort_order: 99,
    ...overrides,
  }
}

function assertError(res, status, label) {
  if (res.status !== status) throw new Error(`${label}: expected HTTP ${status}, got ${res.status} (${res.text.slice(0, 200)})`)
}

// ---------- Boot test environment ----------
const adminClient = new pg.Client({ connectionString: DB_ADMIN_URL })
await adminClient.connect()
await adminClient.query(`DROP DATABASE IF EXISTS project_hydra_test WITH (FORCE)`)
await adminClient.query(`CREATE DATABASE project_hydra_test`)
await adminClient.end()
await migrate(TEST_DB_URL)
await seed(TEST_DB_URL)
await fs.rm(STORAGE_DIR, { recursive: true, force: true })

const db = new pg.Client({ connectionString: TEST_DB_URL })
await db.connect()

let server = null
let serverLog = ''
function startServer(extraEnv = {}) {
  serverLog = ''
  server = spawn(process.execPath, ['.next/standalone/server.js'], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOSTNAME: '127.0.0.1',
      PORT: String(PORT),
      DATABASE_URL: TEST_DB_URL,
      STORAGE_DIR,
      ADMIN_PATH,
      SETUP_TOKEN,
      APP_SECRET,
      COOKIE_SECURE: 'false',
      SESSION_IDLE_MINUTES: '30',
      SESSION_ABSOLUTE_HOURS: '12',
      MAX_ZIP_MB: '1',
      MAX_IMAGE_MB: '1',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  server.stdout.on('data', (d) => { serverLog += d })
  server.stderr.on('data', (d) => { serverLog += d })
  return server
}

async function waitReady() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${BASE}/api/health`)
      if (res.ok) return true
    } catch { /* not ready */ }
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}

async function stopServer() {
  if (server && !server.killed) {
    server.kill()
    await new Promise((r) => setTimeout(r, 700))
  }
}
process.on('exit', () => { try { server?.kill() } catch { /* ignore */ } })

startServer()
if (!(await waitReady())) {
  console.error('Server did not start. Log:\n' + serverLog.slice(-3000))
  process.exit(1)
}

const owner = makeClient()
const project = {}
const download = {}
const version = {}
let ownerTotpSecret = ''
let recoveryCodes = []

try {
  // =========================================================
  section('Website')
  await test('Homepage returns 200 with hero, all 4 seeded projects and download section', async () => {
    const res = await owner.req('GET', '/')
    eq(res.status, 200)
    for (const name of ['PRITHVI', 'OmniVault', 'E-book Generator', 'Minecraft Mods and Modpacks']) {
      assert(res.text.includes(name), `homepage missing project ${name}`)
    }
    assert(res.text.includes('Every project. One catalogue.'), 'hero title missing')
    assert(res.text.includes('HYDRA'), 'HYDRA branding missing')
    assert(res.text.includes('href="/downloads"'), 'downloads section/nav missing')
    assert(res.text.includes('id="latest-releases"'), 'latest releases section missing')
    assert(res.text.includes('id="about"'), 'about section missing')
    assert(res.text.includes('id="contact"'), 'contact section missing')
    assert(res.text.includes('crew-stage'), 'crew badge stage missing')
    assert(res.text.includes('crew-depth'), 'three.js depth canvas missing')
    assert(res.text.includes('crew-dawn'), 'scroll dawn overlay missing')
    assert(res.text.includes('crew-title-word'), 'staggered title words missing')
    assert(res.text.includes('crew-badge'), 'crew project badges missing')
    assert(res.text.includes('/crew/strap-loop.svg'), 'drawn strap resource missing')
    const strap = await owner.req('GET', '/crew/strap-loop.svg')
    eq(strap.status, 200)
    assert(
      strap.text.includes('viewBox="0 -1440 216 1800"'),
      'strap asset must run far above the rig so no tip shows',
    )
    assert(res.text.includes('/crew/metal-hook.svg'), 'drawn metal hook resource missing')
    assert(res.text.includes('crew-unit'), 'hanging unit wrapper missing')
    assert(res.text.includes('crew-magnet'), 'magnetic badge layer missing')
    assert(res.text.includes('crew-slot'), 'badge slot missing')
    assert(res.text.includes('crew-expand-panel'), 'expanded badge panel missing')
    assert(res.text.includes('crew-search'), 'expanding project search missing')
    assert(res.text.includes('crew-search-feedback'), 'real-time search feedback missing')
    assert(res.text.includes('crew-progress'), 'connected scroll progress missing')
    assert(res.text.includes('crew-expand-skeleton'), 'panel skeleton handoff missing')
    assert(res.text.includes('Swipe sideways to switch project'), 'panel swipe hint missing')
    assert(res.text.includes('theme-toggle'), 'animated theme toggle missing')
    assert(res.text.includes('crew-tabs'), 'panel project tabs missing')
    assert(res.text.includes('crew-skeleton-face'), 'skeleton badge face missing')
    assert(res.text.includes('crew-skel-cover'), 'skeleton cover placeholder missing')
    assert(res.text.includes('Pause sway'), 'sway pause control missing')
    assert(res.text.includes('Open project'), 'expanded panel open link missing')
    for (const slug of ['prithvi', 'omnivault', 'ebook-generator', 'minecraft-forge-modpack']) {
      assert(res.text.includes(`href="/projects/${slug}"`), `badge does not open /projects/${slug}`)
    }
  })

  await test('Homepage does not expose the admin path or fake download links', async () => {
    const res = await owner.req('GET', '/')
    assert(!res.text.includes(ADMIN_PATH), 'admin path leaked in homepage HTML')
    assert(!res.text.includes('/api/download/'), 'seeded homepage shows download links without published files')
    assert(res.text.includes('No releases published yet'), 'expected empty releases state')
    assert(!/href="\/admin/.test(res.text), 'obvious admin link present')
  })

  await test('Homepage has no fake download counters', async () => {
    const res = await owner.req('GET', '/')
    assert(!/downloads?\s*:\s*\d+/i.test(res.text), 'unexpected download count text')
  })

  await test('Project detail page renders seeded project with honest status', async () => {
    const res = await owner.req('GET', '/projects/prithvi')
    eq(res.status, 200)
    assert(res.text.includes('PRITHVI'), 'project name missing')
    assert(res.text.includes('In development'), 'status label missing')
    assert(res.text.includes('No public download yet'), 'empty download state missing')
    assert(res.text.includes('No screenshots published yet'), 'empty screenshot state missing')
    assert(!res.text.includes('/api/download/'), 'download link present without published build')
  })

  await test('Unknown project returns 404', async () => {
    const res = await owner.req('GET', '/projects/does-not-exist')
    eq(res.status, 404)
  })

  await test('Downloads page returns 200 with empty state', async () => {
    const res = await owner.req('GET', '/downloads')
    eq(res.status, 200)
    assert(res.text.includes('No public downloads yet'), 'empty state missing')
  })

  await test('Theme toggle and no-flash theme script are present', async () => {
    const res = await owner.req('GET', '/')
    assert(res.text.includes('hydra-theme'), 'theme boot script missing')
    assert(res.text.includes('Switch to light theme'), 'theme toggle missing')
    assert(res.text.includes('data-theme="dark"'), 'dark default missing')
  })

  await test('Security headers and nonce-based CSP are sent', async () => {
    const res = await owner.req('GET', '/')
    const csp = res.headers.get('content-security-policy') || ''
    assert(csp.includes("default-src 'self'"), 'CSP default-src missing')
    assert(csp.includes("script-src 'self' 'nonce-"), 'CSP script nonce missing')
    assert(csp.includes("'strict-dynamic'"), 'strict-dynamic missing')
    assert(csp.includes("object-src 'none'"), 'object-src none missing')
    assert(csp.includes("frame-ancestors 'none'"), 'frame-ancestors missing')
    eq(res.headers.get('x-content-type-options'), 'nosniff')
    eq(res.headers.get('x-frame-options'), 'DENY')
    assert((res.headers.get('referrer-policy') || '').includes('strict-origin'), 'referrer policy missing')
    assert((res.headers.get('permissions-policy') || '').includes('camera=()'), 'permissions policy missing')
    const nonce = csp.match(/'nonce-([^']+)'/)?.[1]
    assert(nonce && res.text.includes(`nonce="${nonce}"`), 'nonce not applied to script tags')
    eq(res.headers.get('x-powered-by'), null)
  })

  await test('Obvious admin paths are not present', async () => {
    for (const p of ['/admin', '/administrator', '/dashboard']) {
      const res = await owner.req('GET', p)
      eq(res.status, 404, `path ${p}`)
    }
  })

  await test('Private storage directory is outside public webroot', async () => {
    const pub = await fs.readdir(path.join(root, 'public'))
    assert(!pub.includes('.storage') && !pub.includes('covers') && !pub.includes('downloads'), 'public folder contains storage')
    assert(!STORAGE_DIR.startsWith(path.join(root, 'public')), 'storage dir inside public')
  })

  // =========================================================
  section('Admin authentication')
  const anon = makeClient()
  const setupRes = {}
  await test('Secret admin route redirects to setup before any admin exists', async () => {
    const res = await anon.req('GET', `/${ADMIN_PATH}`)
    assert(res.status === 307 || res.status === 308, `expected redirect, got ${res.status}`)
    assert((res.headers.get('location') || '').includes(`/${ADMIN_PATH}/setup`), 'redirect target wrong')
    const page = await anon.req('GET', `/${ADMIN_PATH}/setup`)
    eq(page.status, 200)
    assert(page.text.includes('First-time setup'), 'setup page not rendered')
  })

  await test('Setup rejects an incorrect setup token', async () => {
    const res = await anon.req('POST', '/api/auth/setup', { json: { setup_token: 'wrong-token', username: OWNER.username, display_name: OWNER.display, password: OWNER.password } })
    assertError(res, 401, 'bad setup token')
    const n = await db.query('SELECT count(*) AS n FROM admins')
    eq(Number(n.rows[0].n), 0, 'admin should not exist')
  })

  await test('Setup rejects a weak password', async () => {
    const res = await anon.req('POST', '/api/auth/setup', { json: { setup_token: SETUP_TOKEN, username: OWNER.username, display_name: OWNER.display, password: 'short' } })
    assertError(res, 400, 'weak password')
  })

  await test('Setup rejects cross-origin requests', async () => {
    const res = await anon.req('POST', '/api/auth/setup', {
      headers: { origin: 'https://evil.example' },
      json: { setup_token: SETUP_TOKEN, username: OWNER.username, display_name: OWNER.display, password: OWNER.password },
    })
    assertError(res, 403, 'cross-origin setup')
  })

  await test('First-admin setup succeeds with correct token and stores an Argon2id hash', async () => {
    const res = await owner.req('POST', '/api/auth/setup', { json: { setup_token: SETUP_TOKEN, username: OWNER.username, display_name: OWNER.display, password: OWNER.password } })
    eq(res.status, 200, res.text)
    eq(res.data.ok, true)
    const row = (await db.query(`SELECT password_hash, totp_enabled FROM admins WHERE username = $1`, [OWNER.username])).rows[0]
    assert(row, 'admin row missing')
    assert(row.password_hash.startsWith('$argon2id$'), 'password is not an Argon2id hash')
    assert(!row.password_hash.includes(OWNER.password), 'plaintext password stored')
    eq(row.totp_enabled, false)
    const sessionCookie = cookieAttr(res.setCookies, 'hydra_session')
    assert(sessionCookie.includes('HttpOnly'), 'session cookie is not HttpOnly')
    assert(/samesite=lax/i.test(sessionCookie), `session cookie SameSite is not Lax: ${sessionCookie}`)
  })

  await test('Setup cannot run a second time', async () => {
    const other = makeClient()
    const res = await other.req('POST', '/api/auth/setup', { json: { setup_token: SETUP_TOKEN, username: 'second', display_name: 'Second', password: 'Second-Passw0rd-2026!x' } })
    assertError(res, 409, 'second setup')
    const page = await owner.req('GET', `/${ADMIN_PATH}/setup`)
    assert(page.status === 307 || page.status === 308, 'setup URL should redirect after init')
  })

  await test('Admin APIs are blocked until 2FA enrollment is complete', async () => {
    const res = await owner.req('GET', '/api/admin/projects')
    assertError(res, 403, 'api before 2FA')
    assert(res.text.includes('Two-factor'), 'expected 2FA message')
  })

  await test('2FA enrollment issues a TOTP secret and QR code', async () => {
    const res = await owner.req('POST', '/api/auth/enroll', { json: { action: 'begin' } })
    eq(res.status, 200, res.text)
    assert(/^[A-Z2-7]{16,}$/.test(res.data.secret), 'secret format unexpected')
    assert(res.data.qr.startsWith('data:image/png;base64,'), 'QR code missing')
    assert(res.data.uri.startsWith('otpauth://totp/'), 'otpauth URI missing')
    ownerTotpSecret = res.data.secret
    const row = (await db.query(`SELECT totp_secret FROM admins WHERE username = $1`, [OWNER.username])).rows[0]
    assert(row.totp_secret && row.totp_secret !== ownerTotpSecret, 'TOTP secret stored in plaintext')
  })

  await test('2FA enrollment rejects an incorrect code', async () => {
    const res = await owner.req('POST', '/api/auth/enroll', { json: { action: 'confirm', code: '000000' } })
    assert(res.status === 400 || res.status === 200, 'unexpected status')
    if (res.status === 200) throw new Error('unexpectedly accepted 000000 as valid code')
  })

  await test('2FA enrollment confirms a valid code and returns single-use recovery codes', async () => {
    const res = await owner.req('POST', '/api/auth/enroll', { json: { action: 'confirm', code: totpCode(ownerTotpSecret) } })
    eq(res.status, 200, res.text)
    eq(res.data.recovery_codes.length, 8, 'recovery code count')
    recoveryCodes = res.data.recovery_codes
    const row = (await db.query(`SELECT totp_enabled, recovery_code_hashes FROM admins WHERE username = $1`, [OWNER.username])).rows[0]
    eq(row.totp_enabled, true)
    assert(!JSON.stringify(row.recovery_code_hashes).includes(recoveryCodes[0]), 'recovery codes stored in plaintext')
  })

  await test('Dashboard renders after 2FA setup', async () => {
    const res = await owner.req('GET', `/${ADMIN_PATH}`)
    eq(res.status, 200)
    assert(res.text.includes('Admin dashboard'), 'dashboard shell missing')
    assert(res.text.includes('Projects'), 'dashboard tabs missing')
  })

  await test('Logout requires CSRF and invalidates the server-side session', async () => {
    const savedJar = new Map(owner.jar)
    const bad = await owner.req('POST', '/api/auth/logout', { csrf: false })
    assertError(bad, 403, 'logout without csrf')
    const ok = await owner.req('POST', '/api/auth/logout')
    eq(ok.status, 200)
    owner.jar.clear()
    for (const [k, v] of savedJar) owner.jar.set(k, v)
    const after = await owner.req('GET', '/api/admin/projects')
    assertError(after, 401, 'api with logged-out session')
    owner.jar.clear()
  })

  await test('Secret admin route shows login form when unauthenticated', async () => {
    const res = await anon.req('GET', `/${ADMIN_PATH}`)
    eq(res.status, 200)
    assert(res.text.includes('Sign in'), 'login form missing')
  })

  await test('Login rejects a wrong password with a generic error', async () => {
    const c = makeClient()
    const res = await c.req('POST', '/api/auth/login', { json: { username: OWNER.username, password: 'Wrong-Passw0rd-2026!x' }, headers: { 'x-forwarded-for': '198.51.100.20' } })
    assertError(res, 401, 'wrong password')
    assert(res.data.error === 'Invalid username or password', 'error message should be generic')
  })

  await test('Login rejects an unknown username with the same generic error', async () => {
    const c = makeClient()
    const res = await c.req('POST', '/api/auth/login', { json: { username: 'nobody', password: 'Wrong-Passw0rd-2026!x' }, headers: { 'x-forwarded-for': '198.51.100.20' } })
    assertError(res, 401, 'unknown user')
    assert(res.data.error === 'Invalid username or password', 'error message should be generic')
  })

  await test('Repeated failed logins trigger a temporary lockout (429 + Retry-After)', async () => {
    // Earlier tests created failed attempts for this username; start from a clean slate.
    await db.query('DELETE FROM login_attempts')
    const c = makeClient()
    const ip = '203.0.113.77'
    for (let i = 0; i < 5; i++) {
      const r = await c.req('POST', '/api/auth/login', { json: { username: OWNER.username, password: 'Wrong-Passw0rd-2026!x' }, headers: { 'x-forwarded-for': ip } })
      assertError(r, 401, `failure ${i + 1}`)
    }
    const locked = await c.req('POST', '/api/auth/login', { json: { username: OWNER.username, password: OWNER.password }, headers: { 'x-forwarded-for': ip } })
    assertError(locked, 429, 'locked login')
    assert(Number(locked.headers.get('retry-after')) > 0, 'Retry-After header missing')
    const row = (await db.query(`SELECT count(*) AS n FROM login_attempts WHERE ip = $1 AND success = false`, [ip])).rows[0]
    assert(Number(row.n) >= 5, 'failed attempts not recorded')
    // Clear the test lockout so later tests can sign in.
    await db.query('DELETE FROM login_attempts')
  })

  await test('Valid password moves to the TOTP step and sets an HttpOnly challenge cookie', async () => {
    const c = makeClient()
    const res = await c.req('POST', '/api/auth/login', { json: { username: OWNER.username, password: OWNER.password }, headers: { 'x-forwarded-for': '198.51.100.10' } })
    eq(res.status, 200, res.text)
    eq(res.data.step, 'totp')
    assert(!c.jar.has('hydra_session'), 'session must not exist before TOTP')
    const challenge = cookieAttr(res.setCookies, 'hydra_2fa')
    assert(challenge.includes('HttpOnly'), 'challenge cookie not HttpOnly')
    assert(/samesite=strict/i.test(challenge), 'challenge cookie not SameSite=Strict')
  })

  await test('TOTP endpoint rejects an incorrect code', async () => {
    const c = makeClient()
    await c.req('POST', '/api/auth/login', { json: { username: OWNER.username, password: OWNER.password }, headers: { 'x-forwarded-for': '198.51.100.11' } })
    const bad = await c.req('POST', '/api/auth/2fa', { json: { code: '000000' }, headers: { 'x-forwarded-for': '198.51.100.11' } })
    assert(bad.status === 401, `expected 401, got ${bad.status}`)
    assert(!c.jar.has('hydra_session'), 'session created with bad TOTP')
  })

  await test('TOTP endpoint rejects requests without a challenge cookie', async () => {
    const c = makeClient()
    const res = await c.req('POST', '/api/auth/2fa', { json: { code: '123456' } })
    assertError(res, 401, '2fa without challenge')
  })

  await test('Correct TOTP completes login and rotates to a fresh session', async () => {
    const c = makeClient()
    const { first, final } = await login(c, OWNER.username, OWNER.password, () => totpCode(ownerTotpSecret), '198.51.100.12')
    eq(first.data.step, 'totp')
    eq(final.status, 200, final.text)
    assert(c.jar.has('hydra_session'), 'session cookie missing')
    assert(!c.jar.has('hydra_2fa'), 'challenge cookie not cleared')
    for (const [k, v] of c.jar) owner.jar.set(k, v)
    const me = await owner.req('GET', '/api/admin/projects')
    eq(me.status, 200, 'session not accepted')
  })

  await test('Recovery code signs in once and is then consumed', async () => {
    const c = makeClient()
    await c.req('POST', '/api/auth/login', { json: { username: OWNER.username, password: OWNER.password }, headers: { 'x-forwarded-for': '198.51.100.13' } })
    const res = await c.req('POST', '/api/auth/2fa', { json: { code: recoveryCodes[0] }, headers: { 'x-forwarded-for': '198.51.100.13' } })
    eq(res.status, 200, res.text)
    assert(c.jar.has('hydra_session'), 'no session after recovery code')
    const again = makeClient()
    await again.req('POST', '/api/auth/login', { json: { username: OWNER.username, password: OWNER.password }, headers: { 'x-forwarded-for': '198.51.100.14' } })
    const res2 = await again.req('POST', '/api/auth/2fa', { json: { code: recoveryCodes[0] }, headers: { 'x-forwarded-for': '198.51.100.14' } })
    assertError(res2, 401, 'reused recovery code')
    const row = (await db.query(`SELECT recovery_code_hashes FROM admins WHERE username = $1`, [OWNER.username])).rows[0]
    eq(row.recovery_code_hashes.length, 7, 'recovery code was not consumed')
  })

  // =========================================================
  section('Session security')
  await test('Expired session is rejected (401)', async () => {
    const c = makeClient()
    await login(c, OWNER.username, OWNER.password, () => totpCode(ownerTotpSecret), '198.51.100.15')
    const token = c.jar.get('hydra_session')
    const hash = crypto.createHash('sha256').update(token).digest('hex')
    await db.query(`UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE token_hash = $1`, [hash])
    const res = await c.req('GET', '/api/admin/projects')
    assertError(res, 401, 'expired session')
  })

  await test('Idle session is rejected and revoked after inactivity timeout', async () => {
    const c = makeClient()
    await login(c, OWNER.username, OWNER.password, () => totpCode(ownerTotpSecret), '198.51.100.16')
    const token = c.jar.get('hydra_session')
    const hash = crypto.createHash('sha256').update(token).digest('hex')
    await db.query(`UPDATE sessions SET last_seen_at = now() - interval '31 minutes' WHERE token_hash = $1`, [hash])
    const res = await c.req('GET', '/api/admin/projects')
    assertError(res, 401, 'idle session')
    const row = (await db.query(`SELECT revoked_at FROM sessions WHERE token_hash = $1`, [hash])).rows[0]
    assert(row.revoked_at, 'idle session was not revoked')
  })

  await test('Random or malformed session tokens are rejected', async () => {
    const c = makeClient()
    c.jar.set('hydra_session', 'a'.repeat(64))
    c.jar.set('hydra_csrf', 'b'.repeat(64))
    const res = await c.req('GET', '/api/admin/projects')
    assertError(res, 401, 'random token')
  })

  // =========================================================
  section('Server-side authorization & CSRF')
  await test('Unauthenticated admin APIs return 401', async () => {
    const c = makeClient()
    const calls = [
      ['GET', '/api/admin/projects'],
      ['POST', '/api/admin/projects'],
      ['PATCH', '/api/admin/projects/00000000-0000-0000-0000-000000000000'],
      ['DELETE', '/api/admin/projects/00000000-0000-0000-0000-000000000000'],
      ['POST', '/api/admin/projects/00000000-0000-0000-0000-000000000000/cover'],
      ['GET', '/api/admin/downloads'],
      ['POST', '/api/admin/downloads'],
      ['DELETE', '/api/admin/versions/00000000-0000-0000-0000-000000000000'],
      ['GET', '/api/admin/content'],
      ['PUT', '/api/admin/settings'],
      ['POST', '/api/admin/announcements'],
      ['GET', '/api/admin/security'],
      ['POST', '/api/admin/security/password'],
      ['DELETE', '/api/admin/security/sessions'],
    ]
    for (const [method, url] of calls) {
      const res = await c.req(method, url, method === 'GET' ? {} : { json: {} })
      assertError(res, 401, `${method} ${url}`)
    }
  })

  await test('Authenticated mutations without a CSRF token return 403', async () => {
    const res = await owner.req('POST', '/api/admin/projects', { json: projectPayload(), csrf: false })
    assertError(res, 403, 'missing csrf')
    assert(res.text.includes('CSRF'), 'expected CSRF error')
  })

  await test('Authenticated mutations with a wrong CSRF token return 403', async () => {
    const res = await owner.req('POST', '/api/admin/projects', { json: projectPayload(), headers: { 'x-csrf-token': 'f'.repeat(64) } })
    assertError(res, 403, 'wrong csrf')
  })

  await test('CSRF header without the CSRF cookie returns 403', async () => {
    const c = makeClient()
    for (const [k, v] of owner.jar) c.jar.set(k, v)
    c.jar.delete('hydra_csrf')
    const res = await c.req('POST', '/api/admin/projects', { json: projectPayload(), headers: { 'x-csrf-token': owner.jar.get('hydra_csrf') } })
    assertError(res, 403, 'csrf cookie missing')
  })

  await test('Cross-origin admin mutation is rejected even with valid CSRF token', async () => {
    const res = await owner.req('POST', '/api/admin/projects', { json: projectPayload(), headers: { origin: 'https://evil.example' } })
    assertError(res, 403, 'cross-origin admin post')
  })

  // =========================================================
  section('Projects, uploads & content')
  await test('Create project succeeds and validates input', async () => {
    const bad = await owner.req('POST', '/api/admin/projects', { json: projectPayload({ slug: 'Bad Slug!!' }) })
    assertError(bad, 400, 'invalid slug')
    const created = await owner.req('POST', '/api/admin/projects', { json: projectPayload() })
    eq(created.status, 201, created.text)
    project.id = created.data.project.id
    eq(created.data.project.slug, 'test-project')
    const dup = await owner.req('POST', '/api/admin/projects', { json: projectPayload() })
    assertError(dup, 409, 'duplicate slug')
    const page = await owner.req('GET', '/projects/test-project')
    eq(page.status, 200)
    assert(page.text.includes('Feature A'), 'feature missing on detail page')
  })

  await test('Project update persists changes', async () => {
    const res = await owner.req('PATCH', `/api/admin/projects/${project.id}`, { json: { name: 'Test Project Renamed', status: 'beta', featured: false } })
    eq(res.status, 200, res.text)
    eq(res.data.project.name, 'Test Project Renamed')
    eq(res.data.project.status, 'beta')
  })

  await test('Output encoding: script tags in project names are escaped on public pages', async () => {
    const xss = await owner.req('POST', '/api/admin/projects', { json: projectPayload({ slug: 'xss-test', name: '<script>alert("xss")</script>', featured: true }) })
    eq(xss.status, 201, xss.text)
    const home = await owner.req('GET', '/')
    assert(!home.text.includes('<script>alert("xss")</script>'), 'raw script tag rendered')
    assert(home.text.includes('&lt;script&gt;'), 'escaped output missing')
    const del = await owner.req('DELETE', `/api/admin/projects/${xss.data.project.id}`)
    eq(del.status, 200)
  })

  let coverUrl = ''
  await test('Cover upload accepts a real PNG and serves it publicly', async () => {
    const fd = new FormData()
    fd.append('file', new Blob([pngBytes()], { type: 'image/png' }), '../../evil name.png')
    const res = await owner.req('POST', `/api/admin/projects/${project.id}/cover`, { body: fd })
    eq(res.status, 200, res.text)
    coverUrl = res.data.cover_url
    assert(/^\/api\/media\/covers\/[a-f0-9-]{36}\.png$/.test(coverUrl), `unexpected cover URL: ${coverUrl}`)
    assert(!coverUrl.includes('evil'), 'client filename used in storage path')
    const img = await fetch(BASE + coverUrl)
    eq(img.status, 200)
    eq(img.headers.get('content-type'), 'image/png')
    eq(img.headers.get('x-content-type-options'), 'nosniff')
  })

  await test('Cover upload rejects wrong file types even with an image extension', async () => {
    const fd = new FormData()
    fd.append('file', new Blob(['<svg onload=alert(1)>'], { type: 'image/png' }), 'cover.png')
    const res = await owner.req('POST', `/api/admin/projects/${project.id}/cover`, { body: fd })
    assertError(res, 415, 'fake png')
  })

  await test('Cover upload rejects oversized images (413)', async () => {
    const big = Buffer.concat([pngBytes(), Buffer.alloc(1.2 * 1024 * 1024, 1)])
    const fd = new FormData()
    fd.append('file', new Blob([big], { type: 'image/png' }), 'big.png')
    const res = await owner.req('POST', `/api/admin/projects/${project.id}/cover`, { body: fd })
    assertError(res, 413, 'oversized image')
  })

  await test('Screenshot upload and delete manage files correctly', async () => {
    const fd = new FormData()
    fd.append('file', new Blob([pngBytes()], { type: 'image/png' }), 'screen.png')
    fd.append('caption', 'Main screen')
    const res = await owner.req('POST', `/api/admin/projects/${project.id}/screenshots`, { body: fd })
    eq(res.status, 201, res.text)
    const url = res.data.screenshot.image_url
    eq((await fetch(BASE + url)).status, 200)
    const del = await owner.req('DELETE', `/api/admin/screenshots/${res.data.screenshot.id}`)
    eq(del.status, 200)
    eq((await fetch(BASE + url)).status, 404, 'file still served after delete')
  })

  await test('Media route rejects traversal and non-image paths', async () => {
    for (const p of [
      '/api/media/covers/..%2F..%2Fpackage.json',
      '/api/media/covers/not-a-key.png',
      '/api/media/downloads/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.zip',
      '/api/media/screenshots/../../.env',
    ]) {
      const res = await fetch(BASE + p)
      assert(res.status === 404 || res.status === 400, `${p} returned ${res.status}`)
    }
  })

  await test('Website settings update and appear on the homepage', async () => {
    const content = await owner.req('GET', '/api/admin/content')
    eq(content.status, 200)
    const original = content.data.settings
    const updated = { ...original, hero_title: 'TEST HERO TITLE', site_title: 'TEST HUB' }
    const res = await owner.req('PUT', '/api/admin/settings', { json: updated })
    eq(res.status, 200, res.text)
    const home = await owner.req('GET', '/')
    assert(home.text.includes('TEST HERO TITLE'), 'updated hero title not shown')
    await owner.req('PUT', '/api/admin/settings', { json: original })
  })

  await test('Announcements can be created, published and deleted', async () => {
    const res = await owner.req('POST', '/api/admin/announcements', { json: { title: 'Test Notice', body: 'Body text', is_published: true } })
    eq(res.status, 201, res.text)
    const id = res.data.announcement.id
    const home = await owner.req('GET', '/')
    assert(home.text.includes('Test Notice'), 'published announcement missing')
    const del = await owner.req('DELETE', `/api/admin/announcements/${id}`)
    eq(del.status, 200)
    const home2 = await owner.req('GET', '/')
    assert(!home2.text.includes('Test Notice'), 'deleted announcement still shown')
  })

  await test('Project changelog entries appear on the project page and can be deleted', async () => {
    const res = await owner.req('POST', '/api/admin/changelogs', { json: { project_id: project.id, version: '0.9.0', title: 'Test changelog entry', body: 'Notes', released_at: '2026-12-29', is_published: true } })
    eq(res.status, 201, res.text)
    const id = res.data.changelog.id
    const page = await owner.req('GET', '/projects/test-project')
    assert(page.text.includes('Test changelog entry'), 'changelog missing on project page')
    const del = await owner.req('DELETE', `/api/admin/changelogs/${id}`)
    eq(del.status, 200)
  })

  // =========================================================
  section('Download system & upload security')
  let prithviId = ''
  await test('Download item can be created for a project', async () => {
    const projects = await owner.req('GET', '/api/admin/projects')
    prithviId = projects.data.projects.find((p) => p.slug === 'prithvi').id
    const res = await owner.req('POST', '/api/admin/downloads', { json: { project_id: prithviId, title: 'PRITHVI test build', description: 'Test download item', platform: 'Windows', is_published: true, sort_order: 1 } })
    eq(res.status, 201, res.text)
    download.id = res.data.download.id
  })

  await test('ZIP upload requires authentication and CSRF', async () => {
    const c = makeClient()
    const zip = validZip()
    const unauth = await c.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29`, { body: zip, headers: { 'x-file-name': 'a.zip', 'content-type': 'application/zip' }, csrf: false })
    assertError({ status: unauth.status, text: '' }, 401, 'unauth zip upload')
    const noCsrf = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29`, { body: zip, headers: { 'x-file-name': 'a.zip', 'content-type': 'application/zip' }, csrf: false })
    assertError({ status: noCsrf.status, text: '' }, 403, 'csrf-less zip upload')
  })

  await test('ZIP upload rejects non-ZIP content named .zip', async () => {
    const res = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29`, { body: Buffer.from('this is not a zip file at all, just text padding......'), headers: { 'x-file-name': 'pack.zip', 'content-type': 'application/zip' } })
    assertError({ status: res.status, text: await res.text() }, 400, 'invalid zip')
  })

  await test('ZIP upload rejects non-.zip filenames', async () => {
    const res = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29`, { body: validZip(), headers: { 'x-file-name': 'pack.exe', 'content-type': 'application/zip' } })
    assertError({ status: res.status, text: await res.text() }, 415, 'exe upload')
  })

  await test('ZIP upload rejects oversized files (413)', async () => {
    const big = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(1.1 * 1024 * 1024, 0x41)])
    const res = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29`, { body: big, headers: { 'x-file-name': 'big.zip', 'content-type': 'application/zip' } })
    assertError({ status: res.status, text: await res.text() }, 413, 'oversized zip')
  })

  await test('ZIP upload rejects path traversal entries', async () => {
    const zip = buildZip([{ name: '../../evil.txt', data: 'x' }])
    const res = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29`, { body: zip, headers: { 'x-file-name': 'trav.zip', 'content-type': 'application/zip' } })
    const body = await res.json()
    assertError({ status: res.status, text: JSON.stringify(body) }, 400, 'traversal zip')
    assert((body.error || '').includes('unsafe path'), `unexpected error: ${body.error}`)
  })

  await test('ZIP upload rejects a ZIP bomb by declared compression ratio', async () => {
    const zip = buildZip([{ name: 'bomb.bin', data: Buffer.from('A'), declaredUncompressed: 600 * 1024 * 1024, declaredCompressed: 1024 }])
    const res = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29`, { body: zip, headers: { 'x-file-name': 'bomb.zip', 'content-type': 'application/zip' } })
    const body = await res.json()
    assertError({ status: res.status, text: JSON.stringify(body) }, 400, 'zip bomb')
    assert((body.error || '').includes('ratio'), `unexpected error: ${body.error}`)
  })

  await test('ZIP upload rejects encrypted archives and empty archives', async () => {
    const enc = buildZip([{ name: 'secret.txt', data: 'x', flags: 0x1 }])
    const r1 = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29`, { body: enc, headers: { 'x-file-name': 'enc.zip', 'content-type': 'application/zip' } })
    assertError({ status: r1.status, text: await r1.text() }, 400, 'encrypted zip')
    const empty = buildZip([])
    const r2 = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29`, { body: empty, headers: { 'x-file-name': 'empty.zip', 'content-type': 'application/zip' } })
    assertError({ status: r2.status, text: await r2.text() }, 400, 'empty zip')
  })

  let zipBytes = null
  await test('Valid ZIP uploads as a private draft with sanitised name, random storage key and SHA-256', async () => {
    zipBytes = validZip()
    const res = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29&changelog=${encodeURIComponent('First test build')}`, {
      body: zipBytes,
      headers: { 'x-file-name': encodeURIComponent('../../evil name (1).zip'), 'content-type': 'application/zip' },
    })
    const body = await res.json()
    eq(res.status, 201, JSON.stringify(body))
    version.id = body.version.id
    eq(body.version.is_published, false, 'new upload must be a draft')
    assert(!body.version.file_name.includes('/') && !body.version.file_name.includes('..'), `filename not sanitised: ${body.version.file_name}`)
    eq(body.version.file_name, 'evil name (1).zip')
    eq(body.version.file_size_bytes, zipBytes.length)
    eq(body.version.sha256, crypto.createHash('sha256').update(zipBytes).digest('hex'))
    const row = (await db.query(`SELECT storage_key FROM download_versions WHERE id = $1`, [version.id])).rows[0]
    assert(/^[a-f0-9-]{36}\.zip$/.test(row.storage_key), 'storage key is not randomised')
    assert(!row.storage_key.includes('evil'), 'original filename reused in storage key')
    const files = await fs.readdir(path.join(STORAGE_DIR, 'downloads'))
    assert(files.includes(row.storage_key), 'stored file not found in private storage')
  })

  await test('Duplicate version number is rejected', async () => {
    const res = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-29`, { body: validZip(), headers: { 'x-file-name': 'dup.zip', 'content-type': 'application/zip' } })
    assertError({ status: res.status, text: await res.text() }, 409, 'duplicate version')
  })

  await test('Draft version is not downloadable or listed publicly', async () => {
    const dl = await fetch(`${BASE}/api/download/${version.id}`)
    eq(dl.status, 404, 'draft version downloadable')
    const page = await fetch(`${BASE}/downloads`)
    const text = await page.text()
    assert(!text.includes('/api/download/'), 'draft version listed on downloads page')
    const proj = await fetch(`${BASE}/projects/prithvi`)
    const pt = await proj.text()
    assert(!pt.includes('/api/download/'), 'draft version listed on project page')
  })

  await test('Published download item without published versions is still hidden', async () => {
    const res = await owner.req('PATCH', `/api/admin/downloads/${download.id}`, { json: { is_published: true } })
    eq(res.status, 200)
    const page = await (await fetch(`${BASE}/downloads`)).text()
    assert(page.includes('No public downloads yet'), 'download with no published version should stay hidden')
  })

  await test('Publishing a version makes it publicly downloadable with safe headers', async () => {
    const patch = await owner.req('PATCH', `/api/admin/versions/${version.id}`, { json: { is_published: true, is_latest: true, install_instructions: 'Unzip into the game folder.' } })
    eq(patch.status, 200, patch.text)
    const dl = await fetch(`${BASE}/api/download/${version.id}`)
    eq(dl.status, 200)
    eq(dl.headers.get('content-type'), 'application/zip')
    eq(dl.headers.get('x-content-type-options'), 'nosniff')
    assert((dl.headers.get('content-disposition') || '').includes('attachment'), 'not sent as attachment')
    assert((dl.headers.get('cache-control') || '').includes('no-store'), 'download must not be cached')
    const bytes = Buffer.from(await dl.arrayBuffer())
    assert(bytes.equals(zipBytes), 'downloaded bytes differ from upload')
    const page = await (await fetch(`${BASE}/downloads`)).text()
    assert(page.includes('v1.0.0'), 'latest version not displayed')
    assert(page.includes('Unzip into the game folder.'), 'install instructions not displayed')
    assert(page.includes('First test build'), 'changelog not displayed')
    assert(page.includes(`/api/download/${version.id}`), 'download link missing')
  })

  await test('Second version becomes the latest and old version remains available', async () => {
    const zip2 = buildZip([{ name: 'readme.txt', data: 'version two' }])
    const up = await owner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=2.0.0&release_date=2026-12-29&changelog=v2`, { body: zip2, headers: { 'x-file-name': 'pack-v2.zip', 'content-type': 'application/zip' } })
    const body = await up.json()
    eq(up.status, 201, JSON.stringify(body))
    version.id2 = body.version.id
    const patch = await owner.req('PATCH', `/api/admin/versions/${version.id2}`, { json: { is_published: true, is_latest: true } })
    eq(patch.status, 200, patch.text)
    const list = patch.data.downloads
    const item = list.find((d) => d.id === download.id)
    const old = item.all_versions.find((v) => v.id === version.id)
    eq(old.is_latest, false, 'old version still marked latest')
    const page = await (await fetch(`${BASE}/downloads`)).text()
    assert(page.includes('v2.0.0') && page.includes('v1.0.0'), 'both versions should be listed')
    const dl1 = await fetch(`${BASE}/api/download/${version.id}`)
    const dl2 = await fetch(`${BASE}/api/download/${version.id2}`)
    eq(dl1.status, 200, 'old version not downloadable')
    eq(dl2.status, 200, 'new version not downloadable')
  })

  await test('Unpublishing the download item hides all of its versions', async () => {
    await owner.req('PATCH', `/api/admin/downloads/${download.id}`, { json: { is_published: false } })
    eq((await fetch(`${BASE}/api/download/${version.id}`)).status, 404, 'version of unpublished download still served')
    const page = await (await fetch(`${BASE}/projects/prithvi`)).text()
    assert(!page.includes('/api/download/'), 'unpublished download listed on project page')
    await owner.req('PATCH', `/api/admin/downloads/${download.id}`, { json: { is_published: true } })
    eq((await fetch(`${BASE}/api/download/${version.id}`)).status, 200, 'republished download not served')
  })

  await test('Download endpoint rejects malformed ids', async () => {
    eq((await fetch(`${BASE}/api/download/not-a-uuid`)).status, 404)
    eq((await fetch(`${BASE}/api/download/00000000-0000-0000-0000-000000000000`)).status, 404)
  })

  await test('Deleting a version removes its stored file and download link', async () => {
    const row = (await db.query(`SELECT storage_key FROM download_versions WHERE id = $1`, [version.id2])).rows[0]
    const del = await owner.req('DELETE', `/api/admin/versions/${version.id2}`)
    eq(del.status, 200)
    eq((await fetch(`${BASE}/api/download/${version.id2}`)).status, 404)
    const files = await fs.readdir(path.join(STORAGE_DIR, 'downloads'))
    assert(!files.includes(row.storage_key), 'deleted version file still on disk')
    await owner.req('PATCH', `/api/admin/versions/${version.id}`, { json: { is_latest: true } })
  })

  // =========================================================
  section('Roles & permissions')
  await test('Editor role can manage content but gets 403 on owner-only security actions', async () => {
    const secret = new Secret({ size: 20 }).base32
    const pwHash = await argonHash(EDITOR.password, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 })
    await db.query(
      `INSERT INTO admins (username, display_name, password_hash, role_id, totp_secret, totp_enabled)
       VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = 'editor'), $4, true)`,
      [EDITOR.username, EDITOR.display, pwHash, encryptTestSecret(secret)],
    )
    const editor = makeClient()
    const { final } = await login(editor, EDITOR.username, EDITOR.password, () => totpCode(secret), '198.51.100.30')
    eq(final.status, 200, final.text)

    const read = await editor.req('GET', '/api/admin/projects')
    eq(read.status, 200, 'editor should read projects')
    const create = await editor.req('POST', '/api/admin/projects', { json: projectPayload({ slug: 'editor-project' }) })
    eq(create.status, 201, 'editor should create projects')
    const del = await editor.req('DELETE', `/api/admin/projects/${create.data.project.id}`)
    eq(del.status, 200, 'editor should delete projects')

    // Editor has content.write, so homepage settings are allowed for this role.
    const content = await editor.req('GET', '/api/admin/content')
    eq(content.status, 200, 'editor should read content')
    const saveSettings = await editor.req('PUT', '/api/admin/settings', { json: content.data.settings })
    eq(saveSettings.status, 200, 'editor should save content settings')

    // Owner-only security operations must return 403 for an editor.
    const denied = await editor.req('GET', '/api/admin/security')
    assertError(denied, 403, 'editor GET /api/admin/security')
    const deniedDelete = await editor.req('DELETE', '/api/admin/security/sessions')
    assertError(deniedDelete, 403, 'editor DELETE /api/admin/security/sessions')
    const deniedPw = await editor.req('POST', '/api/admin/security/password', { json: { current_password: EDITOR.password, new_password: 'Another-Passw0rd-2026!z' } })
    assertError(deniedPw, 403, 'editor password change')
    const denied2fa = await editor.req('POST', '/api/admin/security/2fa', { json: { action: 'disable', password: EDITOR.password, code: '123456' } })
    assertError(denied2fa, 403, 'editor 2FA change')
    const deniedAdmins = await editor.req('GET', '/api/admin/admins')
    assertError(deniedAdmins, 403, 'editor GET /api/admin/admins')
    const deniedAdminCreate = await editor.req('POST', '/api/admin/admins', { json: { username: 'sneaky', display_name: 'Sneaky', password: 'Sneaky-Passw0rd-2026!x', role: 'owner' } })
    assertError(deniedAdminCreate, 403, 'editor POST /api/admin/admins')
    const deniedAdminUpdate = await editor.req('PATCH', '/api/admin/admins/00000000-0000-0000-0000-000000000000', { json: { role: 'owner' } })
    assertError(deniedAdminUpdate, 403, 'editor PATCH /api/admin/admins')
  })

  // =========================================================
  section('Security management, audit log & session revocation')
  await test('Security overview lists login activity, failed attempts, audit logs and sessions', async () => {
    const probe = makeClient()
    await probe.req('POST', '/api/auth/login', { json: { username: OWNER.username, password: 'Wrong-Passw0rd-2026!x' }, headers: { 'x-forwarded-for': '198.51.100.90' } })
    const res = await owner.req('GET', '/api/admin/security')
    eq(res.status, 200, res.text)
    const { loginAttempts, auditLogs, sessions } = res.data
    assert(loginAttempts.some((a) => a.success === true), 'no successful login recorded')
    assert(loginAttempts.some((a) => a.success === false && a.reason === 'bad_password'), 'no failed password attempt recorded')
    const actions = new Set(auditLogs.map((l) => l.action))
    for (const expected of ['admin.setup', 'auth.login_failed', 'auth.login', 'project.create', 'project.update', 'version.upload', 'version.update', 'settings.update', 'project.delete']) {
      assert(actions.has(expected), `audit action missing: ${expected}`)
    }
    assert(Array.isArray(sessions) && sessions.length > 0, 'sessions list empty')
    assert(sessions.some((s) => s.id === res.data.currentSessionId), 'current session not flagged')
  })

  await test('Revoking other sessions signs out the other device but keeps the current one', async () => {
    const other = makeClient()
    const { final } = await login(other, OWNER.username, OWNER.password, () => totpCode(ownerTotpSecret), '198.51.100.40')
    eq(final.status, 200, final.text)
    eq((await other.req('GET', '/api/admin/projects')).status, 200, 'second session should work')
    const revoke = await owner.req('DELETE', '/api/admin/security/sessions')
    eq(revoke.status, 200, revoke.text)
    assertError(await other.req('GET', '/api/admin/projects'), 401, 'other session still valid')
    eq((await owner.req('GET', '/api/admin/projects')).status, 200, 'current session was revoked')
  })

  await test('Individual session revocation works and cannot revoke another admin\'s session', async () => {
    const other = makeClient()
    await login(other, OWNER.username, OWNER.password, () => totpCode(ownerTotpSecret), '198.51.100.41')
    const list = await owner.req('GET', '/api/admin/security')
    const currentId = list.data.currentSessionId
    const target = list.data.sessions.find((s) => !s.revoked && s.id !== currentId && s.username === OWNER.username)
    assert(target, 'no other active session found')
    const self = await owner.req('DELETE', `/api/admin/security/sessions/${currentId}`)
    assertError(self, 400, 'revoking current session should be refused')
    const res = await owner.req('DELETE', `/api/admin/security/sessions/${target.id}`)
    eq(res.status, 200, res.text)
    const after = await owner.req('GET', '/api/admin/security')
    const row = after.data.sessions.find((s) => s.id === target.id)
    eq(row.revoked, true, 'session not marked revoked')
  })

  // =========================================================
  section('Password change')
  await test('Password change rejects a wrong current password', async () => {
    const res = await owner.req('POST', '/api/admin/security/password', { json: { current_password: 'Wrong-Passw0rd-2026!x', new_password: 'New-Owner-Passw0rd-2026!y' } })
    assertError(res, 401, 'wrong current password')
  })

  await test('Password change rejects a weak new password', async () => {
    const res = await owner.req('POST', '/api/admin/security/password', { json: { current_password: OWNER.password, new_password: 'weak' } })
    assertError(res, 400, 'weak new password')
  })

  let newPassword = ''
  await test('Password change invalidates all sessions and issues a fresh session to this browser', async () => {
    const other = makeClient()
    const { final } = await login(other, OWNER.username, OWNER.password, () => totpCode(ownerTotpSecret), '198.51.100.50')
    eq(final.status, 200, final.text)
    const oldToken = owner.jar.get('hydra_session')
    const oldCsrf = owner.jar.get('hydra_csrf')
    newPassword = 'New-Owner-Passw0rd-2026!y'
    const res = await owner.req('POST', '/api/admin/security/password', { json: { current_password: OWNER.password, new_password: newPassword } })
    eq(res.status, 200, res.text)
    assert(owner.jar.get('hydra_session') !== oldToken, 'session token not rotated after password change')
    assert(owner.jar.get('hydra_csrf') !== oldCsrf, 'CSRF token not rotated after password change')
    eq(res.data.csrfToken, owner.jar.get('hydra_csrf'), 'returned CSRF token mismatch')
    eq((await owner.req('GET', '/api/admin/projects')).status, 200, 'new session not valid')
    assertError(await other.req('GET', '/api/admin/projects'), 401, 'other session survived password change')
    const stale = makeClient()
    stale.jar.set('hydra_session', oldToken)
    stale.jar.set('hydra_csrf', oldCsrf)
    assertError(await stale.req('GET', '/api/admin/projects'), 401, 'old token still valid')
  })

  await test('Old password no longer works and new password does', async () => {
    const c1 = makeClient()
    const r1 = await c1.req('POST', '/api/auth/login', { json: { username: OWNER.username, password: OWNER.password }, headers: { 'x-forwarded-for': '198.51.100.51' } })
    assertError(r1, 401, 'old password login')
    const c2 = makeClient()
    const { final } = await login(c2, OWNER.username, newPassword, () => totpCode(ownerTotpSecret), '198.51.100.52')
    eq(final.status, 200, final.text)
    assert(c2.jar.has('hydra_session'), 'new password login failed')
  })

  // =========================================================
  section('Admin management (owner only)')
  const MANAGED = { username: 'manager', password: 'Manager-Passw0rd-2026!x', display: 'Content Manager' }
  let managerId = ''
  let managerSecret = ''

  await test('Admin management API requires authentication (401)', async () => {
    const c = makeClient()
    assertError(await c.req('GET', '/api/admin/admins'), 401, 'anon list admins')
    assertError(await c.req('POST', '/api/admin/admins', { json: { username: 'xuser', display_name: 'X', password: 'X-Passw0rd-2026!x', role: 'editor' } }), 401, 'anon create admin')
    assertError(await c.req('PATCH', '/api/admin/admins/00000000-0000-0000-0000-000000000000', { json: { is_active: false } }), 401, 'anon update admin')
  })

  await test('Owner lists admins without secret fields', async () => {
    const res = await owner.req('GET', '/api/admin/admins')
    eq(res.status, 200, res.text)
    const list = res.data.admins
    assert(Array.isArray(list) && list.length >= 2, 'expected at least owner + editor')
    const usernames = list.map((a) => a.username)
    assert(usernames.includes(OWNER.username) && usernames.includes(EDITOR.username), 'existing admins missing')
    const raw = JSON.stringify(res.data)
    for (const secretField of ['password_hash', 'totp_secret', 'recovery_code_hashes', '$argon2']) {
      assert(!raw.includes(secretField), `admin list leaks ${secretField}`)
    }
    const me = list.find((a) => a.username === OWNER.username)
    eq(me.role, 'owner'); eq(me.is_active, true); eq(me.totp_enabled, true)
  })

  await test('Creating an admin validates input, role, CSRF and duplicate usernames', async () => {
    const weak = await owner.req('POST', '/api/admin/admins', { json: { username: 'weakling', display_name: 'Weak', password: 'weak', role: 'editor' } })
    assertError(weak, 400, 'weak password')
    const badRole = await owner.req('POST', '/api/admin/admins', { json: { username: 'badrole', display_name: 'Bad Role', password: MANAGED.password, role: 'superuser' } })
    assertError(badRole, 400, 'invalid role')
    const badName = await owner.req('POST', '/api/admin/admins', { json: { username: 'bad name!', display_name: 'Bad', password: MANAGED.password, role: 'editor' } })
    assertError(badName, 400, 'invalid username')
    const dup = await owner.req('POST', '/api/admin/admins', { json: { username: EDITOR.username.toUpperCase(), display_name: 'Dup', password: MANAGED.password, role: 'editor' } })
    assertError(dup, 409, 'duplicate username (case-insensitive)')
    const noCsrf = await owner.req('POST', '/api/admin/admins', { json: { username: 'nocsrf', display_name: 'No CSRF', password: MANAGED.password, role: 'editor' }, csrf: false })
    assertError(noCsrf, 403, 'create admin without csrf')
    const n = (await db.query(`SELECT count(*) AS n FROM admins WHERE username IN ('weakling','badrole','bad name!','nocsrf')`)).rows[0]
    eq(Number(n.n), 0, 'invalid requests created admins')
  })

  await test('Owner creates an editor account stored with an Argon2id hash', async () => {
    const res = await owner.req('POST', '/api/admin/admins', { json: { username: MANAGED.username, display_name: MANAGED.display, password: MANAGED.password, role: 'editor' } })
    eq(res.status, 201, res.text)
    managerId = res.data.admin.id
    eq(res.data.admin.role, 'editor'); eq(res.data.admin.is_active, true); eq(res.data.admin.totp_enabled, false)
    const row = (await db.query(`SELECT password_hash, is_active, totp_enabled, (SELECT name FROM roles WHERE id = role_id) AS role FROM admins WHERE id = $1`, [managerId])).rows[0]
    assert(row.password_hash.startsWith('$argon2id$'), 'new admin password is not Argon2id')
    assert(!row.password_hash.includes(MANAGED.password), 'plaintext password stored')
    eq(row.role, 'editor'); eq(row.is_active, true); eq(row.totp_enabled, false)
  })

  await test('New admin signs in, must enroll 2FA, then has editor access only', async () => {
    const manager = makeClient()
    const first = await manager.req('POST', '/api/auth/login', { json: { username: MANAGED.username, password: MANAGED.password }, headers: { 'x-forwarded-for': '198.51.100.60' } })
    eq(first.status, 200, first.text)
    eq(first.data.step, 'done')
    assertError(await manager.req('GET', '/api/admin/projects'), 403, 'new admin before 2FA')
    const begin = await manager.req('POST', '/api/auth/enroll', { json: { action: 'begin' } })
    eq(begin.status, 200, begin.text)
    managerSecret = begin.data.secret
    const confirm = await manager.req('POST', '/api/auth/enroll', { json: { action: 'confirm', code: totpCode(managerSecret) } })
    eq(confirm.status, 200, confirm.text)
    eq((await manager.req('GET', '/api/admin/projects')).status, 200, 'editor cannot read projects')
    assertError(await manager.req('GET', '/api/admin/admins'), 403, 'editor must not list admins')
    assertError(await manager.req('GET', '/api/admin/security'), 403, 'editor must not read security')
  })

  let manager = null
  await test('Owner promotes the editor to owner; security access applies on the next request', async () => {
    manager = makeClient()
    const { final } = await login(manager, MANAGED.username, MANAGED.password, () => totpCode(managerSecret), '198.51.100.60')
    eq(final.status, 200, final.text)
    assertError(await manager.req('GET', '/api/admin/security'), 403, 'editor should not read security')
    const res = await owner.req('PATCH', `/api/admin/admins/${managerId}`, { json: { role: 'owner' } })
    eq(res.status, 200, res.text)
    eq(res.data.admin.role, 'owner')
    eq((await manager.req('GET', '/api/admin/security')).status, 200, 'promoted owner has no security access')
    eq((await manager.req('GET', '/api/admin/admins')).status, 200, 'promoted owner cannot list admins')
  })

  await test('Owner demotes the second owner back to editor; access is removed on the next request', async () => {
    const res = await owner.req('PATCH', `/api/admin/admins/${managerId}`, { json: { role: 'editor' } })
    eq(res.status, 200, res.text)
    eq(res.data.admin.role, 'editor')
    assertError(await manager.req('GET', '/api/admin/security'), 403, 'demoted admin still has security access')
    assertError(await manager.req('GET', '/api/admin/admins'), 403, 'demoted admin still lists admins')
    eq((await manager.req('GET', '/api/admin/projects')).status, 200, 'demoted editor lost project access')
  })

  await test('Owner cannot change their own role or deactivate themselves', async () => {
    const me = (await owner.req('GET', '/api/admin/admins')).data.admins.find((a) => a.username === OWNER.username)
    assert(me, 'owner not found in list')
    assertError(await owner.req('PATCH', `/api/admin/admins/${me.id}`, { json: { role: 'editor' } }), 409, 'self demotion')
    assertError(await owner.req('PATCH', `/api/admin/admins/${me.id}`, { json: { is_active: false } }), 409, 'self deactivation')
    const still = (await db.query(`SELECT is_active, (SELECT name FROM roles WHERE id = role_id) AS role FROM admins WHERE id = $1`, [me.id])).rows[0]
    eq(still.is_active, true); eq(still.role, 'owner')
    eq((await owner.req('GET', '/api/admin/projects')).status, 200, 'owner locked out by refused change')
  })

  await test('Deactivating an admin revokes sessions and blocks sign-in with the generic error', async () => {
    const res = await owner.req('PATCH', `/api/admin/admins/${managerId}`, { json: { is_active: false } })
    eq(res.status, 200, res.text)
    eq(res.data.admin.is_active, false)
    assertError(await manager.req('GET', '/api/admin/projects'), 401, 'deactivated admin session still works')
    const probe = makeClient()
    const attempt = await probe.req('POST', '/api/auth/login', { json: { username: MANAGED.username, password: MANAGED.password }, headers: { 'x-forwarded-for': '198.51.100.61' } })
    assertError(attempt, 401, 'deactivated admin login')
    assert(attempt.data.error === 'Invalid username or password', 'deactivated login should use the generic error')
    const row = (await db.query(`SELECT is_active, deactivated_at FROM admins WHERE id = $1`, [managerId])).rows[0]
    eq(row.is_active, false)
    assert(row.deactivated_at, 'deactivated_at not set')
    const active = (await db.query(`SELECT count(*) AS n FROM sessions WHERE admin_id = $1 AND revoked_at IS NULL`, [managerId])).rows[0]
    eq(Number(active.n), 0, 'sessions not revoked on deactivation')
  })

  await test('Reactivating an admin restores sign-in', async () => {
    const res = await owner.req('PATCH', `/api/admin/admins/${managerId}`, { json: { is_active: true } })
    eq(res.status, 200, res.text)
    eq(res.data.admin.is_active, true)
    const again = makeClient()
    const first = await again.req('POST', '/api/auth/login', { json: { username: MANAGED.username, password: MANAGED.password }, headers: { 'x-forwarded-for': '198.51.100.62' } })
    eq(first.status, 200, first.text)
    eq(first.data.step, 'totp')
    const second = await again.req('POST', '/api/auth/2fa', { json: { code: totpCode(managerSecret) }, headers: { 'x-forwarded-for': '198.51.100.62' } })
    eq(second.status, 200, second.text)
    eq((await again.req('GET', '/api/admin/projects')).status, 200, 'reactivated admin cannot work')
    assertError(await again.req('GET', '/api/admin/admins'), 403, 'reactivated editor must still be an editor')
  })

  await test('Invalid ids and empty admin updates are rejected', async () => {
    assertError(await owner.req('PATCH', '/api/admin/admins/not-a-uuid', { json: { role: 'editor' } }), 400, 'bad id')
    assertError(await owner.req('PATCH', '/api/admin/admins/00000000-0000-0000-0000-000000000000', { json: { role: 'editor' } }), 404, 'unknown id')
    assertError(await owner.req('PATCH', `/api/admin/admins/${managerId}`, { json: {} }), 400, 'empty update')
    assertError(await owner.req('PATCH', `/api/admin/admins/${managerId}`, { json: { role: 'root' } }), 400, 'bad role')
    assertError(await owner.req('PATCH', `/api/admin/admins/${managerId}`, { json: { is_active: 'yes' } }), 400, 'non-boolean is_active')
  })

  await test('Admin management actions are written to the audit log', async () => {
    const rows = (await db.query(`SELECT action, actor, metadata FROM audit_logs WHERE entity_type = 'admin' ORDER BY id ASC`)).rows
    const actions = rows.map((r) => r.action)
    for (const expected of ['admin.create', 'admin.role_change', 'admin.deactivate', 'admin.reactivate']) {
      assert(actions.includes(expected), `missing audit action ${expected}`)
    }
    const created = rows.find((r) => r.action === 'admin.create')
    eq(created.actor, OWNER.username, 'audit actor')
    eq(created.metadata.username, MANAGED.username, 'audit metadata username')
    eq(created.metadata.role, 'editor', 'audit metadata role')
    const roleChanges = rows.filter((r) => r.action === 'admin.role_change' && r.metadata.username === MANAGED.username)
    eq(roleChanges.length, 2, 'expected promote and demote entries')
    assert(roleChanges[0].metadata.from === 'editor' && roleChanges[0].metadata.to === 'owner', 'promotion metadata wrong')
    assert(roleChanges[1].metadata.from === 'owner' && roleChanges[1].metadata.to === 'editor', 'demotion metadata wrong')
    const deact = rows.find((r) => r.action === 'admin.deactivate')
    eq(deact.metadata.username, MANAGED.username, 'deactivate metadata wrong')
    const react = rows.find((r) => r.action === 'admin.reactivate')
    eq(react.metadata.username, MANAGED.username, 'reactivate metadata wrong')
    await db.query(`DELETE FROM login_attempts WHERE username = $1`, [MANAGED.username])
  })


  // =========================================================
  section('Vercel Blob target (mocked Blob store, same routes)')
  // Restart the same build in blob mode. HYDRA_BLOB_MOCK_DIR swaps the
  // Blob network hop for local files; token auth, pending rows, finalize
  // validation, published-only downloads and counting are the real code.
  await stopServer()
  await fs.rm(BLOB_MOCK_DIR, { recursive: true, force: true })
  startServer({ STORAGE_DRIVER: 'blob', HYDRA_BLOB_MOCK_DIR: BLOB_MOCK_DIR, MAX_ZIP_MB: '256' })
  assert(await waitReady(), 'blob-mode server did not start: ' + serverLog.slice(-1000))

  const blobOwner = makeClient()
  {
    const { final } = await login(blobOwner, OWNER.username, newPassword, () => totpCode(ownerTotpSecret), '198.51.100.70')
    eq(final.status, 200, 'blob-mode owner login: ' + final.text)
  }
  const blobIntent = (overrides = {}) => JSON.stringify({
    kind: 'version', downloadId: download.id, fileName: 'blob-release.zip',
    fileSize: validZip().length, version: '9.9.9-blob', releaseDate: '2026-12-31', changelog: 'Blob path',
    ...overrides,
  })
  const tokenBody = (pathname, clientPayload) => ({
    type: 'blob.generate-client-token',
    payload: { pathname, multipart: false, clientPayload },
  })
  const blobPath = (sub, ext) => `hydra/${sub}/${crypto.randomUUID()}.${ext}`

  await test('Blob config reports blob driver and the 100 MB Vercel ZIP cap', async () => {
    const res = await blobOwner.req('GET', '/api/admin/config')
    eq(res.status, 200, res.text)
    eq(res.data.storageDriver, 'blob')
    eq(res.data.maxZipMb, 100, 'Vercel ZIP cap not enforced in config')
  })

  await test('Blob upload token rejects unauthenticated and CSRF-less requests', async () => {
    const anon = makeClient()
    const pathname = blobPath('downloads', 'zip')
    assertError(await anon.req('POST', '/api/admin/blob-upload', { json: tokenBody(pathname, blobIntent()) }), 401, 'anon token')
    assertError(await blobOwner.req('POST', '/api/admin/blob-upload', { json: tokenBody(pathname, blobIntent()), csrf: false }), 403, 'token without csrf')
    const pending = (await db.query(`SELECT count(*) AS n FROM pending_uploads WHERE pathname = $1`, [pathname])).rows[0]
    eq(Number(pending.n), 0, 'rejected token created a pending upload')
  })

  await test('Blob upload token rejects oversize ZIP and wrong pathname shape', async () => {
    const big = blobIntent({ fileSize: 101 * 1024 * 1024 })
    assertError(await blobOwner.req('POST', '/api/admin/blob-upload', { json: tokenBody(blobPath('downloads', 'zip'), big) }), 413, 'oversize zip token')
    assertError(await blobOwner.req('POST', '/api/admin/blob-upload', { json: tokenBody('hydra/downloads/../../evil.zip', blobIntent()) }), 400, 'traversal pathname')
    assertError(await blobOwner.req('POST', '/api/admin/blob-upload', { json: tokenBody(blobPath('covers', 'zip'), blobIntent()) }), 400, 'kind/pathname mismatch')
  })

  let blobVersionId = ''
  await test('Direct Blob ZIP upload finalizes as a private draft with SHA-256', async () => {
    const pathname = blobPath('downloads', 'zip')
    const token = await blobOwner.req('POST', '/api/admin/blob-upload', { json: tokenBody(pathname, blobIntent()) })
    eq(token.status, 200, token.text)
    const put = await blobOwner.raw('PUT', `/api/admin/blob-upload?pathname=${encodeURIComponent(pathname)}`, { body: validZip() })
    eq(put.status, 200, await put.text())
    const fin = await blobOwner.req('POST', '/api/admin/blob-upload/finalize', { json: { pathname } })
    eq(fin.status, 201, fin.text)
    blobVersionId = fin.data.version.id
    eq(fin.data.version.is_published, false, 'blob version must start as draft')
    const expectedSha = crypto.createHash('sha256').update(validZip()).digest('hex')
    eq(fin.data.version.sha256, expectedSha, 'blob finalize sha256 mismatch')
    const pending = (await db.query(`SELECT count(*) AS n FROM pending_uploads WHERE pathname = $1`, [pathname])).rows[0]
    eq(Number(pending.n), 0, 'pending upload not consumed by finalize')
    // Replay is refused.
    assertError(await blobOwner.req('POST', '/api/admin/blob-upload/finalize', { json: { pathname } }), 400, 'finalize replay')
  })

  await test('Unpublished Blob version is not downloadable; published one streams and counts', async () => {
    const draft = await fetch(`${BASE}/api/download/${blobVersionId}`)
    eq(draft.status, 404, 'draft blob version downloadable')
    const patch = await blobOwner.req('PATCH', `/api/admin/versions/${blobVersionId}`, { json: { is_published: true } })
    eq(patch.status, 200, patch.text)
    const before = Number((await db.query(`SELECT download_count FROM download_versions WHERE id = $1`, [blobVersionId])).rows[0].download_count)
    const dl = await fetch(`${BASE}/api/download/${blobVersionId}`)
    eq(dl.status, 200, 'published blob version not downloadable')
    const bytes = Buffer.from(await dl.arrayBuffer())
    assert(bytes.equals(validZip()), 'blob download bytes differ from uploaded ZIP')
    const after = Number((await db.query(`SELECT download_count FROM download_versions WHERE id = $1`, [blobVersionId])).rows[0].download_count)
    eq(after, before + 1, 'download count not incremented on blob path')
  })

  await test('Finalize rejects a bad ZIP and deletes the stored object', async () => {
    const pathname = blobPath('downloads', 'zip')
    const intent = blobIntent({ version: '9.9.10-bad', fileSize: 64 })
    eq((await blobOwner.req('POST', '/api/admin/blob-upload', { json: tokenBody(pathname, intent) })).status, 200)
    const put = await blobOwner.raw('PUT', `/api/admin/blob-upload?pathname=${encodeURIComponent(pathname)}`, { body: Buffer.alloc(64, 0x41) })
    eq(put.status, 200)
    const fin = await blobOwner.req('POST', '/api/admin/blob-upload/finalize', { json: { pathname } })
    assertError(fin, 400, 'bad zip finalize')
    const key = pathname.split('/').pop()
    const files = await fs.readdir(path.join(BLOB_MOCK_DIR, 'downloads')).catch(() => [])
    assert(!files.includes(key), 'invalid blob object was not deleted')
    const row = (await db.query(`SELECT count(*) AS n FROM download_versions WHERE version = '9.9.10-bad'`)).rows[0]
    eq(Number(row.n), 0, 'bad zip created a version row')
  })

  await test('Finalize rejects a fake image and accepts a real PNG cover via Blob', async () => {
    const badPath = blobPath('covers', 'png')
    const badIntent = JSON.stringify({ kind: 'cover', projectId: project.id, fileName: 'cover.png', fileSize: 64 })
    eq((await blobOwner.req('POST', '/api/admin/blob-upload', { json: tokenBody(badPath, badIntent) })).status, 200)
    eq((await blobOwner.raw('PUT', `/api/admin/blob-upload?pathname=${encodeURIComponent(badPath)}`, { body: Buffer.alloc(64, 0x42) })).status, 200)
    assertError(await blobOwner.req('POST', '/api/admin/blob-upload/finalize', { json: { pathname: badPath } }), 415, 'fake image finalize')

    const goodPath = blobPath('covers', 'png')
    const goodIntent = JSON.stringify({ kind: 'cover', projectId: project.id, fileName: 'cover.png', fileSize: pngBytes().length })
    eq((await blobOwner.req('POST', '/api/admin/blob-upload', { json: tokenBody(goodPath, goodIntent) })).status, 200)
    eq((await blobOwner.raw('PUT', `/api/admin/blob-upload?pathname=${encodeURIComponent(goodPath)}`, { body: pngBytes() })).status, 200)
    const fin = await blobOwner.req('POST', '/api/admin/blob-upload/finalize', { json: { pathname: goodPath } })
    eq(fin.status, 200, fin.text)
    const media = await fetch(BASE + fin.data.cover_url)
    eq(media.status, 200, 'blob cover not served by media route')
    eq(media.headers.get('content-type'), 'image/png')
  })

  await test('Through-function upload routes are refused on the Blob target', async () => {
    const res = await blobOwner.raw('POST', `/api/admin/downloads/${download.id}/versions?version=1.0.0&release_date=2026-12-31`, {
      body: validZip(),
      headers: { 'x-file-name': 'x.zip', 'content-type': 'application/zip' },
    })
    eq(res.status, 400, 'local upload route should refuse on blob target')
  })

  // Back to the local driver for the remaining sections.
  await stopServer()
  startServer()
  assert(await waitReady(), 'local-mode server did not restart: ' + serverLog.slice(-1000))

  // =========================================================
  section('2FA management (last, because disabling locks the dashboard)')
  await test('2FA disable requires password and a valid code', async () => {
    const badPw = await owner.req('POST', '/api/admin/security/2fa', { json: { action: 'disable', password: 'Wrong-Passw0rd-2026!x', code: totpCode(ownerTotpSecret) } })
    assertError(badPw, 401, 'disable with bad password')
    const badCode = await owner.req('POST', '/api/admin/security/2fa', { json: { action: 'disable', password: newPassword, code: '000000' } })
    assert(badCode.status === 401, `disable with bad code returned ${badCode.status}`)
    const row = (await db.query(`SELECT totp_enabled FROM admins WHERE username = $1`, [OWNER.username])).rows[0]
    eq(row.totp_enabled, true, '2FA disabled by invalid request')
  })

  await test('2FA disable with valid credentials locks admin APIs until re-enrollment', async () => {
    const res = await owner.req('POST', '/api/admin/security/2fa', { json: { action: 'disable', password: newPassword, code: totpCode(ownerTotpSecret) } })
    eq(res.status, 200, res.text)
    const after = await owner.req('GET', '/api/admin/projects')
    assertError(after, 403, 'admin API should require re-enrollment')
    const page = await owner.req('GET', `/${ADMIN_PATH}`)
    eq(page.status, 200)
    assert(page.text.includes('Set up 2FA'), 'enrollment screen not forced after disable')
  })

  await test('Public website still works after admin changes', async () => {
    const home = await owner.req('GET', '/')
    eq(home.status, 200)
    const page = await owner.req('GET', '/projects/prithvi')
    eq(page.status, 200)
    assert(page.text.includes('v1.0.0'), 'published download missing on project page')
    const dl = await fetch(`${BASE}/api/download/${version.id}`)
    eq(dl.status, 200, 'published download unavailable')
  })

  await test('Audit log records security events', async () => {
    const rows = (await db.query(`SELECT action FROM audit_logs`)).rows.map((r) => r.action)
    for (const expected of ['admin.password_change', 'admin.2fa_disabled', 'session.revoke_others', 'auth.logout', 'admin.setup']) {
      assert(rows.includes(expected), `missing audit action ${expected}`)
    }
  })
} catch (err) {
  failed++
  failures.push({ name: 'unhandled suite error', message: err instanceof Error ? err.stack || err.message : String(err) })
  console.error('\nSuite crashed:', err)
} finally {
  await db.end().catch(() => {})
  await stopServer()
  await fs.rm(STORAGE_DIR, { recursive: true, force: true }).catch(() => {})
  await fs.rm(BLOB_MOCK_DIR, { recursive: true, force: true }).catch(() => {})
}

console.log(`\n============================================================`)
console.log(`TEST SUMMARY: ${passed} passed, ${failed} failed, ${passed + failed} total`)
if (failures.length > 0) {
  console.log('\nFAILURES:')
  for (const f of failures) console.log(` - ${f.name}: ${f.message}`)
}
process.exit(failed === 0 ? 0 : 1)
