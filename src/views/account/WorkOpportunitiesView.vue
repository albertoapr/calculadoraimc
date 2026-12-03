<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { listCities, type City } from '../../services/citiesService'
import { changeWorkOpportunity, listWorkOpportunities, saveWorkOpportunity, reviewWorkOpportunity, type OpportunityDraft, type WorkOpportunity } from '../../services/workOpportunitiesService'

const props = defineProps<{ publish: boolean; signedIn: boolean; admin: boolean }>()
const router = useRouter()
const days = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
const types = ['Professor', 'Estagiário']
const requirementOptions = ['CREF ativo', 'Experiência', 'Comunicação', 'Proatividade', 'Responsabilidade']
const benefitOptions = ['Carteira assinada', 'Vale-transporte', 'Vale-alimentação', 'Vale-refeição', 'Plano de saúde']
const empty = (): OpportunityDraft => ({
  publicationType: 'full', gender: 'any', companyName: '', modalities: [], contact: '', email: '', whatsapp: '', requirements: [], substituteTeacher: false, cityId: '',
  neighborhood: '', vacancyTypes: [], weekDays: [], startTime: '', endTime: '',
  hourlyRateCents: null, benefits: [], description: '',
})
const draft = ref(empty())
const editingId = ref('')
const modalityInput = ref('')
const otherBenefits = ref('')
const rate = ref<number | string | null>(null)
const cities = ref<City[]>([])
const entries = ref<WorkOpportunity[]>([])
const mine = ref(false)
const pending = ref(false)
const betaLink = 'https://wa.me/5521971118383?text=' + encodeURIComponent('/oportunidade')
function login() { void router.push({ path: '/entrar', query: { returnTo: '/oportunidades' } }) }
const filterCity = ref('')
const filterType = ref('')
const filterModality = ref('')
const busy = ref(false)
const loading = ref(false)
const error = ref('')
const message = ref('')
const now = ref(Math.floor(Date.now() / 1000))
let timer: ReturnType<typeof setInterval> | undefined
let generation = 0
const normalize = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const active = (v: WorkOpportunity) => v.status === 'ACTIVE' && v.expiresAt > now.value
const filtered = computed(() => entries.value.filter(v => (pending.value || mine.value || active(v)) &&
  (!filterCity.value || v.cityId === filterCity.value) &&
  (!filterType.value || v.vacancyTypes.includes(filterType.value)) &&
  (!filterModality.value || v.modalities.some(m => normalize(m).includes(normalize(filterModality.value.trim()))))))
