<template>
  <div class="shot-prop-row" role="group" aria-label="引用道具">
    <el-button v-if="references.length > pageSize" class="config-side-action shot-prop-page shot-prop-previous"
      :icon="ArrowLeft" :disabled="firstVisible === 0" type="primary" text
      title="上一页道具" aria-label="上一页道具" @click="pageReferences(-1)" />
    <div ref="track" class="shot-prop-grid" @scroll.passive="pageReferences()">
      <button v-for="reference in references" :key="reference.label" type="button"
        class="shot-material-control shot-reference-name shot-prop-control"
        :title="reference.label" @click="emit('reveal', reference.from, reference.to)">
        <span class="shot-reference-emoji"><UiEmoji emoji="📌" /></span>
        <span class="shot-reference-name-label">{{ reference.label }}</span>
      </button>
    </div>
    <el-button v-if="references.length > pageSize" class="config-side-action shot-prop-page shot-prop-next"
      :icon="ArrowRight" :disabled="firstVisible >= references.length - pageSize" type="primary" size="small" text
      title="下一页道具" aria-label="下一页道具" @click="pageReferences(1)" />
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { ArrowLeft, ArrowRight } from '../icons'
import type { ShotTextToken } from '../shotTextTokens'
import UiEmoji from './UiEmoji.vue'

const props = defineProps<{ references: ShotTextToken[] }>()
const emit = defineEmits<{ reveal: [from: number, to: number] }>()
const pageSize = 3
const track = ref<HTMLElement>()
const firstVisible = ref(0)

function pageReferences(direction = 0) {
  const list = track.value
  if (!list || props.references.length <= pageSize) {
    firstVisible.value = 0
    return
  }
  const step = list.children[1].getBoundingClientRect().left - list.children[0].getBoundingClientRect().left
  const start = Math.round(list.scrollLeft / step)
  if (!direction) {
    firstVisible.value = start
    return
  }
  const page = direction < 0 ? Math.ceil(start / pageSize) - 1 : Math.floor(start / pageSize) + 1
  list.scrollTo({ left: page * pageSize * step })
}
</script>
