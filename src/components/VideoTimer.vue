<template>
  <el-tooltip placement="top" :content="'生成中，已耗时 '+(hours ? hours+' 小时 ' : '')+minutes+' 分 '+seconds+' 秒'">
    <span class="video-timer">
      <el-icon class="is-loading" color="var(--el-color-primary)" :size="16"><Loading/></el-icon>
      <span :class="{long:hours}">{{ time }}</span>
    </span>
  </el-tooltip>
</template>
<script setup lang="ts">
import {computed,ref,onUnmounted} from 'vue'
import {Loading} from '@element-plus/icons-vue'
const props=defineProps<{started:number}>()
const now=ref(Date.now())
const timer=setInterval(()=>now.value=Date.now(),1000)
onUnmounted(()=>clearInterval(timer))
const elapsed=computed(()=>Math.max(0,Math.floor((now.value-props.started)/1000)))
const hours=computed(()=>Math.floor(elapsed.value/3600))
const minutes=computed(()=>Math.floor(elapsed.value/60)%60)
const seconds=computed(()=>elapsed.value%60)
const time=computed(()=>[...(hours.value?[hours.value]:[]),minutes.value,seconds.value].map(n=>String(n).padStart(2,'0')).join(':'))
</script>
<style scoped>
.video-timer{
  display:flex;flex:none;flex-direction:column;align-items:center;justify-content:center;gap:4px;
  box-sizing:border-box;width:52px;height:52px;border:1px dashed var(--el-border-color);
  border-radius:var(--el-border-radius-base);background:var(--el-fill-color-light);
  color:var(--el-text-color-regular);font:12px/1.2 var(--el-font-family);font-variant-numeric:tabular-nums
}
.long{font-size:10px}
</style>
