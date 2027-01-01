<template>
  <el-popover :visible="open" trigger="click" placement="top" :width="'min(690px, 94vw)'" :persistent="false">
    <template #reference>
      <span class="manager-trigger">
        <el-tooltip :disabled="open" :content="hint" placement="top" :show-after="300">
          <el-button circle text aria-label="视频管理" :aria-expanded="open" @click="open=!open">
            <el-icon v-if="tasks.running" class="is-loading" color="var(--el-color-primary)"><Loading/></el-icon>
            <el-icon v-else><ShotVideoIcon/></el-icon>
          </el-button>
        </el-tooltip>
      </span>
    </template>
    <div v-if="open" class="manager" aria-label="视频管理列表">
      <header>
        <strong>视频管理</strong>
        <el-dropdown trigger="click" @command="scope=$event">
          <el-button text aria-label="集数范围">{{scopeTitle}}<el-icon><ArrowDown/></el-icon></el-button>
          <template #dropdown>
            <EpisodeRangeMenu :episodes="episodes" :scope="scope"/>
          </template>
        </el-dropdown>
        <span class="space"/>
        <el-button :icon="FolderOpened" text circle title="打开视频目录" aria-label="打开视频目录" @click="downloads.openFolder"/>
        <el-button :icon="CloseIcon" text circle aria-label="关闭视频管理" @click="open=false"/>
      </header>
      <nav aria-label="生成状态">
        <button v-for="name in filters" :key="name" :aria-pressed="generationFilter===name" @click="generationFilter=name">
          {{name}} <span>{{name==='全部'?rows.length:rows.filter(r=>r.status===name).length}}</span>
        </button>
      </nav>
      <el-scrollbar ref="scroll" height="min(49vh,490px)">
        <div v-for="row in taskRows" :key="row.id" class="line">
          <el-button link @click="locate(row)">{{row.title}}</el-button>
          <span :class="{error:row.status==='需处理',running:row.job?.stage}">{{row.label}}</span>
          <VideoTimer v-if="row.job?.started && row.job.stage" :started="row.job.started"/>
          <span class="reason" :title="row.job?.error">{{row.job?.error}}</span>
          <el-button v-if="row.job?.error || row.record?.task && !row.job?.stage" type="primary" link @click="locate(row,undefined,true)">{{row.record?.task?'查询结果':row.job?.failure==='生成失败'?'重新生成':'重试'}}</el-button>
          <el-button :icon="Aim" text circle title="定位分镜" :aria-label="'定位 '+row.title" @click="locate(row)"/>
        </div>
        <div v-if="items.length" class="gallery">
          <div v-for="item in items" :key="item.versionId+':'+item.resourceId" class="clip" :class="{chosen:checked(item)}">
            <button class="thumb" :aria-pressed="checked(item)" :disabled="pending(item)" :aria-label="'选择 '+item.title+' 第 '+item.serial+' 条'"
              :title="item.title+' · '+videoHint(item)" @click="overrides.set(item.versionId+':'+item.resourceId,!checked(item))">
              <VideoCover :resource="item.resourceId" :index="item.serial"/>
              <el-icon v-if="checked(item)" class="media-check"><Check/></el-icon>
            </button>
            <button class="number" title="定位并播放" @click="locate(item.row,item.resourceId)">{{item.title}} · {{String(item.serial).padStart(3,'0')}}</button>
            <button class="download" :disabled="pending(item)" :title="downloads.status(item)==='已下载'?'定位本地文件':downloads.status(item)+' · 点击下载'" @click="downloads.run([item])">
              {{downloads.status(item)==='已下载'?'已下载':'未下载'}}
            </button>
          </div>
        </div>
        <div v-else-if="!taskRows.length" class="empty">{{loading?'正在读取视频历史':'暂无符合条件的视频或任务'}}</div>
      </el-scrollbar>
      <footer>
        <div class="selection-tools">
          <el-button text size="small" type="primary" :icon="Finished" :disabled="!items.length" @click="overrides.clear()">选中未下载</el-button>
          <el-button text size="small" :icon="ClearIcon" :disabled="!selected.length" @click="clearSelection()">清空所选项</el-button>
        </div>
        <span v-if="tasks.running">{{hint}}</span>
        <span class="space"/>
        <span v-if="loading">正在读取视频历史</span>
        <el-button v-if="errors.size" type="danger" link @click="refresh++">重试读取（{{ errors.size }}）</el-button>
        <template v-if="batch.running">
          <span>下载进度 {{batch.completed}} / {{batch.total}}</span>
          <el-button round :disabled="batch.stop" @click="batch.stop=true">{{batch.stop?'正在停止':'停止下载'}}</el-button>
        </template>
        <template v-else>
          <el-button v-if="failed.length" link type="danger" @click="downloads.run(failed,true)">重试下载（{{ failed.length }}）</el-button>
          <el-button round type="primary" :disabled="!selected.length || loading" @click="downloads.run(selected,true)">下载所选（{{ selected.length }}）</el-button>
        </template>
      </footer>
    </div>
  </el-popover>
