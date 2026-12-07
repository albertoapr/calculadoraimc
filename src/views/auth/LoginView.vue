<script setup lang="ts">
import { useFitpesoContext } from '../../composables/fitpesoContext'
import HomeHeader from '../layout/HomeHeader.vue'
const {
  theme,
  customerLoginError,
  customerLoginStatus,
  emailLoginError,
  loginIdentifier,
  emailLoginPending,
  emailLoginSubmitting,
  continueLoginIdentifier,
  returnToLoginIdentifier,
  pollEmailLogin,
  googleProfileStatus,
  setGoogleButtonContainer,
  goBackFromTitle,
} = useFitpesoContext()
</script>

<template>
  <section class="calculator customer-signup login-screen" aria-labelledby="customer-login-title">
    <HomeHeader />
    <header class="hero">
      <hr class="personal-divider" />
      <h1 id="customer-login-title">
        <button
          type="button"
          class="title-back-button"
          aria-label="Voltar"
          @click="goBackFromTitle"
        >
          &lt;
        </button>
        Entrar ou cadastrar-se
      </h1>
      <p class="intro">Entre ou crie sua conta com o Google ou outro e-mail.</p>
    </header>

    <form v-show="!emailLoginPending" class="form login-step-form" @submit.prevent="continueLoginIdentifier">
      <div class="login-google-alternative field-wide">
        <div :ref="setGoogleButtonContainer" class="google-button-container"></div>
        <span>ou</span>
      </div>
      <label class="field field-wide" for="login-identifier">
        <span class="field-label">E-mail</span>
        <input
          id="login-identifier"
          v-model="loginIdentifier"
          type="email"
          autocomplete="email"
          maxlength="254"
          placeholder="voce@exemplo.com"
          required
          :disabled="emailLoginSubmitting"
          @input="emailLoginError = ''"
        />
      </label>
      <button class="primary-button field-wide" type="submit" :disabled="emailLoginSubmitting">
        {{ emailLoginSubmitting ? 'Enviando confirmação…' : 'Continuar com e-mail' }}
      </button>
    </form>
    <div v-if="emailLoginPending" class="login-email-waiting" role="status" aria-live="polite">
      <h2>Confira seu e-mail</h2>
      <p>Enviamos um link de confirmação para <strong>{{ loginIdentifier }}</strong>.</p>
      <p>Abra o link para confirmar seu acesso. Você não precisa criar uma senha.</p>
      <button class="secondary-button" type="button" @click="pollEmailLogin">
        Já confirmei meu e-mail
      </button>
      <button class="secondary-button" type="button" @click="returnToLoginIdentifier">
        Alterar e-mail
      </button>
    </div>
    <p v-if="emailLoginError || customerLoginError" class="login-validation-error field-wide" role="alert">
      {{ emailLoginError || customerLoginError }}
    </p>
    <p v-else-if="!emailLoginPending && (customerLoginStatus || googleProfileStatus)" class="status field-wide" role="status">
      {{ customerLoginStatus || googleProfileStatus }}
    </p>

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
