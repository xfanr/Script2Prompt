<template>
  <section class="sidebar-brand">
    <div class="brand-mark"><img :src="brandIconUrl" alt="Script2Prompt" /></div>
    <div class="brand-text">
      <strong>短剧工作台</strong>
      <el-tooltip v-if="pendingResults.total > 0" placement="bottom">
        <template #content>
          <div v-for="description in pendingResults.descriptions" :key="description">{{ description }}</div>
        </template>
        <span class="brand-pending-results">{{ pendingResults.total }}</span>
      </el-tooltip>
      <span v-else>Script2Prompt</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import brandIconUrl from '../assets/angry-cat-brand.jpg'

defineProps<{ pendingResults: { total: number; descriptions: string[] } }>()
</script>