</template>
<script setup lang="ts">
import {computed,ref,reactive,watch} from 'vue'
import EpisodeRangeMenu from './EpisodeRangeMenu.vue'
import {Finished,Loading,FolderOpened,Aim,Check,ArrowDown} from '@element-plus/icons-vue'
import type {Episode,Shot,ShotDetailVersion} from '../types'
import {continuousEpisodes,formatShotNumber} from '../shotNumber'
import {shotVersionLetter} from '../shotVersions'
import {invoke,useCanvas,type NodeDetail} from '../canvas'
import {useGeneration,stages} from '../videoGeneration'
import {videoHint,type DownloadItem} from '../videoDownloads'
import {ShotVideoIcon,CloseIcon,ClearIcon} from '../icons'
import VideoTimer from './VideoTimer.vue'
import VideoCover from './VideoCover.vue'

const props=defineProps<{episode:Episode;episodes:Episode[]}>()
const emit=defineEmits<{locate:[episode:Episode,shot:Shot,version:ShotDetailVersion,retry:boolean]}>()
const canvas=useCanvas(),gen=useGeneration(),downloads=gen.downloads,batch=downloads.batch
const open=ref(false),loading=ref(false),refresh=ref(0)
const scope=ref('邻集'),generationFilter=ref('全部')
const filters=['全部','已完成','进行中','需处理','未生成']
const scopeTitle=computed(()=>props.episodes.find(ep=>ep.id===scope.value)?.title??scope.value)
const scroll=ref<{setScrollTop:(n:number)=>void}>()
watch([scope,generationFilter],()=>scroll.value?.setScrollTop(0))
watch(scope,()=>{overrides.clear();generationFilter.value='全部'})
const errors=reactive(new Set<string>())
const overrides=reactive(new Map<string,boolean>())
const tasks=computed(()=>{
  let running=0,failed=0
  for(const ep of props.episodes) for(const shot of ep.shots) for(const version of shot.detailVersions){
    const job=gen.progress[version.id]
    if(job?.stage===5)running++
    else if(job?.failure==='生成失败')failed++
  }
  return {running,failed}
})
const hint=computed(()=>tasks.value.running ? tasks.value.running+' 项生成中…'
  : tasks.value.failed ? '视频管理 · '+tasks.value.failed+' 项生成失败' : '视频管理')
watch(open,visible=>{
  if(!visible)return
  scope.value='邻集'
  generationFilter.value='全部'
  overrides.clear()
})
const range=computed(()=>{
  if(!open.value)return []
  const episodes=scope.value==='本集'?[props.episode]:scope.value==='邻集'?continuousEpisodes(props.episodes,props.episode)
    :scope.value==='全部'?props.episodes:props.episodes.filter(e=>e.id===scope.value)
  return episodes.flatMap(ep=>ep.shots.flatMap((shot,i)=>shot.detailVersions.flatMap((version,j)=>{
    const title=formatShotNumber(ep,i)+(shot.detailVersions.length>1?shotVersionLetter(j):'')
    return [{ep,shot,version,title,id:version.id}]
  })))
})
watch([range,refresh,canvas.connected],async ([list,,connected],_,cleanup)=>{
  const c=canvas.config.value
  errors.clear()
  loading.value=false
  if(!c || !connected || !list.length)return
  let stopped=false
  cleanup(()=>{stopped=true})
  loading.value=true
  const linked=list.filter(row=>c.nodes[row.id])
  const requests=[]
  for(let i=0;i<linked.length;i+=10){
    const rows=linked.slice(i,i+10)
    const ids=rows.map(row=>c.nodes[row.id].nodeId)
    requests.push(invoke<NodeDetail[]>('details',{projectId:c.projectId,ids,background:true}).catch(()=>[]).then(nodes=>{
      if(stopped)return
      rows.forEach(({id},index)=>{
        const node=nodes.find(n=>n.nodeId===ids[index])
        if(node)gen.mergeHistory(c,id,node)
        else errors.add(id)
      })
    }))
  }
  await Promise.all(requests)
  if(!stopped)loading.value=false
})
const rows=computed(()=>range.value.map(row=>{
  const {id,title}=row,record=canvas.config.value?.videos?.[id],job=gen.progress[id]
  const items=(record?.history??[]).map(({resourceId,serial,createdAt})=>({resourceId,serial,createdAt,versionId:id,title,row}))
  const issue=job?.failure || (record?.task?'待查询生成结果':errors.has(id)?'读取失败':
    canvas.config.value?.nodes[id] && !canvas.connected.value?'未连接画布':'')
  const status=job?.stage?'进行中':issue?'需处理':items.length?'已完成':'未生成'
  const label=job?.stage?stages[job.stage]:issue || (record?.discarded?.length?'已全部丢弃':status)
  return {...row,job,record,status,label,items}
}))
const visible=computed(()=>generationFilter.value==='全部'?rows.value:rows.value.filter(row=>row.status===generationFilter.value))
const taskRows=computed(()=>visible.value.filter(row=>row.status==='进行中'||row.status==='需处理'||generationFilter.value==='未生成')
  .sort((a,b)=>Number(!!b.job?.stage)-Number(!!a.job?.stage)))