const money = (cents: number | null) => cents === null ? '' : (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const genderLabel = (gender: OpportunityDraft['gender']) => gender === 'male' ? 'Homem' : gender === 'female' ? 'Mulher' : 'Indiferente'
const remaining = (v: WorkOpportunity) => v.status === 'PENDING' ? 'Aguardando aprovação' : v.status === 'REJECTED' ? 'Não aprovada' : v.status === 'CLOSED' ? 'Encerrada' : !active(v) ? 'Expirada' :
  'Expira em ' + Math.ceil((v.expiresAt - now.value) / 86400) + ' dia(s)'
function reset() {
  draft.value = empty()
  editingId.value = ''
  modalityInput.value = ''
  otherBenefits.value = ''
  rate.value = null
}
async function loadCities() {
  try { cities.value = (await listCities('registration')).filter(c => c.active) }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'Não foi possível carregar cidades.' }
}
async function load() {
  const version = ++generation
  loading.value = true
  error.value = ''
  entries.value = []
  try {
    const values = await listWorkOpportunities(mine.value, pending.value)
    if (version === generation) entries.value = values
  } catch (cause) {
    if (version === generation) error.value = cause instanceof Error ? cause.message : 'Erro ao carregar.'
  } finally { if (version === generation) loading.value = false }
}
function openNew() {
  reset()
  void router.push('/oportunidades/divulgar')
}
function edit(v: WorkOpportunity) {
  draft.value = { ...empty(), ...v, requirements: [...(v.requirements ?? [])], modalities: [...v.modalities], vacancyTypes: [...v.vacancyTypes], weekDays: [...v.weekDays], benefits: v.benefits.filter(b => benefitOptions.includes(b)) }
  modalityInput.value = v.modalities.join(', ')
  otherBenefits.value = v.benefits.filter(b => !benefitOptions.includes(b)).join(', ')
  rate.value = v.hourlyRateCents === null ? null : v.hourlyRateCents / 100
  editingId.value = v.opportunityId
  void router.push('/oportunidades/divulgar')
}
const split = (v: string) => [...new Set(v.split(',').map(s => s.trim()).filter(Boolean))]
async function save() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    const body = { ...draft.value, modalities: split(modalityInput.value),
      benefits: [...new Set([...draft.value.benefits, ...split(otherBenefits.value)])],
      hourlyRateCents: rate.value === null || rate.value === '' ? null : Math.round(Number(rate.value) * 100) }
    if (!body.contact && !body.email && !body.whatsapp) throw new Error('Informe pelo menos um meio de contato.')
    if (!body.modalities.length) throw new Error('Informe pelo menos uma modalidade.')
    if (body.publicationType === 'full' && (!body.vacancyTypes.length || !body.weekDays.length)) throw new Error('Selecione o tipo de vaga e os dias da semana.')
    await saveWorkOpportunity(body, editingId.value || undefined)
    message.value = editingId.value ? 'Divulgação atualizada e enviada para aprovação.' : 'Oportunidade enviada para aprovação.'
    reset()
    mine.value = true
    await router.push('/oportunidades')
  } catch (cause) { error.value = cause instanceof Error ? cause.message : 'Erro ao salvar.' }
  finally { busy.value = false }
}
async function change(v: WorkOpportunity, action: 'close' | 'republish') {
  if (busy.value || (action === 'close' && !window.confirm('Encerrar esta oportunidade?'))) return
  busy.value = true
  error.value = ''
  try {
    const updated = await changeWorkOpportunity(v.opportunityId, action)
    entries.value = entries.value.map(e => e.opportunityId === updated.opportunityId ? updated : e)
    message.value = action === 'close' ? 'Oportunidade encerrada.' : 'Oportunidade enviada para nova aprovação.'
  } catch (cause) { error.value = cause instanceof Error ? cause.message : 'Erro ao alterar.' }
  finally { busy.value = false }
}
function selectTab(value: boolean) {
  filterCity.value = ''
  filterType.value = ''
  filterModality.value = ''
  pending.value = false
  mine.value = value
  void load()
}
async function review(v: WorkOpportunity, decision: 'approve' | 'reject') {
  if (busy.value) return
  busy.value = true
  try { await reviewWorkOpportunity(v.opportunityId, decision); await load() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'Erro ao revisar.' }
  finally { busy.value = false }
}
function showPending() { mine.value = false; pending.value = true; void load() }
const interestMessage = 'Achei essa oportunidade de trabalho na fitpeso.com.br, tenho interesse. Gostaria de saber mais informações sobre a vaga.'
function whatsappLink(contact: string) {
  if (!/^[+()\d .-]+$/.test(contact)) return ''
  const digits = contact.replace(/\D/g, '')
  const number = /^[1-9]\d{9,10}$/.test(digits) ? '55' + digits : /^55[1-9]\d{9,10}$/.test(digits) ? digits : ''
  return number ? 'https://wa.me/' + number + '?text=' + encodeURIComponent(interestMessage) : ''
}
function contactLink(contact: string) {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) return 'mailto:' + contact
  return whatsappLink(contact)
}
async function share(v: WorkOpportunity) {
  const text = [v.companyName, v.city, v.neighborhood, v.vacancyTypes.join(' / '), 'Gênero: ' + genderLabel(v.gender), v.modalities.join(', '),
    v.weekDays.join(', '), v.startTime && v.endTime ? v.startTime + '–' + v.endTime : '',
    money(v.hourlyRateCents), v.benefits.join(', '), v.substituteTeacher ? 'Professor substituto' : '',
    v.requirements?.length ? 'Requisitos: ' + v.requirements.join(', ') : '', v.description,
    'https://fitpeso.com.br/oportunidades',
    'Oportunidade FitPeso — válida até ' + new Date(v.expiresAt * 1000).toLocaleDateString('pt-BR')].filter(Boolean).join('\n')
  try {
    if (navigator.share) await navigator.share({ text })
    else if (navigator.clipboard) { await navigator.clipboard.writeText(text); message.value = 'Oportunidade copiada.' }
    else throw new Error('Compartilhamento indisponível neste navegador.')
  } catch (cause) { if (!(cause instanceof Error && cause.name === 'AbortError')) error.value = 'Não foi possível compartilhar.' }
}
watch(() => props.publish, (value) => {
  error.value = ''
  if (value) ++generation
  else { reset(); void load() }
})
watch(mine, () => { if (!props.publish) void load() })
onMounted(() => {
  void loadCities()
  if (!props.publish) void load()
  timer = setInterval(() => { now.value = Math.floor(Date.now() / 1000) }, 1000)
})
onBeforeUnmount(() => { ++generation; if (timer) clearInterval(timer) })
</script>

