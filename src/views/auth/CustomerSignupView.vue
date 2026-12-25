<script setup lang="ts">
import { useFitpesoContext } from '../../composables/fitpesoContext'
import HomeHeader from '../layout/HomeHeader.vue'
import { LEGAL_DOCUMENTS } from '../../../shared/legal-versions'
import { normalizeContactIdentifier } from '../../utils/validation'
const {
  theme, signupContact, customerStatus, setGoogleButtonContainer, googleProfileStatus,
  emailLoginPending, emailLoginSubmitting, emailLoginError,
  continuePersonEmailSignup, resetPersonEmailSignup, pollEmailLogin,
  goBackFromTitle, closeCustomerSignup,
  customerForm, customerVerificationLink, customerPhoneVerified, customerVerificationChecking,
  customerSubmitting, continueSignupContact, pollCustomerVerification, sendCustomerSignup,
  changeSignupPhone,
} = useFitpesoContext()

async function continueSignup() {
  if (emailLoginSubmitting.value || customerSubmitting.value || emailLoginPending.value || customerVerificationLink.value || customerPhoneVerified.value) return
  emailLoginError.value = ''
  customerStatus.value = ''
  const contact = normalizeContactIdentifier(signupContact.value)
  if (!contact) {
    emailLoginError.value = 'Informe um WhatsApp válido com DDD ou um e-mail válido.'
    return
  }
  signupContact.value = contact.value
  if (contact.kind === 'email') {
    await continuePersonEmailSignup()
  } else {
    customerForm.email = ''
    await continueSignupContact()
  }
}
</script>

