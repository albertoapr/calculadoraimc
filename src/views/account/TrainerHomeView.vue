<script setup lang="ts">
import { useFitpesoContext } from '../../composables/fitpesoContext'
const { openTrainerReceivedRequests } = useFitpesoContext()
</script>

<template>
  <section class="trainer-home-actions" aria-label="Área do personal">
    <h1>Área do personal</h1>
    <button class="primary-button" type="button" @click="openTrainerReceivedRequests">Solicitações</button>
    <RouterLink class="secondary-button" to="/oportunidades">Oportunidades</RouterLink>
  </section>
</template>

<style scoped>
.trainer-home-actions {
  display: grid;
  gap: 14px;
  margin: 24px 0;
  text-align: center;
}
</style>
