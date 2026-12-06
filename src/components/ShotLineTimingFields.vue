<template>
  <div ref="menuHost" class="shot-line-timing-panel"
    @focusout="closeOtherToneMenu($event.relatedTarget)" @pointerdown="closeOtherToneMenu($event.target)">
    <section class="shot-camera-settings" :aria-labelledby="`${cameraMenuId}-title`">
      <h3 :id="`${cameraMenuId}-title`" class="shot-timing-title">镜头设置</h3>
      <div class="shot-timing-row shot-timing-secondary">
        <span>镜头预设</span>
        <el-popover v-model:visible="cameraMenuVisible" role="dialog" trigger="click" placement="right-start" :reference-el="menuAnchor"
          :width="420" :popper-style="{ maxWidth: 'calc(100vw - 24px)' }" :offset="8" :append-to="menuHost"
          :popper-options="presetEditor ? { strategy: 'fixed' } : undefined" :show-arrow="false">
          <template #reference>
            <el-button size="small" class="shot-timing-select" :class="{ 'is-placeholder': !cameraPrefix }"
              role="combobox" aria-label="镜头预设" :title="cameraPrefix || undefined">
              <span class="shot-timing-select-value">{{ cameraPrefix || '请选择' }}</span>
              <el-icon><ArrowDown /></el-icon>
            </el-button>
          </template>
          <div class="shot-camera-menu" role="group" aria-label="镜头预设">
            <section v-for="group in SHOT_CAMERA_GROUPS" :key="group.key" role="group" :aria-label="group.label">
              <h4>{{ group.label }}</h4>
              <el-button v-for="option in ['', ...group.options]" :key="option" size="small" text
                :type="(row.camera?.[group.key] ?? '') === option ? 'primary' : 'default'"
                :bg="(row.camera?.[group.key] ?? '') === option" :aria-pressed="(row.camera?.[group.key] ?? '') === option"
                @click="setCameraField(group.key, option)">{{ option || '不设置' }}</el-button>
              <el-input v-model="cameraDraft[group.key]" size="small" placeholder="自定义输入" :aria-label="`自定义${group.label}`"
                @change="value => setCameraField(group.key, value)" @keydown.enter.stop.prevent="commitInput" />
            </section>
          </div>
        </el-popover>
      </div>
      <div class="shot-timing-row shot-timing-secondary">
        <label :for="`${cameraMenuId}-description`">镜头说明</label>
        <el-input :id="`${cameraMenuId}-description`" v-model="cameraDraft.text" type="textarea" :rows="2" resize="none"
          size="small" class="shot-camera-description" @change="value => setCameraField('text', value)" />
      </div>
      <div class="shot-camera-shortcuts" role="group" aria-label="镜头快捷组合">
        <el-button size="small" text bg :disabled="!row.camera && !cameraDraft.text"
          @click="emit('camera-change')">清空</el-button>
        <el-button v-for="preset in cameraPresets" :key="preset.id" size="small" text bg
          @click="emit('camera-change', Object.keys(preset.camera).length ? { ...preset.camera } : undefined)">{{ preset.name }}</el-button>
      </div>
    </section>

    <header class="shot-timing-header">
      <h3 class="shot-timing-title">分镜时长</h3>
      <div class="shot-timing-total" aria-live="polite">
        <span>合计</span>
        <strong>{{ (requestedTenths / 10).toFixed(1) }}</strong>
        <span>秒</span>
      </div>
    </header>

    <div class="shot-timing-list">
      <section v-for="(segment, index) in segments" :key="segment.id" class="shot-timing-piece">
        <div class="shot-timing-row">
          <div class="shot-timing-heading">
            <span v-if="segments.length > 1" class="shot-timing-numeral">{{ index + 1 }}</span>
            <strong>{{ segment.config.kind === 'action' ? '演出' : '台词' }}</strong>
          </div>
          <el-input-number :model-value="segmentTenths(segment.config) / 10" :min="0" :step="0.1" :precision="1"
            :controls="false" size="small" align="right" inputmode="decimal" class="shot-timing-seconds"
            :aria-label="`${segment.config.kind === 'action' ? '演出' : '台词'} ${index + 1} 时长（秒）`"
            @change="value => setDuration(segment.config, value)"
            @keydown.enter.stop.prevent="commitInput">
            <template v-if="segment.config.kind === 'dialogue' && segment.config.durationTenths !== undefined" #prefix>
              <el-button class="shot-timing-auto" :icon="UndoIcon" size="small" type="primary" text
                title="恢复自动估算" aria-label="恢复自动估算" @keydown.enter.stop @click="resetDialogueDuration(segment.config)" />
            </template>
            <template #suffix>秒</template>
          </el-input-number>
        </div>

        <p class="shot-timing-source">{{ segment.dialoguePrefix }}{{ segment.sourceText.slice(Math.max(0, (segment.sourceTone?.to ?? segment.start) - segment.start)) }}</p>

        <template v-if="segment.config.kind === 'dialogue'">
          <div class="shot-timing-row shot-timing-secondary">
            <span>语速</span>
            <div class="shot-timing-speech-controls">
              <el-switch :model-value="segment.config.showSpeechRate !== false" inline-prompt size="default"
                active-text="显示" inactive-text="隐藏" :aria-label="`台词 ${index + 1} 的语速标记`" title="在分镜输出中显示语速"
                @change="value => setSpeechRateVisibility(segment.config, value === true)" />
              <el-segmented :model-value="segment.config.speechRate" :options="speechRateOptions"
                class="shot-popover-segmented shot-timing-choice" size="small" :aria-label="`台词 ${index + 1} 语速`"
                @change="rate => setSpeechRate(segment.config, rate)" />
            </div>
          </div>
          <div class="shot-timing-row shot-timing-secondary" :data-tone-preset-owner="segment.id"
            @keydown.down="focusTonePresets($event, segment.id)">
            <label :for="`${toneInputId}-${index}`">语气</label>
            <el-input :id="`${toneInputId}-${index}`" v-model="toneDrafts[segment.id]" size="small" class="shot-timing-input shot-timing-tone"
              :aria-label="`台词 ${index + 1} 语气`"
              @focus="openToneSegment = segment.id" @click="openToneSegment = segment.id"
              @change="text => emit('tone-change', segment.start, text.trim())" @keydown.enter.stop.prevent="commitInput">
              <template #suffix>
                <el-popover :visible="openToneSegment === segment.id" role="dialog" placement="right-start" :reference-el="menuAnchor"
                  :width="300" :offset="8" :append-to="menuHost" :show-arrow="false">
                  <template #reference>
                    <el-button size="small" text class="shot-timing-preset-trigger" :aria-label="`台词 ${index + 1} 语气预设`"
                      @mousedown.prevent @keydown.enter.stop
                      @click.stop="openToneSegment = openToneSegment === segment.id ? undefined : segment.id">
                      <span>预设</span>
                      <el-icon><ArrowDown /></el-icon>
                    </el-button>
                  </template>
                  <div class="shot-timing-preset-menu shot-tone-menu" :data-tone-preset-owner="segment.id">
                    <div role="group" aria-label="语气预设">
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
              :width="316" :offset="8" :append-to="menuHost" :show-arrow="false">
              <template #reference>
                <el-button size="small" class="shot-timing-select" role="combobox" :aria-label="`台词 ${index + 1} 音色`">
                  <span class="shot-timing-select-value">{{ selectedVoiceName(segment.config.voiceCharacterId) || '默认音色' }}</span>
                  <el-icon><ArrowDown /></el-icon>
                </el-button>
              </template>
              <template #default="{ hide }">
                <div class="shot-timing-preset-menu shot-voice-menu" role="group" aria-label="音色选择">
                  <el-button size="small" text :type="selectedVoiceName(segment.config.voiceCharacterId) ? 'default' : 'primary'"
                    :aria-pressed="!selectedVoiceName(segment.config.voiceCharacterId)"
                    @click="setDialogueVoice(segment.config, undefined); hide()">默认音色</el-button>
                  <section v-for="group in voiceGroups" :key="group.label" class="shot-voice-group" role="group" :aria-label="group.label">
                    <h4><UiEmoji :emoji="group.emoji" />{{ group.label }}</h4>
                    <div class="shot-voice-options">
                      <el-button v-for="voice in group.options" :key="voice.id" size="small" text :title="voice.name"
                        :type="segment.config.voiceCharacterId === voice.id ? 'primary' : 'default'"
                        :bg="segment.config.voiceCharacterId === voice.id" :aria-pressed="segment.config.voiceCharacterId === voice.id"
                        @click="setDialogueVoice(segment.config, voice.id); hide()">{{ voice.name }}</el-button>
                    </div>
                  </section>
                </div>
              </template>
            </el-popover>
          </div>
        </template>
        <div v-else class="shot-timing-row shot-timing-secondary">
          <span>设置</span>
          <el-segmented :model-value="segmentTenths(segment.config) / 10" :options="actionPresets"
            class="shot-popover-segmented shot-timing-choice" size="small" :aria-label="`演出 ${index + 1} 快捷设置（秒）`"
            @change="value => setDuration(segment.config, value)" />
        </div>
      </section>

      <div v-for="extra in extras" :key="extra.lineStart" class="shot-timing-piece shot-timing-row">
        <strong>补充时长</strong>
        <el-input-number :model-value="extra.tenths / 10" :min="0" :step="0.1" :precision="1" :controls="false"
          size="small" align="right" inputmode="decimal" class="shot-timing-seconds" aria-label="补充时长（秒）"
          @change="value => setExtraDuration(extra, value)" @keydown.enter.stop.prevent="commitInput">
          <template #suffix>秒</template>
        </el-input-number>
      </div>
    </div>

    <ShotBlockActions remove-label="移除" @remove="emit('remove')" @abandon="emit('abandon')" />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { ArrowDown, UndoIcon } from '../icons'
