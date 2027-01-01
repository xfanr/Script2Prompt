<template>
  <main class="main-stage image-studio" aria-label="图片工作区" @dragover.prevent @drop.prevent="drop" @paste="paste">
    <header class="canvas-row">
      <strong>图片</strong>
      <el-input v-model="query" :prefix-icon="Search" clearable placeholder="搜索提示词或素材"/>
      <el-select v-model="filter" placeholder="生成状态" clearable>
        <el-option v-for="(label,value) in statuses" :key="value" :value="value" :label="label"/>
      </el-select>
      <el-button text :icon="FolderConversion" @click="openFolder">打开创作目录</el-button>
    </header>
    <el-scrollbar ref="scroll" class="results">
      <el-empty v-if="!records.length" :image-size="80" :description="query||filter?'没有匹配的图片':'输入画面描述，或从左侧点击素材开始创作'"/>
      <article v-for="b in records" :key="b.submitId">
        <div class="record-head">
          <div v-if="b.refs.length" class="record-refs">
            <el-image v-for="r in b.refs" :key="r.id" fit="cover" :title="r.name" :src="urls[r.id]" @click="view=urls[r.id]"/>
          </div>
          <div>
            <div class="selectable-text prompt-copy">{{plain(b)}}</div>
            <el-text type="info" size="small">{{b.title}}　{{modelName(b.settings.model)}}　{{summary(b.settings)}}　{{new Date(b.started).toLocaleString()}}</el-text>
          </div>
        </div>
        <div class="outputs" :style="{'--ratio':b.settings.ratio.replace(':','/') || '1/1'}">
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
    </el-scrollbar>
    <section class="composer panel">
      <div class="canvas-row" :inert="!!stage">
        <el-button class="add-image" :icon="AddIcon" aria-label="添加参考图" @click="choose(false)"/>
        <el-scrollbar class="ref-rail">
          <VueDraggable v-model="draft.refs" class="refs" :animation="180" :bubble-scroll="false" direction="horizontal"
            ghost-class="character-drag-ghost" :disabled="!!stage" :force-fallback="true" :fallback-tolerance="4" :fallback-on-body="true">
            <div v-for="(item,i) in draft.refs" :key="item.id" class="ref-tile" :title="item.name" @click="view=urls[item.id]">
              <el-image v-if="urls[item.id]" :src="urls[item.id]" fit="cover" :draggable="false"/>
              <el-skeleton-item v-else variant="image"/>
              <span>{{i+1}}</span>
              <el-button :icon="CloseIcon" size="small" circle title="移除引用" @click.stop="remove([item])"/>
            </div>
          </VueDraggable>
        </el-scrollbar>
        <el-button v-if="draft.refs.length" link @click="remove([...draft.refs])">清空素材</el-button>
      </div>
      <div :inert="!!stage" @input.capture="emit('editPrompt')"><ImagePrompt ref="editor" :draft="draft" :urls="urls" @choose="choose(true)"/></div>
      <footer class="canvas-row">
        <div class="generation-params" :inert="!!stage">
          <el-dropdown trigger="click" placement="top-start" :max-height="300" @command="value=>draft.settings.model=value">
            <button type="button" class="param" aria-label="图片模型">{{modelName(draft.settings.model)}}</button>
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
                <span>{{draft.settings.count}} 张</span>
                <span v-if="draft.settings.resolution">{{draft.settings.resolution.toUpperCase()}}</span>
                <span v-if="draft.settings.ratio">
                  <svg v-if="draft.settings.ratio.includes(':')" width="18" height="18" viewBox="0 0 24 24"><rect v-bind="ratioBox(draft.settings.ratio)" fill="none" stroke="currentColor" stroke-width="1.6" rx="2"/></svg>
                  {{draft.settings.ratio}}
                </span>
              </button>
            </template>
            <el-form label-position="top"><ImageParameters hide-model :mode="mode" :options="draft.settings"/></el-form>
          </el-popover>
        </div>
        <el-dropdown trigger="click" placement="top-start" :max-height="320" :disabled="!!stage" @command="applyPreset">
          <el-button text :disabled="!!stage">图片预设<el-icon><ArrowDown/></el-icon></el-button>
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
    <el-image-viewer v-if="view" teleported hide-on-click-modal :url-list="[view]" @close="view=''"/>
  </main>
