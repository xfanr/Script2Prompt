<template>
  <div ref="host" class="shot-text-editor" @mousedown="preventTokenMouseDown" @click="openClickedToken" />
  <span v-if="insertion" ref="insertAnchor" class="timing-popover-anchor" :style="insertion.position" aria-hidden="true" />
  <el-popover
    v-if="activePrecision || activeToken || insertion"
    :visible="true"
    :virtual-ref="sideTimingPanel ? host : activePrecision?.anchor ?? activeToken?.anchor ?? insertAnchor"
    virtual-triggering
    :placement="sideTimingPanel ? 'right-start' : 'bottom-start'"
    :show-arrow="false"
    :width="activePrecision ? (activeFirstFrame ? 352 : 920) : presetEditor && insertion ? 224 : 320"
    :append-to="presetEditor ? dialogHost : undefined"
    :popper-class="activePrecision ? 'shot-token-popover shot-timing-popover' : 'shot-token-popover'"
    @show="focusPopover(true)"
  >
    <div ref="popoverContent" role="dialog" :tabindex="activePrecision ? -1 : undefined"
      :aria-label="activeFirstFrame ? '首帧设置' : activePrecision ? '分镜时长' : pickerTitle"
      @paste="pasteCameraSettings" @keydown.esc.stop.prevent="abandonBlock">
      <div v-if="activeFirstFrame" class="shot-reference-editor">
        <div class="shot-reference-entry">
          <strong>首帧</strong>
          <span>固定 0.5 秒，留空时使用场景图。</span>
        </div>
        <template v-if="translations">
          <template v-for="{ config } in timing.frameDialogues" :key="config.id">
            <label v-if="config.kind === 'dialogue' && config.translationId">
              {{ config.sourceText }}
              <el-input v-model="translations[config.translationId]" type="textarea" :rows="2" resize="none" aria-label="译文" />
            </label>
          </template>
        </template>
        <ShotBlockActions remove-label="移除" switch-label="分镜" @remove="removeTimeBlock(0)"
          @switch-block="toggleFirstFrame(false)" />
      </div>
      <ShotLineTimingFields v-else-if="activeTimingRow" :index="shotIndex" :key="activeTimingRow.lineStart" :row="activeTimingRow" :translations="translations" :voices="voices" :camera-presets="cameraPresets"
        :characters="characters" :preset-editor="presetEditor" :allow-first-frame="!presetEditor && activeTimingRow.lineStart === 0"
        @change="savePrecision" @tone-change="saveDialogueNotes" @camera-change="saveShotCamera"
        @set-first-frame="toggleFirstFrame(true)"
        @remove="removeTimeBlock(activeTimingRow.lineStart)">
        <template v-if="!presetEditor" #settings>
          <el-button v-bind="copyIcon('settings:' + shotIndex)" size="small" text
            title="复制镜头设置，选中目标镜头后按 Ctrl+V" @click="copyCameraSettings">复制</el-button>
        </template>
        <template v-if="!presetEditor" #default>
          <el-button v-bind="copyIcon('camera:' + shotIndex)" size="small" text @mousedown.stop
            title="复制镜头整段，在空白行按 Ctrl+V" @click="copyCameraShot">复制整段</el-button>
        </template>
        <template v-if="!presetEditor" #move>
          <el-button :icon="ArrowUp" title="上移镜头" aria-label="上移镜头" text :disabled="shotIndex <= 0" @click="moveCameraShot(-1)" />
          <el-button :icon="ArrowDown" title="下移镜头" aria-label="下移镜头" text :disabled="shotIndex >= shotGroups.length - 1" @click="moveCameraShot(1)" />
        </template>
      </ShotLineTimingFields>
      <div v-else class="shot-insert-picker" :class="{ 'prop-picker': !presetEditor || activeToken }"
        @keydown.up.prevent="focusNeighbor($event, -1)" @keydown.down.prevent="focusNeighbor($event, 1)">
        <template v-if="activeToken || !presetEditor">
          <div class="prop-picker-heading">
            <strong>{{ pickerTitle }}</strong>
            <el-tooltip v-if="!presetsOnly" content="在输出的素材引用前显示道具名" placement="top">
              <label><el-switch v-model="showReferencePrefix" size="small" aria-label="显示名称"
                @change="activeToken && applyReference()" />显示名称</label>
            </el-tooltip>
          </div>
          <el-input ref="referenceInput" v-model="referenceQuery" :prefix-icon="Search" clearable
            :placeholder="activeToken ? '搜索道具' : presetsOnly ? '搜索预设' : '搜索道具、镜头、预设'"
            aria-label="搜索" @keydown.enter.stop.prevent="confirmQuery" />
          <div class="prop-results" :key="presetsOnly ? 'presets' : 'props'">
            <div class="prop-options" role="group" :aria-label="presetsOnly ? '预设片段' : pickerTitle"
              @keydown.left.prevent="focusNeighbor($event, -1)" @keydown.right.prevent="focusNeighbor($event, 1)">
              <template v-if="!presetsOnly">
                <button v-for="{ name, item } in matchingReferences" :key="name" type="button" :title="name"
                  :aria-pressed="name === activeToken?.tokens[0].label" @click="applyReference(name)">
                  <CanvasOptionImage v-if="item" :item="item" emoji="📌" fit="contain" />
                  <span v-else class="prop-placeholder"><UiEmoji emoji="📌" /></span>
                  <span class="prop-label">{{ name }}</span>
                  <el-icon v-if="name === activeToken?.tokens[0].label" class="prop-check"><Check /></el-icon>
                </button>
                <button v-if="newName" type="button" class="prop-new" :title="newName" @click="applyReference(newName)">
                  <span class="prop-placeholder"><el-icon><AddIcon /></el-icon></span>
                  <span class="prop-label">{{ activeToken ? '改用' : '添加' }}「{{ newName }}」</span>
                </button>
              </template>
              <template v-if="insertion && (presetsOnly || query)">
                <button v-for="preset in matchingPresets" :key="preset.id" type="button" :disabled="!insertion.presetLine"
                  :title="insertion.presetLine ? preset.title : '请在正文空行插入'" @click="insertPreset(preset)">
                  <span class="prop-placeholder"><UiEmoji emoji="🎞️" /></span>
                  <span class="prop-label">{{ preset.title }}</span>
                </button>
              </template>
            </div>
            <span v-if="presetsOnly && !matchingPresets.length" class="prop-empty">暂无匹配预设</span>
            <span v-if="!presetsOnly && !matchingReferences.length && !newName && !referenceQuery.trim()" class="prop-empty">输入名称添加道具</span>
          </div>
        </template>
        <div v-if="insertion" class="shot-insert-actions">
          <button v-if="!presetEditor" type="button" :disabled="!insertion.canAddFirstFrame" aria-label="插入首帧"
            :title="insertion.canAddFirstFrame ? '插入首帧' : '请在分镜开头插入首帧'" @click="insertFirstFrame">
            <UiEmoji emoji="🎬" />首帧
          </button>
          <button type="button" :disabled="insertion.timeLineStart === null" aria-label="添加镜头块"
            :title="insertion.timeLineStart === null ? '可在没有镜头块的正文行添加' : '添加镜头块'"
            @click="startPrecision"><UiEmoji emoji="⏰" />镜头块</button>
          <button v-if="!presetEditor" type="button" :aria-pressed="presetsOnly" :disabled="!insertion.presetLine"
            :title="!shotPresets.length ? '暂无预设' : !insertion.presetLine ? '请在正文空行插入' : '预设'"
            @click="presetsOnly = !presetsOnly; referenceQuery = ''; referenceInput?.focus()">
            <UiEmoji emoji="🎞️" />预设
          </button>
        </div>
      </div>
    </div>
  </el-popover>
