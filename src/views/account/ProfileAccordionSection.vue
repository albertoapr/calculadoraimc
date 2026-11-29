<script setup lang="ts">
import RequestAccordionItem from '../../components/RequestAccordionItem.vue'
defineProps<{ enabled: boolean; section: string; title: string; preview?: string; open: boolean; busy: boolean }>()
defineEmits<{ toggle: [] }>()
</script>
<template>
  <RequestAccordionItem v-if="enabled" :open="open" class="profile-accordion-section field-wide">
    <template #header>
      <h3 class="request-accordion-heading">
        <button :id="'profile-heading-' + section" type="button" class="request-accordion-toggle" :aria-expanded="open" :aria-controls="'profile-panel-' + section" :disabled="busy" @click="$emit('toggle')">
          <span class="request-accordion-title">{{ title }}</span>
          <span class="request-accordion-preview">{{ preview || '' }}</span>
          <span class="request-accordion-chevron" aria-hidden="true"></span>
        </button>
      </h3>
    </template>
    <div v-show="open" :id="'profile-panel-' + section" class="request-accordion-panel" :aria-labelledby="'profile-heading-' + section">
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
</style>
