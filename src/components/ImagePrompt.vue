<template>
  <div ref="editor" class="image-prompt selectable-text" role="textbox" aria-label="图片提示词" aria-multiline="true"
    contenteditable="true" data-placeholder="描述想生成的画面，输入 @ 引用素材" @input="input" @paste="paste"
    @keydown.enter="newline" @keydown.esc="menu=false" @drop.prevent/>
  <el-popover :virtual-ref="editor" virtual-triggering :visible="menu" :width="300" placement="top-start" :trigger="[]">
    <div class="canvas-row"><strong>引用素材</strong><el-button text circle :icon="CloseIcon" @click="menu=false"/></div>
    <el-scrollbar max-height="240px">
      <el-button v-for="item in draft.refs" :key="item.id" class="mention-option" text @mousedown.prevent @click="insert(item)">
        <el-image v-if="urls[item.id]" :src="urls[item.id]" fit="cover"/>{{item.name}}
      </el-button>
      <el-button class="mention-option" text :icon="Plus" @click="menu=false;$emit('choose')">添加引用图片</el-button>
    </el-scrollbar>
  </el-popover>
</template>
<script setup lang="ts">
import {ref,watch,onMounted} from 'vue'
import {CloseIcon,Plus} from '../icons'
import type {ImageDraft,ImageRef} from '../canvasProject'
const props=defineProps<{draft:ImageDraft;urls:Record<string,string>}>()
defineEmits(['choose'])
const editor=ref<HTMLElement>()
const menu=ref(false)
let target:Range|undefined
function chip(item:ImageRef){
  const tag=document.createElement('span')
  tag.dataset.ref=item.id
  tag.contentEditable='false'
  const img=document.createElement('img')
  if(props.urls[item.id])img.src=props.urls[item.id]
  tag.append(img,item.name)
  return tag
}
function render(){
  const el=editor.value!
  el.replaceChildren()
  for(const part of props.draft.prompt.split(/(\{\{ref:[\w-]+\}\})/)){
    const item=props.draft.refs.find(r=>part==='{{ref:'+r.id+'}}')
    if(part)el.append(item?chip(item):part)
  }
  menu.value=false
}
onMounted(render)
watch(()=>props.draft,render)
watch(()=>props.urls,()=>{
  editor.value?.querySelectorAll<HTMLElement>('[data-ref]').forEach(tag=>{
    const url=props.urls[tag.dataset.ref!]
    if(url)tag.querySelector('img')!.src=url
  })
},{deep:true})
function input(event:Event){
  const copy=editor.value!.cloneNode(true) as HTMLElement
  for(const tag of copy.querySelectorAll<HTMLElement>('[data-ref]')){
    const item=props.draft.refs.find(r=>r.id===tag.dataset.ref)
    tag.replaceWith(item?'{{ref:'+item.id+'}}':tag.textContent??'')
  }
  if(copy.lastChild?.nodeName==='BR')copy.lastChild.remove()
  for(const br of copy.querySelectorAll('br'))br.replaceWith('\n')
  for(const div of copy.querySelectorAll('div'))if(div.previousSibling)div.prepend('\n')
  props.draft.prompt=copy.textContent??''
  if((event as InputEvent).data==='@')open(true)
  else menu.value=false
}
function open(typed=false){
  const selection=window.getSelection()
  target=selection?.rangeCount && editor.value!.contains(selection.anchorNode)?selection.getRangeAt(0).cloneRange():undefined
  if(typed && target && target.startOffset)target.setStart(target.startContainer,target.startOffset-1)
  menu.value=true
}
function insert(item:ImageRef){
  const el=editor.value!
  el.focus()
  const sel=window.getSelection()!
  if(target && el.contains(target.startContainer)){sel.removeAllRanges();sel.addRange(target)}
  else sel.collapse(el,el.childNodes.length)
  document.execCommand('insertHTML',false,chip(item).outerHTML+'&nbsp;')
  menu.value=false
}
function paste(e:ClipboardEvent){
  if(e.clipboardData?.files.length)return
  e.preventDefault()
  const span=document.createElement('span')
  span.textContent=e.clipboardData?.getData('text/plain')??''
  document.execCommand('insertHTML',false,span.innerHTML.replaceAll('\n','<br>'))
}
function newline(e:KeyboardEvent){
  if(e.isComposing)return
  e.preventDefault()
  document.execCommand('insertLineBreak')
}
defineExpose({render,insert})
</script>
<style scoped>
.image-prompt{white-space:pre-wrap;overflow-wrap:anywhere;min-height:76px;max-height:24vh;overflow:auto;outline:none;line-height:1.8;cursor:text;user-select:text}
.image-prompt:empty:before{content:attr(data-placeholder);color:var(--el-text-color-placeholder)}
.image-prompt :deep([data-ref]){display:inline-flex;align-items:center;gap:4px;vertical-align:middle;padding:1px 6px 1px 2px;border-radius:6px;background:var(--el-color-primary-light-9);color:var(--el-color-primary)}
.image-prompt :deep(img),.mention-option .el-image{width:22px;height:22px;object-fit:cover;border-radius:4px}
.mention-option{width:100%;justify-content:flex-start;margin:0}
.mention-option .el-image{margin-right:8px}
.canvas-row{justify-content:space-between}
</style>