const items=computed(()=>visible.value.flatMap(row=>row.items))
const selected=computed(()=>items.value.filter(i=>checked(i)&&!pending(i)))
const failed=computed(()=>items.value.filter(i=>downloads.status(i)==='下载失败'))
function pending(item:DownloadItem){return ['等待下载','下载中'].includes(downloads.status(item))}
function checked(item:DownloadItem){
  return overrides.get(item.versionId+':'+item.resourceId)??(downloads.status(item)!=='已下载')
}
function clearSelection(){
  for(const item of items.value)overrides.set(item.versionId+':'+item.resourceId,false)
}
function locate(row:typeof range.value[number],resource?:string,retry=false){
  if(resource){
    canvas.config.value!.videos![row.id].selected=resource
    gen.playing[row.id]=true
  }
  emit('locate',row.ep,row.shot,row.version,retry)
}
</script>
<style scoped>
.manager-trigger{display:inline-flex}

.manager{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;color:var(--el-text-color-regular);container-type:inline-size}
header,footer,nav,.line{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.manager .el-button{margin:0}
strong{font-size:16px;color:var(--el-text-color-primary)}
.space,.reason{flex:1}
nav{gap:4px}
nav button,.clip button{background:none;border:none;color:inherit;font:inherit;cursor:pointer;padding:0}
nav button{padding:6px 12px;border-radius:7px}
nav span{font-size:12px;margin-left:4px;opacity:.8}
nav button:hover,.clip:hover{background:var(--el-fill-color-light)}
nav button[aria-pressed=true],.clip.chosen{background:var(--el-color-primary-light-9)}
nav button[aria-pressed=true],.chosen .number,.clip .number:hover,.clip .download:hover,.running{color:var(--el-color-primary)}
.line{padding:5px 0;border-bottom:1px solid var(--el-border-color-lighter);margin-right:10px}
.line + .gallery{margin-top:10px}
.line .el-button:first-child{min-width:84px;justify-content:flex-start;font-weight:600}
.line .video-timer{width:auto;height:auto;flex-direction:row;background:none}
.reason{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--el-text-color-secondary)}
.error{color:var(--el-color-danger)}
.gallery{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px 6px;padding-right:10px}
.clip{display:grid;grid-template-columns:minmax(0,1fr);gap:2px;padding:5px;border-radius:10px;text-align:center}
.clip .thumb{display:block;position:relative;aspect-ratio:1;width:100%;overflow:hidden;border-radius:8px;background:var(--el-fill-color)}
.clip .number{font-size:12px;line-height:18px;margin-top:3px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.clip .download{font-size:12px;color:var(--el-text-color-secondary)}
.clip button:disabled{cursor:wait}
.empty{padding:48px;text-align:center;color:var(--el-text-color-secondary)}
.selection-tools{display:flex;align-items:center;gap:8px}
.selection-tools .el-button{height:28px;border-radius:7px;padding:0 9px;font-size:13px}
@container (max-width:630px){.gallery{grid-template-columns:repeat(5,minmax(0,1fr))}}
@container (max-width:530px){.gallery{grid-template-columns:repeat(4,minmax(0,1fr))}}
@container (max-width:420px){.gallery{grid-template-columns:repeat(3,minmax(0,1fr))}}
</style>
