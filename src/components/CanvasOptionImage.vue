<template>
  <CanvasHover v-if="desktop" :item="item" placement="left">
    <span class="canvas-thumb option-image" :class="{ 'outfit-preview': emoji !== '🧭' }">
      <span class="canvas-face" :class="{empty: !loading && !url}">
        <el-skeleton-item v-if="loading" variant="image" />
        <el-image v-else-if="url" :src="url" :fit="fit ?? 'cover'" />
        <UiEmoji v-else :emoji="emoji" />
      </span>
    </span>
  </CanvasHover>
</template>

<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { desktop, useCanvas, type Material } from '../canvas'
import type { UiEmojiName } from '../uiEmoji'
import UiEmoji from './UiEmoji.vue'
import CanvasHover from './CanvasHover.vue'

const props = defineProps<{ item?: Material; emoji: UiEmojiName; fit?: 'contain' | 'cover' }>()
const { preview, previewSource } = useCanvas()
const url = ref('')
const loading = ref(false)
watchEffect(async onCleanup => {
  const source = desktop && props.item && previewSource(props.item)
  if (!source || !props.item) {
    loading.value = false
    url.value = ''
    return
  }
  let active = true
  onCleanup(() => { active = false })
  loading.value = true
  const result = await preview(props.item, source).catch(() => '')
  if (active) {
    url.value = result
    loading.value = false
  }
})
</script>
