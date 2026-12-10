import { handleWorkOpportunities } from './work-opportunities'
import { newTrainerSignupToken, trainerSignupTokenHash, matchesTrainerSignupToken } from './trainer-signup-proof'
import { trainerCityChanges } from './trainer-cities'
import { validTrainerSlug, trainerSlugCandidate } from './trainer-slug'
import { LEGAL_VERSIONS, isCurrentLegalAcceptance, legalAcceptanceFields } from './legal-acceptance'
import { renderTrainerShare, publicSiteOrigin, sharePageHeaders } from './trainer-share'
import { canHireTrainer, trainerQualification, hiringCondition, validQualificationCref } from './trainer-qualification'
import { loadPersonFields, seedPersonFields, setVerifiedGooglePersonPhoto, savePersonFields, savePersonPhoto, personPhotoReference } from './person-profile'
import { hasAdminRole, listAdminCustomers, promoteAdminCustomer, updateAdminCustomer } from './admin-customers'
import { startGooglePhoneVerification, googlePhoneVerificationStatus, verifyGooglePhoneFromBeta } from './google-phone-verification'
import { getActiveCityKeys, getCities, getCityKeys, writeCity } from './cities'
import { requestCity, listCityRequests, reviewCityRequest } from './city-requests'
import { listAcademies, getAcademy, createAcademy, updateAcademy, deactivateAcademy, parseSignupAcademies, planSignupAcademies } from './academies'
import { completePersonSignup, readPersonSession, personSessionResponse, loginPersonGoogle, addPersonCustomer, preparePersonTrainer, issuePersonFromProfile, attachPersonPhone, acceptPersonLegal } from './person-onboarding'
import { startPhoneSignup, phoneSignupStatus, verifyPhoneSignupFromBeta, verifyProgressivePhone, completePhoneSignup } from './progressive-phone'
import { beginEmailLogin, emailLoginStatus, verifyEmailLogin } from './email-login'
import { createWhatsAppMagicLink, type WhatsAppLinkRole } from './whatsapp-login-link'
import { betaOnboardingCommand, betaOnboardingTemplate, redeemBetaTrainerSignup, completeBetaTrainerSignup } from './beta-onboarding'
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  GetItemCommand,
  BatchGetItemCommand,
  DeleteItemCommand,
  PutItemCommand,
  QueryCommand,
  ScanCommand,
  type AttributeValue,
  type TransactWriteItem,
  TransactionCanceledException,
  TransactWriteItemsCommand,
  UpdateItemCommand,
} from '@aws-sdk/client-dynamodb'
import nodemailer from 'nodemailer'
import { OAuth2Client } from 'google-auth-library'
import { syncGoogleCustomerIdentity, syncWhatsappCustomerIdentity, syncWhatsappTrainerIdentity, syncEmailCustomerIdentity, syncEmailTrainerIdentity, registerGoogleCustomerIdentity, loadGoogleCustomerIdentity, syncProvisionalGoogleCustomerIdentity, activateGoogleTrainerIdentity } from './identity-bootstrap'
import { findPersonIdByIdentification, identificationKey, listPersonProfiles, resolveVerifiedIdentity } from './identity-store'
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3'
import type { APIGatewayProxyHandler } from 'aws-lambda'

const dynamodb = new DynamoDBClient({})
const bannerStorage = new S3Client({})
const codeLifetimeSeconds = 15 * 60
const corsHeaders = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'Content-Type, Authorization, X-Fitpeso-Verification-Secret',
  'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
}

function response(statusCode: number, body: Record<string, unknown>) {
  return { statusCode, headers: corsHeaders, body: JSON.stringify(body) }
}

function parseBody(event: Parameters<APIGatewayProxyHandler>[0], maxBytes = 8192) {
  if (typeof event.body !== 'string') return null
  const body = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body
  if (Buffer.byteLength(body, 'utf8') > maxBytes) return null
  try { return JSON.parse(body) as Record<string, unknown> } catch { return null }
}

function getBetaDisplayName(data: Record<string, unknown> | null): string {
  const name = typeof data?.name === 'string' ? data.name.trim().replace(/\s+/g, ' ') : ''
  return name.length >= 2 && name.length <= 80 && /^[\p{L}\p{M} .'-]+$/u.test(name) ? name : ''
}

function isValidPreferredStartDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  return value >= today
}

