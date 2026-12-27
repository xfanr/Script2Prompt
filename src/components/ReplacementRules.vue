<template>
  <div class="dialogue-rule-config">
    <div class="dialogue-rule-heading">
      <span class="el-form-item__label">{{ title }}</span>
      <el-button :icon="Plus" link type="primary" @click="rules.push(createDialogueReplacementRule())">添加规则</el-button>
    </div>
    <div v-if="!rules.length" class="empty-note">暂无替换规则</div>
    <VueDraggable v-else v-model="rules" class="dialogue-rule-list" :animation="150" :bubble-scroll="false" handle=".character-drag-handle" ghost-class="character-drag-ghost">
      <div v-for="rule in rules" :key="rule.id" class="dialogue-rule-row">
        <el-button class="config-side-action character-drag-handle" :icon="Sort" text type="primary" :aria-label="`拖拽排序替换规则${rule.forbidden}`" title="拖拽排序" />
        <el-input v-model="rule.forbidden" :placeholder="placeholder ?? '输入原词'" clearable />
        <el-input v-model="rule.replacement" placeholder="输入替换内容，可留空" clearable />
        <el-button class="config-side-action config-edit-button" :icon="Delete" text type="danger" title="删除" :aria-label="`删除替换规则${rule.forbidden}`" @click="removeRule(rule.id)" />
      </div>
    </VueDraggable>
  </div>
</template>

<script setup lang="ts">
import { VueDraggable } from 'vue-draggable-plus'
import { Delete, Plus, Sort } from '../icons'
import { createDialogueReplacementRule } from '../defaults'
import type { DialogueReplacementRule } from '../types'

defineProps<{ title: string; placeholder?: string }>()
const rules = defineModel<DialogueReplacementRule[]>({ required: true })

function removeRule(id: string) {
  rules.value = rules.value.filter(rule => rule.id !== id)
}
</script>
