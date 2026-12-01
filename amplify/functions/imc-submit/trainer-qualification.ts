import type { AttributeValue, TransactWriteItem } from '@aws-sdk/client-dynamodb'

export type QualificationStatus = 'INACTIVE' | 'PENDING_PHONE' | 'INTERN' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED'
type Row = Record<string, AttributeValue>
export const validQualificationCref = (cref: string) => /^[0-9]{1,10}-[GP]\/[A-Z]{2}$/.test(cref)
export function qualificationStatus(row?: Row): QualificationStatus {
  if (!row || row.active?.BOOL !== true) return 'INACTIVE'
  if (row.whatsappVerified?.BOOL !== true) return 'PENDING_PHONE'
  const cref = row.cref?.S ?? ''
  if (!cref.trim() || row.graduacao?.S === 'estagiario') return 'INTERN'
  if (!validQualificationCref(cref)) return 'PENDING_REVIEW'
  if (row.reviewedCref?.S !== cref) return 'PENDING_REVIEW'
  if (row.crefReviewStatus?.S === 'APPROVED') return 'APPROVED'
  if (row.crefReviewStatus?.S === 'REJECTED') return 'REJECTED'
  return 'PENDING_REVIEW'
}
export const canHireTrainer = (row?: Row) => qualificationStatus(row) === 'APPROVED'
export function trainerQualification(row?: Row) {
  return { qualificationStatus: qualificationStatus(row), canBeHired: canHireTrainer(row) }
}
// All writers of new commercial relationships must recheck eligibility atomically.
export function hiringCondition(table: string, city: string, trainerId: string): TransactWriteItem {
  return { ConditionCheck: {
    TableName: table, Key: { city: { S: city }, trainerId: { S: trainerId } },
    ConditionExpression: '#active = :yes AND whatsappVerified = :yes AND crefReviewStatus = :approved AND reviewedCref = cref AND attribute_exists(cref) AND cref <> :empty AND (attribute_not_exists(graduacao) OR graduacao <> :intern)',
    ExpressionAttributeNames: { '#active': 'active' },
    ExpressionAttributeValues: { ':yes': { BOOL: true }, ':approved': { S: 'APPROVED' }, ':empty': { S: '' }, ':intern': { S: 'estagiario' } },
  } }
}
