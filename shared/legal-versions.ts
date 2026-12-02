// A published version is immutable. New content requires new versions and archive URLs.
export const LEGAL_VERSIONS = { terms: '2026-12-01.1', privacy: '2026-12-01.1' } as const
export const LEGAL_DOCUMENTS = {
  terms: '/legal/termos-2026-12-01.1.html',
  privacy: '/legal/privacidade-2026-12-01.1.html',
} as const
export function isCurrentLegalAcceptance(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  const value = data as Record<string, unknown>
  return value.acceptTerms === true && value.acknowledgePrivacy === true &&
    value.termsVersion === LEGAL_VERSIONS.terms && value.privacyVersion === LEGAL_VERSIONS.privacy
}