function isValidRequest(data: Record<string, unknown> | null) {
  if (!data || data.consent !== true) return false
  const name = typeof data.clientName === 'string' ? data.clientName.trim().replace(/\s+/g, ' ') : ''
  const city = typeof data.city === 'string' ? data.city.trim().replace(/\s+/g, ' ') : ''
  const phone = normalizePhone(data.clientPhone)
  const email = typeof data.email === 'string' ? data.email.trim() : ''
  const instagram = data.clientInstagram === undefined ? '' : typeof data.clientInstagram === 'string' ? data.clientInstagram.trim() : null
  const objectives = ['Emagrecimento', 'Musculação', 'Outros', 'Hipertrofia', 'Condicionamento físico', 'Saúde e qualidade de vida', 'Reabilitação', 'Outro']
  const trainerGenderPreferences = ['indiferente', 'feminino', 'masculino']
  const clientGenderOptions = ['feminino', 'masculino', 'nao_informar']
  const desiredDurations = ['Aula avulsa', '1 mês', '2 meses', '3 meses', '4 meses', '5 meses', '6 meses']
  const days = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo']
  const shifts = ['Manhã', 'Tarde', 'Noite']
  const trainingDays = data.trainingDays
  const trainingShifts = data.trainingShifts
  const gymName = data.gymName === undefined ? '' : typeof data.gymName === 'string' ? data.gymName.trim() : null

  return name.length >= 2 && name.length <= 80 && /^[\p{L}\p{M} .'-]+$/u.test(name) &&
    Boolean(phone) &&
    (email === '' || (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) &&
    typeof instagram === 'string' && (instagram === '' || (/^@[A-Za-z0-9._]{1,30}$/.test(instagram) && !instagram.includes('..') && !instagram.endsWith('.'))) &&
    (city.length >= 2 && city.length <= 84) &&
    (Number.isInteger(data.age) && Number(data.age) >= 1 && Number(data.age) <= 120) &&
    (data.clientGender === undefined || clientGenderOptions.includes(String(data.clientGender))) &&
    (data.objective === '' || objectives.includes(String(data.objective))) &&
    (data.trainerGenderPreference === undefined || trainerGenderPreferences.includes(String(data.trainerGenderPreference))) &&
    (data.desiredDuration === undefined || data.desiredDuration === '' || desiredDurations.includes(String(data.desiredDuration))) &&
    (data.singleLesson === undefined || typeof data.singleLesson === 'boolean') &&
    (data.withCompanion === undefined || typeof data.withCompanion === 'boolean') &&
    (data.singleLesson !== true || data.desiredDuration === 'Aula avulsa') &&
    (data.attendsGym === undefined || typeof data.attendsGym === 'boolean') &&
    (gymName === '' || (data.attendsGym === true && typeof gymName === 'string' && gymName.length <= 160)) &&
    (typeof data.sessionsPerWeek === 'number' && Number.isInteger(data.sessionsPerWeek) && data.sessionsPerWeek >= 1 && data.sessionsPerWeek <= 7) &&
    Array.isArray(trainingDays) && trainingDays.length > 0 && trainingDays.every(day => days.includes(String(day))) &&
    Array.isArray(trainingShifts) && trainingShifts.length > 0 && trainingShifts.every(shift => shifts.includes(String(shift)))
}

function normalizePhone(value: unknown) {
  if (typeof value !== 'string') return ''
  let digits = value.replace(/\D/g, '')
  if (digits.startsWith('0')) digits = digits.slice(1)
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`
  return /^55[1-9]{2}9?\d{8}$/.test(digits) ? `+${digits}` : ''
}

function hashCode(code: string) {
  return createHash('sha256').update(code).digest('hex')
}

async function getTrainerEmailsForCity(city: string) {
  const tableName = process.env.TRAINERS_TABLE
  if (!tableName) throw new Error('Trainer directory is not configured')
  const result = await dynamodb.send(new QueryCommand({
    TableName: tableName,
    KeyConditionExpression: '#city = :city',
    ExpressionAttributeNames: { '#city': 'city' },
    ExpressionAttributeValues: { ':city': { S: city } },
  }))
  const matchingEmails = (result.Items ?? [])
    .filter(canHireTrainer)
    .map(item => typeof item.email?.S === 'string' ? item.email.S.trim().toLowerCase() : '')
    .filter(email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))

  return [...new Set(matchingEmails)]
}

async function getPublicTrainerById(trainerId: string) {
  const tableName = process.env.TRAINERS_TABLE
  if (!tableName) throw new Error('Trainer directory is not configured')

  const result = await dynamodb.send(new QueryCommand({
    TableName: tableName,
    IndexName: 'TrainerById',
    KeyConditionExpression: '#trainerId = :trainerId',
    FilterExpression: '#active = :active',
    ProjectionExpression: '#city, #name, #active',
    ExpressionAttributeNames: {
      '#trainerId': 'trainerId',
      '#city': 'city',
      '#name': 'name',
      '#active': 'active',
    },
    ExpressionAttributeValues: {
      ':trainerId': { S: trainerId },
      ':active': { BOOL: true },
    },
  }))

  const item = (result.Items ?? []).find(candidate => {
    const name = candidate.name?.S?.trim() ?? ''
    return candidate.active?.BOOL === true && name.length >= 2 && name.length <= 80
  })
  if (!item) return null
  const name = item.name?.S?.trim() ?? ''
  if (!name) return null
  const city = item.city?.S ?? ''
  if (!city) return null
  const full = await dynamodb.send(new GetItemCommand({
    TableName: tableName, Key: { city: { S: city }, trainerId: { S: trainerId } },
  }))
  const profile = full.Item
  if (!profile || profile.active?.BOOL !== true || profile.whatsappVerified?.BOOL !== true) return null
  const hiringCities = (await getTrainerRows(trainerId)).filter(canHireTrainer).map(row => row.city?.S ?? '').filter(Boolean)
  const shared = await loadPersonFields(profile.pessoa_id?.S, {
    name, googlePhotoUrl: googleProfilePhotoUrl(profile.googlePhotoUrl?.S), dateOfBirth: '',
  })
  return {
    trainerId, name: shared.name, googlePhotoUrl: shared.googlePhotoUrl, slug: profile.slug?.S ?? '',
    graduacao: resolveGraduacao(profile.cref?.S ?? '', profile.graduacao?.S), ...trainerQualification(profile), cities: [...new Set(hiringCities)],
    tagline: profile.tagline?.S ?? '',
    aboutMe: profile.aboutMe?.S ?? '',
    education: profile.education?.S ?? '',
    workingMethod: profile.workingMethod?.S ?? '',
    pricing: profile.pricing?.S ?? '',
    bannerUpdatedAt: profile.bannerUpdatedAt?.S ?? '',
    academyIds: (profile.academyIds?.L ?? []).map(value => value.S ?? '').filter(Boolean),
    academias: (profile.academias?.L ?? []).map(value => value.S ?? '').filter(Boolean),
  }
}

async function getPublicTrainerBySlug(slug: string) {
  const tableName = process.env.T_TRAINER_SLUG
  if (!tableName) throw new Error('Trainer slug directory is not configured')
  const result = await dynamodb.send(new GetItemCommand({
    TableName: tableName,
    Key: { slug: { S: slug } },
    ProjectionExpression: '#trainerId',
    ExpressionAttributeNames: { '#trainerId': 'trainerId' },
  }))
  const trainerId = result.Item?.trainerId?.S
  return trainerId ? getPublicTrainerById(trainerId) : null
}

async function getTrainerSharePage(event: Parameters<APIGatewayProxyHandler>[0]) {
  const slug = event.pathParameters?.slug?.trim() ?? ''
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug)) return response(404, { error: 'Perfil indisponível.' })
  try {
    const trainer = await getPublicTrainerBySlug(slug)
    if (!trainer) return response(404, { error: 'Perfil indisponível.' })
    const origin = publicSiteOrigin(process.env.FITPESO_WHATSAPP_LOGIN_URL)
    const domain = event.requestContext?.domainName ?? ''
    const stage = event.requestContext?.stage ?? ''
    const shareUrl = /^[a-z0-9]+\.execute-api\.[a-z0-9-]+\.amazonaws\.com$/.test(domain) && /^[a-zA-Z0-9_-]+$/.test(stage)
      ? 'https://' + domain + '/' + stage + '/api/trainers/share/' + encodeURIComponent(slug) : ''
    return { statusCode: 200, headers: sharePageHeaders, body: renderTrainerShare(trainer, origin, shareUrl) }
  } catch { return response(503, { error: 'Página indisponível temporariamente.' }) }
}

function validAcademias(value: unknown) {
  return Array.isArray(value) && value.length <= 5 && value.every(x => typeof x === 'string' && x.trim() === x && x.length >= 2 && x.length <= 60) &&
    new Set(value.map((x: string) => x.toLocaleLowerCase('pt-BR'))).size === value.length
}

function resolveGraduacao(cref: string, value: unknown): 'estagiario' | 'graduado' | 'pos_graduado' {
  return !cref.trim() ? 'estagiario' : value === 'pos_graduado' ? 'pos_graduado' : 'graduado'
}
function validGraduacao(value: unknown) {
  return value === undefined || value === 'estagiario' || value === 'graduado' || value === 'pos_graduado'
}

function isValidTrainerRegistration(data: Record<string, unknown> | null, allowIncompletePublicProfile = false) {
  if (!data) return false
  const name = typeof data.name === 'string' ? data.name.trim().replace(/\s+/g, ' ') : ''
  const phone = normalizePhone(data.whatsapp)
  const sex = data.sex
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : ''
  const slug = typeof data.slug === 'string' ? data.slug.trim().toLowerCase() : ''
  const instagram = typeof data.instagram === 'string' ? data.instagram.trim() : ''
  const cref = typeof data.cref === 'string' ? data.cref.trim() : ''
  const cities = data.cities
  return validGraduacao(data.graduacao) && name.length >= 2 && name.length <= 80 && /^[\p{L}\p{M} .'-]+$/u.test(name) && Boolean(phone) &&
    (sex === 'masculino' || sex === 'feminino' || (allowIncompletePublicProfile && (sex === '' || sex === undefined))) && (!data.dateOfBirth || isValidBirthDate(data.dateOfBirth)) &&
    (email === '' || (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) &&
    (validTrainerSlug(slug) || (allowIncompletePublicProfile && data.slug === undefined)) &&
    ((allowIncompletePublicProfile && (data.instagram === undefined || data.instagram === '')) ||
      (/^@[A-Za-z0-9._]{1,30}$/.test(instagram) && !instagram.includes('..') && !instagram.endsWith('.'))) &&
    (cref === '' || (cref.length <= 40 && /^[\p{L}\p{M}0-9 ./-]+$/u.test(cref))) &&
    (data.academias === undefined || validAcademias(data.academias)) &&
    (data.newAcademies === undefined || (Array.isArray(cities) && Array.isArray(data.academias) && parseSignupAcademies(data.newAcademies, cities, data.academias) !== null)) &&
    Array.isArray(cities) && cities.length >= 1 && cities.length <= 2 &&
    new Set(cities).size === cities.length && cities.every(city => typeof city === 'string' && city.length >= 2 && city.length <= 84)
}

function isValidCustomerRegistration(data: Record<string, unknown> | null) {
  if (!data) return false
  const name = typeof data.name === 'string' ? data.name.trim().replace(/\s+/g, ' ') : ''
  const whatsapp = normalizePhone(data.whatsapp)
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : ''
  const sessionToken = typeof data.sessionToken === 'string' ? data.sessionToken : ''
  return name.length >= 2 && name.length <= 80 && /^[\p{L}\p{M} .'-]+$/u.test(name) &&
    (Boolean(whatsapp) || (typeof data.googleCredential === 'string' && data.googleCredential.length > 0)) &&
    (email === '' || (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) &&
    (!data.dateOfBirth || isValidBirthDate(data.dateOfBirth)) &&
    (data.sex === undefined || data.sex === 'masculino' || data.sex === 'feminino') &&
    (data.heightCm === undefined || (typeof data.heightCm === 'number' && Number.isFinite(data.heightCm) && data.heightCm >= 80 && data.heightCm <= 250)) &&
    (sessionToken === '' || /^[A-Za-z0-9_-]{43}$/.test(sessionToken))
}

async function registerCustomer(data: Record<string, unknown>) {
  const customersTable = process.env.FITPESO_CUSTOMERS_TABLE
  const codesTable = process.env.IMC_REQUESTS_TABLE
  if (!customersTable || !codesTable) throw new Error('Customer registration is not configured')
  const whatsapp = normalizePhone(data.whatsapp)
  const name = typeof data.name === 'string' ? data.name.trim().replace(/\s+/g, ' ') : ''
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : ''
  const dateOfBirth = typeof data.dateOfBirth === 'string' ? data.dateOfBirth : ''
  const sessionToken = typeof data.sessionToken === 'string' ? data.sessionToken : ''
  const sex = data.sex === 'masculino' || data.sex === 'feminino' ? data.sex : ''
  const heightCm = typeof data.heightCm === 'number' ? data.heightCm : undefined
  let googleSubject = ''
  let verifiedGooglePhotoUrl = ''
  if (typeof data.googleCredential === 'string' && data.googleCredential) {
    const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID
    if (!clientId) throw new Error('Login Google indisponível.')
    const ticket = await new OAuth2Client(clientId).verifyIdToken({
      idToken: data.googleCredential, audience: clientId,
    })
    const googlePayload = ticket.getPayload()
    if (!googlePayload?.email_verified || !email || googlePayload.email?.trim().toLowerCase() !== email)
      throw new Error('O e-mail do cadastro precisa ser o mesmo da conta Google autenticada.')
    googleSubject = googlePayload.sub ?? ''
    verifiedGooglePhotoUrl = googleProfilePhotoUrl(googlePayload.picture)
  }
  if (!whatsapp) {
    if (!googleSubject || !email) throw new Error('Conta Google verificada obrigatória para cadastro sem WhatsApp.')
    const byEmail = await dynamodb.send(new QueryCommand({
      TableName: customersTable, IndexName: 'CustomerByEmail',
      KeyConditionExpression: '#email = :email',
      ExpressionAttributeNames: { '#email': 'email' },
      ExpressionAttributeValues: { ':email': { S: email } },
    }))
    if (byEmail.Items?.some(item => item.status?.S === 'ACTIVE'))
      throw new Error('Esta conta Google já está cadastrada. Entre em vez de cadastrar.')
    const profile = await registerGoogleCustomerIdentity({
      legalAccepted: true,
      sub: googleSubject, email, name,
      googlePhotoUrl: verifiedGooglePhotoUrl, ...(sex ? { sex } : {}),
      ...(heightCm !== undefined ? { heightCm } : {}),
    })
    return { googleOnly: true, customerId: profile.customerId }
  }
  const existing = await dynamodb.send(new GetItemCommand({
    TableName: customersTable,
    Key: { whatsapp: { S: whatsapp } },
    ProjectionExpression: '#verified',
    ExpressionAttributeNames: { '#verified': 'whatsappVerified' },
    ConsistentRead: true,
  }))
  if (existing.Item?.whatsappVerified?.BOOL === true) throw new Error('Esse WhatsApp já tem um cadastro confirmado.')

  const code = randomBytes(16).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const expiresAt = now + codeLifetimeSeconds
  await dynamodb.send(new TransactWriteItemsCommand({
    TransactItems: [
      {
        Put: {
          TableName: customersTable,
          Item: {
            whatsapp: { S: whatsapp },
            name: { S: name },
            ...(email ? { email: { S: email } } : {}),
            ...(verifiedGooglePhotoUrl ? { googlePhotoUrl: { S: verifiedGooglePhotoUrl } } : {}),
            ...(dateOfBirth ? { dateOfBirth: { S: dateOfBirth } } : {}),
            ...(sex ? { sex: { S: sex } } : {}),
            ...(heightCm !== undefined ? { heightCm: { N: String(heightCm) } } : {}),
            status: { S: 'PENDING_VERIFICATION' },
            whatsappVerified: { BOOL: false },
            ...legalAcceptanceFields('LEGACY_CUSTOMER_SIGNUP'),
            createdAt: { S: new Date(now * 1000).toISOString() },
          },
          ConditionExpression: 'attribute_not_exists(whatsapp) OR attribute_not_exists(#verified) OR #verified = :false',
          ExpressionAttributeNames: { '#verified': 'whatsappVerified' },
          ExpressionAttributeValues: { ':false': { BOOL: false } },
        },
      },
      {
        Put: {
          TableName: codesTable,
          Item: {
            codeHash: { S: hashCode(code) },
            flow: { S: 'fitpeso-customer-whatsapp' },
            whatsapp: { S: whatsapp },
            ...(sessionToken ? { sessionTokenHash: { S: hashCode(sessionToken) } } : {}),
            expiresAt: { N: String(expiresAt) },
          },
          ConditionExpression: 'attribute_not_exists(codeHash)',
        },
      },
    ],
  }))
  return { verificationCode: code, verificationExpiresAt: expiresAt }
}

async function verifyCustomerWhatsApp(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code.trim() : ''
  const whatsapp = normalizePhone(data?.whatsapp)
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !whatsapp) return response(200, { verified: false })
  const codesTable = process.env.IMC_REQUESTS_TABLE
  const customersTable = process.env.FITPESO_CUSTOMERS_TABLE
  if (!codesTable || !customersTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  const codeHash = hashCode(code)
  try {
    const codeResult = await dynamodb.send(new GetItemCommand({
      TableName: codesTable,
      Key: { codeHash: { S: codeHash } },
      ConsistentRead: true,
    }))
    const challenge = codeResult.Item
    if (challenge?.flow?.S === 'fitpeso-progressive-phone') return verifyProgressivePhone(data)
    if (challenge?.flow?.S === 'fitpeso-customer-whatsapp') return response(403, { error: 'Entre na FitPeso com Google ou e-mail.' })
    if (challenge?.flow?.S !== 'fitpeso-customer-whatsapp' || challenge.whatsapp?.S !== whatsapp) return response(200, { verified: false })

    const customerResult = await dynamodb.send(new GetItemCommand({
      TableName: customersTable,
      Key: { whatsapp: { S: whatsapp } },
      ConsistentRead: true,
    }))
    const customer = customerResult.Item
    if (customer?.whatsappVerified?.BOOL === true && challenge.consumedAt?.N) return response(200, { verified: true, alreadyVerified: true, name: customer.name?.S ?? '' })
    if (Number(challenge.expiresAt?.N ?? 0) <= now || customer?.status?.S !== 'PENDING_VERIFICATION') return response(200, { verified: false })

    const verifiedAt = new Date(now * 1000).toISOString()
    // Nome declarado à Beta por um remetente que concluiu a verificação do número; não é titularidade certificada.
    const acceptedName = getBetaDisplayName(data) || getBetaDisplayName({ name: customer?.name?.S })
    if (!acceptedName) return response(422, { verified: false, error: 'A Beta precisa enviar um nome válido junto com o WhatsApp e o código para concluir o cadastro.' })
    const sessionHash = challenge.sessionTokenHash?.S ?? ''
    const sessionExpiry = now + 12 * 60 * 60
    await dynamodb.send(new TransactWriteItemsCommand({
      TransactItems: [
        {
          Update: {
            TableName: codesTable,
            Key: { codeHash: { S: codeHash } },
            UpdateExpression: 'SET consumedAt = :now',
            ConditionExpression: '#flow = :flow AND whatsapp = :whatsapp AND expiresAt > :now AND attribute_not_exists(consumedAt)',
            ExpressionAttributeNames: { '#flow': 'flow' },
            ExpressionAttributeValues: {
              ':flow': { S: 'fitpeso-customer-whatsapp' },
              ':whatsapp': { S: whatsapp },
              ':now': { N: String(now) },
            },
          },
        },
        {
          Update: {
            TableName: customersTable,
            Key: { whatsapp: { S: whatsapp } },
            UpdateExpression: 'SET #status = :active, whatsappVerified = :true, verifiedAt = :verifiedAt, #name = :name',
            ConditionExpression: '#status = :pending AND whatsappVerified = :false',
            ExpressionAttributeNames: { '#status': 'status', '#name': 'name' },
            ExpressionAttributeValues: {
              ':name': { S: acceptedName },
              ':active': { S: 'ACTIVE' },
              ':pending': { S: 'PENDING_VERIFICATION' },
              ':true': { BOOL: true },
              ':false': { BOOL: false },
              ':verifiedAt': { S: verifiedAt },
            },
          },
        },
        ...(/^[a-f0-9]{64}$/.test(sessionHash) ? [{
          Put: {
            TableName: codesTable,
            Item: {
              codeHash: { S: sessionHash },
              flow: { S: 'fitpeso-customer-login-session' },
              identityProof: { S: 'WHATSAPP' },
              whatsapp: { S: whatsapp },
              expiresAt: { N: String(sessionExpiry) },
            },
            ConditionExpression: 'attribute_not_exists(codeHash)',
          },
        }] : []),
      ],
    }))
    // Ativação via Beta é prova suficiente para promover o cliente legado ao
    // modelo canônico. Falha no backfill não invalida a prova do WhatsApp.
    try {
      await syncWhatsappCustomerIdentity({
        whatsapp, name: acceptedName,
        email: customer?.email?.S ?? '',
        isAdmin: customer?.isAdmin?.BOOL === true,
        pessoaId: customer?.pessoa_id?.S,
        identitySource: customer?.identitySource?.S,
      })
    } catch (syncError) {
      console.warn('[imc-submit] Customer V2 sync pending after WhatsApp verification', {
        reason: syncError instanceof Error ? syncError.message : 'SYNC_FAILED',
      })
    }
    return response(200, { verified: true, whatsapp, name: acceptedName })
  } catch (error) {
    if (error instanceof TransactionCanceledException && error.CancellationReasons?.some(reason => reason.Code === 'ConditionalCheckFailed')) {
      const customerResult = await dynamodb.send(new GetItemCommand({
        TableName: customersTable,
        Key: { whatsapp: { S: whatsapp } },
        ConsistentRead: true,
      }))
      if (customerResult.Item?.whatsappVerified?.BOOL === true) return response(200, { verified: true, alreadyVerified: true, name: customerResult.Item.name?.S ?? '' })
      return response(200, { verified: false })
    }
    console.error('[imc-submit] Customer WhatsApp verification failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(503, { error: 'Não foi possível confirmar o WhatsApp agora.' })
  }
}

async function getCustomerVerificationStatus(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code.trim() : ''
  const whatsapp = normalizePhone(data?.whatsapp)
  const sessionToken = typeof data?.sessionToken === 'string' ? data.sessionToken : ''
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !whatsapp || (sessionToken && !/^[A-Za-z0-9_-]{43}$/.test(sessionToken))) {
    return response(200, { verified: false })
  }
  const codesTable = process.env.IMC_REQUESTS_TABLE
  if (!codesTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  try {
    const result = await dynamodb.send(new GetItemCommand({
      TableName: codesTable,
      Key: { codeHash: { S: hashCode(code) } },
      ConsistentRead: true,
    }))
    const challenge = result.Item
    if (challenge?.flow?.S !== 'fitpeso-customer-whatsapp' || challenge.whatsapp?.S !== whatsapp) {
      return response(200, { verified: false })
    }
    if (challenge.consumedAt?.N) {
      const tokenMatches = Boolean(sessionToken) && challenge.sessionTokenHash?.S === hashCode(sessionToken)
      const session = tokenMatches ? await dynamodb.send(new GetItemCommand({
        TableName: codesTable,
        Key: { codeHash: { S: hashCode(sessionToken) } },
        ConsistentRead: true,
      })) : null
      const authenticated = session?.Item?.flow?.S === 'fitpeso-customer-login-session' &&
        session.Item.whatsapp?.S === whatsapp && Number(session.Item.expiresAt?.N ?? 0) > Math.floor(Date.now() / 1000)
      const customer = await dynamodb.send(new GetItemCommand({
        TableName: process.env.FITPESO_CUSTOMERS_TABLE!, Key: { whatsapp: { S: whatsapp } }, ConsistentRead: true,
      }))
      return response(200, {
        verified: true,
        authenticated,
        whatsapp,
        name: customer.Item?.name?.S ?? '',
        email: customer.Item?.email?.S ?? '',
        dateOfBirth: customer.Item?.dateOfBirth?.S ?? '',
        isAdmin: customer.Item?.isAdmin?.BOOL === true,
      })
    }
    return response(200, { verified: false, expired: Number(challenge.expiresAt?.N ?? 0) <= Math.floor(Date.now() / 1000) })
  } catch (error) {
    console.error('[imc-submit] Customer verification status lookup failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(503, { error: 'Não foi possível consultar a confirmação agora.' })
  }
}

/** Google profile images are URLs, never uploaded image bytes. Only trust Google's verified ID token. */
function googleProfilePhotoUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048) return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return ''
    const hostname = url.hostname.toLowerCase()
    return hostname === 'googleusercontent.com' || hostname.endsWith('.googleusercontent.com')
      ? url.href
      : ''
  } catch {
    return ''
  }
}

/** Fail-open para compatibilidade: falha na migracao nao invalida o login legado.
 * Conflitos nunca concedem um novo perfil; exigem reconciliacao explicita. */
async function trySyncIdentity(operation: () => Promise<{ pessoaId: string; usuarios: unknown[] }>) {
  try { return { identity: await operation(), identityStatus: 'ready' as const } }
  catch (error) {
    console.warn('[imc-submit] Identity migration pending', {
      errorClass: error instanceof Error ? error.name : typeof error,
      reason: error instanceof Error && /^[A-Z_]+$/.test(error.message) ? error.message : 'SYNC_FAILED',
    })
    return { identityStatus: 'pending' as const }
  }
}

function shouldResolveIdentity(event: Parameters<APIGatewayProxyHandler>[0]) {
  return event.resource?.endsWith('/customers/profile') || event.resource?.endsWith('/customers/update-profile') || event.resource?.endsWith('/customers/upload-photo') ||
    event.resource?.endsWith('/customers/manage-account') || event.resource?.endsWith('/auth/person-from-profile') || event.resource?.endsWith('/auth/me') || event.resource?.endsWith('/auth/switch-profile') ||
    event.resource?.includes('/admin/')
}

async function getCustomerProfile(event: Parameters<APIGatewayProxyHandler>[0]) {
  const authorization = event.headers?.authorization ?? event.headers?.Authorization ?? ''
  const match = authorization.match(/^Bearer\s+(.+)$/i)
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID
  const tableName = process.env.FITPESO_CUSTOMERS_TABLE
  if (!match || !tableName) return response(401, { error: 'Entre para continuar.' })
  const token = match[1].trim()
  if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
    const codesTable = process.env.IMC_REQUESTS_TABLE
    if (!codesTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
    try {
      const session = await dynamodb.send(new GetItemCommand({
        TableName: codesTable,
        Key: { codeHash: { S: hashCode(token) } },
        ConsistentRead: true,
      }))
      if (session.Item?.flow?.S === 'fitpeso-customer-v2-session' &&
          Number(session.Item.expiresAt?.N ?? 0) > Math.floor(Date.now() / 1000)) {
        const pessoaId = session.Item.pessoa_id?.S
        const customerId = session.Item.customerId?.S
        const userId = session.Item.userId?.S
        if (!pessoaId || !customerId || !userId)
          return response(401, { error: 'Sessão inválida.' })
        const record = await dynamodb.send(new GetItemCommand({
          TableName: process.env.FITPESO_CUSTOMER_V2_TABLE!,
          Key: { customer_id: { S: customerId } }, ConsistentRead: true,
        }))
        const item = record.Item
        if (!item || item.user_id?.S !== userId || item.ativo?.BOOL === false)
          return response(401, { error: 'Perfil de cliente indisponível.' })
        const personFields = await loadPersonFields(pessoaId, {
          name: item.nome?.S ?? '',
          googlePhotoUrl: item.googlePhotoUrl?.S ?? '',
          dateOfBirth: item.nascimento?.S ?? '',
          email: item.email?.S ?? '',
        })
        return response(200, { authenticated: true, profile: {
          name: personFields.name, whatsapp: item.whatsapp?.S ?? '', whatsappVerified: item.whatsappVerified?.BOOL === true, accountKey: '',
          customerId, userId, email: personFields.email ?? '',
          dateOfBirth: personFields.dateOfBirth, sex: item.sexo?.S ?? '',
          heightCm: item.altura_cm?.N ? Number(item.altura_cm.N) : undefined,
          googlePhotoUrl: personFields.googlePhotoUrl,
          isAdmin: (await listPersonProfiles(pessoaId)).some(role => role.tipo === 'ADMIN'),
          identity: { pessoaId, usuarios: await listPersonProfiles(pessoaId) },
          identityStatus: 'ready',
        } })
      }
      const whatsapp = session.Item?.flow?.S === 'fitpeso-customer-login-session' &&
        Number(session.Item.expiresAt?.N ?? 0) > Math.floor(Date.now() / 1000) ? session.Item.whatsapp?.S : ''
      if (!whatsapp) return response(401, { error: 'Sua sessão expirou. Entre novamente.' })
      const customer = await dynamodb.send(new GetItemCommand({
        TableName: tableName,
        Key: { whatsapp: { S: whatsapp } },
        ConsistentRead: true,
      }))
      if (customer.Item?.status?.S !== 'ACTIVE' || customer.Item.whatsappVerified?.BOOL !== true) {
        return response(401, { error: 'Cadastro indisponível. Entre novamente.' })
      }
      const legacy = {
        whatsapp, name: customer.Item.name?.S ?? '', email: customer.Item.email?.S ?? '',
        isAdmin: customer.Item.isAdmin?.BOOL === true, pessoaId: customer.Item.pessoa_id?.S,
        identitySource: customer.Item.identitySource?.S,
      }
      const identity = !shouldResolveIdentity(event) ? undefined
        : session.Item?.identityProof?.S === 'SWITCH' &&
            session.Item.pessoa_id?.S && customer.Item.pessoa_id?.S === session.Item.pessoa_id.S
          ? {
              identity: { pessoaId: session.Item.pessoa_id.S, usuarios: await listPersonProfiles(session.Item.pessoa_id.S) },
              identityStatus: 'ready' as const,
            }
          : session.Item?.identityProof?.S === 'WHATSAPP'
            ? await trySyncIdentity(() => syncWhatsappCustomerAndTrainerIdentities(legacy))
          : session.Item?.identityProof?.S === 'EMAIL' && session.Item.email?.S
            ? await trySyncIdentity(() => syncEmailCustomerIdentity(legacy, session.Item!.email!.S!))
            : { identityStatus: 'pending' as const }
      const linkedPersonId = identity && 'identity' in identity ? identity.identity?.pessoaId ?? customer.Item.pessoa_id?.S : customer.Item.pessoa_id?.S
      const personFields = await loadPersonFields(linkedPersonId, {
        name: customer.Item.name?.S ?? '',
        googlePhotoUrl: customer.Item.googlePhotoUrl?.S ?? '',
        dateOfBirth: customer.Item.dateOfBirth?.S ?? '',
        email: customer.Item.email?.S ?? '',
      })
      return response(200, { authenticated: true, profile: {
        name: personFields.name,
        whatsapp,
        whatsappVerified: true,
        email: personFields.email ?? '',
        dateOfBirth: personFields.dateOfBirth,
        sex: customer.Item.sex?.S ?? '',
        heightCm: customer.Item.heightCm?.N ? Number(customer.Item.heightCm.N) : undefined,
        isAdmin: customer.Item.isAdmin?.BOOL === true,
        googlePhotoUrl: personFields.googlePhotoUrl,
        ...identity,
      } })
    } catch (error) {
      console.error('[imc-submit] Customer WhatsApp session lookup failed', { errorClass: error instanceof Error ? error.name : typeof error })
      return response(503, { error: 'Não foi possível carregar seu cadastro agora.' })
    }
  }
  if (!clientId) return response(503, { error: 'Login Google indisponível.' })
  try {
    const ticket = await new OAuth2Client(clientId).verifyIdToken({ idToken: token, audience: clientId })
    const payload = ticket.getPayload()
    const email = payload?.email?.trim().toLowerCase()
    if (!payload?.email_verified || !email || !payload.sub) return response(401, { error: 'Não foi possível validar sua conta Google.' })
    const canonical = await loadGoogleCustomerIdentity(payload.sub)
    if (canonical) {
      const item = canonical.item
      if (item.email?.S !== email) return response(409, { error: 'Os dados desta conta precisam de revisão.' })
      const verifiedPhoto = googleProfilePhotoUrl(payload.picture)
      try {
        await seedPersonFields(canonical.pessoaId, {
          name: item.nome?.S ?? '',
          googlePhotoUrl: item.googlePhotoUrl?.S ?? '',
          dateOfBirth: item.nascimento?.S ?? '',
        })
        if (verifiedPhoto) await setVerifiedGooglePersonPhoto(canonical.pessoaId, verifiedPhoto)
      } catch (error) {
        console.warn('[imc-submit] Person Google photo synchronization pending', {
          errorClass: error instanceof Error ? error.name : typeof error,
        })
      }
      const personFields = await loadPersonFields(canonical.pessoaId, {
        name: item.nome?.S ?? '',
        googlePhotoUrl: verifiedPhoto || item.googlePhotoUrl?.S || '',
        dateOfBirth: item.nascimento?.S ?? '',
      })
      return response(200, { authenticated: true, profile: {
        name: personFields.name, whatsapp: item.whatsapp?.S ?? '', whatsappVerified: item.whatsappVerified?.BOOL === true, accountKey: '',
        customerId: canonical.customerId, userId: canonical.userId,
        email, dateOfBirth: personFields.dateOfBirth, sex: item.sexo?.S ?? '',
        heightCm: item.altura_cm?.N ? Number(item.altura_cm.N) : undefined,
        isAdmin: canonical.usuarios.some(role => role.tipo === 'ADMIN'),
        googlePhotoUrl: personFields.googlePhotoUrl,
        identity: { pessoaId: canonical.pessoaId, usuarios: canonical.usuarios },
        identityStatus: 'ready',
      } })
    }
    const result = await dynamodb.send(new QueryCommand({
      TableName: tableName,
      IndexName: 'CustomerByEmail',
      KeyConditionExpression: '#email = :email',
      FilterExpression: '#status = :active AND (#verified = :verified OR begins_with(whatsapp, :googlePrefix))',
      ExpressionAttributeNames: { '#email': 'email', '#status': 'status', '#verified': 'whatsappVerified' },
      ExpressionAttributeValues: {
        ':email': { S: email },
        ':active': { S: 'ACTIVE' },
        ':verified': { BOOL: true },
        ':googlePrefix': { S: 'GOOGLE#' },
      },
    }))
    const customer = result.Items?.find(item =>
      item.whatsapp?.S?.startsWith('GOOGLE#') ? item.googleSubject?.S === payload.sub : item.whatsappVerified?.BOOL === true)
    if (!customer) return response(404, { error: 'Não encontrei um cadastro confirmado com este e-mail. Cadastre-se primeiro.' })
    const googleOnly = customer.whatsapp?.S?.startsWith('GOOGLE#') === true
    const identity = shouldResolveIdentity(event) && result.Items?.length === 1 && !result.LastEvaluatedKey && payload.sub
      ? await trySyncIdentity(() => googleOnly
        ? syncProvisionalGoogleCustomerIdentity({
            whatsapp: customer.whatsapp?.S ?? '', name: customer.name?.S ?? '',
            email: customer.email?.S ?? '', pessoaId: customer.pessoa_id?.S,
            identitySource: customer.identitySource?.S,
            googlePhotoUrl: customer.googlePhotoUrl?.S ?? '',
            dateOfBirth: customer.dateOfBirth?.S,
            sex: customer.sex?.S === 'masculino' || customer.sex?.S === 'feminino'
              ? customer.sex.S : undefined,
            heightCm: customer.heightCm?.N ? Number(customer.heightCm.N) : undefined,
          }, { sub: payload.sub!, email })
        : syncGoogleCustomerIdentity({
        whatsapp: customer.whatsapp?.S ?? '', name: customer.name?.S ?? '',
        email: customer.email?.S ?? '', isAdmin: customer.isAdmin?.BOOL === true,
        pessoaId: customer.pessoa_id?.S, identitySource: customer.identitySource?.S,
      }, { sub: payload.sub!, email }))
      : shouldResolveIdentity(event) ? { identityStatus: 'pending' as const } : undefined
    const verifiedPhotoUrl = googleProfilePhotoUrl(payload.picture)
    // Apenas um vínculo Google comprovado pode alterar a foto da pessoa.
    const linkedPersonId = identity && 'identity' in identity
      ? identity.identity?.pessoaId : undefined
    if (linkedPersonId) {
      try {
        await seedPersonFields(linkedPersonId, {
          name: customer.name?.S ?? '',
          googlePhotoUrl: customer.googlePhotoUrl?.S ?? '',
          dateOfBirth: customer.dateOfBirth?.S ?? '',
        })
        if (verifiedPhotoUrl) await setVerifiedGooglePersonPhoto(linkedPersonId, verifiedPhotoUrl)
      } catch (error) {
        console.warn('[imc-submit] Person Google photo synchronization pending', {
          errorClass: error instanceof Error ? error.name : typeof error,
        })
      }
    }
    const sharedPerson = await loadPersonFields(linkedPersonId, {
      name: customer.name?.S ?? '',
      googlePhotoUrl: verifiedPhotoUrl || customer.googlePhotoUrl?.S || '',
      dateOfBirth: customer.dateOfBirth?.S ?? '',
    })
    const googlePhotoUrl = sharedPerson.googlePhotoUrl
    // Persist the trusted profile-picture URL on successful Google login.
    // A transient database write failure must not prevent an otherwise valid login.
    if (verifiedPhotoUrl && verifiedPhotoUrl !== customer.googlePhotoUrl?.S) {
      try {
        await dynamodb.send(new UpdateItemCommand({
          TableName: tableName,
          Key: { whatsapp: { S: customer.whatsapp!.S! } },
          UpdateExpression: 'SET googlePhotoUrl = :photo, updatedAt = :updated',
          ConditionExpression: '#status = :active AND (whatsappVerified = :verified OR begins_with(whatsapp, :googlePrefix)) AND email = :email',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':photo': { S: verifiedPhotoUrl },
            ':updated': { S: new Date().toISOString() },
            ':active': { S: 'ACTIVE' },
            ':verified': { BOOL: true },
            ':googlePrefix': { S: 'GOOGLE#' },
            ':email': { S: email },
          },
        }))
      } catch (error) {
        console.warn('[imc-submit] Google profile photo could not be saved', {
          errorClass: error instanceof Error ? error.name : typeof error,
        })
      }
    }
    return response(200, {
      authenticated: true,
      profile: {
        name: sharedPerson.name,
        whatsapp: googleOnly ? '' : (customer.whatsapp?.S ?? ''),
        accountKey: customer.whatsapp?.S ?? '',
        email,
        dateOfBirth: sharedPerson.dateOfBirth,
        sex: customer.sex?.S ?? '',
        heightCm: customer.heightCm?.N ? Number(customer.heightCm.N) : undefined,
        isAdmin: customer.isAdmin?.BOOL === true,
        googlePhotoUrl,
        ...identity,
      },
    })
  } catch (error) {
    console.error('[imc-submit] Google sign-in verification failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(401, { error: 'A sessão Google expirou ou não pôde ser validada. Entre novamente.' })
  }
}

async function authenticateCustomer(event: Parameters<APIGatewayProxyHandler>[0]) {
  const profileResponse = await getCustomerProfile(event)
  if (profileResponse.statusCode !== 200) return { error: profileResponse }
  try {
    const body = JSON.parse(profileResponse.body) as { profile?: { name?: string; whatsapp?: string; accountKey?: string; customerId?: string; userId?: string; email?: string; dateOfBirth?: string } }
    const profile = body.profile
    if (!profile || typeof profile.name !== 'string' || typeof profile.whatsapp !== 'string') {
      return { error: response(401, { error: 'Entre para continuar.' }) }
    }
    const dateOfBirth = typeof profile.dateOfBirth === 'string' ? profile.dateOfBirth : ''
    const nowDate = new Date()
    const birthDate = /^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) ? new Date(`${dateOfBirth}T00:00:00`) : null
    let age: number | undefined
    if (birthDate && !Number.isNaN(birthDate.getTime())) {
      age = nowDate.getFullYear() - birthDate.getFullYear()
      if (nowDate.getMonth() < birthDate.getMonth() || (nowDate.getMonth() === birthDate.getMonth() && nowDate.getDate() < birthDate.getDate())) age -= 1
      if (age < 1 || age > 120) age = undefined
    }
    return { profile: {
      name: profile.name.trim().replace(/\s+/g, ' '),
      whatsapp: normalizePhone(profile.whatsapp),
      accountKey: typeof profile.accountKey === 'string' ? profile.accountKey : normalizePhone(profile.whatsapp),
      customerId: typeof profile.customerId === 'string' ? profile.customerId : '',
      userId: typeof profile.userId === 'string' ? profile.userId : '',
      email: typeof profile.email === 'string' ? profile.email.trim().toLowerCase() : '',
      ...(age !== undefined ? { age } : {}),
    } }
  } catch {
    return { error: response(401, { error: 'Entre para continuar.' }) }
  }
}

function isValidBirthDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value &&
    value >= '1900-01-01' && value <= new Date().toISOString().slice(0, 10)
}


/**
 * Troca de perfil após autenticação forte.
 * Nunca confia no perfil escolhido no frontend: valida o vínculo pessoa -> usuario
 * -> perfil V2 -> registro legado antes de emitir uma sessão da função escolhida.
 */
async function switchIdentityProfile(
  event: Parameters<APIGatewayProxyHandler>[0],
  data: Record<string, unknown> | null,
) {
  const requestedRole = data?.role
  if (requestedRole !== 'CLIENTE' && requestedRole !== 'PERSONAL' && requestedRole !== 'ADMIN') {
    return response(400, { error: 'Selecione um perfil válido.' })
  }
  const codesTable = process.env.IMC_REQUESTS_TABLE
  if (!codesTable) return response(503, { error: 'Sessões indisponíveis.' })
  try {
    let identity: { pessoaId: string; usuarios: Awaited<ReturnType<typeof listPersonProfiles>> } | undefined
    const person = await readPersonSession(event)
    if (person) identity = { pessoaId: person.pessoaId, usuarios: await listPersonProfiles(person.pessoaId) }
    const trainer = identity ? null : await getTrainerSession(event)
    if (identity) { /* canonical person session already validated */ }
    else if (trainer && !trainer.error) {
      const profile = trainer.profile!
      const legacy = {
        trainerId: profile.trainerId, city: profile.city, whatsapp: profile.whatsapp,
        name: profile.name, email: profile.email, pessoaId: trainer.legacyPessoaId,
        identitySource: trainer.legacyIdentitySource,
      }
      if (trainer.identityProof === 'WHATSAPP') {
        identity = await syncWhatsappTrainerIdentity(legacy)
      } else if (trainer.identityProof === 'EMAIL' && trainer.proofEmail) {
        identity = await syncEmailTrainerIdentity(legacy, trainer.proofEmail)
      } else if (trainer.identityProof === 'SWITCH' &&
        trainer.sessionPessoaId && trainer.sessionPessoaId === trainer.legacyPessoaId) {
        identity = { pessoaId: trainer.sessionPessoaId, usuarios: await listPersonProfiles(trainer.sessionPessoaId) }
      }
    } else {
      const customer = await getCustomerProfile(event)
      if (customer.statusCode !== 200) {
        // A pessoa autenticada pelo Google ainda pode escolher seu outro perfil ativo.
        const token = (event.headers?.authorization ?? event.headers?.Authorization ?? '').match(/^Bearer\s+(.+)$/i)?.[1]
        const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID
        if (!token || !clientId || /^[A-Za-z0-9_-]{43}$/.test(token)) return response(401, { error: 'Entre novamente para alterar o perfil.' })
        const ticket = await new OAuth2Client(clientId).verifyIdToken({ idToken: token, audience: clientId })
        const proof = ticket.getPayload()
        if (!proof?.email_verified || !proof.sub) return response(401, { error: 'Entre novamente para alterar o perfil.' })
        identity = (await resolveVerifiedIdentity('GOOGLE', proof.sub)) ?? undefined
      }
      const parsed = JSON.parse(customer.body) as {
        profile?: { identity?: { pessoaId: string; usuarios: Awaited<ReturnType<typeof listPersonProfiles>> } }
      }
      identity = identity ?? parsed.profile?.identity
    }
    if (!identity) return response(409, { error: 'Ainda não foi possível vincular os perfis desta conta.' })
    const role = requestedRole === 'ADMIN' ? 'CLIENTE' : requestedRole
    const user = identity.usuarios.find(item => item.tipo === role)
    if (!user || (requestedRole === 'ADMIN' && !identity.usuarios.some(item => item.tipo === 'ADMIN'))) {
      return response(403, { error: 'Esse perfil não pertence à sua conta.' })
    }

    let sessionItem: Record<string, import('@aws-sdk/client-dynamodb').AttributeValue>
    if (role === 'CLIENTE') {
      if (!user.clienteId) return response(409, { error: 'Perfil de cliente ainda não disponível.' })
      const linked = await dynamodb.send(new GetItemCommand({
        TableName: process.env.FITPESO_CUSTOMER_V2_TABLE!,
        Key: { customer_id: { S: user.clienteId } }, ConsistentRead: true,
      }))
      const phone = linked.Item?.legacyWhatsapp?.S
      if (linked.Item?.user_id?.S !== user.usuarioId)
        return response(409, { error: 'Vínculo de cliente inválido.' })
      if (!phone) {
        if (linked.Item?.ativo?.BOOL === false ||
            linked.Item?.customer_id?.S !== user.clienteId)
          return response(403, { error: 'Perfil de cliente indisponível.' })
        sessionItem = {
          flow: { S: 'fitpeso-customer-v2-session' },
          customerId: { S: user.clienteId }, userId: { S: user.usuarioId },
        }
      } else {
      const customer = await dynamodb.send(new GetItemCommand({
        TableName: process.env.FITPESO_CUSTOMERS_TABLE!,
        Key: { whatsapp: { S: phone } }, ConsistentRead: true,
      }))
      if (customer.Item?.status?.S !== 'ACTIVE' || customer.Item.whatsappVerified?.BOOL !== true ||
        customer.Item.pessoa_id?.S !== identity.pessoaId || customer.Item.user_id?.S !== user.usuarioId ||
        (requestedRole === 'ADMIN' && customer.Item.isAdmin?.BOOL !== true)) {
        return response(403, { error: 'Perfil de cliente indisponível.' })
      }
      sessionItem = { flow: { S: 'fitpeso-customer-login-session' }, whatsapp: { S: phone } }
      }
    } else {
      if (!user.personalId) return response(409, { error: 'Perfil de personal ainda não disponível.' })
      const linked = await dynamodb.send(new GetItemCommand({
        TableName: process.env.FITPESO_PERSONAL_V2_TABLE!,
        Key: { personal_id: { S: user.personalId } }, ConsistentRead: true,
      }))
      const city = linked.Item?.cidade?.S
      const trainerId = linked.Item?.legacyTrainerId?.S
      if (linked.Item?.user_id?.S !== user.usuarioId || linked.Item.ativo?.BOOL === false || !city || !trainerId)
        return response(409, { error: 'Vínculo de personal inválido.' })
      const trainerProfile = await dynamodb.send(new GetItemCommand({
        TableName: process.env.TRAINERS_TABLE!,
        Key: { city: { S: city }, trainerId: { S: trainerId } }, ConsistentRead: true,
      }))
      const row = trainerProfile.Item
      if (row?.active?.BOOL !== true || row.whatsappVerified?.BOOL !== true ||
        row.pessoa_id?.S !== identity.pessoaId || row.user_id?.S !== user.usuarioId || !row.whatsapp?.S)
        return response(403, { error: 'Perfil profissional indisponível.' })
      sessionItem = {
        flow: { S: 'fitpeso-trainer-login-session' }, whatsapp: { S: row.whatsapp.S },
        trainerId: { S: trainerId }, city: { S: city },
      }
    }

    const token = randomBytes(32).toString('base64url')
    await dynamodb.send(new PutItemCommand({
      TableName: codesTable,
      Item: {
        ...sessionItem, codeHash: { S: hashCode(token) },
        identityProof: { S: 'SWITCH' },
        pessoa_id: { S: identity.pessoaId },
        expiresAt: { N: String(Math.floor(Date.now() / 1000) + 12 * 60 * 60) },
      },
      ConditionExpression: 'attribute_not_exists(codeHash)',
    }))
    return response(200, { switched: true, role: requestedRole, sessionToken: token })
  } catch (error) {
    console.error('[imc-submit] Profile switch failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(503, { error: 'Não foi possível alternar o perfil agora.' })
  }
}


/** Only the secret-authenticated Beta receives a link; browser status never exposes it. */
function newWhatsAppLoginLink(
  code: string, whatsapp: string, role: WhatsAppLinkRole, expiresAt: number,
  trainerId?: string, city?: string,
) {
  return createWhatsAppMagicLink({
    code, whatsapp, role, challengeExpiresAt: expiresAt,
    secret: process.env.TRAINER_WHATSAPP_VERIFY_SECRET ?? '',
    baseUrl: process.env.FITPESO_WHATSAPP_LOGIN_URL ?? '',
    nowSeconds: Math.floor(Date.now() / 1000), trainerId, city,
  })
}

async function availableWhatsAppLoginLink(
  table: string, code: string, whatsapp: string, role: WhatsAppLinkRole,
  expiresAt: number, trainerId?: string, city?: string,
) {
  const link = newWhatsAppLoginLink(code, whatsapp, role, expiresAt, trainerId, city)
  const row = (await dynamodb.send(new GetItemCommand({
    TableName: table, Key: { codeHash: { S: link.linkHash } }, ConsistentRead: true,
  }))).Item
  if (row?.flow?.S !== 'fitpeso-whatsapp-login-link' || row.whatsapp?.S !== whatsapp ||
      row.role?.S !== role || row.consumedAt?.N ||
      Number(row.expiresAt?.N ?? 0) <= Math.floor(Date.now() / 1000)) return {}
  return { loginLink: link.loginLink, loginLinkExpiresAt: Number(row.expiresAt!.N) }
}

/** POST only: link previews and other GETs can never use or burn a token. */
async function redeemWhatsAppLoginLink(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code : ''
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) return response(410, { error: 'Link inválido ou expirado. Solicite outro login.' })
  const table = process.env.IMC_REQUESTS_TABLE
  if (!table) return response(503, { error: 'Serviço indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  const codeHash = hashCode(code)
  try {
    const row = (await dynamodb.send(new GetItemCommand({
      TableName: table, Key: { codeHash: { S: codeHash } }, ConsistentRead: true,
    }))).Item
    const whatsapp = normalizePhone(row?.whatsapp?.S)
    const role = row?.role?.S
    if (row?.flow?.S !== 'fitpeso-whatsapp-login-link' || row.consumedAt?.N ||
        Number(row.expiresAt?.N ?? 0) <= now || !whatsapp ||
        (role !== 'customer' && role !== 'trainer')) {
      return response(410, { error: 'Este link já foi utilizado ou expirou. Solicite outro login.' })
    }
    let trainerId = ''
    let city = ''
    if (role === 'customer') {
      const customer = (await dynamodb.send(new GetItemCommand({
        TableName: process.env.FITPESO_CUSTOMERS_TABLE!,
        Key: { whatsapp: { S: whatsapp } }, ConsistentRead: true,
      }))).Item
      if (customer?.status?.S !== 'ACTIVE' || customer.whatsappVerified?.BOOL !== true)
        return response(403, { error: 'Cadastro indisponível.' })
    } else {
      trainerId = row.trainerId?.S ?? ''
      city = row.city?.S ?? ''
      if (!trainerId || !city) return response(410, { error: 'Link inválido.' })
      const trainers = await getTrainerRows(trainerId)
      if (trainers.length < 1 || trainers.length > 2 ||
          !trainers.some(trainer => trainer.city?.S === city) ||
          trainers.some(trainer => trainer.active?.BOOL !== true ||
            trainer.whatsappVerified?.BOOL !== true || trainer.whatsapp?.S !== whatsapp)) {
        return response(403, { error: 'Cadastro profissional indisponível.' })
      }
    }
    const sessionToken = randomBytes(32).toString('base64url')
    const item: Record<string, import('@aws-sdk/client-dynamodb').AttributeValue> = {
      codeHash: { S: hashCode(sessionToken) },
      flow: { S: role === 'trainer' ? 'fitpeso-trainer-login-session' : 'fitpeso-customer-login-session' },
      identityProof: { S: 'WHATSAPP' },
      whatsapp: { S: whatsapp },
      expiresAt: { N: String(now + 12 * 60 * 60) },
    }
    if (role === 'trainer') {
      item.trainerId = { S: trainerId }
      item.city = { S: city }
    }
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: [
      { Update: {
        TableName: table, Key: { codeHash: { S: codeHash } },
        UpdateExpression: 'SET consumedAt = :now',
        ConditionExpression: '#flow = :flow AND expiresAt > :now AND attribute_not_exists(consumedAt) AND whatsapp = :phone',
        ExpressionAttributeNames: { '#flow': 'flow' },
        ExpressionAttributeValues: {
          ':flow': { S: 'fitpeso-whatsapp-login-link' },
          ':now': { N: String(now) }, ':phone': { S: whatsapp },
        },
      } },
      { Put: { TableName: table, Item: item, ConditionExpression: 'attribute_not_exists(codeHash)' } },
    ] }))
    return response(200, { authenticated: true, sessionToken, role })
  } catch (error) {
    if (error instanceof TransactionCanceledException || error instanceof ConditionalCheckFailedException)
      return response(410, { error: 'Este link já foi utilizado ou expirou. Solicite outro login.' })
    console.error('[imc-submit] WhatsApp login link redemption failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(503, { error: 'Não foi possível confirmar o login agora.' })
  }
}

async function beginCustomerLogin(data: Record<string, unknown> | null) {
  const whatsapp = normalizePhone(data?.whatsapp)
  const sessionToken = typeof data?.sessionToken === 'string' ? data.sessionToken : ''
  if (!whatsapp || !/^[A-Za-z0-9_-]{43}$/.test(sessionToken)) {
    return response(400, { error: 'Informe um WhatsApp válido.' })
  }
  const customersTable = process.env.FITPESO_CUSTOMERS_TABLE
  const codesTable = process.env.IMC_REQUESTS_TABLE
  if (!customersTable || !codesTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  try {
    const customer = await dynamodb.send(new GetItemCommand({
      TableName: customersTable,
      Key: { whatsapp: { S: whatsapp } },
      ProjectionExpression: '#status, #verified',
      ExpressionAttributeNames: { '#status': 'status', '#verified': 'whatsappVerified' },
      ConsistentRead: true,
    }))
    const eligibleCustomer = customer.Item?.status?.S === 'ACTIVE' && customer.Item.whatsappVerified?.BOOL === true
    // O login unificado começa pela pessoa. Um personal criado pelo administrador
    // ainda não confirmou o WhatsApp, mas pode fazê-lo neste mesmo desafio.
    const trainer = await findClaimableTrainerForCustomerLogin(whatsapp)
    if (!eligibleCustomer && !trainer) {
      return response(200, {
        started: false,
        error: customer.Item
          ? 'O cadastro de cliente deste WhatsApp não está ativo ou confirmado.'
          : 'WhatsApp ainda não cadastrado ou não confirmado. Faça seu cadastro para continuar.',
      })
    }
    const code = randomBytes(16).toString('base64url')
    const expiresAt = Math.floor(Date.now() / 1000) + codeLifetimeSeconds
    await dynamodb.send(new PutItemCommand({
      TableName: codesTable,
      Item: {
        codeHash: { S: hashCode(code) },
        flow: { S: 'fitpeso-customer-login' },
        whatsapp: { S: whatsapp },
        eligible: { BOOL: true },
        ...(trainer ? {
          ...(!customer.Item ? { createCustomerProfile: { BOOL: true } } : {}),
          trainerId: { S: trainer.trainerId },
          city: { S: trainer.city },
        } : {}),
        sessionTokenHash: { S: hashCode(sessionToken) },
        expiresAt: { N: String(expiresAt) },
      },
      ConditionExpression: 'attribute_not_exists(codeHash)',
    }))
    return response(200, { started: true, verificationCode: code, expiresAt })
  } catch (error) {
    console.error('[imc-submit] Customer login initialization failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível iniciar o login agora.' })
  }
}

async function verifyCustomerLogin(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code.trim() : ''
  const whatsapp = normalizePhone(data?.whatsapp)
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !whatsapp) return response(200, { verified: false })
  const codesTable = process.env.IMC_REQUESTS_TABLE
  const customersTable = process.env.FITPESO_CUSTOMERS_TABLE
  if (!codesTable || !customersTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const codeHash = hashCode(code)
  const now = Math.floor(Date.now() / 1000)
  try {
    const result = await dynamodb.send(new GetItemCommand({ TableName: codesTable, Key: { codeHash: { S: codeHash } }, ConsistentRead: true }))
    const challenge = result.Item
    if (challenge?.flow?.S !== 'fitpeso-customer-login' || challenge.whatsapp?.S !== whatsapp || Number(challenge.expiresAt?.N ?? 0) <= now) {
      return response(200, { verified: false })
    }
    if (challenge.consumedAt?.N) {
      const sessionHash = challenge.sessionTokenHash?.S ?? ''
      const existing = sessionHash ? await dynamodb.send(new GetItemCommand({ TableName: codesTable, Key: { codeHash: { S: sessionHash } }, ConsistentRead: true })) : null
      const verified = existing?.Item?.flow?.S === 'fitpeso-customer-login-session' && Number(existing.Item.expiresAt?.N ?? 0) > now
      return response(200, { verified, ...(verified ? await availableWhatsAppLoginLink(
        codesTable, code, whatsapp, 'customer', Number(challenge.expiresAt!.N),
      ) : {}) })
    }
    const customer = await dynamodb.send(new GetItemCommand({ TableName: customersTable, Key: { whatsapp: { S: whatsapp } }, ConsistentRead: true }))
    const eligibleCustomer = customer.Item?.status?.S === 'ACTIVE' && customer.Item.whatsappVerified?.BOOL === true
    // A confirmação feita pela Beta também comprova o WhatsApp do personal que
    // foi criado diretamente pelo administrador.
    const trainer = challenge.trainerId?.S && challenge.city?.S
      ? await getClaimableTrainerForCustomerLogin(
        whatsapp, challenge.trainerId?.S ?? '', challenge.city?.S ?? '',
      )
      : null
    const eligible = challenge.eligible?.BOOL === true && (eligibleCustomer || Boolean(trainer))
    if (!eligible) {
      await dynamodb.send(new UpdateItemCommand({
        TableName: codesTable, Key: { codeHash: { S: codeHash } },
        UpdateExpression: 'SET consumedAt = :now',
        ConditionExpression: '#flow = :flow AND whatsapp = :whatsapp AND expiresAt > :now AND attribute_not_exists(consumedAt)',
        ExpressionAttributeNames: { '#flow': 'flow' },
        ExpressionAttributeValues: { ':flow': { S: 'fitpeso-customer-login' }, ':whatsapp': { S: whatsapp }, ':now': { N: String(now) } },
      }))
      return response(200, { verified: false })
    }
    const sessionHash = challenge.sessionTokenHash?.S ?? ''
    if (!/^[a-f0-9]{64}$/.test(sessionHash)) return response(200, { verified: false })
    const sessionExpiry = now + 12 * 60 * 60
    const loginLink = newWhatsAppLoginLink(code, whatsapp, 'customer', Number(challenge.expiresAt!.N))
    const trainerRows = trainer && !trainer.whatsappVerified
      ? await getTrainerRows(trainer.trainerId)
      : []
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: [
      { Update: {
        TableName: codesTable, Key: { codeHash: { S: codeHash } },
        UpdateExpression: 'SET consumedAt = :now',
        ConditionExpression: '#flow = :flow AND whatsapp = :whatsapp AND eligible = :yes AND expiresAt > :now AND attribute_not_exists(consumedAt)',
        ExpressionAttributeNames: { '#flow': 'flow' },
        ExpressionAttributeValues: { ':flow': { S: 'fitpeso-customer-login' }, ':whatsapp': { S: whatsapp }, ':yes': { BOOL: true }, ':now': { N: String(now) } },
      } },
      { Put: {
        TableName: codesTable,
        Item: { codeHash: { S: sessionHash }, flow: { S: 'fitpeso-customer-login-session' }, identityProof: { S: 'WHATSAPP' }, whatsapp: { S: whatsapp }, expiresAt: { N: String(sessionExpiry) } },
        ConditionExpression: 'attribute_not_exists(codeHash)',
      } },
      { Put: { TableName: codesTable, Item: loginLink.item, ConditionExpression: 'attribute_not_exists(codeHash)' } },
      ...trainerRows.map(row => ({ Update: {
        TableName: process.env.TRAINERS_TABLE!,
        Key: { city: { S: row.city!.S! }, trainerId: { S: trainer!.trainerId } },
        UpdateExpression: 'SET whatsappVerified = :yes, whatsappVerifiedAt = if_not_exists(whatsappVerifiedAt, :now)',
        ConditionExpression: '#active = :yes AND whatsapp = :phone AND attribute_exists(createdByAdmin)',
        ExpressionAttributeNames: { '#active': 'active' },
        ExpressionAttributeValues: {
          ':yes': { BOOL: true }, ':phone': { S: whatsapp }, ':now': { N: String(now) },
        },
      } })),
      ...(trainer && trainer.whatsappVerified && challenge.createCustomerProfile?.BOOL === true ? [
        { ConditionCheck: {
          TableName: process.env.TRAINERS_TABLE!,
          Key: { city: { S: trainer.city }, trainerId: { S: trainer.trainerId } },
          ConditionExpression: '#active = :yes AND whatsappVerified = :yes AND whatsapp = :phone',
          ExpressionAttributeNames: { '#active': 'active' },
          ExpressionAttributeValues: { ':yes': { BOOL: true }, ':phone': { S: whatsapp } },
        } },
      ] : []),
      ...(trainer && challenge.createCustomerProfile?.BOOL === true ? [
        { Put: {
          TableName: customersTable,
          Item: {
            whatsapp: { S: whatsapp },
            name: { S: trainer.name },
            ...(trainer.dateOfBirth ? { dateOfBirth: { S: trainer.dateOfBirth } } : {}),
            status: { S: 'ACTIVE' },
            whatsappVerified: { BOOL: true },
            verifiedAt: { S: new Date(now * 1000).toISOString() },
            createdAt: { S: new Date(now * 1000).toISOString() },
          },
          ConditionExpression: 'attribute_not_exists(whatsapp)',
        } },
      ] : []),
    ] }))
    return response(200, { verified: true, whatsapp, name: customer.Item?.name?.S ?? trainer?.name ?? '',
      loginLink: loginLink.loginLink, loginLinkExpiresAt: loginLink.expiresAt })
  } catch (error) {
    if (error instanceof TransactionCanceledException) {
      const result = await dynamodb.send(new GetItemCommand({ TableName: codesTable, Key: { codeHash: { S: codeHash } }, ConsistentRead: true }))
      const challenge = result.Item
      const sessionHash = challenge?.sessionTokenHash?.S ?? ''
      const session = sessionHash ? await dynamodb.send(new GetItemCommand({ TableName: codesTable, Key: { codeHash: { S: sessionHash } }, ConsistentRead: true })) : null
      const verified = session?.Item?.flow?.S === 'fitpeso-customer-login-session' && Number(session.Item.expiresAt?.N ?? 0) > now
      return response(200, { verified, ...(verified && challenge ? await availableWhatsAppLoginLink(
        codesTable, code, whatsapp, 'customer', Number(challenge.expiresAt!.N),
      ) : {}) })
    }
    console.error('[imc-submit] Customer WhatsApp login verification failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível confirmar o login agora.' })
  }
}

async function getCustomerLoginStatus(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code.trim() : ''
  const whatsapp = normalizePhone(data?.whatsapp)
  const sessionToken = typeof data?.sessionToken === 'string' ? data.sessionToken : ''
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !whatsapp || !/^[A-Za-z0-9_-]{43}$/.test(sessionToken)) return response(200, { authenticated: false })
  const tableName = process.env.IMC_REQUESTS_TABLE
  if (!tableName) return response(503, { error: 'Serviço temporariamente indisponível.' })
  try {
    const result = await dynamodb.send(new GetItemCommand({ TableName: tableName, Key: { codeHash: { S: hashCode(code) } }, ConsistentRead: true }))
    const challenge = result.Item
    if (challenge?.flow?.S !== 'fitpeso-customer-login' || challenge.whatsapp?.S !== whatsapp || challenge.sessionTokenHash?.S !== hashCode(sessionToken)) {
      return response(200, { authenticated: false })
    }
    if (Number(challenge.expiresAt?.N ?? 0) <= Math.floor(Date.now() / 1000)) return response(200, { authenticated: false, expired: true })
    if (challenge.eligible?.BOOL !== true) return response(200, { authenticated: false, confirmed: Boolean(challenge.consumedAt?.N) })
    const session = await dynamodb.send(new GetItemCommand({ TableName: tableName, Key: { codeHash: { S: hashCode(sessionToken) } }, ConsistentRead: true }))
    const authenticated = session.Item?.flow?.S === 'fitpeso-customer-login-session' && session.Item.whatsapp?.S === whatsapp &&
      Number(session.Item.expiresAt?.N ?? 0) > Math.floor(Date.now() / 1000)
    return response(200, { authenticated })
  } catch (error) {
    console.error('[imc-submit] Customer login status lookup failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível consultar o login agora.' })
  }
}


/** Login must not depend on the public directory's slug/profile filters.
 * Admin-created trainers are active but may still need their first WhatsApp confirmation.
 */
async function findActiveTrainerByWhatsApp(whatsapp: string) {
  const tableName = process.env.TRAINERS_TABLE
  if (!tableName) throw new Error('Trainer directory is not configured')
  const cities = await getCityKeys()
  const matches = (await Promise.all(cities.map(async city => {
    const found: { trainerId: string; city: string }[] = []
    let cursor: Record<string, any> | undefined
    do {
      const page = await dynamodb.send(new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: '#city = :city',
        FilterExpression: '#phone = :phone AND #active = :active',
        ProjectionExpression: '#city, #id, #phone, #active',
        ExpressionAttributeNames: {
          '#city': 'city', '#id': 'trainerId', '#phone': 'whatsapp', '#active': 'active',
        },
        ExpressionAttributeValues: {
          ':city': { S: city }, ':phone': { S: whatsapp }, ':active': { BOOL: true },
        },
        ExclusiveStartKey: cursor,
      }))
      for (const row of page.Items ?? []) {
        if (row.trainerId?.S && row.whatsapp?.S === whatsapp && row.active?.BOOL === true)
          found.push({ trainerId: row.trainerId.S, city })
      }
      cursor = page.LastEvaluatedKey
    } while (cursor)
    return found
  }))).flat()
  const unique = [...new Map(matches.map(trainer => [trainer.trainerId, trainer])).values()]
  return unique.length === 1 ? unique[0] : null
}

/**
 * Um perfil já confirmado pode ser associado diretamente. Um perfil criado
 * pelo administrador só se torna associável dentro de um desafio que confirme
 * a titularidade do mesmo WhatsApp.
 */
async function getClaimableTrainerForCustomerLogin(whatsapp: string, trainerId: string, city: string) {
  if (!trainerId || !city || !process.env.TRAINERS_TABLE) return null
  const result = await dynamodb.send(new GetItemCommand({
    TableName: process.env.TRAINERS_TABLE,
    Key: { city: { S: city }, trainerId: { S: trainerId } },
    ConsistentRead: true,
  }))
  const item = result.Item
  const whatsappVerified = item?.whatsappVerified?.BOOL === true
  const createdByAdmin = Boolean(item?.createdByAdmin?.S)
  if (item?.active?.BOOL !== true || item.whatsapp?.S !== whatsapp ||
      (!whatsappVerified && !createdByAdmin)) return null
  const name = item.name?.S?.trim() ?? ''
  if (name.length < 2) return null
  return {
    trainerId, city, name, whatsappVerified, createdByAdmin,
    dateOfBirth: item.dateOfBirth?.S ?? '',
    email: item.email?.S ?? '',
    pessoaId: item.pessoa_id?.S,
    identitySource: item.identitySource?.S,
  }
}

async function findClaimableTrainerForCustomerLogin(whatsapp: string) {
  const match = await findActiveTrainerByWhatsApp(whatsapp)
  return match ? getClaimableTrainerForCustomerLogin(whatsapp, match.trainerId, match.city) : null
}

async function findVerifiedTrainerForCustomerLogin(whatsapp: string) {
  const trainer = await findClaimableTrainerForCustomerLogin(whatsapp)
  return trainer?.whatsappVerified ? trainer : null
}

/**
 * Após prova do WhatsApp, sincroniza os perfis existentes da mesma pessoa.
 * Um personal ativo ja confirmado nao precisa iniciar outro fluxo de login.
 * Vinculos conflitantes continuam exigindo reconciliacao; nunca se transfere
 * propriedade de Pessoa ou de identificacao.
 */
async function syncWhatsappCustomerAndTrainerIdentities(
  legacy: Parameters<typeof syncWhatsappCustomerIdentity>[0],
) {
  const customer = await syncWhatsappCustomerIdentity(legacy)
  const existing = await listPersonProfiles(customer.pessoaId)
  if (existing.some(profile => profile.tipo === 'PERSONAL')) {
    const usuarios = [...new Map(
      [...customer.usuarios, ...existing].map(profile => [profile.usuarioId, profile]),
    ).values()]
    return { pessoaId: customer.pessoaId, usuarios }
  }
  const trainer = await findVerifiedTrainerForCustomerLogin(legacy.whatsapp)
  if (!trainer || (trainer.pessoaId && trainer.pessoaId !== customer.pessoaId) ||
    (trainer.pessoaId && trainer.identitySource !== 'WHATSAPP')) return customer
  try {
    const linked = await syncWhatsappTrainerIdentity({
      trainerId: trainer.trainerId, city: trainer.city, whatsapp: legacy.whatsapp,
      name: trainer.name, email: trainer.email,
      pessoaId: trainer.pessoaId, identitySource: trainer.identitySource,
    })
    if (linked.pessoaId !== customer.pessoaId) return customer
    const usuarios = [...new Map(
      [...customer.usuarios, ...linked.usuarios].map(profile => [profile.usuarioId, profile]),
    ).values()]
    return { pessoaId: customer.pessoaId, usuarios }
  } catch (error) {
    console.warn('[imc-submit] Personal role synchronization pending', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return customer
  }
}

async function getTrainerSession(event: Parameters<APIGatewayProxyHandler>[0]) {
  const authorization = event.headers?.authorization ?? event.headers?.Authorization ?? ''
  const token = authorization.match(/^Bearer\s+([A-Za-z0-9_-]{43})$/i)?.[1] ?? ''
  const codesTable = process.env.IMC_REQUESTS_TABLE
  const trainersTable = process.env.TRAINERS_TABLE
  if (!token) return { error: response(401, { error: 'Entre como personal para continuar.' }) }
  if (!codesTable || !trainersTable) return { error: response(503, { error: 'Serviço indisponível.' }) }
  try {
    const session = await dynamodb.send(new GetItemCommand({
      TableName: codesTable, Key: { codeHash: { S: hashCode(token) } }, ConsistentRead: true,
    }))
    const record = session.Item
    const trainerId = record?.trainerId?.S ?? ''
    let city = record?.city?.S ?? ''
    const whatsapp = record?.whatsapp?.S ?? ''
    if (record?.flow?.S !== 'fitpeso-trainer-login-session' || Number(record.expiresAt?.N ?? 0) <= Math.floor(Date.now() / 1000) ||
        !trainerId || !city || !whatsapp) return { error: response(401, { error: 'Sessão expirada. Entre novamente.' }) }
    const trainer = await dynamodb.send(new GetItemCommand({
      TableName: trainersTable, Key: { city: { S: city }, trainerId: { S: trainerId } }, ConsistentRead: true,
    }))
    let item = trainer.Item
    // A session is bound to the verified trainer ID and phone, not permanently to a city.
    if (!item) {
      const rows = await getTrainerRows(trainerId)
      item = rows.find(row => row.active?.BOOL === true && row.whatsappVerified?.BOOL === true && row.whatsapp?.S === whatsapp &&
        (!record.pessoa_id?.S || row.pessoa_id?.S === record.pessoa_id.S))
      city = item?.city?.S ?? city
    }
    if (item?.active?.BOOL !== true || item.whatsappVerified?.BOOL !== true || item.whatsapp?.S !== whatsapp) {
      return { error: response(401, { error: 'Cadastro do personal indisponível.' }) }
    }
    const cities = [...new Set((await getTrainerRows(trainerId)).map(row => row.city?.S ?? '').filter(Boolean))]
    const personFields = await loadPersonFields(item.pessoa_id?.S, {
      name: item.name?.S ?? '',
      googlePhotoUrl: item.googlePhotoUrl?.S ?? '',
      dateOfBirth: item.dateOfBirth?.S ?? '',
    })
    return { profile: {
      trainerId,
      referralCode: trainerReferralCode(trainerId),
      referredByTrainerId: item.referredByTrainerId?.S ?? '',
      city,
      cities: cities.length ? cities : [city],
      academyIds: item.academyIds?.L?.map((x: { S?: string }) => x.S ?? '').filter(Boolean) ?? [],
      name: personFields.name,
      whatsapp,
      googlePhotoUrl: personFields.googlePhotoUrl,
      email: item.email?.S ?? '',
      dateOfBirth: personFields.dateOfBirth,
      instagram: item.instagram?.S ?? '',
      cref: item.cref?.S ?? '',
      graduacao: resolveGraduacao(item.cref?.S ?? '', item.graduacao?.S),
      ...trainerQualification(item),
      academias: item.academias?.L?.map((x: { S?: string }) => x.S ?? '').filter(Boolean) ?? [],
      sex: item.sex?.S ?? '',
      slug: item.slug?.S ?? '',
      tagline: item.tagline?.S ?? '',
      aboutMe: item.aboutMe?.S ?? '',
      education: item.education?.S ?? '',
      workingMethod: item.workingMethod?.S ?? '',
      pricing: item.pricing?.S ?? '',
      bannerUpdatedAt: item.bannerUpdatedAt?.S ?? '',
    }, identityProof: record?.identityProof?.S ?? '', proofEmail: record?.email?.S ?? '',
      legacyPessoaId: item.pessoa_id?.S, legacyIdentitySource: item.identitySource?.S,
      sessionPessoaId: record.pessoa_id?.S }
  } catch (error) {
    console.error('[imc-submit] Trainer session lookup failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return { error: response(503, { error: 'Não foi possível validar sua sessão.' }) }
  }
}


function validProfileName(value: unknown): value is string {
  return typeof value === 'string' && value.trim().replace(/\s+/g, ' ').length >= 2 &&
    value.trim().replace(/\s+/g, ' ').length <= 80 &&
    /^[\p{L}\p{M} .'-]+$/u.test(value.trim().replace(/\s+/g, ' '))
}


/** Self-service lifecycle. Only the authenticated identity can change its own profile.
 * Permanent erasure is deliberately a separate reviewed process, not a cascading delete. */
async function manageOwnAccount(event: Parameters<APIGatewayProxyHandler>[0], trainer: boolean) {
  const data = parseBody(event)
  if (!data || !['deactivate', 'request-deletion'].includes(String(data.action)) ||
      data.confirmation !== (data.action === 'deactivate' ? 'DESATIVAR' : 'EXCLUIR') ||
      Object.keys(data).some(key => !['action', 'confirmation'].includes(key)))
    return response(400, { error: 'Confirme a operação solicitada.' })
  try {
    let pessoaId = ''
    let trainerId = ''
    let accountKey = ''
    let sessionCity = ''
    if (trainer) {
      const auth = await getTrainerSession(event)
      if (auth.error) return auth.error
      pessoaId = auth.legacyPessoaId ?? ''
      trainerId = auth.profile!.trainerId
      sessionCity = auth.profile!.city
    } else {
      const auth = await getCustomerProfile(event)
      if (auth.statusCode !== 200) return auth
      const profile = JSON.parse(auth.body).profile
      pessoaId = profile?.identity?.pessoaId ?? ''
      accountKey = profile?.accountKey || profile?.whatsapp || ''
    }
    if (!pessoaId) return response(409, { error: 'Vínculo de identidade ainda indisponível. Entre novamente ou fale com o suporte.' })
    const table = (env: string) => {
      const value = process.env[env]
      if (!value) throw new Error('ACCOUNT_TABLE_UNAVAILABLE')
      return value
    }
    const profiles = await listPersonProfiles(pessoaId)
    if (data.action === 'request-deletion') {
      if (profiles.some(p => p.tipo === 'ADMIN'))
        return response(409, { error: 'Contas administrativas devem ser tratadas pelo suporte.' })
      // Record a durable person-level request; do not falsely promise irreversible erasure.
      await dynamodb.send(new UpdateItemCommand({
        TableName: table('FITPESO_PESSOA_TABLE'), Key: { pessoa_id: { S: pessoaId } },
        UpdateExpression: 'SET deletionRequestedAt = if_not_exists(deletionRequestedAt, :now), deletionStatus = if_not_exists(deletionStatus, :pending)',
        ConditionExpression: 'attribute_exists(pessoa_id)',
        ExpressionAttributeValues: { ':now': { S: new Date().toISOString() }, ':pending': { S: 'PENDING_REVIEW' } },
      }))
      return response(200, { deletionRequested: true, status: 'PENDING_REVIEW' })
    }
    const role = profiles.find(p => p.tipo === (trainer ? 'PERSONAL' : 'CLIENTE'))
    if (!role || (!trainer && profiles.some(p => p.tipo === 'ADMIN')))
      return response(409, { error: 'Perfil indisponível para desativação automática. Fale com o suporte.' })
    const profileId = trainer ? role.personalId : role.clienteId
    const profileTable = table(trainer ? 'FITPESO_PERSONAL_V2_TABLE' : 'FITPESO_CUSTOMER_V2_TABLE')
    const profileKey = trainer ? 'personal_id' : 'customer_id'
    if (!profileId) return response(409, { error: 'Perfil ainda não vinculado.' })
    const record = (await dynamodb.send(new GetItemCommand({ TableName: profileTable,
      Key: { [profileKey]: { S: profileId } }, ConsistentRead: true }))).Item
    if (!record || record.user_id?.S !== role.usuarioId || record.ativo?.BOOL === false ||
        (trainer && record.legacyTrainerId?.S !== trainerId))
      return response(409, { error: 'Vínculo cadastral inconsistente.' })
    const legacyPhone = record.legacyWhatsapp?.S ?? ''
    const phoneKeys = [...new Set([legacyPhone, accountKey, record.whatsapp?.S ?? ''].filter(Boolean))]
    // Paginate the base tables consistently; fail closed on unexpectedly large scans.
    async function hasRows(env: string, filter: string, values: Record<string, AttributeValue>, names?: Record<string, string>) {
      let cursor: Record<string, AttributeValue> | undefined
      for (let page = 0; page < 50; page++) {
        const result = await dynamodb.send(new ScanCommand({
          TableName: table(env), ConsistentRead: true, Limit: 200, ExclusiveStartKey: cursor,
          FilterExpression: filter, ExpressionAttributeValues: values, ...(names ? { ExpressionAttributeNames: names } : {}),
          Select: 'COUNT',
        }))
        if (result.Count) return true
        cursor = result.LastEvaluatedKey
        if (!cursor) return false
      }
      throw new Error('ACCOUNT_REVIEW_REQUIRED')
    }
    const terminal = { ':finished': { S: 'CONCLUIDO' }, ':cancelled': { S: 'CANCELADO' } }
    const owners: Record<string, AttributeValue> = trainer ? { ':owner': { S: trainerId } } :
      Object.fromEntries(phoneKeys.map((phone, i) => [':phone' + i, { S: phone }]))
    const ownerFilter = trainer ? 'trainerId = :owner' : phoneKeys.length ?
      'customerWhatsapp IN (' + Object.keys(owners).join(', ') + ')' : ''
    if (ownerFilter && await hasRows('T_SERVICE',
      '(' + ownerFilter + ') AND (attribute_not_exists(#status) OR NOT (#status IN (:finished, :cancelled)))',
      { ...owners, ...terminal }, { '#status': 'status' }))
      return response(409, { error: 'Conclua os atendimentos e resolva as pendências antes de desativar o perfil.' })
    const now = Math.floor(Date.now() / 1000)
    if (trainer && await hasRows('T_PROP', 'trainerId = :id AND #status = :open AND validUntil > :now',
      { ':id': { S: trainerId }, ':open': { S: 'OPEN' }, ':now': { N: String(now) } }, { '#status': 'status' }))
      return response(409, { error: 'Existem propostas abertas. Aguarde a conclusão ou o vencimento.' })
    if (!trainer && (phoneKeys.length || profileId)) {
      const values: Record<string, AttributeValue> = { ...owners, ':customer': { S: profileId }, ':now': { N: String(now) },
        ':open': { S: 'OPEN' }, ':closed': { S: 'CLOSED' } }
      const requestOwner = phoneKeys.length ? 'clientPhone IN (' + Object.keys(owners).join(', ') + ') OR customerId = :customer' : 'customerId = :customer'
      // Older accepted requests may not have a verified phone on the canonical customer.
      if (!phoneKeys.length && await hasRows('T_REQ', 'customerId = :customer AND lifecycle = :accepted', { ':customer': { S: profileId }, ':accepted': { S: 'ACCEPTED' } }))
        return response(409, { error: 'Existem atendimentos vinculados ao cadastro. Fale com o suporte para verificar as pendências.' })
      if (await hasRows('T_REQ', '(' + requestOwner + ') AND validUntil > :now AND lifecycle IN (:open, :closed)', values))
        return response(409, { error: 'Encerre suas solicitações em andamento antes de desativar o cadastro.' })
    }
    const stamp = new Date().toISOString()
    const changes: TransactWriteItem[] = [{ Update: {
      TableName: profileTable, Key: { [profileKey]: { S: profileId } },
      UpdateExpression: 'SET ativo = :no, deactivatedAt = :now',
      ConditionExpression: 'user_id = :user AND (attribute_not_exists(ativo) OR ativo = :yes)',
      ExpressionAttributeValues: { ':no': { BOOL: false }, ':yes': { BOOL: true }, ':now': { S: stamp }, ':user': { S: role.usuarioId } },
    } }]
    if (trainer) {
      const trainerTable = table('TRAINERS_TABLE')
      // Use a consistent base-table scan rather than an eventually consistent index for all city rows.
      let cursor: Record<string, AttributeValue> | undefined
      let foundSessionCity = false
      for (let page = 0; page < 50; page++) {
        const result = await dynamodb.send(new ScanCommand({ TableName: trainerTable, ConsistentRead: true,
          Limit: 200, ExclusiveStartKey: cursor, FilterExpression: 'trainerId = :id',
          ExpressionAttributeValues: { ':id': { S: trainerId } } }))
        for (const row of result.Items ?? []) {
          const city = row.city?.S
          if (!city || row.pessoa_id?.S !== pessoaId || row.user_id?.S !== role.usuarioId)
            return response(409, { error: 'Vínculo de cidade inconsistente.' })
          if (city === sessionCity) foundSessionCity = true
          changes.push({ Update: {
            TableName: trainerTable, Key: { city: { S: city }, trainerId: { S: trainerId } },
            UpdateExpression: 'SET #active = :no, #status = :inactive, deactivatedAt = :now',
            ConditionExpression: 'pessoa_id = :person AND user_id = :user',
            ExpressionAttributeNames: { '#active': 'active', '#status': 'status' },
            ExpressionAttributeValues: { ':no': { BOOL: false }, ':inactive': { S: 'inactive' }, ':now': { S: stamp },
              ':person': { S: pessoaId }, ':user': { S: role.usuarioId } },
          } })
        }
        cursor = result.LastEvaluatedKey
        if (!cursor) break
      }
      if (cursor || !foundSessionCity || changes.length > 90)
        return response(409, { error: 'Não foi possível verificar todos os vínculos. Fale com o suporte.' })
    } else if (legacyPhone) {
      changes.push({ Update: {
        TableName: table('FITPESO_CUSTOMERS_TABLE'), Key: { whatsapp: { S: legacyPhone } },
        UpdateExpression: 'SET #status = :inactive, deactivatedAt = :now',
        ConditionExpression: 'pessoa_id = :person AND user_id = :user AND #status = :active',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':inactive': { S: 'INACTIVE' }, ':active': { S: 'ACTIVE' }, ':now': { S: stamp },
          ':person': { S: pessoaId }, ':user': { S: role.usuarioId } },
      } })
    } else if (accountKey && accountKey !== record.whatsapp?.S) {
      return response(409, { error: 'Vínculo legado indisponível. Fale com o suporte.' })
    }
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: changes }))
    return response(200, { deactivated: true })
  } catch (error) {
    if (error instanceof Error && ['TransactionCanceledException', 'ConditionalCheckFailedException', 'ACCOUNT_REVIEW_REQUIRED'].includes(error.name === 'Error' ? error.message : error.name))
      return response(409, { error: 'Não foi possível confirmar todos os dados do cadastro. Fale com o suporte.' })
    console.error('[fitpeso] manage account failed', { kind: error instanceof Error ? error.name : 'UNKNOWN' })
    return response(503, { error: 'Não foi possível concluir a operação.' })
  }
}

async function updateCustomerProfile(event: Parameters<APIGatewayProxyHandler>[0]) {
  const auth = await authenticateCustomer(event)
  if (auth.error) return auth.error
  const data = parseBody(event)
  if (!data || !validProfileName(data.name) || (data.dateOfBirth !== undefined && data.dateOfBirth !== '' && !isValidBirthDate(data.dateOfBirth)) ||
      (data.sex !== undefined && data.sex !== 'masculino' && data.sex !== 'feminino') ||
      (data.heightCm !== undefined && (typeof data.heightCm !== 'number' || !Number.isFinite(data.heightCm) || data.heightCm < 80 || data.heightCm > 250)) ||
      Object.keys(data).some(key => !['name', 'dateOfBirth', 'sex', 'heightCm'].includes(key))) {
    return response(400, { error: 'Confira o nome, o sexo, a altura (80 a 250 cm) e a data de nascimento.' })
  }
  const tableName = process.env.FITPESO_CUSTOMERS_TABLE
  if (!tableName) return response(503, { error: 'Cadastro indisponível.' })
  const whatsapp = auth.profile!.accountKey
  if (auth.profile!.customerId && !whatsapp) {
    try {
      const customerId = auth.profile!.customerId
      await dynamodb.send(new UpdateItemCommand({
        TableName: process.env.FITPESO_CUSTOMER_V2_TABLE!,
        Key: { customer_id: { S: customerId } },
        UpdateExpression: 'SET nome = :name, atualizado_em = :updated' +
          (data.dateOfBirth ? ', nascimento = :dob' : '') +
          (data.sex !== undefined ? ', sexo = :sex' : '') +
          (data.heightCm !== undefined ? ', altura_cm = :height' : ''),
        ConditionExpression: 'user_id = :user AND ativo = :active',
        ExpressionAttributeValues: {
          ':name': { S: (data.name as string).trim().replace(/\s+/g, ' ') },
          ':updated': { S: new Date().toISOString() },
          ':user': { S: auth.profile!.userId }, ':active': { BOOL: true },
          ...(data.dateOfBirth ? { ':dob': { S: data.dateOfBirth as string } } : {}),
          ...(data.sex !== undefined ? { ':sex': { S: data.sex as string } } : {}),
          ...(data.heightCm !== undefined ? { ':height': { N: String(data.heightCm) } } : {}),
        },
      }))
      const current = await getCustomerProfile(event)
      if (current.statusCode === 200) {
        const parsed = JSON.parse(current.body) as { profile?: { identity?: { pessoaId?: string } } }
        if (parsed.profile?.identity?.pessoaId)
          await savePersonFields(parsed.profile.identity.pessoaId, data.name as string,
            typeof data.dateOfBirth === 'string' ? data.dateOfBirth : undefined)
      }
      return getCustomerProfile(event)
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return response(403, { error: 'Perfil indisponível.' })
      console.error('[imc-submit] Customer V2 profile edit failed', { errorClass: error instanceof Error ? error.name : typeof error })
      return response(503, { error: 'Não foi possível salvar seu cadastro.' })
    }
  }
  try {
    await dynamodb.send(new UpdateItemCommand({
      TableName: tableName,
      Key: { whatsapp: { S: whatsapp } },
      UpdateExpression: 'SET #name = :name, updatedAt = :updated' +
        (data.dateOfBirth ? ', #dob = :dob' : '') +
        (data.sex !== undefined ? ', #sex = :sex' : '') +
        (data.heightCm !== undefined ? ', #height = :height' : ''),
      ConditionExpression: '#status = :active AND (whatsappVerified = :verified OR begins_with(whatsapp, :googlePrefix))',
      ExpressionAttributeNames: {
        '#name': 'name', '#status': 'status',
        ...(data.dateOfBirth ? { '#dob': 'dateOfBirth' } : {}),
        ...(data.sex !== undefined ? { '#sex': 'sex' } : {}),
        ...(data.heightCm !== undefined ? { '#height': 'heightCm' } : {}),
      },
      ExpressionAttributeValues: {
        ':name': { S: (data.name as string).trim().replace(/\s+/g, ' ') },
        ...(data.dateOfBirth ? { ':dob': { S: data.dateOfBirth as string } } : {}),
        ...(data.sex !== undefined ? { ':sex': { S: data.sex as string } } : {}),
        ...(data.heightCm !== undefined ? { ':height': { N: String(data.heightCm) } } : {}),
        ':updated': { S: new Date().toISOString() },
        ':active': { S: 'ACTIVE' }, ':verified': { BOOL: true },
        ':googlePrefix': { S: 'GOOGLE#' },
      },
    }))
    // Atualiza os campos compartilhados apenas quando o login comprovou a pessoa.
    const linked = await getCustomerProfile(event)
    if (linked.statusCode === 200) {
      const parsed = JSON.parse(linked.body) as { profile?: { identity?: { pessoaId?: string } } }
      if (parsed.profile?.identity?.pessoaId)
        await savePersonFields(parsed.profile.identity.pessoaId, data.name as string,
          typeof data.dateOfBirth === 'string' ? data.dateOfBirth : undefined)
    }
    return getCustomerProfile(event)
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return response(409, { error: 'Cadastro não está ativo. Entre novamente.' })
    console.error('[imc-submit] Customer profile edit failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível salvar seu cadastro.' })
  }
}

// Uploads are private S3 objects. The public image endpoint verifies that the
// professional is active before returning the binary image.
async function uploadProfilePhoto(event: Parameters<APIGatewayProxyHandler>[0], trainer: boolean) {
  let pessoaId: string | undefined
  if (trainer) {
    const auth = await getTrainerSession(event)
    if (auth.error) return auth.error
    pessoaId = auth.legacyPessoaId
    if (!pessoaId && auth.identityProof === 'WHATSAPP') {
      const sync = await trySyncIdentity(() => syncWhatsappTrainerIdentity({
        trainerId: auth.profile!.trainerId, city: auth.profile!.city,
        whatsapp: auth.profile!.whatsapp, name: auth.profile!.name, email: auth.profile!.email,
        pessoaId: auth.legacyPessoaId, identitySource: auth.legacyIdentitySource,
      }))
      pessoaId = sync.identity?.pessoaId
    }
  } else {
    const auth = await getCustomerProfile(event)
    if (auth.statusCode !== 200) return auth
    pessoaId = (JSON.parse(auth.body) as { profile?: { identity?: { pessoaId?: string } } }).profile?.identity?.pessoaId
  }
  if (!pessoaId) return response(409, { error: 'Entre novamente para vincular seu cadastro antes de alterar a foto.' })
  const raw = event.isBase64Encoded && event.body ? Buffer.from(event.body, 'base64').toString('utf8') : event.body ?? ''
  if (Buffer.byteLength(raw, 'utf8') > 90000) return response(413, { error: 'Foto muito grande.' })
  let data: { imageBase64?: unknown } | null
  try { data = JSON.parse(raw) } catch { return response(400, { error: 'Foto inválida.' }) }
  if (typeof data?.imageBase64 !== 'string' || data.imageBase64.length > 87384 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(data.imageBase64)) return response(400, { error: 'Informe uma foto JPEG válida.' })
  const bytes = Buffer.from(data.imageBase64, 'base64')
  if (bytes.length < 100 || bytes.length > 65536 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 ||
      bytes[bytes.length - 2] !== 255 || bytes[bytes.length - 1] !== 217) return response(400, { error: 'Foto JPEG inválida.' })
  const photoUrl = 'data:image/jpeg;base64,' + bytes.toString('base64')
  try {
    await savePersonPhoto(pessoaId, bytes)
    return response(200, { uploaded: true, photoUrl })
  } catch {
    return response(503, { error: 'Não foi possível salvar a foto.' })
  }
}

async function uploadTrainerBanner(event: Parameters<APIGatewayProxyHandler>[0]) {
  const auth = await getTrainerSession(event)
  if (auth.error) return auth.error
  const bucket = process.env.TRAINER_BANNERS_BUCKET
  if (!bucket) return response(503, { error: 'Armazenamento de imagens indisponível.' })
  const raw = event.isBase64Encoded && event.body
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body ?? ''
  if (Buffer.byteLength(raw, 'utf8') > 1_600_000) return response(413, { error: 'Imagem muito grande.' })
  let body: { imageBase64?: unknown }
  try { body = JSON.parse(raw) as { imageBase64?: unknown } }
  catch { return response(400, { error: 'Imagem inválida.' }) }
  if (typeof body.imageBase64 !== 'string' || body.imageBase64.length > 1_500_000 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(body.imageBase64)) {
    return response(400, { error: 'Informe uma imagem JPEG válida.' })
  }
  const bytes = Buffer.from(body.imageBase64, 'base64')
  if (bytes.length < 100 || bytes.length > 1_000_000 ||
      bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    return response(400, { error: 'A foto precisa ser JPEG e ter até 1 MB.' })
  }
  const trainerId = auth.profile!.trainerId
  try {
    await bannerStorage.send(new PutObjectCommand({
      Bucket: bucket, Key: 'trainers/' + trainerId + '/banner.jpg',
      Body: bytes, ContentType: 'image/jpeg', CacheControl: 'public, max-age=60',
    }))
    const lookup = await dynamodb.send(new QueryCommand({
      TableName: process.env.TRAINERS_TABLE!,
      IndexName: 'TrainerById',
      KeyConditionExpression: '#id = :id',
      ExpressionAttributeNames: { '#id': 'trainerId' },
      ExpressionAttributeValues: { ':id': { S: trainerId } },
    }))
    const cities = [...new Set((lookup.Items ?? []).map(row => row.city?.S ?? '').filter(Boolean))]
    const updatedAt = new Date().toISOString()
    if (!cities.length) return response(409, { error: 'Cadastro profissional não encontrado.' })
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: cities.map(city => ({
      Update: {
        TableName: process.env.TRAINERS_TABLE!,
        Key: { city: { S: city }, trainerId: { S: trainerId } },
        UpdateExpression: 'SET bannerUpdatedAt = :updated',
        ConditionExpression: '#active = :active AND whatsapp = :phone',
        ExpressionAttributeNames: { '#active': 'active' },
        ExpressionAttributeValues: {
          ':updated': { S: updatedAt }, ':active': { BOOL: true },
          ':phone': { S: auth.profile!.whatsapp },
        },
      },
    })) }))
    return response(200, { uploaded: true, bannerUpdatedAt: updatedAt })
  } catch (error) {
    console.error('[imc-submit] Banner upload failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível enviar a imagem.' })
  }
}

async function getTrainerBanner(event: Parameters<APIGatewayProxyHandler>[0]) {
  const id = event.pathParameters?.trainerId ?? ''
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return response(404, { error: 'Imagem não encontrada.' })
  const bucket = process.env.TRAINER_BANNERS_BUCKET
  if (!bucket) return response(503, { error: 'Imagem indisponível.' })
  try {
    const trainer = await getPublicTrainerById(id)
    if (!trainer?.bannerUpdatedAt) return response(404, { error: 'Imagem não encontrada.' })
    const image = await bannerStorage.send(new GetObjectCommand({
      Bucket: bucket, Key: 'trainers/' + id + '/banner.jpg',
    }))
    if (!image.Body) return response(404, { error: 'Imagem não encontrada.' })
    const buffer = Buffer.from(await image.Body.transformToByteArray())
    if (buffer.byteLength > 1_000_000) return response(503, { error: 'Imagem fora dos limites.' })
    return response(200, { imageBase64: buffer.toString('base64') })
  } catch (error) {
    console.error('[imc-submit] Banner retrieval failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(404, { error: 'Imagem não encontrada.' })
  }
}

async function updateTrainerProfile(event: Parameters<APIGatewayProxyHandler>[0]) {
  const auth = await getTrainerSession(event)
  if (auth.error) return auth.error
  const data = parseBody(event)
  const cref = typeof data?.cref === 'string' ? data.cref.trim().toUpperCase() : ''
  const instagram = typeof data?.instagram === 'string' ? data.instagram.trim() : ''
  const academias = data?.academias ?? []
  const requestedSlug = typeof data?.slug === 'string' ? data.slug.trim().toLowerCase() : undefined
  const pageFields = ['tagline', 'aboutMe', 'education', 'workingMethod', 'pricing'] as const
  const pageLimits = { tagline: 140, aboutMe: 1500, education: 1500, workingMethod: 1500, pricing: 1500 }
  const validPage = data && pageFields.every(key => data[key] === undefined ||
    (typeof data[key] === 'string' && (data[key] as string).length <= pageLimits[key]))
  if (!validPage || !data || !validGraduacao(data.graduacao) || !validProfileName(data.name) || (data.dateOfBirth !== undefined && data.dateOfBirth !== '' && !isValidBirthDate(data.dateOfBirth)) ||
      (data.cities !== undefined && (!Array.isArray(data.cities) || data.cities.length < 1 || data.cities.length > 2 || data.cities.some(city => typeof city !== 'string') || new Set(data.cities).size !== data.cities.length)) ||
      (data.slug !== undefined && !validTrainerSlug(requestedSlug)) ||
      (data.sex !== undefined && data.sex !== 'masculino' && data.sex !== 'feminino') ||
      (cref !== '' && !/^[0-9]{1,10}-[GP]\/[A-Z]{2}$/.test(cref)) ||
      (instagram !== '' && (!/^@[A-Za-z0-9._]{1,30}$/.test(instagram) || instagram.includes('..') || instagram.endsWith('.'))) ||
      !Array.isArray(academias) || academias.length > 5 ||
      academias.some(name => typeof name !== 'string' || name.length < 2 || name.length > 256) ||
      !Array.isArray(data.academyIds) || data.academyIds.length > 5 ||
      Object.keys(data).some(key => !['name', 'dateOfBirth', 'sex', 'slug', 'cref', 'graduacao', 'instagram', 'academias', 'academyIds', 'cities', ...pageFields].includes(key))) {
    return response(400, { error: 'Confira nome, nascimento, Instagram e CREF. WhatsApp e e-mail não podem ser alterados aqui.' })
  }
  const tableName = process.env.TRAINERS_TABLE
  if (!tableName) return response(503, { error: 'Cadastro indisponível.' })
  try {
    // A professional may have up to two city records. Update both as one operation.
    const lookup = await dynamodb.send(new QueryCommand({
      TableName: tableName, IndexName: 'TrainerById',
      KeyConditionExpression: '#id = :id',
      ExpressionAttributeNames: { '#id': 'trainerId' },
      ExpressionAttributeValues: { ':id': { S: auth.profile!.trainerId } },
    }))
    // Verify all city rows through strongly consistent reads before changing their slug.
    const listed = lookup.Items ?? []
    const knownCities = await getCityKeys()
    const rows = (await Promise.all(knownCities.map(city => dynamodb.send(new GetItemCommand({
      TableName: tableName, Key: { city: { S: city }, trainerId: { S: auth.profile!.trainerId } }, ConsistentRead: true,
    }))))).map(result => result.Item).filter((row): row is Record<string, AttributeValue> => !!row)
    if (lookup.LastEvaluatedKey || listed.some(row => !rows.some(current => current.city?.S === row.city?.S)) ||
      !rows.some(row => row.city?.S === auth.profile!.city))
      return response(409, { error: 'Não foi possível confirmar todas as cidades do perfil.' })
    const previousCities = [...new Set(rows.map(row => row.city?.S ?? '').filter(Boolean))]
    if (previousCities.length < 1 || previousCities.length > 2) return response(409, { error: 'Não foi possível confirmar as cidades do cadastro.' })
    const cities = data.cities === undefined ? previousCities : data.cities as string[]
    const activeCities = await getActiveCityKeys()
    if (!cities.every(city => activeCities.includes(city) || previousCities.includes(city)))
      return response(400, { error: 'Selecione cidades ativas para novos vínculos.' })
    const removedCities = previousCities.filter(city => !cities.includes(city))
    const addedCities = cities.filter(city => !previousCities.includes(city))
    if (removedCities.length) {
      // Preserve existing requests/proposals and appointments. Check all open proposals
      // conservatively because proposal items do not carry the city.
      const checks: Array<{
        table: string | undefined
        filter: string
        values: Record<string, AttributeValue>
        names?: Record<string, string>
      }> = [
        { table: process.env.T_REQ, filter: 'contains(selectedTrainerIds, :id) AND lifecycle = :open AND validUntil > :now', values: { ':id': { S: auth.profile!.trainerId }, ':open': { S: 'OPEN' }, ':now': { N: String(Math.floor(Date.now() / 1000)) } } },
        { table: process.env.T_PROP, filter: 'trainerId = :id AND #status = :open AND validUntil > :now', values: { ':id': { S: auth.profile!.trainerId }, ':open': { S: 'OPEN' }, ':now': { N: String(Math.floor(Date.now() / 1000)) } }, names: { '#status': 'status' } },
        { table: process.env.T_SERVICE, filter: 'trainerId = :id AND (attribute_not_exists(#status) OR NOT (#status IN (:done, :cancelled)))', values: { ':id': { S: auth.profile!.trainerId }, ':done': { S: 'CONCLUIDO' }, ':cancelled': { S: 'CANCELADO' } }, names: { '#status': 'status' } },
      ]
      for (const check of checks) {
        if (!check.table) return response(503, { error: 'Não foi possível verificar atendimentos.' })
        let cursor: Record<string, AttributeValue> | undefined
        for (let page = 0; page < 50; page++) {
          const result = await dynamodb.send(new ScanCommand({ TableName: check.table, ConsistentRead: true,
            Limit: 200, ExclusiveStartKey: cursor, FilterExpression: check.filter, Select: 'COUNT',
            ExpressionAttributeValues: check.values,
            ...(check.names ? { ExpressionAttributeNames: check.names } : {}) }))
          if (result.Count) return response(409, { error: 'Encerre as solicitações, propostas e atendimentos em andamento antes de remover cidades.' })
          cursor = result.LastEvaluatedKey
          if (!cursor) break
        }
        if (cursor) return response(409, { error: 'Não foi possível verificar todas as pendências. Fale com o suporte.' })
      }
    }
    const academyLinks = await resolveRegisteredAcademies(data.academyIds, cities)
    const linksTable = process.env.T_TRAINER_ACAD
    if (!linksTable) return response(503, { error: 'Associações de academias indisponíveis.' })
    const existing = rows.find(row => row.city?.S === auth.profile!.city)!
    if (rows.some(row => row.active?.BOOL !== true || row.whatsappVerified?.BOOL !== true || row.whatsapp?.S !== auth.profile!.whatsapp)) return response(409, { error: 'Vínculos inconsistentes. Procure o suporte.' })
    const oldSlug = auth.profile!.slug
    const changeSlug = requestedSlug !== undefined && requestedSlug !== oldSlug
    if (changeSlug && rows.some(row => (row.slug?.S ?? '') !== oldSlug)) return response(409, { error: 'Endereços inconsistentes. Procure o suporte.' })
    const oldAcademyIds = (existing.academyIds?.L ?? []).map(value => value.S ?? '').filter(Boolean)
    const oldNames = new Set((existing.academias?.L ?? []).map(value => value.S ?? '').filter(Boolean))
    // Keep legacy names only if they were previously saved: new associations must use registered IDs.
    const legacyNames = (academias as string[]).filter(name => oldNames.has(name) &&
      !academyLinks.names.includes(name))
    const academyNames = [...new Set([...legacyNames, ...academyLinks.names])]
    if (academyNames.length > 5) return response(400, { error: 'Selecione no máximo cinco academias.' })
    const graduacao = resolveGraduacao(cref, data.graduacao ?? existing.graduacao?.S)
    const resetReview = rows.some(row => (row.cref?.S ?? '') !== cref) || auth.profile!.name !== (data.name as string).trim().replace(/\s+/g, ' ')
    const time = new Date().toISOString()
    const versionOf = (city: string) => rows.find(row => row.city?.S === city)?.updatedAt?.S
    const versionCondition = (city: string) => versionOf(city) ? ' AND updatedAt = :previousUpdatedAt' : ' AND attribute_not_exists(updatedAt)'
    const versionValues = (city: string): Record<string, AttributeValue> => versionOf(city) ? { ':previousUpdatedAt': { S: versionOf(city)! } } : {}
    const changes: TransactWriteItem[] = previousCities.filter(city => cities.includes(city)).map(city => ({
      Update: {
        TableName: tableName, Key: { city: { S: city }, trainerId: { S: auth.profile!.trainerId } },
        UpdateExpression: 'SET #name = :name, instagram = :instagram, cref = :cref, graduacao = :graduacao, academias = :academias, academyIds = :academyIds, updatedAt = :updated' +
          (data.dateOfBirth ? ', dateOfBirth = :dob' : '') +
          (data.sex !== undefined ? ', sex = :sex' : '') +
          (changeSlug ? ', slug = :slug' : '') +
          pageFields.filter(key => data[key] !== undefined).map(key => ', ' + key + ' = :' + key).join('') +
          (resetReview ? ' REMOVE crefReviewStatus, reviewedCref, crefReviewedAt, crefReviewedBy' : ''),
        ConditionExpression: '#active = :yes AND whatsappVerified = :yes AND whatsapp = :phone' +
          (changeSlug ? (oldSlug ? ' AND slug = :oldSlug' : ' AND attribute_not_exists(slug)') : '') + versionCondition(city),
        ExpressionAttributeNames: { '#name': 'name', '#active': 'active' },
        ExpressionAttributeValues: {
          ':name': { S: (data.name as string).trim().replace(/\s+/g, ' ') },
          ...(data.dateOfBirth ? { ':dob': { S: data.dateOfBirth as string } } : {}),
          ...(data.sex !== undefined ? { ':sex': { S: data.sex as string } } : {}),
          ...(changeSlug ? { ':slug': { S: requestedSlug! }, ...(oldSlug ? { ':oldSlug': { S: oldSlug } } : {}) } : {}),
          ':instagram': { S: instagram }, ':cref': { S: cref }, ':graduacao': { S: graduacao },
          ':academias': { L: academyNames.map(name => ({ S: name })) },
          ':academyIds': { L: academyLinks.ids.map(id => ({ S: id })) }, ':updated': { S: time },
          ...Object.fromEntries(pageFields.filter(key => data[key] !== undefined).map(key => [':' + key, { S: (data[key] as string).trim() }])),
          ...versionValues(city), ':yes': { BOOL: true }, ':phone': { S: auth.profile!.whatsapp },
        },
      },
    }))
    // Keep legacy rows in sync while transitioning to the normalized link table.
    const shared = { ...existing, name: { S: (data.name as string).trim().replace(/\s+/g, ' ') },
      instagram: { S: instagram }, cref: { S: cref }, graduacao: { S: graduacao }, academias: { L: academyNames.map(name => ({ S: name })) },
      academyIds: { L: academyLinks.ids.map(id => ({ S: id })) }, updatedAt: { S: time },
      ...(data.dateOfBirth ? { dateOfBirth: { S: data.dateOfBirth as string } } : {}),
      ...(data.sex !== undefined ? { sex: { S: data.sex as string } } : {}),
      ...(changeSlug ? { slug: { S: requestedSlug! } } : {}),
      ...Object.fromEntries(pageFields.filter(key => data[key] !== undefined).map(key => [key, { S: (data[key] as string).trim() }])),
    }
    if (resetReview) for (const field of ['crefReviewStatus', 'reviewedCref', 'crefReviewedAt', 'crefReviewedBy']) delete (shared as Record<string, AttributeValue>)[field]
    for (const city of addedCities) changes.push({ Put: { TableName: tableName,
      Item: { ...shared, city: { S: city } }, ConditionExpression: 'attribute_not_exists(trainerId)' } })
    for (const city of removedCities) changes.push({ Delete: { TableName: tableName,
      Key: { city: { S: city }, trainerId: { S: auth.profile!.trainerId } },
      ConditionExpression: '#active = :yes AND whatsappVerified = :yes AND whatsapp = :phone' + versionCondition(city),
      ExpressionAttributeNames: { '#active': 'active' },
      ExpressionAttributeValues: { ...versionValues(city), ':yes': { BOOL: true }, ':phone': { S: auth.profile!.whatsapp } } } })
    // Keep the canonical identity's legacy city pointer valid when removing its city.
    if (auth.legacyPessoaId) {
      const role = (await listPersonProfiles(auth.legacyPessoaId)).find(profile => profile.tipo === 'PERSONAL')
      if (!role?.personalId || !process.env.FITPESO_PERSONAL_V2_TABLE) return response(409, { error: 'Vínculo profissional inconsistente. Fale com o suporte.' })
      changes.push({ Update: { TableName: process.env.FITPESO_PERSONAL_V2_TABLE,
        Key: { personal_id: { S: role.personalId } }, UpdateExpression: 'SET cidade = :city, graduacao = :graduacao',
        ConditionExpression: 'legacyTrainerId = :id AND user_id = :user AND (attribute_not_exists(ativo) OR ativo = :yes)',
        ExpressionAttributeValues: { ':city': { S: cities[0] }, ':graduacao': { S: graduacao }, ':id': { S: auth.profile!.trainerId }, ':user': { S: role.usuarioId }, ':yes': { BOOL: true } } } })
    }
    changes.push(...await trainerCityChanges(auth.profile!.trainerId, previousCities, cities))
    if (changeSlug) {
      const slugTable = process.env.T_TRAINER_SLUG
      if (!slugTable) return response(503, { error: 'Endereço do perfil indisponível.' })
      changes.push({ Put: { TableName: slugTable, Item: { slug: { S: requestedSlug! }, trainerId: { S: auth.profile!.trainerId } },
        ConditionExpression: 'attribute_not_exists(slug) OR trainerId = :id',
        ExpressionAttributeValues: { ':id': { S: auth.profile!.trainerId } } } })
      // Old keys remain aliases. Re-create an absent legacy alias only if not owned by anyone else.
      if (oldSlug) changes.push({ Put: { TableName: slugTable, Item: { slug: { S: oldSlug }, trainerId: { S: auth.profile!.trainerId } },
        ConditionExpression: 'attribute_not_exists(slug) OR trainerId = :id',
        ExpressionAttributeValues: { ':id': { S: auth.profile!.trainerId } } } })
    }
    for (const academyId of academyLinks.ids.filter(id => !oldAcademyIds.includes(id))) {
      changes.push({ Put: { TableName: linksTable,
        Item: { trainerId: { S: auth.profile!.trainerId }, academyId: { S: academyId } },
        ConditionExpression: 'attribute_not_exists(trainerId)' } })
    }
    for (const academyId of oldAcademyIds.filter(id => !academyLinks.ids.includes(id))) {
      changes.push({ Delete: { TableName: linksTable,
        Key: { trainerId: { S: auth.profile!.trainerId }, academyId: { S: academyId } } } })
    }
    // Mesmo nome e nascimento devem aparecer ao entrar como cliente ou personal.
    if (auth.legacyPessoaId) {
      changes.push({ Update: {
        TableName: process.env.FITPESO_PESSOA_TABLE!,
        Key: { pessoa_id: { S: auth.legacyPessoaId } },
        UpdateExpression: 'SET nome = :name' + (data.dateOfBirth ? ', nascimento = :dob' : ''),
        ConditionExpression: 'attribute_exists(pessoa_id)',
        ExpressionAttributeValues: {
          ':name': { S: (data.name as string).trim().replace(/\\s+/g, ' ') },
          ...(data.dateOfBirth ? { ':dob': { S: data.dateOfBirth as string } } : {}),
        },
      } })
    }
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: changes }))
    const refreshed = await getTrainerSession(event)
    return refreshed.error ?? response(200, { authenticated: true, profile: refreshed.profile! })
  } catch (error) {
    if (error instanceof Error && error.message === 'INVALID_ACADEMY_ASSOCIATIONS')
      return response(400, { error: 'Selecione academias ativas nas cidades atendidas.' })
    if (error instanceof Error && error.message === 'ACADEMY_SERVICE_UNAVAILABLE')
      return response(503, { error: 'Cadastro de academias indisponível.' })
    if (error instanceof TransactionCanceledException) return response(409, { error: 'Cadastro alterado ou endereço do perfil já em uso. Atualize a página e tente novamente.' })
    console.error('[imc-submit] Trainer profile edit failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível salvar o perfil do personal.' })
  }
}

async function beginTrainerLogin(data: Record<string, unknown> | null) {
  const whatsapp = normalizePhone(data?.whatsapp)
  const sessionToken = typeof data?.sessionToken === 'string' ? data.sessionToken : ''
  if (!whatsapp || !/^[A-Za-z0-9_-]{43}$/.test(sessionToken)) {
    return response(400, { error: 'Informe um WhatsApp válido.' })
  }
  const tableName = process.env.IMC_REQUESTS_TABLE
  if (!tableName) return response(503, { error: 'Serviço indisponível.' })
  try {
    const trainer = await findActiveTrainerByWhatsApp(whatsapp)
    if (!trainer) return response(200, { started: false, error: 'Não foi possível validar seu cadastro de personal. Confira os dados.' })
    const code = randomBytes(16).toString('base64url')
    const expiresAt = Math.floor(Date.now() / 1000) + codeLifetimeSeconds
    await dynamodb.send(new PutItemCommand({
      TableName: tableName,
      Item: { codeHash: { S: hashCode(code) }, flow: { S: 'fitpeso-trainer-login' },
        whatsapp: { S: whatsapp }, trainerId: { S: trainer.trainerId }, city: { S: trainer.city },
        sessionTokenHash: { S: hashCode(sessionToken) }, expiresAt: { N: String(expiresAt) } },
      ConditionExpression: 'attribute_not_exists(codeHash)',
    }))
    return response(200, { started: true, verificationCode: code, expiresAt })
  } catch (error) {
    console.error('[imc-submit] Trainer login initialization failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível iniciar o login agora.' })
  }
}

async function verifyTrainerLogin(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code.trim() : ''
  const whatsapp = normalizePhone(data?.whatsapp)
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !whatsapp) return response(200, { verified: false })
  const tableName = process.env.IMC_REQUESTS_TABLE
  const trainersTable = process.env.TRAINERS_TABLE
  if (!tableName || !trainersTable) return response(503, { error: 'Serviço indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  try {
    const lookup = await dynamodb.send(new GetItemCommand({
      TableName: tableName, Key: { codeHash: { S: hashCode(code) } }, ConsistentRead: true,
    }))
    const challenge = lookup.Item
    if (challenge?.flow?.S !== 'fitpeso-trainer-login' || challenge.whatsapp?.S !== whatsapp ||
        Number(challenge.expiresAt?.N ?? 0) <= now) return response(200, { verified: false })
    const sessionHash = challenge.sessionTokenHash?.S ?? ''
    if (!/^[a-f0-9]{64}$/.test(sessionHash)) return response(200, { verified: false })
    if (challenge.consumedAt?.N) {
      const stored = await dynamodb.send(new GetItemCommand({ TableName: tableName, Key: { codeHash: { S: sessionHash } }, ConsistentRead: true }))
      const verified = stored.Item?.flow?.S === 'fitpeso-trainer-login-session' && Number(stored.Item.expiresAt?.N ?? 0) > now
      return response(200, { verified, ...(verified ? await availableWhatsAppLoginLink(
        tableName, code, whatsapp, 'trainer', Number(challenge.expiresAt!.N),
        challenge.trainerId?.S, challenge.city?.S,
      ) : {}) })
    }
    const trainerId = challenge.trainerId?.S ?? ''
    const challengeCity = challenge.city?.S ?? ''
    if (!trainerId || !challengeCity) return response(200, { verified: false })
    // Beta has authenticated the WhatsApp confirmation at the protected API entry point.
    // Mark verified only in the SAME transaction that consumes this one-time challenge.
    const trainerRows = await getTrainerRows(trainerId)
    if (trainerRows.length < 1 || trainerRows.length > 2 ||
      !trainerRows.some(row => row.city?.S === challengeCity) ||
      trainerRows.some(row => row.active?.BOOL !== true || row.whatsapp?.S !== whatsapp)) {
      return response(200, { verified: false })
    }
    const loginLink = newWhatsAppLoginLink(code, whatsapp, 'trainer', Number(challenge.expiresAt!.N), trainerId, challengeCity)
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: [
      { Update: { TableName: tableName, Key: { codeHash: { S: hashCode(code) } },
        UpdateExpression: 'SET consumedAt = :now',
        ConditionExpression: '#flow = :flow AND whatsapp = :whatsapp AND expiresAt > :now AND attribute_not_exists(consumedAt)',
        ExpressionAttributeNames: { '#flow': 'flow' },
        ExpressionAttributeValues: { ':flow': { S: 'fitpeso-trainer-login' }, ':whatsapp': { S: whatsapp }, ':now': { N: String(now) } } } },
      { Put: { TableName: tableName, Item: { codeHash: { S: sessionHash }, flow: { S: 'fitpeso-trainer-login-session' },
        identityProof: { S: 'WHATSAPP' },
        whatsapp: { S: whatsapp }, trainerId: { S: trainerId }, city: { S: challengeCity },
        expiresAt: { N: String(now + 12 * 60 * 60) } }, ConditionExpression: 'attribute_not_exists(codeHash)' } },
      { Put: { TableName: tableName, Item: loginLink.item, ConditionExpression: 'attribute_not_exists(codeHash)' } },
      ...trainerRows.map(row => ({
        Update: {
          TableName: trainersTable,
          Key: { city: { S: row.city!.S! }, trainerId: { S: trainerId } },
          UpdateExpression: 'SET whatsappVerified = :verified, whatsappVerifiedAt = if_not_exists(whatsappVerifiedAt, :now)',
          ConditionExpression: '#active = :active AND whatsapp = :whatsapp',
          ExpressionAttributeNames: { '#active': 'active' },
          ExpressionAttributeValues: {
            ':verified': { BOOL: true }, ':active': { BOOL: true },
            ':whatsapp': { S: whatsapp }, ':now': { N: String(now) },
          },
        },
      })),
    ] }))
    const confirmedName = trainerRows.find(row => row.city?.S === challengeCity)?.name?.S ?? ''
    return response(200, { verified: true, whatsapp, name: confirmedName, ...(getBetaDisplayName(data) ? { whatsappDisplayName: getBetaDisplayName(data) } : {}),
      loginLink: loginLink.loginLink, loginLinkExpiresAt: loginLink.expiresAt })
  } catch (error) {
    if (error instanceof TransactionCanceledException) {
      const challenge = (await dynamodb.send(new GetItemCommand({
        TableName: tableName, Key: { codeHash: { S: hashCode(code) } }, ConsistentRead: true,
      }))).Item
      const sessionHash = challenge?.sessionTokenHash?.S ?? ''
      const session = sessionHash ? (await dynamodb.send(new GetItemCommand({
        TableName: tableName, Key: { codeHash: { S: sessionHash } }, ConsistentRead: true,
      }))).Item : null
      const verified = session?.flow?.S === 'fitpeso-trainer-login-session' && Number(session.expiresAt?.N ?? 0) > now
      return response(200, { verified, ...(verified && challenge ? await availableWhatsAppLoginLink(
        tableName, code, whatsapp, 'trainer', Number(challenge.expiresAt!.N),
        challenge.trainerId?.S, challenge.city?.S,
      ) : {}) })
    }
    console.error('[imc-submit] Trainer login verification failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível confirmar o login agora.' })
  }
}

async function getTrainerLoginStatus(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code.trim() : ''
  const whatsapp = normalizePhone(data?.whatsapp)
  const sessionToken = typeof data?.sessionToken === 'string' ? data.sessionToken : ''
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !whatsapp || !/^[A-Za-z0-9_-]{43}$/.test(sessionToken)) return response(200, { authenticated: false })
  const tableName = process.env.IMC_REQUESTS_TABLE
  if (!tableName) return response(503, { error: 'Serviço indisponível.' })
  try {
    const challenge = (await dynamodb.send(new GetItemCommand({
      TableName: tableName, Key: { codeHash: { S: hashCode(code) } }, ConsistentRead: true,
    }))).Item
    if (challenge?.flow?.S !== 'fitpeso-trainer-login' || challenge.whatsapp?.S !== whatsapp ||
        challenge.sessionTokenHash?.S !== hashCode(sessionToken)) return response(200, { authenticated: false })
    if (Number(challenge.expiresAt?.N ?? 0) <= Math.floor(Date.now() / 1000)) return response(200, { authenticated: false, expired: true })
    const session = (await dynamodb.send(new GetItemCommand({
      TableName: tableName, Key: { codeHash: { S: hashCode(sessionToken) } }, ConsistentRead: true,
    }))).Item
    return response(200, { authenticated: session?.flow?.S === 'fitpeso-trainer-login-session' &&
      session.whatsapp?.S === whatsapp && Number(session.expiresAt?.N ?? 0) > Math.floor(Date.now() / 1000) })
  } catch (error) {
    console.error('[imc-submit] Trainer login status failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível consultar o login agora.' })
  }
}

async function listTrainerReceivedRequests(event: Parameters<APIGatewayProxyHandler>[0]) {
  const auth = await getTrainerSession(event)
  if (auth.error) return auth.error
  const tableName = process.env.T_REQ
  if (!tableName) return response(503, { error: 'Serviço indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  const trainerId = auth.profile!.trainerId
  if (!auth.profile!.canBeHired) return response(200, { requests: [] })
  try {
    const requests: Array<Record<string, unknown>> = []
    for (const status of ['VALIDATED', 'PROCESSED']) {
      let lastKey: Record<string, any> | undefined
      let pages = 0
      do {
        const result = await dynamodb.send(new QueryCommand({
          TableName: tableName, IndexName: 'RequestsByStatus',
          KeyConditionExpression: '#status = :status AND validUntil > :now',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':status': { S: status }, ':now': { N: String(now) } },
          ScanIndexForward: false, Limit: 100, ExclusiveStartKey: lastKey,
        }))
        for (const item of result.Items ?? []) {
          if (!item.selectedTrainerIds?.SS?.includes(trainerId) || item.lifecycle?.S !== 'OPEN') continue
          const city = item.city?.S ?? ''
          if (!auth.profile!.cities.includes(city)) continue
          const id = item.requestId?.S ?? ''
          const expiresAt = Number(item.validUntil?.N ?? 0)
          if (!id || !expiresAt) continue
          requests.push({
            requestId: id, clientName: (item.clientName?.S ?? '').split(/\s+/)[0],
            city: item.city?.S ?? '', objective: item.objective?.S ?? '',
            createdAt: item.createdAt?.S ?? '', validUntil: expiresAt,
            lifecycle: item.lifecycle?.S ?? '', token: createTrainerRequestToken(id, trainerId, expiresAt),
          })
        }
        lastKey = result.LastEvaluatedKey
        pages += 1
      } while (lastKey && pages < 10)
    }
    requests.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    return response(200, { requests: requests.slice(0, 30) })
  } catch (error) {
    console.error('[imc-submit] Trainer requests lookup failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível carregar suas solicitações recebidas.' })
  }
}

class TrainerSlugUnavailableError extends Error { constructor() { super('Endereço do perfil indisponível.'); this.name = 'TrainerSlugUnavailableError' } }
class TrainerPhoneRegisteredError extends Error { constructor() { super('TRAINER_PHONE_REGISTERED') } }

function createTrainerCode(trainerId: string, whatsapp: string, cities: string[], slug: string) {
  const browserToken = newTrainerSignupToken()
  const code = randomBytes(16).toString('base64url')
  const expiresAt = Math.floor(Date.now() / 1000) + codeLifetimeSeconds
  return {
    code, browserToken, expiresAt,
    item: {
      signupBrowserTokenHash: { S: trainerSignupTokenHash(browserToken) },
      codeHash: { S: hashCode(code) },
      flow: { S: 'trainer-whatsapp' },
      trainerId: { S: trainerId },
      whatsapp: { S: whatsapp },
      cities: { SS: cities },
      slug: { S: slug },
      expiresAt: { N: String(expiresAt) },
    },
  }
}

async function issueCodeForExistingSignup(data: Record<string, unknown>, requestCodesTable: string, slugTableName: string, trainersTable: string) {
  const slug = String(data.slug).trim().toLowerCase()
  const name = String(data.name).trim().replace(/\s+/g, ' ')
  const sex = data.sex === 'masculino' || data.sex === 'feminino' ? data.sex : ''
  const whatsapp = normalizePhone(data.whatsapp)
  const cities = data.cities as string[]
  const academias = (data.academias ?? []) as string[]
  const slugResult = await dynamodb.send(new GetItemCommand({
    TableName: slugTableName,
    Key: { slug: { S: slug } },
    ProjectionExpression: '#trainerId',
    ExpressionAttributeNames: { '#trainerId': 'trainerId' },
    ConsistentRead: true,
  }))
  const trainerId = slugResult.Item?.trainerId?.S
  if (!trainerId) throw new TrainerSlugUnavailableError()

  const records = await Promise.all(cities.map(city => dynamodb.send(new GetItemCommand({
    TableName: trainersTable,
    Key: { city: { S: city }, trainerId: { S: trainerId } },
    ProjectionExpression: '#city, #trainerId, #name, #whatsapp, #active, #status, #slug, #sex',
    ExpressionAttributeNames: {
      '#city': 'city',
      '#trainerId': 'trainerId',
      '#name': 'name',
      '#whatsapp': 'whatsapp',
      '#active': 'active',
      '#status': 'status',
      '#slug': 'slug',
      '#sex': 'sex',
    },
    ConsistentRead: true,
  }))))
  const matchingSignup = records.every((record, index) => {
    const item = record.Item
    return item?.city?.S === cities[index] && item.trainerId?.S === trainerId &&
      item.name?.S === name && item.whatsapp?.S === whatsapp && item.slug?.S === slug &&
      (!item.sex?.S || item.sex.S === sex) &&
      item.active?.BOOL === false && ['pending', 'pending_verification'].includes(item.status?.S ?? '')
  })
  if (!matchingSignup) throw new TrainerSlugUnavailableError()

  const challenge = createTrainerCode(trainerId, whatsapp, cities, slug)
  const academyIds = (await resolveRegisteredAcademies(data.academyIds, cities)).ids
  const newAcademies = parseSignupAcademies(data.newAcademies, cities, academias) ?? []
  await dynamodb.send(new TransactWriteItemsCommand({
    TransactItems: [
      {
        Put: {
          TableName: requestCodesTable,
          Item: {
            ...challenge.item,
            ...(academyIds.length ? { signupAcademyIds: { SS: academyIds } } : {}),
            ...(newAcademies.length ? { newAcademies: { S: JSON.stringify(newAcademies) } } : {}),
            ...(academyIds.length || newAcademies.length ? { signupAcademias: { S: JSON.stringify(academias) } } : {}),
          },
          ConditionExpression: 'attribute_not_exists(codeHash)',
        },
      },
      ...cities.map(city => ({
        Update: {
          TableName: trainersTable,
          Key: { city: { S: city }, trainerId: { S: trainerId } },
          UpdateExpression: 'SET #sex = if_not_exists(#sex, :sex)',
          ConditionExpression: 'attribute_not_exists(#sex) OR #sex = :sex',
          ExpressionAttributeNames: { '#sex': 'sex' },
          ExpressionAttributeValues: { ':sex': { S: sex } },
        },
      })),
    ],
  }))
  return { slug, verificationCode: challenge.code, browserToken: challenge.browserToken, expiresAt: challenge.expiresAt }
}

// Código único estável, inclusive para registros anteriores à implantação.
function trainerReferralCode(trainerId: string) {
  return /^[a-f0-9]{32}$/.test(trainerId) ? 'FP' + trainerId.toUpperCase() : ''
}
async function resolveReferringTrainer(value: unknown) {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value !== 'string' || !/^FP[A-F0-9]{32}$/.test(value.trim().toUpperCase()))
    throw new Error('INVALID_TRAINER_REFERRAL')
  const id = value.trim().slice(2).toLowerCase()
  const rows = await getTrainerRows(id)
  if (!rows.some(row => row.active?.BOOL === true && row.whatsappVerified?.BOOL === true))
    throw new Error('INVALID_TRAINER_REFERRAL')
  return id
}

async function registerTrainer(
  data: Record<string, unknown>,
  betaSignup?: {
    betaSignupSessionHash: string
    issuedSessionToken: string
    personId?: string
    academyId?: string
    academyName?: string
    academyCity?: string
  },
) {
  const tableName = process.env.TRAINERS_TABLE
  if (!tableName) throw new Error('Trainer directory is not configured')
  const requestCodesTable = process.env.IMC_REQUESTS_TABLE
  if (!requestCodesTable) throw new Error('Trainer verification store is not configured')
  const slugTableName = process.env.T_TRAINER_SLUG
  if (!slugTableName) throw new Error('Trainer slug directory is not configured')
  // Login Google existente: não confiar em nome, e-mail ou sexo enviados pelo formulário.
  // O sub assinado identifica a pessoa canônica e impede criar uma segunda conta.
  const canonicalPersonId = betaSignup?.personId ?? ''
  let linkedPersonId = canonicalPersonId
  let linkedCustomer: Awaited<ReturnType<typeof loadGoogleCustomerIdentity>> = null
  if (canonicalPersonId) {
    const phone = normalizePhone(data.whatsapp)
    if (!phone || await findPersonIdByIdentification('WHATSAPP', phone) !== canonicalPersonId)
      throw new Error('IDENTITY_LINK_CONFLICT')
  } else if (typeof data.googleCredential === 'string' && data.googleCredential) {
    const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID
    if (!clientId) throw new Error('Login Google indisponível.')
    const ticket = await new OAuth2Client(clientId).verifyIdToken({
      idToken: data.googleCredential, audience: clientId,
    })
    const payload = ticket.getPayload()
    if (!payload?.sub || !payload.email_verified || !payload.email)
      throw new Error('Conta Google não validada.')
    linkedCustomer = await loadGoogleCustomerIdentity(payload.sub)
    if (!linkedCustomer || linkedCustomer.item.email?.S !== payload.email.trim().toLowerCase())
      throw new Error('Entre primeiro na conta Google cadastrada na FitPeso.')
    linkedPersonId = linkedCustomer.pessoaId
    if (linkedCustomer.usuarios.some(user => user.tipo === 'PERSONAL'))
      throw new Error('Sua conta já possui um perfil de personal trainer.')
  }
  const name = linkedCustomer ? linkedCustomer.item.nome?.S ?? '' : String(data.name).trim().replace(/\s+/g, ' ')
  const sex = linkedCustomer ? linkedCustomer.item.sexo?.S ?? '' : (data.sex === 'masculino' || data.sex === 'feminino' ? data.sex : '')
  const whatsapp = normalizePhone(data.whatsapp)
  const email = linkedCustomer ? linkedCustomer.item.email?.S ?? '' : (typeof data.email === 'string' ? data.email.trim().toLowerCase() : '')
  const automaticSlug = data.slug === undefined
  let slug = automaticSlug ? trainerSlugCandidate(name) : String(data.slug).trim().toLowerCase()
  const instagram = typeof data.instagram === 'string' ? data.instagram.trim() : ''
  const dateOfBirth = linkedCustomer ? linkedCustomer.item.nascimento?.S ?? '' : (typeof data.dateOfBirth === 'string' ? data.dateOfBirth : '')
  const cref = typeof data.cref === 'string' ? data.cref.trim() : ''
  const graduacao = resolveGraduacao(cref, data.graduacao)
  const cities = data.cities as string[]
  const activeCities = await getActiveCityKeys()
  if (!cities.every(city => activeCities.includes(city))) throw new Error('INVALID_CITY')
  const academias: string[] = Array.isArray(data.academias) ? data.academias as string[] : []
  // The academy ID is trusted only when confirmed by the server before issuing the Beta token
  // and still active in the selected city at the moment the profile is saved.
  const betaAcademyIds = betaSignup?.academyId && betaSignup.academyName &&
    betaSignup.academyCity && cities.includes(betaSignup.academyCity) &&
    academias.includes(betaSignup.academyName)
    ? (await resolveRegisteredAcademies([betaSignup.academyId], cities)).ids : []
  const newAcademies = parseSignupAcademies(data.newAcademies, cities, academias) ?? []
  const trainerId = randomBytes(16).toString('hex')
  const referredByTrainerId = await resolveReferringTrainer(data.referralCode)
  const submittedAt = String(Math.floor(Date.now() / 1000))
  // Search existing profiles before issuing a fresh slug; avoid creating another
  // profile when a pending user retries or an active/inactive user signs up again.
  const existingByPhone: Record<string, AttributeValue>[] = []
  for (const city of await getCityKeys()) {
    let cursor: Record<string, AttributeValue> | undefined
    do {
      const page = await dynamodb.send(new QueryCommand({
        TableName: tableName, ConsistentRead: true, KeyConditionExpression: 'city = :city',
        FilterExpression: 'whatsapp = :phone', ExpressionAttributeValues: { ':city': { S: city }, ':phone': { S: whatsapp } },
        ExclusiveStartKey: cursor,
      }))
      existingByPhone.push(...(page.Items ?? []))
      cursor = page.LastEvaluatedKey
    } while (cursor)
  }
  if (existingByPhone.length) {
    const prior = existingByPhone[0]
    const priorSlug = prior.slug?.S ?? ''
    const priorCities = [...new Set(existingByPhone.map(row => row.city?.S ?? ''))]
    if (!betaSignup && priorSlug && existingByPhone.every(row => row.trainerId?.S === prior.trainerId?.S &&
      row.active?.BOOL === false && ['pending', 'pending_verification'].includes(row.status?.S ?? '')) &&
      priorCities.length === cities.length && cities.every(city => priorCities.includes(city))) {
      return issueCodeForExistingSignup({ ...data, slug: priorSlug, name, sex }, requestCodesTable, slugTableName, tableName)
    }
    throw new TrainerPhoneRegisteredError()
  }
  const cityChanges = await trainerCityChanges(trainerId, [], cities)
  const canonicalUserId = canonicalPersonId ? 'U_' + hashCode(canonicalPersonId + '#PERSONAL').slice(0, 32) : ''
  const phoneLockKey = hashCode('fitpeso:trainer-signup-phone-lock:v1:' + whatsapp)
  const academyIds = (await resolveRegisteredAcademies(data.academyIds, cities)).ids
  const academyPlan = betaSignup ? await planSignupAcademies(newAcademies, whatsapp) : { writes: [], ids: [] }
  const verifiedAcademyIds = [...new Set([...betaAcademyIds, ...academyPlan.ids, ...(betaSignup ? academyIds : [])])]

  // A conditional Put is the authority on uniqueness, even under concurrent signups.
  for (let ordinal = 1; ordinal <= (automaticSlug ? 100 : 1); ordinal++) {
  if (automaticSlug) slug = trainerSlugCandidate(name, ordinal)
  const challenge = createTrainerCode(trainerId, whatsapp, cities, slug)
  const existingSlug = await dynamodb.send(new GetItemCommand({
    TableName: slugTableName,
    Key: { slug: { S: slug } },
    ProjectionExpression: '#trainerId',
    ExpressionAttributeNames: { '#trainerId': 'trainerId' },
    ConsistentRead: true,
  }))
  if (existingSlug.Item) {
    if (automaticSlug) continue
    throw new TrainerSlugUnavailableError()
  }

  try {
  await dynamodb.send(new TransactWriteItemsCommand({
    TransactItems: [
      ...cityChanges,
      ...(canonicalPersonId ? [
        { ConditionCheck: { TableName: process.env.FITPESO_PESSOA_IDENTIFICACAO_TABLE!, Key: { identificationKey: { S: identificationKey('WHATSAPP', whatsapp) } }, ConditionExpression: 'pessoa_id = :p', ExpressionAttributeValues: { ':p': { S: canonicalPersonId } } } },
        { ConditionCheck: { TableName: process.env.FITPESO_PESSOA_TABLE!, Key: { pessoa_id: { S: canonicalPersonId } }, ConditionExpression: 'attribute_exists(pessoa_id) AND (attribute_not_exists(ativo) OR ativo = :yes) AND attribute_not_exists(deletionRequestedAt) AND termsVersion = :terms AND privacyVersion = :privacy AND attribute_exists(legalAcceptedAt)', ExpressionAttributeValues: { ':yes': { BOOL: true }, ':terms': { S: LEGAL_VERSIONS.terms }, ':privacy': { S: LEGAL_VERSIONS.privacy } } } },
        { Update: { TableName: process.env.FITPESO_TIPO_USUARIO_TABLE!, Key: { tipo_usuario_id: { N: '3' } }, UpdateExpression: 'SET codigo = if_not_exists(codigo, :role), nome = if_not_exists(nome, :role)', ExpressionAttributeValues: { ':role': { S: 'PERSONAL' } } } },
        { Put: { TableName: process.env.FITPESO_USUARIO_TABLE!, Item: { user_id: { S: canonicalUserId }, pessoa_id: { S: canonicalPersonId }, tipo_usuario_id: { N: '3' }, tipo: { S: 'PERSONAL' }, ativo: { BOOL: true }, criado_em: { S: new Date().toISOString() } }, ConditionExpression: 'attribute_not_exists(user_id)' } },
        { Put: { TableName: process.env.FITPESO_PERSONAL_V2_TABLE!, Item: { personal_id: { S: trainerId }, user_id: { S: canonicalUserId }, legacyTrainerId: { S: trainerId }, cidade: { S: cities[0] }, graduacao: { S: graduacao }, ativo: { BOOL: true } }, ConditionExpression: 'attribute_not_exists(personal_id)' } },
      ] : []),
      { Put: {
        TableName: requestCodesTable,
        Item: { codeHash: { S: phoneLockKey }, flow: { S: 'fitpeso-trainer-signup-phone-lock' }, trainerId: { S: trainerId } },
        ConditionExpression: 'attribute_not_exists(codeHash)',
      } },
      ...academyPlan.writes,
      ...(!betaSignup ? [{
        Put: {
          TableName: requestCodesTable,
          Item: {
            ...challenge.item,
            ...(academyIds.length ? { signupAcademyIds: { SS: academyIds } } : {}),
            ...(newAcademies.length ? { newAcademies: { S: JSON.stringify(newAcademies) } } : {}),
            ...(academyIds.length || newAcademies.length ? { signupAcademias: { S: JSON.stringify(academias) } } : {}),
          },
          ConditionExpression: 'attribute_not_exists(codeHash)',
        },
      }] : [{
        Update: {
          TableName: requestCodesTable,
          Key: { codeHash: { S: betaSignup.betaSignupSessionHash } },
          UpdateExpression: 'SET consumedAt = :now',
          ConditionExpression: '#flow = :flow AND whatsapp = :phone AND expiresAt > :now AND attribute_not_exists(consumedAt)',
          ExpressionAttributeNames: { '#flow': 'flow' },
          ExpressionAttributeValues: {
            ':flow': { S: 'fitpeso-beta-trainer-signup-session' },
            ':phone': { S: whatsapp },
            ':now': { N: String(Math.floor(Date.now() / 1000)) },
          },
        },
      }, {
        Put: {
          TableName: requestCodesTable,
          Item: {
            codeHash: { S: hashCode(betaSignup.issuedSessionToken) },
            flow: { S: 'fitpeso-trainer-login-session' },
            identityProof: { S: 'WHATSAPP' },
            whatsapp: { S: whatsapp },
            trainerId: { S: trainerId },
            city: { S: cities[0] },
            expiresAt: { N: String(Math.floor(Date.now() / 1000) + 12 * 60 * 60) },
          },
          ConditionExpression: 'attribute_not_exists(codeHash)',
        },
      }]),
      {
        Put: {
          TableName: slugTableName,
          Item: { slug: { S: slug }, trainerId: { S: trainerId } },
          ConditionExpression: 'attribute_not_exists(slug)',
        },
      },
      ...verifiedAcademyIds.map(academyId => ({
        Put: {
          TableName: process.env.T_TRAINER_ACAD!,
          Item: { trainerId: { S: trainerId }, academyId: { S: academyId } },
          ConditionExpression: 'attribute_not_exists(trainerId) AND attribute_not_exists(academyId)',
        },
      })),
      ...(betaSignup ? [{
        Put: {
          TableName: requestCodesTable,
          Item: {
            codeHash: { S: hashCode('fitpeso:beta-trainer-phone-lock:v1:' + whatsapp) },
            flow: { S: 'fitpeso-beta-trainer-phone-lock' },
            whatsapp: { S: whatsapp },
            trainerId: { S: trainerId },
          },
          ConditionExpression: 'attribute_not_exists(codeHash)',
        },
      }] : []),
      ...cities.map(city => ({
        Put: {
          TableName: tableName,
          Item: {
            city: { S: city },
            trainerId: { S: trainerId },
            referralCode: { S: trainerReferralCode(trainerId) },
            ...(referredByTrainerId ? { referredByTrainerId: { S: referredByTrainerId } } : {}),
            slug: { S: slug },
            name: { S: name },
            sex: { S: sex === 'masculino' || sex === 'feminino' ? sex : '' },
            whatsapp: { S: whatsapp },
            ...(linkedPersonId ? {
              pessoa_id: { S: linkedPersonId }, identitySource: { S: canonicalPersonId ? 'WHATSAPP' : 'GOOGLE' },
              ...(canonicalUserId ? { user_id: { S: canonicalUserId } } : {}),
              ...(linkedCustomer?.item.googlePhotoUrl?.S ? { googlePhotoUrl: { S: linkedCustomer.item.googlePhotoUrl.S } } : {}),
            } : {}),
            ...(dateOfBirth ? { dateOfBirth: { S: dateOfBirth } } : {}),
            ...(email ? { email: { S: email } } : {}),
            instagram: { S: instagram },
            academias: { L: academias.map(name => ({ S: name })) },
            academyIds: { L: verifiedAcademyIds.map(id => ({ S: id })) },
            ...(cref ? { cref: { S: cref } } : {}),
            graduacao: { S: graduacao },
            active: { BOOL: Boolean(betaSignup) },
            whatsappVerified: { BOOL: Boolean(betaSignup) },
            status: { S: betaSignup ? 'active' : 'pending_verification' },
            ...(betaSignup ? {
              whatsappVerifiedAt: { N: submittedAt },
              signupSource: { S: 'BETA_WHATSAPP' },
            } : {}),
            ...(!canonicalPersonId ? legalAcceptanceFields(betaSignup ? 'BETA_VERIFIED_SIGNUP' : 'LEGACY_TRAINER_SIGNUP') : {}),
            submittedAt: { N: submittedAt },
          },
          ConditionExpression: 'attribute_not_exists(city) AND attribute_not_exists(trainerId)',
        },
      })),
    ],
  }))
  } catch (error) {
    if (error instanceof TransactionCanceledException) {
      const lock = await dynamodb.send(new GetItemCommand({ TableName: requestCodesTable,
        Key: { codeHash: { S: phoneLockKey } }, ConsistentRead: true }))
      if (lock.Item) throw new TrainerPhoneRegisteredError()
      const claimed = await dynamodb.send(new GetItemCommand({ TableName: slugTableName,
        Key: { slug: { S: slug } }, ConsistentRead: true }))
      if (automaticSlug && claimed.Item) continue
    }
    throw error
  }
  if (betaSignup && linkedPersonId && !canonicalPersonId) {
    try {
      await activateGoogleTrainerIdentity({ pessoaId: linkedPersonId, trainerId, cities, whatsapp })
    } catch (error) {
      console.warn('[imc-submit] Verified Beta trainer profile linkage pending', {
        errorClass: error instanceof Error ? error.name : typeof error,
      })
    }
  }
  return { slug, verificationCode: challenge.code, browserToken: challenge.browserToken, expiresAt: challenge.expiresAt }
  }
  throw new TrainerSlugUnavailableError()
}

async function registerAdminTrainer(event: Parameters<APIGatewayProxyHandler>[0]) {
  const auth = await authenticateAdmin(event)
  if ('error' in auth) return auth.error
  const tableName = process.env.TRAINERS_TABLE
  const slugTable = process.env.T_TRAINER_SLUG
  if (!tableName || !slugTable) return response(503, { error: 'Serviço indisponível.' })
  const data = parseBody(event)
  if (!isValidTrainerRegistration(data) || !data?.dateOfBirth) {
    return response(400, { error: 'Informe nome, WhatsApp, nascimento, gênero, Instagram, cidade e endereço válido.' })
  }
  const whatsapp = normalizePhone(data.whatsapp)
  const cref = typeof data.cref === 'string' ? data.cref.trim().toUpperCase() : ''
  const cities = data.cities as string[]
  const activeCities = await getActiveCityKeys()
  if (!cities.every(city => activeCities.includes(city))) return response(400, { error: 'Selecione cidades ativas.' })
  // Check all cities, including inactive ones, for existing registrations.
  for (const city of await getCityKeys()) {
    let lastKey: Record<string, any> | undefined
    do {
      const page = await dynamodb.send(new QueryCommand({
        TableName: tableName, KeyConditionExpression: '#city = :city',
        ExpressionAttributeNames: { '#city': 'city' }, ExpressionAttributeValues: { ':city': { S: city } },
        ExclusiveStartKey: lastKey,
      }))
      if (page.Items?.some(item => item.whatsapp?.S === whatsapp || (cref !== '' && item.cref?.S?.trim().toUpperCase() === cref))) {
        return response(409, { error: 'Já existe um profissional com esse WhatsApp ou CREF.' })
      }
      lastKey = page.LastEvaluatedKey
    } while (lastKey)
  }
  const slug = String(data.slug).trim().toLowerCase()
  const trainerId = randomBytes(16).toString('hex')
  const now = String(Math.floor(Date.now() / 1000))
  try {
    const academyLinks = await resolveRegisteredAcademies(data.academyIds, cities)
    const linksTable = process.env.T_TRAINER_ACAD
    if (!linksTable) return response(503, { error: 'Associações de academias indisponíveis.' })
    const legacyAcademias = ((data.academias as string[] | undefined) ?? []).map(value => String(value).trim()).filter(Boolean)
    const allAcademyNames = [...new Set([...legacyAcademias, ...academyLinks.names])]
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: [
      ...await trainerCityChanges(trainerId, [], cities),
      { Put: { TableName: slugTable, Item: { slug: { S: slug }, trainerId: { S: trainerId } }, ConditionExpression: 'attribute_not_exists(slug)' } },
      ...cities.map(city => ({ Put: { TableName: tableName, Item: {
        city: { S: city }, trainerId: { S: trainerId }, slug: { S: slug },
        referralCode: { S: trainerReferralCode(trainerId) },
        name: { S: String(data.name).trim().replace(/\s+/g, ' ') },
        sex: { S: String(data.sex) }, whatsapp: { S: whatsapp },
        email: { S: String(data.email ?? '').trim().toLowerCase() },
        dateOfBirth: { S: String(data.dateOfBirth) }, instagram: { S: String(data.instagram) },
        cref: { S: cref }, graduacao: { S: resolveGraduacao(cref, data.graduacao) }, academias: { L: allAcademyNames.map(name => ({ S: name })) },
        academyIds: { L: academyLinks.ids.map(id => ({ S: id })) },
        active: { BOOL: true }, whatsappVerified: { BOOL: false }, status: { S: 'active' },
        createdByAdmin: { S: auth.profile!.whatsapp }, submittedAt: { N: now },
      }, ConditionExpression: 'attribute_not_exists(city) AND attribute_not_exists(trainerId)' } })),
      ...academyLinks.ids.map(academyId => ({ Put: {
        TableName: linksTable,
        Item: { trainerId: { S: trainerId }, academyId: { S: academyId } },
        ConditionExpression: 'attribute_not_exists(trainerId)',
      } })),
    ] }))
    return response(201, { registered: true, trainerId, status: 'active' })
  } catch (error) {
    if (error instanceof Error && error.message === 'INVALID_ACADEMY_ASSOCIATIONS') return response(400, { error: 'Selecione academias ativas na cidade atendida.' })
    if (error instanceof TransactionCanceledException) return response(409, { error: 'Cadastro ou endereço já existente.' })
    console.error('[imc-submit] Admin trainer registration failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível salvar o profissional.' })
  }
}

async function resolveRegisteredAcademies(raw: unknown, cities: string[]) {
  const ids = raw === undefined ? [] : raw
  if (!Array.isArray(ids) || ids.length > 20 ||
    ids.some(id => typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) ||
    new Set(ids).size !== ids.length) throw new Error('INVALID_ACADEMY_ASSOCIATIONS')
  if (!ids.length) return { ids: [] as string[], names: [] as string[] }
  const tableName = process.env.ACADEMIES_TABLE
  if (!tableName) throw new Error('ACADEMY_SERVICE_UNAVAILABLE')
  const rows = await Promise.all(ids.map((id: string) => dynamodb.send(new GetItemCommand({
    TableName: tableName,
    Key: { academyId: { S: id } },
    ConsistentRead: true,
  }))))
  if (rows.some(result => !result.Item || result.Item.active?.BOOL !== true ||
    !cities.includes(result.Item.city?.S ?? ''))) throw new Error('INVALID_ACADEMY_ASSOCIATIONS')
  return {
    ids: ids as string[],
    names: rows.map(result => `${result.Item!.name?.S ?? ''} — ${result.Item!.neighborhood?.S ?? ''}`),
  }
}

async function authenticateAdmin(event: Parameters<APIGatewayProxyHandler>[0]) {
  const admin = await authorizeAdminCustomers(event)
  if (!admin.ok) return { error: admin.error }
  const auth = await authenticateCustomer(event)
  if (auth.error) return auth
  // Audit fields in older resources accept a stable person ID if no phone exists.
  return { profile: { ...auth.profile!, whatsapp: auth.profile!.whatsapp || admin.pessoaId } }
}

async function getTrainerRows(trainerId: string) {
  const tableName = process.env.TRAINERS_TABLE
  if (!tableName) throw new Error('Trainer directory is not configured')
  const results = await Promise.all((await getCityKeys()).map(city => dynamodb.send(new GetItemCommand({
    TableName: tableName,
    Key: { city: { S: city }, trainerId: { S: trainerId } },
    ConsistentRead: true,
  }))))
  return results.flatMap(result => result.Item ? [result.Item] : [])
}

/** Revalida o papel ADMIN vinculado à pessoa autenticada; nunca confia no menu do frontend. */
async function authorizeAdminCustomers(event: Parameters<APIGatewayProxyHandler>[0]): Promise<
  { ok: true; pessoaId: string } | { ok: false; error: ReturnType<typeof response> }
> {
  const profile = await getCustomerProfile(event)
  if (profile.statusCode !== 200) return { ok: false, error: profile }
  const parsed = JSON.parse(profile.body) as {
    profile?: { identity?: { pessoaId?: string } }
  }
  const pessoaId = parsed.profile?.identity?.pessoaId
  if (!pessoaId) return { ok: false, error: response(403, { error: 'Perfil de administrador não vinculado à nova identidade.' }) }
  if (!(await hasAdminRole(pessoaId)))
    return { ok: false, error: response(403, { error: 'Acesso restrito a administradores.' }) }
  return { ok: true, pessoaId }
}

/** Administrative attestation of the saved trainer contact; never creates a login session. */
async function confirmAdminTrainerWhatsApp(event: Parameters<APIGatewayProxyHandler>[0]) {
  const admin = await authorizeAdminCustomers(event)
  if (!admin.ok) return admin.error
  const table = process.env.TRAINERS_TABLE
  if (!table) return response(503, { error: 'Cadastro indisponível.' })
  const trainerId = event.pathParameters?.trainerId?.trim() ?? ''
  const data = parseBody(event)
  const whatsapp = normalizePhone(data?.whatsapp)
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(trainerId) || !whatsapp)
    return response(400, { error: 'Informe o profissional e o WhatsApp salvo.' })
  try {
    const rows = await getTrainerRows(trainerId)
    if (!rows.length) return response(404, { error: 'Profissional não encontrado.' })
    if (rows.some(row => row.whatsapp?.S !== whatsapp || row.active?.BOOL !== true))
      return response(409, { error: 'Confira o WhatsApp salvo e se o profissional está ativo.' })
    if (rows.every(row => row.whatsappVerified?.BOOL === true))
      return response(200, { updated: true })
    const now = new Date().toISOString()
    const changes: TransactWriteItem[] = rows.map(row => ({
      Update: {
        TableName: table, Key: { city: { S: row.city!.S! }, trainerId: { S: trainerId } },
        UpdateExpression: 'SET whatsappVerified = :yes, whatsappVerifiedAt = :epoch, whatsappVerifiedByAdmin = :admin, updatedAt = :now',
        ConditionExpression: 'whatsapp = :phone AND #active = :yes' +
          (row.updatedAt?.S ? ' AND updatedAt = :previous' : ' AND attribute_not_exists(updatedAt)'),
        ExpressionAttributeNames: { '#active': 'active' },
        ExpressionAttributeValues: {
          ':yes': { BOOL: true }, ':phone': { S: whatsapp }, ':admin': { S: admin.pessoaId },
          ':epoch': { N: String(Math.floor(Date.now() / 1000)) }, ':now': { S: now },
          ...(row.updatedAt?.S ? { ':previous': { S: row.updatedAt.S } } : {}),
        },
      },
    }))
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: changes }))
    return response(200, { updated: true })
  } catch (error) {
    if (error instanceof TransactionCanceledException)
      return response(409, { error: 'Cadastro alterado. Atualize os dados e confirme novamente.' })
    console.error('[imc-submit] Admin trainer WhatsApp confirmation failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível confirmar o WhatsApp.' })
  }
}

async function reviewTrainerQualification(event: Parameters<APIGatewayProxyHandler>[0]) {
  const admin = await authorizeAdminCustomers(event)
  if (!admin.ok) return admin.error
  const trainerId = event.pathParameters?.trainerId?.trim() ?? ''
  const data = parseBody(event)
  const decision = data?.decision
  const cref = typeof data?.cref === 'string' ? data.cref.trim().toUpperCase() : ''
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(trainerId) || !validQualificationCref(cref) ||
      (decision !== 'APPROVED' && decision !== 'REJECTED' && decision !== 'PENDING_REVIEW'))
    return response(400, { error: 'Informe o CREF salvo e uma decisão válida.' })
  try {
    const table = process.env.TRAINERS_TABLE!
    const rows = await getTrainerRows(trainerId)
    if (!rows.length) return response(404, { error: 'Profissional não encontrado.' })
    if (rows.some(row => row.cref?.S !== cref || row.graduacao?.S === 'estagiario' ||
      (decision === 'APPROVED' && (row.active?.BOOL !== true || row.whatsappVerified?.BOOL !== true))))
      return response(409, { error: 'Confira o CREF, a ativação e o WhatsApp confirmado do profissional.' })
    const now = new Date().toISOString()
    const changes: TransactWriteItem[] = rows.map(row => ({
      Update: {
        TableName: table, Key: { city: { S: row.city!.S! }, trainerId: { S: trainerId } },
        UpdateExpression: 'SET crefReviewStatus = :decision, reviewedCref = :cref, crefReviewedAt = :now, crefReviewedBy = :admin, updatedAt = :now',
        ConditionExpression: 'cref = :cref AND (attribute_not_exists(graduacao) OR graduacao <> :intern)' +
          (decision === 'APPROVED' ? ' AND #active = :yes AND whatsappVerified = :yes' : '') +
          (row.updatedAt?.S ? ' AND updatedAt = :previous' : ' AND attribute_not_exists(updatedAt)'),
        ...(decision === 'APPROVED' ? { ExpressionAttributeNames: { '#active': 'active' } } : {}),
        ExpressionAttributeValues: { ':decision': { S: String(decision) }, ':cref': { S: cref }, ':now': { S: now }, ':admin': { S: admin.pessoaId }, ':intern': { S: 'estagiario' },
          ...(decision === 'APPROVED' ? { ':yes': { BOOL: true } } : {}),
          ...(row.updatedAt?.S ? { ':previous': { S: row.updatedAt.S } } : {}) },
      },
    }))
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: changes }))
    return response(200, { updated: true, qualificationStatus: decision })
  } catch (error) {
    if (error instanceof TransactionCanceledException) return response(409, { error: 'Cadastro alterado. Atualize os dados e revise novamente.' })
    return response(503, { error: 'Não foi possível registrar a análise do CREF.' })
  }
}

async function listAdminTrainers(event: Parameters<APIGatewayProxyHandler>[0]) {
  const auth = await authenticateAdmin(event)
  if ('error' in auth) return auth.error
  const tableName = process.env.TRAINERS_TABLE
  if (!tableName) return response(503, { error: 'Serviço indisponível.' })
  try {
    const results = await Promise.all((await getCityKeys()).map(city => dynamodb.send(new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: '#city = :city',
      ExpressionAttributeNames: { '#city': 'city' },
      ExpressionAttributeValues: { ':city': { S: city } },
    }))))
    const rows = results.flatMap(result => result.Items ?? [])
    const grouped = new Map<string, typeof rows>()
    for (const row of rows) {
      const trainerId = row.trainerId?.S
      if (!trainerId) continue
      const current = grouped.get(trainerId) ?? []
      current.push(row)
      grouped.set(trainerId, current)
    }
    const trainers = [...grouped.entries()].map(([trainerId, trainerRows]) => {
      const item = trainerRows[0]
      return {
        trainerId,
        referralCode: trainerReferralCode(trainerId),
        referredByTrainerId: item.referredByTrainerId?.S ?? '',
        name: item.name?.S ?? '',
        whatsapp: item.whatsapp?.S ?? '',
        email: item.email?.S ?? '',
        dateOfBirth: item.dateOfBirth?.S ?? '',
        sex: item.sex?.S ?? 'feminino',
        cref: item.cref?.S ?? '',
      graduacao: resolveGraduacao(item.cref?.S ?? '', item.graduacao?.S),
        ...trainerQualification(item), whatsappVerified: item.whatsappVerified?.BOOL === true,
        instagram: item.instagram?.S ?? '',
        slug: item.slug?.S ?? '',
        cities: [...new Set(trainerRows.map(row => row.city?.S ?? '').filter(Boolean))],
        academias: (item.academias?.L ?? []).map(value => value.S ?? '').filter(Boolean),
        academyIds: (item.academyIds?.L ?? []).map(value => value.S ?? '').filter(Boolean),
        active: item.active?.BOOL === true,
      }
    }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    return response(200, { trainers })
  } catch (error) {
    console.error('[imc-submit] Admin trainer listing failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível carregar os profissionais.' })
  }
}

async function updateAdminTrainer(event: Parameters<APIGatewayProxyHandler>[0]) {
  const auth = await authenticateAdmin(event)
  if ('error' in auth) return auth.error
  const tableName = process.env.TRAINERS_TABLE
  const slugTable = process.env.T_TRAINER_SLUG
  if (!tableName || !slugTable) return response(503, { error: 'Serviço indisponível.' })
  const trainerId = event.pathParameters?.trainerId?.trim() ?? ''
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(trainerId)) return response(400, { error: 'Profissional inválido.' })
  const data = parseBody(event)
  if (!isValidTrainerRegistration(data) || !data?.dateOfBirth || typeof data.active !== 'boolean') {
    return response(400, { error: 'Confira nome, WhatsApp, nascimento, gênero, Instagram, cidades e endereço.' })
  }
  const whatsapp = normalizePhone(data.whatsapp)
  const cref = typeof data.cref === 'string' ? data.cref.trim().toUpperCase() : ''
  const cities = data.cities as string[]
  const slug = String(data.slug).trim().toLowerCase()
  try {
    const existingRows = await getTrainerRows(trainerId)
    if (!existingRows.length) return response(404, { error: 'Profissional não encontrado.' })
    const activeCities = await getActiveCityKeys()
    if (!cities.every(city => activeCities.includes(city) || existingRows.some(row => row.city?.S === city)))
      return response(400, { error: 'Selecione cidades ativas para novos vínculos.' })
    for (const city of await getCityKeys()) {
      const page = await dynamodb.send(new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: '#city = :city',
        ExpressionAttributeNames: { '#city': 'city' },
        ExpressionAttributeValues: { ':city': { S: city } },
      }))
      if ((page.Items ?? []).some(item => item.trainerId?.S !== trainerId && (item.whatsapp?.S === whatsapp || (cref !== '' && item.cref?.S?.trim().toUpperCase() === cref)))) {
        return response(409, { error: 'Já existe outro profissional com esse WhatsApp ou CREF.' })
      }
    }
    const academyLinks = await resolveRegisteredAcademies(data.academyIds, cities)
    const linksTable = process.env.T_TRAINER_ACAD
    if (!linksTable) return response(503, { error: 'Associações de academias indisponíveis.' })
    const first = existingRows[0]
    const oldAcademyIds = (first.academyIds?.L ?? []).map(value => value.S ?? '').filter(Boolean)
    const legacyAcademias = ((data.academias as string[] | undefined) ?? []).map(value => String(value).trim()).filter(Boolean)
    const allAcademyNames = [...new Set([...legacyAcademias, ...academyLinks.names])]
    const oldCities = [...new Set(existingRows.map(row => row.city?.S ?? '').filter(Boolean))]
    const oldSlug = first.slug?.S ?? ''
    const now = new Date().toISOString()
    const sharedItem = {
      ...first,
      trainerId: { S: trainerId }, slug: { S: slug },
      referralCode: { S: trainerReferralCode(trainerId) },
      ...(first.referredByTrainerId?.S ? { referredByTrainerId: { S: first.referredByTrainerId.S } } : {}),
      name: { S: String(data.name).trim().replace(/\s+/g, ' ') },
      sex: { S: String(data.sex) }, whatsapp: { S: whatsapp },
      email: { S: String(data.email ?? '').trim().toLowerCase() },
      dateOfBirth: { S: String(data.dateOfBirth) }, instagram: { S: String(data.instagram).trim() },
      cref: { S: cref }, graduacao: { S: resolveGraduacao(cref, data.graduacao ?? first.graduacao?.S) }, academias: { L: allAcademyNames.map(name => ({ S: name })) },
      academyIds: { L: academyLinks.ids.map(id => ({ S: id })) },
      active: { BOOL: data.active as boolean }, status: { S: data.active ? 'active' : 'inactive' },
      whatsappVerified: { BOOL: existingRows.every(row => row.whatsapp?.S === whatsapp && row.whatsappVerified?.BOOL === true) },
      ...(first.createdByAdmin?.S ? { createdByAdmin: { S: first.createdByAdmin.S } } : {}),
      ...(first.submittedAt?.N ? { submittedAt: { N: first.submittedAt.N } } : {}),
      updatedAt: { S: now }, updatedByAdmin: { S: auth.profile!.whatsapp },
    }
    if (!sharedItem.whatsappVerified.BOOL) {
      for (const field of ['whatsappVerifiedAt', 'whatsappVerifiedByAdmin']) delete (sharedItem as Record<string, AttributeValue>)[field]
    }
    if ((first.cref?.S ?? '') !== cref || first.whatsapp?.S !== whatsapp || (first.name?.S ?? '') !== sharedItem.name.S) {
      for (const field of ['crefReviewStatus', 'reviewedCref', 'crefReviewedAt', 'crefReviewedBy']) delete (sharedItem as Record<string, AttributeValue>)[field]
    }
    const retained = cities.filter(city => oldCities.includes(city))
    const added = cities.filter(city => !oldCities.includes(city))
    const removed = oldCities.filter(city => !cities.includes(city))
    const versionCheck = (city: string) => {
      const version = existingRows.find(row => row.city?.S === city)?.updatedAt?.S
      return version ? { ConditionExpression: 'updatedAt = :previous', ExpressionAttributeValues: { ':previous': { S: version } } } : { ConditionExpression: 'attribute_exists(trainerId) AND attribute_not_exists(updatedAt)' }
    }
    const transaction: any[] = [
      ...await trainerCityChanges(trainerId, oldCities, cities),
      ...retained.map(city => ({ Put: { TableName: tableName, Item: { ...sharedItem, city: { S: city } }, ...versionCheck(city) } })),
      ...added.map(city => ({ Put: { TableName: tableName, Item: { ...sharedItem, city: { S: city } }, ConditionExpression: 'attribute_not_exists(city) AND attribute_not_exists(trainerId)' } })),
      ...removed.map(city => ({ Delete: { TableName: tableName, Key: { city: { S: city }, trainerId: { S: trainerId } }, ...versionCheck(city) } })),
    ]
    if (first.pessoa_id?.S && first.user_id?.S && process.env.FITPESO_PERSONAL_V2_TABLE) {
      const linked = (await dynamodb.send(new GetItemCommand({ TableName: process.env.FITPESO_PERSONAL_V2_TABLE, Key: { personal_id: { S: trainerId } }, ConsistentRead: true }))).Item
      if (linked?.user_id?.S === first.user_id.S) transaction.push({ Update: { TableName: process.env.FITPESO_PERSONAL_V2_TABLE, Key: { personal_id: { S: trainerId } }, UpdateExpression: 'SET graduacao = :g, cidade = :city', ConditionExpression: 'user_id = :u', ExpressionAttributeValues: { ':g': sharedItem.graduacao, ':city': { S: cities[0] }, ':u': first.user_id } } })
    }
    for (const academyId of academyLinks.ids.filter(id => !oldAcademyIds.includes(id))) {
      transaction.push({ Put: { TableName: linksTable,
        Item: { trainerId: { S: trainerId }, academyId: { S: academyId } },
        ConditionExpression: 'attribute_not_exists(trainerId)' } })
    }
    for (const academyId of oldAcademyIds.filter(id => !academyLinks.ids.includes(id))) {
      transaction.push({ Delete: { TableName: linksTable,
        Key: { trainerId: { S: trainerId }, academyId: { S: academyId } } } })
    }
    if (slug !== oldSlug) {
      transaction.push({ Put: { TableName: slugTable, Item: { slug: { S: slug }, trainerId: { S: trainerId } }, ConditionExpression: 'attribute_not_exists(slug) OR trainerId = :id', ExpressionAttributeValues: { ':id': { S: trainerId } } } })
      if (oldSlug) transaction.push({ Put: { TableName: slugTable, Item: { slug: { S: oldSlug }, trainerId: { S: trainerId } }, ConditionExpression: 'attribute_not_exists(slug) OR trainerId = :id', ExpressionAttributeValues: { ':id': { S: trainerId } } } })
    }
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: transaction }))
    return response(200, { updated: true, trainerId })
  } catch (error) {
    if (error instanceof Error && error.message === 'INVALID_ACADEMY_ASSOCIATIONS') return response(400, { error: 'Selecione academias ativas nas cidades atendidas.' })
    if (error instanceof TransactionCanceledException) return response(409, { error: 'Os dados foram alterados ou o endereço do perfil já está em uso.' })
    console.error('[imc-submit] Admin trainer update failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível salvar o profissional.' })
  }
}

function trainerVerificationSecretMatches(event: Parameters<APIGatewayProxyHandler>[0]) {
  const expected = process.env.TRAINER_WHATSAPP_VERIFY_SECRET
  const supplied = Object.entries(event.headers ?? {}).find(([name]) => name.toLowerCase() === 'x-fitpeso-verification-secret')?.[1]
  if (!expected || !supplied) return false
  const expectedBuffer = Buffer.from(expected)
  const suppliedBuffer = Buffer.from(supplied)
  return expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer)
}

async function releaseStaleRequestLock(locksTable: string, requestsTable: string, whatsapp: string, now: number) {
  const lock = await dynamodb.send(new GetItemCommand({
    TableName: locksTable, Key: { clientPhone: { S: whatsapp } }, ConsistentRead: true,
  }))
  const lockedId = lock.Item?.requestId?.S
  if (!lockedId || Number(lock.Item?.validUntil?.N ?? 0) <= now) return
  const locked = await dynamodb.send(new GetItemCommand({
    TableName: requestsTable, Key: { requestId: { S: lockedId } }, ConsistentRead: true,
  }))
  const item = locked.Item
  const stale = !item || item.clientPhone?.S !== whatsapp ||
    item.lifecycle?.S === 'INACTIVE' || item.status?.S === 'INACTIVE' ||
    item.lifecycle?.S === 'CLOSED' || item.lifecycle?.S === 'ACCEPTED' ||
    Number(item.validUntil?.N ?? 0) <= now
  if (!stale) return
  try {
    await dynamodb.send(new DeleteItemCommand({
      TableName: locksTable, Key: { clientPhone: { S: whatsapp } },
      ConditionExpression: 'requestId = :id AND validUntil = :until',
      ExpressionAttributeValues: {
        ':id': { S: lockedId }, ':until': { N: lock.Item!.validUntil!.N! },
      },
    }))
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error
  }
}

async function verifyFitpesoRequest(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code.trim() : ''
  const whatsapp = normalizePhone(data?.whatsapp)
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !whatsapp) return response(200, { verified: false })
  const codesTable = process.env.IMC_REQUESTS_TABLE
  const requestsTable = process.env.T_REQ
  const locksTable = process.env.T_LOCK
  if (!codesTable || !requestsTable || !locksTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  const codeHash = hashCode(code)
  try {
    const codeResult = await dynamodb.send(new GetItemCommand({
      TableName: codesTable,
      Key: { codeHash: { S: codeHash } },
      ConsistentRead: true,
    }))
    const codeItem = codeResult.Item
    if (codeItem?.flow?.S !== 'fitpeso-request-whatsapp' || codeItem.whatsapp?.S !== whatsapp) return response(200, { verified: false })
    const requestId = codeItem.requestId?.S
    const verificationExpiresAt = Number(codeItem.expiresAt?.N ?? 0)
    if (!requestId) return response(200, { verified: false })

    const requestResult = await dynamodb.send(new GetItemCommand({
      TableName: requestsTable,
      Key: { requestId: { S: requestId } },
      ConsistentRead: true,
    }))
    const request = requestResult.Item
    if (request?.clientPhone?.S !== whatsapp) return response(200, { verified: false })
    if (request.status?.S === 'VALIDATED' || request.status?.S === 'PROCESSED') {
      return response(200, { verified: true, requestId, validUntil: Number(request.validUntil?.N ?? 0) })
    }
    if (request.status?.S !== 'PENDING_VERIFICATION' || verificationExpiresAt <= now) return response(200, { verified: false })

    await releaseStaleRequestLock(locksTable, requestsTable, whatsapp, now)
    const validUntil = now + 7 * 24 * 60 * 60
    const nowIso = new Date(now * 1000).toISOString()
    await dynamodb.send(new TransactWriteItemsCommand({
      TransactItems: [
        {
          Update: {
            TableName: codesTable,
            Key: { codeHash: { S: codeHash } },
            UpdateExpression: 'SET consumedAt = :now',
            ConditionExpression: '#flow = :flow AND whatsapp = :whatsapp AND expiresAt > :now AND attribute_not_exists(consumedAt)',
            ExpressionAttributeNames: { '#flow': 'flow' },
            ExpressionAttributeValues: {
              ':flow': { S: 'fitpeso-request-whatsapp' },
              ':whatsapp': { S: whatsapp },
              ':now': { N: String(now) },
            },
          },
        },
        {
          Update: {
            TableName: requestsTable,
            Key: { requestId: { S: requestId } },
            UpdateExpression: 'SET #status = :validated, validUntil = :validUntil, expiresAt = :validUntil, verifiedAt = :nowIso, updatedAt = :nowIso',
            ConditionExpression: '#status = :pending AND verificationExpiresAt > :now AND clientPhone = :whatsapp',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':validated': { S: 'VALIDATED' },
              ':pending': { S: 'PENDING_VERIFICATION' },
              ':validUntil': { N: String(validUntil) },
              ':now': { N: String(now) },
              ':nowIso': { S: nowIso },
              ':whatsapp': { S: whatsapp },
            },
          },
        },
        {
          Put: {
            TableName: locksTable,
            Item: {
              clientPhone: { S: whatsapp },
              requestId: { S: requestId },
              validUntil: { N: String(validUntil) },
              expiresAt: { N: String(validUntil) },
            },
            ConditionExpression: 'attribute_not_exists(clientPhone) OR validUntil <= :now',
            ExpressionAttributeValues: { ':now': { N: String(now) } },
          },
        },
      ],
    }))
    return response(200, { verified: true, requestId, validUntil })
  } catch (error) {
    if (error instanceof TransactionCanceledException && error.CancellationReasons?.some(reason => reason.Code === 'ConditionalCheckFailed')) {
      const codeResult = await dynamodb.send(new GetItemCommand({
        TableName: codesTable,
        Key: { codeHash: { S: codeHash } },
        ConsistentRead: true,
      }))
      const requestId = codeResult.Item?.requestId?.S
      const lockResult = await dynamodb.send(new GetItemCommand({
        TableName: locksTable,
        Key: { clientPhone: { S: whatsapp } },
        ConsistentRead: true,
      }))
      if (Number(lockResult.Item?.validUntil?.N ?? 0) > now && lockResult.Item?.requestId?.S !== requestId) {
        return response(409, { verified: false, alreadyValidRequest: true })
      }
      return response(200, { verified: false })
    }
    console.error('[imc-submit] Fitpeso request verification failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(503, { error: 'Não foi possível confirmar a solicitação agora.' })
  }
}

function deserializeFitpesoRequest(item: Record<string, any>) {
  return {
    requestId: item.requestId?.S ?? '',
    clientName: item.clientName?.S ?? '',
    clientPhone: item.clientPhone?.S ?? '',
    ...(item.email?.S ? { email: item.email.S } : {}),
    ...(item.age?.N ? { age: Number(item.age.N) } : {}),
    ...(item.clientGender?.S ? { clientGender: item.clientGender.S } : {}),
    city: item.city?.S ?? '',
    ...(item.objective?.S ? { objective: item.objective.S } : {}),
    trainerGenderPreference: item.trainerGenderPreference?.S ?? 'indiferente',
    ...(item.desiredDuration?.S ? { desiredDuration: item.desiredDuration.S } : {}),
    singleLesson: item.singleLesson?.BOOL ?? false,
    ...(item.singleLesson?.BOOL ? { singleLessonCount: Number(item.singleLessonCount?.N ?? '1') } : {}),
    ...(item.preferredStartDate?.S ? { preferredStartDate: item.preferredStartDate.S } : {}),
    withCompanion: item.withCompanion?.BOOL ?? false,
    attendsGym: item.attendsGym?.BOOL ?? false,
    ...(item.gymName?.S ? { gymName: item.gymName.S } : {}),
    ...(item.sessionsPerWeek?.N ? { sessionsPerWeek: Number(item.sessionsPerWeek.N) } : {}),
    trainingDays: item.trainingDays?.L?.map((entry: { S?: string }) => entry.S ?? '') ?? [],
    trainingShifts: item.trainingShifts?.L?.map((entry: { S?: string }) => entry.S ?? '') ?? [],
    ...(item.trainingStartTime?.S ? { trainingStartTime: item.trainingStartTime.S } : {}),
    ...(item.trainingEndTime?.S ? { trainingEndTime: item.trainingEndTime.S } : {}),
    createdAt: item.createdAt?.S ?? '',
    selectedTrainerIds: item.selectedTrainerIds?.SS ?? [],
    validUntil: Number(item.validUntil?.N ?? 0),
    ...(item.acceptedAt?.S ? { acceptedAt: item.acceptedAt.S } : {}),
  }
}

function createTrainerRequestToken(requestId: string, trainerId: string, expiresAt: number) {
  const secret = process.env.TRAINER_WHATSAPP_VERIFY_SECRET
  if (!secret) throw new Error('Trainer request access signing is not configured')
  const payload = Buffer.from(JSON.stringify({ v: 1, rid: requestId, tid: trainerId, exp: expiresAt })).toString('base64url')
  const signature = createHmac('sha256', secret).update(`fitpeso-trainer-request.v1.${payload}`).digest('base64url')
  return `${payload}.${signature}`
}

// Endpoint de leitura exclusivo da Beta. Reutiliza a credencial já usada nas validações WhatsApp.
async function listTrainersForBeta(event: Parameters<APIGatewayProxyHandler>[0]) {
  if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Integração Beta não configurada.' })
  if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
  const city = event.queryStringParameters?.cidade?.trim() || event.queryStringParameters?.city?.trim() || ''
  try {
    const supportedCities = await getActiveCityKeys()
    if (city && !supportedCities.includes(city)) return response(400, { error: 'Cidade inválida.' })
    const results = await Promise.all((city ? [city] : supportedCities).map(value => getActiveTrainersForCity(value)))
    const unique = [...new Map(results.flat().map(trainer => [trainer.trainerId, trainer])).values()]
    const personais = unique.map(trainer => ({
      id: trainer.trainerId, nome: trainer.name, cidades: results.flat().filter(item => item.trainerId === trainer.trainerId).map(item => item.city),
      cref: trainer.cref, instagram: trainer.instagram ?? '', academias: trainer.academias,
      genero: trainer.sex, ativo: true,
    })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    return response(200, { total: personais.length, personais })
  } catch (error) {
    console.error('[imc-submit] Beta trainer listing failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Consulta de profissionais indisponível.' })
  }
}

async function getActiveTrainersForCity(city: string, includePersonData = true) {
  const tableName = process.env.TRAINERS_TABLE
  if (!tableName) throw new Error('Trainer directory is not configured')
  const items: Record<string, any>[] = []
  let exclusiveStartKey: Record<string, any> | undefined
  do {
    const result = await dynamodb.send(new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: '#city = :city',
      FilterExpression: '#active = :active',
      ProjectionExpression: '#city, #trainerId, #name, #whatsapp, #active, #slug, #instagram, #sex, #cref, #academias, #academyIds, #googlePhotoUrl, #pessoa_id, whatsappVerified, graduacao, crefReviewStatus, reviewedCref',
      ExpressionAttributeNames: {
        '#city': 'city',
        '#trainerId': 'trainerId',
        '#name': 'name',
        '#whatsapp': 'whatsapp',
        '#active': 'active',
        '#slug': 'slug',
        '#instagram': 'instagram',
        '#sex': 'sex',
        '#cref': 'cref',
        '#academias': 'academias',
        '#academyIds': 'academyIds',
        '#googlePhotoUrl': 'googlePhotoUrl',
        '#pessoa_id': 'pessoa_id',
      },
      ExpressionAttributeValues: { ':city': { S: city }, ':active': { BOOL: true } },
      ExclusiveStartKey: exclusiveStartKey,
    }))
    items.push(...(result.Items ?? []))
    exclusiveStartKey = result.LastEvaluatedKey
  } while (exclusiveStartKey)
  // Consultas públicas também usam os dados compartilhados da pessoa.
  // BatchGet evita uma consulta individual por profissional.
  const people = new Map<string, { name: string; photo: string }>()
  const personTable = process.env.FITPESO_PESSOA_TABLE
  const ids = [...new Set(items.map(item => item.pessoa_id?.S as string | undefined).filter(
    (id): id is string => Boolean(id),
  ))]
  if (includePersonData && personTable && ids.length) {
    for (let offset = 0; offset < ids.length; offset += 100) {
      let pending: Record<string, import('@aws-sdk/client-dynamodb').AttributeValue>[] =
        ids.slice(offset, offset + 100).map(id => ({ pessoa_id: { S: id } }))
      for (let attempt = 0; pending.length && attempt < 3; attempt += 1) {
        try {
          const page = await dynamodb.send(new BatchGetItemCommand({
            RequestItems: { [personTable]: { Keys: pending } },
          }))
          for (const record of page.Responses?.[personTable] ?? []) {
            const personId = record.pessoa_id?.S
            if (personId) people.set(personId, {
              name: record.nome?.S?.trim() ?? '',
              photo: personPhotoReference(record) || googleProfilePhotoUrl(record.googlePhotoUrl?.S),
            })
          }
          pending = page.UnprocessedKeys?.[personTable]?.Keys ?? []
        } catch {
          // Não desabilitar a listagem pública caso a leitura complementar falhe.
          break
        }
      }
    }
  }
  return items.flatMap(item => {
    if (!canHireTrainer(item)) return []
    const trainerId = item.trainerId?.S ?? ''
    const shared = people.get(item.pessoa_id?.S ?? '')
    const name = shared?.name || item.name?.S?.trim() || ''
    const whatsapp = normalizePhone(item.whatsapp?.S)
    const slug = item.slug?.S?.trim().toLowerCase() ?? ''
    if (!trainerId || !name || !whatsapp || !/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug)) return []
    const instagram = typeof item.instagram?.S === 'string' ? item.instagram.S.trim() : ''
    const sex = item.sex?.S === 'masculino' || item.sex?.S === 'feminino' ? item.sex.S : ''
    return [{ trainerId, city: item.city?.S ?? '', name, whatsapp, slug, sex, googlePhotoUrl: shared?.photo || googleProfilePhotoUrl(item.googlePhotoUrl?.S), ...(instagram ? { instagram } : {}), cref: item.cref?.S ?? '', academias: item.academias?.L?.map((x: { S?: string }) => x.S ?? '').filter(Boolean) ?? [], academyIds: item.academyIds?.L?.map((x: { S?: string }) => x.S ?? '').filter(Boolean) ?? [] }]
  })
}

/** Add Google profile photos to the public trainer directory when the linked account has one. */
async function trainerGooglePhotos(trainers: { trainerId: string; whatsapp: string }[]) {
  const table = process.env.FITPESO_CUSTOMERS_TABLE
  const result = new Map<string, string>()
  if (!table || !trainers.length) return result
  const byPhone = new Map(trainers.map(trainer => [trainer.whatsapp, trainer.trainerId]))
  const phones = [...byPhone.keys()].filter(Boolean)
  try {
    for (let index = 0; index < phones.length; index += 100) {
      let requestItems: Record<string, any> = {
        [table]: {
          Keys: phones.slice(index, index + 100).map(whatsapp => ({ whatsapp: { S: whatsapp } })),
          ProjectionExpression: 'whatsapp, googlePhotoUrl',
        },
      }
      for (let retry = 0; retry < 3 && Object.keys(requestItems).length; retry++) {
        const page = await dynamodb.send(new BatchGetItemCommand({ RequestItems: requestItems }))
        for (const item of page.Responses?.[table] ?? []) {
          const trainerId = byPhone.get(item.whatsapp?.S ?? '')
          const photo = googleProfilePhotoUrl(item.googlePhotoUrl?.S)
          if (trainerId && photo) result.set(trainerId, photo)
        }
        requestItems = page.UnprocessedKeys ?? {}
      }
    }
  } catch (error) {
    console.warn('[imc-submit] Public trainer photos unavailable', { errorClass: error instanceof Error ? error.name : typeof error })
  }
  return result
}

async function listEligibleTrainers(event: Parameters<APIGatewayProxyHandler>[0]) {
  const city = event.queryStringParameters?.city?.trim() ?? ''
  const preference = event.queryStringParameters?.gender?.trim() ?? 'indiferente'
  if (!city ||
      !['indiferente', 'feminino', 'masculino'].includes(preference)) {
    return response(400, { error: 'Selecione uma cidade e uma preferência válida.' })
  }
  try {
    if (!(await getActiveCityKeys()).includes(city)) return response(400, { error: 'Cidade inválida ou inativa.' })
    const trainers = await getActiveTrainersForCity(city)
    const photos = await trainerGooglePhotos(trainers)
    const eligible = trainers
      .filter(trainer => preference === 'indiferente' || trainer.sex === preference)
      .map(trainer => ({
        trainerId: trainer.trainerId,
        name: trainer.name,
        slug: trainer.slug,
        ...((trainer.googlePhotoUrl || photos.get(trainer.trainerId)) ? { googlePhotoUrl: trainer.googlePhotoUrl || photos.get(trainer.trainerId) } : {}),
        sex: trainer.sex,
        ...(trainer.instagram ? { instagram: trainer.instagram } : {}),
        cref: trainer.cref,
        academias: trainer.academias,
        academyIds: trainer.academyIds,
      }))
      .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
    return response(200, { trainers: eligible, count: eligible.length })
  } catch (error) {
    console.error('[imc-submit] Eligible trainer lookup failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível consultar os profissionais agora.' })
  }
}

async function listValidFitpesoRequests(event: Parameters<APIGatewayProxyHandler>[0]) {
  const tableName = process.env.T_REQ
  if (!tableName) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  const cursor = event.queryStringParameters?.cursor
  let exclusiveStartKey: Record<string, any> | undefined
  if (cursor) {
    try {
      exclusiveStartKey = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    } catch {
      return response(400, { error: 'Cursor inválido.' })
    }
  }
  try {
    const result = await dynamodb.send(new QueryCommand({
      TableName: tableName,
      IndexName: 'RequestsByStatus',
      KeyConditionExpression: '#status = :validated AND validUntil > :now',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':validated': { S: 'VALIDATED' }, ':now': { N: String(now) } },
      ExclusiveStartKey: exclusiveStartKey,
      Limit: 100,
    }))
    const nextCursor = result.LastEvaluatedKey ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64url') : undefined
    const trainerCache = new Map<string, ReturnType<typeof getActiveTrainersForCity>>()
    const requests = await Promise.all((result.Items ?? []).map(async item => {
      const request = deserializeFitpesoRequest(item)
      if (item.lifecycle?.S !== 'OPEN') return null
      if (!trainerCache.has(request.city)) trainerCache.set(request.city, getActiveTrainersForCity(request.city))
      const trainers = await trainerCache.get(request.city)!
      const selectedTrainerIds = item.selectedTrainerIds?.SS as string[] | undefined
      const eligibleTrainers = request.trainerGenderPreference === 'indiferente'
        ? trainers
        : trainers.filter(trainer => trainer.sex === request.trainerGenderPreference)
      const selectedTrainers = selectedTrainerIds?.length
        ? eligibleTrainers.filter(trainer => selectedTrainerIds.includes(trainer.trainerId))
        : []
      const validUntil = request.validUntil
      return {
        ...request,
        eligibleTrainers: selectedTrainers.map(trainer => ({
          ...trainer,
          sex: undefined,
          requestUrl: `https://fitpeso.com.br/personal/${encodeURIComponent(trainer.slug)}?token=${encodeURIComponent(createTrainerRequestToken(request.requestId, trainer.trainerId, validUntil))}`,
        })),
      }
    }))
    return response(200, { requests: requests.filter(request => request !== null), ...(nextCursor ? { nextCursor } : {}) })
  } catch (error) {
    console.error('[imc-submit] Valid Fitpeso request lookup failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(503, { error: 'Não foi possível consultar as solicitações agora.' })
  }
}

