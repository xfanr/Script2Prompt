<script setup lang="ts">
import { ElPopconfirm as BasePopconfirm } from 'element-plus'
import { WarningFilled } from '../icons'

defineOptions({ inheritAttrs: false })
</script>

<template>
  <BasePopconfirm :width="232" confirm-button-text="确认" v-bind="$attrs" :icon="WarningFilled" icon-color="var(--el-color-danger)"
    cancel-button-type="default" confirm-button-type="primary">
    <template v-for="(_, name) in $slots" #[name]="props">
      <slot :name="name" v-bind="props" />
    </template>
  </BasePopconfirm>
</template>
