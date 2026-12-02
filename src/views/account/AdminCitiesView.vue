<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useFitpesoContext } from '../../composables/fitpesoContext'
import { listCities, saveCity, listCityRequests, reviewCityRequest, type City, type CityRequest } from '../../services/citiesService'

const { goHomeIgnoringRedirect, loadActiveCities, loadPublicCities } = useFitpesoContext()
const cities = ref<City[]>([])
const requests = ref<CityRequest[]>([])
const requestError = ref('')
const reviewing = ref('')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const editing = ref(false)
const cityId = ref('')
const cityVersion = ref<string>()
const states = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')
const form = reactive({ name: '', state: 'RJ', minimum: '', average: '', active: true })
const real = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const formatPrice = (value: number | null) => value === null ? '—' : real.format(value / 100)
const priceInput = (value: number | null) => value === null ? '' : (value / 100).toFixed(2).replace('.', ',')
const session = () => sessionStorage.getItem('fitpeso-customer-session') ??
  sessionStorage.getItem('fitpeso-google-session') ?? ''

async function refresh() {
  loading.value = true
  error.value = ''
  try {
    cities.value = await listCities('admin', session())
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível carregar as cidades.'
  } finally {
    loading.value = false
  }
}

function edit(city?: City) {
  cityId.value = city?.cityId ?? ''
  cityVersion.value = city?.updatedAt
  form.name = city?.name ?? ''
  form.state = city?.state ?? 'RJ'
  form.minimum = priceInput(city?.minimumHourlyRateCents ?? null)
  form.average = priceInput(city?.averageHourlyRateCents ?? null)
  form.active = city?.active ?? true
  error.value = ''
  notice.value = ''
  editing.value = true
}

function toCents(value: string) {
  const clean = value.trim()
  if (!clean) return null
  if (!/^\d+(?:[,.]\d{1,2})?$/.test(clean)) return Number.NaN
  return Math.round(Number(clean.replace(',', '.')) * 100)
}

async function save() {
  if (saving.value) return
  error.value = ''
  notice.value = ''
  const minimum = toCents(form.minimum)
  const average = toCents(form.average)
  if ([minimum, average].some(price => price !== null && (!Number.isSafeInteger(price) || price <= 0)) ||
      (minimum !== null && average !== null && average < minimum)) {
    error.value = 'Informe preços positivos em reais. A média deve ser igual ou superior ao mínimo.'
    return
  }
  saving.value = true
  try {
    await saveCity({
      name: form.name,
      state: form.state,
      active: form.active,
      updatedAt: cityVersion.value,
      minimumHourlyRateCents: minimum,
      averageHourlyRateCents: average,
    }, session(), cityId.value || undefined)
    editing.value = false
    notice.value = 'Cidade salva.'
    await Promise.all([refresh(), loadActiveCities(true), loadPublicCities(true)])
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível salvar a cidade.'
  } finally {
    saving.value = false
  }
}

async function refreshRequests() {
  requestError.value = ''
  try { requests.value = await listCityRequests(session()) }
  catch (cause) { requestError.value = cause instanceof Error ? cause.message : 'Não foi possível carregar solicitações.' }
}
async function review(request: CityRequest, action: 'approve' | 'reject') {
  if (reviewing.value || !window.confirm((action === 'approve' ? 'Aprovar e disponibilizar ' : 'Rejeitar ') + request.name + ', ' + request.state + '?')) return
  reviewing.value = request.requestId
  requestError.value = ''
  try {
    await reviewCityRequest(request, action, session())
    notice.value = 'Solicitação analisada.'
    await Promise.all([refresh(), refreshRequests(), loadActiveCities(true), loadPublicCities(true)])
  } catch (cause) { requestError.value = cause instanceof Error ? cause.message : 'Não foi possível analisar.' }
  finally { reviewing.value = '' }
}
const statusLabels: Record<CityRequest['status'], string> = {
  PENDING: 'Pendente', REVIEWING: 'Em análise', APPROVED: 'Aprovada', REJECTED: 'Rejeitada', AVAILABLE: 'Disponível', UNAVAILABLE: 'Indisponível',
}
onMounted(() => { void refresh(); void refreshRequests() })
</script>

