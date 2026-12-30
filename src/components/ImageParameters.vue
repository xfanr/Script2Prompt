<template>
  <div class="image-parameters">
    <el-form-item v-if="!hideModel" label="图片模型">
      <el-select v-model="options.model" placeholder="选择图片模型">
        <el-option v-for="m in available" :key="m.model" :value="m.model" :label="m.displayName"/>
      </el-select>
    </el-form-item>
    <el-form-item v-if="ratios.length" label="画面比例"><el-scrollbar style="width:100%"><CanvasRatio v-model="options.ratio" :ratios="ratios" :style="{minWidth:ratios.length*50+'px'}"/></el-scrollbar></el-form-item>
    <el-form-item v-if="resolutions.length" label="清晰度">
      <el-segmented v-model="options.resolution" block :options="resolutions"/>
    </el-form-item>
    <el-form-item v-if="backgrounds.length" label="背景">
      <el-segmented v-model="options.background" block :options="backgrounds.map(value=>({value,label:labels[value]??value}))"/>
    </el-form-item>
    <el-form-item label="生成数量">
      <el-segmented v-if="spec" v-model="options.count" block aria-label="生成数量" :options="counts"/>
    </el-form-item>
  </div>
</template>
<script setup lang="ts">
import {computed,watch,watchEffect} from 'vue'
import {choices,specFor,useCanvas,report} from '../canvas'
import type {ImageOptions} from '../canvasProject'
import CanvasRatio from './CanvasRatio.vue'
const props=defineProps<{options:ImageOptions; mode:string;hideModel?:boolean}>()
const labels:Record<string,string>={auto:'自动',opaque:'不透明',transparent:'透明'}
const {account,imageModels,loadImageModels}=useCanvas()
watch(account,value=>{if(value)void loadImageModels().catch(report)},{immediate:true})
const available=computed(()=>imageModels.value.filter(m=>specFor(m,props.mode)))
const spec=computed(()=>specFor(available.value.find(m=>m.model===props.options.model),props.mode))
const ratios=computed(()=>choices(spec.value,'--ratio'))
const resolutions=computed(()=>choices(spec.value,'--resolution'))
const backgrounds=computed(()=>choices(spec.value,'--background'))
const count=computed(()=>spec.value?.flags.find(f=>f.flag==='--count'))
const min=computed(()=>count.value?.min??1)
const max=computed(()=>count.value?.max??1)
const counts=computed(()=>Array.from({length:max.value-min.value+1},(_,i)=>min.value+i))
watchEffect(()=>{
  const s=props.options
  if(!available.value.length)return
  if(!spec.value)s.model=available.value[0].model
  for(const field of ['ratio','resolution','background'] as const){
    const values=choices(spec.value,'--'+field)
    if(!values.includes(s[field]))s[field]=values[0]??''
  }
  s.count=Math.max(min.value,Math.min(max.value,s.count||min.value))
})
</script>
<style scoped>
.image-parameters .el-segmented{width:100%}
.image-parameters .el-form-item:last-child{margin-bottom:0}
</style>