async function getTrainerRequest(event: Parameters<APIGatewayProxyHandler>[0]) {
  const token = event.queryStringParameters?.token ?? ''
  const invalid = () => response(404, { error: 'Solicitação não encontrada ou acesso indisponível.' })
  if (token.length > 2048) return invalid()
  const [payloadPart, signaturePart, extra] = token.split('.')
  if (!payloadPart || !signaturePart || extra !== undefined) return invalid()
  const secret = process.env.TRAINER_WHATSAPP_VERIFY_SECRET
  if (!secret) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const expectedSignature = createHmac('sha256', secret).update(`fitpeso-trainer-request.v1.${payloadPart}`).digest()
  let suppliedSignature: Buffer
  try { suppliedSignature = Buffer.from(signaturePart, 'base64url') } catch { return invalid() }
  if (suppliedSignature.length !== expectedSignature.length || !timingSafeEqual(suppliedSignature, expectedSignature)) return invalid()

  let claims: { v?: unknown; rid?: unknown; tid?: unknown; exp?: unknown }
  try { claims = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) } catch { return invalid() }
  if (claims.v !== 1 || typeof claims.rid !== 'string' || !/^[0-9a-f-]{36}$/i.test(claims.rid) ||
      typeof claims.tid !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(claims.tid) ||
      !Number.isSafeInteger(claims.exp) || Number(claims.exp) <= 0) return invalid()
  const now = Math.floor(Date.now() / 1000)
  if (Number(claims.exp) <= now) return response(410, { expired: true })

  const requestsTable = process.env.T_REQ
  const trainersTable = process.env.TRAINERS_TABLE
  if (!requestsTable || !trainersTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  try {
    const requestResult = await dynamodb.send(new GetItemCommand({
      TableName: requestsTable,
      Key: { requestId: { S: claims.rid } },
      ConsistentRead: true,
    }))
    const item = requestResult.Item
    const validUntil = Number(item?.validUntil?.N ?? 0)
    if (item && validUntil <= now) return response(410, { expired: true })
    if (!item || validUntil !== Number(claims.exp) || !['VALIDATED', 'PROCESSED'].includes(item.status?.S ?? '') || item.lifecycle?.S !== 'OPEN' ||
        (item.selectedTrainerIds?.SS && !item.selectedTrainerIds.SS.includes(claims.tid))) return invalid()

    const trainerResult = await dynamodb.send(new GetItemCommand({
      TableName: trainersTable,
      Key: { city: { S: item.city?.S ?? '' }, trainerId: { S: claims.tid } },
      ProjectionExpression: '#trainerId, #active, whatsappVerified, cref, graduacao, crefReviewStatus, reviewedCref',
      ExpressionAttributeNames: { '#trainerId': 'trainerId', '#active': 'active' },
      ConsistentRead: true,
    }))
    if (!canHireTrainer(trainerResult.Item) || trainerResult.Item?.trainerId?.S !== claims.tid) return invalid()

    const fullName = item.clientName?.S?.trim() ?? ''
    if (!fullName) return invalid()
    const proposalsTable = process.env.T_PROP
    const existingProposal = proposalsTable ? await dynamodb.send(new GetItemCommand({
      TableName: proposalsTable,
      Key: { requestId: { S: claims.rid }, trainerId: { S: claims.tid } },
      ConsistentRead: true,
    })) : undefined
    return response(200, { request: {
      clientName: fullName.split(/\s+/)[0],
      ...(item.age?.N ? { age: Number(item.age.N) } : {}),
      ...(item.clientGender?.S ? { clientGender: item.clientGender.S } : {}),
      city: item.city?.S ?? '',
      ...(item.objective?.S ? { objective: item.objective.S } : {}),
      ...(item.desiredDuration?.S ? { desiredDuration: item.desiredDuration.S } : {}),
      singleLesson: item.singleLesson?.BOOL ?? false,
      ...(item.singleLesson?.BOOL ? { singleLessonCount: Number(item.singleLessonCount?.N ?? '1') } : {}),
      ...(item.preferredStartDate?.S ? { preferredStartDate: item.preferredStartDate.S } : {}),
    withCompanion: item.withCompanion?.BOOL ?? false,
    attendsGym: item.attendsGym?.BOOL ?? false,
      ...(item.gymName?.S ? { gymName: item.gymName.S } : {}),
      ...(item.sessionsPerWeek?.N ? { sessionsPerWeek: Number(item.sessionsPerWeek.N) } : {}),
      trainingDays: item.trainingDays?.L?.map((entry: { S?: string }) => entry.S ?? '') ?? [],
      trainingShifts: item.trainingShifts?.L?.map((entry: { S?: string }) => entry.S ?? '') ?? [],
    ...(item.trainingStartTime?.S ? { trainingStartTime: item.trainingStartTime.S } : {}),
    ...(item.trainingEndTime?.S ? { trainingEndTime: item.trainingEndTime.S } : {}),
      validUntil,
      proposalAlreadySent: Boolean(existingProposal?.Item),
    }, token })
  } catch (error) {
    console.error('[imc-submit] Trainer request view failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(503, { error: 'Não foi possível carregar esta solicitação agora.' })
  }
}

async function markFitpesoRequestProcessed(requestId: string) {
  const tableName = process.env.T_REQ
  if (!tableName || !/^[0-9a-f-]{36}$/i.test(requestId)) return response(400, { processed: false })
  const now = Math.floor(Date.now() / 1000)
  const nowIso = new Date(now * 1000).toISOString()
  try {
    await dynamodb.send(new UpdateItemCommand({
      TableName: tableName,
      Key: { requestId: { S: requestId } },
      UpdateExpression: 'SET #status = :processed, processedAt = :nowIso, updatedAt = :nowIso',
      ConditionExpression: '#status = :validated AND validUntil > :now',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: {
        ':processed': { S: 'PROCESSED' },
        ':validated': { S: 'VALIDATED' },
        ':now': { N: String(now) },
        ':nowIso': { S: nowIso },
      },
    }))
    return response(200, { processed: true })
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) {
      const existing = await dynamodb.send(new GetItemCommand({ TableName: tableName, Key: { requestId: { S: requestId } }, ConsistentRead: true }))
      if (existing.Item?.status?.S === 'PROCESSED') return response(200, { processed: true, alreadyProcessed: true })
      return response(409, { processed: false, error: 'A solicitação não está mais válida para processamento.' })
    }
    console.error('[imc-submit] Fitpeso request processing update failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(503, { processed: false, error: 'Não foi possível atualizar a solicitação agora.' })
  }
}

async function verifyTrainerWhatsApp(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code.trim() : ''
  const whatsapp = normalizePhone(data?.whatsapp)
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !whatsapp) return response(200, { verified: false })

  const codesTable = process.env.IMC_REQUESTS_TABLE
  const trainersTable = process.env.TRAINERS_TABLE
  if (!codesTable || !trainersTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  try {
    const codeResult = await dynamodb.send(new GetItemCommand({
      TableName: codesTable,
      Key: { codeHash: { S: hashCode(code) } },
      ConsistentRead: true,
    }))
    const item = codeResult.Item
    if (item?.flow?.S === 'fitpeso-progressive-phone' && ['trainer', 'person'].includes(item.signupRole?.S ?? '')) return verifyProgressivePhone(data)
    if (item?.flow?.S === 'trainer-whatsapp') return response(403, { error: 'Entre na FitPeso com Google ou e-mail.' })
    if (item?.flow?.S !== 'trainer-whatsapp' || item.whatsapp?.S !== whatsapp) return response(200, { verified: false })
    const slug = item.slug?.S ?? ''
    const trainerId = item.trainerId?.S
    const cities = item.cities?.SS ?? []
    if (!trainerId || cities.length < 1 || cities.length > 2) return response(200, { verified: false })
    const trainerRecord = await dynamodb.send(new GetItemCommand({
      TableName: trainersTable,
      Key: { city: { S: cities[0] }, trainerId: { S: trainerId } },
      ProjectionExpression: '#name, whatsapp, pessoa_id, identitySource',
      ExpressionAttributeNames: { '#name': 'name' },
      ConsistentRead: true,
    }))
    const confirmedName = trainerRecord.Item?.whatsapp?.S === whatsapp ? trainerRecord.Item.name?.S ?? '' : ''
    if (item.consumedAt?.N) return response(200, { verified: true, slug, whatsapp, name: confirmedName })
    if (!item.expiresAt?.N || Number(item.expiresAt.N) <= now) return response(200, { verified: false })
    const signupAcademias: string[] = item.signupAcademias?.S ? JSON.parse(item.signupAcademias.S) : []
    const newAcademies = parseSignupAcademies(item.newAcademies?.S ? JSON.parse(item.newAcademies.S) : undefined, cities, signupAcademias)
    if (!newAcademies) return response(400, { verified: false, error: 'Confira as academias informadas.' })
    const activeCities = await getActiveCityKeys()
    if (!cities.every(city => activeCities.includes(city)))
      return response(400, { verified: false, error: 'Uma cidade do cadastro foi inativada. Atualize o cadastro.' })
    const academyPlan = await planSignupAcademies(newAcademies, whatsapp)
    const registered = await resolveRegisteredAcademies(item.signupAcademyIds?.SS, cities)
    const academyIds = [...new Set([...registered.ids, ...academyPlan.ids])]
    const linksTable = process.env.T_TRAINER_ACAD
    if (academyIds.length && !linksTable) throw new Error('ACADEMY_SERVICE_UNAVAILABLE')

    await dynamodb.send(new TransactWriteItemsCommand({
      TransactItems: [
        ...academyPlan.writes,
        ...(item.signupBrowserTokenHash?.S && /^[a-f0-9]{64}$/.test(item.signupBrowserTokenHash.S) ? [{ Put: {
          TableName: codesTable,
          Item: { codeHash: { S: item.signupBrowserTokenHash.S }, flow: { S: 'fitpeso-trainer-login-session' },
            identityProof: { S: 'WHATSAPP' }, whatsapp: { S: whatsapp }, trainerId: { S: trainerId },
            city: { S: cities[0] }, expiresAt: { N: String(now + 12 * 60 * 60) } },
          ConditionExpression: 'attribute_not_exists(codeHash)',
        } }] : []),
        ...academyIds.map(academyId => ({
          Put: {
            TableName: linksTable!,
            Item: { trainerId: { S: trainerId }, academyId: { S: academyId } },
            ConditionExpression: 'attribute_not_exists(trainerId) AND attribute_not_exists(academyId)',
          },
        })),
        {
          Update: {
            TableName: codesTable,
            Key: { codeHash: { S: hashCode(code) } },
            UpdateExpression: 'SET consumedAt = :now',
            ConditionExpression: '#flow = :flow AND whatsapp = :whatsapp AND expiresAt > :now AND attribute_not_exists(consumedAt)',
            ExpressionAttributeNames: { '#flow': 'flow' },
            ExpressionAttributeValues: {
              ':flow': { S: 'trainer-whatsapp' },
              ':whatsapp': { S: whatsapp },
              ':now': { N: String(now) },
            },
          },
        },
        ...cities.map(city => ({
          Update: {
            TableName: trainersTable,
            Key: { city: { S: city }, trainerId: { S: trainerId } },
            UpdateExpression: 'SET active = :active, #status = :status, whatsappVerified = :verified, whatsappVerifiedAt = :now' + (academyIds.length ? ', academias = :academias, academyIds = :academyIds' : ''),
            ConditionExpression: 'whatsapp = :whatsapp AND active = :inactive AND #status IN (:legacyPending, :pendingVerification)',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':active': { BOOL: true },
              ':inactive': { BOOL: false },
              ':status': { S: 'active' },
              ':legacyPending': { S: 'pending' },
              ':pendingVerification': { S: 'pending_verification' },
              ...(academyIds.length ? { ':academias': { L: signupAcademias.map(name => ({ S: name })) }, ':academyIds': { L: academyIds.map(id => ({ S: id })) } } : {}),
              ':verified': { BOOL: true },
              ':whatsapp': { S: whatsapp },
              ':now': { N: String(now) },
            },
          },
        })),
      ],
    }))
    if (trainerRecord.Item?.pessoa_id?.S && trainerRecord.Item.identitySource?.S === 'GOOGLE') {
      try {
        await activateGoogleTrainerIdentity({
          pessoaId: trainerRecord.Item.pessoa_id.S,
          trainerId, cities, whatsapp,
        })
      } catch (error) {
        console.warn('[imc-submit] Google trainer identity linkage pending', {
          errorClass: error instanceof Error ? error.name : typeof error,
        })
      }
    }
    return response(200, { verified: true, slug, whatsapp, name: confirmedName })
  } catch (error) {
    if (error instanceof TransactionCanceledException && error.CancellationReasons?.some(reason => reason.Code === 'ConditionalCheckFailed')) {
      return response(200, { verified: false })
    }
    console.error('[imc-submit] Trainer WhatsApp verification failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(503, { error: 'Não foi possível confirmar o WhatsApp agora.' })
  }
}

/** The WhatsApp code alone never grants a browser session. */
async function getTrainerSignupStatus(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code : ''
  const token = typeof data?.browserToken === 'string' ? data.browserToken : ''
  if (!/^[A-Za-z0-9_-]{22}$/.test(code) || !/^[A-Za-z0-9_-]{43}$/.test(token))
    return response(400, { error: 'Confirmação inválida.' })
  const table = process.env.IMC_REQUESTS_TABLE
  if (!table) return response(503, { error: 'Serviço temporariamente indisponível.' })
  try {
    const item = (await dynamodb.send(new GetItemCommand({ TableName: table,
      Key: { codeHash: { S: hashCode(code) } }, ConsistentRead: true }))).Item
    if (item?.flow?.S !== 'trainer-whatsapp' || !matchesTrainerSignupToken(token, item.signupBrowserTokenHash?.S))
      return response(200, { authenticated: false, expired: true })
    const now = Math.floor(Date.now() / 1000)
    if (Number(item.expiresAt?.N ?? 0) <= now) return response(200, { authenticated: false, expired: true })
    if (!item.consumedAt?.N) return response(200, { authenticated: false })
    const session = (await dynamodb.send(new GetItemCommand({ TableName: table,
      Key: { codeHash: { S: trainerSignupTokenHash(token) } }, ConsistentRead: true }))).Item
    if (session?.flow?.S !== 'fitpeso-trainer-login-session' || session.trainerId?.S !== item.trainerId?.S ||
        session.whatsapp?.S !== item.whatsapp?.S || Number(session.expiresAt?.N ?? 0) <= now)
      return response(200, { authenticated: false })
    return response(200, { authenticated: true })
  } catch (error) {
    console.error('[trainer-signup-status] Lookup failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível consultar a confirmação.' })
  }
}

