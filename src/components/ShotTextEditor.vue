<template>
  <div ref="host" class="shot-text-editor" @mousedown="preventTokenMouseDown" @click="openClickedToken" />
  <el-popover
    v-if="activeToken"
    :visible="true"
    :virtual-ref="activeToken.anchor"
    virtual-triggering
    placement="bottom-start"
    :show-arrow="false"
    :width="activeToken.token.kind === 'dialogue' ? 300 : 224"
    popper-class="shot-token-popover"
    @show="focusPopover"
  >
    <div ref="popoverContent" role="dialog" :aria-label="activeToken.token.kind === 'dialogue' ? '编辑台词' : '替换引用'"
      @keydown.esc.stop.prevent="closeToken(true)">
      <template v-if="activeToken.token.kind === 'dialogue'">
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
          <el-button size="small" type="primary" @click="confirmDialogue">确认</el-button>
        </div>
      </template>
      <div v-else class="shot-token-options" role="group" aria-label="选择素材">
        <button type="button" @click="replaceToken(activeToken.token.label)" @keydown.down.prevent="focusNeighbor($event, 1)">
          <span>取消引用</span>
        </button>
        <button v-for="option in options" :key="option.value" type="button" :aria-pressed="option.value === activeToken.token.text"
          @click="replaceToken(option.value)" @keydown.up.prevent="focusNeighbor($event, -1)" @keydown.down.prevent="focusNeighbor($event, 1)">
          <span aria-hidden="true">{{ option.emoji }}</span>
          <span>{{ option.label }}</span>
        </button>
      </div>
    </div>
  </el-popover>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watchEffect } from 'vue'
import type { InputInstance } from 'element-plus'
import { EditorSelection, EditorState, StateEffect, StateField, Transaction } from '@codemirror/state'
import { Decoration, EditorView, RectangleMarker, WidgetType, drawSelection, keymap, layer, placeholder, type DecorationSet } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { shotTextTokens, type ShotTextCharacter, type ShotTextMark, type ShotTextToken } from '../shotTextTokens'
import { analyzeDialogueTiming, resolveTimingSegments } from '../timing'
import type { DialogueSpeechRate, ShotTimingSegment } from '../types'

const props = defineProps<{
  modelValue: string
  characters: ShotTextCharacter[]
  timingSegments: ShotTimingSegment[]
  timingCharacterNames: string[]
  firstFrameMode: boolean
  referenceChoices: () => string[]
}>()
const emit = defineEmits<{
  'update:modelValue': [text: string]
  'update-dialogue-timing': [start: number, text: string, rate: DialogueSpeechRate]
}>()
const host = ref<HTMLElement>()
const dialogueInput = ref<InputInstance>()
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
const options = ref<{ value: string; label: string; emoji: string }[]>([])
const editorText = computed(() => props.modelValue.replace(/\r\n?/g, '\n'))
const timing = computed(() => resolveTimingSegments(editorText.value, props.timingCharacterNames, props.timingSegments, props.firstFrameMode))
const source = computed(() => shotTextTokens(editorText.value, timing.value, props.characters))
let editor: EditorView | undefined
let compositionRefresh: ReturnType<typeof setTimeout> | undefined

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
    const icon = document.createElement('span')
    icon.className = 'shot-editor-token-icon'
    icon.setAttribute('aria-hidden', 'true')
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
    element.firstElementChild!.textContent = token.emoji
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

const textSelection = layer({
  above: false,
  markers(view) {
    const markers: RectangleMarker[] = []
    const { tokens } = view.state.field(decorated).input
    for (const range of view.state.selection.ranges) {
      if (range.empty) continue
      let start = range.from
      // Dialogue widgets paint their own selection across wrapped lines.
      for (const token of tokens) {
        if (token.kind !== 'dialogue' || token.from < range.from || token.to > range.to) continue
        if (start < token.from) {
          markers.push(...RectangleMarker.forRange(view, 'shot-text-selection', EditorSelection.range(start, token.from)))
        }
        start = token.to
      }
      if (start < range.to) {
        markers.push(...RectangleMarker.forRange(view, 'shot-text-selection', EditorSelection.range(start, range.to)))
      }
    }
    return markers
  },
  update(update) {
    return update.selectionSet || update.docChanged || update.viewportChanged
      || update.startState.field(decorated).input !== update.state.field(decorated).input
  },
})

function refreshEditor() {
  const current = source.value
  if (!editor || editor.composing) return
  const text = editor.state.doc.toString()
  if (text !== editorText.value) {
    closeToken()
    editor.dispatch({
      changes: { from: 0, to: text.length, insert: editorText.value },
      effects: updateSource.of(current),
      annotations: Transaction.addToHistory.of(false),
    })
  } else {
    editor.dispatch({ effects: updateSource.of(current) })
  }
}

onMounted(() => {
  editor = new EditorView({
    parent: host.value!,
    doc: editorText.value,
    extensions: [
      decorated, history(), drawSelection(), textSelection, EditorView.lineWrapping, EditorState.tabSize.of(4),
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
        if (!update.docChanged) return
        const text = update.state.doc.toString()
        if (text !== editorText.value) emit('update:modelValue', text)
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
  editor!.dispatch({ selection: { anchor: token.from, head: token.to } })
  activeToken.value = { token, anchor }
  if (token.kind === 'dialogue') {
    dialogueDraft.value = token.text
    const segment = timing.value.find(segment => segment.id === token.timingId)?.config
    speechRateDraft.value = segment?.kind === 'dialogue' ? segment.speechRate : 'medium'
  } else {
    options.value = [...new Set([token.label, ...props.referenceChoices()])].map(label => ({
      label, emoji: '📎', value: label === token.label ? token.text : '[' + label + ']',
    }))
  }
  void focusPopover()
}

async function focusPopover() {
  await nextTick()
  if (activeToken.value?.token.kind === 'dialogue') dialogueInput.value?.focus()
  else popoverContent.value?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus()
}

function focusNeighbor(event: KeyboardEvent, offset: -1 | 1) {
  const button = event.currentTarget as HTMLButtonElement
  const next = offset < 0 ? button.previousElementSibling : button.nextElementSibling
  if (next instanceof HTMLButtonElement) next.focus()
}

function closeToken(focus = false) {
  activeToken.value = undefined
  if (focus) editor?.focus()
}

watchEffect(onCleanup => {
  if (!activeToken.value) return
  const closeOnOutsideClick = (event: PointerEvent) => {
    const target = event.target as Node
    if (!activeToken.value?.anchor.contains(target) && !popoverContent.value?.contains(target)) closeToken()
  }
  document.addEventListener('pointerdown', closeOnOutsideClick)
  onCleanup(() => document.removeEventListener('pointerdown', closeOnOutsideClick))
})

function confirmDialogue() {
  const start = activeToken.value!.token.from
  const text = dialogueEditText.value
  if (text) emit('update-dialogue-timing', start, text, speechRateDraft.value)
  replaceToken(text)
}

function replaceToken(text: string) {
  const { token } = activeToken.value!
  if (text !== token.text) {
    editor!.dispatch({
      changes: { from: token.from, to: token.to, insert: text },
      selection: { anchor: token.from + text.length },
      userEvent: 'input',
    })
  }
  closeToken(true)
}
</script>
