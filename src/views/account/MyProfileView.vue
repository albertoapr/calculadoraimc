<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import TrainerCompletionCard from './TrainerCompletionCard.vue'
import { qualificationLabel } from '../../utils/trainerQualification'
import ProfileAccordionSection from './ProfileAccordionSection.vue'
import type { TrainerProfileSection } from '../../utils/trainerProfileSections'
import RequestAccordionItem from '../../components/RequestAccordionItem.vue'
import CityRequestForm from '../../components/CityRequestForm.vue'
import type { City } from '../../services/citiesService'
import { manageAccount, uploadAccountPhoto } from '../../services/accountProfileService'
import BirthDatePicker from '../../components/BirthDatePicker.vue'
import TrainerPageEditor from './TrainerPageEditor.vue'
import PhoneVerification from './PhoneVerification.vue'
import { storeToRefs } from 'pinia'
import { useAccountSession } from '../../stores/accountSession'
const { customerPhotoUrl } = storeToRefs(useAccountSession())
import { useFitpesoContext } from '../../composables/fitpesoContext'
const {
  activeCities,
  activeCitiesLoading,
  activeCitiesError,
  loadActiveCities,
  registeredAcademies,
  profileAcademyOptions,
  addProfileAcademy,
  removeProfileAcademy,
  academiesLoading,
  academiesError,
  profileAcademyChoice,
  editingProfile,
  editingProfileType,
  editingProfileStatus,
  editingProfileLoading,
  editingProfileReady,
  trainerCompletion,
  trainerQualificationStatus,
  recordSavedTrainerMedia,
  editingProfileSaving,
  saveMyProfile,
  saveTrainerSection,
  openMyProfile,
  logout,
} = useFitpesoContext()