<template>
  <section aria-labelledby="admin-cities-title">
    <h2 id="admin-cities-title" class="request-form-title">
      <button class="title-back-button" type="button" aria-label="Voltar" @click="goHomeIgnoringRedirect()">&lt;</button>
      Cadastro de cidades
    </h2>

    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="loading" role="status">Carregando cidades…</p>
    <button v-if="error && !editing" type="button" class="secondary-button" @click="refresh">
      Tentar novamente
    </button>

    <form v-if="editing" class="form" @submit.prevent="save">
      <label class="field">
        <span class="field-label">Município</span>
        <input v-model="form.name" required minlength="2" maxlength="80" :readonly="Boolean(cityId)" />
      </label>
      <label class="field">
        <span class="field-label">UF</span>
        <select v-model="form.state" :disabled="Boolean(cityId)">
          <option v-for="state in states" :key="state" :value="state">{{ state }}</option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">Valor mínimo por hora-aula (R$)</span>
        <input v-model="form.minimum" inputmode="decimal" placeholder="Opcional" />
      </label>
      <label class="field">
        <span class="field-label">Valor médio por hora-aula (R$)</span>
        <input v-model="form.average" inputmode="decimal" placeholder="Opcional" />
      </label>
      <label class="field-wide">
        <input v-model="form.active" type="checkbox" />
        Cidade ativa
      </label>
      <div class="field-wide city-actions">
        <button type="submit" class="primary-button" :disabled="saving">
          {{ saving ? 'Salvando…' : 'Salvar cidade' }}
        </button>
        <button type="button" class="secondary-button" :disabled="saving" @click="editing = false">
          Cancelar
        </button>
      </div>
    </form>

    <template v-else>
      <h3>Solicitações de novas cidades</h3>
      <p v-if="requestError" role="alert">{{ requestError }}</p>
      <button type="button" class="secondary-button" :disabled="Boolean(reviewing)" @click="refreshRequests">Atualizar solicitações</button>
      <p v-if="!requests.length && !requestError">Nenhuma solicitação registrada.</p>
      <div v-for="request in requests" :key="request.requestId" class="city-request-row">
        <strong>{{ request.name }}, {{ request.state }}</strong>
        <span>{{ statusLabels[request.status] }}</span>
        <div v-if="request.status === 'PENDING'" class="city-actions">
          <button type="button" class="primary-button" :disabled="Boolean(reviewing)" @click="review(request, 'approve')">Aprovar</button>
          <button type="button" class="secondary-button" :disabled="Boolean(reviewing)" @click="review(request, 'reject')">Rejeitar</button>
        </div>
      </div>
      <h3>Cidades cadastradas</h3>
      <button type="button" class="primary-button" :disabled="loading || saving" @click="edit()">
        Nova cidade
      </button>
      <div v-if="cities.length" class="city-table">
        <table aria-label="Cidades cadastradas e valores por hora-aula">
          <thead><tr><th>Cidade</th><th>Status</th><th>Mínimo/h</th><th>Média/h</th><th>Ações</th></tr></thead>
          <tbody>
            <tr v-for="city in cities" :key="city.cityId">
              <th scope="row">{{ city.name }}, {{ city.state }}</th>
              <td>{{ city.active ? 'Ativa' : 'Inativa' }}</td>
              <td>{{ formatPrice(city.minimumHourlyRateCents) }}</td>
              <td>{{ formatPrice(city.averageHourlyRateCents) }}</td>
              <td>
                <button type="button" class="secondary-button" :aria-label="'Editar ' + city.name" @click="edit(city)">Editar</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>

<style scoped>
.city-request-row { display: grid; gap: 6px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.city-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.city-table {
  margin-top: 16px;
  overflow-x: auto;
}
.city-table table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}
.city-table th,
.city-table td {
  padding: 8px;
  border-bottom: 1px solid currentColor;
}
</style>
