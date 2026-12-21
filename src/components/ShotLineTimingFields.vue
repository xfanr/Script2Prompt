<template>
  <div ref="menuHost" class="shot-line-timing-panel"
    @focusout="closeOtherToneMenu($event.relatedTarget)" @pointerdown="closeOtherToneMenu($event.target)">
    <section class="shot-camera-settings" :aria-labelledby="`${cameraMenuId}-title`">
      <h3 :id="`${cameraMenuId}-title`" class="shot-timing-title">镜头设置</h3>
      <div class="shot-timing-row shot-timing-secondary">
        <span>镜头预设</span>
        <el-popover :visible="cameraMenuVisible" role="dialog" placement="right-start" :reference-el="menuAnchor"
          :width="420" :popper-style="{ maxWidth: 'calc(100vw - 24px)' }" :offset="8" :append-to="menuHost"
          :popper-options="presetEditor ? { strategy: 'fixed' } : undefined" :show-arrow="false">
          <template #reference>
            <el-button size="small" class="shot-timing-select" :class="{ 'is-placeholder': !cameraPrefix }"
              role="combobox" aria-label="镜头预设" :title="cameraPrefix || undefined"
              @click="cameraMenuVisible = !cameraMenuVisible">
              <span class="shot-timing-select-value">{{ cameraPrefix || '请选择' }}</span>
              <el-icon class="shot-timing-suffix"><ArrowDown /></el-icon>
            </el-button>
          </template>
          <div v-if="cameraCharacters.length" class="shot-camera-characters" role="group" aria-label="插入分镜角色">
            <h4>角色</h4>
            <el-button v-for="name in cameraCharacters" :key="name" size="small" text :title="name"
              @mousedown.prevent @click="insertCameraCharacter(name)">{{ name }}</el-button>
          </div>
          <div class="shot-camera-menu" role="group" aria-label="镜头预设">
            <section v-for="group in SHOT_CAMERA_GROUPS" :key="group.key" role="group" :aria-label="group.label">
              <h4>{{ group.label }}</h4>
              <el-input v-model="cameraDraft[group.key]" size="small" clearable placeholder="自定义输入" :aria-label="`自定义${group.label}`"
                @change="value => setCameraField(group.key, value)" @keydown.enter.stop.prevent="commitInput" />
              <el-button v-for="option in group.options" :key="option" size="small" text
                :type="cameraDraft[group.key] === option ? 'primary' : 'default'"
                :aria-pressed="cameraDraft[group.key] === option"
                @click="setCameraField(group.key, option)">{{ option }}</el-button>
            </section>
          </div>
        </el-popover>
      </div>
      <div class="shot-timing-row shot-timing-secondary">
        <label :for="`${cameraMenuId}-description`">镜头说明</label>
        <el-input :id="`${cameraMenuId}-description`" v-model="cameraDraft.text" type="textarea" :rows="2" resize="none" clearable
          size="small" class="shot-camera-description" @change="value => setCameraField('text', value)" />
      </div>
      <div class="shot-camera-shortcuts" role="group" aria-label="镜头快捷组合">
        <el-button size="small" text bg :icon="Delete" :disabled="!row.camera && !cameraDraft.text"
          @click="emit('camera-change')">清空</el-button>
        <el-button v-for="preset in cameraPresets" :key="preset.id" size="small" text bg
          @click="emit('camera-change', Object.keys(preset.camera).length ? { ...preset.camera } : undefined)">{{ preset.name }}</el-button>
      </div>
    </section>

    <header class="shot-timing-header">
      <h3 class="shot-timing-title">分镜时长</h3>
      <ShotDurationBadge :tenths="requestedTenths" aria-live="polite" />
    </header>

    <el-scrollbar class="shot-timing-list" max-height="min(55vh, 380px)">
      <section v-for="(segment, index) in segments" :key="segment.id" class="shot-timing-piece">
        <div class="shot-timing-row">
          <div class="shot-timing-heading">
            <span v-if="segments.length > 1" class="shot-timing-numeral">{{ index + 1 }}</span>
            <strong>{{ segment.config.kind === 'action' ? '演出' : '台词' }}</strong>
          </div>
          <div class="segmented-number">
            <el-segmented v-if="segment.config.kind === 'dialogue'" :model-value="segment.config.speechRate" :options="speechRateOptions"
              class="segmented-pill shot-timing-choice" size="small" :aria-label="`台词 ${index + 1} 语速`"
              @change="rate => setSpeechRate(segment.config, rate)" />
            <el-segmented v-else :model-value="segmentTenths(segment.config) / 10" :options="actionPresets"
              class="segmented-pill shot-timing-choice" size="small" :aria-label="`演出 ${index + 1} 快捷设置（秒）`"
              @change="value => setDuration(segment.config, value)" />
            <el-input-number :model-value="segmentTenths(segment.config) / 10" :min="0" :step="0.1" :precision="1"
              :controls="false" size="small" inputmode="decimal" class="shot-timing-seconds"
              :aria-label="`${segment.config.kind === 'action' ? '演出' : '台词'} ${index + 1} 时长（秒）`"
              @change="value => setDuration(segment.config, value)"
              @keydown.enter.stop.prevent="commitInput" />
            <el-button v-if="segment.config.kind === 'dialogue' && segment.config.durationTenths !== undefined"
              class="shot-timing-auto shot-timing-suffix" :icon="UndoIcon" size="small" text
              title="恢复自动估算" aria-label="恢复自动估算" @click="resetDialogueDuration(segment.config)" />
          </div>
        </div>

        <p class="shot-timing-source selectable-text">{{ segment.dialoguePrefix }}{{ segment.sourceText.slice(Math.max(0, (segment.sourceTone?.to ?? segment.start) - segment.start)) }}</p>

        <template v-if="segment.config.kind === 'dialogue'">
          <label v-if="translations && segment.config.translationId" class="shot-timing-row shot-timing-secondary">
            <span>译文</span>
            <el-input v-model="translations[segment.config.translationId]" type="textarea" class="shot-camera-description" size="small"
              :rows="2" resize="none" aria-label="译文" @keydown.stop />
          </label>
          <div class="shot-timing-row shot-timing-secondary" :data-tone-preset-owner="segment.id"
            @keydown.down="focusTonePresets($event, segment.id)">
            <label :for="`${toneInputId}-${index}`">台词说明</label>
            <el-input :id="`${toneInputId}-${index}`" v-model="toneDrafts[segment.id]" size="small" class="shot-timing-tone"
              :aria-label="`台词 ${index + 1} 说明`"
              @focus="openToneSegment = segment.id" @click="openToneSegment = segment.id"
              @change="text => emit('tone-change', segment.start, text.trim())" @keydown.enter.stop.prevent="commitInput">
              <template #suffix>
                <el-popover :visible="openToneSegment === segment.id" role="dialog" placement="right-start" :reference-el="menuAnchor"
                  :width="300" :offset="8" :append-to="menuHost" :show-arrow="false" @before-enter="cameraMenuVisible = false">
                  <template #reference>
                    <el-button size="small" text :icon="ArrowDown" class="shot-timing-suffix" :aria-label="`台词 ${index + 1} 说明选词`"
                      @mousedown.prevent @keydown.enter.stop
                      @click.stop="openToneSegment = openToneSegment === segment.id ? undefined : segment.id" />
                  </template>
                  <div class="shot-timing-preset-menu shot-tone-menu" :data-tone-preset-owner="segment.id">
                    <div role="group" aria-label="台词说明选词">
                      <section v-for="group in DIALOGUE_TONE_GROUPS" :key="group.label" class="shot-tone-group">
                        <h4>{{ group.label }}</h4>
                        <div class="shot-tone-options">
                          <el-button v-for="tone in group.options" :key="tone" size="small" text
                            @mousedown.prevent @click="insertTonePreset(segment, index, tone)">{{ tone }}</el-button>
                        </div>
                      </section>
                    </div>
                  </div>
                </el-popover>
              </template>
            </el-input>
          </div>
          <div v-if="!presetEditor && segment.voiceCue && segment.voiceCue.marker !== 'OS'" class="shot-timing-row shot-timing-secondary">
            <span>音色</span>
            <el-popover role="dialog" trigger="click" placement="right-start" :reference-el="menuAnchor"
              :width="316" :offset="8" :append-to="menuHost" :show-arrow="false" @before-enter="cameraMenuVisible = false">
              <template #reference>
                <el-button size="small" class="shot-timing-select" role="combobox" :aria-label="`台词 ${index + 1} 音色`">
                  <span class="shot-timing-select-value">{{ resolveDialogueVoice(voices, segment.voiceCue, segment.config.voiceCharacterId)?.name || '默认音色' }}</span>
                  <el-icon class="shot-timing-suffix"><ArrowDown /></el-icon>
                </el-button>
              </template>
              <template #default="{ hide }">
                <div class="shot-timing-preset-menu shot-voice-menu" role="group" aria-label="音色选择">
                  <el-button size="small" text :type="selectedVoiceName(segment.config.voiceCharacterId) ? 'default' : 'primary'"
                    :aria-pressed="!selectedVoiceName(segment.config.voiceCharacterId)"
                    @click="setDialogueVoice(segment.config, undefined); hide()">{{ defaultVoiceLabel(segment) }}</el-button>
                  <section v-for="group in voiceGroups" :key="group.label" class="shot-voice-group" role="group" :aria-label="group.label">
                    <h4><UiEmoji :emoji="group.emoji" />{{ group.label }}</h4>
                    <div class="shot-voice-options">
                      <el-button v-for="voice in group.options" :key="voice.id" size="small" text :title="voice.name"
                        :type="segment.config.voiceCharacterId === voice.id ? 'primary' : 'default'"
                        :aria-pressed="segment.config.voiceCharacterId === voice.id"
                        @click="setDialogueVoice(segment.config, voice.id); hide()">{{ voice.name }}</el-button>
                    </div>
                  </section>
                </div>
              </template>
            </el-popover>
          </div>
        </template>
      </section>

      <div v-for="extra in extras" :key="extra.lineStart" class="shot-timing-piece shot-timing-row">
        <strong>补充时长</strong>
        <el-input-number :model-value="extra.tenths / 10" :min="0" :step="0.1" :precision="1" :controls="false"
          size="small" align="left" inputmode="decimal" class="shot-timing-seconds" aria-label="补充时长（秒）"
          @change="value => setExtraDuration(extra, value)" @keydown.enter.stop.prevent="commitInput" />
      </div>
    </el-scrollbar>

    <ShotBlockActions remove-label="移除" :switch-label="allowFirstFrame ? '首帧' : undefined"
      @remove="emit('remove')" @switch-block="emit('set-first-frame')"><slot /></ShotBlockActions>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { ArrowDown, Delete, UndoIcon } from '../icons'
