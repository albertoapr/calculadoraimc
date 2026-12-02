import { apiError, requestApi } from './http/apiClient'
import type { IdentityProfile } from '../types/domain'
export type PersonAccount = { pessoaId: string; name: string; whatsapp: string; email: string; photo: string; legalAccepted?: boolean }
export type PersonSession = { authenticated: true; person: PersonAccount; profiles: IdentityProfile[] }

export async function finishPersonSignup(payload: { code: string; sessionToken: string; name: string; email: string; googleCredential?: string }, signal?: AbortSignal) {
  const response = await requestApi<{ authenticated?: boolean; error?: string }>('/api/signup/complete-person', { method: 'POST', body: payload, signal })
  if (!response.ok || !response.body.authenticated) throw apiError(response, 'Não foi possível concluir o cadastro.')
}
export async function loadPersonAccount(token: string, signal?: AbortSignal): Promise<PersonSession> {
  const response = await requestApi<{ authenticated?: boolean; person?: PersonAccount; profiles?: IdentityProfile[]; error?: string }>('/api/auth/person', { method: 'GET', token, signal })
  if (!response.ok || !response.body.authenticated || !response.body.person) throw apiError(response, 'Sessão indisponível.')
  return { authenticated: true, person: response.body.person, profiles: response.body.profiles ?? [] }
}
export async function loginPersonGoogle(googleCredential: string) {
  const response = await requestApi<{ authenticated?: boolean; sessionToken?: string; error?: string }>('/api/auth/person-google', { method: 'POST', body: { googleCredential } })
  if (!response.ok || !response.body.authenticated || !response.body.sessionToken) throw apiError(response, 'Não foi possível entrar com Google.')
  return response.body.sessionToken
}
export async function personFromProfile(token: string) {
  const response = await requestApi<{ authenticated?: boolean; sessionToken?: string; error?: string }>('/api/auth/person-from-profile', { method: 'POST', token })
  if (!response.ok || !response.body.sessionToken) throw apiError(response, 'Não foi possível carregar seus perfis.')
  return response.body.sessionToken
}
export async function addPersonCustomer(token: string) {
  const response = await requestApi<{ registered?: boolean; sessionToken?: string; error?: string }>('/api/auth/person-add-customer', { method: 'POST', token })
  if (!response.ok || !response.body.registered || !response.body.sessionToken) throw apiError(response, 'Não foi possível adicionar perfil de cliente.')
  return response.body.sessionToken
}
export async function preparePersonTrainer(token: string) {
  const response = await requestApi<{ started?: boolean; sessionToken?: string; whatsapp?: string; name?: string; expiresAt?: number; error?: string }>('/api/auth/person-add-trainer', { method: 'POST', token })
  const { sessionToken, whatsapp, name, expiresAt } = response.body
  if (!response.ok || !response.body.started || !sessionToken || !whatsapp || !name || !expiresAt) throw apiError(response, 'Não foi possível iniciar o perfil profissional.')
  return { sessionToken, whatsapp, name, expiresAt }
}

export async function attachPersonPhone(token: string, payload: { code: string; sessionToken: string; name: string }, signal?: AbortSignal) {
  const response = await requestApi<{ verified?: boolean; error?: string }>('/api/auth/person-attach-phone', { method: 'POST', token, body: payload, signal })
  if (!response.ok || !response.body.verified) throw apiError(response, 'Não foi possível vincular seu WhatsApp.')
}

export async function acceptPersonLegal(token: string, acceptance: { termsVersion: string; privacyVersion: string; acceptTerms: boolean; acknowledgePrivacy: boolean }) {
  const response = await requestApi<{ accepted?: boolean; error?: string }>('/api/auth/person-accept-legal', { method: 'POST', token, body: acceptance })
  if (!response.ok || !response.body.accepted) throw apiError(response, 'Não foi possível registrar o aceite.')
}
