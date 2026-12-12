<template>
  <div ref="host" class="shot-text-editor" @mousedown="preventTokenMouseDown" @click="openClickedToken" />
  <span v-if="insertion" ref="insertAnchor" class="timing-popover-anchor" :style="insertion.position" aria-hidden="true" />
  <el-popover
    v-if="activePrecision || activeToken || insertion"
    :visible="true"
    :virtual-ref="activePrecision?.anchor ?? activeToken?.anchor ?? insertAnchor"
    virtual-triggering
    placement="bottom-start"
    :show-arrow="false"
    :width="activePrecision ? 352 : activeToken ? 300 : 224"
    :append-to="presetEditor ? dialogHost : undefined"
    :popper-class="activePrecision ? 'shot-token-popover shot-timing-popover' : 'shot-token-popover'"
    @show="focusPopover(true)"
  >
    <div ref="popoverContent" role="dialog" :tabindex="activePrecision ? -1 : undefined"
      :aria-label="activeFirstFrame ? '首帧设置' : activePrecision ? '分镜时长' : insertion ? '插入分镜内容' : '引用内容'"
      @keydown.esc.stop.prevent="abandonBlock" @focusout="saveReferenceOnFocusOut">
      <div v-if="activeFirstFrame" class="shot-reference-editor">
        <div class="shot-reference-entry">
          <strong>首帧</strong>
          <span>固定 0.5 秒，留空时使用场景图。</span>
        </div>
        <ShotBlockActions remove-label="移除" switch-label="分镜" @remove="removeTimeBlock(0)"
          @switch-block="toggleFirstFrame(false)" />
      </div>
      <ShotLineTimingFields v-else-if="activeTimingRow" :key="activeTimingRow.lineStart" :row="activeTimingRow" :voices="voices" :camera-presets="cameraPresets"
        :preset-editor="presetEditor" :allow-first-frame="!presetEditor && activeTimingRow.lineStart === 0"
        @change="savePrecision" @tone-change="saveDialogueNotes" @camera-change="saveShotCamera"
        @set-first-frame="toggleFirstFrame(true)"
        @remove="removeTimeBlock(activeTimingRow.lineStart)" />
      <div v-else-if="insertion" class="shot-insert-picker"
        @keydown.up.prevent="focusNeighbor($event, -1)" @keydown.down.prevent="focusNeighbor($event, 1)">
        <template v-if="!presetEditor">
          <el-input ref="referenceInput" v-model="referenceQuery" class="shot-insert-search" :prefix-icon="Search" clearable
            placeholder="搜索素材" aria-label="搜索素材" @keydown.enter.stop.prevent="referenceName && insertReference(referenceName)"
            @keydown.down.stop.prevent="focusNeighbor($event, 1)">
            <template #suffix>
              <el-button :icon="AddIcon" text :disabled="!referenceName" aria-label="添加道具" title="添加道具"
                @click="insertReference(referenceName)" />
            </template>
          </el-input>
          <div v-if="matchingReferences.length" class="shot-token-options shot-insert-scroll" role="group" aria-label="素材">
            <button v-for="name in matchingReferences" :key="name" type="button" :title="name" @click="insertReference(name)">
              <UiEmoji emoji="📌" /><span>{{ name }}</span>
            </button>
          </div>
          <div class="shot-insert-divider" role="separator" />
        </template>
        <div class="shot-token-options">
          <button v-if="insertion.canAddFirstFrame" type="button" @click="insertFirstFrame">
            <UiEmoji emoji="🎬" /><span>插入首帧</span>
          </button>
          <button type="button" :disabled="insertion.timeLineStart === null" :title="insertion.timeLineStart === null ? '可在没有镜头块的正文行添加' : undefined"
            @click="startPrecision"><UiEmoji emoji="⏰" /><span>添加镜头块</span></button>
        </div>
        <div v-if="shotPresets.length" class="shot-token-options shot-insert-scroll" role="group" aria-label="预设片段">
          <button v-for="preset in shotPresets" :key="preset.id" type="button" :disabled="!insertion.presetLine"
            :title="insertion.presetLine ? preset.title : '请在正文空行插入'" @click="insertPreset(preset)">
            <UiEmoji emoji="🎞️" /><span>{{ preset.title }}</span>
          </button>
        </div>
      </div>
      <div v-else-if="activeToken" class="shot-reference-editor">
        <div class="shot-reference-entry">
          <label :for="referenceInputId">引用内容</label>
          <div class="shot-reference-search-row">
            <el-input :id="referenceInputId" ref="referenceInput" v-model="referenceQuery" class="shot-insert-search" :prefix-icon="Search" clearable
              placeholder="搜索素材" @input="referenceFilter = $event" @keydown.enter.stop.prevent="saveReference(true)"
              @keydown.down.prevent="popoverContent?.querySelector<HTMLButtonElement>('.shot-token-options button')?.focus()" />
            <el-switch v-model="showReferencePrefix" inline-prompt size="default" active-text="显示" inactive-text="隐藏"
              aria-label="道具前缀" title="在分镜输出的引用前显示素材名称" @mousedown.prevent />
          </div>
        </div>
        <div v-if="matchingReferences.length" class="shot-token-options shot-insert-options" role="group" aria-label="选择素材">
          <button v-for="name in matchingReferences" :key="name" type="button" :aria-pressed="name === referenceName"
            @click="referenceQuery = name" @keydown.up.prevent="focusNeighbor($event, -1)" @keydown.down.prevent="focusNeighbor($event, 1)">
            <UiEmoji emoji="📌" /><span>{{ name }}</span>
          </button>
        </div>
        <ShotBlockActions remove-label="断开" show-abandon @abandon="abandonBlock" @remove="detachToken" />
      </div>
    </div>
  </el-popover>
  <el-dialog v-if="editingSource" v-model="editingSource" title="分镜源码" class="app-modal"
    width="760px" align-center append-to-body :close-on-click-modal="false">
    <el-input v-model="sourceDraft" type="textarea" aria-label="分镜源码" :rows="18" resize="vertical"
      :input-style="{ fontFamily: 'var(--font-mono)' }" spellcheck="false" @keydown.stop @input="sourceError = ''" />
    <el-text v-if="sourceError" type="danger" role="alert">{{ sourceError }}</el-text>
    <template #footer>
      <el-button @click="editingSource = false">取消</el-button>
      <el-button type="primary" @click="applySource">应用源码</el-button>
    </template>
  </el-dialog>
