<template>
  <div ref="host" class="shot-text-editor" @mousedown="preventTokenMouseDown" @click="openClickedToken" @contextmenu.prevent="openRecommendation" />
  <span v-if="insertion || activePrecision?.recommendation" ref="insertAnchor" class="timing-popover-anchor"
    :style="insertion?.position ?? activePrecision?.recommendation?.position" aria-hidden="true" />
  <el-popover
    v-if="activePrecision || activeToken || insertion"
    :visible="true"
    :virtual-ref="activePrecision?.anchor ?? activeToken?.anchor ?? insertAnchor"
    virtual-triggering
    placement="bottom-start"
    :show-arrow="false"
    :width="activeToken || activePrecision || isDialogueEditor ? 300 : 224"
    popper-class="shot-token-popover"
    @show="focusPopover"
  >
    <div ref="popoverContent" role="dialog" :aria-label="activePrecision ? precisionPanelTitle : isDialogueEditor ? (insertion ? '添加台词' : '编辑台词') : insertion ? '插入分镜内容' : '引用内容'"
      @keydown.esc.stop.prevent="closeToken(true)">
      <PrecisionTimingFields v-if="activePrecision" :key="activePrecision.row.lineStart + precisionPanelTitle" :row="activePrecision.row" :title="precisionPanelTitle"
        :action-editable="!activePrecision.recommendation || activePrecision.recommendation.actions.length > 0"
        :remove-label="!insertion && !activePrecision.recommendation ? '删除' : undefined" :speech-rate-options="speechRateOptions"
        @confirm="confirmPrecision" @cancel="closeToken(true)" @remove="removeTimeBlock(activePrecision.row.lineStart)" />
      <template v-else-if="insertion && !isDialogueEditor">
        <el-segmented v-model="insertTab" :options="insertTabs" size="small" block
          class="shot-popover-segmented shot-insert-tabs" aria-label="插入类型" @change="focusPopover" />
        <template v-if="insertTab === 'materials'">
          <el-input ref="referenceInput" v-model="referenceQuery" class="shot-insert-search" :prefix-icon="Search" clearable
            placeholder="搜索素材" aria-label="搜索素材" @keydown.enter.stop.prevent="referenceName && insertReference(referenceName)"
            @keydown.down.prevent="popoverContent?.querySelector<HTMLButtonElement>('.shot-token-options button')?.focus()">
            <template #suffix>
              <el-button :icon="AddIcon" text :disabled="!referenceName" aria-label="添加道具" title="添加道具"
                @click="insertReference(referenceName)" />
            </template>
          </el-input>
          <div class="shot-token-options shot-insert-options" role="group" aria-label="道具">
            <button v-for="name in matchingReferences" :key="name" type="button" @click="insertReference(name)"
              @keydown.up.prevent="focusNeighbor($event, -1)" @keydown.down.prevent="focusNeighbor($event, 1)">
              <UiEmoji emoji="📌" /><span>{{ name }}</span>
            </button>
          </div>
        </template>
        <div v-else class="shot-token-options shot-insert-options" role="group" aria-label="工具"
          @keydown.up.prevent="focusNeighbor($event, -1)" @keydown.down.prevent="focusNeighbor($event, 1)">
          <button type="button" :disabled="insertion.timeLineStart === null" :title="insertion.timeLineStart === null ? '仅可在没有时间块的正文段首添加' : undefined"
            @click="startPrecision"><UiEmoji emoji="⏰" /><span>添加时长</span></button>
          <button type="button" @click="startDialogue"><UiEmoji emoji="💬" /><span>添加台词</span></button>
          <button v-for="preset in visibleShotPresets" :key="preset.id" type="button" @click="replaceRange(insertion!, preset.content)">
            <UiEmoji emoji="🎞️" /><span>{{ preset.title }}</span>
          </button>
          <button v-if="otherShotPresets.length" type="button" class="shot-insert-more" :aria-expanded="showMorePresets"
            @click="showMorePresets = !showMorePresets">
            <el-icon><ArrowDown /></el-icon><span>{{ showMorePresets ? '收起更多选项' : '展开更多选项' }}</span>
          </button>
        </div>
      </template>
      <PrecisionTimingFields v-else-if="isDialogueEditor" :key="activeToken?.token.from ?? 'new-dialogue'" :row="dialogueTimingDraft" title="台词内容" :content-id="dialogueInputId"
        :action-editable="false" :remove-label="activeToken ? '断开' : undefined" :confirm-disabled="Boolean(insertion && !dialogueEditText)" :speech-rate-options="speechRateOptions"
        @confirm="confirmDialogue" @cancel="closeToken(true)" @remove="detachToken">
        <el-input :id="dialogueInputId" ref="dialogueInput" v-model="dialogueDraft" type="textarea" :rows="4" />
      </PrecisionTimingFields>
      <div v-else-if="activeToken" class="shot-reference-editor">
        <div class="shot-reference-entry">
          <label :for="referenceInputId">引用内容</label>
          <el-input :id="referenceInputId" ref="referenceInput" v-model="referenceQuery" class="shot-insert-search joined-primary-input" :prefix-icon="Search" clearable
            placeholder="搜索素材" @input="referenceFilter = $event" @keydown.enter.stop.prevent="confirmReference"
            @keydown.down.prevent="popoverContent?.querySelector<HTMLButtonElement>('.shot-token-options button')?.focus()">
            <template #append>
              <el-button size="small" :type="showReferencePrefix ? 'primary' : 'default'" :plain="showReferencePrefix" :aria-pressed="showReferencePrefix"
                title="在分镜输出的引用前显示素材名称" @keydown.enter.stop
                @click="showReferencePrefix = !showReferencePrefix">前缀</el-button>
            </template>
          </el-input>
        </div>
        <div v-if="matchingReferences.length" class="shot-token-options shot-insert-options" role="group" aria-label="选择素材">
          <button v-for="name in matchingReferences" :key="name" type="button" :aria-pressed="name === referenceName"
            @click="referenceQuery = name" @keydown.up.prevent="focusNeighbor($event, -1)" @keydown.down.prevent="focusNeighbor($event, 1)">
            <UiEmoji emoji="📌" /><span>{{ name }}</span>
          </button>
        </div>
        <ShotBlockActions remove-label="断开" :confirm-disabled="!referenceName"
          @remove="detachToken" @cancel="closeToken(true)" @confirm="confirmReference" />
      </div>
    </div>
  </el-popover>
