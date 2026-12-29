import { decryptSecret, hashRecoveryCode } from './totp'

export { hashRecoveryCode }

export function decryptedTotpOrNull(stored: string | null): string | null {
  if (!stored) return null
  try {
    return decryptSecret(stored)
  } catch {
    return null
  }
}
