<template>
  <el-scrollbar v-if="items.length" ref="scrollbar" class="shot-prop-row" view-class="shot-prop-grid" role="group" aria-label="引用道具" @wheel="scrollProps">
    <div v-for="(reference, index) in items" :key="reference.name" class="shot-material-control shot-prop-item">
      <CanvasThumb v-if="reference.thumb" :item="reference.thumb" label="道具图片" compact><UiEmoji emoji="📌" /></CanvasThumb>
      <button type="button"
        class="shot-reference-name shot-prop-control"
        :title="reference.label" @click="reveal(index)">
        <span v-if="!reference.thumb" class="shot-reference-emoji"><UiEmoji emoji="📌" /></span>
        <span class="shot-reference-name-label">{{ reference.label }}</span>
      </button>
    </div>
  </el-scrollbar>
</template>

<script setup lang="ts">
import { computed, ref, type ComputedRef } from 'vue'
import type { ScrollbarInstance } from 'element-plus'
import type { ShotTextToken } from '../shotTextTokens'
import CanvasThumb from './CanvasThumb.vue'
import type { Material } from '../canvas'
import UiEmoji from './UiEmoji.vue'

type PropItem = { name: string; label: string; thumb?: Material }
const props = defineProps<{ references: ComputedRef<(ShotTextToken & PropItem)[]> }>()
// Text offsets change on every edit before a prop. Only the click needs live offsets.
const items = computed<PropItem[]>(previous => {
  const refs = props.references.value
  return previous && previous.length === refs.length &&
    refs.every(({ name, label }, i) => name === previous[i].name && label === previous[i].label)
    ? previous : refs
})
function reveal(index: number) {
  const { from, to } = props.references.value[index]
  emit('reveal', from, to)
}
const emit = defineEmits<{ reveal: [from: number, to: number] }>()

const scrollbar = ref<ScrollbarInstance>()
function scrollProps(event: WheelEvent) {
  if (event.deltaX || event.shiftKey || event.ctrlKey) return
  const track = scrollbar.value!.wrapRef!
  const before = track.scrollLeft
  track.scrollLeft += event.deltaY
  if (track.scrollLeft !== before) event.preventDefault()
}
</script>
