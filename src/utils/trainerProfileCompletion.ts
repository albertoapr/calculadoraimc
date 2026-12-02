import type { TrainerAccountProfile } from '../types/domain'
import type { TrainerProfileSection } from './trainerProfileSections'
import { isValidBirthDate, isValidEmail, isValidFormattedCref, isValidPersonName, isValidProfileSlug, normalizeBrazilianPhone } from './validation'

type Criterion = { label: string; points: number; complete: boolean }
export type SectionCompletion = {
  id: TrainerProfileSection
  title: string
  earned: number
  weight: number
  complete: boolean
  missing: string[]
}
const filled = (value?: string) => Boolean(value?.trim())
function section(id: TrainerProfileSection, title: string, criteria: Criterion[]): SectionCompletion {
  const weight = criteria.reduce((sum, item) => sum + item.points, 0)
  const earned = criteria.reduce((sum, item) => sum + (item.complete ? item.points : 0), 0)
  return { id, title, weight, earned, complete: earned === weight, missing: criteria.filter(item => !item.complete).map(item => item.label) }
}

/** Completeness is presentation quality, never a professional eligibility decision.
 * Use only persisted data returned by the authenticated trainer API.
 * Instagram, academy and sex are optional and not scored.
 */
export function calculateTrainerCompletion(profile: TrainerAccountProfile) {
  const cref = (profile.cref ?? '').trim()
  const qualification = profile.graduacao === 'estagiario' ? !cref :
    (profile.graduacao === 'graduado' || profile.graduacao === 'pos_graduado') && isValidFormattedCref(cref, false)
  const sections = [
    section('personal', 'Dados pessoais', [
      { label: 'Nome completo', points: 5, complete: isValidPersonName(profile.name ?? '') },
      { label: 'Foto de perfil', points: 5, complete: filled(profile.googlePhotoUrl) },
      { label: 'Data de nascimento', points: 5, complete: isValidBirthDate(profile.dateOfBirth ?? '') },
    ]),
    section('contact', 'Contatos', [
      // The authenticated trainer API only returns profiles with verified WhatsApp.
      { label: 'WhatsApp confirmado', points: 7, complete: Boolean(normalizeBrazilianPhone(profile.whatsapp ?? '')) },
      { label: 'E-mail', points: 3, complete: isValidEmail(profile.email ?? '') },
    ]),
    section('professional', 'Dados profissionais', [
      { label: 'Formação e registro conforme sua categoria', points: 10, complete: qualification },
      { label: 'Descrição da formação e especializações', points: 10, complete: filled(profile.education) },
    ]),
    section('locations', 'Locais de atuação', [
      { label: 'Cidade de atuação', points: 20, complete: (profile.cities ?? (profile.city ? [profile.city] : [])).some(filled) },
    ]),
    section('about', 'Sobre mim', [{ label: 'Apresentação profissional', points: 10, complete: filled(profile.aboutMe) }]),
    section('work', 'Forma de trabalho', [{ label: 'Modalidades e metodologia', points: 10, complete: filled(profile.workingMethod) }]),
    section('pricing', 'Valores', [{ label: 'Valores, pacotes ou propostas', points: 5, complete: filled(profile.pricing) }]),
    section('page', 'Minha página profissional', [
      { label: 'Endereço personalizado', points: 3, complete: isValidProfileSlug(profile.slug ?? '') },
      { label: 'Frase de apresentação', points: 3, complete: filled(profile.tagline) },
      { label: 'Foto de capa', points: 4, complete: filled(profile.bannerUpdatedAt) },
    ]),
  ]
  return {
    percent: sections.reduce((sum, item) => sum + item.earned, 0),
    sections,
    remaining: sections.filter(item => !item.complete),
  }
}
