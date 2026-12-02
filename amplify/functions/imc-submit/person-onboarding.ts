import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { DynamoDBClient, GetItemCommand, PutItemCommand, TransactWriteItemsCommand, UpdateItemCommand, type TransactWriteItem, type AttributeValue } from '@aws-sdk/client-dynamodb'
import type { APIGatewayProxyEvent } from 'aws-lambda'
import { OAuth2Client } from 'google-auth-library'
import { findPersonIdByIdentification, identificationKey, listPersonProfiles } from './identity-store'
import { betaTrainersByPhone } from './beta-onboarding'
import { getCityKeys } from './cities'
import { QueryCommand } from '@aws-sdk/client-dynamodb'
import { LEGAL_VERSIONS, hasCurrentLegalAcceptance, isCurrentLegalAcceptance, recordPersonLegalAcceptance } from './legal-acceptance'

const db = new DynamoDBClient({})
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const stable = (prefix: string, value: string) => prefix + '_' + hash(value).slice(0, 32)
const now = () => Math.floor(Date.now() / 1000)
const table = (key: string) => { const name = process.env[key]; if (!name) throw new Error('TABLE_UNAVAILABLE'); return name }
const codes = () => table('IMC_REQUESTS_TABLE')
const people = () => table('FITPESO_PESSOA_TABLE')
const ids = () => table('FITPESO_PESSOA_IDENTIFICACAO_TABLE')
const customers = () => table('FITPESO_CUSTOMERS_TABLE')
const reply = (statusCode: number, body: Record<string, unknown>) => ({ statusCode, headers: {
  'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
  'access-control-allow-origin': '*', 'access-control-allow-headers': 'Content-Type, Authorization',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}, body: JSON.stringify(body) })
