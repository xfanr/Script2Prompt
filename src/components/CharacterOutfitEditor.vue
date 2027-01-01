<template>
  <div class="character-outfit-editor" :class="{ 'has-details': Boolean($slots.details) }">
    <slot name="details" />
    <CharacterUnitAssignment v-if="!$slots.details" :units="assignmentUnits" :outfits="outfitOptions"
      :active-outfit-id="activeOutfitId" @select-outfit="activeOutfitId = $event" @assign-units="assign">
      <template v-if="showAddInOptions" #add>
        <AddOutfitButton :names="outfitNames" @add="addOutfit" />
      </template>
    </CharacterUnitAssignment>
    <div class="character-outfit-details">
      <header class="character-editor-section-heading">
        <h3 class="character-editor-section-title">{{ $slots.details ? '服装管理' : '当前服装' }}</h3>
        <div v-if="!$slots.details" class="character-outfit-card-actions" role="group" aria-label="服装操作">
          <el-button :icon="WriteIcon" text size="small" title="修改服装名称" aria-label="修改服装名称" @click="startRename(outfit)" />
          <el-button :icon="Delete" text size="small" :disabled="outfitCards.length === 1 || hasExternalUnits(outfit)" :title="outfitCards.length === 1 ? '至少保留一套服装' : hasExternalUnits(outfit) ? '此服装仍用于本次范围外的单元' : '删除服装'" aria-label="删除服装" @click="remove(outfit.id)" />
        </div>
      </header>
      <header v-if="!$slots.details" class="character-outfit-card-heading">
        <el-input v-if="editingOutfit" ref="renameInput" v-model="renameDraft" class="character-outfit-note-input" aria-label="服装名称"
          @blur="finishRename" @keydown.enter.stop.prevent="finishRename" @keydown.esc.stop.prevent="editingOutfit = null" />
        <span v-else class="character-outfit-card-title" :title="outfitLabel(outfit)">{{ outfitLabel(outfit) }}</span>
      </header>
      <section :key="outfit.id" class="character-outfit-card">
        <p v-if="!$slots.details" class="character-assignment-caption outfit-assignment-summary">{{ units.filter(unit => outfit.units.some(item => sameUnit(item, unit))).map(unit => unit.label).join(' · ') || '本次未分配单元' }}</p>
        <slot name="outfit-image" :outfit="outfit" />
        <div v-if="$slots.details" class="outfit-description">
          <InlineDescription v-if="!ensemble" v-model="outfit.appearanceDescription" label="形象描述" />
          <el-input v-else v-model="outfit.appearanceDescription" aria-label="形象描述" :aria-required="ensemble || undefined" :placeholder="ensemble ? '输入群像的形象描述（必填）' : '输入角色的外貌、服装或造型描述（选填）'" />
          <slot name="appearance-actions" :outfit="outfit" />
        </div>
        <el-form-item v-else class="material-appearance-field" label="形象描述" for="">
          <el-input v-model="outfit.appearanceDescription" aria-label="形象描述" :aria-required="ensemble || undefined" type="textarea" :rows="2" resize="vertical" :placeholder="ensemble ? '输入群像的形象描述（必填）' : '输入角色的外貌、服装或造型描述（选填）'" />
        </el-form-item>
      </section>
    </div>
    <section v-if="$slots.details" class="outfit-library">
      <header class="character-editor-section-heading">
        <h3 class="character-editor-section-title">服装列表</h3>
        <AddOutfitButton icon-only :names="outfitNames" @add="addOutfit" />
      </header>
      <el-scrollbar ref="tabs" height="172px" view-class="outfit-list" aria-label="服装列表">
        <div v-for="card in outfitCards" :key="card.id" class="outfit-row" :class="{ selected: card.id === activeOutfitId }">
          <el-input v-if="editingOutfit?.id === card.id" :ref="el => renameInput = el as InputInstance" v-model="renameDraft" aria-label="服装名称"
            @blur="finishRename" @keydown.enter.stop.prevent="finishRename" @keydown.esc.stop.prevent="editingOutfit = null" />
          <template v-else>
            <button type="button" class="outfit-select" :aria-pressed="card.id === activeOutfitId" :title="outfitLabel(card)" @click="activeOutfitId = card.id">{{ outfitLabel(card) }}</button>
            <div class="character-outfit-card-actions">
              <el-button :icon="WriteIcon" text size="small" title="修改服装名称" aria-label="修改服装名称" @click="startRename(card)" />
              <el-button :icon="Delete" text size="small" :disabled="outfitCards.length === 1 || hasExternalUnits(card)" :title="outfitCards.length === 1 ? '至少保留一套服装' : hasExternalUnits(card) ? '此服装仍用于本次范围外的单元' : '删除服装'" aria-label="删除服装" @click="remove(card.id)" />
            </div>
          </template>
        </div>
      </el-scrollbar>
    </section>
    <section v-if="$slots.details" class="character-outfit-assignment">
      <header class="character-editor-section-heading">
        <h3 class="character-editor-section-title">单元分配</h3>
        <el-button :icon="UndoIcon" text size="small" aria-label="撤销分配" title="撤销分配" :disabled="!previousUnits" @click="undoAssignment" />
        <el-link v-if="assignmentUnits.length > 4 && unassignedUnits.length" underline="never" @click="pendingOnly = !pendingOnly">{{ pendingOnly ? '显示全部' : '只看待配' }}</el-link>
        <el-link type="primary" underline="never" href="#" :disabled="!unassignedUnits.length" @click.prevent="assign(unassignedUnits.map(unitKey))">全选待分配</el-link>
      </header>
      <CharacterUnitAssignment :units="visibleUnits" :active-outfit-id="activeOutfitId" hide-controls
        class="has-fixed-rows" @assign-units="assign" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watchPostEffect } from 'vue'
