<template>
  <div class="rename-inline" @keydown.stop>
    <el-input v-model="name" size="small" :placeholder="`输入${itemLabel}名称`" :aria-label="`${adding ? '新' : ''}${itemLabel}名称`"
      @keydown.enter.prevent="emit('confirm')" @keydown.esc.prevent="emit('cancel')" />
    <el-button-group size="small">
      <el-button type="primary" :aria-label="adding ? '确认添加' : '确认命名'" :disabled="!name.trim()" @click="emit('confirm')">确认</el-button>
      <el-button :aria-label="adding ? '取消添加' : '取消命名'" @click="emit('cancel')">取消</el-button>
    </el-button-group>
  </div>
</template>
<script setup lang="ts">
const name = defineModel<string>({ required: true })
defineProps<{ itemLabel: string; adding?: boolean }>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>
