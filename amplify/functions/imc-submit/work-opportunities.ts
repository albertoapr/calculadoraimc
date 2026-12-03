import { randomUUID } from 'node:crypto'
import { BatchGetItemCommand, ConditionalCheckFailedException, DynamoDBClient, GetItemCommand, PutItemCommand, QueryCommand, type AttributeValue } from '@aws-sdk/client-dynamodb'
import type { APIGatewayProxyEvent } from 'aws-lambda'
import { getCities } from './cities'
import { opportunityIsActive, opportunityLifetimeSeconds, parseOpportunity, type OpportunityFields } from './work-opportunity-validation'

const db = new DynamoDBClient({})
type Item = Record<string, AttributeValue>
type Opportunity = OpportunityFields & {
  opportunityId: string
  personalId: string
  status: 'ACTIVE' | 'CLOSED' | 'PENDING' | 'REJECTED'
  sourceText?: string
  createdAt: string
  updatedAt: string
  expiresAt: number
}
const result = (status: number, body: Record<string, unknown>) => ({ status, body })
const fail = (status: number, error: string) => result(status, { error })
function fromItem(item: Item): Opportunity {
  return { gender: 'any', email: '', whatsapp: '', requirements: [], substituteTeacher: false, ...JSON.parse(item.details.S!), opportunityId: item.opportunityId.S!,
    personalId: item.personalId.S!, status: item.status.S!, createdAt: item.createdAt.S!,
    updatedAt: item.updatedAt.S!, expiresAt: Number(item.expiresAt.N) }
}
function toItem(value: Opportunity): Item {
  const { opportunityId, personalId, status, createdAt, updatedAt, expiresAt, ...details } = value
  return { opportunityId: { S: opportunityId }, personalId: { S: personalId }, status: { S: status },
    createdAt: { S: createdAt }, updatedAt: { S: updatedAt }, expiresAt: { N: String(expiresAt) },
    details: { S: JSON.stringify(details) } }
}
function present(value: Opportunity, owner: string, now: number) {
  const { personalId, ...data } = value
  const { sourceText, ...publicData } = data
  return { ...publicData, ...(owner === personalId || owner === '@admin' ? { sourceText } : {}),
    ...(!owner ? { contact: '', email: '', whatsapp: '' } : {}), mine: personalId === owner,
    status: value.status !== 'ACTIVE' ? value.status : opportunityIsActive(value.status, value.expiresAt, now) ? 'ACTIVE' : 'EXPIRED' }
}
async function validatedFields(data: Record<string, unknown> | null) {
  const fields = parseOpportunity(data)
  if (!fields) return null
  if (fields.publicationType === 'full') {
    const city = (await getCities()).find(c => c.cityId === fields.cityId && c.active)
    if (!city) return null
    fields.city = city.name + ', ' + city.state
  }
  return fields
}
export async function handleWorkOpportunities(event: APIGatewayProxyEvent, owner: string, data: Record<string, unknown> | null, admin = false, beta = false) {
  const table = process.env.T_OPP
  if (!table) return fail(503, 'Oportunidades temporariamente indisponíveis.')
  const now = Math.floor(Date.now() / 1000)
  const stamp = new Date().toISOString()
  const id = event.pathParameters?.opportunityId
  // A Beta consulta a autorização antes de interpretar o post. O handler já
  // verificou o segredo e o WhatsApp confirmado de um personal ativo.
  if (!id && event.httpMethod === 'POST' && event.queryStringParameters?.validateSender === 'true') {
    return beta && owner ? result(200, { authorized: true }) : fail(403, 'Acesso não autorizado.')
  }
  if (!id && event.httpMethod === 'GET') {
    const mine = event.queryStringParameters?.mine === 'true'
    const pending = admin && event.queryStringParameters?.pending === 'true'
    const rows: Opportunity[] = []
    let cursor: Item | undefined
    do {
      const page = await db.send(new QueryCommand({
        TableName: table, IndexName: mine ? 'OpportunitiesByOwner' : 'OpportunitiesByStatus',
        KeyConditionExpression: mine ? 'personalId = :owner' : '#status = :active AND expiresAt > :now',
        ExpressionAttributeNames: mine ? undefined : { '#status': 'status' },
        ExpressionAttributeValues: mine ? { ':owner': { S: owner } } : { ':active': { S: pending ? 'PENDING' : 'ACTIVE' }, ':now': { N: String(pending ? 0 : now) } },
        ExclusiveStartKey: cursor, ScanIndexForward: false,
      }))
      rows.push(...(page.Items ?? []).map(fromItem))
      cursor = page.LastEvaluatedKey
    } while (cursor)
    // GSI é eventualmente consistente: confirma estado atual antes de divulgar contatos.
    const current = []
    for (let offset = 0; offset < rows.length; offset += 100) {
      let keys = rows.slice(offset, offset + 100).map(row => ({ opportunityId: { S: row.opportunityId } }))
      for (let attempt = 0; keys.length && attempt < 5; attempt++) {
        if (attempt) await new Promise(resolve => setTimeout(resolve, 50 * 2 ** attempt))
        const page = await db.send(new BatchGetItemCommand({ RequestItems: { [table]: { Keys: keys, ConsistentRead: true } } }))
        for (const item of page.Responses?.[table] ?? []) {
          const value = fromItem(item)
          if (pending ? value.status === 'PENDING' : mine ? value.personalId === owner : opportunityIsActive(value.status, value.expiresAt, Math.floor(Date.now() / 1000))) current.push(value)
        }
        keys = (page.UnprocessedKeys?.[table]?.Keys ?? []) as typeof keys
      }
      if (keys.length) throw new Error('OPPORTUNITIES_READ_INCOMPLETE')
    }
    const responseNow = Math.floor(Date.now() / 1000)
    return result(200, { opportunities: current
      .filter(v => pending || mine || opportunityIsActive(v.status, v.expiresAt, responseNow))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(v => present(v, admin ? '@admin' : owner, responseNow)) })
  }
  if (!id && event.httpMethod === 'POST') {
    const fields = await validatedFields(data)
    if (!fields) return fail(400, 'Confira os campos obrigatórios, cidade, horários e o valor da hora-aula, se informado.')
    const value: Opportunity = { ...fields, opportunityId: randomUUID(), personalId: owner,
      status: beta ? 'ACTIVE' : 'PENDING', createdAt: stamp, updatedAt: stamp, expiresAt: now + opportunityLifetimeSeconds,
      ...(beta && typeof data?.sourceText === 'string' ? { sourceText: data.sourceText.slice(0, 4000) } : {}) }
    await db.send(new PutItemCommand({ TableName: table, Item: toItem(value), ConditionExpression: 'attribute_not_exists(opportunityId)' }))
    return result(201, { opportunity: present(value, owner, now) })
  }
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return fail(404, 'Oportunidade não encontrada.')
  const item = (await db.send(new GetItemCommand({ TableName: table, Key: { opportunityId: { S: id } }, ConsistentRead: true }))).Item
  if (!item) return fail(404, 'Oportunidade não encontrada.')
  const previous = fromItem(item)
  if (!admin && previous.personalId !== owner) return fail(403, 'Somente o autor pode alterar esta divulgação.')
  let value: Opportunity = { ...previous, updatedAt: stamp }
  if (admin) {
    if (event.httpMethod !== 'PUT' || previous.status !== 'PENDING' || (data?.decision !== 'approve' && data?.decision !== 'reject')) return fail(409, 'Revisão inválida.')
    value.status = data.decision === 'approve' ? 'ACTIVE' : 'REJECTED'
    if (value.status === 'ACTIVE') { value.createdAt = stamp; value.expiresAt = now + opportunityLifetimeSeconds }
  } else if (event.httpMethod === 'PUT') {
    if (previous.status !== 'PENDING' && !opportunityIsActive(previous.status, previous.expiresAt, now)) return fail(409, 'Republique a oportunidade para editá-la.')
    const fields = await validatedFields(data)
    if (!fields) return fail(400, 'Confira os dados da oportunidade.')
    value = { ...value, ...fields, status: 'PENDING' }
  } else if (event.httpMethod === 'DELETE') {
    value.status = 'CLOSED'
  } else if (event.httpMethod === 'POST' && event.resource.endsWith('/republish')) {
    if (previous.status === 'PENDING' || opportunityIsActive(previous.status, previous.expiresAt, now)) return fail(409, 'A oportunidade está ativa ou aguardando aprovação.')
    value.status = 'PENDING'
    value.createdAt = stamp
    value.expiresAt = now + opportunityLifetimeSeconds
  } else return fail(405, 'Operação não permitida.')
  try {
    await db.send(new PutItemCommand({ TableName: table, Item: toItem(value),
      ConditionExpression: 'personalId = :owner AND updatedAt = :previous',
      ExpressionAttributeValues: { ':owner': { S: previous.personalId }, ':previous': { S: previous.updatedAt } } }))
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return fail(409, 'A divulgação foi alterada. Atualize a lista.')
    throw error
  }
  return result(200, { opportunity: present(value, admin ? '@admin' : owner, now) })
}
