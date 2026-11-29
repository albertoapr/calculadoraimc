import { ref, onScopeDispose } from 'vue'
import { normalizeBrazilianPhone, normalizePersonName, isValidPersonName } from '../utils/validation'
import { startCustomerPhoneSignup, checkCustomerPhoneSignup } from '../services/signupService'
import { attachPersonPhone } from '../services/personAccountService'

type Role = 'CLIENTE' | 'PERSONAL'
export function usePersonPhone(options: { getToken: () => string; getName: () => string; onVerified: (role: Role) => Promise<void> }) {
  const role = ref<Role | null>(null), phone = ref(''), name = ref(''), link = ref(''), verified = ref(false), busy = ref(false), error = ref('')
  let code = '', proof = '', confirmedPhone = '', expiresAt = 0, generation = 0
  let timer: number | undefined
  let request: AbortController | undefined
  function cancel() {
    generation++
    request?.abort(); request = undefined
    window.clearTimeout(timer); timer = undefined
    role.value = null; phone.value = ''; name.value = ''; link.value = ''; verified.value = false; busy.value = false; error.value = ''
    code = ''; proof = ''; confirmedPhone = ''; expiresAt = 0
  }
  function open(value: Role) {
    cancel()
    role.value = value
    name.value = options.getName()
  }
  function schedule() {
    window.clearTimeout(timer)
    if (role.value && link.value && !verified.value) timer = window.setTimeout(() => void poll(), 3000)
  }
  async function start() {
    if (!role.value || busy.value) return
    const normalized = normalizeBrazilianPhone(phone.value)
    if (!normalized) { error.value = 'Informe um WhatsApp válido com DDD.'; return }
    const current = generation, controller = new AbortController()
    request = controller; busy.value = true; error.value = ''
    try {
      const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      const result = await startCustomerPhoneSignup(normalized, token, controller.signal, 'person')
      if (generation !== current || controller.signal.aborted) return
      proof = token; code = result.code; expiresAt = result.expiresAt * 1000; confirmedPhone = normalized
      const develop = window.location.hostname === 'develop.fitpeso.com.br' || (window.location.hostname !== 'fitpeso.com.br' && import.meta.env.VITE_FITPESO_BRANCH === 'develop')
      const message = (develop ? '/personal develop ' : '/personal ') + code
      link.value = 'https://wa.me/5521971118383?text=' + encodeURIComponent(message)
      schedule()
    } catch (e) { if (generation === current) error.value = e instanceof Error ? e.message : 'Não foi possível iniciar a confirmação.' }
    finally { if (request === controller) { request = undefined; busy.value = false } }
  }
  async function poll() {
    if (!role.value || !proof || verified.value || request) return
    if (Date.now() >= expiresAt) { const selected = role.value; open(selected); error.value = 'Confirmação expirada. Solicite outro código.'; return }
    const current = generation, controller = new AbortController()
    request = controller; busy.value = true
    try {
      const { ok, body } = await checkCustomerPhoneSignup(code, proof, controller.signal)
      if (generation !== current || controller.signal.aborted) return
      if (body.expired) { const selected = role.value; if (selected) open(selected); error.value = 'Confirmação expirada.'; return }
      if (ok && body.verified && normalizeBrazilianPhone(body.whatsapp ?? '') === confirmedPhone) {
        verified.value = true; phone.value = confirmedPhone; link.value = ''
        if (!isValidPersonName(name.value)) name.value = body.name?.trim() ?? ''
        error.value = ''
      }
    } catch { /* allow retry */ }
    finally { if (request === controller) { request = undefined; busy.value = false; schedule() } }
  }
  async function finish() {
    const selected = role.value
    if (!selected || !verified.value || busy.value) return
    const normalized = normalizePersonName(name.value)
    if (!isValidPersonName(normalized)) { error.value = 'Informe seu nome completo.'; return }
    const current = generation, controller = new AbortController()
    request = controller; busy.value = true; error.value = ''
    try {
      await attachPersonPhone(options.getToken(), { code, sessionToken: proof, name: normalized }, controller.signal)
      if (generation !== current || controller.signal.aborted) return
      await options.onVerified(selected)
      if (generation === current) cancel()
    } catch (e) { if (generation === current) error.value = e instanceof Error ? e.message : 'Não foi possível vincular seu WhatsApp.' }
    finally { if (request === controller) { request = undefined; busy.value = false } }
  }
  onScopeDispose(cancel)
  return { role, phone, name, link, verified, busy, error, open, cancel, start, poll, finish }
}
