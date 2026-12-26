<template>
  <div class="canvas-picture">
    <el-image v-if="url" :src="url" fit="contain" @click.stop="$emit('preview')" />
    <el-skeleton-item v-else-if="loading" variant="image" />
    <el-text v-else type="info">暂时无法预览</el-text>
    <div class="picture-actions">
      <el-button :icon="ReplaceFileIcon" round size="small" :title="'更换'+label" @click.stop="$emit('replace')">更换</el-button>
      <el-button :icon="CloseIcon" round size="small" :title="'移除'+label" @click.stop="$emit('remove')">移除</el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { CloseIcon, ReplaceFileIcon } from '../icons'

defineProps<{ url: string; label: string; loading?: boolean }>()
defineEmits(['replace', 'remove', 'preview'])
</script>

<style scoped>
.canvas-picture {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  display: grid;
  place-items: center;
  border-radius: var(--el-border-radius-base);
  background: var(--el-bg-color);
}
.canvas-picture :is(.el-image,.el-skeleton__item) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  cursor: zoom-in;
}
.picture-actions {
  position: absolute;
  right: 8px;
  bottom: 8px;
  display: flex;
  gap: 6px;
}
.picture-actions .el-button {
  margin: 0;
  border: 0;
  background: rgb(0 0 0 / 42%);
  color: white;
}
.picture-actions .el-button:is(:hover, :focus-visible) { background: rgb(0 0 0 / 60%); }
</style>
