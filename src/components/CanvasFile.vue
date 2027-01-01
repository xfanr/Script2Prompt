<template>
  <div class="canvas-file" role="group" :aria-label="label" :class="{ 'is-image': item.type === 'image', 'is-live': live }">
    <el-button v-if="!source" class="media-empty" :icon="AddIcon" @click="choose">添加{{ label }}</el-button>
    <CanvasPicture v-else-if="item.type === 'image'" :url="url" :loading="loading" :label="label"
      @preview="view = true" @replace="choose" @remove="change(null)" />
    <div v-else class="media-field">
      <audio ref="player" :src="url || undefined" preload="metadata" @error="url && notify.error('音频加载失败，请重新关联音频文件')" @loadedmetadata="duration = player!.duration"
        @timeupdate="position = player!.currentTime" @play="playing = true" @pause="playing = false" />
      <el-button circle type="primary" :loading="loading" :disabled="!url || !duration" :icon="playing ? PauseIcon : PlayIcon"
        :title="playing ? '暂停' : '播放'" @click="toggle" />
      <div class="media-track">
        <div class="media-source">
          <el-icon :title="local ? '本地' : '即梦'"><component :is="local ? LocalFileIcon : JimengIcon" /></el-icon>
          <el-text truncated :title="source">{{ source }}</el-text>
        </div>
        <el-slider size="small" :model-value="position" :max="duration || 1" :step="0.01" :disabled="!duration"
          aria-label="播放进度" :show-tooltip="false" @input="value => player!.currentTime = Number(value)" />
        <el-text size="small" type="info">{{ time(position) }} / {{ time(duration) }}</el-text>
      </div>
      <div class="media-actions">
        <el-button circle size="small" :icon="ReplaceFileIcon" :title="'更换'+label" @click="choose" />
        <el-button circle size="small" :icon="CloseIcon" :title="'移除'+label" @click="change(null)" />
      </div>
    </div>
    <el-image-viewer v-if="view" teleported hide-on-click-modal :url-list="[url]" @close="view = false" />
  </div>
</template>

<script setup lang="ts">
import { notify } from '../notification'
import CanvasPicture from './CanvasPicture.vue'
import { computed, ref, watch } from 'vue'
import { useCanvas, report, type FileChoice, type Material } from '../canvas'
import { AddIcon, CloseIcon, LocalFileIcon, JimengIcon, PauseIcon, PlayIcon, ReplaceFileIcon } from '../icons'

const props = defineProps<{ label: string; item: Material; live?: boolean }>()
const choice = defineModel<FileChoice>()
const { picker, applyFile, previewSource, preview, nodes, connected } = useCanvas()
const player = ref<HTMLAudioElement>()
const playing = ref(false), view = ref(false), loading = ref(false)
const duration = ref(0), position = ref(0)
const url = ref('')
const media = computed(() => choice.value === undefined ? previewSource(props.item) : choice.value)
const local = computed(() => media.value && 'id' in media.value)
const source = computed(() => {
  const value = media.value
  if (!value) return ''
  if ('id' in value) return value.name
  return nodes.value.find(n => n.nodeId === value.nodeId)?.title || props.item.name
})

watch([media, connected], async (_, __, onCleanup) => {
  let active = true
  onCleanup(() => { active = false })
  player.value?.pause()
  playing.value = false
  position.value = duration.value = 0
  url.value = ''
  if (!source.value) return
  loading.value = true
  try {
    const result = await preview(props.item, choice.value)
    if (active) url.value = result
  } catch (e) { report(e) }
  finally { if (active) loading.value = false }
}, { immediate: true })

function change(value: FileChoice) {
  if (props.live) applyFile(props.item, value)
  else choice.value = value
}
function choose() {
  player.value?.pause()
  picker.value = props.live ? props.item : { ...props.item, onPick: change }
}
function toggle() {
  if (playing.value) player.value!.pause()
  else player.value!.play().catch(report)
}
function time(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)].map(n => String(n).padStart(2, '0')).join(':')
}
</script>

<style scoped>
.canvas-file { width: 100%; min-width: 0; margin-bottom: 8px; }
.canvas-file.is-image { margin: 0 0 16px; }
.canvas-file.is-live { margin-bottom: 0; }
.media-empty, .media-field {
  width: 100%;
  height: 76px;
  border-radius: var(--el-border-radius-base);
}
.media-empty { border-style: dashed; }
.is-image .media-empty { aspect-ratio: 16 / 9; height: auto; }
.media-field {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 14px;
  background: var(--el-fill-color-light);
  padding: 10px 14px;
  line-height: 1.3;
}
.media-track { display: grid;  flex: 1; min-width: 0; }
.media-track .el-slider { width: calc(100% - 10px); margin-inline: 5px; --el-slider-button-size: 10px; --el-slider-height: 4px; height: 20px; }
.media-actions { display: flex; gap: 6px; }
.media-actions .el-button { margin: 0; }
</style>
