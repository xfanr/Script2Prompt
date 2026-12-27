<template>
  <section class="translation-pane">
    <header class="pair">
      <h2>原文对比</h2>
      <div>
        <h2>译文</h2>
        <el-link type="primary" underline="never" :disabled="!rows.length" @click="readClipboard">批量识别</el-link>
      </div>
    </header>
    <div ref="list" class="english-list" @scroll="syncDirectory">
      <section v-for="{ unit, title, lines } in sections" :key="unit.id" :data-unit="unit.id"
        @focusin="emit('track', unit.id)">
        <h3>{{ title }}</h3>
        <div v-for="{ line, source, index } in lines" :key="line.id" class="pair">
          <label class="english-source dialogue-line selectable-text" :for="'english-' + line.id" :data-line="index + 1">{{ source }}</label>
          <div class="dialogue-line" :data-line="index + 1" :class="{ missing: !translations[line.id]?.trim() }">
            <el-input :model-value="translations[line.id]" :id="'english-' + line.id" type="textarea" resize="none"
              :autosize="{ minRows: 1 }" :aria-label="'译文 ' + (index + 1)" @update:model-value="record(index); translations[line.id] = $event" @blur="editing = undefined"
              @keydown="editLine($event as KeyboardEvent, index)" @paste="paste($event, index)" />
            <small v-if="translations[line.id]?.trim()">{{ (englishTiming(translations[line.id]).tenths / 10).toFixed(1) }} 秒</small>
          </div>
        </div>
        <div v-for="(_, i) in unit.extraTranslations" :key="i" class="pair extra">
          <span>超出原文行数，请检查上方对齐</span>
          <div class="dialogue-line" :data-line="rows.length + i + 1">
            <el-input :model-value="unit.extraTranslations![i]" :id="'extra-' + unit.id + '-' + i" type="textarea" resize="none"
              autosize :aria-label="'多出的译文 ' + (i + 1)" @update:model-value="record(rows.length + i); unit.extraTranslations![i] = $event" @blur="editing = undefined"
              @keydown="editLine($event as KeyboardEvent, rows.length + i)" />
          </div>
        </div>
      </section>
      <el-empty v-if="!sections.length" :description="'当前范围没有台词'" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { sceneAssetKey } from '../defaults'
import { englishTiming } from '../englishTiming'
import { notify } from '../notification'
import { continuousRange } from '../shotNumber'
import { shotText } from '../shotDocument'
import { resolveTimingSegments } from '../timing'
import type { PreparedEpisode, PreparedUnit, ScriptPreparation } from '../types'

const props = defineProps<{ batch: ScriptPreparation; episode: PreparedEpisode; unit: PreparedUnit; translations: Record<string, string> }>()
const emit = defineEmits<{ track: [id: string] }>()
const episodes = computed(() => props.batch.episodes.filter(ep => ep.action !== 'skip').sort((a, b) => a.number - b.number))
const range = computed(() => continuousRange(episodes.value.map(ep => ep.number), props.episode.number))
const first = computed(() => range.value.first)
const last = computed(() => range.value.last)
const sections = computed(() => {
  const names = props.batch.characters.map(asset => asset.name)
  let index = 0
  return episodes.value.filter(ep => ep.number >= first.value && ep.number <= last.value).flatMap(ep =>
    ep.units.filter(unit => unit.dialogueLinks?.length || unit.extraTranslations?.length).map(unit => {
      const scene = unit.scenes.find(scene => sceneAssetKey(scene) === unit.defaultSceneKey)
      const title = [ep.number + '-' + unit.unitNumber, scene?.name].join(' ')
      const cues = unit.shots.flatMap(shot => resolveTimingSegments(shotText(shot), names).filter(s => s.kind === 'dialogue'))
      const lines = (unit.dialogueLinks ?? []).map((line, i) => ({
        unit, line, index: index++, source: ((cues[i].dialoguePrefix ?? '') + cues[i].sourceText).trim().replace(/\r?\n/g, ' '),
      }))
      return { unit, title, lines }
    }))
})
const rows = computed(() => sections.value.flatMap(section => section.lines))
const past: string[][] = []
const future: string[][] = []
let editing: number | undefined

function snapshot() {
  return rows.value.map(({ line }) => props.translations[line.id] ?? '')
    .concat(sections.value.flatMap(({ unit }) => unit.extraTranslations ?? []))
}

function record(index?: number) {
  if (index !== undefined && editing === index) return
  editing = index
  past.push(snapshot())
  future.length = 0
}

function applyLines(values: string[]) {
  rows.value.forEach(({ line }, i) => { props.translations[line.id] = values[i] ?? '' })
  const end = rows.value.at(-1)?.unit ?? sections.value.at(-1)!.unit
  for (const { unit } of sections.value) {
    if (unit === end) unit.extraTranslations = values.slice(rows.value.length)
    else if (unit.extraTranslations?.length) delete unit.extraTranslations
  }
}

async function focusLine(index: number, offset: number) {
  await nextTick()
  const fields = list.value!.querySelectorAll('textarea')
  const field = fields[Math.min(index, fields.length - 1)]
  field.focus()
  field.setSelectionRange(offset, offset)
}

