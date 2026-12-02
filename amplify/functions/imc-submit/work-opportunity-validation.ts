export const opportunityLifetimeSeconds = 7 * 24 * 60 * 60
export const weekDays = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
export const vacancyTypes = ['Professor', 'Estagiário']
export const requirementOptions = ['CREF ativo', 'Experiência', 'Comunicação', 'Proatividade', 'Responsabilidade']
export type OpportunityFields = {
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
  city: string
  neighborhood: string
  vacancyTypes: string[]
  weekDays: string[]
  startTime: string
  endTime: string
  hourlyRateCents: number | null
  benefits: string[]
  description: string
}
export function opportunityIsActive(status: string, expiresAt: number, now: number) {
  return status === 'ACTIVE' && expiresAt > now
}
export function parseOpportunity(data: Record<string, unknown> | null): OpportunityFields | null {
  if (!data || (data.publicationType !== 'full' && data.publicationType !== 'contact')) return null
  const str = (key: string, max: number) => {
    const val = data[key]
    return typeof val === 'string' && val.trim().length <= max ? val.trim() : ''
  }
  const list = (key: string, max = 20): string[] | null => {
    const val = data[key]
    if (!Array.isArray(val) || val.length > max || val.some(v => typeof v !== 'string' || !v.trim() || v.trim().length > 80)) return null
    return [...new Set(val.map(v => v.trim()))]
  }
  const companyName = str('companyName', 120)
  const contact = str('contact', 200)
  const modalities = list('modalities')
  const email = data.email === undefined ? '' : str('email', 254)
  const whatsapp = data.whatsapp === undefined ? '' : str('whatsapp', 30)
  if (data.email !== undefined && (typeof data.email !== 'string' || data.email.trim() !== email)) return null
  if (data.whatsapp !== undefined && (typeof data.whatsapp !== 'string' || data.whatsapp.trim() !== whatsapp)) return null
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  if (whatsapp && (!/^[+()\d .-]+$/.test(whatsapp) || !/^(?:[1-9]\d{9,10}|55[1-9]\d{9,10})$/.test(whatsapp.replace(/\D/g, '')))) return null
  const requirements = data.requirements === undefined ? [] : list('requirements', 5)
  if (!requirements || requirements.some(v => !requirementOptions.includes(v))) return null
  const substituteTeacher = data.substituteTeacher ?? false
  if (typeof substituteTeacher !== 'boolean') return null
  if (!companyName || !(contact || email || whatsapp) || !modalities?.length) return null
  const gender = data.gender ?? 'any'
  if (gender !== 'male' && gender !== 'female' && gender !== 'any') return null
  const base: OpportunityFields = {
    publicationType: data.publicationType, gender, companyName, modalities, contact, email, whatsapp, requirements, substituteTeacher,
    cityId: '', city: '', neighborhood: '', vacancyTypes: [], weekDays: [], startTime: '',
    endTime: '', hourlyRateCents: null, benefits: [], description: '',
  }
  if (data.publicationType === 'contact') return base
  const cityId = str('cityId', 120)
  const neighborhood = str('neighborhood', 120)
  const types = list('vacancyTypes', 2)
  const days = list('weekDays', 7)
  const benefits = list('benefits')
  const startTime = str('startTime', 5)
  const endTime = str('endTime', 5)
  const rate = data.hourlyRateCents ?? null
  const timePattern = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/
  if (!cityId || !neighborhood || !types?.length || types.some(v => !vacancyTypes.includes(v)) ||
      !days?.length || days.some(v => !weekDays.includes(v)) || !benefits ||
      !timePattern.test(startTime) || !timePattern.test(endTime) || startTime === endTime ||
      (rate !== null && (typeof rate !== 'number' || !Number.isSafeInteger(rate) || rate <= 0 || rate > 100000000))) return null
  return { ...base, cityId, neighborhood, vacancyTypes: types, weekDays: days, startTime, endTime,
    hourlyRateCents: rate, benefits, description: str('description', 1000) }
}
