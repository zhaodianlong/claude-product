<script setup lang="ts">
defineProps<{
  name: string
  filled?: boolean
  label?: string
}>()
</script>

<template>
  <span
    class="material-symbols-outlined"
    :class="{ 'is-filled': filled }"
    :aria-hidden="label ? undefined : 'true'"
    :aria-label="label"
    :role="label ? 'img' : undefined"
    >{{ name }}</span
  >
</template>
