<template>
  <div ref="host" class="shot-text-editor" @mousedown="preventTokenMouseDown" @click="openClickedToken" />
  <span v-if="insertion" ref="insertAnchor" class="timing-popover-anchor" :style="insertion.position" aria-hidden="true" />
  <el-popover
    v-if="activeToken || insertion"
    :visible="true"
    :virtual-ref="activeToken?.anchor ?? insertAnchor"
    virtual-triggering
    placement="bottom-start"
    :show-arrow="false"
    :width="isDialogueEditor ? 300 : 224"
    popper-class="shot-token-popover"
    @show="focusPopover"
  >
    <div ref="popoverContent" role="dialog" :aria-label="isDialogueEditor ? (insertion ? '添加台词' : '编辑台词') : insertion ? '插入分镜内容' : '替换引用'"
      @keydown.esc.stop.prevent="closeToken(true)">
      <template v-if="insertion && !isDialogueEditor">
        <el-segmented v-model="insertTab" :options="insertTabs" size="small" block
          class="shot-insert-tabs" aria-label="插入类型" />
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
        <div v-else class="shot-token-options shot-insert-options" role="group" aria-label="工具">
          <button type="button" disabled title="时长工具待完善"><span>添加时长</span></button>
          <button type="button" @click="startDialogue"><UiEmoji emoji="💬" /><span>添加台词</span></button>
        </div>
      </template>
      <template v-else-if="isDialogueEditor">
        <label class="shot-token-popover-label" :for="dialogueInputId">台词内容</label>
        <el-input :id="dialogueInputId" ref="dialogueInput" v-model="dialogueDraft" type="textarea" :rows="4"
          @keydown.ctrl.enter.prevent="confirmDialogue" @keydown.meta.enter.prevent="confirmDialogue" />
        <div class="shot-dialogue-timing">
          <span class="shot-token-popover-label" :id="speechRateLabelId">台词语速</span>
          <el-segmented v-model="speechRateDraft" :aria-labelledby="speechRateLabelId" :options="speechRateOptions" size="small" block />
        </div>
        <div class="timing-config-result" aria-live="polite">
          发音 {{ dialogueTiming.articulationSeconds.toFixed(1) }} 秒 + 停顿 {{ dialogueTiming.pauseSeconds.toFixed(1) }} 秒 = {{ dialogueTiming.totalSeconds.toFixed(1) }} 秒
        </div>
        <div class="shot-token-popover-actions">
          <el-button size="small" @click="closeToken(true)">取消</el-button>
          <el-button size="small" type="primary" :disabled="Boolean(insertion && !dialogueEditText)" @click="confirmDialogue">确认</el-button>
        </div>
      </template>
      <div v-else-if="activeToken" class="shot-token-options" role="group" aria-label="选择素材">
        <button type="button" @click="replaceToken(activeToken.token.label)" @keydown.down.prevent="focusNeighbor($event, 1)">
          <span>取消引用</span>
        </button>
        <button v-for="option in options" :key="option.value" type="button" :aria-pressed="option.value === activeToken.token.text"
          @click="replaceToken(option.value)" @keydown.up.prevent="focusNeighbor($event, -1)" @keydown.down.prevent="focusNeighbor($event, 1)">
          <UiEmoji emoji="📌" />
          <span>{{ option.label }}</span>
        </button>
      </div>
    </div>
  </el-popover>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watchEffect } from 'vue'
import type { InputInstance } from 'element-plus'
import { EditorState, Prec, StateEffect, StateField, Transaction, type ChangeDesc } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, drawSelection, keymap, placeholder, type DecorationSet } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, invertedEffects, isolateHistory } from '@codemirror/commands'
import { AddIcon, Search } from '../icons'
import { shotTextTokens, type ShotTextCharacter, type ShotTextMark, type ShotTextToken } from '../shotTextTokens'
import { analyzeDialogueTiming, resolveTimingSegments } from '../timing'
import type { DialogueSpeechRate, ShotInlineBlock, ShotTimingSegment } from '../types'
import { uiEmojiSources } from '../uiEmoji'
import UiEmoji from './UiEmoji.vue'

