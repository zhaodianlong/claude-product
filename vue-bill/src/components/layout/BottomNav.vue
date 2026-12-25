<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '@/components/common/AppIcon.vue'

const route = useRoute()
const activeTab = computed(() => (route.meta.tab as string | undefined) ?? 'bills')

const tabs = [
  { key: 'bills', label: '账单', icon: 'receipt_long', to: '/bills' },
  { key: 'stats', label: '统计', icon: 'bar_chart', to: '/stats' },
  { key: 'me', label: '我的', icon: 'person', to: '/me' },
] as const
</script>

<template>
  <nav
    aria-label="主导航"
    class="fixed bottom-0 inset-x-0 z-30 max-w-[480px] mx-auto bg-light-surface-card border-t border-divider bottom-nav-safe"
  >
    <div class="grid grid-cols-3 h-16 items-center">
      <RouterLink
        v-for="tab in tabs"
        :key="tab.key"
        :to="tab.to"
        :aria-current="activeTab === tab.key ? 'page' : undefined"
        class="flex flex-col items-center justify-center gap-xs h-full transition-colors duration-state-change"
        :class="
          activeTab === tab.key
            ? 'text-pink-600'
            : 'text-light-on-surface-variant hover:text-light-on-surface'
        "
      >
        <AppIcon :name="tab.icon" :filled="activeTab === tab.key" class="text-[24px]" />
        <span class="font-label text-label-sm">{{ tab.label }}</span>
      </RouterLink>
    </div>
  </nav>
</template>