import { rowDuration, segmentTenths, shotCameraParts, type ShotTimingRow } from '../precisionTiming'
import type { ResolvedTimingSegment } from '../timing'
import {
  DIALOGUE_SPEECH_RATE_LABELS, DIALOGUE_TONE_GROUPS, SHOT_CAMERA_GROUPS,
  type CharacterAsset, type DialogueSpeechRate, type ShotCameraPreset, type ShotCameraSettings, type ShotTimingSegment,
} from '../types'
import ShotBlockActions from './ShotBlockActions.vue'
import UiEmoji from './UiEmoji.vue'

const props = defineProps<{ row: ShotTimingRow; voices: Pick<CharacterAsset, 'id' | 'name' | 'isMain'>[]; cameraPresets: ShotCameraPreset[]; presetEditor?: boolean }>()
const emit = defineEmits<{
  change: [segments: ResolvedTimingSegment[], extras: ShotTimingRow['extras']]
  'tone-change': [segmentStart: number, text: string]
  'camera-change': [camera?: ShotCameraSettings]
  abandon: []
  remove: []
}>()
const segments = ref<ResolvedTimingSegment[]>([])
const menuHost = ref<HTMLElement>()
const menuAnchor = computed(() => menuHost.value?.closest<HTMLElement>('.shot-timing-popover') ?? menuHost.value)
const cameraMenuId = useId()
const cameraMenuVisible = ref(true)
const cameraDraft = ref<ShotCameraSettings>({})
const cameraPrefix = computed(() => shotCameraParts({ ...props.row.camera, text: undefined }).join('，'))
watch(() => props.row.camera, camera => {
  const draft = { ...camera }
  for (const { key, options } of SHOT_CAMERA_GROUPS) {
    if (options.some(option => option === draft[key])) delete draft[key]
  }
  cameraDraft.value = draft
}, { immediate: true })
const toneInputId = useId()
const openToneSegment = ref<string>()
const toneDrafts = ref<Record<string, string>>({})
const extras = ref<ShotTimingRow['extras']>([])
watch(() => props.row, row => {
  segments.value = row.segments.map(segment => ({ ...segment, config: { ...segment.config } }))
  toneDrafts.value = Object.fromEntries(row.segments.flatMap(({ id, dialogueTone }) =>
    dialogueTone === undefined ? [] : [[id, dialogueTone]]))
  extras.value = row.extras.map(extra => ({ ...extra }))
}, { immediate: true })
const requestedTenths = computed(() => rowDuration(segments.value, extras.value))
const actionPresets = [0, 1, 2, 3, 4].map(value => ({ value, label: String(value) }))
const speechRateOptions = (Object.keys(DIALOGUE_SPEECH_RATE_LABELS) as DialogueSpeechRate[])
  .map(value => ({ value, label: DIALOGUE_SPEECH_RATE_LABELS[value] }))
