<script setup lang="ts">
import type { calculateTrainerCompletion } from '../../utils/trainerProfileCompletion'
import type { TrainerProfileSection } from '../../utils/trainerProfileSections'
defineProps<{ completion: ReturnType<typeof calculateTrainerCompletion>; busy: boolean }>()
defineEmits<{ complete: [section?: TrainerProfileSection] }>()
</script>
<template>
  <section class="trainer-completion field-wide" aria-labelledby="trainer-completion-title">
    <div class="completion-heading">
      <h2 id="trainer-completion-title">Seu perfil profissional</h2>
      <strong class="completion-percent" aria-live="polite">{{ completion.percent }}%</strong>
    </div>
    <progress :value="completion.percent" max="100" :aria-label="'Perfil profissional ' + completion.percent + '% completo'" />
    <p v-if="completion.percent === 100">Seu perfil está completo! Mantenha seus dados atualizados.</p>
    <template v-else>
      <p>Complete seu perfil para apresentar melhor seus serviços e ajudar clientes a conhecer seu trabalho.</p>
      <p class="completion-summary">{{ completion.sections.length - completion.remaining.length }} de {{ completion.sections.length }} seções completas.</p>
      <button type="button" class="primary-button" :disabled="busy" @click="$emit('complete')">Completar meu perfil</button>
      <details class="completion-details">
        <summary>O que falta preencher</summary>
        <ul>
          <li v-for="item in completion.remaining" :key="item.id">
            <button type="button" :disabled="busy" class="completion-section-link" @click="$emit('complete', item.id)">
              <strong>{{ item.title }}</strong>
              <span>{{ item.missing.join('; ') }}</span>
            </button>
          </li>
        </ul>
      </details>
    </template>
    <small>O progresso considera os dados salvos. Não equivale à habilitação para contratação.</small>
  </section>
</template>
<style scoped>
.trainer-completion { display:grid; gap:12px; padding:16px; border:1px solid var(--line); border-radius:14px; background:#f2f4ee; color:var(--ink); min-width:0; }
.completion-heading { display:flex; gap:12px; align-items:center; justify-content:space-between; }
.completion-heading h2 { font-size:16px; margin:0; }
.completion-percent { color:#237447; font-size:26px; font-variant-numeric:tabular-nums; }
.trainer-completion progress { appearance:none; width:100%; height:10px; border:0; border-radius:999px; overflow:hidden; background:#dce4da; accent-color:#237447; }
.trainer-completion progress::-webkit-progress-bar { background:#dce4da; border-radius:999px; }
.trainer-completion progress::-webkit-progress-value { background:#237447; border-radius:999px; }
.trainer-completion progress::-moz-progress-bar { background:#237447; border-radius:999px; }
.trainer-completion p,.trainer-completion small { margin:0; color:var(--muted); line-height:1.45; }
.completion-summary { font-weight:600; }
.completion-details summary { cursor:pointer; font-weight:600; }
.completion-details ul { margin:8px 0 0; padding:0; list-style:none; }
.completion-section-link { width:100%; display:grid; gap:3px; padding:10px 0; text-align:left; border:0; border-bottom:1px solid var(--line); color:var(--ink); background:transparent; cursor:pointer; font:inherit; }
.completion-section-link span { color:var(--muted); font-size:13px; }
.completion-section-link:focus-visible { outline:2px solid var(--blue); outline-offset:2px; }
:global(html[data-theme='dark'] .trainer-completion) { background:#1b2720; border-color:#3b4b40; }
:global(html[data-theme='dark'] .completion-percent) { color:#78dbad; }
:global(html[data-theme='dark'] .trainer-completion progress) { background:#34443a; accent-color:#78dbad; }
:global(html[data-theme='dark'] .trainer-completion progress::-webkit-progress-bar) { background:#34443a; }
:global(html[data-theme='dark'] .trainer-completion progress::-webkit-progress-value) { background:#78dbad; }
:global(html[data-theme='dark'] .trainer-completion progress::-moz-progress-bar) { background:#78dbad; }
</style>