<template>
  <section class="opportunities">
    <p v-if="error" class="status" role="alert">{{ error }}</p>
    <p v-if="message" class="status" role="status">{{ message }}</p>
    <form v-if="publish" class="opportunity-form" @submit.prevent="save">
      <h2 v-if="editingId">Editar divulgação</h2>
      <label>Tipo de divulgação
        <select v-model="draft.publicationType">
          <option value="full">Vaga completa</option>
          <option value="contact">Apenas repassar contato</option>
        </select>
      </label>
      <label>Nome da empresa <input v-model.trim="draft.companyName" required maxlength="120" /></label>
      <label>Modalidades (separe por vírgulas)
        <input v-model="modalityInput" required maxlength="500" placeholder="Musculação, funcional, natação" />
      </label>
      <label>Contato para informações
        <input v-model.trim="draft.contact" maxlength="200" placeholder="Telefone ou outras informações de contato" />
      </label>
      <label>WhatsApp da vaga
        <input v-model.trim="draft.whatsapp" type="tel" maxlength="30" placeholder="(21) 99999-9999" />
      </label>
      <label>E-mail da vaga (opcional)
        <input v-model.trim="draft.email" type="email" maxlength="254" placeholder="contato@academia.com.br" />
      </label>
      <label class="choice"><input v-model="draft.substituteTeacher" type="checkbox" /> Professor substituto</label>
      <fieldset><legend>Requisitos da vaga</legend>
        <label v-for="requirement in requirementOptions" :key="requirement" class="choice"><input v-model="draft.requirements" type="checkbox" :value="requirement" />{{ requirement }}</label>
      </fieldset>
      <label>Gênero da vaga
        <select v-model="draft.gender" required>
          <option value="any">Indiferente</option>
          <option value="male">Homem</option>
          <option value="female">Mulher</option>
        </select>
      </label>
      <template v-if="draft.publicationType === 'full'">
        <label>Cidade
          <select v-model="draft.cityId" required>
            <option value="" disabled>Selecione a cidade</option>
            <option v-for="city in cities" :key="city.cityId" :value="city.cityId">{{ city.name }}, {{ city.state }}</option>
          </select>
        </label>
        <label>Bairro <input v-model.trim="draft.neighborhood" required maxlength="120" /></label>
        <fieldset><legend>Vaga para</legend>
          <label v-for="type in types" :key="type" class="choice"><input v-model="draft.vacancyTypes" type="checkbox" :value="type" />{{ type }}</label>
        </fieldset>
        <fieldset><legend>Dias da semana</legend>
          <label v-for="day in days" :key="day" class="choice"><input v-model="draft.weekDays" type="checkbox" :value="day" />{{ day }}</label>
        </fieldset>
        <label>Horário inicial <input v-model="draft.startTime" type="time" required /></label>
        <label>Horário final <input v-model="draft.endTime" type="time" required /></label>
        <label>Valor da hora-aula (R$) — opcional <input v-model.number="rate" type="number" min="0.01" max="1000000" step="0.01" /></label>
        <fieldset><legend>Benefícios</legend>
          <label v-for="benefit in benefitOptions" :key="benefit" class="choice"><input v-model="draft.benefits" type="checkbox" :value="benefit" />{{ benefit }}</label>
          <label>Outros (separe por vírgulas) <input v-model="otherBenefits" maxlength="500" /></label>
        </fieldset>
        <label>Informações adicionais <textarea v-model.trim="draft.description" maxlength="1000" rows="3" /></label>
      </template>
      <p>{{ editingId ? 'Editar não altera a validade.' : 'Após aprovação administrativa, a divulgação ficará ativa por sete dias corridos.' }} Publique apenas contatos autorizados.</p>
      <button class="primary-button" type="submit" :disabled="busy">{{ busy ? 'Salvando…' : editingId ? 'Salvar alterações' : 'Enviar para aprovação' }}</button>
      <RouterLink class="secondary-button" to="/oportunidades">Cancelar</RouterLink>
    </form>
    <template v-else>
      <button v-if="signedIn" class="primary-button" type="button" @click="openNew">Divulgar oportunidade</button>
      <a v-if="signedIn" class="secondary-button" :href="betaLink" target="_blank" rel="noopener noreferrer">Divulgar pela Beta (enviar post ou texto)</a>
      <div v-if="signedIn || admin" class="opportunity-tabs">
        <button class="secondary-button" :aria-pressed="!mine && !pending" type="button" @click="selectTab(false)">Disponíveis</button>
        <button v-if="signedIn" class="secondary-button" :aria-pressed="mine" type="button" @click="selectTab(true)">Minhas divulgações</button>
        <button v-if="admin" class="secondary-button" type="button" :aria-pressed="pending" @click="showPending">Aprovar divulgações</button>
      </div>
      <label>Cidade <select v-model="filterCity"><option value="">Todas</option><option v-for="city in cities" :key="city.cityId" :value="city.cityId">{{ city.name }}, {{ city.state }}</option></select></label>
      <label v-if="signedIn || admin">Tipo de vaga <select v-model="filterType"><option value="">Todos</option><option v-for="type in types" :key="type">{{ type }}</option></select></label>
      <label v-if="signedIn || admin">Modalidade <input v-model="filterModality" placeholder="Buscar modalidade" /></label>
      <button v-if="signedIn || admin" class="secondary-button" type="button" :disabled="loading || busy" @click="load">Atualizar</button>
      <p v-if="loading" role="status">Carregando oportunidades…</p>
      <p v-else-if="!filtered.length && !error">Nenhuma oportunidade encontrada.</p>
      <article v-for="v in filtered" :key="v.opportunityId" class="customer-request-card opportunity-card">
        <details class="opportunity-accordion">
          <summary class="opportunity-summary">
            <span class="opportunity-summary-copy">
              <strong class="opportunity-company">{{ v.companyName }}</strong>
              <span v-if="v.city">{{ v.city }}{{ v.neighborhood ? ' — ' + v.neighborhood : '' }}</span>
              <span>{{ v.publicationType === 'contact' ? 'Compartilhamento de contato' : v.vacancyTypes.join(' / ') }}</span>
              <small>{{ remaining(v) }}</small>
            </span>
            <svg class="opportunity-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </summary>
          <div class="opportunity-details">
            <p>Gênero: {{ genderLabel(v.gender) }}</p>
            <p>Modalidades: {{ v.modalities.join(', ') }}</p>
            <template v-if="v.publicationType === 'full'">
              <p>Dias: {{ v.weekDays.join(', ') }}</p>
              <p>Horário: {{ v.startTime }} às {{ v.endTime }}</p>
              <p>Hora-aula: {{ money(v.hourlyRateCents) || 'Não informado' }}</p>
              <p>Benefícios: {{ v.benefits.join(', ') || 'Não informado' }}</p>
              <p v-if="v.description">{{ v.description }}</p>
            </template>
            <p v-if="v.substituteTeacher">Professor substituto</p>
            <p>Requisitos: {{ v.requirements?.join(', ') || 'Não informado' }}</p>
            <p v-if="pending && v.sourceText">Original: {{ v.sourceText }}</p>
            <p v-if="(signedIn || pending) && v.contact">Contato: {{ v.contact }}</p>
            <p v-if="(signedIn || pending) && v.whatsapp">WhatsApp: {{ v.whatsapp }}</p>
            <p v-if="(signedIn || pending) && v.email">E-mail: {{ v.email }}</p>
            <a v-if="signedIn && active(v) && whatsappLink(v.whatsapp || v.contact)" class="secondary-button" :href="whatsappLink(v.whatsapp || v.contact)" target="_blank" rel="noopener noreferrer">Tenho interesse — WhatsApp</a>
            <a v-if="signedIn && active(v) && v.email" class="secondary-button" :href="'mailto:' + v.email">Enviar e-mail</a>
            <a v-else-if="signedIn && active(v) && contactLink(v.contact).startsWith('mailto:')" class="secondary-button" :href="contactLink(v.contact)">Enviar e-mail</a>
            <button v-if="active(v) && !signedIn" class="primary-button" type="button" @click="login">Entrar para se candidatar</button>
            <button v-if="active(v)" class="secondary-button" type="button" @click="share(v)">Compartilhar</button>
            <template v-if="pending && admin">
              <button class="primary-button" type="button" :disabled="busy" @click="review(v, 'approve')">Aprovar e publicar</button>
              <button class="secondary-button" type="button" :disabled="busy" @click="review(v, 'reject')">Rejeitar</button>
            </template>
            <template v-if="v.mine">
              <button v-if="active(v) || v.status === 'PENDING'" class="secondary-button" type="button" :disabled="busy" @click="edit(v)">Editar</button>
              <button v-if="active(v) || v.status === 'PENDING'" class="secondary-button" type="button" :disabled="busy" @click="change(v, 'close')">Encerrar</button>
              <button v-else class="secondary-button" type="button" :disabled="busy" @click="change(v, 'republish')">Republicar por 7 dias</button>
            </template>
          </div>
        </details>
      </article>
    </template>
  </section>
