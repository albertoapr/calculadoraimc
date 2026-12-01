<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import defaultBanner from '../../assets/root-home-personal.jpg'
import RequestAccordionItem from '../../components/RequestAccordionItem.vue'
import { useFitpesoContext } from '../../composables/fitpesoContext'

const { startTrainingRequestForPublicTrainer, publicTrainer, publicTrainerBanner } = useFitpesoContext()
const startingRequest = ref(false)
const requestError = ref('')
const bannerFailed = ref(false)
watch([publicTrainerBanner, () => publicTrainer.value?.trainerId], () => { bannerFailed.value = false; requestError.value = '' })
async function trainWithMe() {
  if (startingRequest.value) return
  startingRequest.value = true
  requestError.value = ''
  try { await startTrainingRequestForPublicTrainer() }
  catch (error) { requestError.value = error instanceof Error ? error.message : 'Não foi possível iniciar a solicitação.' }
  finally { startingRequest.value = false }
}

const sections = [
  { key: 'aboutMe', label: 'Sobre mim', icon: '👤' },
  { key: 'education', label: 'Formação', icon: '🎓' },
  { key: 'workingMethod', label: 'Forma de trabalho', icon: '🏋️' },
  { key: 'pricing', label: 'Valores', icon: '💰' },
] as const

type ProfileSection = (typeof sections)[number]['key']
const expandedSection = ref<ProfileSection | null>(null)
const visibleSections = computed(() => sections.filter(section => Boolean(publicTrainer.value?.[section.key]?.trim())))
watch(() => publicTrainer.value?.trainerId, () => { expandedSection.value = null })

function toggleSection(section: ProfileSection) {
  expandedSection.value = expandedSection.value === section ? null : section
}
</script>

<template>
  <div class="personal-public-page">
    <div class="personal-banner">
      <img :src="publicTrainerBanner && !bannerFailed ? publicTrainerBanner : defaultBanner"
        :alt="publicTrainerBanner && !bannerFailed ? `Banner de ${publicTrainer?.name || 'personal'}` : 'Personal trainer orientando um treino na academia'"
        width="1069" height="594" decoding="async" @error="bannerFailed = true" />
    </div>
    <p v-if="publicTrainer?.tagline" class="personal-subtitle">{{ publicTrainer.tagline }}</p>
    <p v-if="publicTrainer?.graduacao === 'estagiario'" class="personal-subtitle">Estagiário de Educação Física</p>
    <p v-else-if="publicTrainer && !publicTrainer.canBeHired" class="personal-subtitle">Perfil em análise — indisponível para contratação.</p>

    <div v-if="publicTrainer?.canBeHired === true" class="home-actions personal-training-action">
      <div class="home-action">
        <button class="primary-button" type="button" :disabled="startingRequest" @click="trainWithMe">
          {{ startingRequest ? 'Preparando solicitação…' : 'Treine comigo' }}
        </button>
      </div>
    </div>
    <p v-if="requestError" class="status" role="alert">{{ requestError }}</p>

    <div v-if="visibleSections.length" class="personal-info-accordion">
      <RequestAccordionItem
        v-for="section in visibleSections"
        :key="section.key"
        :open="expandedSection === section.key"
      >
        <template #header>
          <h3 class="request-accordion-heading">
            <button
              type="button"
              class="request-accordion-toggle"
              :aria-expanded="expandedSection === section.key"
              :aria-controls="`public-personal-panel-${section.key}`"
              @click="toggleSection(section.key)"
            >
              <span class="request-accordion-icon" aria-hidden="true">{{ section.icon }}</span>
              <span class="request-accordion-title">{{ section.label }}</span>
              <span class="request-accordion-preview"></span>
              <span class="request-accordion-chevron" aria-hidden="true"></span>
            </button>
          </h3>
        </template>
        <div
          v-if="expandedSection === section.key"
          :id="`public-personal-panel-${section.key}`"
          class="request-accordion-panel personal-info-content"
        >
          {{ publicTrainer?.[section.key] }}
        </div>
      </RequestAccordionItem>
    </div>


  </div>
</template>

<style scoped>
.personal-public-page { width: 100%; }
.personal-subtitle { margin: 8px auto 16px; text-align: center; font-size: clamp(16px, 3.8vw, 21px); font-weight: 600; line-height: 1.35; color: var(--muted); }
.personal-banner { width: 100%; aspect-ratio: 1069 / 594; overflow: hidden; border-radius: 10px; background: var(--line); margin-bottom: 18px; }
.personal-banner img { width: 100%; height: 100%; object-fit: cover; display: block; }
.personal-training-action { margin: 12px 0 16px; }
.personal-info-accordion { display: grid; gap: 12px; margin: 12px 0 24px; }
.personal-info-content { white-space: pre-wrap; line-height: 1.55; overflow-wrap: anywhere; }
</style>
