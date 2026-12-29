import { hash, verify } from '@node-rs/argon2'

// OWASP recommended Argon2id parameters (19 MiB, 2 iterations, 1 degree of parallelism).
// Algorithm 2 is Argon2id (the package's const enum cannot be read with isolatedModules).
const OPTIONS = {
  algorithm: 2,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
}

export async function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS)
}

export async function verifyPassword(hashValue: string, password: string): Promise<boolean> {
  try {
    return await verify(hashValue, password)
  } catch {
    return false
  }
}

export function passwordProblem(password: string): string | null {
  if (password.length < 12) return 'Password must be at least 12 characters long.'
  if (password.length > 256) return 'Password must be at most 256 characters long.'
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length
  if (classes < 3) return 'Use at least three of: lowercase, uppercase, digits, symbols.'
  return null
}
