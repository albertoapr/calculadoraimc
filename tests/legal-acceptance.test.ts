import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { LEGAL_VERSIONS, LEGAL_DOCUMENTS, isCurrentLegalAcceptance } from '../shared/legal-versions'
import { hasCurrentLegalAcceptance, legalAcceptanceFields } from '../amplify/functions/imc-submit/legal-acceptance'

test('acceptance requires both independent explicit confirmations and current versions', () => {
  const current = { termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy, acceptTerms: true, acknowledgePrivacy: true }
  assert.equal(isCurrentLegalAcceptance(current), true)
  for (const data of [null, {}, { ...current, acceptTerms: false }, { ...current, acknowledgePrivacy: false }, { ...current, privacyVersion: 'old' }, { ...current, acceptTerms: 'true' }])
    assert.equal(isCurrentLegalAcceptance(data), false)
})
test('stored receipt requires both versions and timestamp', () => {
  const receipt = legalAcceptanceFields('AUTHENTICATED_PERSON', '2026-12-01T12:00:00.000Z')
  assert.equal(hasCurrentLegalAcceptance(receipt), true)
  assert.equal(receipt.legalAcceptedAt.S, '2026-12-01T12:00:00.000Z')
  assert.equal(hasCurrentLegalAcceptance({ ...receipt, termsVersion: { S: 'old' } }), false)
  assert.equal(hasCurrentLegalAcceptance({ ...receipt, legalAcceptedAt: { S: '' } }), false)
  assert.equal(hasCurrentLegalAcceptance(undefined), false)
})
test('the current immutable document URLs exist and identify their version', async () => {
  for (const path of Object.values(LEGAL_DOCUMENTS)) {
    const html = await readFile(new URL('../public' + path, import.meta.url), 'utf8')
    assert.match(html, /2026-12-01\.1/)
    assert.match(html, /Minuta para homologação/)
  }
})
