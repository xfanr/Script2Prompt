<template>
  <span class="video-cover" ref="root"><img v-if="src" :src="src" alt=""><template v-else>{{ index }}</template></span>
</template>
<script setup lang="ts">
import {ref,onMounted,onBeforeUnmount} from 'vue'
import {useCanvas,invoke} from '../canvas'
import {useGeneration} from '../videoGeneration'
const props=defineProps<{resource:string;index:number}>()
const canvas=useCanvas(),gen=useGeneration()
const root=ref<HTMLElement>(),src=ref(gen.covers.get(props.resource))
const observer=new IntersectionObserver(([entry])=>{
  if(!entry.isIntersecting)return
  observer.disconnect()
  void cover(props.resource)
})
onMounted(()=>{if(!src.value)observer.observe(root.value!)})
onBeforeUnmount(()=>observer.disconnect())
async function cover(id:string){
  let image=gen.covers.get(id)
  if(!image){
    const v=document.createElement('video')
    v.crossOrigin='anonymous';v.muted=true;v.preload='metadata'
    try{
      const src=await invoke<string>('videoUrl',{projectId:canvas.config.value!.projectId,resourceId:id})
      await new Promise<void>((resolve,reject)=>{
        v.onloadedmetadata=()=>{v.currentTime=v.duration/2}
        v.onseeked=()=>resolve()
        v.onerror=reject
        v.src=src
      })
      const pic=document.createElement('canvas')
      pic.width=pic.height=112
      const size=Math.min(v.videoWidth,v.videoHeight)
      pic.getContext('2d')!.drawImage(v,(v.videoWidth-size)/2,(v.videoHeight-size)/2,size,size,0,0,112,112)
      image=pic.toDataURL('image/jpeg',0.8)
      gen.covers.set(id,image)
    }catch{return}
    finally{v.removeAttribute('src');v.load()}
  }
  src.value=image
}
</script>
<style scoped>
.video-cover{display:grid;place-items:center;width:100%;height:100%}
.video-cover img{width:100%;height:100%;object-fit:cover}
</style>
