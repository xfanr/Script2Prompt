<template>
  <div ref="root" class="image-result">
    <el-image v-if="url" fit="contain" :src="url" :preview-src-list="[url]" preview-teleported hide-on-click-modal/>
    <el-button v-else-if="failed" link @click="load">重新加载</el-button>
    <el-skeleton-item v-else variant="image"/>
    <el-tag v-if="result.adopted" class="adopted" type="success" size="small" :title="result.adopted">已采用</el-tag>
    <div class="picture-actions">
      <el-button round size="small" @click="$emit('reference')">引用</el-button>
      <el-button round size="small" @click="$emit('adopt')">采用</el-button>
      <el-button circle size="small" :icon="Download" title="下载原图" @click="$emit('download')"/>
      <el-button circle size="small" :icon="Delete" title="丢弃图片" @click="$emit('discard')"/>
    </div>
  </div>
</template>
<script setup lang="ts">
import {ref,onMounted,onUnmounted} from 'vue'
import {Download,Delete} from '../icons'
import {invoke} from '../canvas'
import type {ImageBatch} from '../canvasProject'
const props=defineProps<{result:ImageBatch['results'][number];projectId:string}>()
defineEmits(['reference','adopt','download','discard'])
const root=ref<HTMLElement>(),url=ref(''),failed=ref(false)
async function load(){
  failed.value=false
  try{url.value=await invoke<string>('preview',{projectId:props.projectId,resourceId:props.result.resourceId,type:'image'})}
  catch{failed.value=true}
}
const observer=new IntersectionObserver(([entry])=>{
  if(entry.isIntersecting){observer.disconnect();void load()}
},{rootMargin:'300px'})
onMounted(()=>observer.observe(root.value!))
onUnmounted(()=>observer.disconnect())
</script>
<style scoped>
.image-result{position:relative;background:var(--el-fill-color-light);display:grid;place-items:center;overflow:hidden;border-radius:var(--el-border-radius-base)}
.image-result .el-image,.el-skeleton__item{position:absolute;width:100%;height:100%}
.adopted{position:absolute;left:8px;top:8px;pointer-events:none}
.picture-actions{opacity:0;flex-wrap:wrap;justify-content:end;max-width:100%}
.image-result:is(:hover,:focus-within) .picture-actions{opacity:1}
</style>