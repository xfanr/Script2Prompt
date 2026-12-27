<template>
  <el-dropdown :persistent="false" trigger="click" placement="bottom-start" :max-height="320" @command="scope = $event">
    <el-button text class="material-library-filter material-episode-filter" :aria-label="`筛选分集：${selected?.title ?? rangeLabel}`">
      <span class="material-episode-filter-label">{{ number ? String(number).padStart(2, '0') : selected?.title ?? rangeLabel }}</span>
      <el-icon><ArrowDown /></el-icon>
    </el-button>
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item command="" :aria-current="!scope">全集</el-dropdown-item>
        <el-dropdown-item command="nearby" :aria-current="scope === 'nearby'">邻集</el-dropdown-item>
        <el-dropdown-item v-for="episode in episodes" :key="episode.id" :command="episode.id"
          :aria-current="scope === episode.id">{{ episode.title }}</el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ArrowDown } from '../icons'
import { episodeNumber } from '../episodeContacts'
import type { Episode } from '../types'

const props = defineProps<{ episodes: Episode[] }>()
const scope = defineModel<string>({ required: true })
const selected = computed(() => props.episodes.find(ep => ep.id === scope.value))
const number = computed(() => episodeNumber(selected.value?.title ?? ''))
const rangeLabel = computed(() => scope.value === 'nearby' ? '邻集' : '全集')
</script>
