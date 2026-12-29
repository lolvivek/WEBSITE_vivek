// Seeds initial projects, homepage content and a changelog entry.
// Idempotent: existing rows are left untouched.
import pg from 'pg'
import 'dotenv/config'

export const DEFAULT_SETTINGS = {
  site_title: 'PROJECT HUB',
  owner_name: 'INDEPENDENT DEVELOPER',
  hero_kicker: 'PROJECT ARCHIVE / REV 1.0',
  hero_title: 'SOFTWARE BUILT BY HAND.',
  hero_subtitle: 'A personal archive of AI tools, cloud interfaces and game systems. Each project is listed with its real status. Unfinished work is marked as unfinished.',
  about_title: 'ABOUT',
  about_body: 'I am an independent developer. I build AI assistants, developer tools and game modifications. This hub is the single place where I publish project notes, versions and downloads.\n\nEvery project page shows the current status. Download links appear only after a build is published.',
  contact_title: 'CONTACT',
  contact_body: 'For questions, bug reports or collaboration, send an email. Replies usually take a few days.',
  contact_email: 'hello@example.com',
  contact_links: [],
  footer_note: 'Built and maintained by one developer.',
}

const PROJECTS = [
  {
    slug: 'prithvi',
    name: 'PRITHVI',
    short_description: 'Personal AI assistant. Natural conversation, task tracking and local tool access.',
    description: 'PRITHVI is a personal AI assistant designed to run around daily work: answering questions, keeping track of tasks and calling local tools.\n\nThe assistant is under active development. Core conversation and task features are being built first. No public build is available yet.',
    status: 'in_progress',
    tech_stack: ['Python', 'LLM APIs', 'SQLite'],
    features: ['Conversational assistant loop', 'Task and reminder tracking', 'Local tool calling'],
    cover_url: '/seed/covers/prithvi.svg',
    featured: true,
    version_info: 'Pre-release. No public version yet.',
    install_instructions: 'No installable build is published yet. Setup steps will be added with the first release.',
    sort_order: 1,
  },
  {
    slug: 'omnivault',
    name: 'OmniVault',
    short_description: 'One interface for AI models and cloud storage.',
    description: 'OmniVault is an interface that brings AI models and cloud file storage into one workspace. The goal is a single place to ask questions, organise files and move data between services.\n\nThe project is in progress. Interface work is ongoing and no public build is available yet.',
    status: 'in_progress',
    tech_stack: ['TypeScript', 'Next.js', 'PostgreSQL'],
    features: ['Unified file browser for cloud providers', 'AI chat side panel', 'Provider connection manager'],
    cover_url: '/seed/covers/omnivault.svg',
    featured: true,
    version_info: 'Pre-release. No public version yet.',
    install_instructions: 'No installable build is published yet. Setup steps will be added with the first release.',
    sort_order: 2,
  },
  {
    slug: 'ebook-generator',
    name: 'E-book Generator',
    short_description: 'AI-powered application that turns an outline into a formatted e-book.',
    description: 'E-book Generator is an AI-powered application for creating e-books from an outline. It drafts chapters, keeps a consistent structure and exports a formatted document.\n\nThe project is at the concept and prototyping stage. Features listed here describe the intended scope, not completed work.',
    status: 'concept',
    tech_stack: ['Python', 'LLM APIs', 'EPUB'],
    features: ['Outline to chapter drafting', 'Chapter editor', 'EPUB export'],
    cover_url: '/seed/covers/ebook-generator.svg',
    featured: false,
    version_info: 'Concept stage. No public version yet.',
    install_instructions: 'No installable build is published yet. Setup steps will be added with the first release.',
    sort_order: 3,
  },
  {
    slug: 'minecraft-forge-modpack',
    name: 'Custom Minecraft Forge Modpack',
    short_description: 'Minecraft 1.20.1 modpack with custom powers, monsters, weapons and animations.',
    description: 'A custom Minecraft Forge modpack for Minecraft 1.20.1. It adds new powers, monsters, weapons and custom animations.\n\nThe modpack is in development. The pack and its custom content are not released yet. Download files will appear here after the first build passes testing.',
    status: 'in_progress',
    tech_stack: ['Minecraft 1.20.1', 'Forge', 'Java', 'GeckoLib'],
    features: ['Custom player powers', 'New monsters and bosses', 'Custom weapons', 'Custom animations'],
    cover_url: '/seed/covers/minecraft-forge-modpack.svg',
    featured: true,
    version_info: 'In development for Minecraft 1.20.1 (Forge). No public version yet.',
    install_instructions: 'No installable build is published yet. Installation steps for the Forge 1.20.1 modpack will be added with the first release.',
    sort_order: 4,
  },
]

const CHANGELOGS = [
  {
    project_slug: null,
    version: '1.0.0',
    title: 'Project Hub is live',
    body: 'Initial release of the project hub.\nProjects, downloads, changelogs and the private admin dashboard are available.',
  },
  {
    project_slug: 'prithvi',
    version: '0.1.0',
    title: 'PRITHVI project page published',
    body: 'Project entry created. Development is in progress. No public build yet.',
  },
  {
    project_slug: 'omnivault',
    version: '0.1.0',
    title: 'OmniVault project page published',
    body: 'Project entry created. Interface development is in progress. No public build yet.',
  },
  {
    project_slug: 'ebook-generator',
    version: '0.1.0',
    title: 'E-book Generator project page published',
    body: 'Concept entry created. Prototype work not started in public. No public build yet.',
  },
  {
    project_slug: 'minecraft-forge-modpack',
    version: '0.1.0',
    title: 'Forge modpack project page published',
    body: 'Project entry created for Minecraft 1.20.1. Pack development is in progress. No public build yet.',
  },
]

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
