<template>
  <div class="shot-status-input el-input el-input--large">
    <div class="el-input__wrapper" @click.self="input?.focus()">
      <el-input ref="input" v-model="value" type="textarea" resize="none" :autosize="{ minRows: 1, maxRows: 2 }"
        :placeholder="'输入' + label" :aria-label="label" />
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { InputInstance } from 'element-plus'

const input = ref<InputInstance>()
defineProps<{ label: string }>()
const value = defineModel<string>()
</script>

<style scoped>
.shot-status-input .el-input__wrapper {
  height: var(--material-height);
  box-sizing: border-box;
  gap: 8px;
  cursor: text;
}

.shot-status-input .el-input__wrapper:focus-within {
  box-shadow: 0 0 0 1px var(--el-input-focus-border-color) inset;
}

.el-textarea {
  min-width: 0;
  flex: 1;
}

.shot-status-input :deep(.el-textarea__inner) {
  padding: 0;
  background: transparent;
  box-shadow: none;
  border-radius: 0;
  font-size: 13px;
  line-height: 18px;
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}

.shot-status-input:hover :deep(.el-textarea__inner) {
  scrollbar-color: var(--el-scrollbar-bg-color, var(--el-border-color-darker)) transparent;
}
</style>