</template>

<style scoped>
.opportunities, .opportunity-form, .opportunity-card { display: grid; gap: 12px; min-width: 0; }
.opportunities label { display: grid; gap: 6px; color: var(--ink); }
.opportunities input:not([type='checkbox']), .opportunities select, .opportunities textarea {
  width: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--line);
  border-radius: 8px; background: transparent; color: var(--ink); font: inherit;
}
.opportunities fieldset { border: 1px solid var(--line); border-radius: 8px; padding: 12px; }
.opportunities .choice { display: flex; align-items: center; gap: 8px; padding: 5px 0; }
.opportunity-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.opportunity-tabs [aria-pressed='true'] { border: 2px solid var(--blue); }
.opportunity-card p { margin: 0; overflow-wrap: anywhere; }
.opportunity-card { margin: 0; padding: 0; }
.opportunity-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  padding: 14px 16px;
  list-style: none;
  cursor: pointer;
  border-radius: 14px;
}
.opportunity-summary::-webkit-details-marker { display: none; }
.opportunity-summary::marker { content: ''; }
.opportunity-summary:focus-visible { outline: 2px solid var(--blue); outline-offset: -3px; }
.opportunity-summary-copy { display: grid; gap: 4px; min-width: 0; overflow-wrap: anywhere; }
.opportunity-company { font-size: 18px; line-height: 1.25; }
.opportunity-summary-copy > span, .opportunity-summary-copy > small { color: var(--muted); }
.opportunity-chevron { width: 22px; height: 22px; flex: none; color: var(--blue); }
.opportunity-accordion[open] .opportunity-chevron { transform: rotate(180deg); }
.opportunity-details {
  display: grid;
  gap: 12px;
  min-width: 0;
  padding: 14px 16px 16px;
  border-top: 1px solid var(--line);
}
</style>
