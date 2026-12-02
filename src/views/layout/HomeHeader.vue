<script setup lang="ts">
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useFitpesoContext } from '../../composables/fitpesoContext'
const {
  goHomeIgnoringRedirect,
  customerSignedInName,
  personAccount,
  openPersonProfiles,
  customerPhotoUrl,
  customerIsAdmin,
  openAdminTrainers,
  openAdminCustomers,
  openAdminAcademies,
  openAdminCities,
  trainerSignedInName,
  trainerSignedInId,
  activeRole,
  selectableProfiles,
  openProfileChooser,
  logout,
  openCustomerLogin,
  openCustomerRequests,
  openMyProfile,
  openTrainerReceivedRequests,
} = useFitpesoContext()
const profileLabel = computed(() =>
  activeRole.value === 'ADMIN' ? 'Administrador' : activeRole.value === 'PERSONAL' ? 'Personal' : activeRole.value === 'CLIENTE' ? 'Cliente' : 'Minha conta',
)
const avatarLoadFailed = ref(false)
const menuAvatarUrl = computed(() => avatarLoadFailed.value ? '' : (customerPhotoUrl.value || personAccount.value?.photo || ''))
const menuInitials = computed(() => {
  const name = (trainerSignedInId.value ? trainerSignedInName.value : customerSignedInName.value || personAccount.value?.name || personAccount.value?.email || '').trim()
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || 'FP'
})
watch(customerPhotoUrl, () => { avatarLoadFailed.value = false })
const menuOpen = ref(false)
const menuContainer = ref<HTMLElement | null>(null)
const closeMenu = () => {
  menuOpen.value = false
}
const onOutsideClick = (event: MouseEvent) => {
  if (menuOpen.value && !menuContainer.value?.contains(event.target as Node)) closeMenu()
}
const onEscape = (event: KeyboardEvent) => {
  if (event.key === 'Escape') closeMenu()
}
onMounted(() => {
  document.addEventListener('pointerdown', onOutsideClick)
  document.addEventListener('keydown', onEscape)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutsideClick)
  document.removeEventListener('keydown', onEscape)
})
</script>

<template>
  <div class="fitpeso-home-topbar">
    <button
      type="button"
      class="fitpeso-home-brand fitpeso-home-brand-link"
      aria-label="FitPeso — voltar para a tela inicial"
      @click="goHomeIgnoringRedirect()"
    >
      <div class="fitpeso-home-brand-main">
        <svg class="dumbbell-icon" viewBox="0 0 40 40" aria-hidden="true">
          <path d="M6 15v10m5-14v18m18-18v18m5-14v10M11 20h18" />
          <path d="M4 15h4v10H4zm5-4h4v18H9zm18 0h4v18h-4zm5 4h4v10h-4z" />
        </svg>
        <span class="brand-default"
          ><span class="brand-fit">Fit</span><span class="brand-peso">Peso</span></span
        >
      </div>
      <small class="brand-tagline">Rede de treinadores</small>
    </button>
    <div class="fitpeso-home-header-actions">
      <nav
        v-if="!trainerSignedInId && !customerSignedInName && !personAccount"
        class="customer-account-links header-auth-links header-inline-links"
        aria-label="Acesso de visitantes"
      >
        <a href="/entrar" class="header-login-link" @click.prevent="openCustomerLogin()">Entrar</a>
        <span class="header-link-separator" aria-hidden="true">|</span>
        <RouterLink to="/cadastro/cliente/dados" class="header-signup-link">Inscreva-se</RouterLink>
      </nav>
      <div v-if="trainerSignedInId || customerSignedInName || personAccount" class="signed-in-header-row">
        <div class="signed-in-account-identity">
          <span class="account-greeting">
            Olá,
            {{
              (trainerSignedInId ? trainerSignedInName : customerSignedInName || personAccount?.name || 'Bem-vindo').trim().split(/\s+/)[0]
            }}
          </span>
          <button
            v-if="selectableProfiles.length > 1"
            type="button"
            class="account-role-badge account-role-button"
            :aria-label="`Alterar perfil. Perfil atual: ${profileLabel}`"
            aria-haspopup="dialog"
            title="Alterar perfil"
            @click="openProfileChooser()"
          >
            {{ profileLabel }}
            <span aria-hidden="true">▾</span>
          </button>
          <span v-else class="account-role-badge">{{ profileLabel }}</span>
        </div>
        <div ref="menuContainer" class="signed-in-menu">
          <button
            type="button"
            class="signed-in-menu-trigger avatar-menu-trigger"
            aria-label="Abrir menu da conta"
            aria-controls="signed-in-menu-items"
            :aria-expanded="menuOpen"
            @click="menuOpen = !menuOpen"
          >
            <img
              v-if="menuAvatarUrl"
              :src="menuAvatarUrl"
              class="account-avatar"
              alt=""
              referrerpolicy="no-referrer"
              width="38"
              height="38"
              @error="avatarLoadFailed = true"
            />
            <span v-else class="account-avatar-fallback" aria-hidden="true">{{ menuInitials }}</span>
          </button>
          <nav
            v-if="menuOpen"
            id="signed-in-menu-items"
            class="signed-in-menu-items"
            aria-label="Menu da conta"
            @click="closeMenu"
          >
            <button
              v-if="trainerSignedInId || customerSignedInName"
              type="button"
              @click="trainerSignedInId ? openTrainerReceivedRequests() : openCustomerRequests()"
            >
              Solicitações
            </button>
            <button v-if="trainerSignedInId && activeRole === 'PERSONAL'" type="button" @click="$router.push('/oportunidades')">Oportunidades</button>
            <button v-if="trainerSignedInId && activeRole === 'PERSONAL'" type="button" @click="$router.push('/oportunidades/divulgar')">Divulgar oportunidade</button>
            <button v-if="trainerSignedInId || customerSignedInName" type="button" @click="openMyProfile()">Meu cadastro</button>
            <button type="button" @click="openPersonProfiles()">Meus perfis / Adicionar perfil</button>
            <button v-if="selectableProfiles.length > 1" type="button" @click="openProfileChooser()">
              Alterar perfil
            </button>
            <template v-if="customerIsAdmin && !trainerSignedInId">
              <button type="button" @click="openAdminTrainers()">Gerenciar profissionais</button>
              <button type="button" @click="openAdminCustomers()">Gerenciar clientes</button>
              <button type="button" @click="openAdminAcademies()">Cadastro de academias</button>
              <button type="button" @click="openAdminCities()">Cadastro de cidades</button>
            </template>
            <button type="button" @click="logout()">Sair</button>
          </nav>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.account-role-badge { font-size: 11px; font-weight: 700; padding: 3px 6px; border: 1px solid var(--line); border-radius: 6px; color: var(--muted); white-space: nowrap; }
