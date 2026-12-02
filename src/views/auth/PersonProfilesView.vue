<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { LEGAL_VERSIONS, LEGAL_DOCUMENTS } from '../../../shared/legal-versions'
import { useFitpesoContext } from '../../composables/fitpesoContext'
const { personAccount, personPhone, personProfilesBusy, personProfilesError, profileSwitchBusy, profileSwitchError, selectableProfiles, activeRole, activatePersonProfile, selectIdentityProfile, openPersonProfiles, goHome, acceptCurrentPersonLegal } = useFitpesoContext()
const acceptTerms = ref(false)
const acknowledgePrivacy = ref(false)
watch(() => personAccount.value?.pessoaId, () => { acceptTerms.value = false; acknowledgePrivacy.value = false })
async function acceptLegal() {
  if (!acceptTerms.value || !acknowledgePrivacy.value) return
  await acceptCurrentPersonLegal({ termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy, acceptTerms: acceptTerms.value, acknowledgePrivacy: acknowledgePrivacy.value })
}
const choosingLoginProfile = computed(() => !activeRole.value && selectableProfiles.value.length > 0)
const { role: phoneRole, phone, name, link, verified, busy, error, cancel, start, poll, finish } = personPhone
</script>
<template>
  <section class="form person-profiles" aria-labelledby="page-title">
    <header class="hero"><h1 id="page-title">{{ choosingLoginProfile ? 'Escolha seu perfil' : 'Meus perfis' }}</h1>
      <p v-if="personAccount">Olá{{ personAccount.name ? ', ' + personAccount.name : '' }}! Escolha como deseja utilizar a FitPeso.</p>
      <p v-else>Entre na sua conta para gerenciar seus perfis.</p>
    </header>
    <p v-if="personProfilesBusy" role="status">Carregando…</p>
    <p v-if="personProfilesError || profileSwitchError" role="alert">{{ personProfilesError || profileSwitchError }}</p>
    <template v-if="personAccount">
      <div class="identity-summary">
        <img v-if="personAccount.photo" :src="personAccount.photo" alt="" width="48" height="48" referrerpolicy="no-referrer" />
        <div><strong>{{ personAccount.name || personAccount.email }}</strong><p v-if="personAccount.whatsapp">{{ personAccount.whatsapp }} · Confirmado</p><small v-if="personAccount.email && personAccount.name">{{ personAccount.email }}</small></div>
      </div>
      <form v-if="!personAccount.legalAccepted" class="phone-activation" @submit.prevent="acceptLegal">
        <h2>Termos de uso e privacidade</h2>
        <p>Leia os documentos para concluir seu cadastro ou gerenciar seus perfis. O aceite fica associado à sua conta.</p>
        <label><input v-model="acceptTerms" type="checkbox" required /> Li e aceito os <a :href="LEGAL_DOCUMENTS.terms" target="_blank" rel="noopener noreferrer">Termos de uso</a>.</label>
        <label><input v-model="acknowledgePrivacy" type="checkbox" required /> Li e estou ciente da <a :href="LEGAL_DOCUMENTS.privacy" target="_blank" rel="noopener noreferrer">Política de privacidade</a>.</label>
        <button type="submit" class="primary-button" :disabled="personProfilesBusy || !acceptTerms || !acknowledgePrivacy">Aceitar e continuar</button>
      </form>
      <section v-else-if="phoneRole" class="phone-activation" aria-labelledby="phone-activation-title">
        <h2 id="phone-activation-title">Ativar perfil de {{ phoneRole === 'CLIENTE' ? 'cliente' : 'personal' }}</h2>
        <p>Para adicionar este perfil, confirme seu WhatsApp.</p>
        <form v-if="!link && !verified" class="form" @submit.prevent="start">
          <label class="field field-wide">WhatsApp<input v-model="phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="(21) 99999-9999" required /></label>
          <button type="submit" class="primary-button field-wide" :disabled="busy">{{ busy ? 'Preparando…' : 'Continuar' }}</button>
        </form>
        <div v-else-if="link" class="form">
          <a class="primary-button field-wide" :href="link" target="_blank" rel="noopener noreferrer">Confirmar WhatsApp com a Beta</a>
          <button class="secondary-button field-wide" type="button" :disabled="busy" @click="poll">Já enviei a mensagem</button>
        </div>
        <form v-else class="form" @submit.prevent="finish">
          <p>WhatsApp confirmado: {{ phone }}</p>
          <label class="field field-wide">Nome<input v-model="name" type="text" autocomplete="name" required minlength="2" maxlength="80" /></label>
          <button type="submit" class="primary-button field-wide" :disabled="busy">{{ busy ? 'Concluindo…' : 'Confirmar e continuar' }}</button>
        </form>
        <p v-if="error" role="alert">{{ error }}</p>
        <button type="button" class="secondary-button" @click="cancel">Cancelar</button>
      </section>
      <template v-else>
      <button v-if="!choosingLoginProfile || selectableProfiles.some(p => p.tipo === 'CLIENTE')" type="button" class="person-profile-option" :disabled="personProfilesBusy || profileSwitchBusy" @click="activatePersonProfile('CLIENTE')">
        <strong>{{ selectableProfiles.some(p => p.tipo === 'CLIENTE') ? 'Acessar perfil de cliente' : '+ Adicionar perfil de cliente' }}</strong>
        <small>Encontre profissionais e contrate treinamentos.</small>
        <span v-if="activeRole === 'CLIENTE'">Perfil atual</span>
      </button>
      <button v-if="!choosingLoginProfile || selectableProfiles.some(p => p.tipo === 'PERSONAL')" type="button" class="person-profile-option" :disabled="personProfilesBusy || profileSwitchBusy" @click="activatePersonProfile('PERSONAL')">
        <strong>{{ selectableProfiles.some(p => p.tipo === 'PERSONAL') ? 'Acessar perfil de personal' : '+ Adicionar perfil de personal' }}</strong>
        <small>Divulgue seus serviços e receba solicitações.</small>
        <span v-if="activeRole === 'PERSONAL'">Perfil atual</span>
      </button>
      <button v-if="selectableProfiles.some(p => p.tipo === 'ADMIN')" type="button" class="person-profile-option" :disabled="personProfilesBusy || profileSwitchBusy" @click="selectIdentityProfile('ADMIN')">Acessar perfil administrativo</button>
      <p v-if="!selectableProfiles.length" role="status">Escolha e conclua um perfil para finalizar seu cadastro.</p>
      <button v-else-if="!choosingLoginProfile" type="button" class="secondary-button" @click="goHome()">Voltar</button>
      </template>
    </template>
    <template v-else-if="!personProfilesBusy">
      <RouterLink class="primary-button" to="/entrar">Entrar</RouterLink>
      <RouterLink class="secondary-button" to="/cadastro/cliente/dados">Inscreva-se</RouterLink>
      <button type="button" class="secondary-button" @click="openPersonProfiles(false)">Tentar novamente</button>
    </template>
  </section>
