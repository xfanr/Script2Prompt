<template>
  <div ref="root" class="video-output">
    <div class="cell-title preview-title">
      <span>分镜输出</span>
    </div>
    <div class="media">
      <div class="screen">
        <video v-if="url" ref="player" :key="url" :src="url" controls playsinline preload="metadata"
          @seeking="seeking=true" @seeked="seeking=false" @play="onPlay" @error="retry" @loadedmetadata="ready=true"/>
        <div class="picture-actions">
          <el-button v-if="changed" :icon="UndoIcon" round size="small" title="还原生成时的分镜内容，可撤销"
            @click="gen.restore(shot,record,current.snapshot!)">快照</el-button>
          <el-button :icon="CameraIcon" round size="small" :loading="capturing" :disabled="!ready || seeking"
            title="截取当前画面，保存到画布和本地创作目录" @click="capture">截取</el-button>
          <el-button :icon="Download" round size="small" :loading="downloading" aria-label="下载视频" @click="gen.downloads.run([item])">下载</el-button>
          <el-button :icon="Delete" circle size="small" title="丢弃" aria-label="丢弃视频" @click="discard"/>
        </div>
        <el-icon v-if="!ready && !failed" class="video-placeholder"><ShotVideoIcon /></el-icon>
        <el-button v-if="failed" link @click="load(true)">视频读取失败，点击重试</el-button>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import {computed,ref,onMounted,onBeforeUnmount,watch} from 'vue'
import {useCanvas,invoke,desktop,report,errorText} from '../canvas'
import {useGeneration} from '../videoGeneration'
import {CameraIcon,Download,Delete,ShotVideoIcon,UndoIcon} from '../icons'
import {notifyUndo,notify,notifyAction} from '../notification'
import type {Shot} from '../types'
const props=defineProps<{shot:Shot;id:string}>()
const gen=useGeneration(),canvas=useCanvas()
const config=computed(()=>canvas.config.value!)
const record=computed(()=>config.value.videos![props.id])
const clips=computed(()=>record.value.history!)
const current=computed(()=>clips.value.find(c=>c.resourceId===record.value.selected)??clips.value.at(-1)!)
const changed=computed(()=>current.value?.snapshot && gen.changed(props.shot,record.value,current.value.snapshot))
const item=computed(()=>({versionId:props.id,resourceId:current.value.resourceId,serial:current.value.serial,createdAt:current.value.createdAt,title:canvas.plan(props.shot).title}))
const downloading=computed(()=>['等待下载','下载中'].includes(gen.downloads.status(item.value)))
const player=ref<HTMLVideoElement>(),root=ref<HTMLElement>()
const url=ref(''),ready=ref(false),failed=ref(false)
const visible=ref(false)
const seeking=ref(false),capturing=ref(false)
let retries=0
async function load(remote=false){
  const id=current.value.resourceId
  url.value='';ready.value=false;failed.value=false;seeking.value=false
  try{
    const src=await invoke<string>('videoUrl',{projectId:config.value.projectId,resourceId:id,remote})
    if(current.value?.resourceId===id && visible.value)url.value=src
  }catch{if(current.value?.resourceId===id)failed.value=true}
}
function retry(){
  if(!retries++)void load(true)
  else {url.value='';failed.value=true}
}
function onPlay(){
  if(!url.value.startsWith('s2p:'))
    void invoke('cacheVideo',{projectId:config.value.projectId,resourceId:current.value.resourceId}).catch(()=>{})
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
async function capture(){
  const video=player.value!
  video.pause()
  const folder=canvas.prefs.value.folder
  if(!folder || !canvas.connected.value){
    notify.warning(!folder?'请先选择项目目录':'请先关联即梦画布')
    canvas.configure()
    return
  }
  const {projectId}=config.value
  const {resourceId,title}=item.value
  const time=video.currentTime
  let name='图片-截取-'+title+'-'+String(Math.round(time*1000)).padStart(6,'0')
  while(canvas.nodes.value.some(n=>n.type==='image' && n.title===name))name+='+'
  capturing.value=true
  try{
    let source=video
    // A remote stream can play without granting canvas pixel access.
    if(video.readyState<2 || /^https?:/.test(video.currentSrc)){
      const local=video.currentSrc.startsWith('s2p:') ? video.currentSrc : await invoke<string>('frameSource',{projectId,resourceId})
      source=document.createElement('video')
      await new Promise<void>((resolve,reject)=>{
        source.onloadedmetadata=()=>{source.currentTime=time}
        source.onseeked=()=>resolve()
        source.onerror=()=>reject(Error('无法读取视频画面'))
        source.src=local
      })
    }
    if(source.readyState<2)throw Error('画面尚未加载，请稍后重试')
    const frame=document.createElement('canvas')
    frame.width=source.videoWidth
    frame.height=source.videoHeight
    frame.getContext('2d')!.drawImage(source,0,0)
    const blob=await new Promise<Blob|null>(resolve=>frame.toBlob(resolve,'image/png'))
    if(!blob)throw Error('无法导出视频画面')
    const png=new Uint8Array(await blob.arrayBuffer())
    const saved:{id:string;title:string}=await desktop!.canvas('saveFrame',{folder,title:name,png})
    async function upload(){
      try{
        const {nodeId}=await invoke<{nodeId:string}>('upload',{projectId,...saved})
        if(canvas.config.value?.projectId===projectId){
          canvas.nodes.value=[...canvas.nodes.value,{nodeId,title:saved.title,type:'image',status:'success'}]
        }
        notifyAction('已保存到画布和创作目录 · '+saved.title+'.png','打开目录',()=>void invoke('openCreations',{folder}).catch(report))
      }catch(e){
        notifyAction('截取画面已保存到创作目录，上传失败 · '+errorText(e),'重试上传',upload,'warning')
      }
    }
    await upload()
  }catch(e){report(e)}
  finally{capturing.value=false}
}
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
.video-output{display:flex;flex-direction:column;flex:1;min-height:0}
.media{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;gap:var(--output-media-gap)}
.screen{border-radius:var(--el-border-radius-base);overflow:hidden}
.screen{width:100%;aspect-ratio:1;flex:none;position:relative;display:grid;place-items:center;background:#121417}
.screen .video-placeholder{font-size:72px;color:var(--el-border-color);pointer-events:none}
.screen video{position:absolute;inset:0;object-fit:contain;width:100%;height:100%}
.screen .picture-actions{top:8px;bottom:auto;z-index:1;max-width:calc(100% - 16px);flex-wrap:wrap;justify-content:flex-end}
@media (hover:hover){
  .screen:not(:hover,:focus-within) .picture-actions{opacity:0;pointer-events:none}
}
</style>
