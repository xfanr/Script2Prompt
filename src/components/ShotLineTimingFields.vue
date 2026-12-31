<template>
  <div ref="menuHost" class="shot-line-timing-panel"
    @focusout="closeOtherToneMenu($event.relatedTarget)" @pointerdown="closeOtherToneMenu($event.target)">
    <header class="shot-panel-heading">
      <h3 class="shot-timing-title">镜头 {{ String(index + 1).padStart(2, '0') }}</h3>
      <span>{{ (row.requestedStartTenths / 10).toFixed(1) }}–{{ ((row.requestedStartTenths + requestedTenths) / 10).toFixed(1) }} 秒</span>
      <div class="shot-move"><slot name="move" /></div>
    </header>
    <div class="shot-panel-columns">
      <section class="shot-camera-settings" :aria-labelledby="`${cameraMenuId}-title`">
        <header class="shot-timing-header">
          <h3 :id="`${cameraMenuId}-title`" class="shot-timing-title"><el-icon><ShotCameraIcon /></el-icon>镜头设置</h3>
          <div class="shot-camera-actions">
            <slot name="settings" />
            <el-button size="small" text :icon="ClearIcon" title="清空全部镜头设置"
              :disabled="!row.camera && !cameraDraft.text" @click="emit('camera-change')">清空</el-button>
          </div>
        </header>
        <div v-if="cameraPresets.length" class="camera-field" role="group" aria-label="镜头快捷组合">
          <span>快捷预设</span>
          <div class="shot-camera-shortcuts">
            <el-button v-for="preset in cameraPresets" :key="preset.id" size="small" text bg :title="preset.name"
              @click="emit('camera-change', Object.keys(preset.camera).length ? { ...preset.camera } : undefined)">{{ preset.name }}</el-button>
          </div>
        </div>
        <div class="camera-field">
          <label :for="`${cameraMenuId}-description`">镜头说明</label>
          <el-input :id="`${cameraMenuId}-description`" v-model="cameraDraft.text" clearable size="small"
            placeholder="输入镜头说明" @change="value => setCameraField('text', value)" @keydown.enter.stop.prevent="commitInput" />
        </div>
        <div v-if="cameraCharacters.length" class="camera-field" role="group" aria-label="插入分镜角色">
          <span>插入角色</span>
          <div class="shot-camera-characters">
            <el-button v-for="name in cameraCharacters" :key="name" size="small" text type="primary" :title="name"
              @mousedown.prevent @click="insertCameraCharacter(name)">{{ name }}</el-button>
          </div>
        </div>
        <div class="shot-camera-params">
          <div v-for="group in SHOT_CAMERA_GROUPS" :key="group.key" class="camera-field" role="group" :aria-label="group.label">
            <span>{{ group.label }}</span>
            <div class="shot-camera-options">
              <el-button v-for="option in group.options" :key="option" size="small" text
                :type="cameraDraft[group.key] === option ? 'primary' : 'default'"
                :aria-pressed="cameraDraft[group.key] === option"
                @click="setCameraField(group.key, cameraDraft[group.key] === option ? '' : option)">{{ option }}</el-button>
              <el-input v-if="editing === group.key" v-model="custom[group.key]" size="small"
                :aria-label="`自定义${group.label}`" @keydown.enter.stop.prevent="commitInput"
                @change="value => setCameraField(group.key, value)" @blur="editing = undefined" />
              <el-button v-else size="small" text :aria-label="`自定义${group.label}`" :title="custom[group.key]"
                :type="custom[group.key] ? 'primary' : 'default'" :aria-pressed="!!custom[group.key]"
                @click="editCustom(group.key)">{{ custom[group.key] || '自定义' }}</el-button>
            </div>
          </div>
        </div>
      </section>
      <section class="shot-performance">
        <header class="shot-timing-header">
          <h3 class="shot-timing-title"><el-icon><DialogueTabIcon /></el-icon>演出与台词</h3>
          <ShotDurationBadge :tenths="requestedTenths" aria-live="polite" />
        </header>
        <el-scrollbar class="shot-timing-list">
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
                    <el-popover :visible="openToneSegment === segment.id" role="dialog" placement="right-start"
                      :width="300" :offset="8" :append-to="menuHost" :show-arrow="false">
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
                <el-popover role="dialog" trigger="click" placement="right-start"
                  :width="316" :offset="8" :append-to="menuHost" :show-arrow="false">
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
      </section>
    </div>

    <ShotBlockActions remove-label="移除" :switch-label="allowFirstFrame ? '转为首帧' : undefined"
      @remove="emit('remove')" @switch-block="emit('set-first-frame')"><slot /></ShotBlockActions>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { ArrowDown, ClearIcon, DialogueTabIcon, ShotCameraIcon, UndoIcon } from '../icons'
