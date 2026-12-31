<template>
  <footer class="shot-block-actions" @mousedown.prevent>
    <div v-if="$slots.default" class="shot-block-tools"><slot /></div>
    <el-button v-if="switchLabel" :icon="Switch" size="small" text
      @click="emit('switch-block')">{{ switchLabel }}</el-button>
    <el-button v-else-if="showAbandon" size="small" type="danger" @click="emit('abandon')">放弃</el-button>
    <el-button v-if="removeLabel" class="shot-remove" :icon="Delete" size="small" text
      @click="emit('remove')">{{ removeLabel }}</el-button>
  </footer>
</template>

<script setup lang="ts">
import { Delete, Switch } from '../icons'

defineProps<{ removeLabel?: string; switchLabel?: string; showAbandon?: boolean }>()
const emit = defineEmits<{ abandon: []; remove: []; 'switch-block': [] }>()
</script>

<style scoped>
.shot-block-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; padding-top: 10px; border-top: 1px solid var(--el-border-color-lighter); }
.shot-block-tools { display: flex; align-items: center; margin-right: auto; gap: 4px; }
.shot-block-tools :deep(.el-button) { margin: 0; padding-inline: 9px; height: 28px; }
.shot-block-actions > .el-button {
  min-width: 56px; height: 28px; margin: 0; padding-inline: 8px; font-size: 12px;
}
.shot-block-actions .shot-remove:is(:hover, :focus-visible) {
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
}
</style>