</template>

<script lang="ts">
import { StateEffect, type EditorSelection } from '@codemirror/state'

const editorSessions = new WeakMap<object, {
  text: string
  history: unknown
  selection: EditorSelection
  scrollTop: number
}>()

const setDocument = StateEffect.define<ShotDocument>()
</script>

<script setup lang="ts">
import { useActionFeedback } from '../useActionFeedback'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watchEffect } from 'vue'
import type { InputInstance } from 'element-plus'
import { EditorState, Prec, StateField, Transaction } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, drawSelection, keymap, placeholder, type DecorationSet } from '@codemirror/view'
import { defaultKeymap, history, historyField, historyKeymap, invertedEffects, isolateHistory, redoDepth, undo, undoDepth } from '@codemirror/commands'
import { AddIcon, ArrowDown, ArrowUp, Check, Search } from '../icons'
import { editContent, fromRows, rowsOf, selectedContent, setDialogueNotes } from '../shotEditing'
import { notify } from '../notification'
import { createId as newLineId } from '../defaults'
import { cameraSchema, dialogueNodes, projectDocument, type ShotDocument, type TimedNode } from '../shotDocument'
import { readShotClipboard } from '../shotClipboard'
import ShotBlockActions from './ShotBlockActions.vue'
import { firstFrameBodyStart, hasFirstFrame, parseShotComments } from '../firstFrame'
import { shotTimingLabel, type ShotTiming, type ShotTimingRow } from '../precisionTiming'
import { shotTextTokens, type ShotTextCharacter, type ShotTextToken } from '../shotTextTokens'
import { type ResolvedTimingSegment } from '../timing'
import { DIALOGUE_SPEECH_RATES, SHOT_CAMERA_GROUPS, type CharacterAsset, type ShotCameraPreset, type ShotCameraSettings, type ShotPreset } from '../types'
import { uiEmojiSources } from '../uiEmoji'
import { desktop, image as canvasImage, basename, useCanvas } from '../canvas'
import { formatPromptReferenceName, prepareManualReferenceName } from '../prompt'
import CanvasOptionImage from './CanvasOptionImage.vue'
import UiEmoji from './UiEmoji.vue'
import ShotLineTimingFields from './ShotLineTimingFields.vue'

const props = defineProps<{
  translations?: Record<string, string>
  historyKey: object
  modelValue: ShotDocument
  characters: ShotTextCharacter[]
  keywordPattern?: RegExp
  timingCharacterNames: string[]
  timing: ShotTiming
  voices: CharacterAsset[]
  shotPresets: ShotPreset[]
  cameraPresets: ShotCameraPreset[]
  referenceChoices?: () => string[]
  presetEditor?: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [document: ShotDocument]
}>()
const hasSelection = ref(false)
const host = ref<HTMLElement>()
const dialogHost = computed(() => host.value?.closest<HTMLElement>('.el-dialog') ?? undefined)
const referenceInput = ref<InputInstance>()
const insertAnchor = ref<HTMLElement>()
const popoverContent = ref<HTMLElement>()
const activeToken = shallowRef<{ tokens: ShotTextToken[]; anchor: HTMLElement }>()
const activePrecision = shallowRef<{
  lineStart: number
  anchor: HTMLElement
  initialUndoDepth: number
}>()
const activeTimingRow = computed(() => props.timing.rows.find(row => !row.hidden && row.lineStart === activePrecision.value?.lineStart))
const activeFirstFrame = computed(() => activePrecision.value?.lineStart === 0 && Boolean(props.timing.firstFrame))
const sideTimingPanel = computed(() => activePrecision.value && !activeFirstFrame.value && !props.presetEditor)
const insertion = shallowRef<{ from: number; to: number; canAddFirstFrame: boolean; timeLineStart: number | null; presetLine?: { from: number; to: number }; position: { left: string; top: string } }>()
const referenceQuery = ref('')
const presetsOnly = ref(false)
const query = computed(() => referenceQuery.value.trim().toLowerCase())
const matchingPresets = computed(() => props.shotPresets.filter(preset => preset.title.toLowerCase().includes(query.value)))
const pickerTitle = computed(() => activeToken.value ? '更换道具' : '插入内容')
const showReferencePrefix = ref(true)
const choices = computed(() => {
  const current = activeToken.value?.tokens[0].label
  const options = props.referenceChoices?.() ?? []
  const names = current ? [...new Set([current, ...options])] : options
  return names.map(name => ({ name, item: desktop ? canvasImage(basename(name)) : undefined }))
})
const matchingReferences = computed(() => choices.value.filter(({ name }) => name.toLowerCase().includes(query.value)))
const newName = computed(() => {
  const name = referenceQuery.value.trim()
  return /[\[\]\r\n]/.test(name) || choices.value.some(choice => choice.name === name) ? '' : name
})
const fields = computed(() => projectDocument(props.modelValue))
const hiddenPrefixes = computed(() => new Set(fields.value.inlineBlocks
  .filter(block => block.kind === 'reference' && block.showPrefix === false).map(block => block.from)))
