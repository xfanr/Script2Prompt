<template>
  <el-scrollbar ref="scrollbar" class="shot-prop-row" view-class="shot-prop-grid" role="group" aria-label="引用道具" @wheel="scrollProps">
    <div v-for="reference in references" :key="reference.from" class="shot-material-control shot-prop-item">
      <CanvasThumb v-if="reference.thumb" :item="reference.thumb" label="道具图片" compact><UiEmoji emoji="📌" /></CanvasThumb>
      <button type="button"
        class="shot-reference-name shot-prop-control"
        :title="reference.label" @click="emit('reveal', reference.from, reference.to)">
        <span v-if="!reference.thumb" class="shot-reference-emoji"><UiEmoji emoji="📌" /></span>
        <span class="shot-reference-name-label">{{ reference.label }}</span>
      </button>
    </div>
  </el-scrollbar>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { ScrollbarInstance } from 'element-plus'
import type { ShotTextToken } from '../shotTextTokens'
import CanvasThumb from './CanvasThumb.vue'
import type { Material } from '../canvas'
import UiEmoji from './UiEmoji.vue'

defineProps<{ references: (ShotTextToken & {thumb?:Material})[] }>()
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