.signed-in-account-identity {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  gap: 3px;
  min-width: 0;
}
.account-role-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}
.account-role-button:hover {
  border-color: var(--blue);
  background: color-mix(in srgb, var(--blue) 9%, transparent);
}
.account-role-button:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: 2px;
}
.account-avatar {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--line);
}
.signed-in-header-row {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  max-width: 100%;
  min-width: 0;
}
.signed-in-header-row .account-greeting {
  min-width: 0;
  text-align: right;
  overflow-wrap: anywhere;
}

.signed-in-menu {
  position: relative;
  align-self: flex-end;
}
.signed-in-menu-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 38px;
  padding: 7px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.avatar-menu-trigger {
  width: 42px;
  height: 42px;
  padding: 0;
  overflow: hidden;
  border-radius: 50%;
}
.avatar-menu-trigger .account-avatar {
  width: 100%;
  height: 100%;
  border: 0;
}
.account-avatar-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: color-mix(in srgb, var(--blue) 18%, transparent);
  color: var(--ink);
  font-size: 14px;
  font-weight: 800;
}
.avatar-menu-trigger:hover {
  border-color: var(--blue);
}
.signed-in-menu-trigger:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: 2px;
}
.signed-in-menu-items {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 50;
  min-width: 210px;
  max-width: calc(100vw - 30px);
  display: flex;
  flex-direction: column;
  padding: 6px;
  background: #fff;
  color: #243b30;
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.18);
}
html[data-theme='dark'] .signed-in-menu-items {
  background: #1b2623;
  color: #f1f5f3;
}
.signed-in-menu-items button {
  width: 100%;
  padding: 11px 12px;
  background: transparent;
  color: inherit;
  border: 0;
  border-radius: 6px;
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.signed-in-menu-items button:hover,
.signed-in-menu-items button:focus-visible {
  background: rgba(128, 128, 128, 0.14);
}

.fitpeso-home-header-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  gap: 6px;
  min-width: 0;
}
.fitpeso-home-header-actions :deep(.home-city-selector:not(.home-city-selector--right)) {
  width: auto;
  max-width: 100%;
  margin: 0;
}
.fitpeso-home-header-actions
  :deep(.home-city-selector:not(.home-city-selector--right) .home-city-select) {
  width: auto;
  max-width: 100%;
  min-height: 38px;
  padding: 6px 20px 6px 26px;
  font-size: 13px;
  font-weight: 700;
  text-align: right;
  text-align-last: right;
}
.fitpeso-home-header-actions :deep(.home-city-selector:not(.home-city-selector--right) svg) {
  left: 2px;
  width: 16px;
  height: 16px;
}
.fitpeso-home-header-actions :deep(.home-city-selector--right) {
  width: auto;
  max-width: 100%;
  margin: 0;
}
.fitpeso-home-header-actions :deep(.home-city-select) {
  width: auto;
  max-width: 100%;
  min-height: 44px;
  padding: 6px 23px 6px 28px;
  font-size: 13px;
  font-weight: 800;
  text-align: right;
  text-align-last: right;
}
.fitpeso-home-header-actions :deep(.home-city-selector svg) {
  left: 3px;
  width: 16px;
  height: 16px;
}
.header-inline-links {
  flex-wrap: wrap;
  column-gap: 12px;
  row-gap: 0;
  font-size: 13px;
}
.header-inline-links a,
.header-inline-links button {
  font-size: 13px;
  font-weight: 800;
}
.header-inline-links .header-login-link {
  color: #286b4e;
}
.header-inline-links .header-signup-link {
  color: #263f33;
}
html[data-theme='dark'] .header-inline-links .header-login-link {
  color: #55d6a3;
}
html[data-theme='dark'] .header-inline-links .header-signup-link {
  color: #f1f5f3;
}
.fitpeso-home-brand-link,
.fitpeso-home-brand-link:hover,
.fitpeso-home-brand-link:active {
  appearance: none;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  text-decoration: none;
  color: inherit;
  cursor: pointer;
}
.fitpeso-home-brand-link:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: 4px;
  border-radius: 4px;
}
@media (max-width: 520px) {
  .fitpeso-home-header-actions {
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
  }
  .fitpeso-home-header-actions :deep(.home-city-select) {
    padding-right: 18px;
    font-size: 13px;
  }
}

/* Keep visitor login and signup links visible beside the brand on all screen sizes. */
.fitpeso-home-header-actions .header-auth-links {
  display: flex;
  visibility: visible;
  flex-wrap: nowrap;
  flex-shrink: 0;
  align-items: center;
  justify-content: flex-end;
  width: max-content;
  max-width: 100%;
}
</style>
