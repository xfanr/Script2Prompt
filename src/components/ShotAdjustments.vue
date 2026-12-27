<template>
  <el-popover ref="menu" trigger="click" placement="bottom-start" :width="168" :persistent="false" :popper-style="{padding:'6px'}">
    <template #reference>
      <el-button class="title-copy-button" :icon="AdjustmentIcon" text type="primary" title="批量调整" aria-label="批量调整"/>
    </template>
    <div class="adjust-menu">
      <el-button text @click="apply('清空镜头说明')">清空镜头说明</el-button>
      <el-button text @click="apply('清除镜头预设')">清除镜头预设</el-button>
      <el-divider/>
      <el-popover placement="right-start" :show-after="80" :width="120" :popper-style="{padding:'6px'}" :teleported="false">
        <template #reference><el-button text>台词语速 <el-icon><ArrowRight/></el-icon></el-button></template>
        <div class="adjust-menu">
          <el-button v-for="rate in speechRateOptions" :key="rate.value" text @click="apply('台词语速',DIALOGUE_SPEECH_RATES[rate.value])">{{rate.label}}</el-button>
        </div>
      </el-popover>
      <el-popover placement="right-start" :show-after="80" :width="354" :teleported="false">
        <template #reference><el-button text>演出时长 <el-icon><ArrowRight/></el-icon></el-button></template>
        <div class="adjust-duration">
          <el-segmented size="small" :options="actionPresets" @change="value=>apply('演出时长',Number(value))"/>
          <el-input-number v-model="seconds" :controls="false" size="small" :min="0" :precision="1" :step="0.1"
            aria-label="自定义演出时长" @keydown.enter.stop.prevent="apply('演出时长',Number(($event.target as HTMLInputElement).value))"/>
        </div>
      </el-popover>
      <el-divider/>
      <el-button text @click="apply('重置全部时长')">重置全部时长</el-button>
    </div>
  </el-popover>
</template>

<script setup lang="ts">
import {ref} from 'vue'
import type {PopoverInstance} from 'element-plus'
import {AdjustmentIcon,ArrowRight} from '../icons'
import {actionPresets,speechRateOptions} from '../precisionTiming'
import {DIALOGUE_SPEECH_RATES,type Shot} from '../types'
import {activeShotVersion} from '../shotVersions'
import {type ShotDocument} from '../shotDocument'
import {adjustShot,type Adjustment} from '../shotAdjustments'
import {notify,notifyUndo} from '../notification'

const props=defineProps<{shot:Shot}>()
const emit=defineEmits<{apply:[content:ShotDocument]}>()
const seconds=ref(2),menu=ref<PopoverInstance>()
function apply(action:Adjustment,value=0){
  if(!Number.isFinite(value)||value<0)return
  menu.value?.hide()
  const shot=props.shot,version=activeShotVersion(shot),before=shot.content
  const after=adjustShot(shot,action,value)
  if(JSON.stringify(before)===JSON.stringify(after)){notify.info('没有需要调整的镜头');return}
  emit('apply',after)
  notifyUndo(action==='清空镜头说明'?'已'+action:action+'已应用',()=>{(version.detail??shot).content=before})
}
</script>
<style scoped>
.adjust-menu{display:flex;flex-direction:column}
.adjust-menu :deep(.el-button){margin:0;justify-content:flex-start;padding:0 10px}
.adjust-menu :deep(.el-button>span){width:100%;justify-content:space-between}
.adjust-menu .el-divider{margin:5px 0}
.adjust-duration{display:flex;align-items:center;gap:8px}
.adjust-duration .el-input-number{width:58px}
.adjust-duration .el-segmented{flex:1}
</style>
