<template>
  <el-popover :visible="open" trigger="click" placement="top" :width="'min(940px, 94vw)'" :persistent="false">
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
        <el-select v-model="scope" aria-label="集数范围" style="width:100px">
          <el-option v-for="s in ['本集','邻集','全集','自选']" :key="s" :value="s"/>
        </el-select>
        <el-select v-model="versions" aria-label="版本范围" style="width:120px">
          <el-option v-for="v in ['当前版本','所有版本']" :key="v" :value="v"/>
        </el-select>
        <el-select v-model="generationFilter" clearable aria-label="生成状态" placeholder="生成状态" style="width:116px">
          <el-option v-for="f in ['未生成','进行中','已完成','已全部丢弃','提交前中断','待查询生成结果','生成失败','状态未知']" :key="f" :value="f"/>
        </el-select>
        <el-select v-model="downloadFilter" clearable aria-label="下载状态" placeholder="下载状态" style="width:116px">
          <el-option v-for="f in ['未下载','等待下载','下载中','已下载','下载失败']" :key="f" :value="f"/>
        </el-select>
        <span class="space"/>
        <el-button link type="primary" @click="downloads.openFolder">打开视频目录</el-button>
        <el-button :icon="CloseIcon" text circle aria-label="关闭视频管理" @click="open=false"/>
      </header>
      <el-select v-if="scope==='自选'" multiple v-model="custom" aria-label="选择集数" placeholder="选择集数">
        <el-option v-for="ep in episodes" :key="ep.id" :label="ep.title" :value="ep.id"/>
      </el-select>
      <div class="line heading">
        <el-checkbox aria-label="全选视频" :disabled="!items.length" :model-value="!!items.length && selected.length===items.length"
          :indeterminate="!!selected.length && selected.length<items.length" @change="setChecked(items,!!$event)"/>
        <span>分镜编号</span><span>视频历史</span><span>生成状态</span><span>下载状态</span><span>操作</span>
      </div>
      <el-scrollbar max-height="min(48vh,440px)">
        <div v-for="row in rows" :key="row.id" class="line">
          <el-checkbox :aria-label="'选择 '+row.title" :disabled="!row.items.length"
            :model-value="!!row.items.length && row.items.every(checked)"
            :indeterminate="row.items.some(checked) && !row.items.every(checked)" @change="setChecked(row.items,!!$event)"/>
          <el-button type="primary" link @click="locate(row)">{{row.title}}</el-button>
          <div class="clips">
            <div v-for="(item,i) in row.items" :key="item.resourceId" class="clip">
              <button class="thumb" :class="{current:item.resourceId===row.current}" :title="'播放 '+row.title+' 第 '+(i+1)+' 条'"
                @click="locate(row,item.resourceId)">
                <VideoCover :resource="item.resourceId" :index="i+1"/>
              </button>
              <el-checkbox :model-value="checked(item)" :aria-label="'下载 '+row.title+' 第 '+(i+1)+' 条'" @change="setChecked([item],!!$event)"/>
              <el-button link :type="downloads.status(item)==='下载失败'?'danger':'default'" :disabled="pending(item)"
                :title="downloads.status(item)+' · 点击下载'" @click="downloads.run([item])">{{ downloads.status(item)==='下载失败'?'重试下载':downloads.status(item) }}</el-button>
            </div>
            <VideoTimer v-if="row.job?.started" :started="row.job.started"/>
            <span v-else-if="errors.has(row.id)" class="error">读取失败</span>
            <span v-else-if="!row.items.length">{{ row.empty }}</span>
          </div>
          <span class="state" :class="{error:row.job?.error}" :title="row.job?.error">
            {{row.job?.stage?stages[row.job.stage]:row.status}}
          </span>
          <div class="download-counts">
            <span v-if="!row.counts.size">—</span>
            <span v-for="[state,count] in row.counts" :key="state" :class="{error:state==='下载失败'}">{{state}} {{count}}</span>
          </div>
          <el-button v-if="row.job?.error || row.status==='待查询生成结果'" type="primary" link @click="locate(row,undefined,true)">{{ row.record?.task?'查询结果':row.status==='生成失败'?'重新生成':'重试' }}</el-button>
          <el-button v-else link @click="locate(row)">定位</el-button>
        </div>
        <div v-if="!rows.length" class="empty">暂无符合条件的分镜</div>
      </el-scrollbar>
      <footer>
        <span>已选 {{selected.length}} 条视频<template v-if="tasks.running"> · {{hint}}</template></span>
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
import {Loading} from '@element-plus/icons-vue'
import type {Episode,Shot,ShotDetailVersion} from '../types'
import {continuousEpisodes,formatShotNumber} from '../shotNumber'
import {shotVersionLetter} from '../shotVersions'
import {invoke,useCanvas,type NodeDetail} from '../canvas'
import {useGeneration,stages} from '../videoGeneration'
import type {DownloadItem} from '../videoDownloads'
import {ShotVideoIcon,CloseIcon} from '../icons'
import VideoTimer from './VideoTimer.vue'
import VideoCover from './VideoCover.vue'