import { rowDuration, segmentTenths, shotCameraParts, type ShotTimingRow } from '../precisionTiming'
import { resolveDialogueVoice, type ResolvedTimingSegment } from '../timing'
import type { ShotTextCharacter } from '../shotTextTokens'
import {
  DIALOGUE_SPEECH_RATE_LABELS, DIALOGUE_TONE_GROUPS, SHOT_CAMERA_GROUPS,
  type CharacterAsset, type DialogueSpeechRate, type ShotCameraPreset, type ShotCameraSettings, type ShotTimingSegment,
} from '../types'
import ShotBlockActions from './ShotBlockActions.vue'
import ShotDurationBadge from './ShotDurationBadge.vue'
import UiEmoji from './UiEmoji.vue'

const props = defineProps<{ translations?: Record<string, string>; row: ShotTimingRow; characters: ShotTextCharacter[]; voices: CharacterAsset[]; cameraPresets: ShotCameraPreset[]; presetEditor?: boolean; allowFirstFrame?: boolean }>()
const emit = defineEmits<{
  change: [segments: ResolvedTimingSegment[], extras: ShotTimingRow['extras']]
  'tone-change': [segmentStart: number, text: string]
  'camera-change': [camera?: ShotCameraSettings]
  'set-first-frame': []
  remove: []
}>()
const segments = ref<ResolvedTimingSegment[]>([])
const menuHost = ref<HTMLElement>()
const menuAnchor = computed(() => menuHost.value?.closest<HTMLElement>('.shot-timing-popover') ?? menuHost.value)
const cameraMenuId = useId()
const cameraMenuVisible = ref(true)
const cameraCharacters = computed(() => [...new Set(props.characters.map(character => character.name.trim()).filter(Boolean))])
const cameraDraft = ref<ShotCameraSettings>({})
const cameraPrefix = computed(() => shotCameraParts({ ...props.row.camera, text: undefined }).join('，'))
watch(() => props.row.camera, camera => {
  cameraDraft.value = { ...camera }
}, { immediate: true })
const toneInputId = useId()
const openToneSegment = ref<string>()
const toneDrafts = ref<Record<string, string>>({})
const extras = ref<ShotTimingRow['extras']>([])
watch(() => props.row, row => {
  segments.value = row.segments.map(segment => ({ ...segment, config: { ...segment.config } }))
  toneDrafts.value = Object.fromEntries(row.segments.flatMap(({ id, dialogueNotes }) =>
    dialogueNotes === undefined ? [] : [[id, dialogueNotes]]))
  extras.value = row.extras.map(extra => ({ ...extra }))
}, { immediate: true })
const requestedTenths = computed(() => rowDuration(segments.value, extras.value))
const actionPresets = [0, 1, 1.5, 2, 2.5, 3, 4].map(value => ({ value, label: String(value) }))
const speechRateOptions = (Object.keys(DIALOGUE_SPEECH_RATE_LABELS) as DialogueSpeechRate[])
  .map(value => ({ value, label: DIALOGUE_SPEECH_RATE_LABELS[value] }))
