<script setup lang="ts">
import { useFitpesoContext } from '../../composables/fitpesoContext'
import HomeHeader from '../layout/HomeHeader.vue'
import { LEGAL_DOCUMENTS } from '../../../shared/legal-versions'
const {
  theme, signupContact, customerStatus, setGoogleButtonContainer, googleProfileStatus,
  emailLoginPending, emailLoginSubmitting, emailLoginError,
  continuePersonEmailSignup, resetPersonEmailSignup, pollEmailLogin,
  goBackFromTitle, closeCustomerSignup,
} = useFitpesoContext()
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
    <form v-show="!emailLoginPending" class="form login-step-form" @submit.prevent="continuePersonEmailSignup">
      <p class="field-wide intro">Continue com sua conta Google ou outro e-mail para criar seu perfil na FitPeso.</p>
      <small class="field-wide">Consulte os <a :href="LEGAL_DOCUMENTS.terms" target="_blank" rel="noopener noreferrer">Termos de uso</a> e a <a :href="LEGAL_DOCUMENTS.privacy" target="_blank" rel="noopener noreferrer">Política de privacidade</a>. O aceite será solicitado após confirmar sua identidade, antes de criar seu perfil.</small>
      <div class="login-google-alternative field-wide">
        <div :ref="setGoogleButtonContainer" class="google-button-container"></div>
        <small v-if="googleProfileStatus" role="status">{{ googleProfileStatus }}</small>
        <span>ou</span>
      </div>
      <label class="field field-wide" for="signup-contact">
        <span class="field-label">E-mail</span>
        <input id="signup-contact" v-model="signupContact" name="email" type="email" autocomplete="email" maxlength="254" placeholder="voce@exemplo.com" required :disabled="emailLoginSubmitting" @input="emailLoginError = ''" />
      </label>
      <button class="primary-button field-wide" type="submit" :disabled="emailLoginSubmitting">
        {{ emailLoginSubmitting ? 'Enviando confirmação…' : 'Continuar com e-mail' }}
      </button>
    </form>
    <div v-if="emailLoginPending" class="customer-signup-confirmation" role="status" aria-live="polite">
      <h2>Confira seu e-mail</h2>
      <p>Enviamos um link para <strong>{{ signupContact }}</strong>. Confirme o acesso para continuar.</p>
      <button class="secondary-button" type="button" @click="pollEmailLogin">Já confirmei meu e-mail</button>
      <button class="secondary-button" type="button" @click="resetPersonEmailSignup">Alterar e-mail</button>
    </div>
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
