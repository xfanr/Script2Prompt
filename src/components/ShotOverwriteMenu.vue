<template>
  <el-popover v-model:visible="visible" trigger="click" placement="bottom-end" :width="300" popper-class="shot-overwrite-popover" :disabled="disabled" :persistent="false">
    <template #reference>
      <el-button v-if="sceneOption" class="title-copy-button" :icon="OverwriteIcon" text type="primary" :disabled="disabled" :title="label" :aria-label="label" />
      <el-button v-else class="status-sync-suffix-icon" link :icon="OverwriteIcon" :disabled="disabled" :title="label" :aria-label="label" />
    </template>
    <div class="material-menu-heading el-select-group__title">
      <UiEmoji :emoji="emoji" /><span>{{ label }}</span>
      <div class="material-menu-scopes">
        <el-checkbox v-model="expanded" size="small" :disabled="localChoices.length === allChoices.length">邻集</el-checkbox>
      </div>
    </div>
    <el-cascader-panel v-model="selected" :options="expanded ? allChoices : localChoices" :border="false"
      :props="{ multiple: true, emitPath: false, disabled: 'current', checkOnClickNode: true }">
      <template #default="{ data }">
        <span :class="{ 'is-episode-start': data.divided }" :title="data.label">{{ data.label }}</span>
      </template>
    </el-cascader-panel>
    <div class="shot-overwrite-footer">
      <el-button v-if="sceneOption" class="circle-toggle" :icon="PositionReference" size="small" text circle
        :bg="includeScenes" :aria-pressed="includeScenes" title="包含场景" aria-label="包含场景" @click="includeScenes = !includeScenes" />
      <el-button type="primary" size="small" round :disabled="!selected.length" @click="confirm">确认</el-button>
    </div>
  </el-popover>
</template>

<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import { OverwriteIcon, PositionReference } from '../icons'
import type { UiEmojiName } from '../uiEmoji'
import UiEmoji from './UiEmoji.vue'

type Choice = { value: string; label: string; current: boolean; divided?: boolean }
const props = defineProps<{
  label: string
  emoji: UiEmojiName
  options: (expanded: boolean) => Choice[]
  disabled?: boolean
  sceneOption?: boolean
}>()
const emit = defineEmits<{ confirm: [values: string[], includeScenes: boolean] }>()
const visible = ref(false)
const expanded = ref(false)
const selected = ref<string[]>([])
const includeScenes = ref(true)
const localChoices = shallowRef<Choice[]>([])
const allChoices = shallowRef<Choice[]>([])
watch(visible, open => {
  if (!open) return
  localChoices.value = props.options(false)
  allChoices.value = props.options(true)
  expanded.value = false
  selected.value = []
  includeScenes.value = true
})
function confirm() {
  emit('confirm', [...selected.value], Boolean(props.sceneOption && includeScenes.value))
  visible.value = false
}
</script>
