import type { ResolvedTimingSegment } from './timing'
import { dialoguePrefix, partText, documentFromText, type Inline, type Line, type Part, type ShotDocument, type ShotNode, type TimedNode } from './shotDocument'

type Row = { header?: Omit<ShotNode, 'content'>; parts: Part[] }

export function rowsOf(document: ShotDocument): Row[] {
  const rows: Row[] = []
  function add(line: Line, header?: Row['header']) {
    const parts = typeof line !== 'string' && line.type === 'paragraph' ? line.content : [line]
    rows.push({ header, parts })
  }
  for (const item of document) {
    if (typeof item !== 'string' && (item.type === 'shot' || item.type === 'firstFrame')) {
      const { content, ...header } = item
      add(content[0] ?? '', header)
      for (const line of content.slice(1)) add(line)
    } else add(item as Line)
  }
  return rows.length ? rows : [{ parts: [] }]
}

export function fromRows(rows: Row[]): ShotDocument {
  const result: ShotDocument = []
  let group: ShotNode | undefined
  for (const { header, parts } of rows) {
    if (header) {
      group = { ...header, content: [] }
      result.push(group)
    }
    const line: Line = !parts.length ? '' : parts.length === 1 ? parts[0] : { type: 'paragraph', content: parts }
    if (group) group.content.push(line)
    else result.push(line)
  }
  return result
}

function timed(part: Part): part is TimedNode {
  return typeof part !== 'string' && (part.type === 'action' || part.type === 'dialogue')
}

function slice(parts: Part[], from: number, to: number): Part[] {
  const result: Part[] = []
  let offset = 0
  for (const part of parts) {
    const text = partText(part)
    const end = offset + text.length
    if (from <= offset && end <= to && text) result.push(part)
    else if (offset < to && from < end) {
      const left = Math.max(0, from - offset)
      const right = Math.min(text.length, to - offset)
      if (timed(part)) {
        const body = dialoguePrefix(part).length
        if (left < body) result.push(text.slice(left, Math.min(right, body)))
        if (right > body) result.push(...slice(part.content, Math.max(0, left - body), right - body))
      } else result.push(text.slice(left, right))
    }
    offset = end
  }
  return result
}

export function setDialogueNotes(document: ShotDocument, segment: ResolvedTimingSegment, text: string, line: number, lineStart: number) {
  const rows = rowsOf(document)
  const row = rows[line]
  const { start, sourceTone, dialogueCueEnd } = segment
  let offset = lineStart
  for (const [index, node] of row.parts.entries()) {
    if (typeof node === 'object' && node.type === 'dialogue' && offset + dialoguePrefix(node).length === start) {
      const before = row.parts.slice(0, index)
      const after = row.parts.slice(index + 1)
      const updated = { ...node, description: text || undefined, toneText: undefined, tonePresets: undefined }
      if (sourceTone && sourceTone.from >= start && sourceTone.to < segment.end) {
        updated.content = slice(node.content, sourceTone.to - start, Infinity) as Inline[]
      }
      // Nonstandard cues (e.g. an ASCII colon) can live in the text immediately before a dialogue.
      if (node.speaker === undefined && dialogueCueEnd && dialogueCueEnd.to < offset) {
        const label = text ? ['（' + text + '）'] : []
        const end = sourceTone && sourceTone.from < start ? sourceTone.from - lineStart : Infinity
        updated.description = undefined
        row.parts = [...slice(before, 0, dialogueCueEnd.from - lineStart), ...label,
          ...slice(before, dialogueCueEnd.to - lineStart, end), updated, ...after]
      } else row.parts = [...before, updated, ...after]
      break
    }
    offset += partText(node).length
  }
  return fromRows(rows)
}

export interface EditRange {
  first: number
  last: number
  from: number
  to: number
  includeHeader: boolean
}

