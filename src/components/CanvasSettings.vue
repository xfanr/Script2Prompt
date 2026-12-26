<template>
  <el-form-item label="关联画布">
    <div class="canvas-row">
      <el-select ref="canvasSelect" v-model="draft.projectId" filterable clearable :loading="loading" :placeholder="account ? '选择即梦画布' : '请先在顶部登录即梦'" @change="selectCanvas">
        <el-option v-for="item in options" :key="item.projectId" :value="item.projectId" :label="item.name" />
        <template #footer>
          <el-button text class="add-canvas" :icon="Plus" :disabled="!account || loading" @click="create">添加画布</el-button>
        </template>
      </el-select>
      <el-button :icon="DocumentCopy" title="打开画布" :disabled="!draft.projectId" @click="open(draft.projectId)" />
    </div>
    <el-text v-if="draft.projectId && account && draft.spaceId!==account.spaceId" type="warning">请切换回绑定画布的即梦空间</el-text>
  </el-form-item>
  <el-form-item label="素材目录">
    <el-input readonly :model-value="folder.path" placeholder="选择本机素材目录" @click="choose">
      <template #append><el-button :icon="FolderConversion" aria-label="选择目录" @click.stop="choose" /></template>
    </el-input>
  </el-form-item>
  <el-form-item label="视频模型 · 全能参考">
    <el-select v-model="draft.model" @change="adapt">
      <el-option v-for="model in models.filter(m=>specFor(m))" :key="model.model" :value="model.model" :label="model.displayName" />
    </el-select>
  </el-form-item>
  <el-form-item label="画面比例"><el-segmented v-model="draft.ratio" :options="ratios" block class="canvas-ratio">
    <template #default="{ item }">
      <span class="ratio-option">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <rect v-bind="ratioBox(String(item))" rx="2" fill="none" stroke="currentColor" stroke-width="1.4" />
        </svg>
        {{ item }}
      </span>
    </template>
  </el-segmented></el-form-item>
  <el-form-item label="分辨率"><el-segmented v-model="draft.resolution" :options="resolutions" block style="width: 100%" /></el-form-item>
</template>
<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { Plus, DocumentCopy, FolderConversion } from '../icons'
import { useCanvas, invoke, report, specFor, choices, emptyCanvas, type CanvasProject } from '../canvas'
import { notify } from '../notification'
const props=defineProps<{ project:{id:string;title:string;dreamina?:CanvasProject} }>()
const { account,models,open,readLocal,storageKey,refreshLocal,prefs }=useCanvas()
const canvasSelect=ref<{blur:()=>void}>()
const draft=ref({...(props.project.dreamina ?? emptyCanvas())})
const folder=ref({id:readLocal(props.project.id).folder,path:''})
type Option={projectId:string;name:string}
const options=ref<Option[]>([])
const loading=ref(false)
const spec=computed(()=>specFor(models.value.find(m=>m.model===draft.value.model)))
const ratios=computed(()=>choices(spec.value,'--ratio'))
const resolutions=computed(()=>choices(spec.value,'--resolution'))
function ratioBox(ratio: string) {
  const [w, h] = ratio.split(':').map(Number)
  const scale = 20 / Math.max(w, h)
  return { x: 12-w*scale/2, y: 12-h*scale/2, width: w*scale, height: h*scale }
}
function adapt(){
  if(!ratios.value.includes(draft.value.ratio)) draft.value.ratio=ratios.value[0]
  if(!resolutions.value.includes(draft.value.resolution)) draft.value.resolution=resolutions.value[0]
}
function selectCanvas(){ draft.value.spaceId=account.value?.spaceId ?? '' }
async function choose(){
  const value=await invoke<{id:string;path:string}>('folder').catch(report)
  if(value) folder.value=value
}
async function create(){
  canvasSelect.value?.blur()
  if(!props.project.title.trim()) return notify.warning('请先填写剧名简称')
  loading.value=true
  try{
    const item=await invoke<Option>('create',{title:props.project.title})
    options.value.unshift(item)
    draft.value.projectId=item.projectId
    selectCanvas()
    notify.success('已新建画布，请保存项目设置')
  }catch(e){report(e)} finally {loading.value=false}
}
onMounted(async()=>{
  loading.value=true
  try {
    if(folder.value.id) folder.value.path=(await invoke<{path:string}>('local',{folder:folder.value.id,ids:[]})).path
    if(account.value) options.value=await invoke<Option[]>('canvases')
  }catch(e){report(e)} finally {loading.value=false}
})
defineExpose({save(){
  const id=props.project.id
  const value={...readLocal(id),folder:folder.value.id}
  localStorage.setItem(storageKey(id),JSON.stringify(value))
  if (props.project.id===activeId.value) {
    prefs.value=value
    void refreshLocal().catch(report)
  }
  if(draft.value.projectId!==props.project.dreamina?.projectId) {
    draft.value.materials={}
    draft.value.nodes={}
  }
  return draft.value.projectId ? draft.value : undefined
}})
const {activeId}=useCanvas()
</script>

<style scoped>
.canvas-ratio { width: 100%; height: 60px; }
.ratio-option { display: grid; justify-items: center; gap: 3px; line-height: 18px; }
.add-canvas { width: 100%; justify-content: flex-start; height: 34px; }
</style>
