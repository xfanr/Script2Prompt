<template>
  <el-popconfirm v-if="conflict" virtual-triggering :reference-el="conflict.anchor" :trigger="[]" :visible="true"
    :title="conflict.title" confirm-button-text="覆盖" cancel-button-text="跳过" placement="bottom"
    @confirm="conflict.resolve(true)" @cancel="conflict.resolve(false)" @update:visible="!$event && conflict.resolve(false)" />
  <el-dialog :model-value="!!missing" title="缺少素材" class="app-modal" width="620px" align-center append-to-body @update:model-value="!$event && clearMissing()">
    <div v-for="item in missing?.items" :key="key(item)" class="canvas-row missing-material">
      <span>{{ item.name }} · {{ item.type==='audio'?'音频':'图片' }}</span>
      <CanvasSources :item="item" />
      <el-button type="primary" link @click="picker=item">{{ unavailable(item)?'关联素材':'更换素材' }}</el-button>
    </div>
    <template #footer><el-button type="primary" @click="missing?.retry()">重试</el-button></template>
  </el-dialog>
  <el-dialog :model-value="!!picker" :title="picker?.reference?'添加参考图':'关联素材 · '+picker?.name" class="app-modal" width="620px" align-center append-to-body @open="search=''" @close="picker=undefined">
    <template v-if="picker">
      <div class="canvas-row">
        <el-segmented v-model="source" :options="sources" aria-label="素材来源" />
        <el-input v-model="search" clearable :prefix-icon="Search" placeholder="搜索素材" />
      </div>
      <el-scrollbar ref="scroll" v-loading="loading" height="398px" view-class="canvas-picker-list">
        <div v-if="picker.type==='image'" class="canvas-grid">
          <el-popover v-for="entry in choices" :key="entry.id" placement="left" :width="300" :show-after="420"
            :disabled="!entry.url" :persistent="false" :enterable="false">
            <template #reference>
              <button class="canvas-thumb" :data-id="entry.id" :title="entry.name" :disabled="saving" @click="select(entry)">
                <span class="canvas-face">
                  <el-image v-if="entry.url" :src="entry.url" fit="contain" lazy />
                  <el-skeleton-item v-else-if="entry.url===undefined" variant="image" />
                  <el-text v-else size="small">预览不可用</el-text>
                  <el-tag v-if="entry.match" size="small">同名</el-tag>
                </span>
                <span class="canvas-caption">{{entry.name}}</span>
              </button>
            </template>
            <el-image :src="entry.url" fit="contain" style="display:block;max-height:300px"/>
          </el-popover>
        </div>
        <template v-else>
          <div v-for="entry in choices" :key="entry.id" class="canvas-row">
            <el-button text :icon="PlayIcon" :title="entry.name" @click="listen(entry)"><el-text truncated>{{ entry.name }}</el-text></el-button>
            <el-tag v-if="entry.match" size="small">同名</el-tag>
            <el-button type="primary" link :disabled="saving" @click="select(entry)">关联</el-button>
          </div>
        </template>
        <el-empty v-if="!loading && !choices.length" :image-size="64" :description="empty" />
      </el-scrollbar>
      <audio v-if="sample" controls autoplay class="canvas-audio-preview" :src="sample" />
      <div class="canvas-row picker-footer">
        <el-button type="primary" link :icon="LocalFileIcon" @click="choose">选择本地文件</el-button>
        <el-text v-if="source==='本地创作' && !picker.reference" size="small" type="info">采用后将移入素材目录</el-text>
        <el-text size="small" type="info">{{ choices.length }} {{picker.type==='image'?'张图片':'条音频'}}</el-text>
      </div>
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue'
import { basename, key, invoke, report, useCanvas, type LocalFile } from '../canvas'
import CanvasSources from './CanvasSources.vue'
import { Search, PlayIcon, LocalFileIcon } from '../icons'
const {conflict,picker,missing,bind,bindCloud,unavailable,nodes,clearMissing,config,prefs,connected,refreshCloud}=useCanvas()
const sources=['本地素材','本地创作','云端画布']
const source=ref(localStorage.getItem('s2p.pickerSource')||sources[0])
const search=ref(''),sample=ref(''),loading=ref(false),saving=ref(false)
const scroll=ref<{setScrollTop:(v:number)=>void;wrapRef:HTMLElement}>()
const files=ref<LocalFile[]>([])
const cloud=computed(()=>source.value==='云端画布')
const urls=ref<Record<string,string>>({})
interface Entry {id:string; name:string; url?:string; file?:LocalFile}
const choices=computed(()=>{
  const item=picker.value!
  const query=search.value.trim().toLowerCase()
  const entries:Entry[]=cloud.value
    ? nodes.value.filter(n=>n.status==='success' && n.type===item.type).map(n=>({id:n.nodeId,name:n.title,url:urls.value[n.nodeId]}))
    : files.value.map(file=>({id:file.id,name:file.name,url:file.url,file}))
  return entries.filter(e=>e.name.toLowerCase().includes(query))
    .map(e=>({...e,match:key({type:item.type,name:basename(e.name)})===key(item)}))
    .sort((a,b)=>Number(b.match)-Number(a.match))
})
const empty=computed(()=>cloud.value && !connected.value?'尚未连接即梦画布':
  !cloud.value && !prefs.value.folder?'请先设置项目目录':search.value?'没有匹配的素材':'暂无可用素材')