async function createCode() {
  const tableName = process.env.IMC_REQUESTS_TABLE
  if (!tableName) throw new Error('Request table is not configured')

  const code = randomBytes(16).toString('base64url')
  const expiresAt = Math.floor(Date.now() / 1000) + codeLifetimeSeconds
  await dynamodb.send(new PutItemCommand({
    TableName: tableName,
    Item: {
      codeHash: { S: hashCode(code) },
      expiresAt: { N: String(expiresAt) },
    },
    ConditionExpression: 'attribute_not_exists(codeHash)',
  }))
  return { code, expiresAt }
}

async function createFitpesoRequest(event: Parameters<APIGatewayProxyHandler>[0], data: Record<string, unknown>) {
  const auth = await authenticateCustomer(event)
  if (auth.error) return auth.error
  const customer = auth.profile!
  // A idade declarada na solicitação dispensa a data de nascimento no cadastro.
  // Para integrações antigas, mantém a idade calculada do cadastro como alternativa.
  const requestPhone = customer.whatsapp || normalizePhone(data.clientPhone)
  if (!requestPhone) return response(400, {
    error: 'Informe um WhatsApp válido com DDD antes de enviar a solicitação de treinamento.',
  })
  const requestData: Record<string, unknown> = {
    ...data,
    clientName: customer.name,
    clientPhone: requestPhone,
    age: data.age ?? customer.age,
    ...(customer.email ? { email: customer.email } : {}),
    consent: data.consent === true,
  }
  if (!Number.isInteger(requestData.age) || Number(requestData.age) < 1 || Number(requestData.age) > 120) {
    return response(400, { error: 'Informe uma idade válida, de 1 a 120 anos.' })
  }
  if (!isValidPreferredStartDate(requestData.preferredStartDate)) return response(400, { error: 'A data inicial pretendida deve ser válida e não pode ser anterior à data atual.' })
  if (requestData.singleLesson === true && (!Number.isInteger(requestData.singleLessonCount) || Number(requestData.singleLessonCount) < 1 || Number(requestData.singleLessonCount) > 5)) return response(400, { error: 'Escolha de 1 a 5 aulas avulsas.' })
  if (!isValidRequest(requestData)) return response(400, { error: 'Confira os dados do atendimento, como objetivo, academia e disponibilidade.' })

  const requestsTable = process.env.T_REQ
  const locksTable = process.env.T_LOCK
  const trainersTable = process.env.TRAINERS_TABLE
  if (!requestsTable || !locksTable || !trainersTable) throw new Error('Fitpeso request storage is not configured')

  const clientPhone = requestPhone
  const city = String(requestData.city).trim()
  const preference = String(requestData.trainerGenderPreference ?? 'indiferente')
  if (!(await getActiveCityKeys()).includes(city)) return response(400, { error: 'Selecione uma cidade ativa.' })
  const rawTrainerIds = Array.isArray(data.selectedTrainerIds) ? data.selectedTrainerIds : []
  const selectedTrainerIds = [...new Set(rawTrainerIds.filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id)))]
  if (selectedTrainerIds.length > 20 || selectedTrainerIds.length !== rawTrainerIds.length) {
    return response(400, { error: 'Selecione no máximo 20 profissionais válidos.' })
  }
  const cityTrainers = await getActiveTrainersForCity(city)
  const matchingTrainers = cityTrainers.filter(trainer => preference === 'indiferente' || trainer.sex === preference)
  const matchingIds = new Set(matchingTrainers.map(trainer => trainer.trainerId))
  if (selectedTrainerIds.some(id => !matchingIds.has(id))) {
    return response(409, { error: 'A lista de profissionais mudou. Confira os critérios e selecione novamente.' })
  }
  const now = Math.floor(Date.now() / 1000)
  await releaseStaleRequestLock(locksTable, requestsTable, clientPhone, now)
  const existingLock = await dynamodb.send(new GetItemCommand({
    TableName: locksTable,
    Key: { clientPhone: { S: clientPhone } },
    ConsistentRead: true,
  }))
  if (Number(existingLock.Item?.validUntil?.N ?? 0) > now) return response(409, { error: 'Já existe uma solicitação válida para este WhatsApp. Aguarde o retorno da equipe.' })

  const requestId = randomUUID()
  const validUntil = now + 7 * 24 * 60 * 60
  const createdAt = new Date(now * 1000).toISOString()
  const item = {
    requestId: { S: requestId },
    clientName: { S: customer.name },
    clientPhone: { S: clientPhone },
    ...(customer.customerId ? { customerId: { S: customer.customerId } } : {}),
    city: { S: city },
    status: { S: 'VALIDATED' },
    lifecycle: { S: 'OPEN' },
    proposalCount: { N: '0' },
    ...(selectedTrainerIds.length ? { selectedTrainerIds: { SS: selectedTrainerIds } } : {}),
    createdAt: { S: createdAt },
    consentAt: { S: createdAt },
    validUntil: { N: String(validUntil) },
    expiresAt: { N: String(validUntil) },
    ...(customer.email ? { email: { S: customer.email } } : {}),
    ...(Number.isInteger(requestData.age) ? { age: { N: String(requestData.age) } } : {}),
    ...(typeof requestData.clientGender === 'string' ? { clientGender: { S: requestData.clientGender } } : {}),
    ...(typeof requestData.objective === 'string' && requestData.objective ? { objective: { S: requestData.objective } } : {}),
    trainerGenderPreference: { S: preference },
    singleLesson: { BOOL: requestData.singleLesson === true },
    ...(requestData.singleLesson === true ? { singleLessonCount: { N: String(requestData.singleLessonCount) } } : {}),
    preferredStartDate: { S: String(requestData.preferredStartDate) },
    withCompanion: { BOOL: requestData.withCompanion === true },
    ...(typeof requestData.desiredDuration === 'string' && requestData.desiredDuration ? { desiredDuration: { S: requestData.desiredDuration } } : {}),
    ...(typeof requestData.attendsGym === 'boolean' ? { attendsGym: { BOOL: requestData.attendsGym } } : {}),
    ...(requestData.attendsGym === true && typeof requestData.gymName === 'string' && requestData.gymName.trim() ? { gymName: { S: requestData.gymName.trim().slice(0, 160) } } : {}),
    ...(typeof requestData.sessionsPerWeek === 'number' && Number.isInteger(requestData.sessionsPerWeek) && requestData.sessionsPerWeek >= 1 && requestData.sessionsPerWeek <= 7 ? { sessionsPerWeek: { N: String(requestData.sessionsPerWeek) } } : {}),
    ...(Array.isArray(requestData.trainingDays) && requestData.trainingDays.length ? { trainingDays: { L: requestData.trainingDays.map(day => ({ S: String(day) })) } } : {}),
    ...(Array.isArray(requestData.trainingShifts) && requestData.trainingShifts.length ? { trainingShifts: { L: requestData.trainingShifts.map(shift => ({ S: String(shift) })) } } : {}),
    ...(typeof requestData.trainingStartTime === 'string' && /^\d{2}:\d{2}$/.test(requestData.trainingStartTime) ? { trainingStartTime: { S: requestData.trainingStartTime } } : {}),
    ...(typeof requestData.trainingEndTime === 'string' && /^\d{2}:\d{2}$/.test(requestData.trainingEndTime) ? { trainingEndTime: { S: requestData.trainingEndTime } } : {}),
  }

  await dynamodb.send(new TransactWriteItemsCommand({
    TransactItems: [
      ...selectedTrainerIds.map(id => hiringCondition(trainersTable, city, id)),
      {
        Put: {
          TableName: requestsTable,
          Item: item,
          ConditionExpression: 'attribute_not_exists(requestId)',
        },
      },
      {
        Put: {
          TableName: locksTable,
          Item: {
            clientPhone: { S: clientPhone },
            requestId: { S: requestId },
            validUntil: { N: String(validUntil) },
            expiresAt: { N: String(validUntil) },
          },
          ConditionExpression: 'attribute_not_exists(clientPhone) OR validUntil <= :now',
          ExpressionAttributeValues: { ':now': { N: String(now) } },
        },
      },
    ],
  }))
  return response(201, { created: true, requestId, validUntil, selectedTrainerCount: selectedTrainerIds.length })
}

