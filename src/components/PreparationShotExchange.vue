<template>
  <el-dialog v-model="visible" title="应用文件" width="720px" align-center
    append-to-body class="app-modal" @closed="emit('close')">
    <el-empty v-if="!episodes.length" description="没有可用的分镜正文" />
    <template v-else>
      <input ref="picker" type="file" accept=".json" multiple hidden @change="pickFiles" />
      <button type="button" class="exchange-drop" @click="picker?.click()" @dragover.prevent @drop.prevent="addFiles($event.dataTransfer!.files)">
        <el-icon :size="24"><Upload /></el-icon>
        <span><strong>选择 JSON 文件</strong> 或拖到这里</span>
        <span class="muted">支持多个文件，也可直接粘贴 JSON</span>
      </button>
      <div v-if="sources.length" class="exchange-row">
        <strong>已添加 {{ sources.length }} 份</strong>
        <el-button link type="danger" @click="sources.splice(0)">清空</el-button>
      </div>
      <div class="exchange-files" aria-live="polite">
        <div v-for="(source, index) in sources" :key="index" class="exchange-row">
          <span class="file-name selectable-text" :title="source.name">{{ source.name }}</span>
          <span v-if="source.error || result.errors[index]" class="file-error selectable-text">{{ source.error || result.errors[index] }}</span>
          <span v-else class="muted">{{ source.entries.length }} 条分镜</span>
          <el-button text circle :icon="CloseIcon" :aria-label="'移除' + source.name" @click="sources.splice(index, 1)" />
        </div>
      </div>
      <p class="muted exchange-note">按分镜号更新第一版，其他版本保留。未匹配的分镜按「应用原文」处理。</p>
    </template>
    <template #footer v-if="episodes.length">
      <span class="exchange-summary" aria-live="polite">
        <template v-if="reading">正在读取文件…</template>
        <template v-else-if="result.invalid">请移除或修正有误的内容</template>
        <template v-else>已匹配 {{ result.documents.size }} 条分镜 · {{ result.count }} 个镜头 · 未匹配 {{ originals.size - result.documents.size }} 条使用原文</template>
      </span>
      <el-tooltip :content="`${neighbors.length} 集，${neighborShots.length} 条分镜`" placement="top">
        <el-button :disabled="!neighborShots.length" :class="{ 'action-success': feedback }" aria-label="复制分镜"
          @click="copyWithFeedback(exportShotText(neighborShots), 'shots')"><span class="copy-label">{{ feedback ? '已复制' : '复制分镜' }}</span></el-button>
      </el-tooltip>
      <el-button type="primary" :loading="saving" :disabled="!!reading || result.invalid || !result.documents.size" @click="emit('apply', result.documents)">确认</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { useActionFeedback } from '../useActionFeedback'
import { computed, onBeforeUnmount, ref, shallowReactive } from 'vue'
import { CloseIcon, Upload } from '../icons'
import { continuousRange } from '../shotNumber'
import { batchEpisodes, exportShotText, readShotBatch } from '../shotBatch'
import type { ShotDocument } from '../shotDocument'
import type { PreparedEpisode } from '../types'

const props = defineProps<{ episodes: PreparedEpisode[]; currentNumber: number; saving: boolean }>()
const emit = defineEmits<{ close: []; apply: [documents: ReadonlyMap<string, ShotDocument>] }>()
const visible = ref(true)
const episodes = batchEpisodes(props.episodes)
const { first, last } = continuousRange(episodes.map(ep => ep.number), props.currentNumber)
const neighbors = episodes.filter(ep => ep.number >= first && ep.number <= last)
const neighborShots = neighbors.flatMap(ep => ep.shots)

const { feedback, copyWithFeedback } = useActionFeedback()

const originals = new Map(episodes.flatMap(ep => ep.shots).map(shot => [shot.key, shot]))
const picker = ref<HTMLInputElement>()
const reading = ref(false)
const sources = shallowReactive<{ name: string; entries: ReturnType<typeof readShotBatch>; error?: string }[]>([])
let pasted = 0

function addSource(name: string, text: string) {
  try { sources.push({ name, entries: readShotBatch(text, originals) }) }
  catch (error) { sources.push({ name, entries: [], error: (error as Error).message }) }
}

function paste(event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text/plain')
  if (!text || !visible.value) return
  event.preventDefault()
  addSource('粘贴内容 ' + ++pasted, text)
}
document.addEventListener('paste', paste)
onBeforeUnmount(() => document.removeEventListener('paste', paste))

function pickFiles() {
  addFiles(picker.value!.files!)
  picker.value!.value = ''
}

async function addFiles(files: FileList) {
  reading.value = true
  for (const file of Array.from(files)) {
    if (!/\.json$/i.test(file.name)) sources.push({ name: file.name, entries: [], error: '请选择 .json 文件' })
    else {
      const text = await file.text().catch(() => null)
      if (text === null) sources.push({ name: file.name, entries: [], error: '文件读取失败' })
      else addSource(file.name, text)
    }
  }
  reading.value = false
}

const result = computed(() => {
  const documents = new Map<string, ShotDocument>()
  const errors: string[] = []
  let count = 0
  sources.forEach((source, index) => {
    for (const entry of source.entries) {
      if (documents.has(entry.id)) {
        errors[index] = `分镜号 ${entry.key} 与前面的内容重复`
        break
      }
      documents.set(entry.id, entry.content)
      count += entry.content.length
    }
  })
  return { documents, count, errors, invalid: errors.length > 0 || sources.some(item => item.error) }
})
</script>

<style scoped>
.copy-label { min-width: 4em; }
.exchange-row, .exchange-summary { display: flex; align-items: center; gap: 12px; }
.exchange-summary, .exchange-row strong, .file-name { margin-right: auto; }
.muted, .exchange-summary { color: var(--el-text-color-secondary); font-size: var(--el-font-size-small); }
.exchange-drop {
  display: grid;
  justify-items: center;
  gap: 8px;
  width: 100%;
  margin-bottom: 16px;
  padding: 24px;
  border: 1px dashed var(--el-border-color);
  border-radius: var(--el-border-radius-base);
  background: var(--el-fill-color-lighter);
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.exchange-drop:hover { border-color: var(--el-color-primary); }
.exchange-drop strong, .exchange-drop .el-icon { color: var(--el-color-primary); }
.exchange-files { max-height: 240px; overflow-y: auto; }
.exchange-note { margin-top: 12px; }
.exchange-files .exchange-row { padding-block: 6px; border-bottom: 1px solid var(--el-border-color-lighter); }
.file-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-error { max-width: 70%; overflow-wrap: anywhere; color: var(--el-color-danger); }
</style>
