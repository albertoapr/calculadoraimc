<script setup lang="ts">
import { useFitpesoContext } from '../../composables/fitpesoContext'
const { personAccount, personProfilesBusy, personProfilesError, selectableProfiles, activeRole, activatePersonProfile, selectIdentityProfile, openPersonProfiles, goHome } = useFitpesoContext()
</script>
<template>
  <section class="form person-profiles" aria-labelledby="page-title">
    <header class="hero"><h1 id="page-title">Meus perfis</h1>
      <p v-if="personAccount">Olá, {{ personAccount.name }}! Escolha como deseja utilizar a FitPeso.</p>
      <p v-else>Entre na sua conta para gerenciar seus perfis.</p>
    </header>
    <p v-if="personProfilesBusy" role="status">Carregando…</p>
    <p v-if="personProfilesError" role="alert">{{ personProfilesError }}</p>
    <template v-if="personAccount">
      <div class="identity-summary">
        <img v-if="personAccount.photo" :src="personAccount.photo" alt="" width="48" height="48" referrerpolicy="no-referrer" />
        <div><strong>{{ personAccount.name }}</strong><p>{{ personAccount.whatsapp }} · Confirmado</p><small v-if="personAccount.email">{{ personAccount.email }}</small></div>
      </div>
      <button type="button" class="person-profile-option" :disabled="personProfilesBusy" @click="activatePersonProfile('CLIENTE')">
        <strong>{{ selectableProfiles.some(p => p.tipo === 'CLIENTE') ? 'Acessar perfil de cliente' : '+ Adicionar perfil de cliente' }}</strong>
        <small>Encontre profissionais e contrate treinamentos.</small>
        <span v-if="activeRole === 'CLIENTE'">Perfil atual</span>
      </button>
      <button type="button" class="person-profile-option" :disabled="personProfilesBusy" @click="activatePersonProfile('PERSONAL')">
        <strong>{{ selectableProfiles.some(p => p.tipo === 'PERSONAL') ? 'Acessar perfil de personal' : '+ Adicionar perfil de personal' }}</strong>
        <small>Divulgue seus serviços e receba solicitações.</small>
        <span v-if="activeRole === 'PERSONAL'">Perfil atual</span>
      </button>
      <button v-if="selectableProfiles.some(p => p.tipo === 'ADMIN')" type="button" class="person-profile-option" :disabled="personProfilesBusy" @click="selectIdentityProfile('ADMIN')">Acessar perfil administrativo</button>
      <button type="button" class="secondary-button" @click="goHome()">Decidir depois</button>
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
.identity-summary img {border-radius:50%;object-fit:cover}
.identity-summary p {margin:4px 0}
</style>
