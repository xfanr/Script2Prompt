<template>
  <main class="main-stage image-studio" aria-label="创作工作区" @dragover.prevent @drop.prevent="drop" @paste="paste">
    <header class="canvas-row">
      <el-input v-if="searching" ref="searchInput" v-model="query" clearable placeholder="搜索提示词或素材" @keydown.esc="closeSearch"/>
      <div class="tools">
        <el-button text :icon="Search" aria-label="搜索创作" title="搜索提示词或素材" :aria-expanded="searching" @click="searching?closeSearch():openSearch()"/>
        <el-dropdown trigger="click" @command="filter=$event">
          <el-button text :icon="FilterIcon" aria-label="筛选生成状态" :title="filter?statuses[filter]:'生成状态'" :type="filter?'primary':'default'"/>
          <template #dropdown><el-dropdown-menu>
            <el-dropdown-item command="" :aria-current="!filter">全部</el-dropdown-item>
            <el-dropdown-item v-for="(label,value) in statuses" :key="value" :command="value" :aria-current="filter===value">{{label}}</el-dropdown-item>
          </el-dropdown-menu></template>
        </el-dropdown>
        <el-button text :icon="FolderOpened" title="打开创作目录" aria-label="打开创作目录" @click="openFolder"/>
      </div>
    </header>
    <el-scrollbar ref="scroll" class="results" @scroll="updateScroll">
      <el-empty v-if="!records.length" :image-size="80" :description="query||filter?'没有匹配的图片':'输入画面描述，或从左侧点击素材开始创作'"/>
      <template v-for="(b,index) in records" :key="b.submitId">
      <div class="day" v-if="!index || day(b.started)!==day(records[index-1].started)">{{day(b.started)}}</div>
      <article>
        <div class="record-head">
          <div class="record-refs">
            <el-image v-for="r in b.refs.slice(0,3)" :key="r.id" fit="cover" :title="r.name" :src="urls[r.id]" @click="view=urls[r.id]"/>
            <button v-if="b.refs.length>3" @click="gallery=b.refs.map(r=>urls[r.id]).filter(Boolean);view=gallery[3]||gallery[0]">+{{b.refs.length-3}}</button>
          </div>
          <div>
            <div class="prompt-slot" @mouseleave="expanded=''">
              <div class="selectable-text prompt-copy" :class="{expanded:expanded===b.submitId}" @mouseenter="showPrompt($event,b.submitId)">
              <template v-for="(part,i) in imagePromptParts(b)" :key="i">
                <template v-if="typeof part==='string'">{{part}}</template>
                <button v-else class="shot-editor-token manual-reference" @click="view=urls[part.id]"><img class="shot-editor-token-icon" :src="urls[part.id]" alt=""><span>{{part.name}}</span></button>
              </template>
              </div>
            </div>
            <div class="metadata">
              <time :title="new Date(b.started).toLocaleString()">{{new Date(b.started).toLocaleTimeString('zh-CN',{hour12:false})}}</time>
              <span>{{b.title}}</span><span><el-icon><ImageModelIcon/></el-icon>{{modelName(b.settings.model)}}</span>
              <span><ImageParamSummary :settings="b.settings"/></span>
            </div>
          </div>
        </div>
        <div class="outputs">
          <template v-if="b.state==='pending'">
            <VideoTimer v-for="i in b.settings.count" :key="i" :started="b.started"/>
          </template>
          <ImageResult v-for="r in visible(b)" :key="r.resourceId" :project-id="config.projectId" :result="r" :title="filename(b,r)"
            @reference="add({id:r.resourceId,resourceId:r.resourceId,name:filename(b,r)})"
            @adopt="adopting=r;destination=''" @download="download(b,[r])" @discard="discard([r])"/>
        </div>
        <el-text v-if="b.state==='done' && b.error" type="warning">{{b.error}}</el-text>
        <div class="canvas-row record-actions">
          <GenerationTile v-if="b.state==='unknown'||b.state==='failed'" :pending="b.state==='unknown'"
            :error="b.error||'未取得图片结果'" :summary="b.error==='任务已取消'?'已取消':'生成失败'"
            retry-text="重新编辑" @prepare="b.state==='unknown'?wait(config,b):edit(b)"/>
          <el-button size="small" text bg :disabled="!!stage" :icon="WriteIcon" @click="edit(b)">重新编辑</el-button>
          <el-button v-if="b.state==='done'||b.state==='failed'" size="small" text bg :disabled="!!stage" :icon="ReplaceFileIcon" @click="edit(b,true)">重新生成</el-button>
          <el-dropdown trigger="click">
            <el-button size="small" text :icon="MoreOneIcon" aria-label="更多图片操作"/>
            <template #dropdown><el-dropdown-menu>
              <el-dropdown-item @click="copy(b)">复制提示词</el-dropdown-item>
              <el-dropdown-item v-if="visible(b).length" @click="download(b,visible(b))">下载本组</el-dropdown-item>
              <el-dropdown-item v-if="visible(b).length" @click="discard(visible(b))">丢弃本组</el-dropdown-item>
            </el-dropdown-menu></template>
          </el-dropdown>
        </div>
      </article>
      </template>
    </el-scrollbar>
    <section class="composer panel">
      <el-button v-if="away" round class="to-bottom" @click="bottom()">回到底部<el-icon><DArrowRight/></el-icon></el-button>
      <div class="canvas-row" :inert="!!stage">
        <el-button class="add-image" :icon="AddIcon" aria-label="添加参考图" @click="choose(false)"/>
        <el-scrollbar class="ref-rail">
          <VueDraggable v-model="draft.refs" class="refs" :animation="180" :bubble-scroll="false" direction="horizontal"
            ghost-class="character-drag-ghost" :disabled="!!stage" :force-fallback="true" :fallback-tolerance="4" :fallback-on-body="true">
            <div v-for="(item,i) in draft.refs" :key="item.id" class="ref-tile" :title="item.name" @click="view=urls[item.id]">
              <el-image v-if="urls[item.id]" :src="urls[item.id]" fit="cover" :draggable="false"/>
              <el-skeleton-item v-else variant="image"/>
              <span>{{i+1}}</span>
              <el-button :icon="CloseIcon" size="small" circle title="移除引用" @click.stop="remove(item)"/>
            </div>
          </VueDraggable>
        </el-scrollbar>
        <el-button v-if="draft.refs.length" link @click="remove()">清空素材</el-button>
      </div>
      <div :inert="!!stage" @input.capture="emit('editPrompt')"><ImagePrompt ref="editor" :draft="draft" :urls="urls" @choose="choose(true)"/></div>
      <footer class="canvas-row">
        <div class="generation-params" :inert="!!stage">
          <el-dropdown trigger="click" placement="top-start">
            <button class="param mode" type="button"><el-icon><Picture/></el-icon>图片生成<el-icon><ArrowDown/></el-icon></button>
            <template #dropdown><el-dropdown-menu>
              <el-dropdown-item aria-current="true" :icon="Picture">图片生成</el-dropdown-item>
              <el-dropdown-item disabled :icon="AudioGenerationIcon">音频生成</el-dropdown-item>
            </el-dropdown-menu></template>
          </el-dropdown>
          <el-dropdown trigger="click" placement="top-start" :max-height="300" @command="value=>draft.settings.model=value">
            <button type="button" class="param" aria-label="图片模型"><el-icon><ImageModelIcon/></el-icon>{{modelName(draft.settings.model)}}</button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="m in available" :key="m.model" :command="m.model" :class="{'is-active':draft.settings.model===m.model}">
                  {{m.displayName}}
                  <UiEmoji v-if="(c.imageDefaults??defaultImageOptions).model===m.model" emoji="💡" label="跟随项目" />
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-popover placement="top-start" :width="466" trigger="click" persistent>
            <template #reference>
              <button type="button" class="param settings" aria-label="图片生成参数">
                <ImageParamSummary :settings="draft.settings"/>
              </button>
            </template>
            <el-form label-position="top"><ImageParameters hide-model :mode="mode" :options="draft.settings"/></el-form>
          </el-popover>
        </div>
        <el-dropdown trigger="click" placement="top-start" :max-height="320" :disabled="!!stage" @command="applyPreset">
          <el-button text :disabled="!!stage">图片预设</el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-for="p in presets" :key="p.id" :command="p.content" :title="p.content">{{p.name}}</el-dropdown-item>
              <el-dropdown-item v-if="!presets.length" disabled>请在全局设置的「预设」中添加图片预设</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <div class="image-actions">
          <GenerationTile idle-hint="创建或更新并报价" :update="!!draft.nodeId" :stage="stage"
            :credits="prepared?.quote.credits" :previous="prepared?.previous" :error="issue?.error" :summary="issue?.summary"
            @prepare="prepare" @cancel="prepared=undefined"/>
          <GenerationActions :credits="prepared?.quote.credits" :submitting="stage==='提交中'" @submit="submit"/>
        </div>
      </footer>
    </section>
    <el-dialog v-model="adoptOpen" class="app-modal" title="采用图片" width="460px" align-center append-to-body>
      <el-select v-model="destination" filterable placeholder="选择角色服装、场景、场景号或道具">
        <el-option-group v-for="group in targets" :key="group.label" :label="group.label">
          <el-option v-for="name in group.names" :key="name" :label="name" :value="name"/>
        </el-option-group>
      </el-select>
      <el-text v-if="destination" type="warning">已下载的原图将移至素材目录，未下载的将直接保存到素材目录。确认后会替换同名图片并更新相关分镜。</el-text>
      <template #footer>
        <el-button link @click="createMaterial('characters')">新建角色</el-button>
        <el-button link @click="createMaterial('scenes')">新建场景</el-button>
        <el-button round type="primary" :loading="saving" :disabled="!destination" @click="adopt(destination)">确认采用</el-button>
      </template>
    </el-dialog>
    <el-image-viewer v-if="view" teleported hide-on-click-modal :url-list="gallery.length?gallery:[view]" :initial-index="Math.max(0,gallery.indexOf(view))" @close="view='';gallery=[]"/>
  </main>