</template>

<script lang="ts">
import { StateEffect, type ChangeDesc, type EditorSelection, type Text } from '@codemirror/state'
import type { ShotTimingSegment, ShotTimeBlock, ShotInlineBlock } from '../types'

const editorSessions = new WeakMap<object, {
  text: string
  history: unknown
  selection: EditorSelection
  scrollTop: number
}>()

function mapBlocks(blocks: ShotInlineBlock[], changes: ChangeDesc, edit?: { before: Text; after: Text }) {
  if (changes.empty) return blocks
  const touched: { from: number; to: number }[] = []
  changes.iterChangedRanges((from, to) => touched.push({ from, to }))
  let lastDialogueEnd = 0
  return blocks.flatMap(block => {
    if (block.kind === 'reference' && touched.some(change => change.from < block.to && change.to > block.from)) return []
    let from = changes.mapPos(block.from, 1)
    let to = changes.mapPos(block.to, -1)
    if (block.kind === 'dialogue' && edit) {
      const line = edit.after.lineAt(from)
      const oldPrefix = edit.before.sliceString(edit.before.lineAt(block.from).from, block.from)
      const gap = /[：:]([^\S\n]*)$/u.exec(oldPrefix)?.[1].length ?? 0
      const cueEnd = block.from - gap
      const start = touched.some(change => change.from >= cueEnd && change.from < block.from) ? cueEnd : block.from
      from = Math.max(changes.mapPos(start, -1), line.from, lastDialogueEnd)
      to = Math.min(changes.mapPos(block.to, 1), line.to)
      if (from < to) lastDialogueEnd = to
    }
    return from < to ? [{ ...block, from, to }] : []
  })
}

const setBlocks = StateEffect.define<ShotInlineBlock[]>({ map: mapBlocks })
const setPrecision = StateEffect.define<ShotTimeBlock[]>({
  map: (blocks, changes) => blocks.map(block => block.firstFrame ? block : { ...block, lineStart: changes.mapPos(block.lineStart, 1) }),
})
const setTimingSegments = StateEffect.define<ShotTimingSegment[]>()

function mapTimeBlocks(blocks: ShotTimeBlock[], changes: ChangeDesc, before: Text, after: Text) {
  if (changes.empty || !blocks.length) return blocks
  const erased: { from: number; to: number }[] = []
  changes.iterChangedRanges((from, to, newFrom, newTo) => {
    if (from < to && newFrom === newTo) erased.push({ from, to })
  })
  const inverse = changes.invertedDesc
  const occupied = new Set<number>()
  const next: ShotTimeBlock[] = []
  for (const block of blocks) {
    if (block.firstFrame) {
      occupied.add(0)
      next.push(block)
      continue
    }
    const line = before.lineAt(block.lineStart)
    if (erased.some(change => {
      const joinsFollowingLine = block.keepOnEmpty && !block.hidden && change.from === line.to && change.to === line.to + 1
      return change.from <= line.from && line.to <= change.to && !joinsFollowingLine
    })) continue
    const target = after.lineAt(changes.mapPos(block.lineStart, 1))
    if (occupied.has(target.from) || before.lineAt(inverse.mapPos(target.from, 1)).from < line.from) continue
    // A merged line keeps the setting of its original first line.
    occupied.add(target.from)
    next.push(target.from === block.lineStart ? block : { ...block, lineStart: target.from })
  }
  return next.length === blocks.length && next.every((block, index) => block === blocks[index]) ? blocks : next
}

</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watchEffect } from 'vue'
import type { InputInstance } from 'element-plus'
import { EditorState, Prec, StateField, Transaction } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, drawSelection, keymap, placeholder, type DecorationSet } from '@codemirror/view'
import { defaultKeymap, history, historyField, historyKeymap, invertedEffects, isolateHistory, redoDepth, undo, undoDepth } from '@codemirror/commands'
import { AddIcon, Search } from '../icons'
import { createId } from '../defaults'
import { editDialogueNotes } from '../dialogueNotes'
import { notify } from '../notification'
import { createShotDocument, documentForDetail, editorFields, type DocumentOptions, type EditorProjection, type ShotDocument } from '../shotDocument'
import { readShotClipboard, shotClipboardOptions, type ShotClipboardData } from '../shotClipboard'
import ShotBlockActions from './ShotBlockActions.vue'
import { firstFrameBodyStart, hasFirstFrame, parseShotComments } from '../firstFrame'
import { shotTimingLabel, type ShotTiming, type ShotTimingRow } from '../precisionTiming'
import { shotTextTokens, type ShotTextCharacter, type ShotTextToken } from '../shotTextTokens'
import { resolveTimingSegments, type ResolvedTimingSegment } from '../timing'
import { SHOT_CAMERA_GROUPS, type CharacterAsset, type ShotCameraPreset, type ShotCameraSettings, type ShotPreset } from '../types'
import { uiEmojiSources } from '../uiEmoji'
import UiEmoji from './UiEmoji.vue'
import ShotLineTimingFields from './ShotLineTimingFields.vue'

