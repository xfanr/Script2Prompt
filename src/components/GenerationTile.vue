<template>
  <button ref="tile" v-bind="$attrs" type="button" class="generation-tile" :class="tone" :disabled="!!stage"
    :title="details ? undefined : hint" :aria-label="hint" :aria-expanded="details ? open : undefined"
    @mouseenter="enter" @mouseleave="leave" @click="activate" @keydown.esc="close">
    <el-icon v-if="stage" class="is-loading"><Loading/></el-icon>
    <span v-else-if="label" class="status-symbol">
      <b v-if="tone==='warning'">!</b>
      <el-icon v-else-if="tone==='failed'"><CloseIcon/></el-icon>
      <el-icon v-else-if="pending"><Clock/></el-icon>
      <el-icon v-else-if="previous!=null"><ReplaceFileIcon/></el-icon>
      <el-icon v-else class="check"><Check/></el-icon>
    </span>
    <el-icon v-else><component :is="update?ReplaceFileIcon:AddIcon"/></el-icon>
    <span v-if="label">{{label}}</span>
  </button>
  <el-popover v-if="details" virtual-triggering :virtual-ref="tile" :visible="open" :trigger="[]"
    placement="top" :width="276" :persistent="false" popper-class="generation-pop">
    <div v-click-outside:[tile]="close" class="status-detail" @mouseenter="cancelTimer" @mouseleave="leave" @keydown.esc="close">
      <strong>{{label}}</strong>
      <div v-if="details!==label" class="selectable-text">{{details}}</div>
      <el-button link type="primary" @click="resolve">{{action}}</el-button>
    </div>
  </el-popover>
</template>
<script setup lang="ts">
import {computed,onUnmounted,ref,watch} from 'vue'
import {ClickOutside as vClickOutside} from 'element-plus'
import {Clock,Loading} from '@element-plus/icons-vue'
import {AddIcon,Check,CloseIcon,ReplaceFileIcon} from '../icons'
import {useCanvas} from '../canvas'
defineOptions({inheritAttrs:false})
const props=defineProps<{
  stage?:string;credits?:number;previous?:number;error?:string;summary?:string
  pending?:boolean;update?:boolean;idleHint?:string;retryText?:string
}>()
const emit=defineEmits<{prepare:[anchor:HTMLButtonElement];cancel:[]}>()
const canvas=useCanvas()
const tile=ref<HTMLButtonElement>()
defineExpose({tile})
const label=computed(()=>{
  if(props.stage)return props.stage
  if(props.pending)return '待查询'
  if(props.credits!=null)return props.previous!=null?'新报价':'就绪'
  const e=props.error
  if(!e)return ''
  if(/积分不足|余额不足/.test(e))return '积分不足'
  if(/未登录|登录失效|登录已过期|重新登录/.test(e))return '登录失效'
  if(/审核未通过|审核失败|未通过审核/.test(e))return '审核失败'
  if(e.includes('译文未填写'))return '缺少译文'
  if(e.includes('提示词超过'))return '内容超长'
  if(/上限为|最多引用/.test(e))return '引用超限'
  if(e.includes('参考素材数量或类型'))return '引用异常'
  if(/当前模型不支持|请检查模型/.test(e))return '参数异常'
  if(e.includes('画布内容已变更'))return '云端变更'
  if(/已切换|已变更/.test(e))return e.includes('消费主体')?'报价失效':'内容变更'
  if(/画布不存在|画布未关联|无法安全写回/.test(e))return '画布异常'
  if(/暂无可用素材|本地图片不存在|文件类型与素材不符/.test(e))return '素材无效'
  return props.summary || '生成失败'
})
const tone=computed(()=>{
  if(props.stage||props.pending||props.credits!=null)return 'active'
  if(!props.error)return 'idle'
  return /失败$|已取消/.test(label.value)?'failed':'warning'
})
const details=computed(()=>{
  if(props.stage)return
  if(props.pending)return '请查询原任务，避免重复消费。'+(props.error||'')
  if(props.previous!=null)return '报价由 '+props.previous+' 更新为 '+props.credits+' 积分，请重新确认。'
  return props.error
})
const action=computed(()=>{
  if(props.pending)return '查询原任务'
  if(props.previous!=null)return '取消报价'
  if(props.retryText)return props.retryText
  switch(label.value){
    case '缺少素材':case '素材冲突':return '关联素材'
    case '登录失效':case '画布异常':return '项目设置'
    case '报价失败':case '报价失效':case '积分不足':return '重新报价'
    case '同步失败':case '内容变更':case '云端变更':return '重新同步'
    case '生成失败':case '提交失败':case '已取消':return '重新准备'
    default:return '重试'
  }
})
const hint=computed(()=>details.value?label.value+'，查看详情':props.credits!=null?'取消本次报价':props.stage||props.idleHint||'同步节点并获取报价')
const open=ref(false)
let pinned=false,timer:ReturnType<typeof setTimeout>
function cancelTimer(){clearTimeout(timer)}
function close(){cancelTimer();open.value=pinned=false}
function enter(){
  cancelTimer()
  if(details.value)timer=setTimeout(()=>open.value=true,250)
}
function leave(){
  cancelTimer()
  if(!pinned)timer=setTimeout(close,150)
}
function activate(){
  if(!details.value)return resolve()
  cancelTimer()
  open.value=pinned=!pinned
}
function resolve(){
  close()
  if(props.credits!=null)emit('cancel')
  else if(action.value==='项目设置')canvas.configure()
  else emit('prepare',tile.value!)
}
watch(details,value=>{
  close()
  if(value && tile.value?.matches(':hover'))enter()
})
onUnmounted(cancelTimer)
</script>
<style scoped>
.generation-tile{box-sizing:border-box;display:flex;flex:none;flex-direction:column;align-items:center;justify-content:center;gap:4px;width:52px;height:52px;padding:0;border:0;border-radius:9px;background:var(--el-fill-color-light);color:var(--el-text-color-regular);font:12px/14px var(--el-font-family);font-variant-numeric:tabular-nums;white-space:nowrap;--tone:var(--el-color-primary)}
.generation-tile.idle{border:1px dashed var(--el-border-color);--tone:var(--el-text-color-regular);transition:background-color .15s}
.generation-tile.warning{--tone:var(--el-color-warning)}
.generation-tile.failed{--tone:var(--el-color-danger)}
.generation-tile:enabled{cursor:pointer}
.generation-tile:enabled:is(:hover,:focus-visible,[aria-expanded=true]){background:color-mix(in srgb,var(--tone) 11%,var(--el-bg-color))}
.generation-tile.idle:enabled:hover{background:var(--el-fill-color-dark)}
.generation-tile>.el-icon{font-size:16px;color:var(--tone)}
.status-symbol{display:grid;place-items:center;width:16px;height:16px;border-radius:50%;font-size:12px;color:var(--tone);background:color-mix(in srgb,currentColor 15%,transparent)}
.status-symbol b{font:700 11px/16px Arial}
.status-symbol .check{font-size:14px}
.status-detail{display:grid;gap:6px;font-size:13px;overflow-wrap:anywhere;margin:-12px;padding:12px}
.status-detail strong{color:var(--el-text-color-primary);font-size:14px}
.status-detail .el-button{justify-self:end;margin-top:4px}
</style>