function editLine(event: KeyboardEvent, index: number) {
  if (event.isComposing) return
  const field = event.target as HTMLTextAreaElement
  const { key, shiftKey } = event
  const { selectionStart: start, selectionEnd: end, value } = field
  if (event.ctrlKey || event.metaKey) {
    const shortcut = key.toLowerCase()
    if (shortcut !== 'z' && shortcut !== 'y') return
    event.preventDefault()
    const redo = shortcut === 'y' || shiftKey
    const previous = (redo ? future : past).pop()
    if (!previous) return
    editing = undefined
    const destination = redo ? past : future
    destination.push(snapshot())
    applyLines(previous)
    focusLine(index, start)
    return
  }

  const split = key === 'Enter' && !shiftKey
  const back = key === 'Backspace' && start === 0
  const forward = key === 'Delete' && end === value.length
  if (!split && (start !== end || (!back && !forward))) return
  const values = snapshot()
  let offset = 0
  if (split) {
    values.splice(index, 1, value.slice(0, start), value.slice(end))
    index++
    // Only consume a pre-existing empty slot, never the newly inserted last line.
    if (index < values.length - 1 && !values.at(-1)) values.pop()
  } else if (!value) {
    values.splice(index, 1)
  } else {
    if (back) index--
    if (index < 0 || index + 1 >= values.length) return
    offset = values[index].length
    values.splice(index, 2, values[index] + values[index + 1])
  }
  event.preventDefault()
  record()
  applyLines(values)
  focusLine(index, offset)
}

const list = ref<HTMLElement>()

function locate(id: string, behavior: ScrollBehavior = 'smooth') {
  const pane = list.value!
  const section = pane.querySelector<HTMLElement>('[data-unit="' + CSS.escape(id) + '"]')
  if (!section) return false
  pane.scrollTo({ top: section.offsetTop, behavior })
  return true
}

function syncDirectory() {
  const pane = list.value!
  const units = pane.children
  const top = pane.scrollTop + 1
  let low = 0
  let high = units.length - 1
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if ((units[mid] as HTMLElement).offsetTop <= top) low = mid
    else high = mid - 1
  }
  const id = (units[low] as HTMLElement)?.dataset.unit
  if (id) emit('track', id)
}

defineExpose({ locate })
onMounted(() => locate(props.unit.id, 'instant'))
watch([first, last], () => {
  past.length = future.length = 0
  editing = undefined
  locate(props.unit.id, 'instant')
}, { flush: 'post' })

async function readClipboard() {
  const text = await navigator.clipboard?.readText().catch(() => '')
  if (!text) return notify.warning('未从剪贴板读取到译文，请在首行粘贴')
  fill(text, 0, true)
}

function paste(event: ClipboardEvent, index: number) {
  const text = event.clipboardData?.getData('text/plain')
  if (!text || !/[\r\n]/.test(text)) return
  event.preventDefault()
  fill(text, index, false)
}

function fill(text: string, index: number, whole: boolean) {
  const values = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')
  const targets = rows.value.slice(index)
  record()
  if (whole || values.length >= targets.length) {
    applyLines(past[past.length - 1].slice(0, index).concat(values))
  } else {
    values.forEach((text, i) => { props.translations[targets[i].line.id] = text })
  }
  const blanks = targets.filter(({ line }) => !props.translations[line.id]?.trim()).length
  if (values.length > targets.length) notify.warning('多出 ' + (values.length - targets.length) + ' 行译文，已保留在末尾')
  else if (blanks) notify.warning('还有 ' + blanks + ' 行译文未填写')
  else notify.success('已识别 ' + values.length + ' 行译文')
  if (whole) {
    emit('track', targets[0].unit.id)
    nextTick(() => document.getElementById('english-' + targets[0].line.id)?.focus())
  }
}

</script>

<style scoped>
.translation-pane { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 16px; }
.pair { display: grid; grid-template-columns: minmax(0, 9fr) minmax(0, 11fr); gap: 16px; }
header { margin-bottom: 12px; }
header > div, .english-list .pair > div { display: flex; align-items: baseline; gap: 12px; }
h2 { margin: 0; font-size: var(--el-font-size-medium); }
small { color: var(--el-text-color-secondary); white-space: nowrap; font-variant-numeric: tabular-nums; }
.english-list {
  flex: 1;
  min-height: 0;
  overflow: auto;
  position: relative;
  scroll-padding-top: 34px;
  background: linear-gradient(to right, var(--el-bg-color) 45%, var(--el-fill-color-light) 45%);
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-base);
  font-size: 15px;
  line-height: 26px;
}
.english-list > section:last-child { min-height: 100%; }
h3 {
  position: sticky;
  top: 0;
  z-index: 1;
  margin: 0;
  padding: 4px 12px;
  font-size: var(--el-font-size-base);
  color: var(--el-text-color-regular);
  background: var(--el-fill-color);
  box-shadow: inset 0 -1px var(--el-border-color-light);
}
.english-source { cursor: text; overflow-wrap: anywhere; white-space: pre-wrap; }
.english-list .pair > div { align-items: flex-start; }
.english-list :deep(textarea.el-textarea__inner) {
  padding: 0;
  line-height: 26px;
  font-size: 15px;
  color: inherit;
  background: transparent;
  box-shadow: none;
}
.english-list .pair:focus-within { background: var(--el-color-primary-light-9); }
.missing::before, .extra .dialogue-line::before { color: var(--el-color-danger); }
.english-list .extra { background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
.extra > span { padding-left: 32px; }
</style>