const editorText = computed(() => fields.value.text)
const canvas = desktop ? useCanvas() : undefined
const parsed = computed(() => shotTextTokens(editorText.value, props.characters, fields.value.inlineBlocks, props.keywordPattern))
const propNames = computed(() => parsed.value.tokens.map(({ label, from }) => {
  const name = formatPromptReferenceName(prepareManualReferenceName(label, editorText.value.slice(0, from)))
  return /\.(png|jpe?g)$/i.test(name) ? basename(name) : ''
}))
// Moving a reference while typing doesn't change its image.
const previewNames = computed<string[]>(previous => {
  const names = [...new Set(propNames.value.filter(Boolean))]
  return previous && names.length === previous.length && names.every((name,i) => name === previous[i]) ? previous : names
})
const thumbnails = shallowRef(new Map<string, string>())
if (canvas) watchEffect(async onCleanup => {
  let active = true
  onCleanup(() => { active = false })
  const entries = await Promise.all(previewNames.value.map(async name =>
    [name, await canvas.preview(canvasImage(name)).catch(() => '')] as const))
  if (active) thumbnails.value = new Map(entries)
})
const source = computed(() => ({
  ...parsed.value,
  images: canvas ? propNames.value.map(name => thumbnails.value.get(name)) : [],
  activePrecisionLine: activePrecision.value?.lineStart,
  firstFrame: props.timing.firstFrame,
  precision: props.timing.rows.filter(row => !row.hidden),
}))
let editor: EditorView | undefined
let compositionRefresh: ReturnType<typeof setTimeout> | undefined

const includeStartBlock = StateEffect.define<number>()
const selectedStartBlock = StateField.define<number | undefined>({
  create: () => undefined,
  update(position, transaction) {
    const included = transaction.effects.find(effect => effect.is(includeStartBlock))
    return included ? included.value : transaction.selection || transaction.docChanged ? undefined : position
  },
})

function editRange(state: EditorState, { from, to }: { from: number; to: number }) {
  const first = state.doc.lineAt(from)
  const last = state.doc.lineAt(to)
  return { first: first.number - 1, last: last.number - 1, from: from - first.from, to: to - last.from,
    includeHeader: timingBlockSelected(state, first.from) }
}

const contentField = StateField.define<ShotDocument>({
  create: () => props.modelValue,
  update(content, transaction) {
    for (const effect of transaction.effects) if (effect.is(setDocument)) return effect.value
    if (!transaction.docChanged) return content
    const state = transaction.startState
    const edits: { from: number; to: number; lines: string[] }[] = []
    transaction.changes.iterChanges((from, to, _a, _b, insert) => edits.push({ from, to, lines: insert.toJSON() }))
    for (const edit of edits.reverse()) {
      content = editContent(content, editRange(state, edit), edit.lines, props.timingCharacterNames, true)
    }
    return content
  },
})
const blockHistory = invertedEffects.of(transaction =>
  transaction.docChanged || transaction.effects.some(effect => effect.is(setDocument))
    ? [setDocument.of(transaction.startState.field(contentField))] : [])

class TokenWidget extends WidgetType {
  constructor(readonly token: ShotTextToken, readonly selected: boolean, readonly image?: string) { super() }

  eq(other: TokenWidget) {
    return this.token.from === other.token.from && this.token.to === other.token.to
      && this.token.label === other.token.label && this.selected === other.selected && this.image === other.image
  }

  toDOM() {
    const element = document.createElement('button')
    element.type = 'button'
    element.tabIndex = -1
    element.setAttribute('aria-haspopup', 'dialog')
    const icon = document.createElement('img')
    icon.className = 'ui-emoji shot-editor-token-icon'
    icon.alt = ''
    icon.draggable = false
    icon.onerror = () => { icon.src = uiEmojiSources['📌'] }
    element.append(icon, document.createElement('span'))
    this.updateDOM(element)
    return element
  }

  updateDOM(element: HTMLElement) {
    const { token, selected } = this
    element.className = 'shot-editor-token manual-reference' + (selected ? ' is-selected' : '')
    const icon = element.firstElementChild as HTMLImageElement
    const src = this.image || uiEmojiSources['📌']
    if (icon.getAttribute('src') !== src) icon.src = src
    element.dataset.tokenStart = String(token.from)
    element.setAttribute('aria-label', '更换道具 ' + token.label)
    element.lastElementChild!.textContent = token.label
    return true
  }
}

class PrecisionWidget extends WidgetType {
  constructor(
    readonly lineStart: number,
    readonly label: string,
    readonly selected: boolean,
    readonly commented: boolean,
    readonly firstFrame = false,
  ) { super() }

  eq(other: PrecisionWidget) {
    return this.lineStart === other.lineStart && this.label === other.label && this.selected === other.selected
      && this.firstFrame === other.firstFrame && this.commented === other.commented
  }

