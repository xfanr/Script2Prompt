<template>
  <CanvasHover v-if="desktop" :item="item" placement="left">
    <span class="option-image">
      <el-image v-if="url" :src="url" fit="cover" />
      <el-skeleton-item v-else variant="image" />
    </span>
  </CanvasHover>
</template>

<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { desktop, useCanvas, type Material } from '../canvas'
import CanvasHover from './CanvasHover.vue'

const props = defineProps<{ item?: Material }>()
const { preview } = useCanvas()
const url = ref('')
watchEffect(async () => {
  url.value = desktop && props.item ? await preview(props.item).catch(() => '') : ''
})
</script>

<style scoped>
.option-image {
  display: inline-flex;
  width: 36px;
  height: 36px;
  flex: none;
  margin-right: 8px;
  overflow: hidden;
  border-radius: var(--el-border-radius-base);
}
.option-image > * { width: 100%; height: 100%; }
</style>
