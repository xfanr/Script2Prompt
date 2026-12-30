<template>
  <button type="button" class="brand-home" :title="backLabel" :aria-label="backLabel" @click="emit('back')">
    <img :src="brandIconUrl" alt="" width="32" height="32" draggable="false" />
  </button>
  <nav class="stage-page-title" aria-label="剧集导航">
    <slot :title="title">
      <span class="preparation-project-title" :title="project.title">{{ title }}</span>
    </slot>
    <el-divider direction="vertical" />
    <el-button :icon="DataLine" text aria-label="项目数据" @click="emit('data', project.id)">数据</el-button>
    <el-button :icon="ProjectCardSettingIcon" text aria-label="项目设置" @click="emit('settings', project)">设置</el-button>
  </nav>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import brandIconUrl from '../assets/brand.png'
import { DataLine, ProjectCardSettingIcon } from '../icons'
import type { EpisodeGroup } from '../types'

const props = withDefaults(defineProps<{ project: EpisodeGroup; backLabel?: string }>(), { backLabel: '返回主页' })
const emit = defineEmits<{ back: []; data: [id: string]; settings: [project: EpisodeGroup] }>()
const title = computed(() => {
  const chars = Array.from(props.project.title)
  return chars.length > 6 ? chars.slice(0, 6).join('') + '…' : props.project.title
})
</script>
