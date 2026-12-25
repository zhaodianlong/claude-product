<script setup lang="ts">
defineProps<{
  icon: string
  title: string
  description: string
}>()
</script>

<template>
  <section class="flex-1 flex flex-col items-center justify-center py-2xl text-center gap-md">
    <div
      class="w-16 h-16 rounded-full bg-pink-100 flex items-center justify-center text-3xl"
      aria-hidden="true"
    >
      {{ icon }}
    </div>
    <div class="flex flex-col gap-xs">
      <p class="font-title text-title-md text-light-on-surface">{{ title }}</p>
      <p class="font-body text-body-md text-light-on-surface-variant">{{ description }}</p>
    </div>
    <slot />
  </section>
</template>