</template>

<script lang="ts">
import { StateEffect, type ChangeDesc, type EditorSelection } from '@codemirror/state'
import type { ShotTimeBlock, ShotInlineBlock } from '../types'

const editorSessions = new WeakMap<object, {
  text: string
  history: unknown
  selection: EditorSelection
  scrollTop: number
}>()

function mapBlocks(blocks: ShotInlineBlock[], changes: ChangeDesc) {
  const touched: { from: number; to: number }[] = []
  changes.iterChangedRanges((from, to) => touched.push({ from, to }))
  return blocks.flatMap(block => touched.some(change => change.from < block.to && change.to > block.from) ? [] : [{
    ...block, from: changes.mapPos(block.from, 1), to: changes.mapPos(block.to, -1),
  }])
}

const setBlocks = StateEffect.define<ShotInlineBlock[]>({ map: mapBlocks })
const setPrecision = StateEffect.define<ShotTimeBlock[]>({
  map: (blocks, changes) => blocks.map(block => block.lineStart === null ? block : { ...block, lineStart: changes.mapPos(block.lineStart, 1) }),
})

</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watchEffect } from 'vue'
import type { InputInstance } from 'element-plus'
import { EditorState, Prec, StateField, Transaction } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, drawSelection, keymap, placeholder, type DecorationSet } from '@codemirror/view'
import { defaultKeymap, history, historyField, historyKeymap, invertedEffects, isolateHistory, redoDepth, undoDepth } from '@codemirror/commands'
import { AddIcon, ArrowDown, Search } from '../icons'
import ShotBlockActions from './ShotBlockActions.vue'
import { parseFirstFrameText } from '../firstFrame'
import { draftShotTimeBlock, FIRST_FRAME_TIMING, precisionTimingLabel, precisionTimingRows, type PrecisionTimingRow } from '../precisionTiming'
import { shotTextTokens, type ShotTextCharacter, type ShotTextMark, type ShotTextToken } from '../shotTextTokens'
import { resolveTimingSegments } from '../timing'
import type { ActionTimingSegment, DialogueSpeechRate, ShotPreset, ShotTimingSegment } from '../types'
import { uiEmojiSources } from '../uiEmoji'
import UiEmoji from './UiEmoji.vue'
import PrecisionTimingFields from './PrecisionTimingFields.vue'

