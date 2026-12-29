<template>
  <div class="generation" @dblclick.stop>
    <el-tooltip v-if="job?.error" :content="job.error" placement="top">
      <span class="stage" :class="{pending:job.failure==='待查询生成结果'}">
        {{ job.failure==='待查询生成结果' ? '待查询' : job.error.includes('积分不足') ? '积分不足' : job.summary ?? (job.failure==='提交前中断' ? job.error : job.failure) }}
      </span>
    </el-tooltip>
    <span v-if="config && connected" class="parameters" :inert="!!job?.stage && job.stage!==3">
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
      <el-button class="canvas-action" round :icon="JimengIcon"
        :disabled="job?.stage!==3" :title="hint" :aria-label="hint" @click="gen.submit(shot)">
        <template v-if="credits!=null">{{ credits }}</template>
      </el-button>
    </el-button-group>
  </div>
</template>
<script setup lang="ts">
import CanvasRatio from './CanvasRatio.vue'
import UiEmoji from './UiEmoji.vue'
import { computed, watch } from 'vue'
import { choices, resolutionOptions, durationValues, specFor, useCanvas, references, ratioBox, report } from '../canvas'
import { useGeneration,videoRecord } from '../videoGeneration'
import { JimengIcon } from '../icons'
import type { Shot } from '../types'
const props=defineProps<{shot:Shot;id:string}>()
const canvas=useCanvas()
const {config,connected,models,nodes}=canvas
const gen=useGeneration()
const job=computed(()=>gen.progress[props.id])
const record=computed(()=>config.value?.videos?.[props.id])
const credits=computed(()=>job.value?.prepared?.quote.credits)
const hint=computed(()=>job.value?.stage===3 ? '消耗 '+credits.value+' 积分生成视频' : job.value?.stage ? '请等待当前操作完成' : '请先在视频栏获取报价')
watch(()=>job.value?.stage===3 && !gen.valid(props.shot,props.id,job.value.prepared!),invalid=>{
  if(invalid)delete gen.progress[props.id]
},{immediate:true})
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
  if(!v.task && !gen.progress[props.id]?.stage)delete gen.progress[props.id]
}
const listedNode=computed(()=>{
  const id=config.value?.nodes[props.id]?.nodeId
  return id && nodes.value.some(n=>n.nodeId===id) ? id : undefined
})
watch([connected,listedNode,canvas.refreshEpoch],([ok,id])=>{
  const c=config.value
  if(ok && c && id && job.value?.stage!==1)
    void gen.history(c,props.id).catch(report)
},{immediate:true})
</script>
<style scoped>
.generation,.parameters,.param{display:flex;align-items:center;min-width:0}
.generation{gap:10px;justify-content:flex-end;height:32px;margin-top:12px;font-weight:400;font-size:var(--el-font-size-base)}
.parameters{color:var(--el-text-color-regular)}
.parameters :deep(.el-dropdown){font:inherit;color:inherit}
.param{border:none;background:none;font:inherit;color:var(--el-text-color-regular);gap:4px;padding:0 12px;line-height:18px;cursor:pointer;white-space:nowrap}
.param:hover{color:var(--el-text-color-primary)}
.stage{color:var(--el-color-danger);margin-left:calc(var(--output-width) / .9 + 42px);font-size:14px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;margin-right:auto}
@media (max-width:760px){.stage{margin-left:0}}
.stage.pending{color:var(--el-color-warning)}
.canvas-action{width:96px;padding-inline:10px;flex:none}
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