  toDOM() {
    const element = document.createElement('span')
    element.setAttribute('role', 'button')
    element.tabIndex = 0
    element.setAttribute('aria-haspopup', 'dialog')
    element.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      element.click()
    })
    const icon = document.createElement('img')
    icon.className = 'ui-emoji shot-editor-token-icon'
    icon.alt = ''
    icon.draggable = false
    const heading = document.createElement('span')
    heading.className = 'precision-timing-heading'
    heading.append(icon, document.createElement('span'))
    element.append(heading)
    const row = document.createElement('div')
    row.className = 'precision-timing-row'
    row.append(element)
    this.updateDOM(row)
    return row
  }

  updateDOM(root: HTMLElement) {
    const element = root.firstElementChild as HTMLElement
    const heading = element.firstElementChild!
    const icon = heading.firstElementChild as HTMLImageElement
    const emojiSource = uiEmojiSources[this.firstFrame ? '🎬' : '⏰']
    if (icon.getAttribute('src') !== emojiSource) icon.src = emojiSource
    element.className = 'shot-editor-token precision-timing-token' + (this.firstFrame ? ' first-frame-token' : '') + (this.selected ? ' is-selected' : '')
    element.classList.toggle('script-note', this.commented)
    element.dataset.precisionLine = String(this.lineStart)
    element.title = '点击编辑，Shift + 点击可从此块开始选取'
    element.setAttribute('aria-label', this.firstFrame ? this.label : `镜头块 ${this.label}`.trim())
    heading.lastElementChild!.textContent = this.label
    return true
  }
}

type TokenSource = typeof source.value
const updateSource = StateEffect.define<TokenSource>()
function timingBlockSelected(state: EditorState, position: number) {
  const included = state.field(selectedStartBlock)
  return included === position || state.selection.ranges.some(range => range.from < position && range.to > position)
}

function wholeDocumentSelected(state: EditorState) {
  return state.field(selectedStartBlock) === 0 && state.selection.main.to === state.doc.length
}

function makeDecorations(input: TokenSource, state: EditorState) {
  const marks = input.marks.map(mark => Decoration.mark({
    class: mark.className,
  }).range(mark.from, mark.to))
  const tokens = input.tokens.map((token, i) => Decoration.replace({
    widget: new TokenWidget(token, state.selection.ranges.some(range => range.from <= token.from && range.to >= token.to), input.images[i]),
  }).range(token.from, token.to))
  const notes = input.marks.filter(mark => mark.className === 'script-note')
  const durations = input.precision.map(row => {
    const commented = notes.some(note => note.from < row.lineStart && row.lineStart < note.to)
    const selected = input.activePrecisionLine === row.lineStart || timingBlockSelected(state, row.lineStart)
    const label = shotTimingLabel({ startTenths: row.requestedStartTenths, tenths: row.requestedTenths, camera: row.camera }, true)
    return Decoration.widget({
      widget: new PrecisionWidget(row.lineStart, label, selected, commented), side: -1, block: true,
    }).range(row.lineStart)
  })
  if (input.firstFrame) {
    const selected = input.activePrecisionLine === 0 || timingBlockSelected(state, 0)
    durations.push(Decoration.widget({
      widget: new PrecisionWidget(0, '首帧', selected, false, true), side: -1, block: true,
    }).range(0))
  }
  return { input, decorations: Decoration.set([...marks, ...tokens, ...durations], true), atomic: Decoration.set(tokens, true) }
}

const decorated = StateField.define<{ input: TokenSource; decorations: DecorationSet; atomic: DecorationSet }>({
  create: state => makeDecorations(source.value, state),
  update(field, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(updateSource)) return makeDecorations(effect.value, transaction.state)
    }
    if (transaction.docChanged) {
      const mapRange = <T extends { from: number; to: number }>(range: T) => {
        const from = transaction.changes.mapPos(range.from, 1)
        const to = transaction.changes.mapPos(range.to, -1)
        return from < to ? [{ ...range, from, to }] : []
      }
      return {
        input: { ...field.input, marks: field.input.marks.flatMap(mapRange), tokens: field.input.tokens.flatMap(mapRange) },
        decorations: field.decorations.map(transaction.changes),
        atomic: field.atomic.map(transaction.changes),
      }
    }
    return transaction.selection ? makeDecorations(field.input, transaction.state) : field
  },
  provide: field => [
    EditorView.decorations.from(field, value => value.decorations),
    EditorView.atomicRanges.of(view => view.state.field(field).atomic),
  ],
})

const selectionMark = Decoration.mark({ class: 'shot-text-selection' })
// Keep selection marks inside syntax highlights. Tokens draw their own selected border.
const textSelection = Prec.high(EditorView.decorations.compute([decorated, 'selection'], state => {
  const marks = []
  const { atomic } = state.field(decorated)
  for (const { from, to, empty } of state.selection.ranges) {
    if (empty) continue
    let start = from
    for (const token = atomic.iter(from); token.value && token.from < to; token.next()) {
      if (start < token.from) marks.push(selectionMark.range(start, token.from))
      start = Math.max(start, token.to)
    }
    if (start < to) marks.push(selectionMark.range(start, to))
  }
  return Decoration.set(marks)
}))

function refreshEditor() {
  if (activePrecision.value && !activeTimingRow.value && !activeFirstFrame.value) closeToken()
  const current = source.value
  if (!editor || editor.composing) return
  const text = editor.state.doc.toString()
  const effects: StateEffect<unknown>[] = [updateSource.of(current), setDocument.of(props.modelValue)]
  const annotations = Transaction.addToHistory.of(false)
  if (text !== editorText.value) {
    closeToken()
    editor.dispatch({
      changes: { from: 0, to: text.length, insert: editorText.value },
      effects,
      annotations,
    })
  } else {
    editor.dispatch({ effects, annotations })
  }
}