import type { InputInstance, ScrollbarInstance } from 'element-plus'
import { createId, DEFAULT_OUTFIT_NAME } from '../defaults'
import { useDraftUndo } from '../notification'
import { Delete, WriteIcon, UndoIcon } from '../icons'
import AddOutfitButton from './AddOutfitButton.vue'
import InlineDescription from './InlineDescription.vue'
import CharacterUnitAssignment from './CharacterUnitAssignment.vue'
import type { CharacterOutfit } from '../types'

const outfits = defineModel<CharacterOutfit[]>('outfits', { required: true })
const description = defineModel<string>('description', { required: true })
const note = defineModel<string>('note', { required: true })
const props = defineProps<{ initialOutfitId?: string; units: { episodeId: string; unitNumber: number; label: string; voiceOnly?: boolean }[]; assignedUnits?: Unit[]; ensemble?: boolean; showAddInOptions?: boolean }>()

type Unit = { episodeId: string; unitNumber: number }
const singleUnits = ref<Unit[]>(props.assignedUnits?.map(unit => ({ ...unit })) ?? props.units.filter(unit => !unit.voiceOnly).map(({ episodeId, unitNumber }) => ({ episodeId, unitNumber })))
const singleOutfit = reactive<CharacterOutfit>({
  id: createId('outfit'),
  get note() { return note.value },
  set note(value) { note.value = value },
  get appearanceDescription() { return description.value },
  set appearanceDescription(value) { description.value = value },
  appearanceDescriptionEnabled: true,
  get units() { return singleUnits.value },
  set units(value) { singleUnits.value = value },
})
const outfitCards = computed(() => outfits.value.length > 1 ? outfits.value : [singleOutfit])
const activeOutfitId = ref(outfitCards.value.find(o => o.id === props.initialOutfitId)?.id ?? outfitCards.value[0].id)
const outfit = computed(() => outfitCards.value.find(card => card.id === activeOutfitId.value)!)
const unassignedUnits = computed(() => props.units.filter(unit => !unit.voiceOnly && !assignedOutfit(unit)))
const assignmentUnits = computed(() => props.units.map(unit => {
  const outfit = assignedOutfit(unit)
  return { id: unitKey(unit), label: unit.label, note: unit.voiceOnly ? '仅音色' : outfit ? outfitLabel(outfit) : '待分配', pending: !outfit && !unit.voiceOnly, disabled: unit.voiceOnly, outfitId: unit.voiceOnly ? undefined : outfit?.id }
}))
const pendingOnly = ref(false)
const visibleUnits = computed(() => pendingOnly.value && unassignedUnits.value.length ? assignmentUnits.value.filter(unit => unit.pending) : assignmentUnits.value)
const hasIncompleteSingle = computed(() => outfits.value.length < 2 && unassignedUnits.value.length > 0)
const editingOutfit = ref<CharacterOutfit | null>(null)
const renameDraft = ref('')
const renameInput = ref<InputInstance>()