const voiceGroups = computed(() => [
  { label: '主角', emoji: '😎' as const, options: props.voices.filter(voice => voice.isMain) },
  { label: '配角', emoji: '🙂' as const, options: props.voices.filter(voice => !voice.isMain) },
].filter(group => group.options.length))

function insertCameraCharacter(name: string) {
  const input = document.getElementById(`${cameraMenuId}-description`) as HTMLTextAreaElement
  if (document.activeElement !== input) {
    input.focus({ preventScroll: true })
    input.setSelectionRange(input.value.length, input.value.length)
  }
  input.setRangeText(name, input.selectionStart, input.selectionEnd, 'end')
  cameraDraft.value.text = input.value
  setCameraField('text', input.value)
}

function setCameraField(field: keyof ShotCameraSettings, value: string) {
  const trimmed = value.trim()
  if (trimmed === (props.row.camera?.[field] ?? '')) return
  const settings = { ...props.row.camera }
  if (trimmed) settings[field] = trimmed
  else delete settings[field]
  emit('camera-change', Object.keys(settings).length ? settings : undefined)
}

function closeOtherToneMenu(target: EventTarget | null) {
  if (!openToneSegment.value) return
  if (target instanceof Element && target.closest<HTMLElement>('[data-tone-preset-owner]')?.dataset.tonePresetOwner === openToneSegment.value) return
  openToneSegment.value = undefined
}

