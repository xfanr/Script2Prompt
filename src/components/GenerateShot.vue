<template>
  <div class="generation" @dblclick.stop>
    <span v-if="job?.stage" class="stage">{{ '(' + job.stage + '/5) ' + stages[job.stage] }}{{ elapsed }}</span>
    <el-tooltip v-else-if="job?.error" :content="job.error" placement="top">
      <span class="stage error">{{ job.failure==='提交前中断' ? job.error : job.failure }}</span>
    </el-tooltip>
    <span v-if="config && connected" class="parameters" :inert="!!job?.stage">
      <el-dropdown trigger="click" :max-height="300" @command="value=>change('model',value)">
        <button class="param" aria-label="视频模型">
          {{ modelLabel }}
        </button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item v-for="m in available" :key="m.model" :command="m.model" :class="{'is-active':configured.model===m.model}">
              {{ m.displayName }}
              <UiEmoji v-if="config.model===m.model" emoji="💡" label="跟随项目" />
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <el-popover trigger="click" :width="390" placement="bottom-end">
        <template #reference>
          <button class="param settings" aria-label="生成参数">
            <span>{{ configured.durationSeconds }}s</span>
            <span>{{ resolutions.find(o=>o.value===configured.resolution)?.label ?? configured.resolution.toUpperCase() }}</span>
            <span>
              <svg width="18" height="18" viewBox="0 0 24 24"><rect v-bind="ratioBox(configured.ratio)" fill="none" stroke="currentColor" stroke-width="1.6" rx="2"/></svg>
              {{ configured.ratio }}
            </span>
          </button>
        </template>
        <div class="generation-settings">
          <div class="duration-heading">
            <span>视频时长</span>
            <el-checkbox size="small" :model-value="!record?.duration" :disabled="!durations.length"
              @change="auto=>change('duration',auto ? '自动' : durations[index])">自动</el-checkbox>
          </div>
          <div v-if="durations.length" class="duration-picker">
            <el-slider :disabled="durations.length===1" :model-value="index" :max="Math.max(1,durations.length-1)"
              :format-tooltip="i=>durations[i]+' 秒'" @update:model-value="i=>change('duration',durations[Number(i)])"/>
            <output :class="{'duration-warning':!durations.includes(configured.durationSeconds)}">{{ configured.durationSeconds }} 秒</output>
          </div>
          <span v-else>当前模型未提供可用时长</span>
          <span>分辨率</span>
          <el-segmented block :model-value="configured.resolution" :options="resolutions" @change="v=>change('resolution',v)">
            <template #default="{item}">
              {{ item.label }}<UiEmoji v-if="config.resolution===item.value" emoji="💡" label="跟随项目" />
            </template>
          </el-segmented>
          <span>画面比例</span>
          <CanvasRatio :model-value="configured.ratio" :ratios="choices(spec,'--ratio')" :project-ratio="config.ratio" @update:model-value="v=>change('ratio',v)" />
        </div>
      </el-popover>
    </span>
    <el-button-group class="generation-actions">
      <slot/>
      <el-button ref="button" class="canvas-action" round
      :disabled="!!job?.stage || (busy && !record?.task)" :loading="!!job?.stage && job.stage!==3"
      :icon="job?.error ? ReplaceFileIcon : JimengIcon" @click="generate">
      {{ record?.task && !job?.stage ? '查询结果' : job?.error ? (job.failure==='生成失败'?'重新生成':'重试') : drawn?'重抽':'生成' }}
      </el-button>
    </el-button-group>
    <el-popconfirm v-if="approval" virtual-triggering :reference-el="button?.$el" :trigger="[]" :visible="true"
      placement="bottom-end" :width="254" :title="'确认消耗 ✦ '+approval.credits+' 积分生成？'"
      @update:visible="!$event && answer(false)">
      <template #actions><el-button type="primary" size="small" @click="answer(true)">确认</el-button></template>
    </el-popconfirm>
  </div>
