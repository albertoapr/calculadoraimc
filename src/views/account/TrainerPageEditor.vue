<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import defaultBanner from '../../assets/root-home-personal.jpg'
import { getRequestApiEndpoint } from '../../services/api'
import { trainerPublicPath } from '../../utils/trainerPageLinks'
import { useFitpesoContext } from '../../composables/fitpesoContext'
import { uploadTrainerBanner } from '../../services/accountProfileService'
import { getPublicTrainerBanner } from '../../services/profissionaisService'

const { editingProfile, recordSavedTrainerMedia, savedTrainerSlug } = useFitpesoContext()
const publicPath = computed(() => trainerPublicPath(savedTrainerSlug.value))
const publicLink = computed(() => publicPath.value ? window.location.origin + publicPath.value : '')
const shareLink = ref('')
const shareStatus = ref('')
const shareLoading = ref(false)
let shareGeneration = 0
watch(publicPath, async path => {
  const generation = ++shareGeneration
  shareLink.value = ''
  shareStatus.value = ''
  shareLoading.value = Boolean(path)
  if (!path) return
  try {
    const endpoint = await getRequestApiEndpoint()
    if (generation === shareGeneration) shareLink.value = endpoint + '/api/trainers/share/' + encodeURIComponent(savedTrainerSlug.value)
  } catch {
    if (generation === shareGeneration) shareStatus.value = 'Não foi possível preparar a prévia. Você pode copiar o endereço público abaixo.'
  } finally { if (generation === shareGeneration) shareLoading.value = false }
}, { immediate: true })
const shareTarget = computed(() => shareLink.value || publicLink.value)
const whatsappShare = computed(() => shareTarget.value ? 'https://wa.me/?text=' + encodeURIComponent('Conheça minha página profissional na FitPeso: ' + shareTarget.value) : '')
async function copyPageLink() {
  if (!shareTarget.value) return
  try {
    await navigator.clipboard.writeText(shareTarget.value)
    shareStatus.value = 'Link copiado.'
  } catch { shareStatus.value = 'Copie o link exibido abaixo.' }
}
const emit = defineEmits<{ uploading: [value: boolean] }>()
const uploading = ref(false)
const uploadError = ref('')
const preview = ref('')
let previewGeneration = 0

watch(
  () => [editingProfile.trainerId, editingProfile.bannerUpdatedAt] as const,
  async ([trainerId, bannerUpdatedAt]) => {
    const current = ++previewGeneration
    preview.value = ''
    if (!trainerId || !bannerUpdatedAt) return
    try {
      const photo = await getPublicTrainerBanner(trainerId)
      if (current === previewGeneration) preview.value = photo
    } catch {
      // The text profile remains editable even when the banner is unavailable.
    }
  },
  { immediate: true },
)

async function handleBannerFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  uploadError.value = ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    uploadError.value = 'Selecione JPG, PNG ou WebP de até 10 MB.'
    return
  }
  uploading.value = true
  emit('uploading', true)
  const trainerId = editingProfile.trainerId ?? ''
  try {
    const token = sessionStorage.getItem('fitpeso-trainer-session') ?? ''
    if (!token) throw new Error('Entre como personal para enviar a foto.')
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = 1069
    canvas.height = 594
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Não foi possível processar a imagem.')
    const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height)
    const width = bitmap.width * scale
    const height = bitmap.height * scale
    ctx.drawImage(bitmap, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)
    bitmap.close()
    let dataUrl = ''
    for (const quality of [0.85, 0.7, 0.55, 0.4]) {
      dataUrl = canvas.toDataURL('image/jpeg', quality)
      if ((dataUrl.length - 23) * 0.75 <= 980_000) break
    }
    const imageBase64 = dataUrl.split(',')[1] ?? ''
    if (!imageBase64 || imageBase64.length * 0.75 > 1_000_000)
      throw new Error('A imagem ficou muito grande após o ajuste. Escolha outra foto.')
    const bannerUpdatedAt = await uploadTrainerBanner(token, imageBase64)
    if (sessionStorage.getItem('fitpeso-trainer-session') !== token || editingProfile.trainerId !== trainerId) return
    recordSavedTrainerMedia(trainerId, 'bannerUpdatedAt', bannerUpdatedAt)
    previewGeneration += 1
    editingProfile.bannerUpdatedAt = bannerUpdatedAt
    preview.value = dataUrl
    uploadError.value = ''
  } catch (error) {
    uploadError.value = error instanceof Error ? error.message : 'Falha no envio da foto.'
  } finally {
    uploading.value = false
    emit('uploading', false)
  }
}
</script>

