// Seeds initial HYDRA projects, homepage content and changelog entries.
// Idempotent: existing rows are left untouched.
// Honesty rule: no invented versions, stats, downloads or finished features.
// Anything not released says so, and feature lists describe intended scope.
import pg from 'pg'
import 'dotenv/config'

export const DEFAULT_SETTINGS = {
  site_title: 'HYDRA',
  owner_name: 'Vivek',
  hero_kicker: 'HYDRA project hub',
  hero_title: 'Every project. One catalogue.',
  hero_subtitle: 'PRITHVI, OmniVault, the E-book Generator and Minecraft mods and modpacks, listed in one place with honest status, real downloads and a changelog for every release.',
  about_title: 'About HYDRA',
  about_body: 'HYDRA is where Vivek publishes his projects: apps, tools, e-book work and Minecraft mods. Every project has one permanent page with its current status. Download links appear only after a build is published.',
  contact_title: 'Contact',
  contact_body: 'For questions or bug reports, open an issue on the project repository on GitHub. That keeps the report next to the code it is about.',
  contact_email: '',
  contact_links: [],
  footer_note: 'Projects, mods and tools in one place.',
}

const PROJECTS = [
  {
    slug: 'prithvi',
    name: 'PRITHVI',
    short_description: 'A HYDRA project currently in development.',
    description: 'PRITHVI is in development. This page is its permanent home on HYDRA: when the first release is ready, the download, version history and changelog will appear here.\n\nThere is no public build yet, and no release date is being promised.',
    status: 'in_progress',
    tech_stack: [],
    features: [],
    cover_url: '/seed/covers/prithvi.svg',
    featured: true,
    version_info: 'In development. No public version yet.',
    install_instructions: 'No installable build is published yet. Setup steps will be added with the first release.',
    sort_order: 1,
  },
  {
    slug: 'omnivault',
    name: 'OmniVault',
    short_description: 'One workspace for Google Drive, Dropbox and OneDrive in a single explorer, plus an assistant that works across them.',
    description: 'OmniVault puts Google Drive, Dropbox and OneDrive into a single explorer, with an assistant that can work across all of them. It is self-hosted, so files stay in your own cloud accounts instead of moving to a new service.\n\nThe project is in development and the source is public on GitHub. There is no packaged download on HYDRA yet.',
    status: 'in_progress',
    tech_stack: ['TypeScript'],
    features: ['Single explorer for Google Drive, Dropbox and OneDrive', 'Assistant that works across connected storage', 'Self-hosted, files stay in your own accounts'],
    cover_url: '/seed/covers/omnivault.svg',
    featured: true,
    version_info: 'In development. No public version yet.',
    install_instructions: 'No packaged build is published on HYDRA yet. See the public source repository for current setup notes.',
    sort_order: 2,
  },
  {
    slug: 'ebook-generator',
    name: 'E-book Generator',
    short_description: 'A HYDRA project currently in development.',
    description: 'The E-book Generator is in development. This page is its permanent home on HYDRA: when the first release is ready, the download, version history and changelog will appear here.\n\nThere is no public build yet, and no release date is being promised.',
    status: 'concept',
    tech_stack: [],
    features: [],
    cover_url: '/seed/covers/ebook-generator.svg',
    featured: true,
    version_info: 'In development. No public version yet.',
    install_instructions: 'No installable build is published yet. Setup steps will be added with the first release.',
    sort_order: 3,
  },
  {
    slug: 'minecraft-forge-modpack',
    name: 'Minecraft Mods and Modpacks',
    short_description: 'Minecraft Forge mods and a planned modpack, listed with honest release status.',
    description: 'HYDRA Minecraft work: Forge mods and a planned modpack. This entry covers the modpack side, which is still in development.\n\nNothing here is downloadable until a build is published on this page with its version, checksum and install steps.',
    status: 'in_progress',
    tech_stack: ['Minecraft 1.20.1', 'Forge'],
    features: [],
    cover_url: '/seed/covers/minecraft-forge-modpack.svg',
    featured: true,
    version_info: 'In development. No public version yet.',
    install_instructions: 'No installable build is published yet. Installation steps will be added with the first release.',
    sort_order: 4,
  },
]

// No seeded changelog entries: a changelog entry claims a release happened.
// Entries are added through the admin dashboard when something actually ships.
const CHANGELOGS = []

export async function seed(databaseUrl) {
  const url = databaseUrl || process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      await client.query(
        `INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(value)],
      )
    }
    const ids = {}
    for (const p of PROJECTS) {
      const res = await client.query(
        `INSERT INTO projects (slug, name, short_description, description, status, tech_stack, features, cover_url, featured, version_info, install_instructions, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (slug) DO UPDATE SET name = projects.name
         RETURNING id`,
        [p.slug, p.name, p.short_description, p.description, p.status, p.tech_stack, p.features,
         p.cover_url, p.featured, p.version_info, p.install_instructions, p.sort_order],
      )
      ids[p.slug] = res.rows[0].id
    }
    for (const c of CHANGELOGS) {
      const exists = await client.query(
        `SELECT 1 FROM changelogs WHERE title = $1 AND version = $2 AND project_id IS NOT DISTINCT FROM $3`,
        [c.title, c.version, c.project_slug ? ids[c.project_slug] : null],
      )
      if (exists.rowCount === 0) {
        await client.query(
          `INSERT INTO changelogs (project_id, version, title, body) VALUES ($1,$2,$3,$4)`,
          [c.project_slug ? ids[c.project_slug] : null, c.version, c.title, c.body],
        )
      }
    }
    console.log('seed complete')
  } finally {
    await client.end()
  }
}

if (process.argv[1] && new URL(import.meta.url).pathname.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  seed().catch((err) => { console.error(err); process.exit(1) })
}