onMounted(() => {
  const cached = editorSessions.get(props.historyKey)
  editorSessions.delete(props.historyKey)
  const session = cached?.text === editorText.value ? cached : undefined
  editor = new EditorView({
    parent: host.value!,
    doc: editorText.value,
    selection: session?.selection,
    extensions: [
      session ? historyField.init(() => session.history) : [],
      selectedStartBlock, decorated, contentField, blockHistory, history(), drawSelection(), textSelection, EditorView.lineWrapping, EditorState.tabSize.of(4),
      EditorView.contentAttributes.of({ 'aria-label': props.presetEditor ? '预设片段正文' : '分镜正文', spellcheck: 'false' }),
      placeholder(props.presetEditor ? '输入预设正文，在行首输入 @ 可添加镜头块。' : '输入或粘贴分镜正文，建议控制在 40～120 字。点击“识别”可匹配本集角色。'),
      keymap.of([{ key: 'Mod-a', run: view => {
        view.dispatch({ selection: { anchor: 0, head: view.state.doc.length }, effects: includeStartBlock.of(0), userEvent: 'select' })
        return true
      } }, { key: 'Backspace', run: view => {
        const { ranges, main } = view.state.selection
        if (ranges.length !== 1 || !main.empty) return false
        const line = view.state.doc.lineAt(main.head)
        if (main.head !== 0 && line.text.trim()) return false
        const row = view.state.field(decorated).input.precision.find(row => row.lineStart === line.from)
        if (!row) return false
        if (!line.length && row.end > line.to) {
          view.dispatch({ changes: { from: line.from, to: line.from + 1 }, userEvent: 'delete.backward' })
          return true
        }
        removeTimeBlock(row.lineStart)
        return true
      } }, { key: 'Shift-Enter', run: view => {
        const { main } = view.state.selection
        if (!main.empty || !view.state.field(decorated).input.precision.some(row => row.lineStart === main.head)) return false
        const rows = rowsOf(view.state.field(contentField))
        rows.splice(view.state.doc.lineAt(main.head).number - 1, 0, { parts: [] })
        commitContent(fromRows(rows), main.head)
        return true
      } }, { key: 'Enter', run: view => {
        const range = view.state.selection.main
        const { precision, tokens } = view.state.field(decorated).input
        if (range.empty && precision.some(row => row.lineStart === range.head)) {
          // The header sits above the cursor. Leave the cursor in the new line directly below it.
          view.dispatch({ changes: { from: range.head, insert: '\n' }, selection: { anchor: range.head },
            userEvent: 'input', scrollIntoView: true })
          return true
        }
        const token = tokens.find(token => token.from === range.from && token.to === range.to)
        if (!token) return false
        const anchor = view.dom.querySelector<HTMLElement>('[data-token-start="' + token.from + '"]')
        if (!anchor) return false
        openToken([token], anchor)
        return true
      } }, ...defaultKeymap, ...historyKeymap]),
      EditorView.updateListener.of(update => {
        if (!props.presetEditor && (update.selectionSet || update.docChanged)) hasSelection.value = !update.state.selection.main.empty
        if (!update.transactions.some(transaction => transaction.annotation(Transaction.addToHistory) !== false)) return
        const content = update.state.field(contentField)
        if (content !== update.startState.field(contentField)) emit('update:modelValue', content)
        if (update.docChanged && update.transactions.some(transaction => transaction.isUserEvent('input.type'))) {
          const { head, empty } = update.state.selection.main
          update.changes.iterChanges((_from, _to, from, to, inserted) => {
            if (empty && head === to && /^[@＠]$/.test(inserted.toString())) openInsertion(update.view, from, to)
          })
        }
      }),
      EditorView.domEventHandlers({
        copy(event, { state }) {
          const range = state.selection.main
          if (props.presetEditor || range.empty || !event.clipboardData) return false
          const document = state.field(contentField)
          const content = wholeDocumentSelected(state) ? document : selectedContent(document, editRange(state, range))
          if (content.every(node => typeof node === 'string')) return false
          event.clipboardData.setData('text/plain', sourceJson(content))
          event.preventDefault()
          return true
        },
        paste(event, view) {
          if (pasteCameraSettings(event)) return true
          if (props.presetEditor) return false
          const data = readShotClipboard(event.clipboardData?.getData('text/plain') ?? '')
          if (!data) return false
          event.preventDefault()
          if (typeof data === 'string') notify.warning(data)
          else pasteShotContent(view, data)
          return true
        },
        compositionend() {
          clearTimeout(compositionRefresh)
          compositionRefresh = setTimeout(refreshEditor, 50)
        },
      }),
    ],
  })
  if (!props.presetEditor) hasSelection.value = !editor.state.selection.main.empty
  if (session) editor.scrollDOM.scrollTop = session.scrollTop
})

watchEffect(refreshEditor, { flush: 'post' })
onBeforeUnmount(() => {
  clearTimeout(compositionRefresh)
  if (!editor) return
  const { state, scrollDOM } = editor
  if (undoDepth(state) || redoDepth(state)) {
    editorSessions.set(props.historyKey, {
      text: state.doc.toString(), history: state.field(historyField), selection: state.selection, scrollTop: scrollDOM.scrollTop,
    })
  }
  editor.destroy()
  editor = undefined
})

function preventTokenMouseDown(event: MouseEvent) {
  if (event.button === 0 && (event.target as HTMLElement).closest('[data-token-start], [data-precision-line]')) event.preventDefault()
}

