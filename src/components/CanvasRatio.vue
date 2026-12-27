<template>
  <el-segmented v-model="value" :options="ratios" block class="canvas-ratio">
    <template #default="{ item }">
      <span class="ratio-option">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <rect v-bind="ratioBox(String(item))" rx="2" fill="none" stroke="currentColor" stroke-width="1.4" />
        </svg>
        {{ item }}
        <UiEmoji v-if="item===projectRatio" class="default-ratio" emoji="💡" label="跟随项目" />
      </span>
    </template>
  </el-segmented>
</template>
<script setup lang="ts">
import UiEmoji from './UiEmoji.vue'
import { ratioBox } from '../canvas'
defineProps<{ratios:string[];projectRatio?:string}>()
const value=defineModel<string>({required:true})
</script>
<style scoped>
.canvas-ratio { width: 100%; height: 60px; }
.ratio-option { display: grid; justify-items: center; gap: 3px; line-height: 18px; position:relative; }
.canvas-ratio :deep(.el-segmented__item) { padding-inline: 2px; }
.default-ratio { position:absolute;top:0;right:0;width:12px;height:12px; }
</style>