const props=defineProps<{episode:Episode;episodes:Episode[]}>()
const emit=defineEmits<{locate:[episode:Episode,shot:Shot,version:ShotDetailVersion,retry:boolean]}>()
const canvas=useCanvas(),gen=useGeneration(),downloads=gen.downloads,batch=downloads.batch
const open=ref(false),loading=ref(false),refresh=ref(0)
const scope=ref('邻集'),versions=ref('所有版本'),custom=ref<string[]>([])
const generationFilter=ref(''),downloadFilter=ref('')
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
  scope.value='邻集';versions.value='所有版本';custom.value=[props.episode.id]
  generationFilter.value=downloadFilter.value=''
  overrides.clear()
})
const range=computed(()=>{
  if(!open.value)return []
  const episodes=scope.value==='本集'?[props.episode]:scope.value==='邻集'?continuousEpisodes(props.episodes,props.episode)
    :scope.value==='自选'?props.episodes.filter(e=>custom.value.includes(e.id)):props.episodes
  return episodes.flatMap(ep=>ep.shots.flatMap((shot,i)=>shot.detailVersions.flatMap((version,j)=>{
    if(versions.value==='当前版本' && version.detail)return []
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
const rows=computed(()=>range.value.flatMap(row=>{
  const {id,title}=row, record=canvas.config.value?.videos?.[id],job=gen.progress[id]
  const history=record?.history??[]
  const unknown=errors.has(id) || (canvas.config.value?.nodes[id] && (loading.value || !canvas.connected.value))
  const empty=unknown ? (loading.value?'正在读取':'未连接画布') : record?.discarded?.length?'已全部丢弃':'无保留结果'
  let status='未生成'
  if(job?.stage) status='进行中'
  else if(job?.failure) status=job.failure
  else if(record?.task) status='待查询生成结果'
  else if(history.length) status='已完成'
  else if(unknown) status='状态未知'
  else if(record?.discarded?.length) status='已全部丢弃'
  if(generationFilter.value && generationFilter.value!==status)return []
  const counts=new Map<string,number>()
  const items=history.flatMap(({resourceId})=>{
    const item={resourceId,versionId:id,title}
    const state=downloads.status(item)
    if(downloadFilter.value && downloadFilter.value!==state)return []
    counts.set(state,(counts.get(state)??0)+1)
    return [item]
  })
  if(downloadFilter.value && !items.length)return []
  return [{...row,job,record,status,empty,items,counts,current:record?.selected??history.at(-1)?.resourceId}]
}).sort((a,b)=>Number(!!b.job?.stage)-Number(!!a.job?.stage)))
const items=computed(()=>rows.value.flatMap(row=>row.items))
const selected=computed(()=>items.value.filter(i=>checked(i)&&!pending(i)))
const failed=computed(()=>items.value.filter(i=>downloads.status(i)==='下载失败'))
function pending(item:DownloadItem){return ['等待下载','下载中'].includes(downloads.status(item))}
function checked(item:DownloadItem){
  return overrides.get(item.versionId+':'+item.resourceId)??(downloads.status(item)!=='已下载')
}
function setChecked(list:DownloadItem[],value:boolean){
  for(const item of list)overrides.set(item.versionId+':'+item.resourceId,value)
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
.manager{display:grid;gap:10px;min-width:0;color:var(--el-text-color-regular)}
.manager header,.manager footer,.clips{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.manager strong{font-size:16px;color:var(--el-text-color-primary);margin-right:6px}
.space{flex:1}
.line{display:grid;grid-template-columns:22px 96px minmax(90px,1fr) 120px 100px 68px;align-items:center;justify-items:start;gap:8px;padding:6px 12px;border-bottom:1px solid var(--el-border-color-lighter)}
.heading{background:var(--el-fill-color-light);border-radius:6px;padding-block:0}
.clips{gap:8px}
.clips .video-timer{width:62px;height:62px;align-self:flex-start}
.clip{display:grid;position:relative;justify-items:center;gap:3px}
.thumb{border:0;border-radius:6px;overflow:hidden;width:62px;height:62px;cursor:pointer;padding:0;background:var(--el-fill-color)}
.thumb.current,.thumb:hover{outline:2px solid var(--el-color-primary);outline-offset:-2px}
.clip .el-checkbox{position:absolute;top:0;right:0;height:24px;padding:5px;margin:0}
.clip .el-button{font-size:12px}
.download-counts{display:grid;gap:4px}
.manager header .el-button{margin:0}
.state{width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.error{color:var(--el-color-danger)}
.empty{padding:20px;text-align:center}
</style>
