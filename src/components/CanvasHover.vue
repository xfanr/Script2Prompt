<template>
  <el-popover v-if="desktop && item && (item.type === 'audio' || previewSource(item))" :placement="placement ?? 'right'" :show-after="delay ?? 450"
    :popper-options="item.type === 'image' ? menuOptions : undefined"
    :width="item.type === 'audio' ? 320 : 260" :persistent="false" @before-enter="open = true" @after-leave="open = false">
    <template #reference><slot /></template>
    <div v-if="open" class="canvas-pop">
      <CanvasFile :item="item" :label="item.type === 'audio' ? '音频文件' : '图片'" live />
      <CanvasSources v-if="item.type === 'audio'" :item="item" />
    </div>
  </el-popover>
  <slot v-else />
</template>

<script setup lang="ts">
import type { Options } from '@popperjs/core'
import { ref } from 'vue'
import { desktop, useCanvas, type Material } from '../canvas'
import CanvasSources from './CanvasSources.vue'
import CanvasFile from './CanvasFile.vue'

defineProps<{ item?: Material; delay?: number; placement?: 'left' | 'right' }>()
const { previewSource } = useCanvas()
const open = ref(false)

// Align with the menu edge, including multi-column character menus.
const menuOptions: Partial<Options> = {
  modifiers: [{
    name: 'menuEdge', enabled: true, phase: 'beforeRead',
    fn({ state }) {
      const trigger = state.elements.reference as HTMLElement
      const menu = trigger.closest('.el-dropdown__popper, .shot-token-popover')!
      const bounds = menu.getBoundingClientRect()
      state.rects.reference.x += bounds.left - trigger.getBoundingClientRect().left
      state.rects.reference.width = bounds.width
    },
  }],
}
</script>