const isTrainer = computed(() => editingProfileType.value === 'trainer')
const expandedSection = ref<string | null>(null)
const lastSaveSection = ref<TrainerProfileSection | null>(null)
const uploadingBanner = ref(false)
function sectionCompletion(id: TrainerProfileSection) {
  return trainerCompletion.value?.sections.find(section => section.id === id)
}
async function completeNextSection(id?: TrainerProfileSection) {
  const section = id ?? trainerCompletion.value?.remaining[0]?.id
  if (!section || editingProfileSaving.value) return
  if (expandedSection.value !== section) toggleProfileSection(section)
  await nextTick()
  const heading = document.getElementById('profile-heading-' + section)
  heading?.focus({ preventScroll: true })
  heading?.scrollIntoView({ block: 'center', behavior: 'auto' })
}
function toggleProfileSection(section: string) {
  if (editingProfileSaving.value) return
  if (lastSaveSection.value && lastSaveSection.value !== section) {
    lastSaveSection.value = null
    editingProfileStatus.value = ''
  }
  expandedSection.value = expandedSection.value === section ? null : section
}
async function saveSection(section: TrainerProfileSection) {
  lastSaveSection.value = section
  await saveTrainerSection(section)
}
const cityChoice = ref('')
async function useAvailableCity(city: City) {
  await loadActiveCities(true)
  if (!editingProfile.cities.includes(city.cityKey)) {
    cityChoice.value = city.cityKey
    addProfileCity()
  }
}
function addProfileCity() {
  if (!activeCities.value.some(city => city.cityKey === cityChoice.value) ||
      editingProfile.cities.includes(cityChoice.value) || editingProfile.cities.length >= 2) return
  editingProfile.cities.push(cityChoice.value)
  cityChoice.value = ''
}
function removeProfileCity(city: string) {
  if (editingProfile.cities.length <= 1 || academiesLoading.value || academiesError.value) return
  const linked = registeredAcademies.value.filter(academy => editingProfile.academyIds.includes(academy.academyId))
  // Don't silently remove links whose city cannot be confirmed.
  if (linked.length !== editingProfile.academyIds.length) {
    editingProfileStatus.value = 'Há academias que precisam ser conferidas antes de remover cidades.'
    return
  }
  const removed = linked.filter(academy => academy.city === city)
  if (!window.confirm('Remover ' + city + '? As academias associadas nessa cidade também serão desvinculadas ao salvar.')) return
  for (const academy of removed) {
    editingProfile.academyIds = editingProfile.academyIds.filter(id => id !== academy.academyId)
    editingProfile.academias = editingProfile.academias.filter(label => label !== academy.name && label !== `${academy.name} — ${academy.neighborhood}`)
  }
  editingProfile.cities = editingProfile.cities.filter(value => value !== city)
}
const customerManageOpen = ref(false)
const manageOpen = computed({
  get: () => isTrainer.value ? expandedSection.value === 'manage' : customerManageOpen.value,
  set: (open: boolean) => {
    if (isTrainer.value) expandedSection.value = open ? 'manage' : null
    else customerManageOpen.value = open
  },
})
const manageBusy = ref(false)
const manageStatus = ref('')
const manageAction = ref<'deactivate' | 'request-deletion' | ''>('')
const manageConfirmation = ref('')
const deletionSubmitted = ref(false)
function chooseAccountAction(action: 'deactivate' | 'request-deletion') {
  manageAction.value = action
  manageConfirmation.value = ''
  manageStatus.value = ''
}
async function confirmAccountAction() {
  const action = manageAction.value
  if (!action || manageBusy.value || editingProfileLoading.value || editingProfileSaving.value) return
  const expected = action === 'deactivate' ? 'DESATIVAR' : 'EXCLUIR'
  if (manageConfirmation.value !== expected) return
  const type = editingProfileType.value
  const token = type === 'trainer' ? sessionStorage.getItem('fitpeso-trainer-session') :
    sessionStorage.getItem('fitpeso-customer-session') || sessionStorage.getItem('fitpeso-google-session')
  if (!token) { manageStatus.value = 'Entre novamente para continuar.'; return }
  manageBusy.value = true
  manageStatus.value = ''
  try {
    await manageAccount(type, token, action, expected)
    manageAction.value = ''
    manageConfirmation.value = ''
    if (action === 'deactivate') { logout(); return }
    deletionSubmitted.value = true
    manageStatus.value = 'Solicitação de exclusão registrada. Seus dados ainda não foram excluídos; a solicitação será analisada pelo suporte.'
  } catch (error) {
    manageStatus.value = error instanceof Error ? error.message : 'Não foi possível concluir a operação.'
  } finally { manageBusy.value = false }
}
const referralCode = computed(() => {
  const trainerId = editingProfile.trainerId
  return trainerId && /^[a-f0-9]{32}$/i.test(trainerId) ? 'FP' + trainerId.toUpperCase() : ''
})
const referralLink = computed(() =>
  referralCode.value
    ? `https://fitpeso.com.br/cadastro/personal?ref=${encodeURIComponent(referralCode.value)}`
    : '',
)
const uploadingPhoto = ref(false)
const photoStatus = ref('')
const photoFailed = ref(false)
async function changeProfilePhoto(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || uploadingPhoto.value) return
  photoStatus.value = ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    photoStatus.value = 'Selecione JPG, PNG ou WebP de até 10 MB.'
    return
  }
  const type = editingProfileType.value
  const getToken = () => type === 'trainer'
    ? sessionStorage.getItem('fitpeso-trainer-session') ?? ''
    : sessionStorage.getItem('fitpeso-customer-session') ?? sessionStorage.getItem('fitpeso-google-session') ?? ''
  const token = getToken()
  if (!token) { photoStatus.value = 'Entre novamente para alterar a foto.'; return }
  uploadingPhoto.value = true
  let bitmap: ImageBitmap | undefined
  try {
    bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Não foi possível processar a foto.')
    let imageBase64 = ''
    for (const size of [384, 320, 256, 224, 192, 160, 128]) {
      canvas.width = canvas.height = size
      const side = Math.min(bitmap.width, bitmap.height)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, size, size)
      ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
      for (const quality of [0.85, 0.7, 0.55, 0.4]) {
        const candidate = canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? ''
        if (candidate && candidate.length <= 87380) { imageBase64 = candidate; break }
      }
      if (imageBase64) break
    }
    if (!imageBase64) throw new Error('Não foi possível reduzir o tamanho da foto.')
    const trainerId = editingProfile.trainerId ?? ''
    const url = await uploadAccountPhoto(type, token, imageBase64)
    if (getToken() !== token || editingProfileType.value !== type) return
    customerPhotoUrl.value = url
    if (type === 'trainer') recordSavedTrainerMedia(trainerId, 'googlePhotoUrl', url)
    photoFailed.value = false
    photoStatus.value = 'Foto de perfil atualizada.'
  } catch (error) {
    photoStatus.value = error instanceof Error ? error.message : 'Não foi possível atualizar a foto.'
  } finally {
    bitmap?.close()
    uploadingPhoto.value = false
  }
}
const referralShareStatus = ref('')
async function shareTrainerReferral() {
  if (!referralLink.value) return
  const text = 'Conheça a FitPeso! Cadastre-se como personal trainer pelo meu convite.'
  referralShareStatus.value = ''
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Convite FitPeso', text, url: referralLink.value })
      referralShareStatus.value = 'Convite compartilhado.'
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(referralLink.value)
      referralShareStatus.value = 'Link de convite copiado.'
    } else {
      referralShareStatus.value = 'Copie o endereço acima para convidar seu colega.'
    }
  } catch (error) {
    if (error instanceof Error && error.name !== 'AbortError')
      referralShareStatus.value = 'Não foi possível compartilhar. Copie o link exibido.'
  }
}
</script>