const props = defineProps<{
  historyKey: object
  modelValue: ShotDocument
  characters: ShotTextCharacter[]
  timingCharacterNames: string[]
  timing: ShotTiming
  voices: Pick<CharacterAsset, 'id' | 'name' | 'isMain'>[]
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
const referenceInputId = useId()
const popoverContent = ref<HTMLElement>()
const activeToken = shallowRef<{ token: ShotTextToken; anchor: HTMLElement }>()
const activePrecision = shallowRef<{
  lineStart: number
  anchor: HTMLElement
  initialUndoDepth: number
}>()
const activeTimingRow = computed(() => props.timing.rows.find(row => !row.hidden && row.lineStart === activePrecision.value?.lineStart))
const activeFirstFrame = computed(() => activePrecision.value?.lineStart === 0 && Boolean(props.timing.firstFrame))
const insertion = shallowRef<{ from: number; to: number; canAddFirstFrame: boolean; timeLineStart: number | null; presetLine?: { from: number; to: number }; position: { left: string; top: string } }>()
const referenceQuery = ref('')
const referenceFilter = ref('')
const showReferencePrefix = ref(true)
const referenceName = computed(() => {
  const name = referenceQuery.value.trim()
  return /[\[\]\r\n]/.test(name) ? '' : name
})
const matchingReferences = computed(() => {
  const token = activeToken.value?.token
  const choices = props.referenceChoices?.() ?? []
  const available = token ? [...new Set([token.label, ...choices])] : choices
  const query = token ? referenceFilter.value : referenceQuery.value
  return available.filter(name => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
})
const fields = computed(() => editorFields(props.modelValue))
const editorText = computed(() => fields.value.text)
const segments = computed(() => resolveTimingSegments(editorText.value, props.timingCharacterNames, fields.value.timingSegments, fields.value.inlineBlocks))
const source = computed(() => ({
  ...shotTextTokens(editorText.value, props.characters, fields.value.inlineBlocks),
  activePrecisionLine: activePrecision.value?.lineStart,
  firstFrame: props.timing.firstFrame,
  precision: props.timing.rows.filter(row => !row.hidden),
}))
let editor: EditorView | undefined
let compositionRefresh: ReturnType<typeof setTimeout> | undefined

const setClipboardOptions = StateEffect.define<DocumentOptions>()
const clipboardOptions = StateField.define<DocumentOptions>({
  create: () => shotClipboardOptions(fields.value),
  update(options, transaction) {
    return transaction.effects.find(effect => effect.is(setClipboardOptions))?.value ?? options
  },
})
const includeStartBlock = StateEffect.define<number>()
const selectedStartBlock = StateField.define<number | undefined>({
  create: () => undefined,
  update(position, transaction) {
    const included = transaction.effects.find(effect => effect.is(includeStartBlock))
    return included ? included.value : transaction.selection || transaction.docChanged ? undefined : position
  },
})

const inlineBlocks = StateField.define<ShotInlineBlock[]>({
  create: () => fields.value.inlineBlocks,
  update(blocks, transaction) {
    for (const effect of transaction.effects) if (effect.is(setBlocks)) return effect.value
    return transaction.docChanged && blocks.length
      ? mapBlocks(blocks, transaction.changes, { before: transaction.startState.doc, after: transaction.newDoc })
      : blocks
  },
})
const timeBlocks = StateField.define<ShotTimeBlock[]>({
  create: () => fields.value.precisionTiming ?? [],
  update(blocks, transaction) {
    for (const effect of transaction.effects) if (effect.is(setPrecision)) return effect.value
    return mapTimeBlocks(blocks, transaction.changes, transaction.startState.doc, transaction.newDoc)
  },
})
const timingSettings = StateField.define<ShotTimingSegment[]>({
  create: () => fields.value.timingSegments,
  update(settings, transaction) {
    for (const effect of transaction.effects) if (effect.is(setTimingSegments)) return effect.value
    return settings
  },
})

const blockHistory = invertedEffects.of(transaction => {
  const effects: StateEffect<unknown>[] = []
  const blocks = transaction.startState.field(inlineBlocks)
  const overrides = transaction.startState.field(timeBlocks)
  if ((transaction.docChanged && blocks.length) || transaction.effects.some(effect => effect.is(setBlocks))) effects.push(setBlocks.of(blocks))
  if ((transaction.docChanged && overrides.length) || transaction.effects.some(effect => effect.is(setPrecision))) effects.push(setPrecision.of(overrides))
  if (transaction.docChanged || transaction.effects.some(effect => effect.is(setTimingSegments))) {
    effects.push(setTimingSegments.of(transaction.startState.field(timingSettings)))
  }
  if (transaction.effects.some(effect => effect.is(setClipboardOptions))) {
    effects.push(setClipboardOptions.of(transaction.startState.field(clipboardOptions)))
  }
  return effects
})

class TokenWidget extends WidgetType {
  constructor(readonly token: ShotTextToken, readonly selected: boolean) { super() }

  eq(other: TokenWidget) {
    return this.token.from === other.token.from && this.token.to === other.token.to
      && this.token.label === other.token.label && this.selected === other.selected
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
    icon.src = uiEmojiSources['📌']
    element.append(icon, document.createElement('span'))
    this.updateDOM(element)
    return element
  }

  updateDOM(element: HTMLElement) {
    const { token, selected } = this
    element.className = 'shot-editor-token manual-reference' + (selected ? ' is-selected' : '')
    element.dataset.tokenStart = String(token.from)
    element.setAttribute('aria-label', '选择素材 ' + token.label)
    element.lastElementChild!.textContent = token.label
    return true
  }
}

class PrecisionWidget extends WidgetType {
  constructor(
    readonly lineStart: number,
    readonly label: string,
    readonly selected: boolean,
    readonly firstFrame = false,
  ) { super() }

  eq(other: PrecisionWidget) {
    return this.lineStart === other.lineStart && this.label === other.label && this.selected === other.selected && this.firstFrame === other.firstFrame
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
  return state.selection.ranges.some(range => (range.from < position || (range.from === position && included === position)) && range.to > position)
}

function makeDecorations(input: TokenSource, state: EditorState) {
  const marks = input.marks.map(mark => Decoration.mark({
    class: mark.className,
  }).range(mark.from, mark.to))
  const tokens = input.tokens.map(token => Decoration.replace({
    widget: new TokenWidget(token, state.selection.ranges.some(range => range.from <= token.from && range.to >= token.to)),
  }).range(token.from, token.to))
  const durations = input.precision.map(row => {
    const selected = input.activePrecisionLine === row.lineStart || timingBlockSelected(state, row.lineStart)
    const label = shotTimingLabel({ startTenths: row.requestedStartTenths, tenths: row.requestedTenths, camera: row.camera }, true)
    return Decoration.widget({
      widget: new PrecisionWidget(row.lineStart, label, selected), side: -1, block: true,
    }).range(row.lineStart)
  })
  if (input.firstFrame) {
    const selected = input.activePrecisionLine === 0 || timingBlockSelected(state, 0)
    durations.push(Decoration.widget({
      widget: new PrecisionWidget(0, '首帧', selected, true), side: -1, block: true,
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
  const effects: StateEffect<unknown>[] = [updateSource.of(current), setBlocks.of(fields.value.inlineBlocks), setPrecision.of(fields.value.precisionTiming ?? []), setTimingSegments.of(fields.value.timingSegments)]
  effects.push(setClipboardOptions.of(shotClipboardOptions(fields.value)))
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
      selectedStartBlock, clipboardOptions, decorated, inlineBlocks, timeBlocks, timingSettings, blockHistory, history(), drawSelection(), textSelection, EditorView.lineWrapping, EditorState.tabSize.of(4),
      EditorState.transactionExtender.of(transaction => {
        if (!transaction.docChanged || !transaction.isUserEvent('delete') || transaction.effects.some(effect => effect.is(setPrecision))) return null
        const before = transaction.startState.doc
        const after = transaction.newDoc
        const retained = new Map<number, ShotTimeBlock>()
        const previous = transaction.startState.field(timeBlocks)
        transaction.changes.iterChangedRanges((from, to, start, end) => {
          if (from === to || start !== end) return
          const line = before.lineAt(from)
          const row = transaction.startState.field(decorated).input.precision.find(row => row.lineStart === line.from)
          if (!row) return
          const target = after.lineAt(start)
          const empty = !target.text.trim()
          if (to > line.to ? from > row.position : !empty) return
          const existing = previous.find(block => block.lineStart === line.from)
          if (!existing) return
          retained.set(target.from, { ...existing, lineStart: target.from, keepOnEmpty: empty ? true : existing.keepOnEmpty })
        })
        if (!retained.size) return null
        const next = new Map(transaction.state.field(timeBlocks).map(block => [block.lineStart, block]))
        for (const [lineStart, block] of retained) next.set(lineStart, block)
        return { effects: setPrecision.of([...next.values()].sort((a, b) => a.lineStart - b.lineStart)) }
      }),
      EditorState.transactionExtender.of(transaction => {
        if (!transaction.docChanged || transaction.effects.some(effect => effect.is(setTimingSegments))) return null
        const before = transaction.startState
        const settings = before.field(timingSettings)
        const blocks = before.field(inlineBlocks)
        const usePositions = props.presetEditor || blocks.some(block => block.kind === 'preset-timing')
        if (!usePositions && !settings.some(config => config.kind === 'dialogue' && config.toneText !== undefined)) return null

        const current = resolveTimingSegments(before.doc.toString(), props.timingCharacterNames, settings, blocks)
        const next = resolveTimingSegments(transaction.newDoc.toString(), props.timingCharacterNames, usePositions ? [] : settings, transaction.state.field(inlineBlocks))
        if (usePositions) {
          const byEnd = new Map(current.flatMap(piece => {
            const end = transaction.changes.mapPos(piece.end, 1)
            return transaction.changes.mapPos(piece.start, -1) < end ? [[end, piece] as const] : []
          }))
          return { effects: setTimingSegments.of(next.map(piece => {
            const prior = byEnd.get(piece.end)
            if (prior?.config.kind !== piece.kind) return piece.config
            const config = { ...prior.config, sourceText: piece.sourceText }
            if (config.kind === 'dialogue' && prior.sourceTone?.text !== piece.sourceTone?.text) config.toneText = undefined
            return config
          })) }
        }

        // A manual edit to a source tone replaces any previously saved separate tone.
        const tones = new Map(next.filter(piece => piece.kind === 'dialogue').map(piece => [piece.end, piece.sourceTone?.text]))
        const changed = new Set(current.filter(piece => piece.config.kind === 'dialogue' && piece.config.toneText !== undefined
          && piece.sourceTone?.text !== tones.get(transaction.changes.mapPos(piece.end, 1))).map(piece => piece.id))
        return changed.size ? { effects: setTimingSegments.of(settings.map(config =>
          config.kind === 'dialogue' && changed.has(config.id) ? { ...config, toneText: undefined } : config)) } : null
      }),
      EditorView.contentAttributes.of({ 'aria-label': props.presetEditor ? '预设片段正文' : '分镜正文', spellcheck: 'false' }),
      placeholder(props.presetEditor ? '输入预设正文，在行首输入 @ 可添加镜头块。' : '输入或粘贴分镜正文，建议控制在 40～120 字。点击“识别”可匹配本集角色。'),
      keymap.of([{ key: 'Backspace', run: view => {
        const { ranges, main } = view.state.selection
        if (ranges.length !== 1 || !main.empty) return false
        const line = view.state.doc.lineAt(main.head)
        if (main.head !== 0 && line.text.trim()) return false
        const row = view.state.field(decorated).input.precision.find(row => row.lineStart === line.from)
        if (!row) return false
        removeTimeBlock(row.lineStart)
        return true
      } }, { key: 'Enter', run: view => {
        const range = view.state.selection.main
        const token = view.state.field(decorated).input.tokens.find(token => token.from === range.from && token.to === range.to)
        if (!token) return false
        const anchor = view.dom.querySelector<HTMLElement>('[data-token-start="' + token.from + '"]')
        if (!anchor) return false
        openToken(token, anchor)
        return true
      } }, ...defaultKeymap, ...historyKeymap]),
      EditorView.updateListener.of(update => {
        if (!props.presetEditor && (update.selectionSet || update.docChanged)) hasSelection.value = !update.state.selection.main.empty
        if (!update.transactions.some(transaction => transaction.annotation(Transaction.addToHistory) !== false)) return
        const text = update.state.doc.toString()
        const blocks = update.state.field(inlineBlocks)
        const overrides = update.state.field(timeBlocks)
        const settings = update.state.field(timingSettings)
        const timingChanged = settings !== update.startState.field(timingSettings)
        const options = update.state.field(clipboardOptions)
        const optionsChanged = options !== update.startState.field(clipboardOptions)
        if (update.docChanged || blocks !== update.startState.field(inlineBlocks) || overrides !== update.startState.field(timeBlocks) || timingChanged || optionsChanged) {
          emit('update:modelValue', documentForDetail({
            ...options, text, inlineBlocks: blocks, precisionTiming: overrides, timingSegments: settings,
          }, props.timingCharacterNames, true))
        }
        if (update.docChanged && update.transactions.some(transaction => transaction.isUserEvent('input.type'))) {
          const { head, empty } = update.state.selection.main
          update.changes.iterChanges((_from, _to, from, to, inserted) => {
            if (empty && head === to && /^[@＠]$/.test(inserted.toString())) openInsertion(update.view, from, to)
          })
        }
      }),
      EditorView.domEventHandlers({
        paste(event, view) {
          if (props.presetEditor) return false
          const data = readShotClipboard(event.clipboardData?.getData('text/plain') ?? '')
          if (!data) return false
          event.preventDefault()
          if (typeof data === 'string') notify.warning(data === 'unsupported' ? '此分镜源码版本暂不支持' : '分镜源码格式无效')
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
    saveReference(true)
    return
  }
  const token = editor.state.field(decorated).input.tokens.find(token => token.from === Number(anchor.dataset.tokenStart))
  if (token) openToken(token, anchor)
}

function openToken(token: ShotTextToken, anchor: HTMLElement) {
  closeToken()
  editor!.dispatch({ selection: { anchor: token.from, head: token.to } })
  activeToken.value = { token, anchor }
  referenceQuery.value = token.label
  referenceFilter.value = ''
  showReferencePrefix.value = !editor!.state.field(inlineBlocks).some(block =>
    block.kind === 'reference' && block.from === token.from && block.showPrefix === false)
  void focusPopover()
}

async function focusPopover(onlyIfOutside = false) {
  await nextTick()
  if (onlyIfOutside && popoverContent.value?.contains(document.activeElement)) return
  if (activePrecision.value) popoverContent.value?.focus({ preventScroll: true })
  else if (activeToken.value || (insertion.value && !props.presetEditor)) referenceInput.value?.focus()
  else if (insertion.value) popoverContent.value?.querySelector<HTMLButtonElement>('.shot-insert-options button:not(:disabled)')?.focus()
}

function focusNeighbor(event: Event, offset: -1 | 1) {
  const buttons = Array.from(popoverContent.value!.querySelectorAll<HTMLButtonElement>('.shot-token-options button:not(:disabled)'))
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  buttons[index + offset]?.focus()
}

function closeToken(focus = false) {
  const field = document.activeElement
  if (activePrecision.value && (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && popoverContent.value?.contains(field)) {
    field.blur()
  }
  activeToken.value = undefined
  activePrecision.value = undefined
  insertion.value = undefined
  if (focus) editor?.focus()
}

function abandonBlock() {
  const timing = activePrecision.value
  activePrecision.value = undefined
  closeToken(true)
  if (!timing || !editor) return
  while (undoDepth(editor.state) > timing.initialUndoDepth) undo(editor)
}

function saveReferenceOnFocusOut(event: FocusEvent) {
  if (!activeToken.value || !(event.target as HTMLElement).closest('.shot-reference-editor')) return
  if (event.relatedTarget instanceof Node && popoverContent.value?.contains(event.relatedTarget)) return
  saveReference()
}

watchEffect(onCleanup => {
  if (!activeToken.value && !insertion.value && !activePrecision.value) return
  const closeOnOutsideClick = (event: PointerEvent) => {
    const target = event.target as Node
    const anchor = activePrecision.value?.anchor ?? activeToken.value?.anchor
    if (anchor?.contains(target) || popoverContent.value?.contains(target)) return
    if (activeToken.value) saveReference()
    else closeToken()
  }
  document.addEventListener('pointerdown', closeOnOutsideClick)
  onCleanup(() => document.removeEventListener('pointerdown', closeOnOutsideClick))
})

function savePrecision(edited: ResolvedTimingSegment[], extras: ShotTimingRow['extras']) {
  const row = activeTimingRow.value
  if (!row) return
  const view = editor!
  const { lineStart, end } = row
  const updates = new Map(edited.map(piece => [piece.start, { ...piece.config }]))
  const settings = segments.value.map(piece => updates.get(piece.start) ?? piece.config)
  const inline = view.state.field(inlineBlocks).map(block => {
    const update = updates.get(block.from)
    return block.kind === 'dialogue' && update?.kind === 'dialogue' ? { ...block, speechRate: update.speechRate } : block
  })
  const extraByLine = new Map(extras.map(extra => [extra.lineStart, extra.tenths]))
  const overrides = view.state.field(timeBlocks).flatMap(block => {
    if (block.lineStart < lineStart || block.lineStart > end) return [block]
    const tenths = extraByLine.get(block.lineStart)
    return [{ ...block, tenths: tenths || undefined }]
  })
  view.dispatch({
    effects: [setTimingSegments.of(settings), setBlocks.of(inline), setPrecision.of(overrides)],
    annotations: isolateHistory.of('full'),
  })
}

function saveDialogueNotes(segmentStart: number, text: string) {
  const view = editor!
  const updated = editDialogueNotes({
    text: view.state.doc.toString(),
    inlineBlocks: view.state.field(inlineBlocks),
    precisionTiming: view.state.field(timeBlocks),
    timingSegments: view.state.field(timingSettings),
  }, props.timingCharacterNames, segments.value, segment => segment.start === segmentStart ? text : undefined)
  if (!updated) return
  view.dispatch({
    changes: updated.changes,
    effects: [setTimingSegments.of(updated.timingSegments), setBlocks.of(updated.inlineBlocks ?? []), setPrecision.of(updated.precisionTiming ?? [])],
    annotations: isolateHistory.of('full'),
  })
}

function saveShotCamera(camera?: ShotCameraSettings) {
  const row = activeTimingRow.value
  if (!row) return
  const view = editor!
  const overrides = view.state.field(timeBlocks)
  const current = overrides.find(block => block.lineStart === row.lineStart)
  if (camera?.text === current?.camera?.text && SHOT_CAMERA_GROUPS.every(({ key }) => camera?.[key] === current?.camera?.[key])) return
  const next = overrides.filter(block => block.lineStart !== row.lineStart)
  next.push({ ...current, lineStart: row.lineStart, camera })
  view.dispatch({ effects: setPrecision.of(next.sort((a, b) => a.lineStart - b.lineStart)), annotations: isolateHistory.of('full') })
}

function removeTimeBlock(lineStart: number) {
  const view = editor!
  const next = view.state.field(timeBlocks).flatMap(block => {
    if (block.lineStart !== lineStart) return [block]
    if (block.firstFrame && block.tenths === undefined && !block.camera) return []
    return [{ ...block, firstFrame: undefined, hidden: true as const }]
  })
  view.dispatch({ effects: setPrecision.of(next), annotations: isolateHistory.of('full') })
  closeToken(true)
}

function toggleFirstFrame(enabled: boolean) {
  const view = editor!
  closeToken(true)
  const overrides = view.state.field(timeBlocks).map(block => block.lineStart === 0
    ? { ...block, firstFrame: enabled ? true as const : undefined, keepOnEmpty: true as const } : block)
  view.dispatch({ effects: setPrecision.of(overrides), annotations: isolateHistory.of('full') })
}

function detachToken() {
  const { token } = activeToken.value!
  replaceRange(token, token.label)
}

function saveReference(focus = false) {
  const { token } = activeToken.value!
  const originalPrefix = !editor!.state.field(inlineBlocks).some(block =>
    block.kind === 'reference' && block.from === token.from && block.showPrefix === false)
  if (!referenceName.value || (referenceName.value === token.label && showReferencePrefix.value === originalPrefix)) {
    closeToken(focus)
    return
  }
  insertReference(referenceName.value, token, showReferencePrefix.value, focus)
}

function openInsertion(view: EditorView, from: number, to: number) {
  const { doc } = view.state
  const line = doc.lineAt(from)
  const overrides = view.state.field(timeBlocks)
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
  const { to } = insertion.value!
  const previous = view.state.field(timeBlocks)
  const insert = to < view.state.doc.line(1).to || previous[0]?.lineStart === 0 ? '\n' : ''
  const changes = view.state.changes({ from: 0, to, insert })
  const overrides: ShotTimeBlock[] = [{ lineStart: 0, firstFrame: true }, ...previous.map(block => ({
    ...block, lineStart: block.lineStart === 0 ? insert.length : changes.mapPos(block.lineStart, 1),
  }))]
  view.dispatch({ changes, effects: setPrecision.of(overrides), selection: { anchor: 0 }, annotations: isolateHistory.of('full') })
  closeToken(true)
}

function insertPreset(preset: ShotPreset) {
  const range = insertion.value?.presetLine
  if (!range) return
  const view = editor!
  const { doc } = view.state
  const text = preset.content
  const changes = view.state.changes({ ...range, insert: text })
  const after = changes.apply(doc)
  const previous = view.state.field(inlineBlocks).flatMap(block => {
    if (block.kind !== 'preset-timing' || block.to <= range.from || block.from >= range.to) return [block]
    // A nested insertion on a blank line keeps the two outer fragments separate from the new preset.
    const fragments = [{ ...block, to: range.from }, { ...block, from: range.to }]
    return fragments.filter(fragment => fragment.from < fragment.to)
  })
  const blocks = mapBlocks(previous, changes, { before: doc, after })
  blocks.push({ kind: 'preset-timing', from: range.from, to: range.from + text.length })
  blocks.sort((a, b) => a.from - b.from)

  const previousDurations = view.state.field(timeBlocks)
  const existing = previousDurations.find(block => block.lineStart === range.from)
  const firstPresetBlock = preset.precisionTiming?.find(block => block.lineStart === 0)
  const otherDurations = previousDurations.filter(block => block.lineStart !== range.from)
  const durations = mapTimeBlocks(otherDurations, changes, doc, after)
  if (existing) durations.push({ ...existing, tenths: firstPresetBlock?.tenths ?? existing.tenths, camera: firstPresetBlock?.camera ?? existing.camera })
  for (const block of preset.precisionTiming ?? []) {
    if (block.tenths !== undefined && (block.lineStart !== 0 || !existing))
      durations.push({ lineStart: range.from + block.lineStart, tenths: block.tenths, hidden: true })
  }
  durations.sort((a, b) => a.lineStart - b.lineStart)

  // Position matching keeps repeated text from borrowing another occurrence's settings.
  const byStart = new Map(segments.value.filter(piece => piece.start < range.from || piece.start >= range.to)
    .map(piece => [changes.mapPos(piece.start, 1), piece.config]))
  for (const piece of resolveTimingSegments(text, [], preset.timingSegments, [])) {
    byStart.set(range.from + piece.start, { ...piece.config, id: createId(piece.config.kind) })
  }
  const settings = resolveTimingSegments(after.toString(), props.timingCharacterNames, [], blocks).map(piece => {
    const saved = byStart.get(piece.start)
    return saved?.kind === piece.kind ? { ...saved, sourceText: piece.sourceText } : piece.config
  })
  view.dispatch({ changes, selection: { anchor: range.from + text.length },
    effects: [setBlocks.of(blocks), setPrecision.of(durations), setTimingSegments.of(settings)],
    annotations: isolateHistory.of('full'), userEvent: 'input',
  })
  closeToken(true)
}

function startPrecision() {
  const view = editor!
  const { from, to, timeLineStart } = insertion.value!
  const changes = view.state.changes({ from, to })
  const lineStart = timeLineStart!
  const previous = view.state.field(timeBlocks)
  const existing = previous.find(block => block.lineStart === lineStart)
  const overrides: ShotTimeBlock[] = [...previous.filter(block => block.lineStart !== lineStart),
    { ...existing, lineStart, hidden: undefined, keepOnEmpty: true }]
  overrides.sort((a, b) => a.lineStart - b.lineStart)
  view.dispatch({ changes, effects: setPrecision.of(overrides).map(changes)!, annotations: isolateHistory.of('full') })
  closeToken(true)
}

function insertReference(name: string, range: { from: number; to: number } = insertion.value!, showPrefix = true, focus = true) {
  const text = '[' + name + ']'
  const block: ShotInlineBlock = { kind: 'reference', from: range.from, to: range.from + text.length }
  if (!showPrefix) block.showPrefix = false
  replaceRange(range, text, block, focus)
}

function selectionContent(state: EditorState, { from, to }: { from: number; to: number }): EditorProjection {
  const blocks = state.field(inlineBlocks)
  return {
    text: state.sliceDoc(from, to),
    inlineBlocks: blocks.flatMap(block => {
      if (block.kind === 'preset-timing' && block.to > from && block.from < to) {
        const start = Math.max(from, block.from)
        const end = Math.min(to, block.to)
        return state.sliceDoc(start, end).trim() ? [{ ...block, from: start - from, to: end - from }] : []
      }
      return from <= block.from && block.to <= to ? [{ ...block, from: block.from - from, to: block.to - from }] : []
    }).sort((a, b) => a.from - b.from),
    precisionTiming: state.field(timeBlocks).flatMap(block =>
      timingBlockSelected(state, block.lineStart) ? [{ ...block, lineStart: block.lineStart - from }] : []),
    timing: resolveTimingSegments(state.doc.toString(), props.timingCharacterNames, state.field(timingSettings), blocks).flatMap(piece => {
      if (from > piece.start || to < piece.end) return []
      return [{ from: piece.start - from, to: piece.end - from, config: piece.config }]
    }),
  }
}

const editingSource = ref(false)
const sourceDraft = ref('')
const sourceError = ref('')

function sourceJson(document: ShotDocument) {
  return JSON.stringify(document, (key, value) => key === 'id' ? undefined : value, 2)
}

function openSource() {
  sourceDraft.value = sourceJson(props.modelValue)
  sourceError.value = ''
  editingSource.value = true
}

function applySource() {
  sourceError.value = ''
  const data = readShotClipboard(sourceDraft.value, message => { sourceError.value = message })
  if (!data || typeof data === 'string' || data.format !== 'script2prompt/shot-detail') {
    sourceError.value ||= data === 'unsupported' ? '此分镜源码版本暂不支持' : '请填写完整的分镜 JSON，检查格式、节点类型和字段值。'
    return
  }
  if (pasteShotContent(editor!, data, true)) editingSource.value = false
  else sourceError.value = '请检查自定义时长片段的边界，每个片段应对应完整的演出或台词。'
}

function copySource() {
  if (!editor) return
  const { state } = editor
  const range = state.selection.main
  const data = range.empty ? props.modelValue : createShotDocument(selectionContent(state, range))
  return { text: sourceJson(data), fragment: !range.empty }
}

function revealReference(from: number, to: number) {
  if (!editor) return
  editor.dispatch({
    selection: { anchor: from, head: to },
    effects: EditorView.scrollIntoView(from, { y: 'center' }),
  })
  editor.focus()
}

defineExpose({ hasSelection, copySource, openSource, revealReference })

function hasCustomTiming(config: ShotTimingSegment) {
  return config.kind === 'dialogue'
    ? config.speechRate !== 'medium' || config.durationTenths !== undefined || Boolean(config.voiceCharacterId || config.toneText || config.tonePresets?.length)
    : config.shotCount !== 1 || config.secondsPerShot !== 2
}

function pasteShotContent(view: EditorView, data: ShotClipboardData, replaceAll = false) {
  const { state } = view
  const { doc } = state
  const { from, to } = replaceAll ? { from: 0, to: doc.length } : state.selection.main
  const previousBlocks = replaceAll ? [] : state.field(inlineBlocks)
  const previousDurations = replaceAll ? [] : state.field(timeBlocks)
  const importOptions = data.format === 'script2prompt/shot-detail' && (replaceAll || (doc.length === 0 && previousDurations.length === 0))
    ? data.options : undefined
  const retainsFirstFrame = hasFirstFrame(previousDurations) && !timingBlockSelected(state, 0)
  if (hasFirstFrame(data.precisionTiming)) {
    if (from !== 0) {
      notify.warning('含首帧的片段只能粘贴到正文开头')
      return
    }
    if (retainsFirstFrame) {
      notify.warning('当前分镜已有首帧')
      return
    }
  } else if (from === 0 && retainsFirstFrame && data.precisionTiming[0]?.lineStart === 0) {
    notify.warning('请在首帧下方粘贴普通镜头块')
    return
  }
  const startsLine = doc.lineAt(from).from === from
  const endsLine = doc.lineAt(to).to === to
  const keepLineBoundaries = data.precisionTiming.length > 0 || data.timing.some(piece => hasCustomTiming(piece.config))
  const keepExistingEmptyBlock = from === to && startsLine && endsLine && previousDurations.some(block => block.lineStart === from)
  const prefix = keepLineBoundaries && !startsLine
    && (!data.text.startsWith('\n') || data.precisionTiming.some(block => block.lineStart === 0)) ? '\n' : ''
  const suffix = keepLineBoundaries && (!endsLine || keepExistingEmptyBlock) && !data.text.endsWith('\n') ? '\n' : ''
  const offset = from + prefix.length
  const changes = state.changes({ from, to, insert: prefix + data.text + suffix })
  const after = changes.apply(doc)
  const text = after.toString()
  const incomingBlocks = data.inlineBlocks.map(block => ({ ...block, from: offset + block.from, to: offset + block.to }))
  const replacesPreset = incomingBlocks.some(block => block.kind === 'preset-timing')
  const blocks = mapBlocks(previousBlocks.flatMap(block => {
    if (!replacesPreset || block.kind !== 'preset-timing' || block.to <= from || block.from >= to) return [block]
    return [{ ...block, to: from }, { ...block, from: to }].filter(part => part.from < part.to)
  }), changes, { before: doc, after })
  blocks.push(...incomingBlocks)
  blocks.sort((a, b) => a.from - b.from)

  const retainedDurations = mapTimeBlocks(previousDurations.filter(block =>
    !timingBlockSelected(state, block.lineStart)), changes, doc, after)
  const durations = new Map(retainedDurations.map(block => [block.lineStart, block]))
  for (const block of data.precisionTiming) {
    const lineStart = offset + block.lineStart
    durations.set(lineStart, { ...block, lineStart })
  }

  const names = props.timingCharacterNames
  const segmentKey = (start: number, end: number, kind: ShotTimingSegment['kind']) => `${start}:${end}:${kind}`
  let parsed = resolveTimingSegments(text, names, [], blocks)
  const known = new Set(parsed.map(piece => segmentKey(piece.start, piece.end, piece.kind)))
  // A complete dialogue remains dialogue even when its speaker is missing from the destination library.
  const blockCount = blocks.length
  for (const piece of data.timing) {
    const start = offset + piece.from
    const end = offset + piece.to
    if (piece.config.kind !== 'dialogue' || known.has(segmentKey(start, end, 'dialogue'))
      || blocks.some(block => block.kind === 'dialogue' && start < block.to && block.from < end)) continue
    blocks.push({ kind: 'dialogue', from: start, to: end, speechRate: piece.config.speechRate })
  }
  if (blocks.length !== blockCount) {
    blocks.sort((a, b) => a.from - b.from)
    parsed = resolveTimingSegments(text, names, [], blocks)
  }
  const existing = replaceAll ? [] : resolveTimingSegments(doc.toString(), names, state.field(timingSettings), previousBlocks)
  const settingsByPosition = new Map(existing.filter(piece => piece.end <= from || piece.start >= to).map(piece => [
    segmentKey(changes.mapPos(piece.start, 1), changes.mapPos(piece.end, -1), piece.kind), piece.config,
  ]))
  const settingsByEnd = new Map(existing.filter(piece => piece.end > to && piece.start < to).map(piece => [
    `${changes.mapPos(piece.end, -1)}:${piece.kind}`, piece.config,
  ]))
  const incomingTiming = new Map(data.timing.map(piece => [segmentKey(offset + piece.from, offset + piece.to, piece.config.kind), piece.config]))
  const settings = parsed.map(piece => {
    const key = segmentKey(piece.start, piece.end, piece.kind)
    const imported = incomingTiming.get(key)
    if (imported) {
      incomingTiming.delete(key)
      return { ...imported, id: importOptions ? imported.id : createId(imported.kind), sourceText: piece.sourceText }
    }
    const prior = settingsByPosition.get(key) ?? settingsByEnd.get(`${piece.end}:${piece.kind}`)
    return prior ? { ...prior, sourceText: piece.sourceText } : piece.config
  })
  if ([...incomingTiming.values()].some(hasCustomTiming)) {
    notify.warning('粘贴位置会改变片段的计时边界，请在独立正文行粘贴')
    return
  }
  const choices = new Set(props.referenceChoices?.())
  const voices = new Set(props.voices.map(voice => voice.id))
  const missing = new Set(data.inlineBlocks.filter(block => block.kind === 'reference')
    .map(block => data.text.slice(block.from + 1, block.to - 1)).filter(name => !choices.has(name)))
  const missingVoice = data.timing.some(({ config }) => config.kind === 'dialogue' && config.voiceCharacterId && !voices.has(config.voiceCharacterId))
  const effects: StateEffect<unknown>[] = [setBlocks.of(blocks), setPrecision.of([...durations.values()].sort((a, b) => a.lineStart - b.lineStart)), setTimingSegments.of(settings)]
  if (importOptions) effects.push(setClipboardOptions.of(importOptions))
  closeToken()
  view.dispatch({ changes, effects, selection: { anchor: offset + data.text.length },
    annotations: isolateHistory.of('full'), userEvent: 'input.paste' })
  view.focus()
  if (missing.size || missingVoice) notify.warning('部分引用素材或音色需要在当前项目匹配')
  return true
}

function replaceRange(range: { from: number; to: number }, text: string, block?: ShotInlineBlock, focus = true) {
  const view = editor!
  const changes = view.state.changes(text === view.state.sliceDoc(range.from, range.to) ? [] : { ...range, insert: text })
  const previous = view.state.field(inlineBlocks)
    .filter(item => !(activeToken.value && item.kind === 'reference' && item.from === range.from && item.to === range.to))
  const next = mapBlocks(previous, changes, { before: view.state.doc, after: changes.apply(view.state.doc) })
  if (block && block.from < block.to) next.push(block)
  view.dispatch({ changes, selection: { anchor: range.from + text.length },
    effects: setBlocks.of(next.sort((a, b) => a.from - b.from)), annotations: isolateHistory.of('full'), userEvent: 'input' })
  closeToken(focus)
}
</script>