function openClickedToken(event: MouseEvent) {
  const anchor = (event.target as HTMLElement).closest<HTMLElement>('[data-token-start], [data-precision-line]')
  if (!anchor || !editor) return
  if (anchor.dataset.precisionLine !== undefined) {
    const lineStart = Number(anchor.dataset.precisionLine)
    const start = editor.state.selection.main.anchor
    if (!props.presetEditor && event.shiftKey && start > lineStart) {
      closeToken(true)
      editor.dispatch({ selection: { anchor: start, head: lineStart }, effects: includeStartBlock.of(lineStart) })
      return
    }
    if (activePrecision.value?.lineStart === lineStart) {
      closeToken(true)
      return
    }
    const row = source.value.precision.find(row => row.lineStart === lineStart)
    if (row || (lineStart === 0 && source.value.firstFrame)) {
      closeToken()
      editor.dispatch({ selection: { anchor: row?.position ?? 0 } })
      activePrecision.value = { lineStart, anchor, initialUndoDepth: undoDepth(editor.state) }
      void focusPopover()
    }
    return
  }
  if (activeToken.value?.anchor === anchor) {
    closeToken(true)
    return
  }
  const token = editor.state.field(decorated).input.tokens.find(token => token.from === Number(anchor.dataset.tokenStart))
  if (token) openToken([token], anchor)
}

function openToken(tokens: ShotTextToken[], anchor: HTMLElement) {
  closeToken()
  const token = tokens[0]
  editor!.dispatch({ selection: { anchor: token.from, head: token.to } })
  activeToken.value = { tokens, anchor }
  referenceQuery.value = ''
  showReferencePrefix.value = !hiddenPrefixes.value.has(token.from)
  void focusPopover()
}

async function focusPopover(onlyIfOutside = false) {
  await nextTick()
  if (onlyIfOutside && popoverContent.value?.contains(document.activeElement)) return
  if (activePrecision.value) popoverContent.value?.focus({ preventScroll: true })
  else if (activeToken.value || (insertion.value && !props.presetEditor)) referenceInput.value?.focus()
  else if (insertion.value) popoverContent.value?.querySelector<HTMLButtonElement>('.shot-insert-picker button:not(:disabled)')?.focus()
}

function focusNeighbor(event: KeyboardEvent, offset: -1 | 1) {
  const buttons = Array.from(popoverContent.value!.querySelectorAll<HTMLButtonElement>('.shot-insert-picker button:not(:disabled)'))
  const target = event.target as HTMLElement
  const index = buttons.indexOf(target as HTMLButtonElement)
  const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown'
  const step = vertical && target.closest('.prop-options') ? 3 : 1
  const next = index < 0 ? (offset > 0 ? 0 : buttons.length - 1) : index + offset * step
  if (next < 0) referenceInput.value?.focus()
  else buttons[next]?.focus()
}