</template>
<style scoped>
.person-profile-option { display:grid; gap:6px; text-align:left; border:1px solid var(--line); border-radius:12px; padding:18px; color:var(--ink); background:var(--card-bg); }
.person-profile-option strong {font-size:16px}
.person-profile-option small,.person-profile-option span {color:var(--muted)}
.identity-summary {display:flex; align-items:center; gap:12px; padding:12px; border:1px solid var(--line); border-radius:12px}
 .phone-activation { display:grid; gap:12px; border:1px solid var(--line); border-radius:12px; padding:16px; }
.identity-summary img {border-radius:50%;object-fit:cover}
.identity-summary p {margin:4px 0}

/* Use the same dark surfaces and accents as the existing profile chooser. */
:global(html[data-theme='dark'] .person-profiles .person-profile-option) {
  background: #223128;
  border-color: #4b6052;
  color: #f4f5f0;
}
:global(html[data-theme='dark'] .person-profiles .person-profile-option small),
:global(html[data-theme='dark'] .person-profiles .person-profile-option span) {
  color: #b5c0b8;
}
:global(html[data-theme='dark'] .person-profiles .person-profile-option:hover:not(:disabled)),
:global(html[data-theme='dark'] .person-profiles .person-profile-option:focus-visible) {
  background: #293c30;
  border-color: #f2a04b;
}
:global(html[data-theme='dark'] .person-profiles .person-profile-option:focus-visible) {
  outline: 2px solid #f2a04b;
  outline-offset: 2px;
}
:global(html[data-theme='dark'] .person-profiles .identity-summary),
:global(html[data-theme='dark'] .person-profiles .phone-activation) {
  background: #1b2720;
  border-color: #3b4b40;
  color: #f4f5f0;
}
</style>
