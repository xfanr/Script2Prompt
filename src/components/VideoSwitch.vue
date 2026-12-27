<template>
  <el-switch class="video-switch" inline-prompt :active-icon="ShotVideoIcon" :inactive-icon="PromptTextIcon"
    :model-value="playing[id] !== false && hasVideos" :disabled="!hasVideos"
    aria-label="切换提示词和视频" :title="!hasVideos ? '暂无视频' : playing[id] === false ? '显示视频' : '显示提示词'"
    @change="value=>playing[id]=Boolean(value)" />
</template>
<script setup lang="ts">
import {PromptTextIcon,ShotVideoIcon} from '../icons'
import {computed} from 'vue'
import {useCanvas} from '../canvas'
import {useGeneration} from '../videoGeneration'
const props=defineProps<{id:string}>()
const {playing}=useGeneration()
const {config}=useCanvas()
const hasVideos=computed(()=>!!config.value?.videos?.[props.id]?.history?.length)
</script>
<style scoped>
.video-switch{position:absolute;top:0;right:0}
</style>
