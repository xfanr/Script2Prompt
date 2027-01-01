<template>
  <span class="image-summary">
    <span v-if="settings.ratio" class="ratio">
      <svg v-if="settings.ratio.includes(':')" width="18" height="18" viewBox="0 0 24 24" role="img" :aria-label="settings.ratio">
        <title>{{settings.ratio}}</title>
        <rect v-bind="ratioBox(settings.ratio)" fill="none" stroke="currentColor" stroke-width="1.6" rx="2"/>
      </svg>
      <el-icon v-else :title="settings.ratio"><FullScreen/></el-icon>
      {{settings.ratio}}
    </span>
    <span v-if="settings.resolution">{{settings.resolution.toUpperCase()}}</span>
    <span>{{settings.count}} 张</span>
  </span>
</template>
<script setup lang="ts">
import {FullScreen} from '@element-plus/icons-vue'
import {ratioBox} from '../canvas'
import type {ImageOptions} from '../canvasProject'
defineProps<{settings:ImageOptions}>()
</script>
<style scoped>
.image-summary{display:inline-flex;align-items:center;white-space:nowrap}
.ratio{display:inline-flex;align-items:center;gap:4px}
.image-summary>*+span:before{content:'·';margin:0 6px}
</style>