const validToken = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
const validPhone = (value: string) => /^\+55[1-9]{2}\d{8,9}$/.test(value)
const get = async (TableName: string, Key: Record<string, AttributeValue>) => (await db.send(new GetItemCommand({ TableName, Key, ConsistentRead: true }))).Item
const fail = (error: unknown) => {
  const kind = error instanceof Error ? error.name : typeof error
  console.warn('[person-onboarding] operation failed', { kind })
  return reply(kind === 'TransactionCanceledException' || kind === 'ConditionalCheckFailedException' ? 409 : 503,
    { error: 'Não foi possível concluir. Confira seus dados, tente novamente ou procure o suporte.' })
}
function sessionItem(pessoaId: string, whatsapp: string, token: string): Record<string, AttributeValue> {
  return { codeHash: { S: hash(token) }, flow: { S: 'fitpeso-person-session' }, pessoa_id: { S: pessoaId },
    ...(whatsapp ? { whatsapp: { S: whatsapp } } : {}), expiresAt: { N: String(now() + 43200) } }
}
async function googleProof(credential: unknown) {
  if (typeof credential !== 'string' || !credential) return null
  const audience = process.env.GOOGLE_OAUTH_CLIENT_ID
  if (!audience) throw new Error('GOOGLE_UNAVAILABLE')
  const payload = (await new OAuth2Client(audience).verifyIdToken({ idToken: credential, audience })).getPayload()
  if (!payload?.sub || !payload.email_verified || !payload.email) throw new Error('GOOGLE_INVALID')
  const email = payload.email.trim().toLowerCase()
  let photo = ''
  try {
    const url = new URL(payload.picture ?? '')
    if (url.protocol === 'https:' && (url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com')) && !url.username && !url.password) photo = url.href
  } catch { /* optional */ }
  return { sub: payload.sub, email, photo, name: typeof payload.name === 'string' ? payload.name.trim().slice(0, 80) : '' }
}
function identificationWrite(pessoaId: string, type: 'WHATSAPP' | 'GOOGLE' | 'EMAIL', value: string): TransactWriteItem {
  return { Update: { TableName: ids(), Key: { identificationKey: { S: identificationKey(type, value) } },
    UpdateExpression: 'SET pessoa_id = if_not_exists(pessoa_id, :p), #tipo = if_not_exists(#tipo, :t), verificado_em = if_not_exists(verificado_em, :at)',
    ConditionExpression: 'attribute_not_exists(identificationKey) OR pessoa_id = :p',
    ExpressionAttributeNames: { '#tipo': 'tipo' },
    ExpressionAttributeValues: { ':p': { S: pessoaId }, ':t': { S: type }, ':at': { S: new Date().toISOString() } },
  } }
}

/** A pessoa pode existir sem registro de usuário ou perfil. A prova é consumida atomicamente. */
export async function completePersonSignup(data: Record<string, unknown> | null) {
  const token = data?.sessionToken, code = data?.code
  const name = typeof data?.name === 'string' ? data.name.trim().replace(/\s+/g, ' ') : ''
  const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : ''
  if (!validToken(token) || typeof code !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(code) ||
      name.length < 2 || name.length > 80 || !/^[\p{L}\p{M} .'-]+$/u.test(name) ||
      (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))))
    return reply(400, { error: 'Confira o nome, e-mail e confirmação do WhatsApp.' })
  try {
    const proof = await get(codes(), { codeHash: { S: hash(code) } })
    const whatsapp = proof?.whatsapp?.S ?? ''
    if (proof?.flow?.S !== 'fitpeso-progressive-phone' || proof.signupRole?.S !== 'person' ||
        proof.sessionHash?.S !== hash(token) || !proof.consumedAt?.N || !validPhone(whatsapp) ||
        Number(proof.expiresAt?.N ?? 0) <= now()) return reply(403, { error: 'Confirme novamente seu WhatsApp.' })
    if (proof.completedAt?.N) {
      const session = await get(codes(), { codeHash: { S: hash(token) } })
      return session?.flow?.S === 'fitpeso-person-session' && session.whatsapp?.S === whatsapp && Number(session.expiresAt?.N ?? 0) > now()
        ? reply(200, { authenticated: true }) : reply(409, { error: 'Entre novamente.' })
    }
    let google: Awaited<ReturnType<typeof googleProof>>
    try { google = await googleProof(data?.googleCredential) }
    catch { return reply(401, { error: 'Confirme novamente sua conta Google.' }) }
    const phoneOwner = await findPersonIdByIdentification('WHATSAPP', whatsapp)
    const googleOwner = google ? await findPersonIdByIdentification('GOOGLE', google.sub) : null
    const emailOwner = google ? await findPersonIdByIdentification('EMAIL', google.email) : null
    const owners = new Set([phoneOwner, googleOwner, emailOwner].filter(Boolean))
    if (owners.size > 1) return reply(409, { error: 'Identificações vinculadas a contas diferentes. Procure o suporte.' })
    const legacy = await get(customers(), { whatsapp: { S: whatsapp } })
    const legacyTrainers = await betaTrainersByPhone(whatsapp)
    // No automatic merge of legacy identities or reactivation of disabled accounts.
    if (!phoneOwner && (legacy || legacyTrainers.length))
      return reply(409, { error: 'Já existe cadastro para este WhatsApp. Entre pelo fluxo de acesso existente.' })
    const pessoaId = phoneOwner ?? googleOwner ?? emailOwner ?? randomUUID()
    const person = await get(people(), { pessoa_id: { S: pessoaId } })
    if ((owners.size && !person) || person?.ativo?.BOOL === false || person?.status?.S === 'DELETION_REQUESTED')
      return reply(403, { error: 'Conta indisponível. Procure o suporte.' })
    // For a migrated person, keep canonical data intact. Never trust an email typed by the user as a verified identifier.
    const contactEmail = google?.email ?? email
    const writes: TransactWriteItem[] = [
      { Update: { TableName: codes(), Key: { codeHash: { S: hash(code) } },
        UpdateExpression: 'SET completedAt = :now',
        ConditionExpression: '#flow = :flow AND signupRole = :role AND sessionHash = :hash AND whatsapp = :phone AND expiresAt > :now AND attribute_exists(consumedAt) AND attribute_not_exists(completedAt)',
        ExpressionAttributeNames: { '#flow': 'flow' },
        ExpressionAttributeValues: { ':flow': { S: 'fitpeso-progressive-phone' }, ':role': { S: 'person' }, ':hash': { S: hash(token) }, ':phone': { S: whatsapp }, ':now': { N: String(now()) } },
      } },
      identificationWrite(pessoaId, 'WHATSAPP', whatsapp),
      { Put: { TableName: codes(), Item: sessionItem(pessoaId, whatsapp, token), ConditionExpression: 'attribute_not_exists(codeHash)' } },
    ]
    if (!person) writes.push({ Put: { TableName: people(), Item: {
      pessoa_id: { S: pessoaId }, nome: { S: name }, whatsapp: { S: whatsapp }, signupMode: { S: 'PERSON' },
      criado_em: { S: new Date().toISOString() }, ativo: { BOOL: true },
      ...(contactEmail ? { contato_email: { S: contactEmail } } : {}),
      ...(google?.photo ? { googlePhotoUrl: { S: google.photo } } : {}),
    }, ConditionExpression: 'attribute_not_exists(pessoa_id)' } })
    else writes.push({ Update: { TableName: people(), Key: { pessoa_id: { S: pessoaId } },
      UpdateExpression: 'SET whatsapp = if_not_exists(whatsapp, :phone)' + (google?.photo ? ', googlePhotoUrl = :photo' : ''),
      ConditionExpression: 'attribute_exists(pessoa_id) AND (attribute_not_exists(ativo) OR ativo = :active) AND (attribute_not_exists(whatsapp) OR whatsapp = :phone)',
      ExpressionAttributeValues: { ':phone': { S: whatsapp }, ':active': { BOOL: true }, ...(google?.photo ? { ':photo': { S: google.photo } } : {}) },
    } })
    if (google) writes.push(identificationWrite(pessoaId, 'GOOGLE', google.sub), identificationWrite(pessoaId, 'EMAIL', google.email))
    await db.send(new TransactWriteItemsCommand({ TransactItems: writes }))
    return reply(201, { authenticated: true })
  } catch (error) { return fail(error) }
}

/** Legacy identities may have a confirmed phone only in the identification table. */
async function confirmedPhoneForPerson(pessoaId: string, candidates: string[]) {
  for (const candidate of candidates) {
    if (validPhone(candidate) && await findPersonIdByIdentification('WHATSAPP', candidate) === pessoaId) return candidate
  }
  const phones = new Set<string>()
  for (const identification of await personIdentifications(pessoaId)) {
    const key = identification.identificationKey?.S ?? ''
    const phone = key.startsWith('WHATSAPP#') ? key.slice(9) : ''
    if (validPhone(phone) && await findPersonIdByIdentification('WHATSAPP', phone) === pessoaId) phones.add(phone)
  }
  return phones.size === 1 ? [...phones][0] : ''
}

async function personIdentifications(pessoaId: string) {
  const rows: Record<string, AttributeValue>[] = []
  let cursor: Record<string, AttributeValue> | undefined
  do {
    const page = await db.send(new QueryCommand({
      TableName: ids(), IndexName: 'IdentificacoesByPessoa',
      KeyConditionExpression: 'pessoa_id = :p', ExpressionAttributeValues: { ':p': { S: pessoaId } },
      ExclusiveStartKey: cursor,
    }))
    rows.push(...(page.Items ?? []))
    cursor = page.LastEvaluatedKey
  } while (cursor)
  return rows
}

export async function readPersonSession(event: APIGatewayProxyEvent) {
  const token = (event.headers?.authorization ?? event.headers?.Authorization ?? '').match(/^Bearer\s+([A-Za-z0-9_-]{43})$/i)?.[1]
  if (!token) return null
  const row = await get(codes(), { codeHash: { S: hash(token) } })
  const pessoaId = row?.pessoa_id?.S ?? ''
  if (row?.flow?.S !== 'fitpeso-person-session' || !pessoaId || Number(row.expiresAt?.N ?? 0) <= now()) return null
  const person = await get(people(), { pessoa_id: { S: pessoaId } })
  if (!person || person.ativo?.BOOL === false || person.status?.S === 'DELETION_REQUESTED') return null
  const whatsapp = await confirmedPhoneForPerson(pessoaId, [person.whatsapp?.S ?? '', row.whatsapp?.S ?? ''])
  const email = row.email?.S || person.contato_email?.S || ''
  // Existing phone-bound sessions remain valid; email sessions must still own their verified identifier.
  if (row.email?.S) {
    if (await findPersonIdByIdentification('EMAIL', row.email.S) !== pessoaId) return null
  } else if (!whatsapp) return null
  return { pessoaId, whatsapp, name: person.nome?.S ?? '', email, photo: person.googlePhotoUrl?.S ?? '', legalAccepted: hasCurrentLegalAcceptance(person) }
}
export async function personSessionResponse(event: APIGatewayProxyEvent) {
  try {
    const person = await readPersonSession(event)
    return person ? reply(200, { authenticated: true, person, profiles: await listPersonProfiles(person.pessoaId) }) : reply(401, { error: 'Entre novamente.' })
  } catch (error) { return fail(error) }
}
export async function acceptPersonLegal(event: APIGatewayProxyEvent, data: Record<string, unknown> | null) {
  try {
    const person = await readPersonSession(event)
    if (!person) return reply(401, { error: 'Entre novamente.' })
    if (!isCurrentLegalAcceptance(data)) return reply(400, { error: 'Leia e aceite os termos atuais e confirme a leitura da política de privacidade.' })
    if (!person.legalAccepted) {
      try { await recordPersonLegalAcceptance(person.pessoaId) }
      catch (error) {
        // Concurrent retries must not append duplicate receipts.
        const current = await readPersonSession(event)
        if (!current?.legalAccepted || current.pessoaId !== person.pessoaId) throw error
      }
    }
    return reply(200, { accepted: true, versions: LEGAL_VERSIONS })
  } catch (error) { return fail(error) }
}
/** Create only after a trusted email or Google proof. Never create a profile here. */
export async function ensureVerifiedEmailPerson(email: string, google?: { sub: string; name: string; photo: string }) {
  const byEmail = await findPersonIdByIdentification('EMAIL', email)
  const byGoogle = google ? await findPersonIdByIdentification('GOOGLE', google.sub) : null
  if (byEmail && byGoogle && byEmail !== byGoogle) throw new Error('IDENTITY_LINK_CONFLICT')
  const pessoaId = byEmail ?? byGoogle ?? randomUUID()
  const person = await get(people(), { pessoa_id: { S: pessoaId } })
  if (((byEmail || byGoogle) && !person) || person?.ativo?.BOOL === false || person?.status?.S === 'DELETION_REQUESTED') throw new Error('PERSON_UNAVAILABLE')
  const writes: TransactWriteItem[] = [identificationWrite(pessoaId, 'EMAIL', email)]
  if (google) writes.push(identificationWrite(pessoaId, 'GOOGLE', google.sub))
  if (!person) writes.push({ Put: { TableName: people(), Item: {
    pessoa_id: { S: pessoaId }, nome: { S: google?.name ?? '' }, contato_email: { S: email },
    signupMode: { S: 'PERSON' }, ativo: { BOOL: true }, criado_em: { S: new Date().toISOString() },
    ...(google?.photo ? { googlePhotoUrl: { S: google.photo } } : {}),
  }, ConditionExpression: 'attribute_not_exists(pessoa_id)' } })
  else writes.push({ Update: { TableName: people(), Key: { pessoa_id: { S: pessoaId } },
    UpdateExpression: 'SET contato_email = if_not_exists(contato_email, :email)' + (google?.photo ? ', googlePhotoUrl = if_not_exists(googlePhotoUrl, :photo)' : ''),
    ConditionExpression: 'attribute_exists(pessoa_id) AND (attribute_not_exists(ativo) OR ativo = :active)',
    ExpressionAttributeValues: { ':email': { S: email }, ':active': { BOOL: true }, ...(google?.photo ? { ':photo': { S: google.photo } } : {}) },
  } })
  await db.send(new TransactWriteItemsCommand({ TransactItems: writes }))
  return pessoaId
}
export function verifiedEmailSessionItem(pessoaId: string, email: string, token: string): Record<string, AttributeValue> {
  return { ...sessionItem(pessoaId, '', token), email: { S: email }, identityProof: { S: 'EMAIL' } }
}
/** Legacy email matches must be migrated through their existing authenticated access, not duplicated. */
async function hasLegacyEmail(email: string) {
  const customer = await db.send(new QueryCommand({ TableName: customers(), IndexName: 'CustomerByEmail',
    KeyConditionExpression: 'email = :email', ExpressionAttributeValues: { ':email': { S: email } }, Limit: 1 }))
  if (customer.Items?.length) return true
  for (const city of await getCityKeys()) {
    let cursor: Record<string, AttributeValue> | undefined
    do {
      const result = await db.send(new QueryCommand({ TableName: table('TRAINERS_TABLE'),
        KeyConditionExpression: 'city = :city', FilterExpression: 'email = :email',
        ExpressionAttributeValues: { ':city': { S: city }, ':email': { S: email } }, ExclusiveStartKey: cursor }))
      if (result.Items?.length) return true
      cursor = result.LastEvaluatedKey
    } while (cursor)
  }
  return false
}
export async function loginPersonGoogle(data: Record<string, unknown> | null) {
  try {
    const proof = await googleProof(data?.googleCredential)
    if (!proof) return reply(401, { error: 'Google não confirmado.' })
    const known = await findPersonIdByIdentification('GOOGLE', proof.sub) || await findPersonIdByIdentification('EMAIL', proof.email)
    if (!known && await hasLegacyEmail(proof.email))
      return reply(404, { error: 'Entre pelo acesso existente para vincular esta conta.' })
    const pessoaId = await ensureVerifiedEmailPerson(proof.email, proof)
    const token = randomBytes(32).toString('base64url')
    await db.send(new PutItemCommand({ TableName: codes(), Item: verifiedEmailSessionItem(pessoaId, proof.email, token), ConditionExpression: 'attribute_not_exists(codeHash)' }))
    return reply(200, { authenticated: true, sessionToken: token })
  } catch (error) { return fail(error) }
}

/** Attach a verified phone only to the person authenticated by email/Google. */
export async function attachPersonPhone(event: APIGatewayProxyEvent, data: Record<string, unknown> | null) {
  try {
    const person = await readPersonSession(event)
    if (!person) return reply(401, { error: 'Entre novamente.' })
    const token = data?.sessionToken, code = data?.code
    if (!validToken(token) || typeof code !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(code)) return reply(400, { error: 'Confirmação inválida.' })
    const name = typeof data?.name === 'string' ? data.name.trim().replace(/\s+/g, ' ') : ''
    if (name.length < 2 || name.length > 80 || !/^[\p{L}\p{M} .'-]+$/u.test(name)) return reply(400, { error: 'Informe seu nome completo.' })
    const proof = await get(codes(), { codeHash: { S: hash(code) } })
    const whatsapp = proof?.whatsapp?.S ?? ''
    if (proof?.flow?.S !== 'fitpeso-progressive-phone' || proof.signupRole?.S !== 'person' ||
        proof.sessionHash?.S !== hash(token) || !proof.consumedAt?.N || !validPhone(whatsapp) ||
        Number(proof.expiresAt?.N ?? 0) <= now()) return reply(403, { error: 'Confirme o WhatsApp novamente.' })
    if (person.whatsapp && person.whatsapp !== whatsapp) return reply(409, { error: 'Sua conta já possui outro WhatsApp confirmado.' })
    const owner = await findPersonIdByIdentification('WHATSAPP', whatsapp)
    const customer = await get(customers(), { whatsapp: { S: whatsapp } })
    if (owner && owner !== person.pessoaId) {
      // An email-first account created separately from a legacy customer can be reconciled
      // only with both proofs and the original customer's matching email. Never transfer profiles.
      if (!proof.completedAt?.N && await reconcileEmailOnlyPerson(event, person.pessoaId, owner, whatsapp, code, token, customer))
        return reply(200, { verified: true })
      return reply(409, { error: 'Este WhatsApp está vinculado a outra identidade. Entre com o acesso original ou procure o suporte para unificar as contas.' })
    }
    if (!owner) {
      const trainerRows = await betaTrainersByPhone(whatsapp)
      const matchingCustomer = !customer || (customer.pessoa_id?.S === person.pessoaId && customer.status?.S === 'ACTIVE' && customer.whatsappVerified?.BOOL === true)
      let matchingTrainers = true
      for (const trainer of trainerRows) {
        const row = await get(table('TRAINERS_TABLE'), { city: { S: trainer.city }, trainerId: { S: trainer.trainerId } })
        if (!row || row.pessoa_id?.S !== person.pessoaId || row.active?.BOOL !== true || row.whatsappVerified?.BOOL !== true) matchingTrainers = false
      }
      if (!matchingCustomer || !matchingTrainers)
        return reply(409, { error: 'Este número já possui cadastro. Entre na conta original para vincular os perfis.' })
    }
    if (proof.completedAt?.N) return person.whatsapp === whatsapp ? reply(200, { verified: true }) : reply(409, { error: 'Confirmação já utilizada.' })
    await db.send(new TransactWriteItemsCommand({ TransactItems: [
      { Update: { TableName: codes(), Key: { codeHash: { S: hash(code) } }, UpdateExpression: 'SET completedAt = :now',
        ConditionExpression: '#flow = :flow AND signupRole = :role AND sessionHash = :hash AND whatsapp = :phone AND expiresAt > :now AND attribute_exists(consumedAt) AND attribute_not_exists(completedAt)',
        ExpressionAttributeNames: { '#flow': 'flow' }, ExpressionAttributeValues: { ':flow': { S: 'fitpeso-progressive-phone' }, ':role': { S: 'person' }, ':hash': { S: hash(token) }, ':phone': { S: whatsapp }, ':now': { N: String(now()) } } } },
      identificationWrite(person.pessoaId, 'WHATSAPP', whatsapp),
      { Update: { TableName: people(), Key: { pessoa_id: { S: person.pessoaId } }, UpdateExpression: 'SET whatsapp = :phone, nome = :name',
        ConditionExpression: 'attribute_exists(pessoa_id) AND (attribute_not_exists(ativo) OR ativo = :active) AND (attribute_not_exists(whatsapp) OR whatsapp = :phone)',
        ExpressionAttributeValues: { ':phone': { S: whatsapp }, ':name': { S: name }, ':active': { BOOL: true } } } },
    ] }))
    return reply(200, { verified: true })
  } catch (error) { return fail(error) }
}


/** Recover the specific migration case: an empty email-first person and the
 * already verified legacy customer with the SAME verified email and phone.
 * Existing profiles, administrator identities and differing emails are never merged.
 * Source identity is retained as an inactive audit record, not deleted.
 */
async function reconcileEmailOnlyPerson(event: APIGatewayProxyEvent, source: string, target: string, whatsapp: string, code: string, proofToken: string, customer: Record<string, AttributeValue> | undefined) {
  const bearer = (event.headers?.authorization ?? event.headers?.Authorization ?? '').match(/^Bearer\s+([A-Za-z0-9_-]{43})$/i)?.[1]
  if (!bearer || source === target) return false
  const sessionKey = { codeHash: { S: hash(bearer) } }
  const session = await get(codes(), sessionKey)
  const email = session?.email?.S ?? ''
  if (!email || session?.flow?.S !== 'fitpeso-person-session' || session.pessoa_id?.S !== source ||
      Number(session.expiresAt?.N ?? 0) <= now() || await findPersonIdByIdentification('EMAIL', email) !== source) return false
  if (!customer || customer.pessoa_id?.S !== target || customer.status?.S !== 'ACTIVE' ||
      customer.whatsappVerified?.BOOL !== true || customer.isAdmin?.BOOL === true ||
      customer.email?.S?.trim().toLowerCase() !== email) return false
  const [from, to] = await Promise.all([get(people(), { pessoa_id: { S: source } }), get(people(), { pessoa_id: { S: target } })])
  if (!from || from.signupMode?.S !== 'PERSON' || from.ativo?.BOOL !== true || from.whatsapp?.S ||
      from.contato_email?.S !== email || from.deletionRequestedAt || from.deletionStatus ||
      !to || to.ativo?.BOOL === false || to.deletionRequestedAt || to.deletionStatus || (to.whatsapp?.S && to.whatsapp.S !== whatsapp)) return false
  if ((await listPersonProfiles(source)).length || (await listPersonProfiles(target)).some(p => p.tipo === 'ADMIN')) return false
  const roles = ['CLIENTE', 'PERSONAL', 'ADMIN']
  for (const role of roles) if (await get(table('FITPESO_USUARIO_TABLE'), { user_id: { S: stable('U', source + '#' + role) } })) return false
  if (await get(table('FITPESO_USUARIO_TABLE'), { user_id: { S: stable('U', target + '#ADMIN') } })) return false
  const identifiers = await personIdentifications(source)
  const emailKey = identificationKey('EMAIL', email)
  const keys = [...new Set([emailKey, ...identifiers.map(row => row.identificationKey?.S ?? '')])]
  // Limit recovery to one email and at most one Google identifier; other accounts need review.
  if (keys.some(key => key !== emailKey && !/^GOOGLE#\d{6,64}$/.test(key)) || keys.length > 2) return false
  const stamp = new Date().toISOString(), instant = String(now())
  const writes: TransactWriteItem[] = [
    { Update: { TableName: codes(), Key: { codeHash: { S: hash(code) } }, UpdateExpression: 'SET completedAt = :now',
      ConditionExpression: '#flow = :flow AND signupRole = :role AND sessionHash = :proof AND whatsapp = :phone AND expiresAt > :now AND attribute_exists(consumedAt) AND attribute_not_exists(completedAt)',
      ExpressionAttributeNames: { '#flow': 'flow' }, ExpressionAttributeValues: { ':flow': { S: 'fitpeso-progressive-phone' }, ':role': { S: 'person' }, ':proof': { S: hash(proofToken) }, ':phone': { S: whatsapp }, ':now': { N: instant } } } },
    { ConditionCheck: { TableName: ids(), Key: { identificationKey: { S: identificationKey('WHATSAPP', whatsapp) } }, ConditionExpression: 'pessoa_id = :target', ExpressionAttributeValues: { ':target': { S: target } } } },
    { ConditionCheck: { TableName: customers(), Key: { whatsapp: { S: whatsapp } },
      ConditionExpression: 'pessoa_id = :target AND #status = :active AND whatsappVerified = :yes AND email = :email AND (attribute_not_exists(isAdmin) OR isAdmin = :no)',
      ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':target': { S: target }, ':active': { S: 'ACTIVE' }, ':yes': { BOOL: true }, ':no': { BOOL: false }, ':email': { S: customer.email!.S! } } } },
    ...roles.map(role => ({ ConditionCheck: { TableName: table('FITPESO_USUARIO_TABLE'), Key: { user_id: { S: stable('U', source + '#' + role) } }, ConditionExpression: 'attribute_not_exists(user_id)' } })),
    { ConditionCheck: { TableName: table('FITPESO_USUARIO_TABLE'), Key: { user_id: { S: stable('U', target + '#ADMIN') } }, ConditionExpression: 'attribute_not_exists(user_id)' } },
    ...keys.map(key => ({ Update: { TableName: ids(), Key: { identificationKey: { S: key } },
      UpdateExpression: 'SET pessoa_id = :target', ConditionExpression: 'pessoa_id = :source',
      ExpressionAttributeValues: { ':target': { S: target }, ':source': { S: source } } } })),
    { Update: { TableName: people(), Key: { pessoa_id: { S: source } },
      UpdateExpression: 'SET ativo = :no, mergedIntoPersonId = :target, mergedAt = :stamp',
      ConditionExpression: 'signupMode = :mode AND ativo = :yes AND attribute_not_exists(whatsapp) AND contato_email = :email AND attribute_not_exists(deletionRequestedAt) AND attribute_not_exists(deletionStatus)',
      ExpressionAttributeValues: { ':mode': { S: 'PERSON' }, ':yes': { BOOL: true }, ':no': { BOOL: false }, ':target': { S: target }, ':stamp': { S: stamp }, ':email': { S: email } } } },
    { Update: { TableName: people(), Key: { pessoa_id: { S: target } },
      UpdateExpression: 'SET whatsapp = :phone, contato_email = if_not_exists(contato_email, :email)' + (from.googlePhotoUrl?.S ? ', googlePhotoUrl = if_not_exists(googlePhotoUrl, :photo)' : ''),
      ConditionExpression: 'attribute_exists(pessoa_id) AND (attribute_not_exists(ativo) OR ativo = :yes) AND (attribute_not_exists(whatsapp) OR whatsapp = :phone) AND attribute_not_exists(deletionRequestedAt) AND attribute_not_exists(deletionStatus)',
      ExpressionAttributeValues: { ':phone': { S: whatsapp }, ':email': { S: email }, ':yes': { BOOL: true }, ...(from.googlePhotoUrl?.S ? { ':photo': { S: from.googlePhotoUrl.S } } : {}) } } },
    { Update: { TableName: codes(), Key: sessionKey, UpdateExpression: 'SET pessoa_id = :target, whatsapp = :phone',
      ConditionExpression: '#flow = :flow AND pessoa_id = :source AND email = :email AND expiresAt > :now',
      ExpressionAttributeNames: { '#flow': 'flow' }, ExpressionAttributeValues: { ':flow': { S: 'fitpeso-person-session' }, ':source': { S: source }, ':target': { S: target }, ':phone': { S: whatsapp }, ':email': { S: email }, ':now': { N: instant } } } },
  ]
  await db.send(new TransactWriteItemsCommand({ TransactItems: writes }))
  return true
}

export async function addPersonCustomer(event: APIGatewayProxyEvent) {
  try {
    const person = await readPersonSession(event)
    if (!person) return reply(401, { error: 'Entre novamente.' })
    if (!person.legalAccepted) return reply(403, { error: 'Aceite os termos e confirme a leitura da política de privacidade antes de criar o perfil.' })
    const { pessoaId, whatsapp, name } = person
    if (!validPhone(whatsapp) || !name.trim()) return reply(403, { error: 'Confirme seu WhatsApp e nome antes de adicionar o perfil.' })
    const userId = stable('U', pessoaId + '#CLIENTE'), customerId = stable('C', whatsapp)
    if (await get(customers(), { whatsapp: { S: whatsapp } }) ||
        await get(table('FITPESO_USUARIO_TABLE'), { user_id: { S: userId } }))
      return reply(409, { error: 'Já existe perfil de cliente. Selecione o perfil existente ou procure o suporte.' })
    const stamp = new Date().toISOString(), token = randomBytes(32).toString('base64url')
    await db.send(new TransactWriteItemsCommand({ TransactItems: [
      { ConditionCheck: { TableName: ids(), Key: { identificationKey: { S: identificationKey('WHATSAPP', whatsapp) } }, ConditionExpression: 'pessoa_id = :p', ExpressionAttributeValues: { ':p': { S: pessoaId } } } },
      { ConditionCheck: { TableName: people(), Key: { pessoa_id: { S: pessoaId } }, ConditionExpression: 'termsVersion = :terms AND privacyVersion = :privacy AND attribute_exists(legalAcceptedAt) AND (attribute_not_exists(ativo) OR ativo = :yes)', ExpressionAttributeValues: { ':terms': { S: LEGAL_VERSIONS.terms }, ':privacy': { S: LEGAL_VERSIONS.privacy }, ':yes': { BOOL: true } } } },
      { Update: { TableName: table('FITPESO_TIPO_USUARIO_TABLE'), Key: { tipo_usuario_id: { N: '2' } },
        UpdateExpression: 'SET codigo = if_not_exists(codigo, :c), nome = if_not_exists(nome, :c)', ExpressionAttributeValues: { ':c': { S: 'CLIENTE' } } } },
      { Put: { TableName: table('FITPESO_USUARIO_TABLE'), Item: { user_id: { S: userId }, pessoa_id: { S: pessoaId }, tipo_usuario_id: { N: '2' }, tipo: { S: 'CLIENTE' }, ativo: { BOOL: true }, criado_em: { S: stamp } }, ConditionExpression: 'attribute_not_exists(user_id)' } },
      { Put: { TableName: table('FITPESO_CUSTOMER_V2_TABLE'), Item: { customer_id: { S: customerId }, user_id: { S: userId }, legacyWhatsapp: { S: whatsapp }, ativo: { BOOL: true } }, ConditionExpression: 'attribute_not_exists(customer_id)' } },
      { Put: { TableName: customers(), Item: { whatsapp: { S: whatsapp }, name: { S: name }, pessoa_id: { S: pessoaId }, user_id: { S: userId }, identitySource: { S: 'WHATSAPP' }, status: { S: 'ACTIVE' }, whatsappVerified: { BOOL: true }, createdAt: { S: stamp }, verifiedAt: { S: stamp } }, ConditionExpression: 'attribute_not_exists(whatsapp)' } },
      { Put: { TableName: codes(), Item: { codeHash: { S: hash(token) }, flow: { S: 'fitpeso-customer-login-session' }, identityProof: { S: 'WHATSAPP' }, whatsapp: { S: whatsapp }, expiresAt: { N: String(now() + 43200) } }, ConditionExpression: 'attribute_not_exists(codeHash)' } },
    ] }))
    return reply(201, { registered: true, sessionToken: token })
  } catch (error) { return fail(error) }
}

export async function preparePersonTrainer(event: APIGatewayProxyEvent) {
  try {
    const person = await readPersonSession(event)
    if (!person) return reply(401, { error: 'Entre novamente.' })
    if (!person.legalAccepted) return reply(403, { error: 'Aceite os termos e confirme a leitura da política de privacidade antes de criar o perfil.' })
    if (!validPhone(person.whatsapp) || !person.name.trim()) return reply(403, { error: 'Confirme seu WhatsApp e nome antes de adicionar o perfil.' })
    if ((await betaTrainersByPhone(person.whatsapp)).length || await get(table('FITPESO_USUARIO_TABLE'), { user_id: { S: stable('U', person.pessoaId + '#PERSONAL') } }))
      return reply(409, { error: 'Já existe perfil de personal. Selecione o perfil existente ou procure o suporte.' })
    const token = randomBytes(32).toString('base64url'), expiresAt = now() + 900
    await db.send(new PutItemCommand({ TableName: codes(), Item: {
      codeHash: { S: hash(token) }, flow: { S: 'fitpeso-beta-trainer-signup-session' },
      whatsapp: { S: person.whatsapp }, pessoa_id: { S: person.pessoaId }, name: { S: person.name }, expiresAt: { N: String(expiresAt) },
    }, ConditionExpression: 'attribute_not_exists(codeHash)' }))
    return reply(201, { started: true, sessionToken: token, expiresAt, whatsapp: person.whatsapp, name: person.name })
  } catch (error) { return fail(error) }
}

/** Called only after the role session and its canonical identity have been authenticated. */
export async function issuePersonFromProfile(pessoaId: string, whatsapp: string) {
  try {
    if (!pessoaId || !validPhone(whatsapp) || await findPersonIdByIdentification('WHATSAPP', whatsapp) !== pessoaId)
      return reply(409, { error: 'Confirme o WhatsApp da sua conta para gerenciar perfis.' })
    const person = await get(people(), { pessoa_id: { S: pessoaId } })
    if (!person || person.ativo?.BOOL === false || person.status?.S === 'DELETION_REQUESTED')
      return reply(403, { error: 'Conta indisponível.' })
    const token = randomBytes(32).toString('base64url')
    await db.send(new PutItemCommand({ TableName: codes(), Item: sessionItem(pessoaId, whatsapp, token), ConditionExpression: 'attribute_not_exists(codeHash)' }))
    return reply(200, { authenticated: true, sessionToken: token })
  } catch (error) { return fail(error) }
}