<template>
  <section class="customer-signup" aria-labelledby="page-title">
    <p class="intro">{{ isTrainer ? 'Abra uma seção para atualizar seu perfil. Salve as alterações de cada seção separadamente.' : 'Consulte e atualize as informações do seu cadastro.' }}</p>
    <p v-if="editingProfileLoading" class="status" role="status">Carregando seu cadastro…</p>
    <form v-else-if="editingProfileReady" class="form contact-fields" :class="{ 'trainer-profile-form': isTrainer }" @submit.prevent="!isTrainer && saveMyProfile()">
      <div v-if="isTrainer" class="field-wide qualification-summary" role="status">
        <strong>{{ qualificationLabel(trainerQualificationStatus) }}</strong>
        <small>{{ trainerQualificationStatus === 'APPROVED' ? 'Seu cadastro pode receber novas solicitações de treinamento.' : trainerQualificationStatus === 'INTERN' ? 'Você pode completar e divulgar seu perfil, identificado como estagiário. A contratação autônoma não está disponível.' : 'Informe seu CREF e aguarde a análise administrativa antes de receber novas contratações.' }}</small>
      </div>
      <TrainerCompletionCard v-if="isTrainer && trainerCompletion" :completion="trainerCompletion" :busy="editingProfileSaving || uploadingPhoto || uploadingBanner" @complete="completeNextSection" />
      <ProfileAccordionSection :enabled="isTrainer" section="personal" :completion="sectionCompletion('personal')" title="Dados pessoais" :preview="editingProfile.name" :open="expandedSection === 'personal'" :busy="editingProfileSaving" @toggle="toggleProfileSection('personal')">
      <div class="google-profile-photo field-wide">
        <img v-if="customerPhotoUrl && !photoFailed" :src="customerPhotoUrl" alt="Sua foto de perfil" width="88" height="88" referrerpolicy="no-referrer" @error="photoFailed = true" />
        <div v-else class="profile-photo-placeholder" aria-hidden="true">{{ editingProfile.name.charAt(0).toUpperCase() || '?' }}</div>
        <div class="profile-photo-controls">
          <strong>Foto de perfil</strong>
          <small>A mesma foto é utilizada nos seus perfis.</small>
          <label for="profile-photo-file" class="secondary-button">{{ uploadingPhoto ? 'Enviando foto…' : 'Alterar foto' }}</label>
          <input id="profile-photo-file" type="file" accept="image/jpeg,image/png,image/webp" :disabled="uploadingPhoto || editingProfileSaving" @change="changeProfilePhoto" />
          <small v-if="photoStatus" role="status">{{ photoStatus }}</small>
        </div>
      </div>
      <label class="field field-wide" for="profile-name"
        ><span class="field-label">Nome completo</span>
        <input
          id="profile-name"
          v-model="editingProfile.name"
          type="text"
          autocomplete="name"
          minlength="2"
          maxlength="80"
          required
        />
      </label>
      <label class="field field-wide" for="profile-dob"
        ><span class="field-label">Data de nascimento</span>
        <BirthDatePicker
          id="profile-dob"
          v-model="editingProfile.dateOfBirth"
          name="profileBirthDate"

        />
      </label>
      <label v-if="editingProfileType === 'trainer'" class="field field-wide" for="trainer-profile-sex">
        <span class="field-label">Sexo <span>opcional</span></span>
        <select id="trainer-profile-sex" v-model="editingProfile.sex">
          <option value="" disabled>Informar depois</option>
          <option value="masculino">Masculino</option>
          <option value="feminino">Feminino</option>
        </select>
      </label>
      <template v-if="editingProfileType === 'customer'"><label class="field field-wide" for="profile-sex"><span class="field-label">Sexo</span><select id="profile-sex" v-model="editingProfile.sex" required><option value="" disabled>Selecione o sexo</option><option value="masculino">Masculino</option><option value="feminino">Feminino</option></select></label><label class="field field-wide" for="profile-height"><span class="field-label">Altura (cm)</span><input id="profile-height" v-model.number="editingProfile.heightCm" type="number" inputmode="decimal" min="80" max="250" step="0.1" placeholder="Ex.: 172" /><small>Sua altura é importante para calcular o IMC e outros indicadores da avaliação física.</small></label></template>

        <template #actions>
          <button type="button" class="primary-button field-wide" :disabled="editingProfileSaving || uploadingPhoto || uploadingBanner" @click="saveSection('personal')">{{ editingProfileSaving && lastSaveSection === 'personal' ? 'Salvando…' : 'Salvar seção' }}</button>
          <p v-if="lastSaveSection === 'personal' && editingProfileStatus" class="status" role="status">{{ editingProfileStatus }}</p>
        </template>
      </ProfileAccordionSection>
      <ProfileAccordionSection :enabled="isTrainer" section="contact" :completion="sectionCompletion('contact')" title="Contatos" :preview="editingProfile.whatsapp" :open="expandedSection === 'contact'" :busy="editingProfileSaving" @toggle="toggleProfileSection('contact')">
      <PhoneVerification v-if="editingProfileType === 'customer'"
        :whatsapp="editingProfile.whatsapp"
        :verified="editingProfile.whatsappVerified"
        @verified="openMyProfile" />
      <label v-else class="field field-wide" for="profile-whatsapp"
        ><span class="field-label">WhatsApp confirmado</span>
        <input id="profile-whatsapp" :value="editingProfile.whatsapp" type="tel"
          readonly aria-readonly="true" />
      </label>
      <label class="field field-wide" for="profile-email"
        ><span class="field-label">E-mail</span>
        <input
          id="profile-email"
          :value="editingProfile.email"
          type="email"
          readonly
          aria-readonly="true"
        />
      </label>
      <template v-if="isTrainer">
        <label class="field field-wide" for="profile-instagram"
          ><span class="field-label">Instagram <span>opcional</span></span>
          <input
            id="profile-instagram"
            v-model="editingProfile.instagram"
            type="text"
            maxlength="31"
            placeholder="@usuario"
          />
        </label>
      </template>
      <small class="field-wide">Para alterar WhatsApp ou e-mail, é necessária nova verificação.</small>
        <template #actions>
          <button type="button" class="primary-button field-wide" :disabled="editingProfileSaving || uploadingPhoto || uploadingBanner" @click="saveSection('contact')">{{ editingProfileSaving && lastSaveSection === 'contact' ? 'Salvando…' : 'Salvar seção' }}</button>
          <p v-if="lastSaveSection === 'contact' && editingProfileStatus" class="status" role="status">{{ editingProfileStatus }}</p>
        </template>
      </ProfileAccordionSection>
      <ProfileAccordionSection v-if="isTrainer" :enabled="isTrainer" section="professional" :completion="sectionCompletion('professional')" title="Dados profissionais" :preview="editingProfile.cref" :open="expandedSection === 'professional'" :busy="editingProfileSaving" @toggle="toggleProfileSection('professional')">
        <label class="field field-wide" for="profile-cref"
          ><span class="field-label">Registro CREF <span>opcional</span></span>
          <input
            id="profile-cref"
            v-model="editingProfile.cref"
            type="text"
            maxlength="20"
            autocapitalize="characters"
            placeholder="072573-G/RJ"
          />
        </label>
        <label class="field field-wide">
        <span class="field-label">Graduação</span>
        <select v-if="editingProfile.cref.trim()" v-model="editingProfile.graduacao">
          <option value="graduado">Graduado</option>
          <option value="pos_graduado">Pós-graduado</option>
        </select>
        <input v-else value="Estagiário" readonly />
        <small v-if="!editingProfile.cref.trim()">Sem CREF, o cadastro será classificado como estagiário.</small>
      </label>
        <label class="field field-wide" for="profile-education">
          <span class="field-label">Formação e especializações</span>
          <textarea id="profile-education" v-model="editingProfile.education" maxlength="1500" rows="4" placeholder="Graduação, especializações e certificações" />
        </label>
        <template #actions>
          <button type="button" class="primary-button field-wide" :disabled="editingProfileSaving || uploadingPhoto || uploadingBanner" @click="saveSection('professional')">{{ editingProfileSaving && lastSaveSection === 'professional' ? 'Salvando…' : 'Salvar seção' }}</button>
          <p v-if="lastSaveSection === 'professional' && editingProfileStatus" class="status" role="status">{{ editingProfileStatus }}</p>
        </template>
      </ProfileAccordionSection>
      <ProfileAccordionSection v-if="isTrainer" :enabled="isTrainer" section="locations" :completion="sectionCompletion('locations')" title="Locais de atuação" :preview="editingProfile.cities.join(', ')" :open="expandedSection === 'locations'" :busy="editingProfileSaving" @toggle="toggleProfileSection('locations')">
        <fieldset class="availability-group field-wide">
          <legend>Cidades de atuação</legend>
          <small>Selecione pelo menos uma cidade, mesmo que não atenda em academia.</small>
          <small v-if="activeCitiesError" role="alert">{{ activeCitiesError }} <button type="button" @click="loadActiveCities(true)">Tentar novamente</button></small>
          <div class="public-academy-add">
            <select v-model="cityChoice" aria-label="Adicionar cidade" :disabled="activeCitiesLoading">
              <option value="">Selecione uma cidade</option>
              <option v-for="city in activeCities" :key="city.cityId" :value="city.cityKey" :disabled="editingProfile.cities.includes(city.cityKey)">{{ city.name }}, {{ city.state }}</option>
            </select>
            <button type="button" class="secondary-button" :disabled="!cityChoice || editingProfile.cities.length >= 2" @click="addProfileCity">Adicionar</button>
          </div>
          <div v-for="city in editingProfile.cities" :key="city" class="public-academy-item">
            <span>{{ city }}</span><button type="button" :disabled="editingProfile.cities.length <= 1 || academiesLoading || Boolean(academiesError)" @click="removeProfileCity(city)">Remover</button>
          </div>
          <small>Até duas cidades nesta fase.</small>
          <CityRequestForm @available="useAvailableCity" />
        </fieldset>
        <fieldset class="availability-group field-wide">
            <legend>Academias onde atende (opcional, até 5)</legend>
            <small v-if="academiesError" role="alert">{{ academiesError }}</small>
            <small v-else-if="!academiesLoading && !profileAcademyOptions.length">Nenhuma academia disponível.</small>
            <div class="public-academy-add">
              <select v-model="profileAcademyChoice" aria-label="Selecionar academia">
                <option value="">{{ academiesLoading ? 'Carregando academias…' : 'Selecione uma academia' }}</option>
                <option v-for="option in profileAcademyOptions" :key="option.id" :value="option.id" :disabled="editingProfile.academyIds.includes(option.id)">
                  {{ option.label }} ({{ option.city }})
                </option>
              </select>
              
              <button
                type="button"
                class="secondary-button"
                :disabled="
                  academiesLoading || !!academiesError || !profileAcademyOptions.some(option => option.id === profileAcademyChoice) ||
                  editingProfile.academias.length >= 5 ||
                  !profileAcademyChoice
                "
                @click="
                  () => {
                    addProfileAcademy(profileAcademyChoice)
                  }
                "
              >
                Adicionar
              </button>
            </div>
            <div
              v-for="(gym, index) in editingProfile.academias"
              :key="gym"
              class="public-academy-item"
            >
              <span>{{ gym }}</span><button
                type="button"
                :aria-label="'Remover ' + gym"
                @click="removeProfileAcademy(index)"
              >
                Remover
              </button>
            </div>
            <small>{{ editingProfile.academias.length }}/5 academias</small>
        </fieldset>
        <template #actions>
          <button type="button" class="primary-button field-wide" :disabled="editingProfileSaving || uploadingPhoto || uploadingBanner" @click="saveSection('locations')">{{ editingProfileSaving && lastSaveSection === 'locations' ? 'Salvando…' : 'Salvar seção' }}</button>
          <p v-if="lastSaveSection === 'locations' && editingProfileStatus" class="status" role="status">{{ editingProfileStatus }}</p>
        </template>
      </ProfileAccordionSection>
      <ProfileAccordionSection v-if="isTrainer" :enabled="isTrainer" section="about" :completion="sectionCompletion('about')" title="Sobre mim" :open="expandedSection === 'about'" :busy="editingProfileSaving" @toggle="toggleProfileSection('about')">
        <label class="field field-wide" for="profile-aboutMe">
          <span class="field-label">Apresentação profissional</span>
          <textarea id="profile-aboutMe" v-model="editingProfile.aboutMe" maxlength="1500" rows="4" placeholder="Conte sua trajetória e seus objetivos como profissional" />
        </label>
        <template #actions>
          <button type="button" class="primary-button field-wide" :disabled="editingProfileSaving || uploadingPhoto || uploadingBanner" @click="saveSection('about')">{{ editingProfileSaving && lastSaveSection === 'about' ? 'Salvando…' : 'Salvar seção' }}</button>
          <p v-if="lastSaveSection === 'about' && editingProfileStatus" class="status" role="status">{{ editingProfileStatus }}</p>
        </template>
      </ProfileAccordionSection>
      <ProfileAccordionSection v-if="isTrainer" :enabled="isTrainer" section="work" :completion="sectionCompletion('work')" title="Forma de trabalho" :open="expandedSection === 'work'" :busy="editingProfileSaving" @toggle="toggleProfileSection('work')">
        <label class="field field-wide" for="profile-workingMethod">
          <span class="field-label">Modalidades e metodologia</span>
          <textarea id="profile-workingMethod" v-model="editingProfile.workingMethod" maxlength="1500" rows="4" placeholder="Explique como são os treinos e o acompanhamento" />
        </label>
        <template #actions>
          <button type="button" class="primary-button field-wide" :disabled="editingProfileSaving || uploadingPhoto || uploadingBanner" @click="saveSection('work')">{{ editingProfileSaving && lastSaveSection === 'work' ? 'Salvando…' : 'Salvar seção' }}</button>
          <p v-if="lastSaveSection === 'work' && editingProfileStatus" class="status" role="status">{{ editingProfileStatus }}</p>
        </template>
      </ProfileAccordionSection>
      <ProfileAccordionSection v-if="isTrainer" :enabled="isTrainer" section="pricing" :completion="sectionCompletion('pricing')" title="Valores" :open="expandedSection === 'pricing'" :busy="editingProfileSaving" @toggle="toggleProfileSection('pricing')">
        <label class="field field-wide" for="profile-pricing">
          <span class="field-label">Valores, pacotes e propostas</span>
          <textarea id="profile-pricing" v-model="editingProfile.pricing" maxlength="1500" rows="4" placeholder="Informe como funcionam seus valores e propostas" />
        </label>
        <template #actions>
          <button type="button" class="primary-button field-wide" :disabled="editingProfileSaving || uploadingPhoto || uploadingBanner" @click="saveSection('pricing')">{{ editingProfileSaving && lastSaveSection === 'pricing' ? 'Salvando…' : 'Salvar seção' }}</button>
          <p v-if="lastSaveSection === 'pricing' && editingProfileStatus" class="status" role="status">{{ editingProfileStatus }}</p>
        </template>
      </ProfileAccordionSection>
      <ProfileAccordionSection v-if="isTrainer" :enabled="isTrainer" section="page" :completion="sectionCompletion('page')" title="Minha página profissional" :preview="editingProfile.slug" :open="expandedSection === 'page'" :busy="editingProfileSaving" @toggle="toggleProfileSection('page')">
        <TrainerPageEditor @uploading="uploadingBanner = $event" />
        <template #actions>
          <button type="button" class="primary-button field-wide" :disabled="editingProfileSaving || uploadingPhoto || uploadingBanner" @click="saveSection('page')">{{ editingProfileSaving && lastSaveSection === 'page' ? 'Salvando…' : 'Salvar seção' }}</button>
          <p v-if="lastSaveSection === 'page' && editingProfileStatus" class="status" role="status">{{ editingProfileStatus }}</p>
        </template>
      </ProfileAccordionSection>
      <ProfileAccordionSection v-if="isTrainer" :enabled="isTrainer" section="referrals" title="Indicações" :open="expandedSection === 'referrals'" :busy="editingProfileSaving" @toggle="toggleProfileSection('referrals')">
      <div v-if="editingProfileType === 'trainer' && referralCode" class="field field-wide trainer-referral-panel">
        <strong>Indique a FitPeso para outro personal</strong>
        <small>Seu código de indicação é {{ referralCode }}.</small>
        <label for="trainer-referral-link">Link de convite</label>
        <input id="trainer-referral-link" :value="referralLink" type="text" readonly aria-readonly="true" />
        <button type="button" class="secondary-button" @click="shareTrainerReferral">
          Compartilhar convite
        </button>
        <small v-if="referralShareStatus" role="status">{{ referralShareStatus }}</small>
      </div>
        <p v-if="!referralCode">Seu código de indicação ainda não está disponível.</p>
      </ProfileAccordionSection>
      <button v-if="!isTrainer" class="primary-button field-wide" type="submit" :disabled="editingProfileSaving || uploadingPhoto || uploadingBanner">{{ editingProfileSaving ? 'Salvando…' : 'Salvar alterações' }}</button>
    </form>
    <RequestAccordionItem v-if="editingProfileReady && !editingProfileLoading" :open="manageOpen">
      <template #header>
        <button type="button" class="request-accordion-toggle"  :aria-expanded="manageOpen" aria-controls="manage-account-panel" :disabled="editingProfileSaving || manageBusy" @click="manageOpen = !manageOpen">
          <span class="request-accordion-title">Gerenciar conta</span><span class="request-accordion-preview"></span><span class="request-accordion-chevron" aria-hidden="true"></span>
        </button>
      </template>
      <div v-if="manageOpen" id="manage-account-panel" class="manage-account-panel request-accordion-panel">
        <p>Desative apenas seu perfil atual. Seus dados e histórico serão preservados. Para reativar, fale com o suporte.</p>
        <button type="button" class="secondary-button" :disabled="manageBusy || editingProfileSaving" @click="chooseAccountAction('deactivate')">Desativar cadastro</button>
        <p>A solicitação de exclusão abrange todos os seus perfis e será analisada considerando o histórico e as pendências.</p>
        <button type="button" class="secondary-button account-danger" :disabled="manageBusy || deletionSubmitted" @click="chooseAccountAction('request-deletion')">Solicitar exclusão da conta</button>
        <div v-if="manageAction" class="manage-account-confirm">
          <label for="manage-confirmation">Digite {{ manageAction === 'deactivate' ? 'DESATIVAR' : 'EXCLUIR' }} para confirmar.</label>
          <input id="manage-confirmation" v-model="manageConfirmation" autocomplete="off" :disabled="manageBusy" />
          <button type="button" class="secondary-button account-danger" :disabled="manageBusy || manageConfirmation !== (manageAction === 'deactivate' ? 'DESATIVAR' : 'EXCLUIR')" @click="confirmAccountAction">{{ manageBusy ? 'Processando…' : 'Confirmar' }}</button>
          <button type="button" class="secondary-button" :disabled="manageBusy" @click="manageAction = ''; manageConfirmation = ''">Cancelar</button>
        </div>
        <p v-if="manageStatus" role="status" aria-live="polite">{{ manageStatus }}</p>
      </div>
    </RequestAccordionItem>
    <p v-if="editingProfileStatus && (!isTrainer || !lastSaveSection || !editingProfileReady || expandedSection !== lastSaveSection)" class="status" role="status" aria-live="polite">
      {{ editingProfileStatus }}
    </p>
  </section>
