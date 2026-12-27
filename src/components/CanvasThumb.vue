<template>
  <div ref="root" class="canvas-thumb" @dragover.prevent @drop.stop.prevent="drop">
    <el-popover ref="popup" placement="right" :width="item.type === 'audio' ? 320 : 260" :show-after="280" :persistent="false" @before-enter="visible = true">
      <template #reference>
        <div class="canvas-face" :class="{empty:!url && !link(item)}" :aria-label="item.name" role="button" tabindex="0"
          @click.stop="select" @keydown.enter.stop.prevent="select" @keydown.space.stop.prevent="select">
            <el-skeleton-item v-if="loading" variant="image" />
            <el-image v-else-if="url && item.type==='image'" :src="url" fit="cover">
              <template #placeholder><el-skeleton-item variant="image" /></template>
            </el-image>
            <el-icon v-else-if="source && !url && item.type==='image'" title="预览不可用，请点击素材库的「刷新目录和画布」"><WarningFilled /></el-icon>
            <el-icon v-else><component :is="item.type==='audio' && source ? VoiceFilled : AddIcon" /></el-icon>
        </div>
      </template>
      <div class="canvas-pop">
        <CanvasPicture v-if="item.type === 'image' && source" :url="url" :loading="loading" :label="label"
          @replace="picker = item" @remove="applyFile(item, null)" @preview="view = true" />
        <CanvasFile v-else :item="item" :label="item.type === 'audio' ? '音频文件' : label" live />
        <CanvasSources :item="item" />
      </div>
    </el-popover>

    <span v-if="!compact" class="canvas-caption" :title="item.name + ' · 双击复制素材名称'" @dblclick="copy">{{ item.name }}</span>
    <CanvasHover v-if="voice" :item="voice" :delay="280">
      <el-button class="canvas-voice" :type="!compact && unavailable(voice) ? 'danger' : 'default'" plain :icon="VoiceFilled"
        circle size="small" :aria-label="'预览音色 '+voice.name" />
    </CanvasHover>
    <i v-if="state(item)==='待更新'" class="canvas-dot warning" />
    <el-image-viewer v-if="view" teleported hide-on-click-modal :url-list="[url]" @close="view=false" />
  </div>
</template>
<script setup lang="ts">
import CanvasHover from './CanvasHover.vue'
import CanvasSources from './CanvasSources.vue'
import CanvasFile from './CanvasFile.vue'
import CanvasPicture from './CanvasPicture.vue'
import { onMounted,onUnmounted,ref,watch,computed } from 'vue'
import { AddIcon, WarningFilled, VoiceFilled } from '../icons'
import { useCanvas, audio, desktop, report, type Material } from '../canvas'
import { notify } from '../notification'
const props=defineProps<{item:Material;label:string;compact?:boolean}>()
const popup=ref<{hide:()=>void}>()
function select(event:Event){
  popup.value?.hide()
  if(props.item.edit) props.item.edit(event.currentTarget as HTMLElement)
  else picker.value=props.item
}
const {hashes,file,link,state,preview,picker,bind,unavailable,connected,nodes,previewSource,applyFile}=useCanvas()
const loading=ref(false)
const url=ref(''),view=ref(false),root=ref<HTMLElement>()
let observer:IntersectionObserver | undefined
const visible=ref(false)
const voice = computed(() => props.item.voice ? audio(props.item.voice) : undefined)
const source=computed(()=>previewSource(props.item))
onMounted(()=>{
  observer=new IntersectionObserver(entries=>{
    if (!entries[0].isIntersecting) return
    visible.value=true
    observer?.disconnect()
  }, {rootMargin:'300px 0px'})
  observer.observe(root.value!)
})
onUnmounted(()=>observer?.disconnect())
watch([visible,source,connected,nodes,()=>hashes[file(props.item)?.id ?? '']],async (_,__,onCleanup)=>{
  if(!visible.value || props.item.type==='audio') return
  let active=true
  onCleanup(()=>{ active=false })
  loading.value=!url.value && !!source.value && props.item.type==='image'
  if(!source.value) url.value=''
  try {
    const result=await preview(props.item)
    if(active) url.value=result
  } catch {
    if(active) url.value=''
  } finally {
    if(active) loading.value=false
  }
})
async function drop(event:DragEvent){
  const input=event.dataTransfer?.files[0]
  if(!input)return
  const f=await desktop!.dropped(input)
  if(f) await bind(props.item,f).catch(report)
  else notify.warning('不支持该文件格式')
}
async function copy(){await navigator.clipboard.writeText(props.item.name);notify.success('已复制素材名称')}
</script>