function parseTrainerRequestClaims(token: string) {
  const invalid = () => null
  if (token.length > 2048) return invalid()
  const [payloadPart, signaturePart, extra] = token.split('.')
  if (!payloadPart || !signaturePart || extra !== undefined) return invalid()
  const secret = process.env.TRAINER_WHATSAPP_VERIFY_SECRET
  if (!secret) return invalid()
  const expected = createHmac('sha256', secret).update(`fitpeso-trainer-request.v1.${payloadPart}`).digest()
  let supplied: Buffer
  try { supplied = Buffer.from(signaturePart, 'base64url') } catch { return invalid() }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return invalid()
  let claims: { v?: unknown; rid?: unknown; tid?: unknown; exp?: unknown }
  try { claims = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) } catch { return invalid() }
  if (claims.v !== 1 || typeof claims.rid !== 'string' || !/^[0-9a-f-]{36}$/i.test(claims.rid) ||
      typeof claims.tid !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(claims.tid) ||
      !Number.isSafeInteger(claims.exp) || Number(claims.exp) <= Math.floor(Date.now() / 1000)) return invalid()
  return { requestId: claims.rid, trainerId: claims.tid, expiresAt: Number(claims.exp) }
}

async function submitTrainerProposal(data: Record<string, unknown> | null) {
  const claims = parseTrainerRequestClaims(typeof data?.token === 'string' ? data.token : '')
  if (!claims) return response(404, { error: 'Link inválido ou expirado.' })
  const monthlyPrice = Number(data?.monthlyPrice)
  const message = typeof data?.message === 'string' ? data.message.trim().slice(0, 500) : ''
  if (!Number.isFinite(monthlyPrice) || monthlyPrice <= 0 || monthlyPrice > 100000 ||
      (data?.message !== undefined && typeof data.message !== 'string')) {
    return response(400, { error: 'Informe um valor mensal válido e uma mensagem opcional.' })
  }
  const requestTable = process.env.T_REQ
  const proposalsTable = process.env.T_PROP
  const trainersTable = process.env.TRAINERS_TABLE
  if (!requestTable || !proposalsTable || !trainersTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  try {
    const requestResult = await dynamodb.send(new GetItemCommand({ TableName: requestTable, Key: { requestId: { S: claims.requestId } }, ConsistentRead: true }))
    const request = requestResult.Item
    if (!request || Number(request.validUntil?.N ?? 0) <= now || Number(request.validUntil?.N ?? 0) !== claims.expiresAt || request.lifecycle?.S !== 'OPEN') {
      return response(410, { expired: true, error: 'Esta solicitação não está mais recebendo propostas.' })
    }
    const trainerResult = await dynamodb.send(new GetItemCommand({
      TableName: trainersTable,
      Key: { city: { S: request.city?.S ?? '' }, trainerId: { S: claims.trainerId } },
      ProjectionExpression: '#trainerId, #name, #whatsapp, #active, #instagram, whatsappVerified, cref, graduacao, crefReviewStatus, reviewedCref',
      ExpressionAttributeNames: { '#trainerId': 'trainerId', '#name': 'name', '#whatsapp': 'whatsapp', '#active': 'active', '#instagram': 'instagram' },
      ConsistentRead: true,
    }))
    const trainer = canHireTrainer(trainerResult.Item) ? trainerResult.Item : undefined
    if (!trainer) return response(403, { error: 'Este profissional não está ativo ou não está selecionado para esta solicitação.' })
    const validUntil = Math.min(now + 3 * 24 * 60 * 60, Number(request.validUntil.N))
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: [
      hiringCondition(trainersTable, request.city?.S ?? '', claims.trainerId),
      { Update: {
        TableName: requestTable, Key: { requestId: { S: claims.requestId } },
        UpdateExpression: 'ADD proposalCount :one',
        ConditionExpression: 'lifecycle = :open AND validUntil > :now AND proposalCount < :max AND contains(selectedTrainerIds, :trainerId)',
        ExpressionAttributeValues: { ':one': { N: '1' }, ':open': { S: 'OPEN' }, ':now': { N: String(now) }, ':max': { N: '5' }, ':trainerId': { S: claims.trainerId } },
      } },
      { Put: {
        TableName: proposalsTable,
        Item: { requestId: { S: claims.requestId }, trainerId: { S: claims.trainerId }, trainerName: { S: trainer.name?.S ?? '' }, trainerWhatsapp: { S: normalizePhone(trainer.whatsapp?.S) }, ...(trainer.instagram?.S ? { trainerInstagram: { S: trainer.instagram.S } } : {}), notificationStatus: { S: 'PENDING' }, monthlyPrice: { N: monthlyPrice.toFixed(2) }, ...(message ? { message: { S: message } } : {}), status: { S: 'OPEN' }, createdAt: { S: new Date(now * 1000).toISOString() }, validUntil: { N: String(validUntil) }, expiresAt: { N: String(validUntil) } },
        ConditionExpression: 'attribute_not_exists(requestId) AND attribute_not_exists(trainerId)',
      } },
    ] }))
    const updated = await dynamodb.send(new GetItemCommand({ TableName: requestTable, Key: { requestId: { S: claims.requestId } }, ConsistentRead: true }))
    if (Number(updated.Item?.proposalCount?.N ?? 0) >= 5) {
      try {
        await dynamodb.send(new UpdateItemCommand({
          TableName: requestTable, Key: { requestId: { S: claims.requestId } }, UpdateExpression: 'SET lifecycle = :closed, closedReason = :reason',
          ConditionExpression: 'lifecycle = :open', ExpressionAttributeValues: { ':closed': { S: 'CLOSED' }, ':open': { S: 'OPEN' }, ':reason': { S: 'FIVE_PROPOSALS' } },
        }))
      } catch (error) { if (!(error instanceof ConditionalCheckFailedException)) throw error }
      const phone = request.clientPhone?.S
      if (phone && process.env.T_LOCK) await dynamodb.send(new UpdateItemCommand({
        TableName: process.env.T_LOCK, Key: { clientPhone: { S: phone } }, UpdateExpression: 'SET validUntil = :now', ExpressionAttributeValues: { ':now': { N: String(now) } },
      }))
    }
    return response(201, { submitted: true, validUntil, closed: Number(updated.Item?.proposalCount?.N ?? 0) >= 5 })
  } catch (error) {
    if (error instanceof TransactionCanceledException) return response(409, { error: 'A solicitação encerrou, atingiu o limite de propostas ou você já enviou uma proposta.' })
    console.error('[imc-submit] Trainer proposal failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível enviar a proposta agora.' })
  }
}

