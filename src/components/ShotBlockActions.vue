<template>
  <footer class="shot-block-actions" @mousedown.prevent>
    <el-button v-if="removeLabel" size="small" type="danger" text
      @click="emit('remove')">{{ removeLabel }}</el-button>
    <el-button size="small" type="danger" @click="emit('abandon')">放弃</el-button>
  </footer>
</template>

<script setup lang="ts">
defineProps<{ removeLabel?: string }>()
const emit = defineEmits<{ abandon: []; remove: [] }>()
</script>

<style scoped>
.shot-block-actions { display: flex; justify-content: flex-end; gap: 8px; padding-top: 10px; border-top: 1px solid var(--el-border-color-lighter); }
.shot-block-actions .el-button { min-width: 56px; height: 28px; margin: 0; padding-inline: 8px; font-size: 12px; }
</style>