const voiceGroups = computed(() => [
  { label: '主角', emoji: '😎' as const, options: props.voices.filter(voice => voice.isMain) },
  { label: '配角', emoji: '🙂' as const, options: props.voices.filter(voice => !voice.isMain) },
].filter(group => group.options.length))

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
  config.showSpeechRate = rate === 'medium' ? false : undefined
  config.durationTenths = undefined
  save()
}

function setSpeechRateVisibility(config: ShotTimingSegment, show: boolean) {
  if (config.kind !== 'dialogue') return
  config.showSpeechRate = show ? undefined : false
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

.shot-timing-total {
  display: flex;
  flex: none;
  align-items: baseline;
  gap: 4px;
  padding: 3px 8px;
  border-radius: var(--el-border-radius-base);
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.shot-timing-total strong { color: var(--el-text-color-primary); font-size: 16px; }
.shot-timing-total strong,
.shot-timing-numeral,
.shot-timing-seconds :deep(.el-input__inner) { font-family: Consolas, monospace; font-variant-numeric: tabular-nums; }

.shot-timing-list { min-width: 0; max-height: min(55vh, 380px); overflow: hidden auto; overscroll-behavior: contain; }
.shot-timing-piece { min-width: 0; padding: 10px 2px; }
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
.shot-timing-choice.el-segmented { width: min(172px, 70%); font-size: 12px; }
.shot-timing-speech-controls {
  display: grid;
  grid-template-columns: auto minmax(0, 172px);
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.shot-timing-speech-controls .shot-timing-choice { width: 100%; }
.shot-timing-tone.el-input,
.shot-timing-select.el-button,
.shot-camera-description.el-textarea { width: min(228px, 85%); }
.shot-timing-input :deep(.el-input__wrapper) { padding-right: 0; }
.shot-timing-select.el-button {
  --el-button-hover-text-color: var(--el-text-color-regular);
  --el-button-hover-bg-color: var(--el-fill-color-blank);
  --el-button-hover-border-color: var(--el-border-color-hover);
  min-width: 0;
  padding-inline: 7px;
  font-weight: 400;
}
.shot-timing-select.is-placeholder .shot-timing-select-value { color: var(--el-text-color-placeholder); }
.shot-timing-select[aria-expanded='true'] { border-color: var(--el-color-primary); }
.shot-timing-select :deep(> span) { display: flex; justify-content: space-between; width: 100%; min-width: 0; gap: 4px; }
.shot-timing-select .el-icon { flex: none; color: var(--el-text-color-placeholder); }
.shot-timing-select-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.shot-timing-preset-trigger.el-button { margin: 0; padding: 0 4px; }
.shot-timing-preset-trigger.el-button :deep(> span) { min-width: 0; gap: 4px; pointer-events: none; }
.shot-timing-preset-trigger .el-icon { flex: none; }
.shot-timing-preset-menu { max-height: min(54vh, 368px); overflow: hidden auto; overscroll-behavior: contain; }
.shot-camera-menu { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.shot-camera-menu section { display: flex; flex-direction: column; align-items: stretch; gap: 2px; min-width: 0; }
.shot-camera-menu section + section { border-left: 1px solid var(--el-border-color-lighter); padding-left: 6px; }
.shot-camera-menu .el-button { justify-content: flex-start; margin: 0; padding-inline: 6px; }
.shot-camera-menu h4,
.shot-voice-group h4,
.shot-tone-group h4 { margin: 0 0 4px; color: var(--el-text-color-primary); font-size: 13px; }
.shot-camera-menu h4 { text-align: center; }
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
.shot-timing-seconds.el-input-number { width: 90px; --el-input-number-width: 90px; --el-input-text-color: var(--el-text-color-primary); }
.shot-timing-seconds :deep(.el-input__wrapper) { padding-inline: 7px; min-height: var(--timing-control-height); }
.shot-timing-seconds :deep(.el-input__inner) { font-size: 14px; }
.shot-timing-seconds :deep(.el-input__suffix-inner) { font-size: 12px; }

.shot-timing-seconds :deep(.el-input__prefix-inner) > .shot-timing-auto.el-button {
  width: 18px;
  height: 20px;
  margin-inline: 0 2px;
  padding: 0;
  font-size: 14px;
}
</style>
