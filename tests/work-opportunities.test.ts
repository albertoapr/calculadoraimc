import assert from 'node:assert/strict'
import test from 'node:test'
import { opportunityIsActive, opportunityLifetimeSeconds, parseOpportunity } from '../amplify/functions/imc-submit/work-opportunity-validation'

const full = {
  publicationType: 'full',
  gender: 'any',
  companyName: 'Academia teste',
  modalities: ['Musculação', 'Funcional'],
  contact: 'contato@example.test',
  cityId: 'mesquita',
  neighborhood: 'Centro',
  vacancyTypes: ['Professor', 'Estagiário'],
  weekDays: ['Segunda', 'Sábado'],
  startTime: '06:00',
  endTime: '12:00',
  hourlyRateCents: 2500,
  benefits: ['Vale-transporte'],
}

test('vaga completa aceita professor e estagiário, várias modalidades e dias', () => {
  assert.deepEqual(parseOpportunity(full)?.vacancyTypes, full.vacancyTypes)
  assert.deepEqual(parseOpportunity(full)?.modalities, full.modalities)
  assert.equal(parseOpportunity(full)?.hourlyRateCents, 2500)
})

test('contato simplificado não exige dados da vaga completa', () => {
  const value = parseOpportunity({ publicationType: 'contact', companyName: 'Academia', modalities: ['Funcional'], contact: 'Telefone autorizado' })
  assert.equal(value?.cityId, '')
  assert.equal(value?.hourlyRateCents, null)
  assert.equal(parseOpportunity({ publicationType: 'contact', companyName: 'Academia', modalities: [], contact: 'x' }), null)
})

test('rejeita campos completos inválidos', () => {
  for (const change of [{ vacancyTypes: [] }, { weekDays: ['Outro'] }, { hourlyRateCents: -1 }, { hourlyRateCents: 2.5 }, { startTime: '25:00' }, { contact: '' }, { cityId: '' }]) {
    assert.equal(parseOpportunity({ ...full, ...change }), null)
  }
})

test('expiração ocorre exatamente após sete dias e encerramento é imediato', () => {
  assert.equal(opportunityLifetimeSeconds, 604800)
  assert.equal(opportunityIsActive('ACTIVE', 604800, 604799), true)
  assert.equal(opportunityIsActive('ACTIVE', 604800, 604800), false)
  assert.equal(opportunityIsActive('CLOSED', 604800, 1), false)
})

test('aceita hora-aula ausente ou nula e valida gênero', () => {
  assert.equal(parseOpportunity({ ...full, hourlyRateCents: null })?.hourlyRateCents, null)
  assert.equal(parseOpportunity({ ...full, hourlyRateCents: undefined })?.hourlyRateCents, null)
  for (const gender of ['male', 'female', 'any']) {
    assert.equal(parseOpportunity({ ...full, gender })?.gender, gender)
  }
  assert.equal(parseOpportunity({ ...full, gender: 'invalid' }), null)
  assert.equal(parseOpportunity({ ...full, gender: undefined })?.gender, 'any')
})

test('aceita requisitos, substituição e contatos separados', () => {
  const requirements = ['CREF ativo', 'Experiência', 'Comunicação', 'Proatividade', 'Responsabilidade']
  const value = parseOpportunity({ ...full, contact: '', email: 'vaga@example.test', whatsapp: '(21) 99999-9999', requirements, substituteTeacher: true })
  assert.equal(value?.email, 'vaga@example.test')
  assert.equal(value?.whatsapp, '(21) 99999-9999')
  assert.deepEqual(value?.requirements, requirements)
  assert.equal(value?.substituteTeacher, true)
  assert.equal(parseOpportunity(full)?.email, '')
  assert.deepEqual(parseOpportunity(full)?.requirements, [])
  assert.equal(parseOpportunity(full)?.substituteTeacher, false)
  for (const change of [{ email: 'inválido' }, { whatsapp: 'abc' }, { requirements: ['Outro'] }, { substituteTeacher: 'sim' }]) {
    assert.equal(parseOpportunity({ ...full, ...change }), null)
  }
})
