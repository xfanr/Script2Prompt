<template>
  <img class="ui-emoji" :src="uiEmojiSources[emoji]" :alt="label ?? ''" draggable="false" />
</template>

<script setup lang="ts">
import { uiEmojiSources, type UiEmojiName } from '../uiEmoji'

defineProps<{ emoji: UiEmojiName; label?: string }>()
</script>
