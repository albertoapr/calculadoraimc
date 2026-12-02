import { computed, nextTick, reactive, ref } from 'vue'
import { calculateTrainerCompletion } from '../utils/trainerProfileCompletion'
import { mergeTrainerSection, pickTrainerSection, type TrainerProfileSection } from '../utils/trainerProfileSections'
import {
  isValidBirthDate,
  isValidFormattedCref,
  isValidInstagramHandle,
  isValidPersonName,
  isValidProfileSlug,
  normalizePersonName,
} from '../utils/validation'
import {
  loadAccountProfile,
  updateAccountProfile,
  type AccountProfile,
  type AccountProfileType,
} from '../services/accountProfileService'
import type {
  CustomerAccountProfile,
  EditableProfile,
  TrainerAccountProfile,
} from '../types/domain'

type AccountProfileOptions = {
  isTrainer: () => boolean
  getToken: (type: AccountProfileType) => string
  openView: () => void
  isViewOpen: () => boolean
  applyCustomerProfile: (profile: CustomerAccountProfile) => void
  applyTrainerSession: (profile: TrainerAccountProfile) => void
  afterCustomerSave: (profile: CustomerAccountProfile) => Promise<void>
}

export function useAccountProfile(options: AccountProfileOptions) {
  const editingProfile = reactive<EditableProfile>({
    name: '',
    trainerId: '',
    city: '',
    cities: [],
    academyIds: [],
    sex: '',
    heightCm: undefined,
    whatsapp: '',
    whatsappVerified: false,
    email: '',
    dateOfBirth: '',
    instagram: '',
    cref: '',
    graduacao: 'graduado',
    slug: '',
    academias: [],
    tagline: '',
    aboutMe: '',
    education: '',
    workingMethod: '',
    pricing: '',
    bannerUpdatedAt: '',
  })
  const editingProfileType = ref<AccountProfileType>('customer')
  const editingProfileStatus = ref('')
  const editingProfileLoading = ref(false)
  const editingProfileSaving = ref(false)
  let generation = 0
  const editingProfileReady = ref(false)
  const savedTrainerProfile = ref<TrainerAccountProfile | null>(null)
  const trainerCompletion = computed(() => savedTrainerProfile.value ? calculateTrainerCompletion(savedTrainerProfile.value) : null)
  const trainerQualificationStatus = computed(() => savedTrainerProfile.value?.qualificationStatus)
  const savedTrainerSlug = computed(() => savedTrainerProfile.value?.slug ?? '')

  function recordSavedTrainerMedia(trainerId: string, field: 'googlePhotoUrl' | 'bannerUpdatedAt', value: string) {
    if (savedTrainerProfile.value?.trainerId === trainerId && editingProfileReady.value && editingProfileType.value === 'trainer') {
      savedTrainerProfile.value = { ...savedTrainerProfile.value, [field]: value }
    }
  }

  function profileForEditing(profile: AccountProfile): EditableProfile {
    const result = {} as EditableProfile
    result.name = profile.name ?? ''
    result.trainerId = 'trainerId' in profile ? profile.trainerId : ''
    result.city = 'city' in profile ? profile.city ?? '' : ''
    result.cities = 'cities' in profile ? [...(profile.cities ?? [])] : (result.city ? [result.city] : [])
    result.academyIds = 'academyIds' in profile ? [...(profile.academyIds ?? [])] : []
    const profileSex = 'sex' in profile ? profile.sex : undefined
    result.sex = profileSex === 'masculino' || profileSex === 'feminino' ? profileSex : ''
    result.heightCm = 'heightCm' in profile ? profile.heightCm : undefined
    result.whatsapp = profile.whatsapp ?? ''
    result.whatsappVerified = 'whatsappVerified' in profile && profile.whatsappVerified === true
    result.email = profile.email ?? ''
    result.dateOfBirth = profile.dateOfBirth ?? ''
    result.instagram = 'instagram' in profile ? (profile.instagram ?? '') : ''
    result.cref = 'cref' in profile ? (profile.cref ?? '') : ''
    result.graduacao = 'graduacao' in profile && profile.graduacao === 'pos_graduado' ? 'pos_graduado' : 'graduado'
    result.slug = 'slug' in profile ? (profile.slug ?? '') : ''
    result.academias = 'academias' in profile ? [...(profile.academias ?? [])] : []
    result.tagline = 'tagline' in profile ? (profile.tagline ?? '') : ''
    result.aboutMe = 'aboutMe' in profile ? (profile.aboutMe ?? '') : ''
    result.education = 'education' in profile ? (profile.education ?? '') : ''
    result.workingMethod = 'workingMethod' in profile ? (profile.workingMethod ?? '') : ''
    result.pricing = 'pricing' in profile ? (profile.pricing ?? '') : ''
    result.bannerUpdatedAt = 'bannerUpdatedAt' in profile ? (profile.bannerUpdatedAt ?? '') : ''
    return result
  }

  function applyProfileForEditing(profile: AccountProfile) {
    Object.assign(editingProfile, profileForEditing(profile))
  }

  async function openMyProfile() {
    const currentGeneration = ++generation
    const type: AccountProfileType = options.isTrainer() ? 'trainer' : 'customer'
    editingProfileType.value = type
    editingProfileSaving.value = false
    editingProfileStatus.value = ''
    editingProfileLoading.value = true
    editingProfileReady.value = false
    savedTrainerProfile.value = null
    options.openView()
    await nextTick()
    window.scrollTo(0, 0)
    try {
      const token = options.getToken(type)
      if (!token) throw new Error('Entre na sua conta para consultar o cadastro.')
      const profile = await loadAccountProfile(type, token)
      if (generation !== currentGeneration || !options.isViewOpen() || options.getToken(type) !== token) return
      applyProfileForEditing(profile)
      savedTrainerProfile.value = type === 'trainer' && 'trainerId' in profile ? { ...profile } : null
      editingProfileReady.value = true
      editingProfileStatus.value = ''
    } catch (error) {
      if (generation === currentGeneration) {
        editingProfileStatus.value =
          error instanceof Error ? error.message : 'Não foi possível carregar seu cadastro.'
      }
    } finally {
      if (generation === currentGeneration) editingProfileLoading.value = false
    }
  }

  async function saveMyProfile() {
    await saveProfile()
  }

  async function saveTrainerSection(section: TrainerProfileSection) {
    if (editingProfileType.value !== 'trainer') return
    await saveProfile(section)
  }

  async function saveProfile(section?: TrainerProfileSection) {
    if (editingProfileSaving.value || editingProfileLoading.value || !editingProfileReady.value) return
    const type = editingProfileType.value
    const trainer = type === 'trainer'
    const currentGeneration = generation
    const token = options.getToken(type)
    if (!token) { editingProfileStatus.value = 'Sua sessão expirou. Entre novamente.'; return }
    editingProfileSaving.value = true
    editingProfileStatus.value = 'Salvando alterações…'
    try {
      // The legacy endpoint takes a complete profile. Read the latest persisted values
      // for other sections rather than inadvertently saving their unsaved form drafts.
      let values: EditableProfile = { ...editingProfile, cities: [...editingProfile.cities], academias: [...editingProfile.academias], academyIds: [...editingProfile.academyIds] }
      if (section && trainer) {
        const latest = await loadAccountProfile(type, token)
        if (generation !== currentGeneration || !options.isViewOpen() || options.getToken(type) !== token) return
        if (!('trainerId' in latest) || latest.trainerId !== values.trainerId) throw new Error('O perfil foi alterado. Abra seu cadastro novamente.')
        values = mergeTrainerSection(profileForEditing(latest), values, section)
      }
      const name = normalizePersonName(values.name)
      const birth = values.dateOfBirth
      if (!isValidPersonName(name)) throw new Error('Informe um nome válido.')
      if (birth && !isValidBirthDate(birth)) throw new Error('Informe uma data de nascimento válida ou deixe em branco até solicitar atendimento.')
      if (!trainer && !values.sex) throw new Error('Selecione o sexo.')
      if (!trainer && values.heightCm !== undefined && (!Number.isFinite(values.heightCm) || values.heightCm < 80 || values.heightCm > 250)) throw new Error('Informe uma altura válida entre 80 e 250 cm.')
      if (trainer && (values.cities.length < 1 || values.cities.length > 2)) throw new Error('Escolha uma ou duas cidades de atuação.')
      const slug = values.slug.trim().toLowerCase()
      if (trainer && slug && !isValidProfileSlug(slug)) throw new Error('Informe um endereço de perfil válido (3 a 40 caracteres, sem nomes reservados).')
      const cref = values.cref.trim().toUpperCase()
      const instagram = values.instagram.trim()
      if (trainer && !isValidFormattedCref(cref)) throw new Error('Informe um CREF no formato 072573-G/RJ ou deixe em branco.')
      if (trainer && !isValidInstagramHandle(instagram, true)) throw new Error('Informe o Instagram no formato @usuario.')
      const profile = await updateAccountProfile(type, token, trainer
        ? { name, dateOfBirth: birth, ...(slug ? { slug } : {}), ...(values.sex ? { sex: values.sex } : {}), instagram, cref, graduacao: cref ? (values.graduacao === 'pos_graduado' ? 'pos_graduado' : 'graduado') : 'estagiario', academias: values.academias, academyIds: values.academyIds, cities: values.cities,
            tagline: values.tagline, aboutMe: values.aboutMe, education: values.education, workingMethod: values.workingMethod, pricing: values.pricing }
        : { name, sex: values.sex as 'masculino' | 'feminino', ...(values.heightCm !== undefined ? { heightCm: values.heightCm } : {}), ...(birth ? { dateOfBirth: birth } : {}) })
      if (generation !== currentGeneration || !options.isViewOpen() || options.getToken(type) !== token) return
      if (trainer && 'trainerId' in profile) savedTrainerProfile.value = { ...profile }
      if (section && trainer) {
        // Keep drafts in other sections, including a cover uploaded separately.
        const saved = profileForEditing(profile)
        Object.assign(editingProfile, pickTrainerSection(saved, section))
        if (section === 'locations') editingProfile.city = saved.city
      } else applyProfileForEditing(profile)
      if (trainer) options.applyTrainerSession(profile as TrainerAccountProfile)
      else options.applyCustomerProfile(profile as CustomerAccountProfile)
      editingProfileStatus.value = section ? 'Seção salva com sucesso.' : 'Cadastro atualizado com sucesso.'
      if (!trainer) await options.afterCustomerSave(profile as CustomerAccountProfile)
    } catch (error) {
      if (generation === currentGeneration) editingProfileStatus.value = error instanceof Error ? error.message : 'Não foi possível salvar o cadastro.'
    } finally {
      if (generation === currentGeneration) editingProfileSaving.value = false
    }
  }

  function resetAccountProfile() {
    generation += 1
    savedTrainerProfile.value = null
    editingProfileReady.value = false
    editingProfileStatus.value = ''
    editingProfileLoading.value = false
    editingProfileSaving.value = false
    applyProfileForEditing({ name: '', whatsapp: '', email: '' })
  }

  return {
    editingProfile,
    editingProfileType,
    editingProfileStatus,
    editingProfileLoading,
    editingProfileReady,
    trainerCompletion,
    trainerQualificationStatus,
    savedTrainerSlug,
    recordSavedTrainerMedia,
    editingProfileSaving,
    openMyProfile,
    saveMyProfile,
    saveTrainerSection,
    resetAccountProfile,
  }
}