</template>
<script setup lang="ts">
import {computed,reactive,ref,nextTick,watch,onMounted,onUnmounted} from 'vue'
import {Picture,FolderOpened,DArrowRight} from '@element-plus/icons-vue'
import {VueDraggable} from 'vue-draggable-plus'
import type {ImagePreset} from '../types'
import ImageParamSummary from './ImageParamSummary.vue'
import {ImageModelIcon,AudioGenerationIcon,FilterIcon,ArrowDown,AddIcon,CloseIcon,Search,WriteIcon,MoreOneIcon,ReplaceFileIcon} from '../icons'
import {useCanvas,desktop,invoke,specFor,report,errorText,image,basename,type Material,type LocalFile,type CanvasProject} from '../canvas'
import GenerationTile from './GenerationTile.vue'
import GenerationActions from './GenerationActions.vue'
import {imagePromptParts,defaultImageOptions,imageTitle,nextImageNumber,type ImageBatch,type ImageRef,type ImageDraft} from '../canvasProject'
import {notify,notifyAction,notifyUndo} from '../notification'
import UiEmoji from './UiEmoji.vue'
import ImagePrompt from './ImagePrompt.vue'
import ImageParameters from './ImageParameters.vue'
import ImageResult from './ImageResult.vue'
import VideoTimer from './VideoTimer.vue'
type Result=ImageBatch['results'][number]
type Quote={credits:number;draft:number;subject:unknown}
const props=defineProps<{presets:ImagePreset[];config:CanvasProject;targets:{label:string;names:string[]}[];save:()=>Promise<boolean>;wait:(c:CanvasProject,b:ImageBatch)=>Promise<void>;active:boolean}>()
const emit=defineEmits<{editPrompt:[];create:[kind:'characters'|'scenes',done:(name:string)=>void]}>()
const canvas=useCanvas()
const {imageModels,connected,prefs}=canvas
const c=props.config
c.imageDraft??={prompt:'',refs:[],settings:{...c.imageDefaults??defaultImageOptions}}
const draft=computed(()=>c.imageDraft!)
const mode=computed(()=>draft.value.refs.length?'i2i':'t2i')
const available=computed(()=>imageModels.value.filter(m=>specFor(m,mode.value)))
const model=computed(()=>available.value.find(m=>m.model===draft.value.settings.model))
const modelName=(id:string)=>imageModels.value.find(m=>m.model===id)?.displayName??id
const day=(started:number)=>new Date(started).toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'})
const gallery=ref<string[]>([])
const spec=computed(()=>specFor(model.value,mode.value))
const statuses={pending:'生成中',done:'已完成',failed:'生成失败',unknown:'待查询'}
const query=ref(''),filter=ref<keyof typeof statuses|''>(''),view=ref('')
const searching=ref(false),searchInput=ref<HTMLInputElement>()
async function openSearch(){
  searching.value=true
  await nextTick()
  searchInput.value?.focus()
}
function closeSearch(){
  searching.value=false
  query.value=''
}
const scroll=ref<{wrapRef:HTMLElement}>(),editor=ref<InstanceType<typeof ImagePrompt>>()
const visible=(b:ImageBatch)=>b.results.filter(r=>!r.discarded)
const filename=(b:ImageBatch,r:Result)=>imageTitle(b.firstNumber+b.results.indexOf(r))
function sourceNames(b:ImageBatch,r:Result){
  const legacy=/^图片生成-\d+$/.test(b.title) ? b.title+'-'+String(b.results.indexOf(r)+1).padStart(2,'0') : undefined
  return {title:filename(b,r),legacy}
}
const plain=(b:ImageDraft)=>imagePromptParts(b).map(part=>typeof part==='string'?part:part.name).join('')
const records=computed(()=>(c.images??[]).filter(b=>(!b.results.length||visible(b).length) && (!filter.value||filter.value===b.state)
  && [b.title,plain(b),...b.refs.map(r=>r.name),...b.results.map(r=>filename(b,r))].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())))