function customerOwnsRequest(item: Record<string, import('@aws-sdk/client-dynamodb').AttributeValue> | undefined, profile: {
  whatsapp: string; customerId?: string
}) {
  return Boolean(item && (
    (profile.customerId && item.customerId?.S === profile.customerId) ||
    (profile.whatsapp && item.clientPhone?.S === profile.whatsapp)
  ))
}

async function sendCustomerRequestToTrainers(event: Parameters<APIGatewayProxyHandler>[0], data: Record<string, unknown> | null) {
  const auth = await authenticateCustomer(event)
  if (auth.error) return auth.error
  const requestId = event.pathParameters?.requestId?.trim() ?? ''
  const rawIds = data?.trainerIds
  if (!/^[0-9a-f-]{36}$/i.test(requestId) || !Array.isArray(rawIds) || rawIds.length < 1 || rawIds.length > 20 ||
      rawIds.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) ||
      new Set(rawIds).size !== rawIds.length) {
    return response(400, { error: 'Selecione de 1 a 20 profissionais válidos.' })
  }
  const trainerIds = rawIds as string[]
  const requestsTable = process.env.T_REQ
  const trainersTable = process.env.TRAINERS_TABLE
  if (!requestsTable || !trainersTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  try {
    const result = await dynamodb.send(new GetItemCommand({
      TableName: requestsTable, Key: { requestId: { S: requestId } }, ConsistentRead: true,
    }))
    const item = result.Item
    if (!item || !customerOwnsRequest(item, auth.profile!)) return response(404, { error: 'Solicitação não encontrada.' })
    if (item.lifecycle?.S !== 'OPEN' || Number(item.validUntil?.N ?? 0) <= now || Number(item.proposalCount?.N ?? 0) >= 5) {
      return response(409, { error: 'Esta solicitação não está aberta para novos envios.' })
    }
    const eligible = await getActiveTrainersForCity(item.city?.S ?? '')
    const matchingIds = new Set(eligible.filter(trainer => item.trainerGenderPreference?.S === 'indiferente' ||
      !item.trainerGenderPreference?.S || trainer.sex === item.trainerGenderPreference.S).map(trainer => trainer.trainerId))
    if (trainerIds.some(id => !matchingIds.has(id))) return response(409, { error: 'Algum profissional não está disponível nesta cidade.' })
    const existing = item.selectedTrainerIds?.SS ?? []
    const combined = [...new Set([...existing, ...trainerIds])]
    if (combined.length > 20) return response(409, { error: 'Limite de 20 profissionais por solicitação.' })
    const newIds = combined.filter(id => !existing.includes(id))
    if (!newIds.length) return response(200, { sent: true, added: 0, selectedTrainerIds: combined })
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: [
      ...newIds.map(id => hiringCondition(trainersTable, item.city?.S ?? '', id)),
      { Update: { TableName: requestsTable,
      Key: { requestId: { S: requestId } },
      UpdateExpression: 'SET selectedTrainerIds = :ids',
      ConditionExpression: 'clientPhone = :phone AND #lifecycle = :open AND validUntil > :now AND proposalCount < :max AND ' +
        (existing.length ? 'selectedTrainerIds = :previous' : 'attribute_not_exists(selectedTrainerIds)'),
      ExpressionAttributeNames: { '#lifecycle': 'lifecycle' },
      ExpressionAttributeValues: {
        ':ids': { SS: combined }, ':phone': { S: item.clientPhone!.S! }, ':open': { S: 'OPEN' },
        ':now': { N: String(now) }, ':max': { N: '5' },
        ...(existing.length ? { ':previous': { SS: existing } } : {}),
      },
    } },
    ] }))
    return response(200, { sent: true, added: newIds.length, selectedTrainerIds: combined })
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException || error instanceof TransactionCanceledException) return response(409, { error: 'A solicitação mudou. Atualize e tente novamente.' })
    console.error('[imc-submit] Failed to share customer request with trainers', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível enviar a solicitação aos profissionais agora.' })
  }
}

