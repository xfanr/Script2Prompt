<template>
  <el-dropdown :persistent="false" trigger="click" popper-class="character-add-dropdown" max-height="min(320px, calc(100vh - 32px))"
    :disabled="disabled" @command="emit('select', $event)" @visible-change="emit('visible-change', $event)">
    <slot />
    <template #dropdown>
      <el-dropdown-menu class="character-add-menu">
        <template v-for="group in groups" :key="group.value">
          <li class="material-menu-heading el-select-group__title" role="presentation">
            <UiEmoji :emoji="group.emoji" /><span>{{ group.label }}</span>
            <div class="material-menu-scopes">
              <el-checkbox :model-value="scopes[group.value] === 'nearby'" size="small" :aria-label="`${group.label}邻集`"
                @update:model-value="scopes[group.value] = $event ? 'nearby' : 'unit'" @click.stop>邻集</el-checkbox>
              <el-checkbox :model-value="scopes[group.value] === 'drama'" size="small" :aria-label="`${group.label}全剧角色`" title="包含尚未引用的角色，已添加的角色除外"
                @update:model-value="scopes[group.value] = $event ? 'drama' : 'unit'" @click.stop>全剧角色</el-checkbox>
            </div>
          </li>
          <el-dropdown-item v-for="item in group.items" :key="item.id" :command="item.name">
            <CanvasHover :item="previewName ? image(previewName(item) || item.name) : undefined"><span class="canvas-option character-add-name" :title="item.name">{{ item.name }}</span></CanvasHover>
          </el-dropdown-item>
        </template>
        <el-dropdown-item v-if="!assets.length" class="character-add-empty" disabled>暂无可添加的角色</el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue'
import { characterAvailableInUnit } from '../characterScopes'
import { characterTypeEmoji } from '../sharedCharacters'
import CanvasHover from './CanvasHover.vue'
import { image } from '../canvas'
import UiEmoji from './UiEmoji.vue'
import type { CharacterAsset, CharacterUnit } from '../types'

const props = defineProps<{ assets: CharacterAsset[]; previewName?: (asset: CharacterAsset) => string | null; unit: CharacterUnit; boundaryUnits: CharacterUnit[]; nearbyEpisodeIds: string[]; disabled?: boolean }>()
const emit = defineEmits<{ select: [name: string]; 'visible-change': [visible: boolean] }>()
const types = [
  { value: 'main', label: '主角' },
  { value: 'ordinary', label: '配角' },
  { value: 'ensemble', label: '群像' },
] as const
const scopes = reactive<Record<typeof types[number]['value'], 'unit' | 'nearby' | 'drama'>>({ main: 'unit', ordinary: 'unit', ensemble: 'unit' })
const groups = computed(() => types.flatMap(group => {
  const candidates = props.assets.filter(asset => (asset.isMain ? 'main' : asset.isEnsemble ? 'ensemble' : 'ordinary') === group.value)
  if (!candidates.length) return []
  const scope = scopes[group.value]
  const items = candidates.filter(asset => {
    if (scope === 'drama' || characterAvailableInUnit(asset, props.unit.episodeId, props.unit.unitNumber)) return true
    return scope === 'nearby'
      ? asset.availableUnits?.some(unit => props.nearbyEpisodeIds.includes(unit.episodeId))
      : props.boundaryUnits.some(unit => characterAvailableInUnit(asset, unit.episodeId, unit.unitNumber))
  })
  return [{ ...group, emoji: characterTypeEmoji(candidates[0]), items }]
}))
</script>
