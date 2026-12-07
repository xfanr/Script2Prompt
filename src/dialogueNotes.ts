import { ChangeSet, Text } from '@codemirror/state'
import { resolveTimingSegments, type ResolvedTimingSegment } from './timing'
import type { ShotInlineBlock, ShotTimeBlock } from './types'

type DialogueNoteSource = { text: string; inlineBlocks?: ShotInlineBlock[]; precisionTiming?: ShotTimeBlock[]; timingSegments: unknown }

export function editDialogueNotes(
  source: DialogueNoteSource, names: string[], segments: ResolvedTimingSegment[], edit: (segment: ResolvedTimingSegment) => string | undefined,
) {
  const { text, inlineBlocks, precisionTiming } = source
  const edits: { from: number; to: number; insert: string }[] = []
  const movedReferences = new Map<ShotInlineBlock, { anchor: number; offset: number }>()
  const unnamedStarts = new Set<number>()
  const updated = new Set<string>()

  for (const segment of segments) {
    if (segment.config.kind !== 'dialogue' || !segment.dialogueCueEnd) continue
    const notes = edit(segment)
    if (notes === undefined) continue
    const { from, to } = segment.dialogueCueEnd
    const legacy = segment.sourceTone
    const insert = notes ? `（${notes}）` : ''
    if (!legacy && text.slice(from, to) === insert
      && segment.config.toneText === undefined && !segment.config.tonePresets?.length) continue
    updated.add(segment.id)
    if (text.slice(from, to) !== insert) {
      edits.push({ from, to, insert })
      if (!segment.dialoguePrefix && from === segment.start) unnamedStarts.add(from)
      let offset = 0
      for (const block of inlineBlocks ?? []) {
        if (block.kind !== 'reference' || !(block.from >= from && block.to <= to
          || legacy && block.from >= legacy.from && block.to <= legacy.end)) continue
        const found = insert.indexOf(text.slice(block.from, block.to), offset)
        if (found < 0) continue
        movedReferences.set(block, { anchor: from, offset: found })
        offset = found + block.to - block.from
      }
    }
    if (legacy) edits.push({ from: legacy.from, to: legacy.to, insert: '' })
  }

  if (!updated.size) return
  const changes = ChangeSet.of(edits, text.length)
  const document = changes.apply(Text.of(text.split('\n')))
  const nextText = document.toString()
  const nextBlocks = inlineBlocks?.flatMap(block => {
    const moved = movedReferences.get(block)
    if (moved) {
      const from = changes.mapPos(moved.anchor, -1) + moved.offset
      return [{ ...block, from, to: from + block.to - block.from }]
    }
    const from = changes.mapPos(block.from, block.kind === 'dialogue' && unnamedStarts.has(block.from) ? -1 : 1)
    const to = changes.mapPos(block.to, -1)
    return from < to ? [{ ...block, from, to }] : []
  }).sort((a, b) => a.from - b.from)
  const previousByEnd = new Map(segments.map(piece => [changes.mapPos(piece.end, -1), piece.config]))
  const timingSegments = resolveTimingSegments(nextText, names, [], nextBlocks).map(piece => {
    const previous = previousByEnd.get(piece.end)
    if (previous?.kind !== piece.kind) return piece.config
    if (previous.kind === 'dialogue' && updated.has(previous.id)) {
      return { ...previous, sourceText: piece.sourceText, toneText: undefined, tonePresets: undefined }
    }
    return { ...previous, sourceText: piece.sourceText }
  })
  return {
    changes, text: nextText, inlineBlocks: nextBlocks, timingSegments,
    precisionTiming: precisionTiming?.map(block => ({ ...block, lineStart: document.lineAt(changes.mapPos(block.lineStart, -1)).from })),
  }
}

export function normalizeDialogueNotes(source: DialogueNoteSource, names: string[]) {
  const segments = resolveTimingSegments(source.text, names, source.timingSegments, source.inlineBlocks)
  const updated = editDialogueNotes(source, names, segments, segment => segment.dialogueNotes)
  return {
    text: updated?.text ?? source.text,
    inlineBlocks: updated?.inlineBlocks ?? source.inlineBlocks,
    precisionTiming: updated?.precisionTiming ?? source.precisionTiming,
    timingSegments: updated?.timingSegments ?? segments.map(segment => segment.config),
  }
}