async function listCustomerRequests(event: Parameters<APIGatewayProxyHandler>[0]) {
  const auth = await authenticateCustomer(event)
  if (auth.error) return auth.error
  const requestTable = process.env.T_REQ
  const proposalsTable = process.env.T_PROP
  if (!requestTable || !proposalsTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  try {
    const customerId = auth.profile!.customerId
    const phone = auth.profile!.whatsapp
    // Durante a migracao de identidades, solicitacoes antigas podem nao ter customerId.
    // Consulte ambos os indices para nao esconder pedidos que continuam bloqueando novas criacoes.
    const [byCustomerId, byPhone] = await Promise.all([
      customerId
        ? dynamodb.send(new QueryCommand({
            TableName: requestTable, IndexName: 'RequestsByCustomerId',
            KeyConditionExpression: '#id = :id',
            ExpressionAttributeNames: { '#id': 'customerId' },
            ExpressionAttributeValues: { ':id': { S: customerId } },
            ScanIndexForward: false, Limit: 30,
          }))
        : Promise.resolve(null),
      phone
        ? dynamodb.send(new QueryCommand({
            TableName: requestTable, IndexName: 'RequestsByCustomer',
            KeyConditionExpression: '#phone = :phone',
            ExpressionAttributeNames: { '#phone': 'clientPhone' },
            ExpressionAttributeValues: { ':phone': { S: phone } },
            ScanIndexForward: false, Limit: 30,
          }))
        : Promise.resolve(null),
    ])
    const uniqueRequests = new Map<string, Record<string, import('@aws-sdk/client-dynamodb').AttributeValue>>()
    for (const item of [...(byCustomerId?.Items ?? []), ...(byPhone?.Items ?? [])]) {
      const id = item.requestId?.S
      if (id && customerOwnsRequest(item, auth.profile!)) uniqueRequests.set(id, item)
    }
    const now = Math.floor(Date.now() / 1000)
    const requests = await Promise.all([...uniqueRequests.values()].map(async item => {
      const requestId = item.requestId?.S ?? ''
      const result = await dynamodb.send(new QueryCommand({ TableName: proposalsTable, KeyConditionExpression: 'requestId = :requestId', ExpressionAttributeValues: { ':requestId': { S: requestId } } }))
      const proposals = (result.Items ?? []).map(proposal => ({ trainerId: proposal.trainerId?.S ?? '', name: proposal.trainerName?.S ?? '', whatsapp: proposal.trainerWhatsapp?.S ?? '', ...(proposal.trainerInstagram?.S ? { instagram: proposal.trainerInstagram.S } : {}), monthlyPrice: Number(proposal.monthlyPrice?.N ?? 0), message: proposal.message?.S ?? '', status: proposal.status?.S ?? '', validUntil: Number(proposal.validUntil?.N ?? 0), expired: Number(proposal.validUntil?.N ?? 0) <= now }))
      const proposalCount = Number(item.proposalCount?.N ?? proposals.length)
      return { ...deserializeFitpesoRequest(item), lifecycle: proposalCount >= 5 && item.lifecycle?.S === 'OPEN' ? 'CLOSED' : item.lifecycle?.S ?? 'OPEN', proposalCount, requestExpired: Number(item.validUntil?.N ?? 0) <= now, proposals }
    }))
    return response(200, { requests })
  } catch (error) {
    console.error('[imc-submit] Customer requests lookup failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível carregar suas solicitações.' })
  }
}

async function changeCustomerRequestVisibility(event: Parameters<APIGatewayProxyHandler>[0], data: Record<string, unknown> | null) {
  const auth = await authenticateCustomer(event)
  if (auth.error) return auth.error
  const requestId = event.pathParameters?.requestId?.trim() ?? ''
  const action = data?.action
  if (!/^[0-9a-f-]{36}$/i.test(requestId) || !['deactivate', 'reactivate'].includes(String(action))) {
    return response(400, { error: 'Solicitação ou ação inválida.' })
  }
  const tableName = process.env.T_REQ
  const proposalsTable = process.env.T_PROP
  const locksTable = process.env.T_LOCK
  if (!tableName || !proposalsTable || !locksTable) return response(503, { error: 'Serviço indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  const nowIso = new Date(now * 1000).toISOString()
  try {
    const existing = await dynamodb.send(new GetItemCommand({
      TableName: tableName, Key: { requestId: { S: requestId } }, ConsistentRead: true,
    }))
    const item = existing.Item
    if (!item || !customerOwnsRequest(item, auth.profile!)) return response(404, { error: 'Solicitação não encontrada.' })
    if (Number(item.validUntil?.N ?? 0) <= now) return response(409, { error: 'O prazo de validade da solicitação terminou.' })
    if (action === 'deactivate') {
      if ((item.lifecycle?.S ?? 'OPEN') !== 'OPEN' ||
          Number(item.proposalCount?.N ?? 0) !== 0) {
        return response(409, { error: 'Apenas solicitações ativas sem propostas podem ser inativadas.' })
      }
      const proposals = await dynamodb.send(new QueryCommand({
        TableName: proposalsTable, KeyConditionExpression: 'requestId = :id',
        ExpressionAttributeValues: { ':id': { S: requestId } }, Limit: 1, ConsistentRead: true,
      }))
      if (proposals.Items?.length) return response(409, { error: 'Esta solicitação já recebeu propostas.' })
      await dynamodb.send(new TransactWriteItemsCommand({
        TransactItems: [{ Update: {
        TableName: tableName, Key: { requestId: { S: requestId } },
        UpdateExpression: 'SET #status = :inactive, lifecycle = :inactive, previousStatus = :previous, updatedAt = :updated',
        ConditionExpression: 'clientPhone = :phone AND validUntil > :now AND (attribute_not_exists(lifecycle) OR lifecycle = :open) AND #status = :previous AND (attribute_not_exists(proposalCount) OR proposalCount = :zero)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':inactive': { S: 'INACTIVE' }, ':previous': { S: item.status!.S! }, ':phone': { S: item.clientPhone!.S! },
          ':now': { N: String(now) }, ':open': { S: 'OPEN' }, ':zero': { N: '0' }, ':updated': { S: nowIso },
        },
        } }, { Delete: {
          TableName: locksTable, Key: { clientPhone: { S: item.clientPhone!.S! } },
          ConditionExpression: 'attribute_not_exists(requestId) OR requestId = :id',
          ExpressionAttributeValues: { ':id': { S: requestId } },
        } }],
      }))
    } else {
      if (item.lifecycle?.S !== 'INACTIVE' || item.status?.S !== 'INACTIVE' ||
          !['VALIDATED', 'PROCESSED'].includes(item.previousStatus?.S ?? '') ||
          Number(item.proposalCount?.N ?? 0) !== 0) {
        return response(409, { error: 'Esta solicitação não pode ser reativada.' })
      }
      await dynamodb.send(new TransactWriteItemsCommand({
        TransactItems: [{ Update: {
        TableName: tableName, Key: { requestId: { S: requestId } },
        UpdateExpression: 'SET #status = :previous, lifecycle = :open, updatedAt = :updated REMOVE previousStatus',
        ConditionExpression: 'clientPhone = :phone AND validUntil > :now AND lifecycle = :inactive AND #status = :inactive AND previousStatus = :previous AND (attribute_not_exists(proposalCount) OR proposalCount = :zero)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':inactive': { S: 'INACTIVE' }, ':previous': { S: item.previousStatus!.S! }, ':phone': { S: item.clientPhone!.S! },
          ':now': { N: String(now) }, ':open': { S: 'OPEN' }, ':zero': { N: '0' }, ':updated': { S: nowIso },
        },
        } }, { Put: {
          TableName: locksTable,
          Item: { clientPhone: { S: item.clientPhone!.S! }, requestId: { S: requestId }, validUntil: { N: item.validUntil!.N! }, expiresAt: { N: item.validUntil!.N! } },
          ConditionExpression: 'attribute_not_exists(clientPhone) OR validUntil <= :now',
          ExpressionAttributeValues: { ':now': { N: String(now) } },
        } }],
      }))
    }
    return response(200, { updated: true, lifecycle: action === 'deactivate' ? 'INACTIVE' : 'OPEN' })
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException || (error instanceof TransactionCanceledException && error.CancellationReasons?.some(reason => reason.Code === 'ConditionalCheckFailed'))) return response(409, { error: 'A solicitação mudou ou existe outra solicitação ativa. Atualize a lista e tente novamente.' })
    console.error('[imc-submit] Request visibility update failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível atualizar a solicitação.' })
  }
}

async function acceptTrainerProposal(event: Parameters<APIGatewayProxyHandler>[0], data: Record<string, unknown> | null) {
  const auth = await authenticateCustomer(event)
  if (auth.error) return auth.error
  const requestId = event.pathParameters?.requestId?.trim() ?? ''
  const trainerId = typeof data?.trainerId === 'string' ? data.trainerId : ''
  if (!/^[0-9a-f-]{36}$/i.test(requestId) || !/^[A-Za-z0-9_-]{1,80}$/.test(trainerId)) return response(400, { error: 'Proposta inválida.' })
  const requestTable = process.env.T_REQ
  const proposalsTable = process.env.T_PROP
  const atendimentosTable = process.env.T_SERVICE
  const trainersTable = process.env.TRAINERS_TABLE
  if (!requestTable || !proposalsTable || !atendimentosTable || !trainersTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  try {
    const requestResult = await dynamodb.send(new GetItemCommand({ TableName: requestTable, Key: { requestId: { S: requestId } }, ConsistentRead: true }))
    const request = requestResult.Item
    const proposalResult = await dynamodb.send(new GetItemCommand({ TableName: proposalsTable, Key: { requestId: { S: requestId }, trainerId: { S: trainerId } }, ConsistentRead: true }))
    const proposal = proposalResult.Item
    if (!request || !customerOwnsRequest(request, auth.profile!)) return response(404, { error: 'Solicitação não encontrada.' })
    if (!proposal || proposal.status?.S !== 'OPEN' || Number(proposal.validUntil?.N ?? 0) <= now || Number(request.validUntil?.N ?? 0) <= now || request.lifecycle?.S === 'ACCEPTED') return response(409, { error: 'Esta proposta não está mais disponível.' })
    const all = await dynamodb.send(new QueryCommand({ TableName: proposalsTable, KeyConditionExpression: 'requestId = :requestId', ExpressionAttributeValues: { ':requestId': { S: requestId } } }))
    const updates = (all.Items ?? []).flatMap(item => {
      const proposalTrainerId = item.trainerId?.S
      if (!proposalTrainerId || item.status?.S !== 'OPEN') return []
      return [{ Update: { TableName: proposalsTable, Key: { requestId: { S: requestId }, trainerId: { S: proposalTrainerId } }, UpdateExpression: 'SET #status = :status', ConditionExpression: '#status = :open', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':status': { S: proposalTrainerId === trainerId ? 'ACCEPTED' : 'NOT_SELECTED' }, ':open': { S: 'OPEN' } } } }]
    })
    await dynamodb.send(new TransactWriteItemsCommand({ TransactItems: [
      hiringCondition(trainersTable, request.city?.S ?? '', trainerId),
      { Update: { TableName: requestTable, Key: { requestId: { S: requestId } }, UpdateExpression: 'SET lifecycle = :accepted, acceptedAt = :nowIso, acceptedTrainerId = :trainerId REMOVE expiresAt', ConditionExpression: 'clientPhone = :phone AND validUntil > :now AND lifecycle IN (:open, :closed)', ExpressionAttributeValues: { ':accepted': { S: 'ACCEPTED' }, ':nowIso': { S: new Date(now * 1000).toISOString() }, ':trainerId': { S: trainerId }, ':phone': { S: request.clientPhone!.S! }, ':now': { N: String(now) }, ':open': { S: 'OPEN' }, ':closed': { S: 'CLOSED' } } } },
      { Put: { TableName: atendimentosTable, Item: { requestId: { S: requestId }, customerWhatsapp: { S: request.clientPhone!.S! }, trainerId: { S: trainerId }, acceptedAt: { S: new Date(now * 1000).toISOString() }, status: { S: 'INICIADO' } }, ConditionExpression: 'attribute_not_exists(requestId)' } },
      ...updates,
    ] }))
    if (process.env.T_LOCK) {
      try { await dynamodb.send(new UpdateItemCommand({ TableName: process.env.T_LOCK, Key: { clientPhone: { S: request.clientPhone!.S! } }, UpdateExpression: 'SET validUntil = :now', ExpressionAttributeValues: { ':now': { N: String(now) } } })) }
      catch { /* O atendimento já foi registrado; a trava pode expirar naturalmente se não for atualizada. */ }
    }
    return response(200, { accepted: true, acceptedAt: new Date(now * 1000).toISOString() })
  } catch (error) {
    if (error instanceof TransactionCanceledException) return response(409, { error: 'A solicitação ou proposta já foi encerrada.' })
    console.error('[imc-submit] Proposal acceptance failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível aceitar a proposta agora.' })
  }
}

