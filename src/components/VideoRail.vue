<template>
  <div class="rail" @dblclick.stop>
    <el-scrollbar v-if="clips.length" ref="strip" class="history-strip" view-class="clips">
      <button v-for="(clip,index) in clips" :key="clip.resourceId" :data-resource="clip.resourceId"
        :aria-label="'第 '+(index+1)+' 条视频'" :aria-pressed="clip.resourceId===selected"
        @click="record!.selected=clip.resourceId;gen.playing[id]=true">
        <VideoCover :resource="clip.resourceId" :index="index+1" />
      </button>
    </el-scrollbar>
    <VideoTimer v-if="job?.started" :started="job.started"/>
    <button v-else ref="tile" class="prepare-video" :title="hint" :aria-label="hint"
      :disabled="job?.stage!==3 && (!!job?.stage || (canvas.busy.value && !canvas.operation.value?.shotId && !record?.task))"
      :class="{ready:job?.stage===3,failed:job?.error}" @click="job?.stage===3 ? delete gen.progress[id] : prepare()">
      <el-icon v-if="job?.stage===3"><CheckCorrectIcon/></el-icon>
      <el-icon v-else-if="job?.stage" class="is-loading"><Loading/></el-icon>
      <el-icon v-else-if="missing"><WarningFilled/></el-icon>
      <el-icon v-else-if="job?.error || record?.task"><ReplaceFileIcon/></el-icon>
      <el-icon v-else><AddIcon/></el-icon>
      <span v-if="label">{{ label }}</span>
    </button>
  </div>
</template>
<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import type {ScrollbarInstance} from 'element-plus'
import {Loading} from '@element-plus/icons-vue'
import {AddIcon,CheckCorrectIcon,ReplaceFileIcon,WarningFilled} from '../icons'
import VideoTimer from './VideoTimer.vue'
import VideoCover from './VideoCover.vue'
import {useCanvas} from '../canvas'
import {useGeneration,stages} from '../videoGeneration'
import type {Shot} from '../types'
const props=defineProps<{shot:Shot;id:string}>()
const gen=useGeneration(),canvas=useCanvas()
const record=computed(()=>canvas.config.value?.videos?.[props.id])
const clips=computed(()=>record.value?.history??[])
const selected=computed(()=>record.value?.selected??clips.value.at(-1)?.resourceId)
const job=computed(()=>gen.progress[props.id])
const missing=computed(()=>job.value?.error==='缺少素材')
const label=computed(()=>{
  const stage=job.value?.stage
  if(stage===6)return '等待'
  if(stage===1)return job.value?.sync
  if(stage)return stage===3?'就绪':stages[stage]
  if(record.value?.task)return '查询'
  return missing.value?'缺失':job.value?.error?'重试':''
})
const hint=computed(()=>{
  if(job.value?.stage===3)return '取消本次报价'
  if(job.value?.stage===1){
    if(label.value==='检查')return '正在检查素材和画布'
    if(label.value==='同步')return '正在同步视频节点'
    return '正在同步素材，已完成 '+label.value
  }
  return job.value?.error || label.value || '同步节点并获取报价'
})
const strip=ref<ScrollbarInstance>(),tile=ref<HTMLButtonElement>()
watch([strip,selected],([scrollbar])=>{
  const el=scrollbar?.wrapRef
  const item=el?.querySelector<HTMLElement>('[aria-pressed=true]')
  if(el && item)el.scrollLeft=item.offsetLeft-(el.clientWidth-item.offsetWidth)/2
},{flush:'post'})
function prepare(){
  if(tile.value)void gen.prepare(props.shot,tile.value)
}
defineExpose({prepare})
</script>
<style scoped>
.rail,.history-strip :deep(.clips){display:flex;gap:8px;min-width:0}
.rail{flex:none;margin-top:var(--output-media-gap);height:52px}
.history-strip{min-width:0}
.history-strip :deep(.clips){position:relative}
button{box-sizing:border-box;width:52px;height:52px;flex:none;cursor:pointer;border:0;padding:0;overflow:hidden;border-radius:var(--el-border-radius-base);background:var(--el-fill-color);color:var(--el-text-color-regular)}
.history-strip button:hover{outline:1px solid var(--el-color-primary-light-3);outline-offset:-1px}
.history-strip button[aria-pressed=true]{outline:2px solid var(--el-color-primary);outline-offset:-2px}
.prepare-video{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:1px dashed var(--el-border-color);background:var(--el-fill-color-light);font:12px/1.2 var(--el-font-family)}
.prepare-video .el-icon{font-size:16px}
.prepare-video:disabled{cursor:default}
.prepare-video.failed{color:var(--el-color-danger)}
.prepare-video:enabled:hover,.prepare-video.ready{color:var(--el-color-primary);border-color:currentColor}
</style>