function focusTonePresets(event: KeyboardEvent, segmentId: string) {
  if (event.isComposing || openToneSegment.value !== segmentId) return
  const first = menuHost.value?.querySelector<HTMLButtonElement>(`.shot-tone-menu[data-tone-preset-owner="${CSS.escape(segmentId)}"] button`)
  if (!first) return
  event.preventDefault()
  first.focus()
}

function save() {
  emit('change', segments.value, extras.value)
}

function selectedVoiceName(id?: string) {
  return props.voices.find(voice => voice.id === id)?.name
}

function defaultVoiceLabel(segment: ResolvedTimingSegment) {
  const narrator = resolveDialogueVoice(props.voices, segment.voiceCue)
  return narrator ? `默认音色（${narrator.name}）` : '默认音色'
}

function setDialogueVoice(config: ShotTimingSegment, value?: string) {
  if (config.kind !== 'dialogue' || config.voiceCharacterId === value) return
  config.voiceCharacterId = value
  save()
}

function setDuration(config: ShotTimingSegment, value: number | null | undefined) {
  if (value == null || segmentTenths(config) === Math.round(value * 10)) return
  if (config.kind === 'action') {
    config.shotCount = 1
    config.secondsPerShot = value
  } else {
    config.durationTenths = Math.round(value * 10)
  }
  save()
}

function setExtraDuration(extra: ShotTimingRow['extras'][number], value: number | null | undefined) {
  if (value == null) return
  extra.tenths = Math.round(value * 10)
  save()
}