async function listProposalNotifications() {
  const proposalsTable = process.env.T_PROP
  const requestTable = process.env.T_REQ
  if (!proposalsTable || !requestTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  const proposals: Array<{ notificationId: string; requestId: string; trainerId: string; clientPhone: string; trainerName: string; url: string }> = []
  let cursor: Record<string, import('@aws-sdk/client-dynamodb').AttributeValue> | undefined
  try {
    const url = new URL('/minhas-solicitacoes', process.env.FITPESO_WHATSAPP_LOGIN_URL).toString()
    do {
      const page = await dynamodb.send(new QueryCommand({
        TableName: proposalsTable,
        IndexName: 'ProposalsByNotificationStatus',
        KeyConditionExpression: 'notificationStatus = :pending AND validUntil > :now',
        ExpressionAttributeValues: { ':pending': { S: 'PENDING' }, ':now': { N: String(now) } },
        ExclusiveStartKey: cursor,
        Limit: 50,
      }))
      for (const candidate of page.Items ?? []) {
        const requestId = candidate.requestId?.S
        const trainerId = candidate.trainerId?.S
        if (!requestId || !trainerId) continue
        // O índice é eventualmente consistente; confirme o estado atual antes de retornar.
        const [proposalResult, requestResult] = await Promise.all([
          dynamodb.send(new GetItemCommand({ TableName: proposalsTable, Key: { requestId: { S: requestId }, trainerId: { S: trainerId } }, ConsistentRead: true })),
          dynamodb.send(new GetItemCommand({ TableName: requestTable, Key: { requestId: { S: requestId } }, ConsistentRead: true })),
        ])
        const proposal = proposalResult.Item
        const request = requestResult.Item
        const clientPhone = normalizePhone(request?.clientPhone?.S)
        if (!clientPhone || proposal?.notificationStatus?.S !== 'PENDING' || proposal.status?.S !== 'OPEN' ||
            Number(proposal.validUntil?.N ?? 0) <= now || !['OPEN', 'CLOSED'].includes(request?.lifecycle?.S ?? '')) continue
        proposals.push({ notificationId: requestId + ':' + trainerId, requestId, trainerId, clientPhone, trainerName: proposal.trainerName?.S ?? '', url })
      }
      cursor = page.LastEvaluatedKey
    } while (cursor && proposals.length < 50)
    return response(200, { proposals })
  } catch (error) {
    console.error('[imc-submit] Proposal notification lookup failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível consultar as notificações de propostas.' })
  }
}

async function markProposalNotified(data: Record<string, unknown> | null) {
  const tableName = process.env.T_PROP
  const requestId = typeof data?.requestId === 'string' ? data.requestId : ''
  const trainerId = typeof data?.trainerId === 'string' ? data.trainerId : ''
  if (!/^[0-9a-f-]{36}$/i.test(requestId) || !/^[A-Za-z0-9_-]{1,80}$/.test(trainerId)) return response(400, { notified: false })
  if (!tableName) return response(503, { notified: false })
  try {
    await dynamodb.send(new UpdateItemCommand({
      TableName: tableName,
      Key: { requestId: { S: requestId }, trainerId: { S: trainerId } },
      UpdateExpression: 'SET notifiedAt = if_not_exists(notifiedAt, :now) REMOVE notificationStatus',
      ConditionExpression: 'attribute_exists(requestId) AND attribute_exists(trainerId) AND (notificationStatus = :pending OR attribute_exists(notifiedAt))',
      ExpressionAttributeValues: { ':pending': { S: 'PENDING' }, ':now': { S: new Date().toISOString() } },
    }))
    return response(200, { notified: true })
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return response(409, { notified: false })
    console.error('[imc-submit] Proposal notification update failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { notified: false })
  }
}

async function listAcceptedNotifications(event: Parameters<APIGatewayProxyHandler>[0]) {
  const tableName = process.env.T_REQ
  if (!tableName) return response(503, { error: 'Serviço temporariamente indisponível.' })
  try {
    const result = await dynamodb.send(new QueryCommand({ TableName: tableName, IndexName: 'RequestsByStatus', KeyConditionExpression: '#status = :processed', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':processed': { S: 'PROCESSED' } }, Limit: 100 }))
    const proposalsTable = process.env.T_PROP
    if (!proposalsTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
    const requests = await Promise.all((result.Items ?? []).filter(item => item.lifecycle?.S === 'ACCEPTED' && item.acceptanceNotified?.BOOL !== true).map(async item => {
      const requestId = item.requestId?.S ?? ''
      const trainerId = item.acceptedTrainerId?.S ?? ''
      if (!requestId || !trainerId) return null
      const proposalResult = await dynamodb.send(new GetItemCommand({ TableName: proposalsTable, Key: { requestId: { S: requestId }, trainerId: { S: trainerId } }, ConsistentRead: true }))
      return { requestId, trainerId, clientPhone: item.clientPhone?.S ?? '', clientName: item.clientName?.S ?? '', trainerWhatsapp: proposalResult.Item?.trainerWhatsapp?.S ?? '' }
    }))
    return response(200, { requests: requests.filter((item): item is NonNullable<typeof item> => Boolean(item?.trainerWhatsapp)) })
  } catch (error) {
    console.error('[imc-submit] Acceptance notification lookup failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'Não foi possível consultar os aceites.' })
  }
}

async function markAcceptanceNotified(requestId: string) {
  const tableName = process.env.T_REQ
  if (!tableName || !/^[0-9a-f-]{36}$/i.test(requestId)) return response(400, { notified: false })
  try {
    await dynamodb.send(new UpdateItemCommand({ TableName: tableName, Key: { requestId: { S: requestId } }, UpdateExpression: 'SET acceptanceNotified = :yes', ConditionExpression: 'lifecycle = :accepted', ExpressionAttributeValues: { ':yes': { BOOL: true }, ':accepted': { S: 'ACCEPTED' } } }))
    return response(200, { notified: true })
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return response(409, { notified: false })
    return response(503, { notified: false })
  }
}

async function sendRequestEmail(data: Record<string, unknown>, code: string) {
  const recipient = process.env.BETA_EMAIL_ADDRESS
  const sender = process.env.GMAIL_USER
  const password = process.env.GMAIL_PASSWORD?.replace(/\s/g, '')
  if (!recipient || !sender || !password) throw new Error('Gmail SMTP delivery is not configured')
  const age = data.age === undefined ? '' : `${data.age} anos`
  const days = Array.isArray(data.trainingDays) ? data.trainingDays.join(', ') : ''
  const shifts = Array.isArray(data.trainingShifts) ? data.trainingShifts.join(', ') : ''
  const trainerGenderPreference = data.trainerGenderPreference === 'feminino' ? 'Mulher' : data.trainerGenderPreference === 'masculino' ? 'Homem' : 'Indiferente'
  const gymName = typeof data.gymName === 'string' ? data.gymName.trim() : ''
  const lines = [
    'Nova solicitação de ajuda de personal trainer',
    '',
    `Nome: ${String(data.clientName).trim()}`,
    `WhatsApp: ${normalizePhone(data.clientPhone)}`,
    ...(typeof data.email === 'string' && data.email.trim() ? [`E-mail: ${data.email.trim()}`] : []),
    ...(age ? [`Idade: ${age}`] : []),
    `Cidade: ${String(data.city).trim()}`,
    `Gênero do personal: ${trainerGenderPreference}`,
    `Participantes: ${data.withCompanion === true ? 'Com um acompanhante' : 'Sozinho'}`,
    ...(typeof data.desiredDuration === 'string' && data.desiredDuration ? [`Tempo de acompanhamento: ${data.desiredDuration}`] : []),
    ...(data.attendsGym === true ? [`Frequenta academia: Sim${gymName ? ` — ${gymName}` : ''}`] : []),
    ...(typeof data.objective === 'string' && data.objective ? [`Objetivo: ${data.objective}`] : []),
    ...(days ? [`Dias disponíveis: ${days}`] : []),
    ...(shifts ? [`Turnos disponíveis: ${shifts}`] : []),
  ]
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: sender, pass: password },
  })
  const message = {
    from: sender,
    subject: 'Fitpeso - solicitação de personal trainer',
  }
  await transporter.sendMail({
    ...message,
    to: recipient,
    text: [...lines, '', `Código de validação (válido por 15 minutos): ${code}`].join('\n'),
  })

  let trainerEmails: string[] = []
  let professionalLookupFailed = false
  try {
    trainerEmails = await getTrainerEmailsForCity(String(data.city))
  } catch (error) {
    professionalLookupFailed = true
    console.error('[imc-submit] Trainer directory lookup failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
      errorCode: typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : undefined,
    })
  }

  let notifiedProfessionals = 0
  for (const trainerEmail of trainerEmails) {
    try {
      await transporter.sendMail({ ...message, to: trainerEmail, text: lines.join('\n') })
      notifiedProfessionals += 1
    } catch (error) {
      console.error('[imc-submit] Trainer email delivery failed', {
        errorClass: error instanceof Error ? error.name : typeof error,
        errorCode: typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : undefined,
      })
    }
  }

  return {
    eligibleProfessionals: trainerEmails.length,
    notifiedProfessionals,
    professionalLookupFailed,
  }
}

async function consumeCode(data: Record<string, unknown> | null) {
  const code = typeof data?.code === 'string' ? data.code : ''
  if (!/^[A-Za-z0-9_-]{22}$/.test(code)) return response(200, { valid: false })

  const tableName = process.env.IMC_REQUESTS_TABLE
  if (!tableName) return response(503, { error: 'Serviço temporariamente indisponível.' })
  const now = Math.floor(Date.now() / 1000)
  try {
    await dynamodb.send(new UpdateItemCommand({
      TableName: tableName,
      Key: { codeHash: { S: hashCode(code) } },
      UpdateExpression: 'SET consumedAt = :now',
      ConditionExpression: 'attribute_exists(codeHash) AND attribute_not_exists(#flow) AND expiresAt > :now AND attribute_not_exists(consumedAt)',
      ExpressionAttributeNames: { '#flow': 'flow' },
      ExpressionAttributeValues: { ':now': { N: String(now) } },
    }))
    return response(200, { valid: true })
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return response(200, { valid: false })
    console.error('[imc-submit] Code verification failed', {
      errorClass: error instanceof Error ? error.name : typeof error,
    })
    return response(503, { error: 'Não foi possível validar o código agora.' })
  }
}

async function listPublicCities(registration: boolean) {
  const cities = (await getCities()).filter(city => city.active)
  if (registration) return cities
  const available: typeof cities = []
  // Public hiring availability requires a qualified trainer, regardless of gym membership.
  for (let offset = 0; offset < cities.length; offset += 8) {
    const matches = await Promise.all(cities.slice(offset, offset + 8).map(async city => {
      const trainers = await getActiveTrainersForCity(city.cityKey, false)
      return trainers.length ? city : null
    }))
    for (const city of matches) if (city) available.push(city)
  }
  return available
}

async function handleCities(event: Parameters<APIGatewayProxyHandler>[0], administrator: boolean) {
  try {
    if (!administrator) {
      const cities = await listPublicCities(event.queryStringParameters?.scope === 'registration')
      return response(200, { cities })
    }
    const auth = await authenticateAdmin(event)
    if ('error' in auth) return auth.error
    if (event.httpMethod === 'GET') return response(200, { cities: await getCities() })
    const result = await writeCity(parseBody(event), event.pathParameters?.cityId)
    return response(result.status, result.body)
  } catch (error) {
    console.error('[cities] Request failed', { errorClass: error instanceof Error ? error.name : typeof error })
    return response(503, { error: 'O cadastro de cidades está temporariamente indisponível.' })
  }
}

export const handler: APIGatewayProxyHandler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: corsHeaders, body: '' }
  // Suspend alternative sign-in methods without deleting identities or existing sessions.
  // The shared verify-login endpoint is still needed to verify phone ownership after Google or email login.
  const disabledLoginRoutes = new Set([
    '/api/trainers/login',
    '/api/trainers/login-status',
    '/api/trainers/verify-login',
    '/api/customers/login',
    '/api/customers/login-status',
    '/api/auth/verify-whatsapp-link',
    '/api/auth/beta-onboarding',
    '/api/auth/beta-onboarding-template',
    '/api/auth/beta-trainer-signup/redeem',
    '/api/signup/complete-person',
    '/api/trainers/register',
    '/api/trainers/verification-status',
    '/api/customers/verification-status',
  ])
  if (disabledLoginRoutes.has(event.resource ?? ''))
    return response(403, { error: 'Entre na FitPeso com Google ou e-mail.' })

  if (event.resource === '/api/work-opportunities' || event.resource === '/api/work-opportunities/{opportunityId}' || event.resource === '/api/work-opportunities/{opportunityId}/republish') {
    try {
      const admin = event.queryStringParameters?.pending === 'true' || event.queryStringParameters?.review === 'true'
      const betaCreate = !admin && event.resource === '/api/work-opportunities' && event.httpMethod === 'POST' && event.queryStringParameters?.source === 'beta'
      if (betaCreate && !trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
      // Somente a integração autenticada da Beta pode enviar o post em base64.
      const data = parseBody(event, betaCreate && event.queryStringParameters?.validateSender !== 'true' ? 3 * 1024 * 1024 : 8192)
      if (betaCreate && (!data || typeof data !== 'object' || Array.isArray(data))) return response(400, { error: 'JSON inválido ou post acima do limite de tamanho.' })
      let owner = ''
      let beta = false
      if (admin) {
        const auth = await authenticateAdmin(event)
        if ('error' in auth) return auth.error
      } else if (betaCreate) {
        const phone = normalizePhone(data?.senderWhatsapp)
        const trainer = phone ? await findVerifiedTrainerForCustomerLogin(phone) : null
        if (!trainer) return response(403, { error: 'Personal não cadastrado ou WhatsApp não confirmado.' })
        owner = trainer.trainerId
        beta = true
      } else {
        const publicList = event.resource === '/api/work-opportunities' && event.httpMethod === 'GET' && event.queryStringParameters?.mine !== 'true'
        const auth = await getTrainerSession(event)
        if (!publicList && auth.error) return auth.error
        owner = auth.profile?.trainerId ?? ''
        if (!publicList && !owner) return response(401, { error: 'Entre como personal para continuar.' })
      }
      if (admin && !((event.httpMethod === 'GET' && event.resource === '/api/work-opportunities' && event.queryStringParameters?.pending === 'true' && event.queryStringParameters?.mine !== 'true') || (event.httpMethod === 'PUT' && event.resource === '/api/work-opportunities/{opportunityId}' && event.queryStringParameters?.review === 'true'))) return response(405, { error: 'Operação administrativa inválida.' })
      const result = await handleWorkOpportunities(event, owner, data, admin, beta)
      return response(result.status, result.body)
    } catch (error) {
      console.error('[work-opportunities]', { errorClass: error instanceof Error ? error.name : typeof error })
      return response(503, { error: 'Não foi possível acessar as oportunidades. Tente novamente.' })
    }
  }
  if (event.resource === '/api/cities/requests' || event.resource === '/api/admin/city-requests' || event.resource === '/api/admin/city-requests/{requestId}') {
    try {
      if (event.resource === '/api/cities/requests' && event.httpMethod === 'POST') {
        const result = await requestCity(parseBody(event))
        return response(result.status, result.body)
      }
      const auth = await authenticateAdmin(event)
      if ('error' in auth) return auth.error
      if (event.resource === '/api/admin/city-requests' && event.httpMethod === 'GET')
        return response(200, { requests: await listCityRequests() })
      if (event.resource === '/api/admin/city-requests/{requestId}' && event.httpMethod === 'PUT') {
        const result = await reviewCityRequest(event.pathParameters?.requestId ?? '', parseBody(event), auth.profile!.whatsapp)
        return response(result.status, result.body)
      }
      return response(405, { error: 'Método não permitido.' })
    } catch (error) {
      console.error('[city-requests] Request failed', { errorClass: error instanceof Error ? error.name : typeof error })
      return response(503, { error: 'Solicitação de cidade temporariamente indisponível.' })
    }
  }
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/api/cities')) return handleCities(event, false)
  if (event.resource?.endsWith('/admin/cities') || event.resource?.endsWith('/admin/cities/{cityId}'))
    return handleCities(event, true)
  // Consulta pública e manutenção administrativa de academias.
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/api/academies'))
    return listAcademies(event)
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/api/academies/{academyId}'))
    return getAcademy(event)
  if (event.resource?.includes('/admin/academies')) {
    const auth = await authenticateAdmin(event)
    if ('error' in auth) return auth.error
    const itemRoute = event.resource.endsWith('/admin/academies/{academyId}')
    if (event.httpMethod === 'GET') return itemRoute ? getAcademy(event, true) : listAcademies(event, true)
    if (event.httpMethod === 'POST' && !itemRoute) return createAcademy(event, auth.profile!.whatsapp)
    if (event.httpMethod === 'PUT' && itemRoute) return updateAcademy(event, auth.profile!.whatsapp)
    if (event.httpMethod === 'DELETE' && itemRoute) return deactivateAcademy(event)
    return response(405, { error: 'Método não permitido.' })
  }
  // Progressive signup is isolated: the existing registration/login remains unchanged.
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/signup/start-phone')) return startPhoneSignup(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/signup/status-phone')) return phoneSignupStatus(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/signup/verify-phone')) return verifyPhoneSignupFromBeta(event)
  if (event.resource?.endsWith('/customers/verify-email-login') && (event.httpMethod === 'GET' || event.httpMethod === 'POST')) return verifyEmailLogin(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/start-email-login')) return beginEmailLogin(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/email-login-status')) return emailLoginStatus(event)
  if (event.httpMethod === 'POST' &&
      (event.resource?.endsWith('/auth/beta-onboarding') ||
        event.resource?.endsWith('/auth/beta-onboarding-template'))) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return event.resource?.endsWith('/auth/beta-onboarding-template')
      ? betaOnboardingTemplate(parseBody(event))
      : betaOnboardingCommand(parseBody(event))
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/auth/beta-trainer-signup/redeem'))
    return redeemBetaTrainerSignup(parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/auth/beta-trainer-signup/complete'))
    return completeBetaTrainerSignup(parseBody(event), (data) => isValidTrainerRegistration(data, true), registerTrainer)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/auth/verify-whatsapp-link'))
    return redeemWhatsAppLoginLink(parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/trainers/upload-photo')) return uploadProfilePhoto(event, true)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/upload-photo')) return uploadProfilePhoto(event, false)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/trainers/upload-banner')) return uploadTrainerBanner(event)
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/trainers/share/{slug}')) return getTrainerSharePage(event)
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/trainers/banner/{trainerId}')) return getTrainerBanner(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/trainers/manage-account')) return manageOwnAccount(event, true)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/manage-account')) return manageOwnAccount(event, false)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/trainers/update-profile')) return updateTrainerProfile(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/update-profile')) return updateCustomerProfile(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/trainers/login')) return beginTrainerLogin(parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/trainers/login-status')) return getTrainerLoginStatus(parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/trainers/verify-login')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return verifyTrainerLogin(parseBody(event))
  }
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/trainers/received-requests')) return listTrainerReceivedRequests(event)
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/admin/customers')) {
    const admin = await authorizeAdminCustomers(event)
    if (!admin.ok) return admin.error
    return listAdminCustomers()
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/admin/customers/{customerId}/promote-admin')) {
    const admin = await authorizeAdminCustomers(event)
    if (!admin.ok) return admin.error
    return promoteAdminCustomer(event, parseBody(event), admin.pessoaId)
  }
  if (event.httpMethod === 'PUT' && event.resource?.endsWith('/admin/customers/{customerId}')) {
    const admin = await authorizeAdminCustomers(event)
    if (!admin.ok) return admin.error
    return updateAdminCustomer(event, parseBody(event), admin.pessoaId)
  }
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/admin/trainers')) return listAdminTrainers(event)
  if (event.httpMethod === 'PUT' && event.resource?.endsWith('/admin/trainers/{trainerId}/whatsapp-verification')) return confirmAdminTrainerWhatsApp(event)
  if (event.httpMethod === 'PUT' && event.resource?.endsWith('/admin/trainers/{trainerId}/qualification')) return reviewTrainerQualification(event)
  if (event.httpMethod === 'PUT' && event.resource?.endsWith('/admin/trainers/{trainerId}')) return updateAdminTrainer(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/trainers/profile')) {
    const auth = await getTrainerSession(event)
    if (auth.error) return auth.error
    const legacy = {
      trainerId: auth.profile!.trainerId, city: auth.profile!.city,
      whatsapp: auth.profile!.whatsapp, name: auth.profile!.name, email: auth.profile!.email,
      pessoaId: auth.legacyPessoaId, identitySource: auth.legacyIdentitySource,
    }
    const identity = auth.identityProof === 'SWITCH' &&
      auth.sessionPessoaId && auth.legacyPessoaId === auth.sessionPessoaId
      ? {
          identity: { pessoaId: auth.sessionPessoaId, usuarios: await listPersonProfiles(auth.sessionPessoaId) },
          identityStatus: 'ready' as const,
        }
      : auth.identityProof === 'WHATSAPP'
        ? await trySyncIdentity(() => syncWhatsappTrainerIdentity(legacy))
        : auth.identityProof === 'EMAIL' && auth.proofEmail
          ? await trySyncIdentity(() => syncEmailTrainerIdentity(legacy, auth.proofEmail))
          : { identityStatus: 'pending' as const }
    return response(200, { authenticated: true, profile: { ...auth.profile!, ...identity } })
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/login')) {
    return beginCustomerLogin(parseBody(event))
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/login-status')) {
    return getCustomerLoginStatus(parseBody(event))
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/verify-login')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço temporariamente indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    const loginData = parseBody(event)
    const code = typeof loginData?.code === 'string' ? loginData.code.trim() : ''
    if (!/^[A-Za-z0-9_-]{22}$/.test(code)) return response(200, { verified: false })
    const codesTable = process.env.IMC_REQUESTS_TABLE
    if (!codesTable) return response(503, { error: 'Serviço temporariamente indisponível.' })
    try {
      const challenge = await dynamodb.send(new GetItemCommand({
        TableName: codesTable, Key: { codeHash: { S: hashCode(code) } }, ConsistentRead: true,
      }))
      if (challenge.Item?.flow?.S === 'fitpeso-google-phone-verification') return verifyGooglePhoneFromBeta(loginData)
      if (challenge.Item?.flow?.S === 'fitpeso-trainer-login' || challenge.Item?.flow?.S === 'fitpeso-customer-login')
        return response(403, { error: 'Entre na FitPeso com Google ou e-mail.' })
      return response(200, { verified: false })
    } catch (error) {
      console.error('[imc-submit] WhatsApp login verification routing failed', {
        errorClass: error instanceof Error ? error.name : typeof error,
      })
      return response(503, { error: 'Não foi possível confirmar o login agora.' })
    }
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/start-phone-verification')) {
    return startGooglePhoneVerification(event, parseBody(event))
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/phone-verification-status')) {
    return googlePhoneVerificationStatus(event, parseBody(event))
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/profile')) return getCustomerProfile(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/auth/switch-profile')) {
    return switchIdentityProfile(event, parseBody(event))
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/signup/complete-person')) return completePersonSignup(parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/auth/person-google')) return loginPersonGoogle(parseBody(event))
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/auth/person')) return personSessionResponse(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/auth/person-from-profile')) {
    const customer = await getCustomerProfile(event)
    if (customer.statusCode === 200) {
      const profile = JSON.parse(customer.body).profile
      return issuePersonFromProfile(profile?.identity?.pessoaId ?? '', profile?.whatsapp ?? '')
    }
    const trainer = await getTrainerSession(event)
    if (trainer.error) return trainer.error
    const profile = trainer.profile!
    const identity = trainer.identityProof === 'WHATSAPP'
      ? await trySyncIdentity(() => syncWhatsappTrainerIdentity({
        trainerId: profile.trainerId, city: profile.city, whatsapp: profile.whatsapp, name: profile.name, email: profile.email,
        pessoaId: trainer.legacyPessoaId, identitySource: trainer.legacyIdentitySource,
      })) : undefined
    const pessoaId = identity && 'identity' in identity ? identity.identity?.pessoaId ?? '' : trainer.legacyPessoaId ?? ''
    return issuePersonFromProfile(pessoaId, profile.whatsapp)
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/auth/person-attach-phone')) return attachPersonPhone(event, parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/auth/person-accept-legal')) return acceptPersonLegal(event, parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/auth/person-add-customer')) return addPersonCustomer(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/auth/person-add-trainer')) return preparePersonTrainer(event)
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/auth/me')) {
    const authorization = event.headers?.authorization ?? event.headers?.Authorization ?? ''
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? ''
    if (!token) return response(401, { error: 'Entre para continuar.' })
    // Identificacao Google se torna a fonte principal para encontrar a pessoa
    // e TODOS os perfis. A consulta legada serve somente para backfill inicial.
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID
      if (!clientId) return response(503, { error: 'Login Google indisponivel.' })
      try {
        const ticket = await new OAuth2Client(clientId).verifyIdToken({ idToken: token, audience: clientId })
        const payload = ticket.getPayload()
        if (!payload?.email_verified || !payload.sub) return response(401, { error: 'Conta Google nao verificada.' })
        const found = await resolveVerifiedIdentity('GOOGLE', payload.sub)
        if (found) return response(200, { authenticated: true, identity: found, usuarios: found.usuarios })
      } catch (error) {
        console.warn('[imc-submit] Unified Google identity check failed', {
          errorClass: error instanceof Error ? error.name : typeof error,
        })
        // Continua no caminho legado, que valida novamente o token.
      }
    }
    const customer = await getCustomerProfile(event)
    if (customer.statusCode === 200) return customer
    const trainer = await getTrainerSession(event)
    if (trainer.error) return customer
    const legacy = {
      trainerId: trainer.profile!.trainerId, city: trainer.profile!.city,
      whatsapp: trainer.profile!.whatsapp, name: trainer.profile!.name, email: trainer.profile!.email,
      pessoaId: trainer.legacyPessoaId, identitySource: trainer.legacyIdentitySource,
    }
    const identity = trainer.identityProof === 'WHATSAPP'
      ? await trySyncIdentity(() => syncWhatsappTrainerIdentity(legacy))
      : trainer.identityProof === 'EMAIL' && trainer.proofEmail
        ? await trySyncIdentity(() => syncEmailTrainerIdentity(legacy, trainer.proofEmail))
        : { identityStatus: 'pending' as const }
    return response(200, { authenticated: true, profile: { ...trainer.profile!, ...identity }, activeRole: 'PERSONAL' })
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/verification-status')) {
    return getCustomerVerificationStatus(parseBody(event))
  }
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/requests/trainer-view')) return getTrainerRequest(event)
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/personal/listar')) return listTrainersForBeta(event)
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/trainers/eligible')) return listEligibleTrainers(event)
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/customers/requests')) return listCustomerRequests(event)
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/requests/proposals')) return submitTrainerProposal(parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/requests/{requestId}/send-to-trainers')) return sendCustomerRequestToTrainers(event, parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/requests/{requestId}/visibility')) return changeCustomerRequestVisibility(event, parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/requests/{requestId}/accept')) return acceptTrainerProposal(event, parseBody(event))
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/requests/proposal-notifications')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço temporariamente indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return listProposalNotifications()
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/requests/proposal-notified')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço temporariamente indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return markProposalNotified(parseBody(event))
  }
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/requests/accepted-notifications')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço temporariamente indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return listAcceptedNotifications(event)
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/requests/{requestId}/acceptance-notified')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço temporariamente indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return markAcceptanceNotified(event.pathParameters?.requestId?.trim() ?? '')
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/verify-whatsapp')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço temporariamente indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return verifyCustomerWhatsApp(parseBody(event))
  }
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/customers/register')) {
    const registration = parseBody(event)
    if (!isCurrentLegalAcceptance(registration?.legalAcceptance)) return response(400, { error: 'Aceite os termos atuais e confirme a leitura da política de privacidade.' })
    if (registration?.code !== undefined || !registration?.googleCredential || registration.whatsapp)
      return response(403, { error: 'Entre na FitPeso com Google ou e-mail.' })
    if (!isValidCustomerRegistration(registration)) return response(400, { error: 'Confira o nome, o WhatsApp e os dados informados.' })
    try {
      const registered = await registerCustomer(registration!)
      if ('googleOnly' in registered && registered.googleOnly)
        return response(201, { registered: true, status: 'active', googleOnly: true })
      return response(201, { registered: true, status: 'pending_verification', ...registered })
    } catch (error) {
      if (error instanceof Error && error.message === 'Esse WhatsApp já tem um cadastro confirmado.') return response(409, { error: error.message })
      if (error instanceof TransactionCanceledException && error.CancellationReasons?.some(reason => reason.Code === 'ConditionalCheckFailed')) {
        return response(409, { error: 'Não foi possível iniciar o cadastro. Verifique se este WhatsApp já está cadastrado e tente novamente.' })
      }
      console.error('[imc-submit] Customer registration failed', {
        errorClass: error instanceof Error ? error.name : typeof error,
      })
      return response(503, { error: 'Não foi possível registrar o cadastro agora. Tente novamente mais tarde.' })
    }
  }
  if (event.httpMethod === 'GET' && event.resource?.endsWith('/requests/valid')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço temporariamente indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return listValidFitpesoRequests(event)
  }
  if (event.httpMethod === 'GET' && event.resource?.includes('/trainers/')) {
    if (event.resource.includes('/by-slug/')) {
      const slug = event.pathParameters?.slug?.trim().toLowerCase() ?? ''
      if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug)) return response(400, { error: 'Identificador inválido.' })
      try {
        const trainer = await getPublicTrainerBySlug(slug)
        if (!trainer) return response(404, { error: 'Personal não encontrado.' })
        return response(200, { trainer })
      } catch (error) {
        console.error('[imc-submit] Public trainer slug lookup failed', {
          errorClass: error instanceof Error ? error.name : typeof error,
        })
        return response(503, { error: 'Lista de profissionais indisponível no momento.' })
      }
    }
    const trainerId = event.pathParameters?.trainerId?.trim() ?? ''
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(trainerId)) return response(400, { error: 'Identificador inválido.' })
    try {
      const trainer = await getPublicTrainerById(trainerId)
      if (!trainer) return response(404, { error: 'Personal não encontrado.' })
      return response(200, { trainer })
    } catch (error) {
      console.error('[imc-submit] Public trainer directory lookup failed', {
        errorClass: error instanceof Error ? error.name : typeof error,
      })
      return response(503, { error: 'Lista de profissionais indisponível no momento.' })
    }
  }
  if (event.httpMethod !== 'POST') return response(405, { error: 'Método não permitido.' })

  if (event.resource?.endsWith('/requests/verify-whatsapp')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço temporariamente indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return verifyFitpesoRequest(parseBody(event))
  }

  if (event.resource?.endsWith('/requests/{requestId}/processed')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço temporariamente indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return markFitpesoRequestProcessed(event.pathParameters?.requestId?.trim() ?? '')
  }

  if (event.resource === '/api/requests') {
    const request = parseBody(event)
    if (!request) return response(400, { error: 'Confira os dados do atendimento.' })
    try {
      return await createFitpesoRequest(event, request!)
    } catch (error) {
      console.error('[imc-submit] Fitpeso request registration failed', {
        errorClass: error instanceof Error ? error.name : typeof error,
      })
      return response(503, { error: 'Não foi possível registrar a solicitação agora. Tente novamente.' })
    }
  }

  if (event.resource?.endsWith('/trainers/verify-whatsapp')) {
    if (!process.env.TRAINER_WHATSAPP_VERIFY_SECRET) return response(503, { error: 'Serviço temporariamente indisponível.' })
    if (!trainerVerificationSecretMatches(event)) return response(403, { error: 'Acesso não autorizado.' })
    return verifyTrainerWhatsApp(parseBody(event))
  }

  if (event.httpMethod === 'POST' && event.resource?.endsWith('/admin/trainers')) return registerAdminTrainer(event)

  if (event.httpMethod === 'POST' && event.resource?.endsWith('/trainers/verification-status')) return getTrainerSignupStatus(parseBody(event))
  if (event.httpMethod === 'POST' && event.resource?.endsWith('/trainers/register')) {
    const registration = parseBody(event)
    if (!isCurrentLegalAcceptance(registration?.legalAcceptance)) return response(400, { error: 'Aceite os termos atuais e confirme a leitura da política de privacidade.' })
    if (!isValidTrainerRegistration(registration, true)) return response(400, { error: 'Confira nome, WhatsApp, cidade e os campos opcionais.' })
    try {
      const { slug, verificationCode, browserToken, expiresAt } = await registerTrainer(registration!)
      return response(201, { registered: true, status: 'pending_verification', slug, verificationCode, browserToken, expiresAt })
    } catch (error) {
      if (error instanceof Error && error.message === 'INVALID_ACADEMY_ASSOCIATIONS')
        return response(400, { error: 'Selecione academias ativas nas cidades atendidas.' })
      if (error instanceof Error && error.message === 'INVALID_CITY')
        return response(400, { error: 'Selecione cidades ativas.' })
      if (error instanceof Error && error.message === 'INVALID_TRAINER_REFERRAL')
        return response(400, { error: 'Código de indicação inválido ou personal indicador inativo.' })
      if (error instanceof TrainerPhoneRegisteredError) return response(409, { error: 'WhatsApp já vinculado a um personal. Faça login ou procure o suporte.' })
      if (error instanceof TrainerSlugUnavailableError) {
        return response(409, { error: 'Esse endereço já está cadastrado para outros dados ou já foi ativado.' })
      }
      if (error instanceof TransactionCanceledException && error.CancellationReasons?.some(reason => reason.Code === 'ConditionalCheckFailed')) {
        return response(409, { error: 'Esse endereço já está reservado. Escolha outro endereço para o perfil.' })
      }
      console.error('[imc-submit] Trainer registration failed', {
        errorClass: error instanceof Error ? error.name : typeof error,
      })
      return response(503, { error: 'Não foi possível registrar o cadastro agora. Tente novamente mais tarde.' })
    }
  }

  const data = parseBody(event)
  if (event.resource?.endsWith('/verify')) return consumeCode(data)
  if (!isValidRequest(data)) return response(400, { error: 'Confira os dados e o consentimento.' })

  let failureStage = 'city_validation'
  try {
    if (!(await getActiveCityKeys()).includes(String(data!.city).trim())) return response(400, { error: 'Selecione uma cidade ativa.' })
    failureStage = 'request_code_creation'
    const issued = await createCode()
    failureStage = 'gmail_smtp_delivery'
    const delivery = await sendRequestEmail(data!, issued.code)
    return response(201, { sent: true, ...delivery })
  } catch (error) {
    console.error('[imc-submit] Request email delivery failed', {
      stage: failureStage,
      errorClass: error instanceof Error ? error.name : typeof error,
      errorCode: typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : undefined,
    })
    return response(503, { error: 'Não foi possível preparar a solicitação agora.' })
  }
}
