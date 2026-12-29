import { z } from 'zod'

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Slug is too short')
  .max(80, 'Slug is too long')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may contain lowercase letters, digits and single hyphens')

export const projectSchema = z.object({
  slug,
  name: z.string().trim().min(1).max(100),
  short_description: z.string().trim().min(1).max(300),
  description: z.string().trim().max(20000).default(''),
  status: z.enum(['concept', 'in_progress', 'beta', 'released', 'archived']),
  tech_stack: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  features: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
  featured: z.boolean().default(false),
  version_info: z.string().trim().max(300).default(''),
  install_instructions: z.string().trim().max(10000).default(''),
  sort_order: z.coerce.number().int().min(0).max(10000).default(0),
})

export const projectUpdateSchema = projectSchema.partial()

export const screenshotCaptionSchema = z.object({
  caption: z.string().trim().max(200).default(''),
})

export const downloadSchema = z.object({
  project_id: z.string().uuid(),
  title: z.string().trim().min(1).max(140),
  description: z.string().trim().max(4000).default(''),
  platform: z.string().trim().max(60).default(''),
  is_published: z.boolean().default(false),
  sort_order: z.coerce.number().int().min(0).max(10000).default(0),
})

export const downloadUpdateSchema = downloadSchema.partial().omit({ project_id: true })

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD')

export const versionMetaSchema = z.object({
  version: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._+-]*$/, 'Version may contain letters, digits, dot, underscore, plus and hyphen'),
  release_date: dateString,
  changelog: z.string().trim().max(8000).default(''),
})

export const versionUpdateSchema = z.object({
  is_latest: z.boolean().optional(),
  is_published: z.boolean().optional(),
  changelog: z.string().trim().max(8000).optional(),
  install_instructions: z.string().trim().max(10000).optional(),
  version: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9][A-Za-z0-9._+-]*$/).optional(),
  release_date: dateString.optional(),
})

export const announcementSchema = z.object({
  title: z.string().trim().min(1).max(140),
  body: z.string().trim().max(8000).default(''),
  is_published: z.boolean().default(false),
})

export const changelogSchema = z.object({
  project_id: z.string().uuid().nullable().default(null),
  version: z.string().trim().max(40).default(''),
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().max(10000).default(''),
  released_at: dateString,
  is_published: z.boolean().default(true),
})

export const settingsSchema = z.object({
  site_title: z.string().trim().min(1).max(60),
  owner_name: z.string().trim().min(1).max(60),
  hero_kicker: z.string().trim().max(80),
  hero_title: z.string().trim().min(1).max(120),
  hero_subtitle: z.string().trim().max(600),
  about_title: z.string().trim().min(1).max(40),
  about_body: z.string().trim().max(4000),
  contact_title: z.string().trim().min(1).max(40),
  contact_body: z.string().trim().max(1000),
  contact_email: z.union([z.literal(''), z.string().trim().email().max(200)]),
  footer_note: z.string().trim().max(200),
})

export const passwordChangeSchema = z.object({
  current_password: z.string().min(1).max(256),
  new_password: z.string().min(1).max(256),
})

export const setupSchema = z.object({
  setup_token: z.string().min(1).max(256),
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, digits, dot, underscore and hyphen'),
  display_name: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(256),
})

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
})

export const codeSchema = z.object({
  code: z.string().trim().min(6).max(20),
})

export const twoFactorDisableSchema = z.object({
  password: z.string().min(1).max(256),
  code: z.string().trim().min(6).max(20),
})

export const adminCreateSchema = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, digits, dot, underscore and hyphen'),
  display_name: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(256),
  role: z.enum(['owner', 'editor']),
})

export const adminUpdateSchema = z
  .object({
    role: z.enum(['owner', 'editor']).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((v) => v.role !== undefined || v.is_active !== undefined, { message: 'Nothing to update' })

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message || 'Invalid input'
}
