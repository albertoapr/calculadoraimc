import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculateTrainerCompletion } from '../src/utils/trainerProfileCompletion'
import type { TrainerAccountProfile } from '../src/types/domain'

const full: TrainerAccountProfile = {
  trainerId: 'trainer-1', name: 'Maria Silva', whatsapp: '+5521999999999',
  email: 'maria@example.com', dateOfBirth: '1990-05-10',
  googlePhotoUrl: 'https://example.com/photo.jpg', graduacao: 'graduado',
  cref: '123-G/RJ', education: 'Educação Física', cities: ['Mesquita'],
  aboutMe: 'Experiência com treinamento', workingMethod: 'Treinos presenciais',
  pricing: 'Valores por proposta', slug: 'maria-silva', tagline: 'Treine comigo',
  bannerUpdatedAt: '2026-11-30T00:00:00Z',
}

test('eight sections total 100 points, optional academy, Instagram and sex do not reduce score', () => {
  const result = calculateTrainerCompletion(full)
  assert.deepEqual(result.sections.map(s => s.weight), [15, 10, 20, 20, 10, 10, 5, 10])
  assert.equal(result.percent, 100)
  assert.deepEqual(result.remaining, [])
})

test('empty profile has zero points and identifies incomplete sections', () => {
  const result = calculateTrainerCompletion({ trainerId: 'empty', name: '', whatsapp: '' })
  assert.equal(result.percent, 0)
  assert.equal(result.remaining.length, 8)
})

test('a correctly classified intern can reach 100% without CREF', () => {
  assert.equal(calculateTrainerCompletion({ ...full, graduacao: 'estagiario', cref: '' }).percent, 100)
  assert.equal(calculateTrainerCompletion({ ...full, graduacao: 'graduado', cref: '' }).percent, 90)
  assert.equal(calculateTrainerCompletion({ ...full, graduacao: 'pos_graduado', cref: 'invalid' }).percent, 90)
})

test('partial points are awarded only for valid, nonempty persisted fields', () => {
  const result = calculateTrainerCompletion({ ...full, googlePhotoUrl: '', dateOfBirth: '2024-02-30',
    education: '   ', tagline: '', bannerUpdatedAt: '', pricing: '', email: 'invalid' })
  assert.equal(result.percent, 65)
  assert.deepEqual(result.remaining.map(s => s.id), ['personal', 'contact', 'professional', 'pricing', 'page'])
  assert.equal(result.sections.find(s => s.id === 'personal')?.earned, 5)
})

test('legacy city is accepted but empty or whitespace city is not', () => {
  assert.equal(calculateTrainerCompletion({ ...full, cities: undefined, city: 'Mesquita' }).percent, 100)
  assert.equal(calculateTrainerCompletion({ ...full, cities: ['  '] }).percent, 80)
})