function closeToken(focus = false) {
  const field = document.activeElement
  if (activePrecision.value && (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && popoverContent.value?.contains(field)) {
    field.blur()
  }
  activeToken.value = undefined
  activePrecision.value = undefined
  insertion.value = undefined
  presetsOnly.value = false
  if (focus) editor?.focus()
}

function abandonBlock() {
  const timing = activePrecision.value
  activePrecision.value = undefined
  closeToken(true)
  if (!timing || !editor) return
  while (undoDepth(editor.state) > timing.initialUndoDepth) undo(editor)
}

watchEffect(onCleanup => {
  if (!activeToken.value && !insertion.value && !activePrecision.value) return
  const closeOnOutsideClick = (event: PointerEvent) => {
    const target = event.target as Node
    const anchor = activePrecision.value?.anchor ?? activeToken.value?.anchor
    if (anchor?.contains(target) || popoverContent.value?.contains(target)) return
    closeToken()
  }
  document.addEventListener('pointerdown', closeOnOutsideClick)
  onCleanup(() => document.removeEventListener('pointerdown', closeOnOutsideClick))
})

function commitContent(content: ShotDocument, anchor?: number) {
  const view = editor!
  const text = projectDocument(content).text
  view.dispatch({
    changes: text === view.state.doc.toString() ? [] : { from: 0, to: view.state.doc.length, insert: text },
    effects: setDocument.of(content), annotations: isolateHistory.of('full'),
    selection: anchor === undefined ? undefined : { anchor: Math.min(anchor, text.length) },
    scrollIntoView: anchor !== undefined,
  })
}

// Edit only the nodes targeted by the duration panel, leaving all other lines untouched.
function changePieces(updates: Map<number, Partial<TimedNode>>, extras?: ShotTimingRow['extras']) {
  const rows = rowsOf(props.modelValue)
  const doc = editor!.state.doc
  for (const { from, node } of fields.value.timing) {
    const patch = updates.get(from)
    if (!patch) continue
    const row = rows[doc.lineAt(from).number - 1]
    if (node) row.parts = row.parts.map(part => part === node ? { ...node, ...patch } as TimedNode : part)
    else row.parts = [{ type: 'action', content: row.parts, ...patch } as TimedNode]
  }
  if (extras) {
    const row = activeTimingRow.value!
    for (const block of fields.value.precisionTiming) {
      if (block.lineStart < row.lineStart || block.lineStart > row.end) continue
      const header = rows[doc.lineAt(block.lineStart).number - 1].header!
      header.tenths = extras.find(extra => extra.lineStart === block.lineStart)?.tenths || undefined
    }
  }
  commitContent(fromRows(rows))
}

function savePrecision(edited: ResolvedTimingSegment[], extras: ShotTimingRow['extras']) {
  const updates = new Map<number, Partial<TimedNode>>()
  for (const { start, config } of edited) {
    updates.set(start, config.kind === 'action'
      ? { duration: config.secondsPerShot, count: config.shotCount === 1 ? undefined : config.shotCount }
      : { speed: DIALOGUE_SPEECH_RATES[config.speechRate], voiceCharacterId: config.voiceCharacterId,
        duration: config.durationTenths === undefined ? undefined : config.durationTenths / 10 })
  }
  changePieces(updates, extras)
}

function saveDialogueNotes(segmentStart: number, text: string) {
  const segment = activeTimingRow.value!.segments.find(piece => piece.start === segmentStart)!
  const line = editor!.state.doc.lineAt(segmentStart)
  commitContent(setDialogueNotes(props.modelValue, segment, text, line.number - 1, line.from))
}

function saveShotCamera(camera?: ShotCameraSettings) {
  const row = activeTimingRow.value!
  if (camera?.text === row.camera?.text && SHOT_CAMERA_GROUPS.every(({ key }) => camera?.[key] === row.camera?.[key])) return
  const rows = rowsOf(props.modelValue)
  rows[editor!.state.doc.lineAt(row.lineStart).number - 1].header!.camera = camera
  commitContent(fromRows(rows))
}

function applyAdjustment(content:ShotDocument) {
  commitContent(content)
  nextTick(()=>editor?.focus())
}

function removeTimeBlock(lineStart: number) {
  const rows = rowsOf(props.modelValue)
  const row = rows[editor!.state.doc.lineAt(lineStart).number - 1]
  row.header = row.header?.camera || row.header?.tenths !== undefined
    ? { ...row.header, type: 'shot', hidden: true } : undefined
  commitContent(fromRows(rows))
  closeToken(true)
}

function toggleFirstFrame(enabled: boolean) {
  closeToken(true)
  const rows = rowsOf(props.modelValue)
  rows[0].header = { ...rows[0].header, type: enabled ? 'firstFrame' : 'shot' }
  commitContent(fromRows(rows))
}

function confirmQuery(event: Event) {
  if (event instanceof KeyboardEvent && event.isComposing) return
  if (presetsOnly.value) {
    if (insertion.value?.presetLine && matchingPresets.value.length) insertPreset(matchingPresets.value[0])
    return
  }
  const name = referenceQuery.value.trim() || matchingReferences.value[0]?.name
  if (name && (newName.value || choices.value.some(choice => choice.name === name))) applyReference(name)
}

function applyReference(name?: string) {
  const { state } = editor!
  const tokens = activeToken.value?.tokens ?? [{ ...insertion.value!, label: '' }]
  let content = state.field(contentField)
  // Work backwards so earlier offsets stay valid and all edits undo together.
  for (const token of [...tokens].reverse()) {
    const value = name ?? token.label
    const hidden = activeToken.value && name
      ? hiddenPrefixes.value.has(token.from)
      : !showReferencePrefix.value
    const insert: ShotDocument = [{ type: 'reference', value, showPrefix: hidden ? false : undefined }]
    content = editContent(content, editRange(state, token), insert, props.timingCharacterNames)
  }
  if (!name) commitContent(content)
  else {
    commitContent(content, tokens[0].from + name.length + 2)
    closeToken(true)
  }
}

function openInsertion(view: EditorView, from: number, to: number) {
  const { doc } = view.state
  const line = doc.lineAt(from)
  const overrides = projectDocument(view.state.field(contentField)).precisionTiming
  const firstFrame = hasFirstFrame(overrides)
  const marked = overrides.some(block => block.lineStart === line.from && !block.hidden)
  const atLineStart = !doc.sliceString(line.from, from).trim()
  const blankLine = atLineStart && !doc.sliceString(to, line.to).trim()
  const comments = !marked || blankLine ? parseShotComments(doc.toString()) : undefined
  const insideComment = comments?.ranges.some(range => range.start < to && range.end > from)
  const canAddTime = atLineStart && !marked && !insideComment
  if (props.presetEditor && !canAddTime) return
  const coordinates = view.coordsAtPos(to)
  if (!coordinates) return
  closeToken()
  referenceQuery.value = ''
  showReferencePrefix.value = true
  const inFirstFrame = firstFrame && comments && line.from < firstFrameBodyStart(comments.timingText, overrides)
  const presetLine = props.shotPresets.length && blankLine && !insideComment && !inFirstFrame
    ? { from: line.from, to: line.to } : undefined
  insertion.value = { from, to, canAddFirstFrame: !props.presetEditor && from === 0 && !firstFrame,
    timeLineStart: canAddTime ? line.from : null, presetLine,
    position: { left: `${coordinates.left}px`, top: `${coordinates.bottom}px` },
  }
  void focusPopover()
}

function insertFirstFrame() {
  const view = editor!
  const range = insertion.value!
  const rows = rowsOf(editContent(view.state.field(contentField), editRange(view.state, range), [], props.timingCharacterNames))
  if (view.state.doc.line(1).to > range.to || rows[0].header) rows.unshift({ parts: [] })
  rows[0].header = { type: 'firstFrame' }
  commitContent(fromRows(rows), 0)
  closeToken(true)
}

function insertPreset(preset: ShotPreset) {
  const range = insertion.value!.presetLine!
  const view = editor!
  const rows = rowsOf(view.state.field(contentField))
  const index = view.state.doc.lineAt(range.from).number - 1
  const inserted = rowsOf(props.translations ? JSON.parse(JSON.stringify(preset.content)) : preset.content)
  inserted[0].header ??= rows[index].header
  rows.splice(index, 1, ...inserted)
  commitContent(fromRows(rows), range.from + projectDocument(preset.content).text.length)
  closeToken(true)
}

function startPrecision() {
  const view = editor!
  const range = insertion.value!
  const rows = rowsOf(editContent(view.state.field(contentField), editRange(view.state, range), [], props.timingCharacterNames))
  const row = rows[view.state.doc.lineAt(range.from).number - 1]
  row.header = { ...row.header, type: 'shot', hidden: undefined }
  commitContent(fromRows(rows), range.from)
  closeToken(true)
}

function sourceJson(document: ShotDocument) {
  // Mark plain selections so paste can distinguish them from unrelated JSON arrays.
  const content = document.every(item => typeof item === 'string')
    ? document.map(text => ({ type: 'paragraph', content: [text] })) : document
  return JSON.stringify(content, null, 2)
}

function copySource(plain = false) {
  if (!editor) return
  const { state } = editor
  const range = state.selection.main
  if (range.empty && !plain) return { text: sourceJson(props.modelValue) }
  const from = range.empty ? 0 : range.from
  const to = range.empty ? state.doc.length : range.to
  const text = state.sliceDoc(from, to)
  const omit = parseShotComments(fields.value.text).ranges
  for (const block of fields.value.inlineBlocks) {
    if (block.kind === 'reference') omit.push({ start: block.from, end: block.to })
  }
  const chars = text.split('')
  for (const { start, end } of omit) {
    for (let i = Math.max(start, from); i < Math.min(end, to); i++) {
      if (chars[i - from] !== '\n') chars[i - from] = ''
    }
  }
  const original = text.split('\n')
  return { text: chars.join('').split('\n').filter((line, i) => line.trim() || !original[i]?.trim()).join('\n') }
}

// Hidden rows still belong to the preceding visible shot. The first frame stays fixed.
const shotGroups = computed(() => {
  const starts = props.modelValue.flatMap((node, index) =>
    typeof node !== 'string' && node.type === 'shot' && !node.hidden ? [index] : [])
  return starts.map((start, index) => props.modelValue.slice(start, starts[index + 1]))
})
const shotIndex = computed(() => source.value.precision.findIndex(row => row.lineStart === activePrecision.value?.lineStart))

const { copyWithFeedback, copyIcon } = useActionFeedback()
const cameraClipboardPrefix = 'Script2Prompt:camera:'
function copyCameraSettings() {
  return copyWithFeedback(cameraClipboardPrefix + JSON.stringify(activeTimingRow.value!.camera ?? {}), 'settings:' + shotIndex.value)
}

function pasteCameraSettings(event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text/plain')
  if (!text?.startsWith(cameraClipboardPrefix)) return false
  event.preventDefault()
  if (!activeTimingRow.value || activeFirstFrame.value) {
    notify.warning('请先选中目标镜头块')
    return true
  }
  let camera: ShotCameraSettings
  try {
    camera = cameraSchema.parse(JSON.parse(text.slice(cameraClipboardPrefix.length)))
  } catch {
    notify.warning('镜头设置格式无效')
    return true
  }
  saveShotCamera(Object.keys(camera).length ? camera : undefined)
  return true
}

function copyCameraShot() {
  return copyWithFeedback(sourceJson(shotGroups.value[shotIndex.value]), 'camera:' + shotIndex.value)
}

function moveCameraShot(step: -1 | 1) {
  const groups = [...shotGroups.value]
  const index = shotIndex.value
  const fixed = props.modelValue.slice(0, props.modelValue.indexOf(groups[0][0]))
  groups.splice(index + step, 0, ...groups.splice(index, 1))
  const content = [...fixed, ...groups.flat()]
  const anchor = projectDocument(content).precisionTiming.filter(block => !block.firstFrame && !block.hidden)[index + step].lineStart
  closeToken()
  commitContent(content, anchor)
  editor!.focus()
}

defineExpose({ hasSelection, applyAdjustment, copySource, openToken })

function pasteShotContent(view: EditorView, content: ShotDocument) {
  const { state } = view
  const { from, to } = state.selection.main
  const data = projectDocument(content)
  const current = state.field(contentField)
  const incomingLines = [...dialogueNodes(content)]
  const replaceAll = wholeDocumentSelected(state) || current.length === 0
  let anchor = data.text.length
  if (!replaceAll) {
    const frame = hasFirstFrame(data.precisionTiming)
    const existing = projectDocument(current).precisionTiming
    const keepsFrame = hasFirstFrame(existing) && !timingBlockSelected(state, 0)
    if (frame && (from || keepsFrame)) {
      notify.warning(from ? '含首帧的内容只能粘贴到正文开头' : '当前分镜已有首帧')
      return
    }
    if (from === 0 && keepsFrame && data.precisionTiming[0]?.lineStart === 0) {
      notify.warning('请在首帧下方粘贴镜头块')
      return
    }
    const incoming = rowsOf(content)
    const start = state.doc.lineAt(from)
    const end = state.doc.lineAt(to)
    const standalone = data.precisionTiming.length || incoming.some(row => row.parts.some(part =>
      typeof part !== 'string' && (part.type === 'dialogue' || part.type === 'action')))
    const prefix = standalone && from > start.from && !data.text.startsWith('\n')
    const suffix = standalone && (to < end.to || (from === to && existing.some(block => block.lineStart === from)))
    if (prefix) incoming.unshift({ parts: [] })
    if (suffix) incoming.push({ parts: [] })
    const range = editRange(state, state.selection.main)
    const rows = rowsOf(current)
    if (suffix && from === start.from && !range.includeHeader && incoming[0].header) {
      incoming.at(-1)!.header = rows[range.first].header
    }
    content = editContent(current, range, fromRows(incoming), props.timingCharacterNames)
    anchor += from + (prefix ? 1 : 0)
  }
  // Pasted copies start with the same text under their own ID.
  for (const line of incomingLines) {
    if (!line.translationId) continue
    const value = props.translations?.[line.translationId]
    line.translationId = newLineId('line')
    if (props.translations && value) props.translations[line.translationId] = value
  }
  const choices = new Set(props.referenceChoices?.())
  const voices = new Set(props.voices.map(voice => voice.id))
  const missing = new Set(data.inlineBlocks.filter(block => block.kind === 'reference')
    .map(block => data.text.slice(block.from + 1, block.to - 1)).filter(name => !choices.has(name)))
  const missingVoices = new Set(data.timing.flatMap(({ config }) =>
    config.kind === 'dialogue' && config.voiceCharacterId && !voices.has(config.voiceCharacterId) ? [config.voiceCharacterId] : []))
  closeToken()
  commitContent(content, anchor)
  view.focus()
  if (missing.size || missingVoices.size) notify.warning('本剧未找到' + [
    missing.size && '道具「' + [...missing].join('、') + '」',
    missingVoices.size && '音色 ID「' + [...missingVoices].join('、') + '」',
  ].filter(Boolean).join('，'))
  return true
}
</script>