const outfitOptions = computed(() => outfitCards.value.map(card => ({ id: card.id, note: outfitLabel(card) })))
const outfitNames = computed(() => outfitOptions.value.map(option => option.note))
const tabs = ref<ScrollbarInstance>()
watchPostEffect(() => {
  const index = outfitCards.value.findIndex(card => card.id === activeOutfitId.value)
  tabs.value?.wrapRef?.querySelectorAll('.outfit-row')[index]?.scrollIntoView({ block: 'nearest' })
})
defineExpose({ renameDirty: computed(() => !!editingOutfit.value && renameDraft.value !== editingOutfit.value.note), hasIncompleteSingle, assignedUnits: singleUnits, singleOutfitId: computed(() => singleOutfit.id) })
const sameUnit = (a: Unit, b: Unit) => a.episodeId === b.episodeId && a.unitNumber === b.unitNumber
const unitKey = (unit: Unit) => `${unit.episodeId}:${unit.unitNumber}`
function assignedOutfit(unit: Unit) { return outfitCards.value.find(outfit => outfit.units.some(item => sameUnit(item, unit))) }
function hasExternalUnits(outfit: CharacterOutfit) { return outfit.units.some(unit => !props.units.some(item => sameUnit(item, unit))) }

function outfitLabel(outfit: CharacterOutfit) {
  return outfit.note.trim() || (outfitCards.value.length === 1 ? DEFAULT_OUTFIT_NAME : '未命名服装')
}

async function startRename(outfit: CharacterOutfit) {
  editingOutfit.value = outfit
  renameDraft.value = outfit.note
  await nextTick()
  renameInput.value?.input?.focus({ preventScroll: true })
  renameInput.value?.select()
}

function finishRename() {
  if (editingOutfit.value) editingOutfit.value.note = renameDraft.value.trim()
  editingOutfit.value = null
}

function addOutfit(name: string) {
  previousUnits.value = undefined
  finishRename()
  const next = outfits.value.length > 1 ? [...outfits.value] : [{ ...singleOutfit, note: outfitLabel(singleOutfit), units: singleUnits.value.map(unit => ({ ...unit })) }]
  const added: CharacterOutfit = {
    id: createId('outfit'), note: name, appearanceDescription: '', appearanceDescriptionEnabled: true,
    units: [],
  }
  next.push(added)
  outfits.value = next
  activeOutfitId.value = added.id
}

const undoOutfit = useDraftUndo()
function remove(id: string) {
  previousUnits.value = undefined
  const before = outfits.value.map(card => ({ ...card, units: [...card.units] }))
  const single = { ...singleOutfit }
  const index = outfits.value.findIndex(outfit => outfit.id === id)
  const remaining = outfits.value.filter(outfit => outfit.id !== id)
  if (remaining.length === 1) {
    singleOutfit.id = remaining[0].id
    description.value = remaining[0].appearanceDescription
    note.value = remaining[0].note
    singleUnits.value = [...remaining[0].units.filter(unit => !props.units.some(item => sameUnit(item, unit))), ...props.units.filter(unit => !unit.voiceOnly).map(({ episodeId, unitNumber }) => ({ episodeId, unitNumber }))]
  }
  outfits.value = remaining.length === 1 ? [] : remaining
  activeOutfitId.value = remaining[Math.min(index, remaining.length - 1)].id
  undoOutfit(`已删除服装「${outfitLabel(before[index])}」`, () => {
    previousUnits.value = undefined
    Object.assign(singleOutfit, single)
    outfits.value = before
    activeOutfitId.value = id
  })
}

const previousUnits = ref<Unit[][]>()
function undoAssignment() {
  outfitCards.value.forEach((card, index) => card.units = previousUnits.value![index])
  previousUnits.value = undefined
}

function assign(ids: string[]) {
  const target = outfit.value
  const added = props.units.filter(unit => ids.includes(unitKey(unit)) && !target.units.some(item => sameUnit(item, unit)))
  if (!added.length) return
  previousUnits.value = outfitCards.value.map(card => [...card.units])
  for (const card of outfitCards.value) {
    if (card !== target) card.units = card.units.filter(unit => !ids.includes(unitKey(unit)))
  }
  target.units.push(...added.map(({ episodeId, unitNumber }) => ({ episodeId, unitNumber })))
}
</script>
