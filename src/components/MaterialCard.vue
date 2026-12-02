<template>
  <article class="material-card material-library-card" :class="{ 'is-unrecognized': !shotNumbers.length }" :aria-label="label">
    <header class="material-library-card-header">
      <div class="material-card-name-area">
        <el-icon v-if="!shotNumbers.length" class="material-card-warning" aria-hidden="true"><WarningFilled /></el-icon>
        <span class="material-card-name" :title="name">{{ name }}</span>
      </div>
      <div v-if="$slots.actions" class="material-management-actions material-card-actions"><slot name="actions" /></div>
    </header>
    <div class="material-library-card-details">
      <div class="material-card-meta">
        <slot name="description"><span v-if="description" class="material-card-description">{{ description }}</span></slot>
      </div>
      <div class="material-library-card-stats">
        <el-tooltip v-if="outfitDetails.length > 1" placement="top" popper-class="material-card-occurrence-tooltip">
          <template #content>
            <div v-for="(outfit, index) in outfitDetails" :key="index" @dblclick="outfit.reference && emit('copy', outfit.reference)">{{ outfit.name }}</div>
          </template>
          <span class="material-card-description material-card-stat" tabindex="0">服装{{ outfitDetails.length }}套</span>
        </el-tooltip>
        <el-tooltip v-if="shotNumbers.length" :content="shotOccurrenceTooltip" placement="top" popper-class="material-card-occurrence-tooltip">
          <span class="material-card-description material-card-stat material-card-shot-count" tabindex="0">引用<span class="material-card-count-number">{{ shotNumbers.length }}</span>次</span>
        </el-tooltip>
        <span v-else class="material-card-description material-card-stat material-card-shot-count">未引用</span>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { WarningFilled } from '../icons'

const props = defineProps<{
  name: string
  label: string
  description?: string
  shotNumbers: string[]
  outfitNames?: string[]
  references?: { name: string; label?: string; kind: 'audio' | 'image' }[]
}>()
const outfitDetails = computed(() => (props.outfitNames ?? []).map(name => ({
  name,
  reference: props.references?.find(item => item.kind === 'image' && item.label === name)?.name,
})))
const shotOccurrenceTooltip = computed(() => {
  const shotsByUnit = new Map<string, string[]>()
  for (const number of props.shotNumbers) {
    const unit = number.slice(0, number.lastIndexOf('-'))
    const shots = shotsByUnit.get(unit) ?? []
    shots.push(number)
    shotsByUnit.set(unit, shots)
  }
  return [...shotsByUnit.values()].map(shots => shots.join('、')).join('\n')
})
const emit = defineEmits<{ copy: [name: string] }>()
</script>
