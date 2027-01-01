<template>
  <section class="outfit-library">
    <header class="character-editor-section-heading">
      <h3 class="character-editor-section-title">服装列表</h3>
      <AddOutfitButton icon-only :names="outfits.map(o=>o.note)" @add="emit('add',$event)" />
    </header>
    <el-scrollbar ref="tabs" height="172px" view-class="outfit-list" aria-label="服装列表">
      <div v-for="(card,index) in outfits" :key="card.id" class="outfit-row" :class="{ selected: card.id === activeOutfitId }">
        <slot :index="index">
          <button type="button" class="outfit-select" :aria-pressed="card.id === activeOutfitId" :title="card.note" @click="activeOutfitId = card.id">{{ card.note }}</button>
        </slot>
      </div>
    </el-scrollbar>
  </section>
  <section class="character-outfit-assignment">
    <header class="character-editor-section-heading">
      <h3 class="character-editor-section-title">单元分配</h3>
      <el-button :icon="UndoIcon" text size="small" aria-label="撤销分配" title="撤销分配" :disabled="!canUndo" @click="emit('undo')" />
      <el-link v-if="assignmentUnits.length > 4 && pending.length" underline="never" @click="pendingOnly = !pendingOnly">{{ pendingOnly ? '显示全部' : '只看待配' }}</el-link>
      <el-link type="primary" underline="never" href="#" :disabled="!pending.length" @click.prevent="emit('assign',pending.map(unit=>unit.id))">全选待分配</el-link>
    </header>
    <CharacterUnitAssignment :units="visibleUnits" :active-outfit-id="activeOutfitId" hide-controls
      class="has-fixed-rows" @assign-units="emit('assign',$event)" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watchPostEffect } from 'vue'
import type { ScrollbarInstance } from 'element-plus'
import { UndoIcon } from '../icons'
import AddOutfitButton from './AddOutfitButton.vue'
import CharacterUnitAssignment from './CharacterUnitAssignment.vue'

const props = defineProps<{
  outfits: { id: string; note: string }[]
  assignmentUnits: InstanceType<typeof CharacterUnitAssignment>['$props']['units']
  canUndo: boolean
}>()
const emit = defineEmits<{ add: [name:string]; assign: [ids:string[]]; undo: [] }>()
const activeOutfitId = defineModel<string>({required:true})
const pendingOnly = ref(false)
const pending = computed(()=>props.assignmentUnits.filter(unit=>unit.pending && !unit.disabled))
const visibleUnits = computed(()=>pendingOnly.value && pending.value.length ? pending.value : props.assignmentUnits)
const tabs = ref<ScrollbarInstance>()
watchPostEffect(()=>{
  const index=props.outfits.findIndex(card=>card.id===activeOutfitId.value)
  tabs.value?.wrapRef?.querySelectorAll('.outfit-row')[index]?.scrollIntoView({block:'nearest'})
})
</script>