function resetDialogueDuration(config: ShotTimingSegment) {
  if (config.kind !== 'dialogue' || config.durationTenths === undefined) return
  config.durationTenths = undefined
  save()
}

function setSpeechRate(config: ShotTimingSegment, rate: DialogueSpeechRate) {
  if (config.kind !== 'dialogue') return
  config.speechRate = rate
  config.durationTenths = undefined
  save()
}

async function insertTonePreset(segment: ResolvedTimingSegment, index: number, tone: string) {
  const input = document.getElementById(`${toneInputId}-${index}`) as HTMLInputElement
  const text = toneDrafts.value[segment.id]
  const focused = document.activeElement === input
  const from = focused ? input.selectionStart ?? text.length : text.length
  const to = focused ? input.selectionEnd ?? from : from
  const inserted = text.slice(0, from) + tone + text.slice(to)
  toneDrafts.value[segment.id] = inserted.trim()
  emit('tone-change', segment.start, inserted.trim())
  if (focused) {
    const caret = from + tone.length - (inserted.length - inserted.trimStart().length)
    await nextTick()
    input.setSelectionRange(caret, caret)
  }
}

function commitInput(event: Event) {
  (event.target as HTMLInputElement).blur()
}
</script>

<style scoped>
.shot-line-timing-panel {
  --timing-control-height: 28px;
  display: grid;
  min-width: 0;
  color: var(--el-text-color-primary);
  font-size: var(--el-font-size-base);
  line-height: 1.5;
}