const away=ref(false),expanded=ref('')
function updateScroll(){
  const wrap=scroll.value!.wrapRef
  away.value=wrap.scrollHeight-wrap.scrollTop-wrap.clientHeight>72
}
function showPrompt(event:MouseEvent,id:string){
  const el=event.currentTarget as HTMLElement
  if(el.scrollHeight<=el.clientHeight)return
  const bounds=scroll.value!.wrapRef.getBoundingClientRect(),rect=el.getBoundingClientRect()
  el.style.setProperty('--prompt-limit',Math.max(rect.height,bounds.bottom-rect.top-8)+'px')
  el.parentElement!.style.setProperty('--prompt-height',rect.height+'px')
  expanded.value=id
}
const bottom=()=>nextTick(()=>{
  const wrap=scroll.value!.wrapRef
  wrap.scrollTop=wrap.scrollHeight
  updateScroll()
})
const resize=new ResizeObserver(()=>{if(scroll.value?.wrapRef.clientHeight)updateScroll()})
onMounted(()=>{
  const wrap=scroll.value!.wrapRef
  resize.observe(wrap)
  resize.observe(wrap.firstElementChild!)
  void bottom()
})
onUnmounted(()=>resize.disconnect())
watch(()=>records.value.at(-1)?.state,()=>{if(props.active && !away.value)void bottom()})
const urls=reactive<Record<string,string>>({})
const loading=new Set<string>()
async function preview(r:ImageRef){
  if(urls[r.id]||loading.has(r.id))return
  loading.add(r.id)
  try{
    urls[r.id]=r.resourceId?await invoke<string>('preview',{projectId:c.projectId,type:'image',resourceId:r.resourceId})
      :(await invoke<LocalFile>('imageFile',{id:r.fileId})).url
  }catch{urls[r.id]=''}finally{loading.delete(r.id)}
}
watch(()=>[...draft.value.refs,...records.value.flatMap(b=>b.refs)],refs=>refs.forEach(preview),{immediate:true})
const stage=ref('')
const issue=ref<{summary:string;error:string}>()
const prepared=ref<{quote:Quote;previous?:number;signature:string;nodeId:string;references:{nodeId:string;resourceId:string}[]}>()
watch([draft,connected],()=>{prepared.value=undefined;issue.value=undefined},{deep:true,flush:'sync'})
function applyPreset(content:string){
  const d=draft.value,previous=d.prompt
  if(previous===content)return
  d.prompt=content
  editor.value?.render()
  if(previous)notifyUndo('已填入图片预设',()=>{
    if(draft.value===d && d.prompt===content){
      d.prompt=previous
      editor.value?.render()
    }
  })
}
function add(item:ImageRef,mention=false){
  if(stage.value)return
  const refs=draft.value.refs
  const index=refs.findIndex(r=>r.id===item.id || (item.resourceId && item.resourceId===r.resourceId))
  if(index>=0){
    if(mention)editor.value?.insert(refs[index])
    const tile=document.querySelectorAll('.ref-tile')[index]
    tile?.scrollIntoView({inline:'center',block:'nearest'})
    tile?.animate([{opacity:.3},{opacity:1}],300)
    return
  }
  const max=specFor(model.value,'i2i')?.references?.max
  if(max!==undefined && refs.length>=max)return notify.warning('当前模型最多引用 '+max+' 张图片')
  refs.push(item)
  if(mention)editor.value?.insert(item)
}
async function addFile(f:LocalFile,mention=false){
  if(f.type!=='image')return notify.warning('请选择图片文件')
  await invoke('bind',{id:f.id})
  urls[f.id]=f.url
  add({id:f.id,fileId:f.id,name:basename(f.name)},mention)
}
async function reference(item:Material){
  if(item.type!=='image'||stage.value)return
  const link=canvas.link(item)
  if(link && canvas.state(item)==='已关联画布')return add({id:link.resourceId,name:item.name,nodeId:link.nodeId,resourceId:link.resourceId})
  const f=canvas.file(item)
  if(f)return addFile(f).catch(report)
  if(item.edit)item.edit()
  else canvas.picker.value=item
}
defineExpose({reference})
function choose(mention:boolean){
  canvas.picker.value={...image('参考图'),reference:true,onPick:f=>{
    if(!f)return
    if('id' in f)void addFile(f,mention).catch(report)
    else {
      const name=canvas.nodes.value.find(n=>n.nodeId===f.nodeId)?.title??'参考图'
      add({id:f.resourceId,name,nodeId:f.nodeId,resourceId:f.resourceId},mention)
    }
  }}
}
async function drop(e:DragEvent){
  for(const file of e.dataTransfer?.files??[]){
    const f=await desktop!.dropped(file).catch(report)
    if(f)await addFile(f).catch(report)
  }
}
async function paste(e:ClipboardEvent){
  const file=e.clipboardData?.files[0]
  if(!file)return
  e.preventDefault()
  try{
    const f=await desktop!.canvas('clipboardImage',{projectId:c.projectId,bytes:new Uint8Array(await file.arrayBuffer())})
    await addFile({...f,name:'粘贴图片'+(draft.value.refs.length+1)})
  }catch(e){report(e)}
}
function remove(item?:ImageRef){
  if(stage.value)return
  const d=draft.value,refs=d.refs,prompt=d.prompt
  for(const r of item?[item]:refs)d.prompt=d.prompt.replaceAll('{{ref:'+r.id+'}}',r.name)
  d.refs=item?refs.filter(r=>r.id!==item.id):[]
  editor.value?.render()
  if(!item)notifyUndo('已清空引用素材',()=>{
    if(draft.value!==d)return
    if(!d.refs.length && d.prompt===plain({...d,refs,prompt}))d.prompt=prompt
    refs.forEach(r=>add(r))
    editor.value?.render()
  })
}
async function copy(b:ImageBatch){await navigator.clipboard.writeText(plain(b));notify.success('已复制提示词')}
function edit(b:ImageBatch,quote=false){
  c.imageDraft={settings:{...b.settings},prompt:b.prompt,refs:b.refs.map(r=>({...r})),nodeId:draft.value.nodeId}
  if(quote)void nextTick(prepare)
}
const firstNumber=computed(()=>nextImageNumber(c.images))
async function prepare(){
  if(!connected.value)return canvas.configure()
  const d=draft.value
  if(!d.prompt.trim() && (!d.refs.length || spec.value?.flags.find(f=>f.flag==='--prompt')?.required)){issue.value={summary:'缺提示词',error:'请输入图片提示词'};return}
  if(!spec.value){issue.value={summary:'参数异常',error:'请先选择可用的图片模型'};return}
  const max=spec.value.references?.max
  if(max!==undefined && d.refs.length>max){issue.value={summary:'引用超限',error:'当前模型最多引用 '+max+' 张图片'};return}
  issue.value=undefined
  prepared.value=undefined
  stage.value='同步中'
  try{
    const projectId=c.projectId
    const pending=d.refs.filter(r=>!r.resourceId)
    let done=0
    if(pending.length)stage.value='0/'+pending.length
    const uploads=await Promise.allSettled(pending.map(async r=>{
      await invoke('imageFile',{id:r.fileId})
      const uploaded=await invoke<{resourceId:string}>('upload',{projectId,title:r.name,id:r.fileId,defer:true})
      r.resourceId=uploaded.resourceId
      stage.value=++done+'/'+pending.length
    }))
    const failed=uploads.find(result=>result.status==='rejected')
    if(failed)throw failed.reason
    stage.value='同步中'
    const refs=d.refs.map(r=>r.nodeId?'node:'+r.nodeId:'res:'+r.resourceId)
    const prompt=d.prompt.split(/(\{\{ref:[\w-]+\}\})/).map(part=>{
      const i=d.refs.findIndex(r=>part==='{{ref:'+r.id+'}}')
      return i<0?part.replaceAll('{{','\\{{'):'{{'+refs[i]+'}}'
    }).join('')
    const {count,...options}=d.settings
    const settings={...options,mode:mode.value,refs,prompt,outputCount:count}
    const saved=await invoke<{nodeId:string;signature:string}>('image',{projectId,title:imageTitle(firstNumber.value),nodeId:d.nodeId,settings})
    d.nodeId=saved.nodeId
    stage.value='报价中'
    const quote=await invoke<Quote>('quote',{projectId,nodeId:d.nodeId})
    prepared.value={...saved,quote,references:d.refs.flatMap(r=>r.nodeId?[{nodeId:r.nodeId,resourceId:r.resourceId!}]:[])}
  }catch(e){
    issue.value={summary:stage.value==='报价中'?'报价失败':stage.value==='同步中'?'同步失败':'上传失败',error:errorText(e)}
  }finally{stage.value=''}
}
async function submit(){
  const p=prepared.value
  if(!p||stage.value||!connected.value)return
  stage.value='提交中'
  prepared.value=undefined
  const submitId=crypto.randomUUID()
  const b:ImageBatch={...JSON.parse(JSON.stringify(draft.value)),nodeId:p.nodeId,firstNumber:firstNumber.value,title:imageTitle(firstNumber.value),started:Date.now(),submitId,results:[],state:'pending'}
  try{
    const result=await invoke<{state:string;message?:string;summary?:string;quote?:Quote}>('generate',{...p,submitId,projectId:c.projectId,kind:'image'})
    if(result.state==='repriced' && result.quote){
      prepared.value={...p,previous:p.quote.credits,quote:result.quote}
      return
    }
    if(result.state==='rejected'){
      issue.value={summary:result.summary??'提交失败',error:result.message||'请重新获取报价'}
      return
    }
    if(!['accepted','running','succeeded','success'].includes(result.state))throw Error(result.message||'提交结果待查询')
  }catch(e){b.state='unknown';b.error=String(e)}
  finally{stage.value=''}
  c.images??=[]
  c.images.push(b)
  delete draft.value.nodeId
  query.value=filter.value=''
  const job=c.images.at(-1)!
  await props.save()
  if(b.state==='pending')void props.wait(c,job)
}
function discard(items:Result[]){
  items.forEach(r=>r.discarded=true)
  notifyUndo('已丢弃 '+items.length+' 张图片',()=>items.forEach(r=>delete r.discarded))
}
function openFolder(){
  if(!prefs.value.folder)return canvas.configure()
  void invoke('openCreations',{folder:prefs.value.folder}).catch(report)
}
async function download(b:ImageBatch,items:Result[]):Promise<void>{
  const folder=prefs.value.folder
  if(!folder)return canvas.configure()
  const results=await Promise.allSettled(items.map(r=>invoke<{exists:boolean}>('downloadImage',{
    projectId:c.projectId,resourceId:r.resourceId,folder,...sourceNames(b,r),batch:items.length>1
  })))
  if(items.length===1 && results[0].status==='rejected')return report(results[0].reason)
  const failed=items.filter((_,i)=>results[i].status==='rejected')
  if(failed.length){
    const message='已下载 '+(items.length-failed.length)+' 张图片，失败 '+failed.length+' 张'
    notifyAction(message,'仅重试失败项',()=>download(b,failed),'warning')
    return
  }
  const existing=results.filter(r=>r.status==='fulfilled' && r.value.exists).length
  const message=existing===items.length ? '已下载，无需重复下载' : '已下载 '+(items.length-existing)+' 张图片'+(existing?'，跳过 '+existing+' 张':'')
  notifyAction(message,'打开目录',openFolder)
}
const adopting=ref<Result>(),destination=ref(''),saving=ref(false)
const adoptOpen=computed({get:()=>!!adopting.value,set:v=>{if(!v)adopting.value=undefined}})
function createMaterial(kind:'characters'|'scenes'){
  const r=adopting.value!
  adopting.value=undefined
  emit('create',kind,name=>{adopting.value=r;destination.value=name})
}
async function adopt(name:string){
  const folder=prefs.value.folder
  if(!folder){
    adopting.value=undefined
    notify.warning('请先选择项目目录')
    return canvas.configure()
  }
  const r=adopting.value!
  saving.value=true
  try{
    const batch=c.images!.find(b=>b.results.includes(r))!
    const f=await invoke<LocalFile>('downloadImage',{folder,projectId:c.projectId,resourceId:r.resourceId,...sourceNames(batch,r),adoptAs:name})
    const item=image(name)
    await canvas.bind(item,f)
    await canvas.upload(c,item)
    r.adopted=name
    adopting.value=undefined
    notify.success('已采用为「'+name+'」')
  }catch(e){report(e)}finally{saving.value=false}
}
</script>
<style scoped>
.image-studio{width:100%;max-width:1112px;margin-inline:auto;box-sizing:border-box;padding-inline:16px;gap:12px;--shot-icon-size:16px}
header.canvas-row{justify-content:flex-end}
header .el-input{width:clamp(160px,26%,300px)}
.tools{display:flex;align-items:center;border-radius:10px;background:var(--el-fill-color-light);padding:2px}
.tools .el-button{width:34px;padding:0;font-size:16px;border-radius:8px}
.tools .el-dropdown{margin:0 2px}
.results{min-height:0;flex:1;margin-top:0}
.day{font-size:16px;font-weight:600;margin:4px 0 18px}
article{padding-bottom:36px}
.record-actions{justify-content:flex-start}
.record-actions .el-button{height:28px}
.record-head{display:grid;grid-template-columns:88px minmax(0,1fr);gap:10px;margin-bottom:10px}
.record-refs,.refs,.metadata{display:flex;align-items:center;gap:8px}
.record-refs{position:relative;align-self:start;gap:0}
.record-refs .el-image{box-sizing:border-box;height:44px;width:44px;border-radius:8px;border:2px solid var(--el-bg-color);cursor:zoom-in}
.record-refs .el-image+.el-image{margin-left:-22px}
.record-refs button{position:absolute;right:0;bottom:0;border:0;padding:2px 5px;background:#172338b8;color:white;border-radius:6px;font-size:11px;cursor:zoom-in}
.prompt-slot{position:relative;margin-bottom:4px}
.prompt-slot:has(.expanded){height:var(--prompt-height)}
.prompt-copy.expanded{position:absolute;z-index:3;top:0;inset-inline:0;max-height:var(--prompt-limit);background:var(--el-bg-color-overlay);box-shadow:0 0 0 7px var(--el-bg-color-overlay),0 5px 18px 7px rgba(31,56,88,.12);border-radius:3px;overflow:auto;scrollbar-width:none;-webkit-line-clamp:unset}
.prompt-copy{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;line-height:22px}
.metadata{flex-wrap:wrap;gap:4px 0;font-size:12px;line-height:18px;color:var(--el-text-color-secondary);font-variant-numeric:tabular-nums}
.metadata>span{display:flex;align-items:center}
.metadata .el-icon{margin-right:5px;font-size:14px}
.metadata>span:before{content:'';height:10px;margin:0 10px;border-left:1px solid var(--el-border-color)}
.outputs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
.outputs:not(:empty){margin-bottom:10px}
.outputs>*{aspect-ratio:1;width:100%;height:auto;min-width:0}
.to-bottom{position:absolute;right:4px;bottom:calc(100% + 22px);box-shadow:var(--el-box-shadow-lighter);font-size:13px;z-index:2}
.to-bottom .el-icon{transform:rotate(90deg);margin-left:4px}
.composer{position:relative;overflow:visible;padding:14px 16px;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;border:1px solid var(--el-border-color-light);border-radius:18px;background:var(--el-fill-color-light)}
.ref-rail{flex:1;min-width:0;height:52px}
.ref-rail :deep(.el-scrollbar__wrap){overflow-y:hidden}
.ref-rail :deep(.el-scrollbar__view){display:flex;height:100%}
.add-image,.ref-tile{width:52px;height:52px;flex:none;border-radius:8px;position:relative}
.add-image{border-style:dashed;font-size:20px}
.refs{width:max-content;height:52px}
.ref-tile{cursor:grab;box-sizing:border-box;display:flex;align-items:center}
.ref-tile .el-image,.ref-tile .el-skeleton__item{width:100%;height:100%;border-radius:inherit;pointer-events:none}
.ref-tile span{position:absolute;bottom:2px;left:2px;padding:0 4px;background:#0008;color:white;border-radius:4px;font-size:12px}
.ref-tile .el-button{position:absolute;right:1px;top:1px;opacity:0;width:19px;height:19px}
.ref-tile:is(:hover,:focus-within) .el-button{opacity:1}
.image-actions{display:flex;align-items:center;gap:12px;margin-left:auto}
.image-actions .generation-tile{background:var(--el-fill-color)}
footer.canvas-row{flex-wrap:wrap;justify-content:flex-start}
footer .generation-params{flex-wrap:wrap;gap:12px;font-size:13px}
footer .param{padding:0;gap:5px}
footer .param.mode{color:var(--el-color-primary)}
footer .param.settings>.image-summary{padding:0;border:none;gap:0}
footer .el-button.el-button--text{font-size:13px;padding-inline:6px}
footer .param .el-icon{font-size:15px}
</style>