</template>
<script setup lang="ts">
import {computed,reactive,ref,nextTick,watch,onMounted} from 'vue'
import {VueDraggable} from 'vue-draggable-plus'
import type {ImagePreset} from '../types'
import {ArrowDown,AddIcon,CloseIcon,Search,FolderConversion,WriteIcon,MoreOneIcon,ReplaceFileIcon} from '../icons'
import {useCanvas,desktop,invoke,specFor,ratioBox,report,errorText,image,basename,type Material,type LocalFile,type CanvasProject} from '../canvas'
import GenerationTile from './GenerationTile.vue'
import GenerationActions from './GenerationActions.vue'
import {defaultImageOptions,imageTitle,nextImageNumber,type ImageBatch,type ImageOptions,type ImageRef,type ImageDraft} from '../canvasProject'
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
const summary=(s:ImageOptions)=>[s.ratio,s.resolution,s.count+' 张'].filter(Boolean).join('  ·  ')
const spec=computed(()=>specFor(model.value,mode.value))
const statuses={pending:'生成中',done:'已完成',failed:'生成失败',unknown:'待查询'}
const query=ref(''),filter=ref(''),view=ref('')
const scroll=ref<{setScrollTop:(v:number)=>void}>(),editor=ref<InstanceType<typeof ImagePrompt>>()
const visible=(b:ImageBatch)=>b.results.filter(r=>!r.discarded)
const filename=(b:ImageBatch,r:Result)=>imageTitle(b.firstNumber+b.results.indexOf(r))
function sourceNames(b:ImageBatch,r:Result){
  const legacy=/^图片生成-\d+$/.test(b.title) ? b.title+'-'+String(b.results.indexOf(r)+1).padStart(2,'0') : undefined
  return {title:filename(b,r),legacy}
}
const plain=(b:ImageDraft)=>b.prompt.replace(/\{\{ref:([\w-]+)\}\}/g,(_,id)=>b.refs.find(r=>r.id===id)?.name??'')
const records=computed(()=>(c.images??[]).filter(b=>(!b.results.length||visible(b).length) && (!filter.value||filter.value===b.state)
  && [b.title,plain(b),...b.refs.map(r=>r.name),...b.results.map(r=>filename(b,r))].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())))
const bottom=()=>nextTick(()=>scroll.value?.setScrollTop(1e8))
onMounted(bottom)
watch(()=>records.value.at(-1)?.state,()=>{if(props.active)void bottom()})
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
function remove(items:ImageRef[]){
  if(stage.value)return
  const d=draft.value,refs=d.refs,prompt=d.prompt
  for(const r of items)d.prompt=d.prompt.replaceAll('{{ref:'+r.id+'}}',r.name)
  d.refs=refs.filter(r=>!items.includes(r))
  editor.value?.render()
  if(items.length===refs.length)notifyUndo('已清空引用素材',()=>{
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
.image-studio{padding-inline:16px;gap:16px}
header strong{font-size:var(--el-font-size-medium);white-space:nowrap;margin-right:auto}
header .el-input{width:clamp(160px,26%,300px)}
header .el-select{width:130px}
.results{min-height:0;flex:1}
article{padding:16px 16px 20px 0}
article+article{border-top:1px solid var(--el-border-color-lighter)}
.record-actions{justify-content:flex-start}
.record-head,.record-refs,.refs{display:flex;align-items:center;gap:8px}
.record-head{gap:16px;margin-bottom:12px}
.record-refs{flex:none;gap:0}
.record-refs .el-image{height:38px;width:38px;border-radius:8px;border:2px solid var(--el-bg-color);cursor:zoom-in}
.record-refs .el-image+.el-image{margin-left:-24px}
.prompt-copy{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6;margin-bottom:4px}
.outputs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,205px),1fr));gap:6px;margin-bottom:12px}
.outputs>*{aspect-ratio:var(--ratio);width:100%;height:auto;max-height:420px;min-height:110px}
.outputs:has(>:only-child){max-width:560px}
.outputs:has(>:nth-child(2)):not(:has(>:nth-child(3))){max-width:820px}
@media(min-width:1320px){.outputs:has(>:nth-child(4)){grid-template-columns:repeat(4,minmax(0,1fr))}}
.composer{padding:14px 16px;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;border:1px solid var(--el-border-color-light);border-radius:18px;background:var(--el-fill-color-lighter)}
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
footer .generation-params{flex-wrap:wrap}
</style>