import { actionPresets, speechRateOptions, rowDuration, segmentTenths, type ShotTimingRow } from '../precisionTiming'
import { resolveDialogueVoice, type ResolvedTimingSegment } from '../timing'
import type { ShotTextCharacter } from '../shotTextTokens'
import {
  DIALOGUE_TONE_GROUPS, SHOT_CAMERA_GROUPS,
  type CharacterAsset, type DialogueSpeechRate, type ShotCameraField, type ShotCameraPreset, type ShotCameraSettings, type ShotTimingSegment,
} from '../types'
import ShotBlockActions from './ShotBlockActions.vue'
import ShotDurationBadge from './ShotDurationBadge.vue'
import UiEmoji from './UiEmoji.vue'

const props = defineProps<{ index: number; translations?: Record<string, string>; row: ShotTimingRow; characters: ShotTextCharacter[]; voices: CharacterAsset[]; cameraPresets: ShotCameraPreset[]; presetEditor?: boolean; allowFirstFrame?: boolean }>()
const emit = defineEmits<{
  change: [segments: ResolvedTimingSegment[], extras: ShotTimingRow['extras']]
  'tone-change': [segmentStart: number, text: string]
  'camera-change': [camera?: ShotCameraSettings]
  'set-first-frame': []
  remove: []
}>()
const segments = ref<ResolvedTimingSegment[]>([])
const menuHost = ref<HTMLElement>()
const cameraMenuId = useId()
const cameraCharacters = computed(() => [...new Set(props.characters.map(character => character.name.trim()).filter(Boolean))])
const cameraDraft = ref<ShotCameraSettings>({})
const custom = ref<ShotCameraSettings>({})
const editing = ref<ShotCameraField>()
async function editCustom(key: ShotCameraField) {
  editing.value = key
  await nextTick()
  menuHost.value!.querySelector<HTMLInputElement>('.shot-camera-options input')!.focus()
}
watch(() => props.row.camera, camera => {
  cameraDraft.value = { ...camera }
  for (const { key, options } of SHOT_CAMERA_GROUPS) {
    custom.value[key] = options.some(option => option === camera?.[key]) ? '' : camera?.[key]
  }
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

const voiceGroups = computed(() => [
  { label: '主角', emoji: '😎' as const, options: props.voices.filter(voice => voice.isMain) },
  { label: '配角', emoji: '🙂' as const, options: props.voices.filter(voice => !voice.isMain) },
].filter(group => group.options.length))

function insertCameraCharacter(name: string) {
  const input = document.getElementById(`${cameraMenuId}-description`) as HTMLInputElement
  if (document.activeElement !== input) {
    input.focus({ preventScroll: true })
    input.setSelectionRange(input.value.length, input.value.length)
  }
  input.setRangeText(name, input.selectionStart!, input.selectionEnd!, 'end')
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
  container-type: inline-size;
  grid-template-columns: minmax(0, 1fr);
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

.shot-timing-header { min-height: 28px; box-sizing: content-box; padding-bottom: 10px; }
.shot-timing-title { display: flex; align-items: center; gap: 7px; margin: 0; font: inherit; font-size: 15px; font-weight: 600; }

.shot-timing-list { min-width: 0; min-height: 0; flex: 1; }
.shot-timing-list :deep(.el-scrollbar__wrap) { overscroll-behavior: contain; }
.shot-timing-piece, .shot-camera-params { min-width: 0; padding: 10px 8px; border-radius: 9px; background: var(--el-fill-color-light); }
.shot-timing-piece + .shot-timing-piece { margin-top: 9px; }
.shot-timing-heading { display: flex; flex: none; align-items: center; gap: 6px; }

.shot-timing-numeral {
  min-width: 1.5em;
  text-align: center;
  border-radius: var(--el-border-radius-small);
  background: var(--el-bg-color);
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
.shot-panel-heading, .shot-move, .shot-camera-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.shot-panel-heading { gap: 10px; padding-bottom: 4px; }
.shot-panel-heading .shot-timing-title { font-size: 19px; }
.shot-camera-actions :deep(.el-button) { height: 28px; margin: 0; padding-inline: 8px; }
.shot-panel-heading span { font-size: 12px; color: var(--el-text-color-secondary); font-variant-numeric: tabular-nums; }
.shot-move { margin-left: auto; }
.shot-move :deep(.el-button) { margin: 0; width: 28px; height: 28px; padding: 0; }
.shot-panel-columns { display: grid; grid-template-columns: minmax(0, 1.32fr) minmax(0, 1fr); }
.shot-camera-settings, .shot-performance { min-width: 0; padding-block: 14px; }
.shot-camera-settings {
  container-type: inline-size;
  max-height: calc(100vh - 128px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 16px;
  border-right: 1px solid var(--el-border-color-lighter);
}
.shot-performance { contain: size; display: flex; flex-direction: column; padding-left: 16px; }
.camera-field {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  gap: 6px;
  font-size: 12px;
  line-height: 24px;
  color: var(--el-text-color-secondary);
}
.camera-field + .camera-field { margin-top: 10px; }
.shot-camera-params { margin-top: 18px; }
.shot-camera-params .camera-field { grid-template-columns: 44px minmax(0, 1fr); }
.shot-camera-options .el-button.is-text:hover { background-color: var(--el-bg-color); }
.shot-camera-characters, .shot-camera-shortcuts, .shot-camera-options { display: grid; gap: 4px; }
.shot-camera-characters { grid-template-columns: repeat(auto-fill, calc(4em + 12px)); }
.shot-camera-shortcuts { grid-template-columns: repeat(auto-fill, minmax(82px, 1fr)); }
.shot-camera-options { grid-template-columns: repeat(6, minmax(0, 1fr)); }
.shot-camera-options > :last-child { grid-column: -2; }
.camera-field .el-button { min-width: 0; margin: 0; padding-inline: 6px 2px; justify-content: flex-start; }
.shot-camera-shortcuts .el-button { padding-inline: 3px; justify-content: center; }
.camera-field .el-button :deep(> span) { overflow: hidden; text-overflow: ellipsis; }
.shot-camera-options .el-button { padding-inline: 3px 0; }
.shot-camera-options .el-button[aria-pressed=true] { background: color-mix(in srgb, var(--el-color-primary) 13%, var(--el-bg-color)); }
.shot-camera-options :deep(.el-input__wrapper) { padding-inline: 6px; }
@container (max-width: 485px) {
  .shot-camera-options { grid-template-columns: repeat(auto-fit, minmax(70px, 1fr)); }
}
@container (max-width: 680px) {
  .shot-panel-columns { grid-template-columns: 1fr; max-height: calc(100vh - 128px); overflow-y: auto; }
  .shot-camera-settings { max-height: none; overflow: visible; border-right: 0; border-bottom: 1px solid var(--el-border-color-lighter); padding-right: 0; }
  .shot-performance { contain: none; padding-left: 0; }
  .shot-timing-list { flex: none; height: auto; max-height: 45vh; }
  .shot-timing-list :deep(.el-scrollbar__wrap) { max-height: inherit; }
}
.shot-timing-choice.el-segmented { flex: 0 1 172px; width: 172px; min-width: 0; font-size: 12px; }
.shot-timing-choice :deep(.el-segmented__item) { height: 24px; padding: 0; }
.shot-camera-description.el-textarea,
.shot-timing-tone.el-input,
.shot-timing-select.el-button { width: min(228px, 85%); }
.shot-camera-description.el-textarea,
.shot-timing-tone.el-input { --el-input-hover-border-color: var(--el-input-border-color); }
.shot-timing-tone :deep(.el-input__wrapper) { padding-right: 4px; }
.shot-timing-select.el-button {
  --el-button-hover-text-color: var(--el-text-color-regular);
  --el-button-hover-bg-color: var(--el-fill-color-blank);
  --el-button-hover-border-color: var(--el-border-color-hover);
  min-width: 0;
  padding-inline: 7px 3px;
  font-weight: 400;
}
.shot-timing-select[aria-expanded='true'] { border-color: var(--el-color-primary); }
.shot-timing-select :deep(> span) { display: flex; justify-content: space-between; width: 100%; min-width: 0; gap: 4px; }
.shot-timing-select-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.shot-line-timing-panel .shot-timing-suffix {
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
.shot-voice-group h4,
.shot-tone-group h4 { margin: 0 0 4px; color: var(--el-text-color-primary); font-size: 13px; }
.shot-voice-group,
.shot-tone-group + .shot-tone-group { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--el-border-color-lighter); }
.shot-voice-group h4 { display: flex; align-items: center; gap: 4px; padding-inline: 6px; }
.shot-tone-options,
.shot-voice-options { display: grid; gap: 2px 4px; }
.shot-tone-options { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.shot-voice-options { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.shot-tone-options .el-button,
.shot-voice-menu .el-button { justify-content: flex-start; min-width: 0; margin: 0; padding-inline: 6px; }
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