const props = defineProps<{
  historyKey: object
  modelValue: string
  characters: ShotTextCharacter[]
  timingSegments: ShotTimingSegment[]
  timingCharacterNames: string[]
  firstFrameMode: boolean
  inlineBlocks: ShotInlineBlock[]
  precisionTiming?: ShotTimeBlock[]
  shotPresets: ShotPreset[]
  referenceChoices: () => string[]
}>()
const emit = defineEmits<{
  'update-content': [text: string, blocks: ShotInlineBlock[], durations: ShotTimeBlock[], timingSegments?: ShotTimingSegment[]]
}>()
const host = ref<HTMLElement>()
const dialogueInput = ref<InputInstance>()
const referenceInput = ref<InputInstance>()
const insertAnchor = ref<HTMLElement>()
const dialogueInputId = useId()
const referenceInputId = useId()
const popoverContent = ref<HTMLElement>()
const dialogueDraft = ref('')
const speechRateDraft = ref<DialogueSpeechRate>('medium')
const speechRateOptions = [
  { label: '慢 · 5', value: 'slow' },
  { label: '中 · 6', value: 'medium' },
  { label: '快 · 7', value: 'fast' },
]
const dialogueEditText = computed(() => dialogueDraft.value.trim().replace(/\s*[\r\n]+\s*/g, ' '))
const dialogueTimingDraft = computed(() => ({
  extraTenths: 0,
  spoken: [{ from: 0, text: parseFirstFrameText(dialogueEditText.value).timingText, speechRate: speechRateDraft.value }],
}))
const activeToken = shallowRef<{ token: ShotTextToken; anchor: HTMLElement }>()
const activePrecision = shallowRef<{
  row: PrecisionTimingRow
  anchor?: HTMLElement
  recommendation?: { actions: ActionTimingSegment[]; position: { left: string; top: string } }
}>()
const precisionPanelTitle = computed(() => activePrecision.value?.recommendation ? '推荐时长' : '输出时长')
const insertion = shallowRef<{ from: number; to: number; timeLineStart: number | null; position: { left: string; top: string } }>()
const addingDialogue = ref(false)
const isDialogueEditor = computed(() => addingDialogue.value || activeToken.value?.token.kind === 'dialogue')
const insertTab = ref<'tools' | 'materials'>('tools')
const insertTabs = [{ value: 'tools', label: '工具' }, { value: 'materials', label: '素材' }]
const showMorePresets = ref(false)
const homeShotPresets = computed(() => props.shotPresets.filter(preset => preset.showOnHome))
const otherShotPresets = computed(() => props.shotPresets.filter(preset => !preset.showOnHome))
const visibleShotPresets = computed(() => showMorePresets.value ? [...homeShotPresets.value, ...otherShotPresets.value] : homeShotPresets.value)
const referenceQuery = ref('')
const referenceFilter = ref('')
const showReferencePrefix = ref(true)
const referenceName = computed(() => {
  const name = referenceQuery.value.trim()
  return /[\[\]\r\n]/.test(name) ? '' : name
})
const matchingReferences = computed(() => {
  const token = activeToken.value?.token
  const choices = props.referenceChoices()
  const available = token?.kind === 'reference' ? [...new Set([token.label, ...choices])] : choices
  const query = token ? referenceFilter.value : referenceQuery.value
  return available.filter(name => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
})
const editorText = computed(() => props.modelValue.replace(/\r\n?/g, '\n'))
const timing = computed(() => resolveTimingSegments(editorText.value, props.timingCharacterNames, props.timingSegments, props.firstFrameMode, props.inlineBlocks))
const firstFrameRange = computed(() => props.firstFrameMode ? parseFirstFrameText(editorText.value).range : null)
const source = computed(() => ({
  ...shotTextTokens(editorText.value, timing.value, props.characters, props.inlineBlocks),
  activePrecisionLine: activePrecision.value?.recommendation ? undefined : activePrecision.value?.row.lineStart,
  firstFramePosition: props.firstFrameMode && props.precisionTiming?.some(block => block.lineStart === null) ? (firstFrameRange.value?.start ?? 0) : null,
  precision: precisionTimingRows({ text: editorText.value, inlineBlocks: props.inlineBlocks, precisionTiming: props.precisionTiming, firstFrameMode: props.firstFrameMode }),
}))
let editor: EditorView | undefined
let compositionRefresh: ReturnType<typeof setTimeout> | undefined

const inlineBlocks = StateField.define<ShotInlineBlock[]>({
  create: () => props.inlineBlocks,
  update(blocks, transaction) {
    for (const effect of transaction.effects) if (effect.is(setBlocks)) return effect.value
    return transaction.docChanged && blocks.length ? mapBlocks(blocks, transaction.changes) : blocks
  },
})
const timeBlocks = StateField.define<ShotTimeBlock[]>({
  create: () => props.precisionTiming ?? [],
  update(blocks, transaction) {
    for (const effect of transaction.effects) if (effect.is(setPrecision)) return effect.value
    if (!transaction.docChanged || !blocks.length) return blocks

    const before = transaction.startState.doc
    const erased: { from: number; to: number }[] = []
    transaction.changes.iterChanges((from, to, _newFrom, _newTo, inserted) => {
      if (from < to && !inserted.length) erased.push({ from, to })
    })
    const occupied = new Set<number>()
    const next: ShotTimeBlock[] = []
    for (const block of blocks) {
      if (block.lineStart === null) {
        next.push(block)
        continue
      }
      const line = before.lineAt(block.lineStart)
      if (erased.some(change => change.from <= line.from && line.to <= change.to)) continue
      const target = transaction.newDoc.lineAt(transaction.changes.mapPos(block.lineStart, 1))
      if (occupied.has(target.from)) continue
      // On a merge, retain the first surviving time block in the paragraph.
      occupied.add(target.from)
      next.push(target.from === block.lineStart ? block : { ...block, lineStart: target.from })
    }
    return next.length === blocks.length && next.every((block, index) => block === blocks[index]) ? blocks : next
  },
})

const blockHistory = invertedEffects.of(transaction => {
  const effects: StateEffect<unknown>[] = []
  const blocks = transaction.startState.field(inlineBlocks)
  const overrides = transaction.startState.field(timeBlocks)
  if ((transaction.docChanged && blocks.length) || transaction.effects.some(effect => effect.is(setBlocks))) effects.push(setBlocks.of(blocks))
  if ((transaction.docChanged && overrides.length) || transaction.effects.some(effect => effect.is(setPrecision))) effects.push(setPrecision.of(overrides))
  return effects
})

class TokenWidget extends WidgetType {
  constructor(readonly token: ShotTextToken, readonly selected: boolean, readonly textMarks: ShotTextMark[]) { super() }

  eq(other: TokenWidget) {
    return this.token.from === other.token.from && this.token.to === other.token.to
      && this.token.label === other.token.label && this.token.emoji === other.token.emoji
      && this.token.className === other.token.className && this.token.timingId === other.token.timingId
      && this.selected === other.selected
      && this.textMarks.length === other.textMarks.length && this.textMarks.every((mark, index) => {
        const previous = other.textMarks[index]
        return mark.from === previous.from && mark.to === previous.to && mark.className === previous.className
      })
  }

  toDOM() {
    const element = document.createElement(this.token.kind === 'dialogue' ? 'span' : 'button')
    if (element instanceof HTMLButtonElement) element.type = 'button'
    else element.setAttribute('role', 'button')
    element.tabIndex = -1
    const icon = document.createElement('img')
    icon.className = 'ui-emoji shot-editor-token-icon'
    icon.alt = ''
    icon.draggable = false
    element.append(icon, document.createElement('span'))
    this.updateDOM(element)
    return element
  }

  updateDOM(element: HTMLElement) {
    const { token, selected } = this
    if ((token.kind === 'dialogue') !== (element.tagName === 'SPAN')) return false
    element.className = 'shot-editor-token ' + token.className + (selected ? ' is-selected' : '')
    element.dataset.tokenStart = String(token.from)
    if (token.timingId) element.dataset.timingId = token.timingId
    else delete element.dataset.timingId
    element.setAttribute('aria-haspopup', 'dialog')
    element.setAttribute('aria-label', (token.kind === 'dialogue' ? '编辑台词 ' : '选择素材 ') + token.label)
    element.firstElementChild!.setAttribute('src', uiEmojiSources[token.emoji])
    const label = element.lastElementChild!
    if (this.textMarks.length) {
      const boundaries = [...new Set([token.from, token.to, ...this.textMarks.flatMap(mark => [
        Math.max(token.from, mark.from), Math.min(token.to, mark.to),
      ])])].sort((a, b) => a - b)
      label.replaceChildren(...boundaries.slice(0, -1).map((from, index) => {
        const text = token.label.slice(from - token.from, boundaries[index + 1] - token.from)
        const mark = this.textMarks.find(mark => mark.from <= from && from < mark.to)
        if (!mark) return text
        const span = document.createElement('span')
        span.className = mark.className
        span.textContent = text
        return span
      }))
    } else {
      label.textContent = token.label
    }
    return true
  }

  coordsAt(element: HTMLElement, offset: number) {
    if (this.token.kind !== 'dialogue') return null
    // The two editable boundaries can be on different visual lines.
    const fragments = element.getClientRects()
    const atStart = offset === 0
    const fragment = fragments[atStart ? 0 : fragments.length - 1]
    if (!fragment) return null
    const x = atStart ? fragment.left : fragment.right
    return { left: x, right: x, top: fragment.top, bottom: fragment.bottom }
  }
}

class PrecisionWidget extends WidgetType {
  constructor(readonly lineStart: number | null, readonly label: string, readonly selected: boolean) { super() }

  eq(other: PrecisionWidget) {
    return this.lineStart === other.lineStart && this.label === other.label && this.selected === other.selected
  }

  toDOM() {
    const element = document.createElement(this.lineStart === null ? 'span' : 'button')
    if (element instanceof HTMLButtonElement) {
      element.type = 'button'
      element.setAttribute('aria-haspopup', 'dialog')
    }
    const icon = document.createElement('img')
    icon.className = 'ui-emoji shot-editor-token-icon'
    icon.src = uiEmojiSources['⏰']
    icon.alt = ''
    icon.draggable = false
    element.append(icon, document.createElement('span'))
    this.updateDOM(element)
    return element
  }

  updateDOM(element: HTMLElement) {
    const editable = this.lineStart !== null
    if (editable !== (element.tagName === 'BUTTON')) return false
    element.className = 'shot-editor-token precision-timing-token' + (this.selected ? ' is-selected' : '')
    if (editable) element.dataset.precisionLine = String(this.lineStart)
    element.setAttribute('aria-label', `${editable ? '输出时长' : '首帧时长'} ${this.label}`)
    element.lastElementChild!.textContent = this.label
    return true
  }
}

type TokenSource = typeof source.value
const updateSource = StateEffect.define<TokenSource>()
function makeDecorations(input: TokenSource, state: EditorState) {
  const marks = input.marks.map(mark => Decoration.mark({
    class: mark.className,
    attributes: mark.timingId ? { 'data-timing-id': mark.timingId } : undefined,
  }).range(mark.from, mark.to))
  const textMarks = input.marks.filter(mark => mark.className === 'script-note' || mark.className === 'script-parentheses')
  const tokens = input.tokens.map(token => Decoration.replace({
    widget: new TokenWidget(token, state.selection.ranges.some(range => range.from <= token.from && range.to >= token.to),
      token.kind === 'dialogue' ? textMarks.filter(mark => mark.from < token.to && token.from < mark.to) : []),
  }).range(token.from, token.to))
  const firstFrame = input.firstFramePosition === null ? [] : [{ ...FIRST_FRAME_TIMING, lineStart: null, position: input.firstFramePosition }]
  const durations = [...firstFrame, ...input.precision].map(row => {
    const selected = input.activePrecisionLine === row.lineStart || state.selection.ranges.some(range =>
      range.from <= row.position && row.position < range.to)
    return Decoration.widget({
      widget: new PrecisionWidget(row.lineStart, precisionTimingLabel(row, 'editor'), selected), side: -1,
    }).range(row.position)
  })
  return { input, decorations: Decoration.set([...marks, ...tokens, ...durations], true), atomic: Decoration.set(tokens, true) }
}

const decorated = StateField.define<{ input: TokenSource; decorations: DecorationSet; atomic: DecorationSet }>({
  create: state => makeDecorations(source.value, state),
  update(field, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(updateSource)) return makeDecorations(effect.value, transaction.state)
    }
    if (transaction.docChanged) {
      const mapRange = <T extends ShotTextMark>(range: T) => {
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
  const current = source.value
  if (!editor || editor.composing) return
  const text = editor.state.doc.toString()
  const effects = [updateSource.of(current), setBlocks.of(props.inlineBlocks), setPrecision.of(props.precisionTiming ?? [])]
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
      decorated, inlineBlocks, timeBlocks, blockHistory, history(), drawSelection(), textSelection, EditorView.lineWrapping, EditorState.tabSize.of(4),
      EditorView.contentAttributes.of({ 'aria-label': '分镜正文', spellcheck: 'false' }),
      placeholder('输入或粘贴分镜正文，建议控制在 40～120 字。点击“识别”可匹配本集角色。'),
      keymap.of([{ key: 'Backspace', run: view => {
        const { main, ranges } = view.state.selection
        if (!main.empty || ranges.length !== 1) return false
        const input = view.state.field(decorated).input
        const row = input.precision.find(row => row.position === main.head)
        if (row) removeTimeBlock(row.lineStart)
        else if (input.firstFramePosition === main.head) removeTimeBlock(null)
        else return false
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
        if (!update.transactions.some(transaction => transaction.annotation(Transaction.addToHistory) !== false)) return
        const text = update.state.doc.toString()
        const blocks = update.state.field(inlineBlocks)
        const overrides = update.state.field(timeBlocks)
        if (update.docChanged || blocks !== update.startState.field(inlineBlocks) || overrides !== update.startState.field(timeBlocks)) {
          emit('update-content', text, blocks, overrides)
        }
        if (update.docChanged && update.transactions.some(transaction => transaction.isUserEvent('input.type'))) {
          const { head, empty } = update.state.selection.main
          update.changes.iterChanges((_from, _to, from, to, inserted) => {
            if (empty && head === to && /^[@＠]$/.test(inserted.toString())) openInsertion(update.view, from, to)
          })
        }
      }),
      EditorView.domEventHandlers({
        compositionend() {
          clearTimeout(compositionRefresh)
          compositionRefresh = setTimeout(refreshEditor, 50)
        },
      }),
    ],
  })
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
})

function preventTokenMouseDown(event: MouseEvent) {
  if (event.button === 0 && (event.target as HTMLElement).closest('[data-token-start], [data-precision-line]')) event.preventDefault()
}

function openClickedToken(event: MouseEvent) {
  const anchor = (event.target as HTMLElement).closest<HTMLElement>('[data-token-start], [data-precision-line]')
  if (!anchor || !editor) return
  if (anchor.dataset.precisionLine !== undefined) {
    const row = source.value.precision.find(row => row.lineStart === Number(anchor.dataset.precisionLine))
    if (row) {
      closeToken()
      editor.dispatch({ selection: { anchor: row.position } })
      activePrecision.value = { row, anchor }
      void focusPopover()
    }
    return
  }
  const token = editor.state.field(decorated).input.tokens.find(token => token.from === Number(anchor.dataset.tokenStart))
  if (token) openToken(token, anchor)
}

function openRecommendation(event: MouseEvent) {
  const view = editor!
  const targetLine = (event.target as HTMLElement).closest<HTMLElement>('.cm-line')
  if (!targetLine) return
  const line = view.state.doc.lineAt(view.posAtDOM(targetLine))
  const row = draftShotTimeBlock({
    text: view.state.doc.toString(),
    inlineBlocks: view.state.field(inlineBlocks),
    firstFrameMode: props.firstFrameMode,
  }, line.from)
  if (!row) return
  const actions = timing.value.flatMap(({ start, end, config }) =>
    start >= line.from && end <= line.to && config.kind === 'action' ? [config] : [])
  if (!actions.length && !row.spoken.length) return
  row.extraTenths = Math.round(actions.reduce((sum, action) => sum + action.shotCount * action.secondsPerShot, 0) * 10)
  closeToken()
  activePrecision.value = { row, recommendation: { actions, position: { left: `${event.clientX}px`, top: `${event.clientY}px` } } }
  void focusPopover()
}

function openToken(token: ShotTextToken, anchor: HTMLElement) {
  closeToken()
  editor!.dispatch({ selection: { anchor: token.from, head: token.to } })
  activeToken.value = { token, anchor }
  if (token.kind === 'dialogue') {
    dialogueDraft.value = token.text
    const segment = timing.value.find(segment => segment.id === token.timingId)?.config
    speechRateDraft.value = segment?.kind === 'dialogue' ? segment.speechRate : 'medium'
  } else {
    referenceQuery.value = token.label
    referenceFilter.value = ''
    showReferencePrefix.value = !editor!.state.field(inlineBlocks).some(block =>
      block.kind === 'reference' && block.from === token.from && block.showPrefix === false)
  }
  void focusPopover()
}

async function focusPopover() {
  await nextTick()
  if (activePrecision.value) popoverContent.value?.querySelector<HTMLElement>('input:not(:disabled), button')?.focus()
  else if (isDialogueEditor.value) dialogueInput.value?.focus()
  else if (activeToken.value || (insertion.value && insertTab.value === 'materials')) referenceInput.value?.focus()
  else if (insertion.value) popoverContent.value?.querySelector<HTMLButtonElement>('.shot-insert-options button:not(:disabled)')?.focus()
}

function focusNeighbor(event: KeyboardEvent, offset: -1 | 1) {
  const buttons = Array.from(popoverContent.value!.querySelectorAll<HTMLButtonElement>('.shot-token-options button:not(:disabled)'))
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  buttons[index + offset]?.focus()
}

function closeToken(focus = false) {
  activeToken.value = undefined
  activePrecision.value = undefined
  insertion.value = undefined
  addingDialogue.value = false
  if (focus) editor?.focus()
}

watchEffect(onCleanup => {
  if (!activeToken.value && !insertion.value && !activePrecision.value) return
  const closeOnOutsideClick = (event: PointerEvent) => {
    const target = event.target as Node
    const anchor = activePrecision.value?.anchor ?? activeToken.value?.anchor
    if (!anchor?.contains(target) && !popoverContent.value?.contains(target)) closeToken()
  }
  document.addEventListener('pointerdown', closeOnOutsideClick)
  onCleanup(() => document.removeEventListener('pointerdown', closeOnOutsideClick))
})

function confirmPrecision(tenths: number, rates: DialogueSpeechRate[]) {
  const { row, recommendation } = activePrecision.value!
  const view = editor!
  const changedRates = new Map(row.spoken.flatMap((line, index) => line.speechRate === rates[index] ? [] : [[line.from, rates[index]] as const]))
  const inline = changedRates.size ? view.state.field(inlineBlocks).map(block => {
    const speechRate = changedRates.get(block.from)
    return block.kind === 'dialogue' && speechRate ? { ...block, speechRate } : block
  }) : view.state.field(inlineBlocks)
  if (recommendation) {
    if (tenths !== row.extraTenths || changedRates.size) {
      const { actions } = recommendation
      const originalSeconds = actions.reduce((sum, action) => sum + action.shotCount * action.secondsPerShot, 0)
      const ids = new Set(actions.map(action => action.id))
      const segments = timing.value.map(({ config }) => {
        if (tenths === row.extraTenths || config.kind !== 'action' || !ids.has(config.id)) return config
        const share = originalSeconds ? config.shotCount * config.secondsPerShot / originalSeconds : 1 / actions.length
        const secondsPerShot = tenths / 10 * share
        return { ...config, shotCount: 1, secondsPerShot, mode: secondsPerShot ? 'async' as const : 'sync' as const }
      })
      emit('update-content', view.state.doc.toString(), inline, view.state.field(timeBlocks), segments)
    }
    closeToken(true)
    return
  }
  const adding = insertion.value
  const changes = view.state.changes(adding ? { from: adding.from, to: adding.to } : [])
  const effects: StateEffect<unknown>[] = []
  const blocks = view.state.field(timeBlocks)
  if (adding) {
    const shifted = setPrecision.of(blocks).map(changes)!.value
    effects.push(setPrecision.of([...shifted, { lineStart: row.lineStart, tenths }].sort((a, b) => (a.lineStart ?? -1) - (b.lineStart ?? -1))))
  } else if (tenths !== row.extraTenths) {
    effects.push(setPrecision.of(blocks.map(block => block.lineStart === row.lineStart ? { ...block, tenths } : block)))
  }
  if (adding || changedRates.size) {
    effects.push(setBlocks.of(adding ? mapBlocks(inline, changes) : inline))
  }
  if (effects.length) view.dispatch({ changes, effects, annotations: isolateHistory.of('full') })
  closeToken(true)
}

function replaceTimeBlocks(blocks: ShotTimeBlock[]) {
  editor!.dispatch({ effects: setPrecision.of(blocks), annotations: isolateHistory.of('full') })
}

function removeTimeBlock(lineStart: number | null) {
  replaceTimeBlocks(editor!.state.field(timeBlocks).filter(block => block.lineStart !== lineStart))
  closeToken(true)
}

defineExpose({ replaceTimeBlocks })

function confirmDialogue(_tenths: number, [speechRate]: DialogueSpeechRate[]) {
  const text = dialogueEditText.value
  if (insertion.value && !text) return
  const range = insertion.value ?? activeToken.value!.token
  replaceRange(range, text, { kind: 'dialogue', from: range.from, to: range.from + text.length, speechRate })
}

function detachToken() {
  const { token } = activeToken.value!
  replaceRange(token, token.label)
}

function confirmReference() {
  if (referenceName.value) insertReference(referenceName.value, activeToken.value!.token, showReferencePrefix.value)
}

function openInsertion(view: EditorView, from: number, to: number) {
  const coordinates = view.coordsAtPos(to)
  if (!coordinates) return
  closeToken()
  referenceQuery.value = ''
  insertTab.value = 'tools'
  showMorePresets.value = false
  const { doc } = view.state
  const line = doc.lineAt(from)
  const canAddTime = !doc.sliceString(line.from, from).trim()
    && !view.state.field(timeBlocks).some(block => block.lineStart === line.from)
    && !parseFirstFrameText(doc.toString()).ranges.some(range => range.start < line.to && range.end > line.from)
  insertion.value = { from, to, timeLineStart: canAddTime ? line.from : null, position: { left: `${coordinates.left}px`, top: `${coordinates.bottom}px` } }
  void focusPopover()
}

function startPrecision() {
  const view = editor!
  const row = draftShotTimeBlock({
    text: view.state.doc.toString(),
    inlineBlocks: view.state.field(inlineBlocks),
    firstFrameMode: props.firstFrameMode,
  }, insertion.value!.timeLineStart!)
  activePrecision.value = { row }
  void focusPopover()
}

function startDialogue() {
  addingDialogue.value = true
  dialogueDraft.value = ''
  speechRateDraft.value = 'medium'
  void focusPopover()
}

function insertReference(name: string, range: { from: number; to: number } = insertion.value!, showPrefix = true) {
  const text = '[' + name + ']'
  const block: ShotInlineBlock = { kind: 'reference', from: range.from, to: range.from + text.length }
  if (!showPrefix) block.showPrefix = false
  replaceRange(range, text, block)
}

function replaceRange(range: { from: number; to: number }, text: string, block?: ShotInlineBlock) {
  const view = editor!
  const changes = view.state.changes(text === view.state.sliceDoc(range.from, range.to) ? [] : { ...range, insert: text })
  const previous = view.state.field(inlineBlocks)
    .filter(item => !(item.from === range.from && item.to === range.to && item.kind === activeToken.value?.token.kind))
  const next = mapBlocks(previous, changes)
  if (block && block.from < block.to) next.push(block)
  view.dispatch({ changes, selection: { anchor: range.from + text.length },
    effects: setBlocks.of(next.sort((a, b) => a.from - b.from)), annotations: isolateHistory.of('full'), userEvent: 'input' })
  closeToken(true)
}
</script>