<template>
  <fieldset class="trainer-page-editor field-wide">
    <legend>Personalize sua página profissional</legend>
    <label class="field field-wide" for="personal-slug">
      <span class="field-label">Endereço do perfil</span>
      <input id="personal-slug" v-model.trim="editingProfile.slug" type="text" maxlength="40"
        autocapitalize="none" autocomplete="off" placeholder="joao-personal" />
      <small>{{ publicLink || 'O endereço público será disponibilizado após salvar.' }}</small>
      <small v-if="savedTrainerSlug && editingProfile.slug !== savedTrainerSlug">Salve o novo endereço antes de compartilhá-lo.</small>
      <small>Use de 3 a 40 letras minúsculas, números ou hífens. Endereços antigos continuam vinculados ao seu perfil. Clique em Salvar seção.</small>
    </label>
    <label class="field field-wide" for="personal-tagline">
      <span class="field-label">Frase de apresentação</span>
      <input id="personal-tagline" v-model="editingProfile.tagline" type="text" maxlength="140"
        placeholder="Ex.: Seu progresso começa com o primeiro passo" />
      <small>Será exibida abaixo do título Nome Personal Trainer.</small>
    </label>

    <div class="field field-wide">
      <span class="field-label">Foto de capa (banner)</span>
      <div class="trainer-banner-preview">
        <img :src="preview || defaultBanner" alt="Prévia da foto de capa profissional" width="1069" height="594" />
      </div>
      <label class="trainer-banner-upload" for="personal-banner-upload">
        {{ uploading ? 'Enviando foto…' : preview ? 'Trocar foto' : 'Selecionar foto' }}
      </label>
      <input id="personal-banner-upload" type="file" accept="image/jpeg,image/png,image/webp"
        :disabled="uploading" @change="handleBannerFile" />
      <small>JPG, PNG ou WebP até 10 MB. A imagem será ajustada para 1069 × 594 pixels e salva separadamente.</small>
      <p v-if="uploadError" class="status" role="alert">{{ uploadError }}</p>
    </div>

    <div v-if="publicLink" class="field field-wide trainer-page-share">
      <span class="field-label">Divulgue sua página</span>
      <a class="secondary-button" :href="publicLink" target="_blank" rel="noopener noreferrer">Visualizar minha página</a>
      <a v-if="!shareLoading && whatsappShare" class="primary-button" :href="whatsappShare" target="_blank" rel="noopener noreferrer">Compartilhar minha página no WhatsApp</a>
      <label for="trainer-public-share-link">Link para compartilhar</label>
      <input id="trainer-public-share-link" :value="shareTarget" readonly @focus="($event.target as HTMLInputElement).select()" />
      <button type="button" class="secondary-button" :disabled="shareLoading || !shareTarget" @click="copyPageLink">Copiar link</button>
      <small v-if="shareLoading">Preparando link de compartilhamento…</small>
      <small v-if="shareStatus" role="status">{{ shareStatus }}</small>
      <small>Use o link de compartilhamento para incluir a prévia do seu perfil. A visualização abre a página publicada, sem rascunhos.</small>
    </div>
  </fieldset>
</template>

<style scoped>
.trainer-page-editor { display: grid; gap: 14px; min-width: 0; width: 100%; padding: 16px; border: 1px solid var(--line); border-radius: 10px; }
.trainer-page-editor legend { padding: 0 8px; font-weight: 700; }
.trainer-banner-preview { width: 100%; aspect-ratio: 1069 / 594; border-radius: 8px; overflow: hidden; margin: 8px 0; }
.trainer-banner-preview img { display: block; width: 100%; height: 100%; object-fit: cover; }
.trainer-banner-upload { display: inline-block; cursor: pointer; margin-top: 8px; font-weight: 700; }
.trainer-page-editor textarea { min-height: 88px; resize: vertical; width: 100%; }
.trainer-page-share { display:grid; gap:10px; }
.trainer-page-share a { text-decoration:none; text-align:center; }
.trainer-page-share input { min-width:0; width:100%; }
</style>
