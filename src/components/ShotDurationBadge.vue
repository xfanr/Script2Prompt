<template>
  <span class="shot-duration-badge">
    <span class="shot-duration-text"><strong>{{ (tenths / 10).toFixed(1) }}</strong><span>秒</span></span>
  </span>
</template>

<script setup lang="ts">
defineProps<{ tenths: number }>()
</script>

<style scoped>
.shot-duration-badge {
  display: inline-flex;
  flex: none;
  box-sizing: border-box;
  align-items: center;
  height: 28px;
  padding-inline: 11px;
  border: 1px solid var(--el-border-color);
  border-radius: 999px;
  background: var(--shot-duration-background, var(--el-fill-color-light));
}

.shot-duration-text {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 400;
  line-height: 1;
  white-space: nowrap;
}

.shot-duration-text strong {
  color: var(--shot-duration-color, var(--el-text-color-primary));
  font-family: var(--font-mono);
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}
</style>