export function selectedContent(document: ShotDocument, range: EditRange) {
  const rows = rowsOf(document).slice(range.first, range.last + 1)
  if (!range.includeHeader) rows[0].header = undefined
  const last = rows.at(-1)!
  if (!range.to && rows.length > 1) last.header = undefined
  last.parts = slice(last.parts, 0, range.to)
  rows[0].parts = slice(rows[0].parts, range.from, Infinity)
  return fromRows(rows)
}

// Only newly typed plain text is recognized. Unchanged nodes keep their own settings.
export function recognize(parts: Part[], names: string[]): Part[] {
  if (parts.some(timed)) return parts
  const text = parts.map(partText).join('')
  let offset = 0
  const refs = parts.flatMap(part => {
    const from = offset
    offset += partText(part).length
    return typeof part !== 'string' && part.type === 'reference'
      ? [{ kind: 'reference' as const, from, to: offset, showPrefix: part.showPrefix === false ? false as const : undefined }] : []
  })
  return rowsOf(documentFromText(text, names, false, refs))[0].parts
}

export function editContent(document: ShotDocument, range: EditRange, insert: ShotDocument, names: string[], plain = false) {
  const rows = rowsOf(document)
  const { first, last, from, to, includeHeader } = range
  const start = rows[first]
  const end = rows[last]
  const incoming = rowsOf(insert)
  const head = incoming[0]
  const tail = incoming.at(-1)!
  if (first === last && head === tail && !head.header && !includeHeader && !head.parts.some(timed)) {
    let offset = 0
    for (const [index, node] of start.parts.entries()) {
      const left = offset
      offset += partText(node).length
      if (!timed(node) || from < left || to > offset) continue
      const body = left + dialoguePrefix(node).length
      const replacement = head.parts as Inline[]
      if (from < body) {
        if (node.type !== 'dialogue' || to > body) break
        const label = dialoguePrefix(node)
        const changed = label.slice(0, from - left) + replacement.map(partText).join('') + label.slice(to - left)
        const cue = /^([^：:（）]+)(?:（(.*)）)?：$/u.exec(changed)
        if (!cue) break
        start.parts = [...start.parts]
        start.parts[index] = { ...node, speaker: cue[1], description: cue[2] }
      } else {
        const content = [...slice(node.content, 0, from - body), ...replacement, ...slice(node.content, to - body, Infinity)] as Inline[]
        const value = content.map(partText).join('')
        if (!value.trim()) break
        const parts = [...start.parts]
        if (node.type === 'action' && !node.marked && start.parts.length === 1 && /[：:]/u.test(value)
          && (/[：:]/u.test(replacement.map(partText).join('')) || /[：:]\s*$/u.test(partText(node)))) {
          const recognized = recognize(content, names)
          if (recognized.some(part => typeof part === 'object' && part.type === 'dialogue')) {
            start.parts = recognized
            return fromRows(rows)
          }
        }
        const merged: Inline[] = []
        for (const item of content) {
          if (typeof item === 'string' && typeof merged.at(-1) === 'string') merged[merged.length - 1] += item
          else if (item !== '') merged.push(item)
        }
        parts[index] = { ...node, content: merged }
        start.parts = parts
      }
      return fromRows(rows)
    }
  }

  const before = slice(start.parts, 0, from)
  const after = slice(end.parts, to, Infinity)
  if (!includeHeader && start.header) {
    if (first !== last && from === 0 && to === 0 && end.header && start.header.type !== 'firstFrame') head.header = end.header
    else if (!plain && head !== tail && !from && !head.parts.map(partText).join('') && start.header.type !== 'firstFrame') tail.header ??= start.header
    else head.header ??= start.header
  }
  if (first !== last && !from && !to && end.header && !head.header) head.header = end.header
  head.parts = [...before, ...head.parts]
  tail.parts = [...tail.parts, ...after]
  if (plain) for (const row of incoming) row.parts = recognize(row.parts.filter(item => item !== ''), names)
  rows.splice(first, last - first + 1, ...incoming)
  return fromRows(rows)
}
