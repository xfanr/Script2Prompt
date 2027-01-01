<template>
  <el-button-group class="generation-actions" :aria-busy="submitting">
    <slot/>
    <el-button class="canvas-action" round :icon="JimengIcon" :disabled="submitting || credits==null"
      :aria-label="hint" :title="hint" @click="emit('submit')">{{ submitting?'提交中':credits }}</el-button>
  </el-button-group>
</template>
<script setup lang="ts">
import {computed} from 'vue'
import {JimengIcon} from '../icons'
const props=defineProps<{credits?:number;submitting:boolean}>()
const emit=defineEmits<{submit:[]}>()
const hint=computed(()=>props.submitting?'提交中':props.credits==null?'请先获取报价':'确认消耗 '+props.credits+' 积分生成')
</script>
