<template>
  <el-scrollbar v-if="items.length" ref="scrollbar" class="shot-prop-row" :class="{ scrollable: items.length > 3 }" view-class="shot-prop-grid" role="group" aria-label="引用道具" @wheel="scrollProps">
    <div v-for="(reference, index) in items" :key="reference.name" class="shot-material-control shot-prop-item">
      <button type="button" :class="reference.thumb ? 'shot-prop-thumb' : 'shot-reference-emoji'"
        :aria-label="'更换道具「' + reference.label + '」'" title="更换道具"
        @click.stop="emit('edit', props.references.value[index].tokens, $event.currentTarget as HTMLElement)">
        <CanvasThumb v-if="reference.thumb" :item="reference.thumb" label="道具图片" compact passive><UiEmoji emoji="📌" /></CanvasThumb>
        <UiEmoji v-else emoji="📌" />
      </button>
      <span class="shot-reference-name shot-prop-control" :title="reference.label + ' · 双击复制道具名'"
        @dblclick.stop.prevent="copyWithFeedback(basename(reference.name), reference.name)">
        <span class="shot-reference-name-label" :class="{ 'action-success': feedback === reference.name }">{{ reference.label }}</span>
      </span>
    </div>
  </el-scrollbar>
</template>

<script setup lang="ts">
import { computed, ref, type ComputedRef } from 'vue'
import type { ScrollbarInstance } from 'element-plus'
import type { ShotTextToken } from '../shotTextTokens'
import CanvasThumb from './CanvasThumb.vue'
import { basename, type Material } from '../canvas'
import { useActionFeedback } from '../useActionFeedback'
import UiEmoji from './UiEmoji.vue'

type PropItem = { name: string; label: string; thumb?: Material }
const props = defineProps<{ references: ComputedRef<(PropItem & { tokens: ShotTextToken[] })[]> }>()
// Text offsets change on every edit before a prop. Only the edit action needs live offsets.
const items = computed<PropItem[]>(previous => {
  const refs = props.references.value
  return previous && previous.length === refs.length &&
    refs.every(({ name, label }, i) => name === previous[i].name && label === previous[i].label)
    ? previous : refs
})
const emit = defineEmits<{ edit: [tokens: ShotTextToken[], anchor: HTMLElement] }>()
const { feedback, copyWithFeedback } = useActionFeedback()

const scrollbar = ref<ScrollbarInstance>()
function scrollProps(event: WheelEvent) {
  if (event.deltaX || event.shiftKey || event.ctrlKey) return
  const track = scrollbar.value!.wrapRef!
  const before = track.scrollLeft
  track.scrollLeft += event.deltaY
  if (track.scrollLeft !== before) event.preventDefault()
}
</script>
