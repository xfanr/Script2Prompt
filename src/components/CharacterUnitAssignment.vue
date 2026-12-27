<template>
  <el-form-item class="character-unit-assignment" for="">
    <template v-if="!hideControls" #label>
      <slot name="assignment-label"><span class="character-editor-section-title">服装分配</span></slot>
      <el-link type="primary" underline="never" href="#" :disabled="!pendingIds.length"
        @click.prevent="emit('assign-units', pendingIds)">全选待分配</el-link>
    </template>
    <div class="character-assignment-content">
      <slot name="picker" />
      <div v-if="outfits && !hideControls" class="character-assignment-options" role="group" aria-label="服装列表">
        <el-button v-for="outfit in outfits" :key="outfit.id" size="small" round :title="outfit.note"
          :aria-pressed="activeOutfitId === outfit.id" :class="{ 'is-active': activeOutfitId === outfit.id }"
          @click="emit('select-outfit', outfit.id)">{{ outfit.note }}</el-button>
        <slot name="add" />
      </div>
      <div class="character-assignment-grid">
        <button v-for="unit in units" :key="unit.id" type="button" :aria-label="`选择分配单元${unit.label}`"
          :title="`${unit.label} · ${unit.pending ? '待分配' : unit.note}${!unit.pending && unit.outfitId === activeOutfitId ? '（已选择）' : ''}`"
          :aria-pressed="!unit.pending && unit.outfitId === activeOutfitId" :disabled="unit.disabled"
          :class="{ selected: !unit.pending && unit.outfitId === activeOutfitId, pending: unit.pending }"
          @click="emit('assign-units', [unit.id])">
          <span>{{ unit.label }}<el-icon v-if="!unit.pending && unit.outfitId === activeOutfitId" aria-label="已选择"><Check /></el-icon></span><small>{{ unit.note }}</small>
        </button>
        <p v-if="!units.length" class="empty-note">暂无使用单元</p>
      </div>
    </div>
  </el-form-item>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Check } from '../icons'

const props = defineProps<{
  units: { id: string; label: string; note: string; pending: boolean; disabled?: boolean; outfitId?: string }[]
  outfits?: { id: string; note: string }[]
  activeOutfitId: string
  hideControls?: boolean
}>()
const pendingIds = computed(() => props.units.filter(unit => unit.pending && !unit.disabled).map(unit => unit.id))
const emit = defineEmits<{ 'select-outfit': [id: string]; 'assign-units': [ids: string[]] }>()
</script>
