<template>
  <span class="video-cover" ref="root"><img v-if="src" :src="src" alt=""><template v-else>{{ index }}</template></span>
</template>
<script setup lang="ts">
import {ref,onMounted,onBeforeUnmount} from 'vue'
import {useCanvas,invoke} from '../canvas'
import {useGeneration} from '../videoGeneration'
const props=defineProps<{resource:string;index:number}>()
const canvas=useCanvas(),gen=useGeneration()
const root=ref<HTMLElement>(),src=ref('')
const observer=new IntersectionObserver(([entry])=>{
  if(!entry.isIntersecting)return
  observer.disconnect()
  void cover()
})
onMounted(()=>observer.observe(root.value!))
onBeforeUnmount(()=>observer.disconnect())
async function cover(){
  const x={projectId:canvas.config.value!.projectId,resourceId:props.resource}
  const cached=await invoke<string|undefined>('videoCover',x).catch(()=>undefined)
  if(cached){src.value=cached;return}
  const remote=gen.covers.get(x.projectId+':'+x.resourceId)
  const pic=document.createElement('canvas')
  pic.width=pic.height=224
  const ctx=pic.getContext('2d')!
  ctx.imageSmoothingQuality='high'
  if(remote){
    const img=new Image()
    img.crossOrigin='anonymous'
    img.src=remote
    try{await img.decode()}catch{src.value=remote;return}
    const size=Math.min(img.width,img.height)
    ctx.drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,pic.width,pic.height)
  }else{
    const v=document.createElement('video')
    v.crossOrigin='anonymous';v.muted=true;v.preload='metadata'
    try{
      const src=await invoke<string>('videoUrl',x)
      await new Promise<void>((resolve,reject)=>{
        v.onloadedmetadata=()=>{v.currentTime=v.duration/2}
        v.onseeked=()=>resolve()
        v.onerror=reject
        v.src=src
      })
      const size=Math.min(v.videoWidth,v.videoHeight)
      ctx.drawImage(v,(v.videoWidth-size)/2,(v.videoHeight-size)/2,size,size,0,0,pic.width,pic.height)
    }catch{return}
    finally{v.removeAttribute('src');v.load()}
  }
  src.value=pic.toDataURL('image/jpeg',0.92)
  await invoke('saveVideoCover',{...x,image:src.value}).catch(()=>{})
}
</script>
<style scoped>
.video-cover{display:grid;place-items:center;width:100%;height:100%;overflow:hidden;border-radius:inherit}
.video-cover img{width:100%;height:100%;object-fit:cover}
</style>