</template>

<style scoped>
.manage-account-panel, .manage-account-confirm { display: grid; gap: 10px; padding: 12px; }
.manage-account-panel p { margin: 0; }
.account-danger { color: #d13b3b; border-color: currentColor; }

.trainer-referral-panel { display: grid; gap: 8px; }
.trainer-referral-panel small { color: var(--muted); }
.google-profile-photo { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.google-profile-photo img { width: 88px; height: 88px; border-radius: 50%; object-fit: cover; border: 1px solid var(--line); }
.google-profile-photo div { display: flex; flex-direction: column; gap: 4px; }
.google-profile-photo small { color: var(--muted); }
.profile-photo-placeholder { width: 88px; height: 88px; border-radius: 50%; background: var(--line); align-items: center; justify-content: center; font-size: 30px; font-weight: 700; }
.profile-photo-controls { flex: 1; min-width: 0; }
.profile-photo-controls input { width: 100%; max-width: 100%; }
.profile-photo-controls label { cursor: pointer; text-align: center; }
.trainer-profile-form { gap: 10px; }
.trainer-profile-form textarea { width: 100%; min-height: 88px; resize: vertical; }
:global(html[data-theme='dark'] .trainer-profile-form textarea) { color: #f4f5f0; background: #1b2720; border-color: #3b4b40; }
.qualification-summary { display:grid; gap:6px; border:1px solid var(--line); border-radius:12px; padding:12px; color:var(--ink); }
.qualification-summary small { color:var(--muted); }
</style>
