import { json, route } from '@/lib/api'
import { requireAuth } from '@/lib/auth'
import { uploadLimits } from '@/lib/env'

export const dynamic = 'force-dynamic'

// Lets the admin UI pick the right upload path and show the real limits
// for the deployment it is running on.
export const GET = route(async () => {
  await requireAuth()
  return json(uploadLimits())
})
