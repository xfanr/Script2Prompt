<template>
  <article class="material-card material-library-card" :class="{ 'is-unrecognized': !used, 'has-occurrences': shotNumbers }" :aria-label="label">
    <header class="material-library-card-header">
      <div class="material-card-name-area">
        <UiEmoji class="material-card-type" :emoji="emoji ?? (kind === 'scene' ? '🧭' : '📌')" />
        <span class="material-card-name" :title="name">{{ name }}</span>
      </div>
      <div v-if="$slots.actions" class="material-management-actions material-card-actions"><slot name="actions" /></div>
    </header>
    <div class="material-card-meta">
      <template v-if="!used">
        <span class="material-card-description material-card-occurrences">未引用</span>
        <el-icon class="material-card-warning" aria-hidden="true"><WarningFilled /></el-icon>
      </template>
      <span v-else-if="shotNumbers?.length === 1" class="material-card-description material-card-occurrences" :title="shotNumbers[0]">{{ shotNumbers[0] }}</span>
      <el-tooltip v-else-if="shotNumbers" :content="shotOccurrenceTooltip"
        placement="top" popper-class="material-card-occurrence-tooltip">
        <span class="material-card-description material-card-occurrences" tabindex="0">引用{{ shotNumbers.length }}次</span>
      </el-tooltip>
      <slot v-else name="description"><span v-if="description" class="material-card-description">{{ description }}</span></slot>
      <template v-for="reference in audioReferences" :key="reference.name">
        <MaterialReferenceIcon v-if="reference.confirmable" :name="reference.name"
          :confirmed="confirmed.includes(reference.name)" @toggle="emit('toggle', reference.name)" @copy="emit('copy', reference.name)" />
        <el-icon v-else class="material-card-audio-icon" :title="referenceTitle(reference.name)" aria-label="音色" @dblclick="emit('copy', reference.name)"><VoiceMessageIcon /></el-icon>
      </template>
    </div>
    <div v-if="referencePages.length" class="material-card-reference-area">
      <div ref="referenceTrack" class="material-card-references" :class="{ 'is-scrollable': referencePages.length > 1 }"
        role="group" :aria-label="`${name}引用名称`" :tabindex="referencePages.length > 1 ? 0 : undefined" @scroll="syncReferencePage">
        <div v-for="(page, index) in referencePages" :key="index" class="material-reference-page">
          <el-check-tag v-for="reference in page" :key="reference.name" class="material-reference-block"
            type="success" :checked="reference.checked" :disabled="!reference.confirmable"
            role="button" :tabindex="reference.confirmable ? 0 : undefined"
            :aria-pressed="reference.confirmable ? reference.checked : undefined" :aria-disabled="!reference.confirmable"
            :aria-label="reference.confirmable ? `${reference.checked ? '取消确认' : '确认素材'}${reference.name}` : reference.label"
            :title="referenceTitle(reference.name)" @change="emit('toggle', reference.name)"
            @keydown.enter.space.prevent="reference.confirmable && emit('toggle', reference.name)"
            @dblclick="emit('copy', reference.name)">{{ reference.label }}</el-check-tag>
        </div>
      </div>
      <div v-if="referencePages.length > 1" class="material-reference-pagination" role="group" aria-label="配置分页">
        <button v-for="(_, index) in referencePages" :key="index" type="button" :aria-label="`配置第 ${index + 1} 页`"
          :aria-current="currentReferencePage === index ? 'page' : undefined"
          @click="referenceTrack?.scrollTo({ left: index * referenceTrack.clientWidth })" />
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import MaterialReferenceIcon from './MaterialReferenceIcon.vue'
import UiEmoji from './UiEmoji.vue'
import { VoiceMessageIcon, WarningFilled } from '../icons'
import type { UiEmojiName } from '../uiEmoji'

const props = defineProps<{
  name: string
  label: string
  kind: 'scene' | 'character' | 'custom'
  emoji?: UiEmojiName
  description?: string
  shotNumbers?: string[]
  used: boolean
  references: { name: string; label: string; kind: 'audio' | 'image'; confirmable: boolean }[]
  confirmed: string[]
  referenceTitle: (name: string) => string
}>()
const audioReferences = computed(() => props.references.filter(reference => reference.kind === 'audio'))
const shotOccurrenceTooltip = computed(() => {
  const shotsByUnit = new Map<string, string[]>()
  for (const number of props.shotNumbers ?? []) {
    const unit = number.slice(0, number.lastIndexOf('-'))
    const shots = shotsByUnit.get(unit) ?? []
    shots.push(number)
    shotsByUnit.set(unit, shots)
  }
  return [...shotsByUnit.values()].map(shots => shots.join('、')).join('\n')
})
const referenceTrack = ref<HTMLElement>()
const currentReferencePage = ref(0)
const referencePages = computed(() => {
  const images = props.references.filter(reference => reference.kind === 'image')
    .map(reference => ({ ...reference, checked: reference.confirmable && props.confirmed.includes(reference.name) }))
  const pages: Array<typeof images> = []
  for (let index = 0; index < images.length; index += 3) pages.push(images.slice(index, index + 3))
  return pages
})
const emit = defineEmits<{ toggle: [name: string]; copy: [name: string] }>()

function syncReferencePage(event: Event) {
  const track = event.currentTarget as HTMLElement
  currentReferencePage.value = Math.round(track.scrollLeft / track.clientWidth)
}
</script>