const props = defineProps<{
  modelValue: string
  characters: ShotTextCharacter[]
  timingSegments: ShotTimingSegment[]
  timingCharacterNames: string[]
  firstFrameMode: boolean
  inlineBlocks: ShotInlineBlock[]
  referenceChoices: () => string[]
}>()
const emit = defineEmits<{
  'update-content': [text: string, blocks: ShotInlineBlock[]]
}>()
const host = ref<HTMLElement>()
const dialogueInput = ref<InputInstance>()
const referenceInput = ref<InputInstance>()
const insertAnchor = ref<HTMLElement>()
const dialogueInputId = useId()
const speechRateLabelId = useId()
const popoverContent = ref<HTMLElement>()
const dialogueDraft = ref('')
const speechRateDraft = ref<DialogueSpeechRate>('medium')
const speechRateOptions = [
  { label: '慢 · 5', value: 'slow' },
  { label: '中 · 6', value: 'medium' },
  { label: '快 · 7', value: 'fast' },
]
const dialogueEditText = computed(() => dialogueDraft.value.trim().replace(/\s*[\r\n]+\s*/g, ' '))
const dialogueTiming = computed(() => analyzeDialogueTiming(dialogueEditText.value, speechRateDraft.value))
const activeToken = shallowRef<{ token: ShotTextToken; anchor: HTMLElement }>()
const insertion = shallowRef<{ from: number; to: number; position: { left: string; top: string } }>()
const addingDialogue = ref(false)
const isDialogueEditor = computed(() => addingDialogue.value || activeToken.value?.token.kind === 'dialogue')
const insertTab = ref<'materials' | 'tools'>('materials')
const insertTabs = [{ value: 'materials', label: '素材' }, { value: 'tools', label: '工具' }]
const referenceQuery = ref('')
const referenceName = computed(() => {
  const name = referenceQuery.value.trim()
  return /[\[\]\r\n]/.test(name) ? '' : name
})
const matchingReferences = computed(() => props.referenceChoices().filter(name =>
  name.toLocaleLowerCase().includes(referenceQuery.value.trim().toLocaleLowerCase())))
const options = ref<{ value: string; label: string }[]>([])
const editorText = computed(() => props.modelValue.replace(/\r\n?/g, '\n'))
const timing = computed(() => resolveTimingSegments(editorText.value, props.timingCharacterNames, props.timingSegments, props.firstFrameMode, props.inlineBlocks))
const source = computed(() => shotTextTokens(editorText.value, timing.value, props.characters, props.inlineBlocks))
let editor: EditorView | undefined
let compositionRefresh: ReturnType<typeof setTimeout> | undefined

function mapBlocks(blocks: ShotInlineBlock[], changes: ChangeDesc) {
  const touched: { from: number; to: number }[] = []
  changes.iterChangedRanges((from, to) => touched.push({ from, to }))
  return blocks.flatMap(block => touched.some(change => change.from < block.to && change.to > block.from) ? [] : [{
    ...block, from: changes.mapPos(block.from, 1), to: changes.mapPos(block.to, -1),
  }])
}

const setBlocks = StateEffect.define<ShotInlineBlock[]>({ map: mapBlocks })
const inlineBlocks = StateField.define<ShotInlineBlock[]>({
  create: () => props.inlineBlocks,
  update(blocks, transaction) {
    for (const effect of transaction.effects) if (effect.is(setBlocks)) return effect.value
    return transaction.docChanged && blocks.length ? mapBlocks(blocks, transaction.changes) : blocks
  },
})
const blockHistory = invertedEffects.of(transaction => {
  const previous = transaction.startState.field(inlineBlocks)
  return (transaction.docChanged && previous.length) || transaction.effects.some(effect => effect.is(setBlocks))
    ? [setBlocks.of(previous)] : []
})

class TokenWidget extends WidgetType {
  constructor(readonly token: ShotTextToken, readonly selected: boolean) { super() }

