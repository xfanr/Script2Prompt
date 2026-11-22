<template>
  <button type="button" class="material-confirm-button" :class="{ 'is-confirmed': confirmed }"
    :aria-pressed="confirmed" :aria-label="`${confirmed ? '取消确认' : '确认素材'}${name}`"
    :title="`音色 · ${name} · ${confirmed ? '取消确认' : '确认素材'}`"
    @click="emit('toggle')" @dblclick.stop="emit('copy')">
    <el-icon><component :is="confirmed ? VoiceMessageFilled : VoiceMessageIcon" /></el-icon>
  </button>
</template>

<script setup lang="ts">
import { VoiceMessageFilled, VoiceMessageIcon } from '../icons'
defineProps<{ name: string; confirmed: boolean }>()
const emit = defineEmits<{ toggle: []; copy: [] }>()
</script>