<template>
  <section class="calculator customer-signup" aria-labelledby="customer-signup-title">
    <HomeHeader />
    <header class="hero">
      <hr class="personal-divider" />
      <h1 id="customer-signup-title">
        <button
          type="button"
          class="title-back-button"
          aria-label="Voltar"
          @click="goBackFromTitle"
        >
          &lt;
        </button>
        Inscreva-se na FitPeso
      </h1>
    </header>
    <p v-if="customerStatus" class="status" role="status">{{ customerStatus }}</p>
    <form v-show="!emailLoginPending && !customerVerificationLink && !customerPhoneVerified" class="form login-step-form" @submit.prevent="continueSignup">
      <p class="field-wide intro">Continue com sua conta Google ou informe seu WhatsApp ou e-mail para criar seu perfil na FitPeso.</p>
      <small class="field-wide">Consulte os <a :href="LEGAL_DOCUMENTS.terms" target="_blank" rel="noopener noreferrer">Termos de uso</a> e a <a :href="LEGAL_DOCUMENTS.privacy" target="_blank" rel="noopener noreferrer">Política de privacidade</a>. O aceite será solicitado após confirmar sua identidade, antes de criar seu perfil.</small>
      <div class="login-google-alternative field-wide">
        <div :ref="setGoogleButtonContainer" class="google-button-container"></div>
        <small v-if="googleProfileStatus" role="status">{{ googleProfileStatus }}</small>
        <span>ou</span>
      </div>
      <label class="field field-wide" for="signup-contact">
        <span class="field-label">WhatsApp ou e-mail</span>
        <input id="signup-contact" v-model="signupContact" name="contact" type="text" autocomplete="username" maxlength="254" placeholder="(21) 99999-9999 ou voce@exemplo.com" required :disabled="emailLoginSubmitting || customerSubmitting" @input="emailLoginError = ''; customerStatus = ''" />
      </label>
      <button class="primary-button field-wide" type="submit" :disabled="emailLoginSubmitting || customerSubmitting">
        {{ emailLoginSubmitting || customerSubmitting ? 'Preparando confirmação…' : 'Continuar' }}
      </button>
    </form>
    <div v-if="emailLoginPending" class="customer-signup-confirmation" role="status" aria-live="polite">
      <h2>Confira seu e-mail</h2>
      <p>Enviamos um link para <strong>{{ signupContact }}</strong>. Confirme o acesso para continuar.</p>
      <button class="secondary-button" type="button" @click="pollEmailLogin">Já confirmei meu e-mail</button>
      <button class="secondary-button" type="button" @click="resetPersonEmailSignup">Alterar e-mail</button>
    </div>
    <div v-if="customerVerificationLink && !customerPhoneVerified" class="customer-signup-confirmation" role="status" aria-live="polite">
      <h2>Confirme seu WhatsApp</h2>
      <p>Envie a mensagem preparada à Beta pelo WhatsApp e retorne a esta tela. A confirmação será consultada automaticamente.</p>
      <a class="primary-button customer-verification-link" :href="customerVerificationLink" target="_blank" rel="noopener noreferrer">Enviar mensagem pelo WhatsApp</a>
      <button class="secondary-button" type="button" :disabled="customerVerificationChecking" @click="pollCustomerVerification">Já enviei a mensagem</button>
      <button class="secondary-button" type="button" @click="changeSignupPhone">Alterar número</button>
    </div>
    <form v-if="customerPhoneVerified" class="form login-step-form" @submit.prevent="sendCustomerSignup">
      <p class="field-wide">WhatsApp confirmado: <strong>{{ customerForm.whatsapp }}</strong></p>
      <label class="field field-wide" for="customer-name">
        <span class="field-label">Nome completo</span>
        <input id="customer-name" v-model="customerForm.name" name="name" autocomplete="name" maxlength="80" required :disabled="customerSubmitting" />
      </label>
      <small class="field-wide">Consulte os <a :href="LEGAL_DOCUMENTS.terms" target="_blank" rel="noopener noreferrer">Termos de uso</a> e a <a :href="LEGAL_DOCUMENTS.privacy" target="_blank" rel="noopener noreferrer">Política de privacidade</a>. O aceite será solicitado antes de criar seu perfil.</small>
      <button class="primary-button field-wide" type="submit" :disabled="customerSubmitting">
        {{ customerSubmitting ? 'Concluindo cadastro…' : 'Concluir inscrição' }}
      </button>
      <button class="secondary-button field-wide" type="button" :disabled="customerSubmitting" @click="changeSignupPhone">Alterar número</button>
    </form>
    <p v-if="emailLoginError" class="status" role="alert">{{ emailLoginError }}</p>
    <button class="back-button" type="button" @click="closeCustomerSignup">Início</button>
    <div
      class="box-footer"
      role="group"
      aria-label="Aparência e contato"
      style="display: flex; justify-content: space-between; align-items: center"
    >
      <a
        class="box-contact-link"
        style="margin-right: auto; margin-left: 0; justify-self: start"
        href="https://wa.me/5521987741518?text=Ol%C3%A1%2C%20gostaria%20de%20falar%20com%20a%20equipe%20do%20FitPeso."
        target="_blank"
        rel="noopener noreferrer"
      >
        <svg class="box-contact-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6.6 3.5h3l1.3 4.1-2 1.7a15.1 15.1 0 0 0 5.8 5.8l1.7-2 4.1 1.3v3a2 2 0 0 1-2.2 2C10.8 18.9 5.1 13.2 4.6 5.7a2 2 0 0 1 2-2.2Z"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
            stroke-linecap="round"
          />
        </svg>
        <span>Fale conosco</span>
      </a>
      <div class="box-theme-actions" role="group" aria-label="Escolher tema">
        <button
          type="button"
          class="theme-icon-button"
          aria-label="Tema claro"
          title="Claro"
          :class="{ active: theme === 'light' }"
          :aria-pressed="theme === 'light'"
          @click="theme = 'light'"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="3.5" />
            <path
              d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"
            />
          </svg>
        </button>
        <button
          type="button"
          class="theme-icon-button"
          aria-label="Tema escuro"
          title="Escuro"
          :class="{ active: theme === 'dark' }"
          :aria-pressed="theme === 'dark'"
          @click="theme = 'dark'"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20.2 15.2A8.5 8.5 0 0 1 8.8 3.8 8.5 8.5 0 1 0 20.2 15.2Z" />
          </svg>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.customer-signup-trainer-link {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 44px;
  margin-top: 16px;
  text-align: center;
  text-decoration: none;
}
</style>
