<script setup lang="ts">
import AppIcon from '@/components/common/AppIcon.vue'
</script>

<template>
  <header class="sticky top-0 z-20 bg-light-surface px-lg pt-md pb-sm flex items-center gap-xs min-h-[60px]">
    <RouterLink
      to="/me"
      aria-label="返回我的"
      class="w-11 h-11 rounded-full inline-flex items-center justify-center text-light-on-surface hover:bg-pink-100 active:bg-pink-200 transition-colors duration-state-change"
    >
      <AppIcon name="arrow_back" class="text-[24px]" />
    </RouterLink>
    <h1 class="font-headline text-headline-lg text-light-on-surface">关于与帮助</h1>
  </header>

  <main class="flex-1 px-lg flex flex-col gap-xl">
    <section aria-label="版本信息">
      <article class="bg-pink-100 rounded-lg p-xl flex items-center gap-lg">
        <div
          class="w-14 h-14 rounded-lg bg-pink-500 text-light-on-fab flex items-center justify-center shrink-0"
          style="box-shadow: 0 8px 20px rgba(247, 85, 136, 0.25)"
        >
          <AppIcon name="savings" class="text-[28px]" />
        </div>
        <div class="flex flex-col gap-xs">
          <h2 class="font-headline text-headline-md text-light-on-surface">个人消费记账</h2>
          <p class="font-body text-body-md text-light-on-surface-variant">版本 V1.0 · 本地单机版</p>
        </div>
      </article>
    </section>

    <section aria-label="使用说明">
      <article class="bg-light-surface-card rounded-lg p-xl flex flex-col gap-lg card-shadow">
        <h2 class="font-headline text-headline-md text-light-on-surface">使用说明</h2>

        <div class="flex flex-col gap-xs">
          <h3 class="font-title text-title-md text-light-on-surface">1. 如何记一笔</h3>
          <p class="font-body text-body-md text-light-on-surface-variant">
            点击右下角「＋」悬浮按钮，输入金额并选择分类即可保存，10 秒内完成记录。点击账单列表中的任意一条，可以修改金额、日期、备注或删除记录。
          </p>
        </div>

        <div class="border-t border-divider pt-lg flex flex-col gap-xs">
          <h3 class="font-title text-title-md text-light-on-surface">2. 如何备份与恢复</h3>
          <p class="font-body text-body-md text-light-on-surface-variant">
            进入「我的 → 数据备份与恢复」，点击「导出备份」将全部账单与分类保存到手机或电脑；需要恢复时选择该备份文件，校验预览后即可覆盖恢复。
          </p>
        </div>
      </article>
    </section>

    <section aria-label="数据风险说明">
      <article class="bg-warning-container rounded-lg p-xl flex items-start gap-md">
        <AppIcon name="warning" class="text-[24px] text-warning shrink-0 mt-xs" />
        <div class="flex flex-col gap-xs">
          <h2 class="font-title text-title-md text-on-warning-container">数据安全与风险提示</h2>
          <p class="font-body text-body-md text-on-warning-container">
            本应用不上传任何账单数据，所有账单仅保存在当前设备的浏览器本地存储中。清除浏览器缓存、使用无痕模式、更换手机或更换浏览器都会导致数据永久丢失，建议定期导出备份文件。
          </p>
        </div>
      </article>
    </section>
  </main>
</template>