</template>
<script setup lang="ts">
import CanvasRatio from './CanvasRatio.vue'
import UiEmoji from './UiEmoji.vue'
import { computed, shallowRef, ref, watch, onBeforeUnmount } from 'vue'
import { choices, resolutionOptions, durationValues, specFor, useCanvas, references, ratioBox, report } from '../canvas'
import { useGeneration,videoRecord,stages } from '../videoGeneration'
import { JimengIcon, ReplaceFileIcon } from '../icons'
import type { Shot } from '../types'
const props=defineProps<{shot:Shot;id:string}>()
const canvas=useCanvas()
const {config,connected,models,busy,nodes}=canvas
const gen=useGeneration()
const job=computed(()=>gen.progress[props.id])
const record=computed(()=>config.value?.videos?.[props.id])
const drawn=computed(()=>!!(record.value?.history?.length || record.value?.discarded?.length))
defineExpose({generate})
const now=ref(Date.now())
watch(()=>job.value?.started,(start,_,clean)=>{
  if (!start) return
  now.value=Date.now()
  const timer=setInterval(()=>now.value=Date.now(),1000)
  clean(()=>clearInterval(timer))
},{immediate:true})
const elapsed=computed(()=>{
  if(!job.value?.started) return ''
  const t=Math.floor((now.value-job.value.started)/1000)
  return ' '+[Math.floor(t/60),t%60].map(n=>String(n).padStart(2,'0')).join(':')
})
const button=ref<{$el:HTMLElement}>()
const approval=shallowRef<{credits:number;resolve:(value:boolean)=>void}>()
function answer(value:boolean){approval.value?.resolve(value);approval.value=undefined}
function generate(){
  void gen.start(props.shot,button.value!.$el,credits=>new Promise(resolve=>{approval.value={credits,resolve}}))
}
onBeforeUnmount(()=>answer(false))
type Field='model'|'resolution'|'ratio'
const plan=computed(()=>canvas.plan(props.shot))
const mode=computed(()=>references(plan.value.prompt).length?'m2v':'t2v')
const available=computed(()=>models.value.filter(m=>specFor(m,mode.value)))
const configured=computed(()=>canvas.currentSettings(config.value!,props.shot))
const modelLabel=computed(()=>available.value.find(m=>m.model===configured.value.model)?.displayName.replace('即梦 Seedance','SD') ?? configured.value.model)
const resolutions=computed(()=>resolutionOptions(spec.value))
const spec=computed(()=>specFor(available.value.find(m=>m.model===configured.value.model),mode.value))
const durations=computed(()=>durationValues(spec.value))
const index=computed(()=>{
  const i=durations.value.findIndex(d=>d>=configured.value.durationSeconds)
  return i<0 ? durations.value.length-1 : i
})
function change(field:Field|'duration',value:string|number|boolean){
  const c=config.value!, v=videoRecord(c,props.id)
  if(field==='duration')v.duration=value==='自动'?undefined:Number(value)
  else v[field]=value===c[field]?undefined:String(value)
  if(field==='model'){
    for(const name of ['ratio','resolution'] as const){
      const valid=choices(spec.value,'--'+name)
      if(!valid.includes(v[name]??c[name]))v[name]=valid.includes(c[name])?undefined:valid[0]
    }
    if(v.duration&&!durations.value.includes(v.duration))delete v.duration
  }
  delete gen.progress[props.id]
}
const listedNode=computed(()=>{
  const id=config.value?.nodes[props.id]?.nodeId
  return id && nodes.value.some(n=>n.nodeId===id) ? id : undefined
})
watch([connected,listedNode,canvas.refreshEpoch],([ok,id])=>{
  const c=config.value
  if(ok && c && id)
    void gen.history(c,props.id).catch(report)
},{immediate:true})
</script>
<style scoped>
.generation,.parameters,.param{display:flex;align-items:center;min-width:0}
.generation{gap:10px;justify-content:flex-end;height:32px;margin-top:12px;font-weight:400;font-size:var(--el-font-size-base)}
.generation-actions{
  display:flex;flex:none;border-radius:var(--el-border-radius-round);
  background:linear-gradient(90deg,var(--header-icon-gradient-start),var(--header-icon-gradient-middle) 55.29%,var(--header-icon-gradient-end))
}
.generation-actions :deep(.el-button){
  background:transparent;color:var(--el-color-white);border-color:transparent
}
.generation-actions :deep(.shot-completion-button){font-size:16px;border-right-color:#ffffff80}
.generation-actions :deep(.el-button:enabled:hover){background:#ffffff26}
.generation-actions :deep(.el-button:disabled){opacity:.65}
.parameters{color:var(--el-text-color-regular)}
.parameters :deep(.el-dropdown){font:inherit;color:inherit}
.param{border:none;background:none;font:inherit;color:var(--el-text-color-regular);gap:4px;padding:0 12px;line-height:18px;cursor:pointer;white-space:nowrap}
.param:hover{color:var(--el-text-color-primary)}
.stage{margin-left:calc(var(--output-width) / .9 + 42px);font-size:14px;color:var(--el-text-color-secondary);white-space:nowrap;text-overflow:ellipsis;overflow:hidden;margin-right:auto}
@media (max-width:760px){.stage{margin-left:0}}
.error{color:var(--el-color-danger)}
.canvas-action{width:88px;flex:none}
.settings{padding:0;gap:0}
.settings span{display:flex;align-items:center;gap:4px;padding:0 12px;border-left:1px solid var(--el-border-color)}
.generation-settings{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;color:var(--el-text-color-regular)}
.generation-settings > span{margin-top:6px}
.generation-settings :deep(.el-segmented__item-label){overflow:visible}
.duration-heading,.duration-picker{display:flex;align-items:center;justify-content:space-between}
.duration-picker{gap:20px;padding-left:10px}
.duration-picker output{flex:none;padding:6px 10px;border:1px solid var(--el-border-color);border-radius:var(--el-border-radius-base)}
.duration-warning{color:var(--el-color-warning)}
</style>