watch(source,v=>localStorage.setItem('s2p.pickerSource',v))
watch(picker,()=>{urls.value={};search.value=''})
watch([picker,source],async ([item],_,cleanup)=>{
  sample.value=''
  files.value=[]
  loading.value=false
  if(!item)return
  if(cloud.value){
    await refreshCloud([]).catch(report)
    return
  }
  if(!prefs.value.folder)return
  let active=true
  cleanup(()=>active=false)
  loading.value=true
  const creation=source.value==='本地创作'
  const list=await invoke<LocalFile[]>('pickerFiles',{folder:prefs.value.folder,type:item.type,creation}).catch(report)
  if(active){
    files.value=list||[]
    loading.value=false
  }
})
watch([picker,source,search,scroll,nodes],async (_,__,cleanup)=>{
  scroll.value?.setScrollTop(0)
  if(!scroll.value || !cloud.value || !connected.value || picker.value?.type!=='image')return
  let active=true
  const projectId=config.value!.projectId
  const observer=new IntersectionObserver(async entries=>{
    const ids:string[]=[]
    for(const e of entries)if(e.isIntersecting){
      observer.unobserve(e.target)
      const id=(e.target as HTMLElement).dataset.id!
      if(!(id in urls.value))ids.push(id)
    }
    if(!ids.length)return
    const links=await invoke<Record<string,string>>('resources',{projectId,ids}).catch(report)
    if(!active)return
    for(const id of ids){
      const resourceId=links?.[id]
      if(!resourceId){urls.value[id]='';continue}
      invoke<string>('preview',{projectId,resourceId,type:'image'}).catch(()=>'').then(url=>{if(active)urls.value[id]=url})
    }
  })
  cleanup(()=>{active=false;observer.disconnect()})
  await nextTick()
  if(active)scroll.value.wrapRef.querySelectorAll('[data-id]').forEach(el=>observer.observe(el))
},{flush:'post'})
async function select(entry:Entry){
  const item=picker.value!
  saving.value=true
  try{
    if(entry.file)await bind(item,{...entry.file,creation:source.value==='本地创作'})
    else await bindCloud(item,entry.id)
  }catch(e){report(e)}finally{saving.value=false}
}
async function choose(){
  const item=picker.value!
  const f=await invoke<LocalFile>('pick',{type:item.type}).catch(report)
  if(f) await bind(item,f).catch(report)
}
async function listen(entry:Entry){
  sample.value=''
  const item=picker.value,tab=source.value
  if(entry.file){await nextTick();sample.value=entry.file.url;return}
  const projectId=config.value!.projectId
  try{
    const links=await invoke<Record<string,string>>('resources',{projectId,ids:[entry.id]})
    if(!links[entry.id])throw Error('暂无可用音频')
    const url=await invoke<string>('preview',{projectId,resourceId:links[entry.id],type:'audio'})
    if(item===picker.value && tab===source.value)sample.value=url
  }catch(e){report(e)}
}
</script>

<style scoped>
.picker-footer { margin-top: 12px; padding-top:12px; border-top:1px solid var(--el-border-color-lighter); }
.canvas-thumb { background:none; border:0; font:inherit; color:inherit; cursor:pointer; }
.canvas-face .el-tag { position:absolute; top:5px; left:5px; border:none; }
.canvas-row .el-button.is-text { flex:1; min-width:0; justify-content:flex-start; }
.canvas-row .el-button.is-text :deep(> span) { min-width:0; }
.canvas-row .el-segmented { flex:none; }
.missing-material { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 112px auto; overflow-wrap: anywhere; }
.canvas-audio-preview {
  display: block;
  max-width: 100%;
  margin: 16px auto 0;
}
</style>
