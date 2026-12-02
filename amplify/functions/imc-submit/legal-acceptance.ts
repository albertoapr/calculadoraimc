import { DynamoDBClient, UpdateItemCommand, type AttributeValue } from '@aws-sdk/client-dynamodb'
import { LEGAL_VERSIONS, isCurrentLegalAcceptance } from '../../../shared/legal-versions'
export { LEGAL_VERSIONS, isCurrentLegalAcceptance }
const db = new DynamoDBClient({})
export function hasCurrentLegalAcceptance(row?: Record<string, AttributeValue>) {
  return row?.termsVersion?.S === LEGAL_VERSIONS.terms &&
    row?.privacyVersion?.S === LEGAL_VERSIONS.privacy && Boolean(row?.legalAcceptedAt?.S)
}
export function legalAcceptanceFields(source: string, at = new Date().toISOString()): Record<string, AttributeValue> {
  return { termsVersion: { S: LEGAL_VERSIONS.terms }, privacyVersion: { S: LEGAL_VERSIONS.privacy }, legalAcceptedAt: { S: at }, legalAcceptanceSource: { S: source } }
}
export async function recordPersonLegalAcceptance(pessoaId: string) {
  const table = process.env.FITPESO_PESSOA_TABLE
  if (!table) throw new Error('TABLE_UNAVAILABLE')
  const fields = legalAcceptanceFields('AUTHENTICATED_PERSON')
  await db.send(new UpdateItemCommand({
    TableName: table, Key: { pessoa_id: { S: pessoaId } },
    UpdateExpression: 'SET termsVersion = :terms, privacyVersion = :privacy, legalAcceptedAt = :at, legalAcceptanceSource = :source, legalAcceptanceHistory = list_append(if_not_exists(legalAcceptanceHistory, :empty), :entry)',
    ConditionExpression: 'attribute_exists(pessoa_id) AND (attribute_not_exists(ativo) OR ativo = :active) AND attribute_not_exists(deletionRequestedAt) AND (attribute_not_exists(#status) OR #status <> :deleted) AND (attribute_not_exists(termsVersion) OR termsVersion <> :terms OR attribute_not_exists(privacyVersion) OR privacyVersion <> :privacy OR attribute_not_exists(legalAcceptedAt))',
    ExpressionAttributeNames: { '#status': 'status' },
    ExpressionAttributeValues: { ':terms': fields.termsVersion!, ':privacy': fields.privacyVersion!, ':at': fields.legalAcceptedAt!, ':source': fields.legalAcceptanceSource!, ':empty': { L: [] }, ':entry': { L: [{ M: fields }] }, ':active': { BOOL: true }, ':deleted': { S: 'DELETION_REQUESTED' } },
  }))
}
