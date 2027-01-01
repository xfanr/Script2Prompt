<template>
  <el-input v-if="editing" ref="input" v-model="value" :aria-label="label" :placeholder="'输入' + label"
    @blur="editing = false" @keydown.enter.stop="!($event as KeyboardEvent).isComposing && input?.blur()" />
  <button v-else type="button" class="inline-description" :title="value || undefined" @click="edit">
    <el-icon><WriteIcon /></el-icon><span>{{ value || '添加' + label }}</span>
  </button>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'
import type { InputInstance } from 'element-plus'
import { WriteIcon } from '../icons'

defineProps<{ label: string }>()
const value = defineModel<string>({ required: true })
const editing = ref(false)
const input = ref<InputInstance>()
async function edit() {
  editing.value = true
  await nextTick()
  input.value?.focus()
}
</script>
