import { test } from 'node:test'
import assert from 'node:assert/strict'
import { useAccountProfile } from '../src/composables/useAccountProfile'
import type { CustomerAccountProfile, TrainerAccountProfile } from '../src/types/domain'

test('account profile loads and saves customer and trainer data outside the app controller', async (t) => {
  const originalFetch = globalThis.fetch
  const originalWindow = globalThis.window
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: { scrollTo() {} },
  })
  const calls: { url: string; init?: RequestInit }[] = []
  let responseBody: unknown = {}
  globalThis.fetch = async (url, init) => {
    if (String(url) === '/amplify_outputs.json')
      return Response.json({ custom: { imcApi: { endpoint: 'https://api.test' } } })
    calls.push({ url: String(url), init })
    return Response.json(responseBody)
  }

  try {
    await t.test('customer profile keeps the existing load and update contract', async () => {
      let viewOpen = false
      let applied: CustomerAccountProfile | undefined
      let afterSave = 0
      responseBody = {
        authenticated: true,
        profile: {
          name: 'Maria Silva',
          whatsapp: '5521988887777',
          email: 'maria@example.com',
          dateOfBirth: '1990-05-10',
          sex: 'feminino',
          heightCm: 172,
        },
      }
      const account = useAccountProfile({
        isTrainer: () => false,
        getToken: () => 'customer-token',
        openView: () => {
          viewOpen = true
        },
        isViewOpen: () => viewOpen,
        applyCustomerProfile: (profile) => {
          applied = profile
        },
        applyTrainerSession: () => {},
        afterCustomerSave: async () => {
          afterSave++
        },
      })

      await account.openMyProfile()
      assert.equal(account.editingProfile.name, 'Maria Silva')
      assert.equal(account.editingProfile.sex, 'feminino')
      assert.equal(account.editingProfile.heightCm, 172)
      assert.equal(calls.at(-1)?.url, 'https://api.test/api/customers/profile')
      assert.equal(
        new Headers(calls.at(-1)?.init?.headers).get('authorization'),
        'Bearer customer-token',
      )

      account.editingProfile.name = '  Maria   Souza  '
      responseBody = {
        authenticated: true,
        profile: {
          name: 'Maria Souza',
          whatsapp: '5521988887777',
          email: 'maria@example.com',
          dateOfBirth: '1990-05-10',
          sex: 'feminino',
          heightCm: 172,
        },
      }
      account.editingProfile.cities.push('Nilópolis')
      await account.saveMyProfile()
      const update = calls.at(-1)!
      assert.equal(update.url, 'https://api.test/api/customers/update-profile')
      assert.deepEqual(JSON.parse(String(update.init?.body)), {
        name: 'Maria Souza',
        sex: 'feminino',
        heightCm: 172,
        dateOfBirth: '1990-05-10',
      })
      assert.equal(applied?.name, 'Maria Souza')
      assert.equal(applied?.sex, 'feminino')
      assert.equal(applied?.heightCm, 172)
      assert.equal(afterSave, 1)
      assert.equal(account.editingProfileStatus.value, 'Cadastro atualizado com sucesso.')
    })

    await t.test('trainer profile keeps its specific fields and endpoint', async () => {
      let viewOpen = false
      let applied: TrainerAccountProfile | undefined
      responseBody = {
        authenticated: true,
        profile: {
          trainerId: 'trainer-1',
          city: 'Mesquita', cities: ['Mesquita'],
          name: 'João Lima',
          whatsapp: '5521977776666',
          email: 'joao@example.com',
          dateOfBirth: '1985-02-20',
          instagram: '@joao.personal',
          cref: '123-G/RJ',
          slug: 'joao-lima',
          academias: ['Academia Central'],
        },
      }
      const account = useAccountProfile({
        isTrainer: () => true,
        getToken: () => 'trainer-token',
        openView: () => {
          viewOpen = true
        },
        isViewOpen: () => viewOpen,
        applyCustomerProfile: () => {},
        applyTrainerSession: (profile) => {
          applied = profile
        },
        afterCustomerSave: async () => {},
      })

      await account.openMyProfile()
      assert.equal(account.editingProfile.instagram, '@joao.personal')
      assert.ok(account.trainerCompletion.value)
      assert.deepEqual(account.editingProfile.academias, ['Academia Central'])
      assert.equal(calls.at(-1)?.url, 'https://api.test/api/trainers/profile')

      await account.saveMyProfile()
      const update = calls.at(-1)!
      assert.equal(update.url, 'https://api.test/api/trainers/update-profile')
      assert.deepEqual(JSON.parse(String(update.init?.body)), {
        name: 'João Lima',
        dateOfBirth: '1985-02-20',
        instagram: '@joao.personal',
        cref: '123-G/RJ',
        graduacao: 'graduado',
        slug: 'joao-lima',
        academias: ['Academia Central'],
        academyIds: [], cities: ['Mesquita'], tagline: '', aboutMe: '', education: '', workingMethod: '', pricing: '',
      })
      assert.equal(applied?.trainerId, 'trainer-1')
    })

    await t.test('saving a trainer section uses persisted values for other sections and preserves their unsaved drafts', async () => {
      const saved: TrainerAccountProfile = {
        trainerId: 'trainer-2', city: 'Mesquita', cities: ['Mesquita'], academyIds: [],
        name: 'João Lima', whatsapp: '5521977776666', email: 'joao@example.com',
        instagram: '@joao.personal', cref: '123-G/RJ', slug: 'joao-lima', academias: [],
        education: 'Educação Física', pricing: 'R$ 80 por aula', aboutMe: 'Descrição original',
      }
      let persisted = { ...saved }
      globalThis.fetch = async (url, init) => {
        if (String(url) === '/amplify_outputs.json') return Response.json({ custom: { imcApi: { endpoint: 'https://api.test' } } })
        calls.push({ url: String(url), init })
        if (String(url).endsWith('/update-profile')) persisted = { ...persisted, ...JSON.parse(String(init?.body)) }
        return Response.json({ authenticated: true, profile: persisted })
      }
      const account = useAccountProfile({
        isTrainer: () => true, getToken: () => 'trainer-token', openView: () => {},
        isViewOpen: () => true, applyCustomerProfile: () => {}, applyTrainerSession: () => {},
        afterCustomerSave: async () => {},
      })
      await account.openMyProfile()
      const beforeProgress = account.trainerCompletion.value!.percent
      account.editingProfile.aboutMe = 'Nova apresentação'
      assert.equal(account.trainerCompletion.value!.percent, beforeProgress)
      account.editingProfile.pricing = 'R$ 120 por aula'
      account.editingProfile.instagram = 'rascunho inválido'
      // Another session saved a price after this form was loaded.
      persisted.pricing = 'R$ 90 por aula'
      await account.saveTrainerSection('about')
      const payload = JSON.parse(String(calls.at(-1)?.init?.body))
      assert.equal(payload.aboutMe, 'Nova apresentação')
      assert.equal(payload.pricing, 'R$ 90 por aula')
      assert.equal(payload.instagram, '@joao.personal')
      assert.equal(account.editingProfile.pricing, 'R$ 120 por aula')
      assert.equal(account.editingProfile.instagram, 'rascunho inválido')
      assert.equal(account.editingProfileStatus.value, 'Seção salva com sucesso.')
      const afterSaveProgress = account.trainerCompletion.value!.percent
      account.recordSavedTrainerMedia('another-trainer', 'googlePhotoUrl', 'https://example.com/photo.jpg')
      assert.equal(account.trainerCompletion.value!.percent, afterSaveProgress)
      account.recordSavedTrainerMedia('trainer-2', 'googlePhotoUrl', 'https://example.com/photo.jpg')
      assert.equal(account.trainerCompletion.value!.percent, afterSaveProgress + 5)
      account.recordSavedTrainerMedia('trainer-2', 'bannerUpdatedAt', '2026-11-30T00:00:00Z')
      assert.equal(account.trainerCompletion.value!.percent, afterSaveProgress + 9)
      await account.saveTrainerSection('pricing')
      assert.equal(persisted.pricing, 'R$ 120 por aula')
      assert.equal(persisted.aboutMe, 'Nova apresentação')
    })
  } finally {
    globalThis.fetch = originalFetch
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: originalWindow,
    })
  }
})
