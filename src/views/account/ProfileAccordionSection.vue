<script setup lang="ts">
import RequestAccordionItem from '../../components/RequestAccordionItem.vue'
import type { SectionCompletion } from '../../utils/trainerProfileCompletion'
defineProps<{ enabled: boolean; section: string; title: string; preview?: string; completion?: SectionCompletion; open: boolean; busy: boolean }>()
defineEmits<{ toggle: [] }>()
</script>
<template>
  <RequestAccordionItem v-if="enabled" :open="open" class="profile-accordion-section field-wide">
    <template #header>
      <h3 class="request-accordion-heading">
        <button :id="'profile-heading-' + section" type="button" class="request-accordion-toggle" :aria-expanded="open" :aria-controls="'profile-panel-' + section" :disabled="busy" @click="$emit('toggle')">
          <span class="request-accordion-title">{{ title }}</span>
          <span v-if="completion" class="profile-section-progress" :class="{ 'profile-section-complete': completion.complete }">
            <span aria-hidden="true">{{ completion.complete ? '✓' : '○' }}</span>
            {{ completion.complete ? 'Completo' : completion.earned + '/' + completion.weight }}<span v-if="!completion.complete" class="sr-only"> pontos</span>
          </span>
          <span v-else class="request-accordion-preview">{{ preview || '' }}</span>
          <span class="request-accordion-chevron" aria-hidden="true"></span>
        </button>
      </h3>
    </template>
    <div v-show="open" :id="'profile-panel-' + section" class="request-accordion-panel" :aria-labelledby="'profile-heading-' + section">
      <p v-if="completion && !completion.complete" class="profile-section-missing">Falta preencher: {{ completion.missing.join('; ') }}.</p>
      <fieldset class="profile-section-fields" :disabled="busy">
        <slot />
      </fieldset>
      <slot name="actions" />
    </div>
  </RequestAccordionItem>
  <slot v-else />
</template>
<style scoped>
.profile-section-fields { display: grid; gap: 12px; border: 0; padding: 0; margin: 0; min-width: 0; }
.profile-accordion-section { min-width: 0; }
.request-accordion-panel { min-width: 0; }
.profile-section-progress { margin-left: auto; flex: 0 0 auto; display: inline-flex; align-items: center; gap: 5px; color: var(--muted); font-size: 12px; font-weight: 600; white-space: nowrap; }
.profile-section-complete { color: #237447; }
.profile-section-missing { color: var(--muted); font-size: 13px; margin: 0; }
.sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
:global(html[data-theme='dark'] .profile-section-complete) { color: #78dbad; }
</style>
