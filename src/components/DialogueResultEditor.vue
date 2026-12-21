<template>
  <div ref="host" class="dialogue-result-input" :class="{ 'is-readonly': readonly }" />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { EditorState, type Range } from '@codemirror/state'
import { Decoration, EditorView, keymap, placeholder } from '@codemirror/view'
import { countNonPunctuationCharacters } from '../timing'

const text = defineModel<string>({ required: true })
const props = defineProps<{ translated: boolean; readonly: boolean; saving: boolean; replacementPattern: RegExp | null }>()
const host = useTemplateRef('host')
let view: EditorView

onMounted(() => {
  const limit = props.translated ? 36 : 9
  const warning = Decoration.mark({ class: 'dialogue-length-warning' })
  const replacement = Decoration.mark({ class: 'dialogue-replacement-highlight' })
  view = new EditorView({
    parent: host.value!,
    doc: text.value,
    extensions: [
      history(), keymap.of([...defaultKeymap, ...historyKeymap]), EditorView.lineWrapping,
      EditorState.readOnly.of(props.readonly), EditorView.editable.of(!props.readonly),
      EditorView.contentAttributes.of({ 'aria-label': props.translated ? '译文' : '提取结果', spellcheck: 'false' }),
      placeholder('暂无提取结果'),
      // 浏览器直接替换跨段选区时可能残留空行，交给编辑器按选区替换。
      EditorView.domEventHandlers({
        beforeinput(event, editor) {
          if (event.inputType !== 'insertText' || !event.data || editor.state.selection.main.empty) return false
          editor.dispatch(editor.state.replaceSelection(event.data), { userEvent: 'input.type' })
          return true
        },
      }),
      EditorView.decorations.compute(['doc'], ({ doc }) => {
        const ranges: Range<Decoration>[] = []
        for (let i = 1; i <= doc.lines; i++) {
          const line = doc.line(i)
          const long = countNonPunctuationCharacters(line.text) > limit
          ranges.push(Decoration.line({
            class: long ? 'dialogue-line is-long' : 'dialogue-line',
            attributes: { 'data-line': String(i) },
          }).range(line.from))
          if (long) ranges.push(warning.range(line.from, line.to))
          if (props.translated && !props.readonly) {
            const first = /\p{L}/u.exec(line.text)
            if (first && /\p{Ll}/u.test(first[0])) {
              const from = line.from + first.index
              ranges.push(replacement.range(from, from + first[0].length))
            }
          }
          if (props.replacementPattern) {
            for (const match of line.text.matchAll(props.replacementPattern)) {
              const from = line.from + match.index
              ranges.push(replacement.range(from, from + match[0].length))
            }
          }
        }
        return Decoration.set(ranges, true)
      }),
      EditorView.updateListener.of(update => {
        if (update.docChanged) text.value = update.state.doc.toString()
      }),
    ],
  })
})
watch(text, value => {
  if (value !== view.state.doc.toString()) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
})
watch(() => props.saving, saving => { view.dom.inert = saving })
onBeforeUnmount(() => view.destroy())
</script>

<style>
.dialogue-result-input {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border-radius: var(--el-border-radius-base);
  background: var(--el-fill-color);
  color: var(--el-text-color-primary);
  box-shadow: inset 0 0 0 1px var(--el-border-color);
}
.dialogue-result-input.is-readonly {
  background: var(--el-color-info-light-9);
  color: var(--el-text-color-regular);
}
.dialogue-result-input:focus-within { box-shadow: inset 0 0 0 1px var(--el-color-primary); }
.dialogue-result-input .cm-editor { height: 100%; outline: none; }
.dialogue-result-input .cm-scroller { font: inherit; font-size: 15px; line-height: 26px; }
.dialogue-result-input .cm-content { padding: 5px 0; }
.dialogue-result-input .dialogue-line, .english-list .dialogue-line {
  position: relative;
  padding: 2px 11px 2px 32px;
}
.dialogue-result-input .dialogue-line::before, .english-list .dialogue-line::before {
  content: attr(data-line);
  position: absolute;
  left: 0;
  width: 32px;
  text-align: center;
  color: var(--el-text-color-placeholder);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  user-select: none;
  pointer-events: none;
}
.dialogue-result-input .dialogue-line.is-long::before { color: var(--el-color-warning); }
.dialogue-length-warning { background: var(--el-color-warning-light-7); border-radius: 3px; }
.dialogue-replacement-highlight { background: var(--el-color-danger-light-7); border-radius: 3px; }
</style>
