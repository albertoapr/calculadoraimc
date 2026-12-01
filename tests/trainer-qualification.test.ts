import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AttributeValue } from '@aws-sdk/client-dynamodb'
import { canHireTrainer, qualificationStatus, hiringCondition } from '../amplify/functions/imc-submit/trainer-qualification'

const approved: Record<string, AttributeValue> = {
  active: { BOOL: true }, whatsappVerified: { BOOL: true },
  cref: { S: '123-G/RJ' }, graduacao: { S: 'graduado' },
  crefReviewStatus: { S: 'APPROVED' }, reviewedCref: { S: '123-G/RJ' },
}
test('only a verified and approved professional may be hired', () => {
  assert.equal(qualificationStatus(approved), 'APPROVED')
  assert.equal(canHireTrainer(approved), true)
  assert.equal(qualificationStatus({ ...approved, active: { BOOL: false } }), 'INACTIVE')
  assert.equal(qualificationStatus({ ...approved, whatsappVerified: { BOOL: false } }), 'PENDING_PHONE')
  assert.equal(qualificationStatus({ ...approved, cref: { S: '' }, graduacao: { S: 'estagiario' } }), 'INTERN')
  assert.equal(qualificationStatus({ ...approved, reviewedCref: { S: '456-G/RJ' } }), 'PENDING_REVIEW')
  assert.equal(qualificationStatus({ ...approved, crefReviewStatus: { S: 'REJECTED' } }), 'REJECTED')
  assert.equal(canHireTrainer({ active: { BOOL: true }, whatsappVerified: { BOOL: true }, cref: { S: '123-G/RJ' } }), false)
  assert.equal(canHireTrainer({ ...approved, cref: { S: 'invalid' }, reviewedCref: { S: 'invalid' } }), false)
})
test('commercial transaction rechecks current approval and phone', () => {
  const check = hiringCondition('trainers', 'Mesquita', 'trainer-1').ConditionCheck!
  assert.equal(check.Key?.trainerId?.S, 'trainer-1')
  assert.match(check.ConditionExpression!, /whatsappVerified = :yes/)
  assert.match(check.ConditionExpression!, /crefReviewStatus = :approved/)
  assert.match(check.ConditionExpression!, /reviewedCref = cref/)
  assert.match(check.ConditionExpression!, /graduacao <> :intern/)
})
