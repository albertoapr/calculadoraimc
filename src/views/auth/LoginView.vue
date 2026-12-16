<script setup lang="ts">
import { useFitpesoContext } from '../../composables/fitpesoContext'
import HomeHeader from '../layout/HomeHeader.vue'
const {
  theme,
  customerLoginError,
  customerLoginStatus,
  googleProfileStatus,
  loginIdentifier,
  loginStep,
  loginIdentifierKind,
  emailLoginPending,
  emailLoginSubmitting,
  emailLoginError,
  customerLoginVerificationLink,
  showCustomerLoginDialog,
  customerLoginSubmitting,
  trainerLoginLink,
  trainerLoginDialog,
  trainerLoginSubmitting,
  setGoogleButtonContainer,
  goBackFromTitle,
  whatsappChecking,
  whatsappConfirmed,
  whatsappNetworkError,
  whatsappProgressStartedAt,
  whatsappProgress,
  whatsappSecondsRemaining,
  markWhatsAppOpened,
  pollTrainerWhatsAppLogin,
  pollCustomerLogin,
  continueLoginIdentifier,
  returnToLoginIdentifier,
  submitIdentityLogin,
  pollEmailLogin,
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
      <p class="intro">
        {{
          loginStep === 1
            ? 'Continue com o Google ou informe seu WhatsApp ou e-mail para entrar ou criar sua conta.'
            : 'Confirme seu acesso com segurança, sem senha nem data de nascimento.'
        }}
      </p>
    </header>

    <form
      v-if="loginStep === 1"
      class="form login-step-form"
      @submit.prevent="continueLoginIdentifier"
    >
      <div class="login-google-alternative field-wide">
        <div :ref="setGoogleButtonContainer" class="google-button-container"></div>
        <span>ou</span>
      </div>
      <label class="field field-wide" for="login-identifier">
        <span class="field-label">WhatsApp ou e-mail</span>
        <input
          id="login-identifier"
          v-model="loginIdentifier"
          type="text"
          inputmode="email"
          autocomplete="username"
          maxlength="254"
          placeholder="(21) 99999-9999 ou seu@email.com"
          required
          @input="emailLoginError = ''"
        />
      </label>
      <p v-if="(customerLoginStatus || googleProfileStatus) && !customerLoginError" class="status field-wide" role="status">
        {{ customerLoginStatus || googleProfileStatus }}
      </p>
      <p v-if="customerLoginError && !emailLoginError" class="login-validation-error field-wide" role="alert">
        {{ customerLoginError }}
      </p>
      <p v-if="emailLoginError" class="login-validation-error field-wide" role="alert">
        {{ emailLoginError }}
      </p>
      <button class="primary-button field-wide" type="submit" :disabled="customerLoginSubmitting || emailLoginSubmitting">
        {{ customerLoginSubmitting || emailLoginSubmitting ? 'Preparando acesso…' : 'Continuar' }}
      </button>

    </form>

    <div v-else class="login-second-step">
      <div class="login-identity-summary">
        <span>{{ loginIdentifierKind === 'whatsapp' ? 'WhatsApp' : 'E-mail' }}</span>
        <strong>{{ loginIdentifier }}</strong>
        <button type="button" @click="returnToLoginIdentifier">Alterar</button>
      </div>
      <form
        v-if="!emailLoginPending"
        class="form login-step-form"
        @submit.prevent="submitIdentityLogin"
      >
        <p v-if="loginIdentifierKind === 'whatsapp'" class="login-step-note field-wide">
          Após continuar, envie uma mensagem à Beta pelo WhatsApp. A Beta responderá com um link
          seguro para entrar. Você também pode aguardar a atualização automática desta tela.
        </p>
        <p v-else class="login-step-note field-wide">
          Enviaremos um link de confirmação para seu e-mail. Sua conta só será acessada após
          confirmar o link.
        </p>
        <p
          v-if="loginIdentifierKind === 'email' ? emailLoginError : customerLoginError"
          class="login-validation-error field-wide"
          role="alert"
          aria-live="assertive"
        >
          {{ loginIdentifierKind === 'email' ? emailLoginError : customerLoginError }}
        </p>
        <button
          id="login-confirm-action"
          class="primary-button field-wide"
          type="submit"
          :disabled="customerLoginSubmitting || trainerLoginSubmitting || emailLoginSubmitting"
        >
          {{
            customerLoginSubmitting || trainerLoginSubmitting || emailLoginSubmitting
              ? 'Preparando acesso…'
              : loginIdentifierKind === 'email'
                ? 'Enviar link para meu e-mail'
                : 'Confirmar pelo WhatsApp'
          }}
        </button>
      </form>
      <div v-else class="login-email-waiting" role="status" aria-live="polite">
        <h2>Confira seu e-mail</h2>
        <p>
          Enviamos um link de confirmação para <strong>{{ loginIdentifier }}</strong>.
        </p>
        <p>
          Abra o link, confirme o acesso e volte para esta tela. A entrada será concluída
          automaticamente.
        </p>
        <button class="secondary-button" type="button" @click="pollEmailLogin">
          Já confirmei meu e-mail
        </button>
      </div>
    </div>


    <div
      v-if="trainerLoginDialog || showCustomerLoginDialog"
      class="success-overlay"
      role="presentation"
    >
      <section
        class="success-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-login-confirm-title"
      >
        <div
          class="whatsapp-wait-icon"
          :class="{ 'is-confirmed': whatsappConfirmed }"
          aria-hidden="true"
        >
          {{ whatsappConfirmed ? '✓' : '↻' }}
        </div>
        <h2 id="customer-login-confirm-title">
          {{ whatsappConfirmed ? 'WhatsApp confirmado! Entrando…' : 'Confirme seu login' }}
        </h2>
        <p>
          Envie a mensagem pelo WhatsApp e, em seguida, retorne para o aplicativo para concluir o seu login.
        </p>
        <a
          v-if="trainerLoginDialog ? trainerLoginLink : customerLoginVerificationLink"
          class="primary-button customer-verification-link whatsapp-confirm-action"
          @click="markWhatsAppOpened"
          :href="trainerLoginDialog ? trainerLoginLink : customerLoginVerificationLink"
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg class="whatsapp-confirm-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
            <path d="M12.04 0a11.92 11.92 0 0 0-10.3 17.93L.05 24l6.23-1.64a11.94 11.94 0 0 0 5.76 1.47h.01A11.92 11.92 0 0 0 12.04 0Zm.01 21.81a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.7.97.99-3.6-.23-.37a9.9 9.9 0 1 1 8.34 4.59Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48a8.98 8.98 0 0 1-1.66-2.07c-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51l-.57-.01c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.2 5.09 4.49.71.31 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.76-.72 2.01-1.42.25-.7.25-1.3.17-1.42-.07-.13-.27-.2-.57-.35Z" />
          </svg>
          <span>{{ whatsappProgressStartedAt ? 'Abrir WhatsApp novamente' : 'Enviar mensagem e entrar' }}</span>
        </a>
        <div v-if="whatsappProgressStartedAt" class="whatsapp-progress">
          <p v-if="!whatsappConfirmed" role="status">
            {{
              whatsappProgress < 100
                ? `Verificando confirmação… ${whatsappSecondsRemaining} s`
                : 'Ainda não recebemos sua confirmação. Confira se enviou a mensagem no WhatsApp.'
            }}
          </p>
          <div
            role="progressbar"
            aria-label="Tempo de espera pela confirmação"
            :aria-valuenow="whatsappProgress"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuetext="`${whatsappProgress}% do período de espera`"
            class="whatsapp-progress-track"
          >
            <span :style="{ width: `${whatsappProgress}%` }"></span>
          </div>
          <small
            >{{ whatsappProgress }}% do período de espera · Não precisa atualizar a página.</small
          >
        </div>
        <p v-if="whatsappNetworkError" role="status">
          Não foi possível consultar agora. Tentaremos novamente automaticamente.
        </p>
        <button
          v-if="whatsappProgress >= 100 && !whatsappConfirmed"
          class="primary-button"
          type="button"
          :disabled="whatsappChecking"
          @click="trainerLoginDialog ? pollTrainerWhatsAppLogin() : pollCustomerLogin()"
        >
          Código já enviado
        </button>
        <button class="back-button" type="button" @click="returnToLoginIdentifier">Cancelar</button>
      </section>
    </div>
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
.success-dialog .whatsapp-confirm-action {
  gap: 12px;
  padding: 12px 16px;
  border: 2px solid #fff;
  border-radius: 14px;
  background: #12813a;
  color: #fff;
  text-decoration: none;
  box-sizing: border-box;
  line-height: 1.25;
}

.success-dialog .whatsapp-confirm-action:hover {
  background: #0d6d31;
  color: #fff;
}

.whatsapp-confirm-icon {
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
}
</style>
