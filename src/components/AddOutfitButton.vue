<template>
  <el-popover v-model:visible="visible" trigger="click" placement="bottom-start" :width="250"
    @show="nextTick(() => nameInput?.focus())" @hide="name = ''">
    <template #reference>
      <el-button v-if="iconOnly" :icon="AddIcon" text size="small" title="新增服装" aria-label="新增服装" />
      <el-button v-else :icon="AddIcon" size="small" round>新增服装</el-button>
    </template>
    <form @submit.prevent="confirm" @keydown.esc.stop.prevent="visible = false">
      <el-input ref="nameInput" v-model="name" class="joined-primary-input" placeholder="服装名称" aria-label="服装名称">
        <template #append><el-button type="primary" native-type="submit" :disabled="!name.trim()">确认</el-button></template>
      </el-input>
    </form>
  </el-popover>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'
import type { InputInstance } from 'element-plus'
import { AddIcon } from '../icons'
import { notify } from '../notification'

const props = defineProps<{
  names: string[]
  iconOnly?: boolean
}>()
const emit = defineEmits<{ add: [name: string] }>()
const visible = ref(false)
const name = ref('')
const nameInput = ref<InputInstance>()

function confirm() {
  const value = name.value.trim()
  if (!value) return
  if (props.names.some(existing => existing.trim() === value)) {
    notify.warning('同一角色的服装名称不能重复')
    return
  }
  emit('add', value)
  visible.value = false
  name.value = ''
}
</script>
