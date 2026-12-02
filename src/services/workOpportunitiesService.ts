import { apiError, requestApi } from './http/apiClient'

export type OpportunityDraft = {
  publicationType: 'full' | 'contact'
  gender: 'male' | 'female' | 'any'
  companyName: string
  modalities: string[]
  contact: string
  email: string
  whatsapp: string
  requirements: string[]
  substituteTeacher: boolean
  cityId: string
  neighborhood: string
  vacancyTypes: string[]
  weekDays: string[]
  startTime: string
  endTime: string
  hourlyRateCents: number | null
  benefits: string[]
  description: string
}

export type WorkOpportunity = OpportunityDraft & {
  opportunityId: string
  city: string
  mine: boolean
  status: 'ACTIVE' | 'CLOSED' | 'EXPIRED'
  createdAt: string
  updatedAt: string
  expiresAt: number
}
const endpoint = '/api/work-opportunities'
function token() {
  const value = sessionStorage.getItem('fitpeso-trainer-session')
  if (!value) throw new Error('Entre como personal para continuar.')
  return value
}
export async function listWorkOpportunities(mine: boolean) {
  const response = await requestApi<{ opportunities?: WorkOpportunity[]; error?: string }>(endpoint, {
    token: token(), query: { mine },
  })
  if (!response.ok || !Array.isArray(response.body?.opportunities))
    throw apiError(response, 'Não foi possível carregar as oportunidades.')
  return response.body.opportunities
}
export async function saveWorkOpportunity(draft: OpportunityDraft, id?: string) {
  const response = await requestApi<{ opportunity?: WorkOpportunity; error?: string }>(
    id ? `${endpoint}/${encodeURIComponent(id)}` : endpoint,
    { token: token(), method: id ? 'PUT' : 'POST', body: draft },
  )
  if (!response.ok || !response.body?.opportunity) throw apiError(response, 'Não foi possível salvar.')
  return response.body.opportunity
}
export async function changeWorkOpportunity(id: string, action: 'close' | 'republish') {
  const path = `${endpoint}/${encodeURIComponent(id)}` as const
  const response = await requestApi<{ opportunity?: WorkOpportunity; error?: string }>(
    action === 'republish' ? `${path}/republish` : path,
    { token: token(), method: action === 'close' ? 'DELETE' : 'POST' },
  )
  if (!response.ok || !response.body?.opportunity) throw apiError(response, 'Não foi possível alterar.')
  return response.body.opportunity
}
