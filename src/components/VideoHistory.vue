<template>
  <div ref="root" class="video-output">
    <div class="cell-title preview-title">
      <span>分镜输出</span>
    </div>
    <div class="media">
      <div class="screen">
        <video v-if="url" ref="player" :key="url" :src="url" controls playsinline preload="metadata"
          @play="pauseOthers" @error="retry" @loadedmetadata="ready=true"/>
        <div class="picture-actions">
          <el-button v-if="changed" :icon="UndoIcon" round size="small" title="还原生成时的分镜内容，可撤销"
            @click="gen.restore(shot,record,current.snapshot!)">快照</el-button>
          <el-button :icon="Download" round size="small" :loading="downloading" aria-label="下载视频" @click="gen.downloads.run([item])">下载</el-button>
          <el-button :icon="Delete" circle size="small" title="丢弃" aria-label="丢弃视频" @click="discard"/>
        </div>
        <el-icon v-if="!ready && !failed" class="video-placeholder"><ShotVideoIcon /></el-icon>
        <el-button v-if="failed" link @click="load">视频读取失败，点击重试</el-button>
      </div>
      <div ref="rail" class="rail">
        <button v-for="(clip,index) in clips" :key="clip.resourceId" :data-resource="clip.resourceId"
          :aria-label="'第 '+(index+1)+' 条视频'" :aria-pressed="clip===current"
          @click="record.selected=clip.resourceId">
          <VideoCover :resource="clip.resourceId" :index="index+1" />
        </button>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import {computed,ref,onMounted,onBeforeUnmount,watch,nextTick} from 'vue'
import VideoCover from './VideoCover.vue'
import {useCanvas,invoke} from '../canvas'
import {useGeneration} from '../videoGeneration'
import {Download,Delete,ShotVideoIcon,UndoIcon} from '../icons'
import {notifyUndo} from '../notification'
import type {Shot} from '../types'
const props=defineProps<{shot:Shot;id:string}>()
const gen=useGeneration(),canvas=useCanvas()
const config=computed(()=>canvas.config.value!)
const record=computed(()=>config.value.videos![props.id])
const clips=computed(()=>record.value.history!)
const current=computed(()=>clips.value.find(c=>c.resourceId===record.value.selected)??clips.value.at(-1)!)
const changed=computed(()=>current.value?.snapshot && gen.changed(props.shot,record.value,current.value.snapshot))
const item=computed(()=>({versionId:props.id,resourceId:current.value.resourceId,title:canvas.plan(props.shot).title}))
const downloading=computed(()=>['等待下载','下载中'].includes(gen.downloads.status(item.value)))
const player=ref<HTMLVideoElement>(),rail=ref<HTMLElement>(),root=ref<HTMLElement>()
const url=ref(''),ready=ref(false),failed=ref(false)
const visible=ref(false)
let retries=0
async function load(){
  const id=current.value.resourceId
  url.value='';ready.value=false;failed.value=false
  try{
    const src=await invoke<string>('videoUrl',{projectId:config.value.projectId,resourceId:id})
    if(current.value?.resourceId===id && visible.value)url.value=src
  }catch{if(current.value?.resourceId===id)failed.value=true}
}
function retry(){
  if(!retries++)void load()
  else {url.value='';failed.value=true}
}
function pauseOthers(){
  document.querySelectorAll<HTMLVideoElement>('.video-output video').forEach(v=>{if(v!==player.value)v.pause()})
}
const viewport=new IntersectionObserver(([entry])=>{visible.value=entry.isIntersecting})
onMounted(()=>viewport.observe(root.value!))
onBeforeUnmount(()=>{viewport.disconnect();player.value?.pause()})
watch([current,visible],()=>{
  player.value?.pause()
  if(!visible.value || !current.value)return
  retries=0
  void load()
},{flush:'post'})
watch(()=>[current.value,clips.value.length],async()=>{
  await nextTick()
  if(!rail.value)return
  const item=rail.value.querySelector<HTMLElement>('[aria-pressed=true]')
  if(item)rail.value.scrollLeft=item.offsetLeft-(rail.value.clientWidth-item.offsetWidth)/2
},{immediate:true})
function discard(){
  const v=record.value,id=props.id,clip=current.value
  const list=v.history!,index=list.indexOf(clip)
  ;(v.discarded??=[]).push(clip.resourceId)
  list.splice(index,1)
  v.selected=(list[index-1]??list[index])?.resourceId
  if(!list.length)gen.playing[id]=false
  const title=canvas.plan(props.shot).title
  notifyUndo('已丢弃视频 '+title,()=>{
      v.discarded=v.discarded!.filter(r=>r!==clip.resourceId)
      list.push(clip);list.sort((a,b)=>a.createdAt-b.createdAt)
      v.selected=clip.resourceId;gen.playing[id]=true
  })
}
</script>
<style scoped>
.video-output{display:flex;flex-direction:column;height:100%;min-height:0}
.media{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;gap:8px}
.screen,.rail button{border-radius:var(--el-border-radius-base);overflow:hidden}
.screen{width:100%;aspect-ratio:1;flex:none;position:relative;display:grid;place-items:center;background:#121417}
.screen .video-placeholder{font-size:72px;color:var(--el-border-color);pointer-events:none}
.screen video{position:absolute;inset:0;object-fit:contain;width:100%;height:100%}
.screen .picture-actions{top:8px;bottom:auto;z-index:1}
@media (hover:hover){
  .screen:not(:hover,:focus-within) .picture-actions{opacity:0;pointer-events:none}
}
.rail{display:flex;gap:8px;overflow-x:auto;scrollbar-width:thin;position:relative;width:100%;height:52px}
.rail button{height:100%;aspect-ratio:1;flex:none;cursor:pointer;border:0;padding:0;background:var(--el-fill-color);color:var(--el-text-color-regular)}
.rail button:hover{outline:1px solid var(--el-color-primary-light-3);outline-offset:-1px}
.rail button[aria-pressed=true]{outline:2px solid var(--el-color-primary);outline-offset:-2px}

</style>
