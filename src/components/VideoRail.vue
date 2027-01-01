<template>
  <div class="rail" @dblclick.stop>
    <el-scrollbar v-if="clips.length" ref="strip" class="history-strip" view-class="clips"
      @wheel="scrollHorizontal($event, strip!.wrapRef!)">
      <button v-for="clip in clips" :key="clip.resourceId" :data-resource="clip.resourceId" class="video-thumb"
        :title="videoHint(clip)" :aria-label="'第 '+clip.serial+' 条视频'" :aria-pressed="clip.resourceId===selected"
        @click="record!.selected=clip.resourceId;gen.playing[id]=true">
        <VideoCover :resource="clip.resourceId" :index="clip.serial" />
      </button>
    </el-scrollbar>
    <VideoTimer v-if="job?.started" :started="job.started"/>
    <GenerationTile v-else ref="tile" class="prepare-video"
      :stage="job?.stage===1?job.sync:job?.stage && job.stage!==3?stages[job.stage]:''"
      :credits="job?.prepared?.quote.credits" :previous="job?.previous"
      :pending="!!record?.task && !job?.stage" :error="job?.error" :summary="job?.summary"
      @prepare="prepare" @cancel="delete gen.progress[id]"/>
  </div>
</template>
<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import type {ScrollbarInstance} from 'element-plus'
import GenerationTile from './GenerationTile.vue'
import VideoTimer from './VideoTimer.vue'
import VideoCover from './VideoCover.vue'
import {videoHint} from '../videoDownloads'
import {scrollHorizontal} from '../scrollHorizontal'
import {useCanvas} from '../canvas'
import {useGeneration,stages} from '../videoGeneration'
import type {Shot} from '../types'
const props=defineProps<{shot:Shot;id:string}>()
const gen=useGeneration(),canvas=useCanvas()
const record=computed(()=>canvas.config.value?.videos?.[props.id])
const clips=computed(()=>record.value?.history??[])
const selected=computed(()=>record.value?.selected??clips.value.at(-1)?.resourceId)
const job=computed(()=>gen.progress[props.id])
const strip=ref<ScrollbarInstance>(),tile=ref<InstanceType<typeof GenerationTile>>()
watch([strip,selected],([scrollbar])=>{
  const el=scrollbar?.wrapRef
  const item=el?.querySelector<HTMLElement>('[aria-pressed=true]')
  if(el && item)el.scrollLeft=item.offsetLeft-(el.clientWidth-item.offsetWidth)/2
},{flush:'post'})
function prepare(){
  if(tile.value?.tile)void gen.prepare(props.shot,tile.value.tile)
}
defineExpose({prepare})
</script>
<style scoped>
.rail,.history-strip :deep(.clips){display:flex;gap:8px;min-width:0}
.rail{flex:none;margin-top:var(--output-media-gap);height:52px}
.history-strip{min-width:0;height:calc(100% + var(--history-scroll-gap))}
.history-strip :deep(.clips){position:relative;width:max-content}
.history-strip button{width:52px;height:52px;border-radius:var(--el-border-radius-base)}
.history-strip :deep(.el-scrollbar__bar.is-horizontal){height:4px;bottom:0}
</style>
