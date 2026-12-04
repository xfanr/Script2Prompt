<template>
  <div class="shot-block-actions">
    <el-button v-if="removeLabel" class="shot-block-remove" size="small" type="danger" text round
      @click="emit('remove')">{{ removeLabel }}</el-button>
    <el-button size="small" text round @click="emit('cancel')">取消</el-button>
    <el-button size="small" type="primary" round :disabled="confirmDisabled" @click="emit('confirm')">确认</el-button>
  </div>
</template>

<script setup lang="ts">
defineProps<{ removeLabel?: string; confirmDisabled?: boolean }>()
const emit = defineEmits<{ confirm: []; cancel: []; remove: [] }>()
</script>

<style scoped>
.shot-block-actions { display: flex; justify-content: flex-end; gap: 8px; }
.shot-block-actions .el-button { margin: 0; }
.shot-block-actions .shot-block-remove { margin-inline-end: auto; }
</style>
