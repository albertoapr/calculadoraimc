import { computed, ref, watch } from 'vue'
import type { Router } from 'vue-router'
import { getPublicTrainerProfile, getPublicTrainerBanner, type PublicTrainer } from '../services/profissionaisService'

function trainerIdFromPath(path: string) {
  const match = path.match(/^\/p\/([^/]+)\/?$/)
  if (!match) return ''
  try {
    const id = decodeURIComponent(match[1]).trim()
    return /^[A-Za-z0-9_-]{1,80}$/.test(id) ? id : ''
  } catch {
    return ''
  }
}

function trainerSlugFromPath(path: string) {
  const match = path.match(/^\/personal\/([^/]+)\/?$/)
  if (!match) return ''
  try {
    const slug = decodeURIComponent(match[1]).trim().toLowerCase()
    return /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug) ? slug : ''
  } catch {
    return ''
  }
}

export function usePublicTrainerProfile(router: Router) {
  const trainerId = computed(() => trainerIdFromPath(router.currentRoute.value.path))
  const trainerSlug = computed(() => trainerSlugFromPath(router.currentRoute.value.path))
  const personalName = ref('FitPeso')
  const publicTrainer = ref<PublicTrainer | null>(null)
  const publicTrainerBanner = ref('')
  const personalBrandFirstName = computed(() =>
    personalName.value.endsWith(' Personal Trainer')
      ? personalName.value.slice(0, -' Personal Trainer'.length)
      : '',
  )
  const trainerProfileFailed = ref(false)
  let lookupId = 0

  async function loadTrainerProfile() {
    const currentLookup = ++lookupId
    personalName.value = 'FitPeso'
    publicTrainer.value = null
    publicTrainerBanner.value = ''
    trainerProfileFailed.value = false
    if (!trainerId.value && !trainerSlug.value) return
    try {
      const trainer = await getPublicTrainerProfile(
        trainerSlug.value ? { slug: trainerSlug.value } : { trainerId: trainerId.value },
      )
      const name = typeof trainer.name === 'string' ? trainer.name.trim() : ''
      if (!name) throw new Error('Invalid trainer profile')
      if (currentLookup !== lookupId) return
      if (trainerSlug.value && trainer.slug !== trainerSlug.value && /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(trainer.slug)) {
        const route = router.currentRoute.value
        await router.replace({ path: '/personal/' + trainer.slug, query: route.query, hash: route.hash })
        if (currentLookup !== lookupId) return
      }
      personalName.value = `${name.split(/\s+/)[0]} ${trainer.graduacao === 'estagiario' ? 'Estagiário' : 'Personal Trainer'}`
      publicTrainer.value = trainer
      if (trainer.trainerId && trainer.bannerUpdatedAt) {
        try {
          const image = await getPublicTrainerBanner(trainer.trainerId)
          if (currentLookup === lookupId) publicTrainerBanner.value = image
        } catch { /* A página continua disponível sem a foto. */ }
      }
    } catch {
      if (currentLookup === lookupId) trainerProfileFailed.value = true
    }
  }

  watch([trainerId, trainerSlug], () => void loadTrainerProfile(), { immediate: true })

  return {
    trainerIdFromPath: trainerId,
    trainerSlugFromPath: trainerSlug,
    personalBrandFirstName,
    publicTrainer,
    publicTrainerBanner,
    trainerProfileFailed,
  }
}
