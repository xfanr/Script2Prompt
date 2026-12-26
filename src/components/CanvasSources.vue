<template>
  <div class="media-source">
    <el-icon title="本地"><LocalFileIcon /></el-icon>
    <el-text size="small">{{ file(item)?.name || '未关联' }} {{ item.uses ? '· 引用 '+item.uses+' 次' : '' }}</el-text>
  </div>
  <div class="media-source">
    <el-icon title="即梦"><JimengIcon /></el-icon>
    <el-text size="small" :type="unavailable(item) ? 'danger' : 'info'">{{ state(item) }}</el-text>
  </div>
</template>

<script setup lang="ts">
import { useCanvas, type Material } from '../canvas'
import { JimengIcon, LocalFileIcon } from '../icons'

defineProps<{ item: Material }>()
const { file, state, unavailable } = useCanvas()
</script>