.shot-timing-header,
.shot-timing-row {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.shot-timing-header { padding-bottom: 10px; border-bottom: 1px solid var(--el-border-color-lighter); }
.shot-timing-title { margin: 0; font: inherit; font-size: 15px; font-weight: 600; }

.shot-timing-list { min-width: 0; margin-inline: -2px -12px; }
.shot-timing-list :deep(.el-scrollbar__wrap) { overscroll-behavior: contain; }
.shot-timing-list :deep(.el-scrollbar__view) { padding-inline: 2px 12px; }
.shot-timing-piece { min-width: 0; padding-block: 10px; }
.shot-timing-piece + .shot-timing-piece { border-top: 1px solid var(--el-border-color-lighter); }
.shot-timing-heading { display: flex; flex: none; align-items: center; gap: 6px; }

.shot-timing-numeral {
  min-width: 1.5em;
  text-align: center;
  border-radius: var(--el-border-radius-small);
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.shot-timing-source {
  margin: 4px 0 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  color: var(--el-text-color-secondary);
}

.shot-timing-secondary { margin-top: 8px; color: var(--el-text-color-secondary); font-size: 12px; }
.shot-camera-settings { margin-bottom: 14px; min-width: 0; }
.shot-camera-settings .shot-timing-row > :first-child { flex: none; }
.shot-camera-shortcuts { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
.shot-camera-shortcuts .el-button { margin: 0; padding-inline: 6px; }
.shot-timing-choice.el-segmented { flex: 0 1 172px; width: 172px; min-width: 0; font-size: 12px; }
.shot-timing-choice :deep(.el-segmented__item) { height: 24px; padding: 0; }
.shot-timing-tone.el-input,
.shot-timing-select.el-button,
.shot-camera-description.el-textarea { width: min(228px, 85%); }
.shot-timing-tone.el-input,
.shot-camera-description.el-textarea { --el-input-hover-border-color: var(--el-input-border-color); }
.shot-timing-tone :deep(.el-input__wrapper) { padding-right: 4px; }
.shot-camera-description :deep(.el-textarea__inner) { padding-inline: 8px 28px; }
.shot-camera-description :deep(.el-textarea__clear) { top: 50%; right: 4px; }
.shot-timing-select.el-button {
  --el-button-hover-text-color: var(--el-text-color-regular);
  --el-button-hover-bg-color: var(--el-fill-color-blank);
  --el-button-hover-border-color: var(--el-border-color-hover);
  min-width: 0;
  padding-inline: 7px 3px;
  font-weight: 400;
}
.shot-timing-select.is-placeholder .shot-timing-select-value { color: var(--el-text-color-placeholder); }
.shot-camera-settings .shot-timing-select { --el-button-hover-border-color: var(--el-button-border-color); }
.shot-timing-select[aria-expanded='true'] { border-color: var(--el-color-primary); }
.shot-timing-select :deep(> span) { display: flex; justify-content: space-between; width: 100%; min-width: 0; gap: 4px; }
.shot-timing-select-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.shot-line-timing-panel .shot-timing-suffix,
.shot-camera-description :deep(.el-textarea__clear) {
  flex: none;
  width: 20px;
  height: 20px;
  padding: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.shot-line-timing-panel .shot-timing-suffix {
  border-radius: var(--el-border-radius-small);
  transition: color .15s, background-color .15s;
}
.shot-timing-tone .shot-timing-suffix.el-button.is-text:hover { background-color: transparent; }
/* Keep the button as the click target so ElInput doesn't focus and open the menu before the toggle. */
.shot-timing-tone .shot-timing-suffix :deep(.el-icon) { pointer-events: none; }
.shot-timing-piece .shot-timing-select:is(:hover, :focus-visible) .shot-timing-suffix {
  color: var(--el-color-primary);
}
.shot-timing-auto.el-button.is-text:is(:hover, :focus-visible, :active) {
  color: var(--el-color-primary);
  background-color: var(--el-color-primary-light-9);
}
.shot-timing-preset-menu { max-height: min(54vh, 368px); overflow: hidden auto; overscroll-behavior: contain; }
.shot-camera-characters,
.shot-camera-menu { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.shot-camera-characters { row-gap: 2px; margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid var(--el-border-color-lighter); }
.shot-camera-menu section { display: flex; flex-direction: column; align-items: stretch; gap: 2px; min-width: 0; }
.shot-camera-menu section + section { border-left: 1px solid var(--el-border-color-lighter); padding-left: 6px; }
.shot-camera-menu .el-input { --el-input-bg-color: var(--el-fill-color-light); }
.shot-camera-menu :deep(.el-input__wrapper) { padding-inline: 6px 4px; }
.shot-camera-menu :deep(.el-input__clear) { margin-left: 2px; }
.shot-camera-menu .el-input:has(input:not(:placeholder-shown)) :deep(.el-input__clear) { visibility: visible !important; }
.shot-camera-characters .el-button,
.shot-camera-menu .el-button { justify-content: flex-start; min-width: 0; margin: 0; padding-inline: 6px; }
.shot-camera-characters h4,
.shot-camera-menu h4,
.shot-voice-group h4,
.shot-tone-group h4 { margin: 0 0 4px; color: var(--el-text-color-primary); font-size: 13px; }
.shot-camera-characters h4 { grid-column: 1 / -1; width: 25%; }
.shot-camera-characters h4,
.shot-camera-menu h4 { text-align: left; padding-left: 6px; }
.shot-voice-group,
.shot-tone-group + .shot-tone-group { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--el-border-color-lighter); }
.shot-voice-group h4 { display: flex; align-items: center; gap: 4px; padding-inline: 6px; }
.shot-tone-options,
.shot-voice-options { display: grid; gap: 2px 4px; }
.shot-tone-options { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.shot-voice-options { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.shot-tone-options .el-button,
.shot-voice-menu .el-button { justify-content: flex-start; min-width: 0; margin: 0; padding-inline: 6px; }
.shot-camera-characters .el-button :deep(> span),
.shot-voice-options .el-button :deep(> span) { overflow: hidden; text-overflow: ellipsis; }
.shot-timing-seconds.el-input-number { flex: none; width: 64px; --el-input-number-width: 64px; --el-input-text-color: var(--el-text-color-primary); }
.shot-timing-seconds :deep(.el-input__wrapper) {
  padding-inline: 6px 2px;
  min-height: var(--timing-control-height);
  border-radius: var(--el-border-radius-round);
}
.shot-timing-choice :deep(.el-segmented__item-label),
.shot-timing-seconds :deep(.el-input__inner) {
  font-family: inherit;
  font-size: 12px;
  line-height: 22px;
  font-variant-numeric: tabular-nums;
}

.shot-timing-seconds:has(+ .shot-timing-auto) { width: 40px; }
.shot-timing-auto.el-button { margin-right: 4px; font-size: 11px; }
</style>
