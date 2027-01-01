<template>
  <el-dropdown :persistent="false" trigger="click" placement="bottom-start" :max-height="320" @command="scope = $event === '全部' ? '' : $event">
    <el-button text class="material-library-filter material-episode-filter" :aria-label="`筛选分集：${selected?.title ?? rangeLabel}`">
      <span class="material-episode-filter-label">{{ selected?.title ?? rangeLabel }}</span>
      <el-icon><ArrowDown /></el-icon>
    </el-button>
    <template #dropdown>
      <EpisodeRangeMenu :episodes="episodes" :scope="scope || '全部'" />
    </template>
  </el-dropdown>
</template>

<script setup lang="ts">
import EpisodeRangeMenu from './EpisodeRangeMenu.vue'
import { computed } from 'vue'
import { ArrowDown } from '../icons'
import type { Episode } from '../types'

const props = defineProps<{ episodes: Episode[] }>()
const scope = defineModel<string>({ required: true })
const selected = computed(() => props.episodes.find(ep => ep.id === scope.value))
const rangeLabel = computed(() => scope.value || '全集')
</script>