  eq(other: TokenWidget) {
    return this.token.from === other.token.from && this.token.to === other.token.to
      && this.token.label === other.token.label && this.token.emoji === other.token.emoji
      && this.token.className === other.token.className && this.token.timingId === other.token.timingId
      && this.selected === other.selected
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
    element.lastElementChild!.textContent = token.label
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

type TokenSource = typeof source.value
const updateSource = StateEffect.define<TokenSource>()
function makeDecorations(input: TokenSource, state: EditorState) {
  const marks = input.marks.map(mark => Decoration.mark({
    class: mark.className,
    attributes: mark.timingId ? { 'data-timing-id': mark.timingId } : undefined,
  }).range(mark.from, mark.to))
  const tokens = input.tokens.map(token => Decoration.replace({
    widget: new TokenWidget(token, state.selection.ranges.some(range => range.from <= token.from && range.to >= token.to)),
  }).range(token.from, token.to))
  return { input, decorations: Decoration.set([...marks, ...tokens], true), atomic: Decoration.set(tokens, true) }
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
        input: { marks: field.input.marks.flatMap(mapRange), tokens: field.input.tokens.flatMap(mapRange) },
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
  const effects = [updateSource.of(current), setBlocks.of(props.inlineBlocks)]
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
  editor = new EditorView({
    parent: host.value!,
    doc: editorText.value,
    extensions: [
      decorated, inlineBlocks, blockHistory, history(), drawSelection(), textSelection, EditorView.lineWrapping, EditorState.tabSize.of(4),
      EditorView.contentAttributes.of({ 'aria-label': '分镜正文', spellcheck: 'false' }),
      placeholder('输入或粘贴分镜正文，建议控制在 40～120 字。点击“识别”可匹配本集角色。'),
      keymap.of([{ key: 'Enter', run: view => {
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
        if (update.docChanged || blocks !== update.startState.field(inlineBlocks)) emit('update-content', text, blocks)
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
})

watchEffect(refreshEditor, { flush: 'post' })
onBeforeUnmount(() => {
  clearTimeout(compositionRefresh)
  editor?.destroy()
})

function preventTokenMouseDown(event: MouseEvent) {
  if (event.button === 0 && (event.target as HTMLElement).closest('[data-token-start]')) event.preventDefault()
}

function openClickedToken(event: MouseEvent) {
  const anchor = (event.target as HTMLElement).closest<HTMLElement>('[data-token-start]')
  if (!anchor || !editor) return
  const token = editor.state.field(decorated).input.tokens.find(token => token.from === Number(anchor.dataset.tokenStart))
  if (token) openToken(token, anchor)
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
    options.value = [...new Set([token.label, ...props.referenceChoices()])].map(label => ({
      label, value: label === token.label ? token.text : '[' + label + ']',
    }))
  }
  void focusPopover()
}

async function focusPopover() {
  await nextTick()
  if (isDialogueEditor.value) dialogueInput.value?.focus()
  else if (insertion.value) referenceInput.value?.focus()
  else popoverContent.value?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus()
}

function focusNeighbor(event: KeyboardEvent, offset: -1 | 1) {
  const button = event.currentTarget as HTMLButtonElement
  const next = offset < 0 ? button.previousElementSibling : button.nextElementSibling
  if (next instanceof HTMLButtonElement) next.focus()
}

function closeToken(focus = false) {
  activeToken.value = undefined
  insertion.value = undefined
  addingDialogue.value = false
  if (focus) editor?.focus()
}

watchEffect(onCleanup => {
  if (!activeToken.value && !insertion.value) return
  const closeOnOutsideClick = (event: PointerEvent) => {
    const target = event.target as Node
    if (!activeToken.value?.anchor.contains(target) && !popoverContent.value?.contains(target)) closeToken()
  }
  document.addEventListener('pointerdown', closeOnOutsideClick)
  onCleanup(() => document.removeEventListener('pointerdown', closeOnOutsideClick))
})

function confirmDialogue() {
  const text = dialogueEditText.value
  if (insertion.value && !text) return
  const range = insertion.value ?? activeToken.value!.token
  replaceRange(range, text, { kind: 'dialogue', from: range.from, to: range.from + text.length, speechRate: speechRateDraft.value })
}

function replaceToken(text: string) {
  const { token } = activeToken.value!
  if (text !== token.text) replaceRange(token, text, text.startsWith('[') ? { kind: 'reference', from: token.from, to: token.from + text.length } : undefined)
  else closeToken(true)
}

function openInsertion(view: EditorView, from: number, to: number) {
  const coordinates = view.coordsAtPos(to)
  if (!coordinates) return
  closeToken()
  referenceQuery.value = ''
  insertTab.value = 'materials'
  insertion.value = { from, to, position: { left: `${coordinates.left}px`, top: `${coordinates.bottom}px` } }
  void focusPopover()
}

function startDialogue() {
  addingDialogue.value = true
  dialogueDraft.value = ''
  speechRateDraft.value = 'medium'
  void focusPopover()
}

function insertReference(name: string) {
  const range = insertion.value!
  const text = '[' + name + ']'
  replaceRange(range, text, { kind: 'reference', from: range.from, to: range.from + text.length })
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
