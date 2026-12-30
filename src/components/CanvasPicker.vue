<template>
  <el-popconfirm v-if="conflict" virtual-triggering :reference-el="conflict.anchor" :trigger="[]" :visible="true"
    :title="conflict.title" confirm-button-text="覆盖" cancel-button-text="跳过" placement="bottom"
    @confirm="conflict.resolve(true)" @cancel="conflict.resolve(false)" @update:visible="!$event && conflict.resolve(false)" />
  <el-dialog :model-value="!!missing" title="缺少素材" class="app-modal" width="620px" align-center append-to-body @update:model-value="!$event && clearMissing()">
    <div v-for="item in missing?.items" :key="key(item)" class="canvas-row missing-material">
      <span>{{ item.name }} · {{ item.type==='audio'?'音频':'图片' }}</span>
      <CanvasSources :item="item" />
      <el-button type="primary" link @click="picker=item">{{ unavailable(item)?'关联素材':'更换素材' }}</el-button>
    </div>
    <template #footer><el-button type="primary" @click="missing?.retry()">重试</el-button></template>
  </el-dialog>
  <el-dialog :model-value="!!picker" :title="picker?.reference?'添加参考图':'关联素材 · '+picker?.name" class="app-modal" width="620px" align-center append-to-body @open="search=''" @close="picker=undefined">
    <template v-if="picker">
      <div class="canvas-row">
        <el-input v-model="search" clearable :prefix-icon="Search" placeholder="搜索即梦画布中的素材" />
        <el-button type="primary" @click="choose">选择本地文件</el-button>
      </div>
      <el-scrollbar max-height="320px" view-class="canvas-picker-list">
        <div v-for="f in candidates.get(key(picker))" :key="f.id" class="canvas-row">
          <el-text truncated :title="f.name">{{ f.name }}</el-text><el-button type="primary" link @click="bind(picker,f).catch(report)">使用此文件</el-button>
        </div>
        <div v-for="node in choices" :key="node.nodeId" class="canvas-row canvas-node-row">
          <el-button text :title="node.title" @click="inspect(node.nodeId)"><el-text truncated>{{ node.title }}</el-text></el-button>
          <el-text size="small" type="info" truncated :title="node.nodeId">{{ node.nodeId }}</el-text>
          <el-button type="primary" link @click="bindCloud(picker,node.nodeId).catch(report)">{{picker.reference?'引用':'关联画布素材'}}</el-button>
        </div>
        <el-empty v-if="!choices.length" :image-size="52" description="暂无可关联的画布素材" />
      </el-scrollbar>
      <el-image-viewer v-if="sample && picker.type==='image'" :url-list="[sample]" teleported hide-on-click-modal @close="sample=''" />
      <audio v-if="sample && picker.type==='audio'" controls autoplay class="canvas-audio-preview" :src="sample" />
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import { ref, computed,watch } from 'vue'
import { key, invoke, report, useCanvas, type LocalFile } from '../canvas'
import CanvasSources from './CanvasSources.vue'
import { Search } from '../icons'
const {conflict,picker,missing,bind,bindCloud,unavailable,nodes,candidates,clearMissing,config}=useCanvas()
const search=ref(''),sample=ref('')
watch(picker,()=>sample.value='')
const choices=computed(()=>nodes.value.filter(n=>n.status==='success' && n.type===picker.value?.type && n.title.toLowerCase().includes(search.value.toLowerCase())))
async function choose(){
  const item=picker.value!
  const f=await invoke<LocalFile>('pick',{type:item.type}).catch(report)
  if(f) await bind(item,f).catch(report)
}
async function inspect(nodeId:string){
  const projectId=config.value!.projectId
  try{
    const node=await invoke<{resources:{resourceId:string}[]}>('show',{projectId,nodeId})
    sample.value=await invoke<string>('preview',{projectId,resourceId:node.resources[0].resourceId,type:picker.value!.type})
  }catch(e){report(e)}
}
</script>

<style scoped>
.missing-material { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 112px auto; overflow-wrap: anywhere; }
.canvas-audio-preview {
  display: block;
  max-width: 100%;
  margin: 16px auto 0;
}
</style>
