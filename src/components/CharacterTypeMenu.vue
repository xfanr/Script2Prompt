<template>
  <UiEmoji v-if="!hideEmoji" class="material-card-type" :emoji="characterTypeEmoji(character)" />
  <el-dropdown :persistent="false" trigger="click" class="character-type-menu" @command="changeType">
    <button type="button" class="material-card-description character-type-trigger" :aria-label="`切换${character.name}角色类型`" aria-haspopup="menu" @click.stop>
      {{ character.isMain ? '主角' : character.isEnsemble ? '群像' : '配角' }}
    </button>
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item class="single-choice-option" command="main" :disabled="character.isMain">主角</el-dropdown-item>
        <el-dropdown-item class="single-choice-option" command="ordinary" :disabled="!character.isMain && !character.isEnsemble">配角</el-dropdown-item>
        <el-dropdown-item class="single-choice-option" command="ensemble" :disabled="character.isEnsemble">群像</el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup lang="ts">
import { DEFAULT_ENSEMBLE_APPEARANCE_TEMPLATE, DEFAULT_OUTFIT_NAME } from '../defaults'
import { characterTypeEmoji } from '../sharedCharacters'
import UiEmoji from './UiEmoji.vue'
import type { CharacterAsset } from '../types'

const props = defineProps<{ character: CharacterAsset; hideEmoji?: boolean }>()
function changeType(type: 'main' | 'ordinary' | 'ensemble') {
  props.character.isMain = type === 'main'
  props.character.isEnsemble = type === 'ensemble'
  if (type === 'main' && !props.character.outfits.length && !props.character.note.trim()) props.character.note = DEFAULT_OUTFIT_NAME
  if (type === 'ensemble') {
    if (props.character.outfits.length > 1) {
      for (const outfit of props.character.outfits) {
        if (!outfit.appearanceDescription.trim()) outfit.appearanceDescription = DEFAULT_ENSEMBLE_APPEARANCE_TEMPLATE
      }
    } else if (!props.character.appearanceDescription.trim()) {
      props.character.appearanceDescription = DEFAULT_ENSEMBLE_APPEARANCE_TEMPLATE
    }
  }
}
</script>
