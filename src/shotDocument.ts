import { z } from 'zod'
import { parseShotComments } from './firstFrame'
import { describeDialogue, resolveTimingSegments, type ResolvedTimingSegment } from './timing'
import { DIALOGUE_SPEECH_RATES, DIALOGUE_TONE_GROUPS } from './types'
import type { DialogueSpeechRate, ShotInlineBlock, ShotTimeBlock, ShotTimingSegment } from './types'

export type EditorProjection = {
  text: string
  inlineBlocks: ShotInlineBlock[]
  precisionTiming: ShotTimeBlock[]
  timing: { from: number; to: number; config: ShotTimingSegment }[]
}

const lineText = z.string().regex(/^[^\r\n]*$/)
const speed = z.literal([4, 5, 6, 7, 8])
const duration = z.number().nonnegative()
export const cameraSchema = z.strictObject({
  scale: lineText.optional(), composition: lineText.optional(), angle: lineText.optional(),
  movement: lineText.optional(), text: z.string().optional(),
})
const reference = z.strictObject({
  type: z.literal('reference'), value: z.string().regex(/^[^\[\]\r\n]+$/), showPrefix: z.boolean().optional(),
})
const comment = z.strictObject({ type: z.literal('comment'), value: lineText })
const marker = z.strictObject({ type: z.literal(['presetStart', 'presetEnd']) })
const inlineNodes = [reference, comment, marker] as const
const inline = z.union([lineText, z.discriminatedUnion('type', inlineNodes)])
const action = z.strictObject({
  type: z.literal('action'), content: z.array(inline).min(1), duration: duration.optional(),
  marked: z.boolean().optional(), count: z.int().min(1).max(5).optional(), id: z.string().min(1).optional(),
})
const dialogue = z.strictObject({
  type: z.literal('dialogue'), translationId: z.string().min(1).optional(), content: z.array(inline).min(1), speaker: lineText.optional(),
  description: lineText.optional(), speed: speed.optional(), duration: duration.multipleOf(0.1).optional(),
  voiceCharacterId: z.string().min(1).optional(), id: z.string().min(1).optional(),
  marked: z.boolean().optional(), toneText: z.string().optional(),
  tonePresets: z.array(z.enum(DIALOGUE_TONE_GROUPS.flatMap(group => [...group.options]))).optional(),
})
const partNodes = [...inlineNodes, action, dialogue] as const
const part = z.union([lineText, z.discriminatedUnion('type', partNodes)])
const paragraph = z.strictObject({ type: z.literal('paragraph'), content: z.array(part) })
const line = z.union([lineText, z.discriminatedUnion('type', [...partNodes, paragraph])])
const shot = z.strictObject({
  type: z.literal(['shot', 'firstFrame']), content: z.array(line), camera: cameraSchema.optional(),
  hidden: z.literal(true).optional(), keepOnEmpty: z.literal(true).optional(), tenths: z.int().nonnegative().optional(),
})
const nodes = [...partNodes, paragraph, shot] as const
export const shotNodeTypes = new Set<string>(nodes.flatMap(node => [...node.shape.type.values]))
export const shotDocumentSchema = z.array(z.union([lineText, z.discriminatedUnion('type', nodes)]))
export type ShotDocument = z.infer<typeof shotDocumentSchema>
export type Inline = z.infer<typeof inline>
export type Part = z.infer<typeof part>
export type TimedNode = z.infer<typeof action> | z.infer<typeof dialogue>
export type Line = z.infer<typeof line>
export type ShotNode = z.infer<typeof shot>
const rates = Object.keys(DIALOGUE_SPEECH_RATES) as DialogueSpeechRate[]

export function dialoguePrefix(node: TimedNode) {
  if (node.type === 'action') return ''
  return (node.speaker ?? '') + (node.description !== undefined ? '（' + node.description + '）' : '') + (node.speaker === undefined ? '' : '：')
}

export function partText(part: Part): string {
  if (typeof part === 'string') return part
  if (part.type === 'action' || part.type === 'dialogue') return dialoguePrefix(part) + part.content.map(partText).join('')
  if (part.type === 'reference') return '[' + part.value + ']'
  return part.type === 'comment' ? '/*' + part.value + '*/' : ''
}

// CodeMirror uses UTF-16 offsets. Only the editor projection needs these positions.
export function projectDocument(doc: ShotDocument) {
  let text = ''
  const inlineBlocks: EditorProjection['inlineBlocks'] = []
  const precisionTiming: ShotTimeBlock[] = []
  const timing: (EditorProjection['timing'][number] & { prefixStart: number; node?: TimedNode })[] = []
  let prefixStart = 0
  let preset: number | undefined
  function write(item: Inline) {
    if (typeof item === 'string') text += item
    else if (item.type === 'reference') {
      const from = text.length
      text += '[' + item.value + ']'
      inlineBlocks.push({ kind: 'reference', from, to: text.length, ...(item.showPrefix === false && { showPrefix: false as const }) })
    } else if (item.type === 'comment') text += '/*' + item.value + '*/'
    else if (item.type === 'presetStart') {
      if (preset !== undefined) throw Error('预设计时范围不能嵌套')
      preset = text.length
    } else {
      if (preset === undefined || !text.slice(preset).trim()) throw Error('预设计时范围无效')
      inlineBlocks.push({ kind: 'preset-timing', from: preset, to: text.length })
      preset = undefined
    }
  }
  function writePart(node: Part) {
    if (typeof node === 'string' || (node.type !== 'action' && node.type !== 'dialogue')) return write(node)
    text += dialoguePrefix(node)
    const from = text.length
    node.content.forEach(write)
    const to = text.length
    const sourceText = text.slice(from)
    if (!sourceText.trim()) throw Error('计时片段内容不能为空')
    const id = node.type + '-' + from
    if (node.type === 'action') {
      inlineBlocks.push({ kind: 'action', from, to })
      timing.push({ from, to, node, prefixStart, config: { kind: 'action', id, sourceText, shotCount: node.count ?? 1, secondsPerShot: node.duration ?? 2 } })
    } else {
      const speechRate = rates.find(key => DIALOGUE_SPEECH_RATES[key] === (node.speed ?? 6))!
      inlineBlocks.push({ kind: 'dialogue', from, to, speechRate })
      timing.push({ from, to, node, prefixStart, config: { kind: 'dialogue', id, sourceText, speechRate, translationId: node.translationId,
        durationTenths: node.duration === undefined ? undefined : Math.round(node.duration * 10),
        voiceCharacterId: node.voiceCharacterId, toneText: node.toneText, tonePresets: node.tonePresets } })
    }
    prefixStart = to
  }
  function writeLine(item: Line) {
    prefixStart = text.length
    const before = timing.length
    if (typeof item !== 'string' && item.type === 'paragraph') {
      item.content.forEach(writePart)
    } else writePart(item)
    if (timing.length === before && text.slice(prefixStart).trim()) {
      timing.push({ from: prefixStart, to: text.length, prefixStart, config: {
        id: 'line-' + prefixStart, kind: 'action', sourceText: '', shotCount: 1, secondsPerShot: 2,
      } })
    }
  }
  doc.forEach((item, index) => {
    if (index) text += '\n'
    if (typeof item === 'string' || (item.type !== 'shot' && item.type !== 'firstFrame')) {
      writeLine(item as Line)
      return
    }
    const { type, content, ...settings } = item
    if (type === 'firstFrame' && (index || settings.hidden)) throw Error('首帧只能位于文档开头')
    const lineStart = text.length
    const block: ShotTimeBlock = { ...settings, lineStart }
    if (type === 'firstFrame') block.firstFrame = true
    precisionTiming.push(block)
    content.forEach((row, i) => {
      if (i) text += '\n'
      writeLine(row)
    })
  })
  if (preset !== undefined) throw Error('预设计时范围未闭合')
  inlineBlocks.sort((a, b) => a.from - b.from)
  const { timingText } = parseShotComments(text)
  for (const block of precisionTiming) {
    if (block.firstFrame || block.hidden) continue
    const end = timingText.indexOf('\n', block.lineStart)
    if (!timingText.slice(block.lineStart, end < 0 ? undefined : end).trim()) block.keepOnEmpty = true
  }
  for (const piece of timing) piece.config.sourceText = timingText.slice(piece.from, piece.to)
  return { text, timingText, inlineBlocks, precisionTiming, timing }
}

export function documentSegments(view: ReturnType<typeof projectDocument>): ResolvedTimingSegment[] {
  return view.timing.flatMap(({ from: start, to: end, config, prefixStart, node }) => {
    if (!config.sourceText.trim()) return []
    return [{ start, end, config, id: config.id, kind: config.kind, sourceText: config.sourceText,
      ...config.kind === 'dialogue' && describeDialogue(view.text, prefixStart, start, config, node?.type === 'dialogue' ? node.description : undefined) }]
  })
}

export function createShotDocument(source: EditorProjection): ShotDocument {
  const { text, inlineBlocks, precisionTiming, timing } = source
  const content: ShotDocument = []
  const blocks = new Map(precisionTiming.map(block => [block.lineStart, block]))
  const marked = new Set<number>()
  const tokens: { from: number; to: number; item: Inline }[] = []
  for (const block of inlineBlocks) {
    const { from, to } = block
    if (block.kind === 'reference') {
      tokens.push({ from, to, item: { type: 'reference', value: text.slice(from + 1, to - 1), showPrefix: block.showPrefix } })
    } else if (block.kind === 'preset-timing') {
      tokens.push({ from, to: from, item: { type: 'presetStart' } }, { from: to, to, item: { type: 'presetEnd' } })
    } else marked.add(from)
  }
  for (const { start, end } of parseShotComments(text).ranges) {
    if (!text.slice(start, end).includes('\n') && !tokens.some(t => t.from < end && t.to > start))
      tokens.push({ from: start, to: end, item: { type: 'comment', value: text.slice(start + 2, end - 2) } })
  }
  tokens.sort((a, b) => a.from - b.from || a.to - b.to)
  let tokenIndex = 0
  function slice(from: number, to: number, endOfLine = false) {
    const items: Inline[] = []
    while (tokenIndex < tokens.length) {
      const token = tokens[tokenIndex]
      if (token.from > to || (token.from === to && !endOfLine)) break
      if (token.from > from) items.push(text.slice(from, token.from))
      items.push(token.item)
      from = token.to
      tokenIndex++
    }
    if (from < to) items.push(text.slice(from, to))
    return items
  }
  let offset = 0
  let pieceIndex = 0
  let group: ShotNode | undefined
  for (const row of text.split('\n')) {
    const block = blocks.get(offset)
    if (block) {
      const { lineStart, firstFrame, ...settings } = block
      group = { type: firstFrame ? 'firstFrame' : 'shot', ...settings, content: [] }
      content.push(group)
    }
    const end = offset + row.length
    const parts: Part[] = []
    let cursor = offset
    while (pieceIndex < timing.length && timing[pieceIndex].from < end) {
      const { from, to, config } = timing[pieceIndex++]
      const prefix = text.slice(cursor, from)
      const cue = config.kind === 'dialogue' && !tokens.some(t => t.from >= cursor && t.from < from)
        ? /^([^\s：:（）()[\]]+)(?:（([^（）]*)）)?：$/u.exec(prefix) : null
      if (!cue) parts.push(...slice(cursor, from))
      const body = slice(from, to)
      if (config.kind === 'action') {
        parts.push({ type: 'action', content: body, duration: config.secondsPerShot,
          marked: marked.has(from) || undefined, count: config.shotCount === 1 ? undefined : config.shotCount })
      } else {
        parts.push({ type: 'dialogue', translationId: config.translationId, speaker: cue?.[1], description: cue?.[2], content: body,
          speed: DIALOGUE_SPEECH_RATES[config.speechRate], marked: marked.has(from) || undefined,
          duration: config.durationTenths === undefined ? undefined : config.durationTenths / 10,
          voiceCharacterId: config.voiceCharacterId, toneText: config.toneText, tonePresets: config.tonePresets })
      }
      cursor = to
    }
    parts.push(...slice(cursor, end, true))
    const line: Line = !parts.length ? '' : parts.length === 1 ? parts[0] : { type: 'paragraph', content: parts }
    if (group) group.content.push(line)
    else content.push(line)
    offset = end + 1
  }
  return content
}


export function documentFromText(text: string, names: string[] = [], addShots = false, inlineBlocks: ShotInlineBlock[] = []): ShotDocument {
  if (!text) return []
  const timing = resolveTimingSegments(text, names, inlineBlocks).map(({ start, end, config }) => ({ from: start, to: end, config }))
  const headers: ShotTimeBlock[] = []
  if (addShots) {
    let lineStart = 0
    for (const line of parseShotComments(text).timingText.split('\n')) {
      if (line.trim()) headers.push({ lineStart })
      lineStart += line.length + 1
    }
  }
  return createShotDocument({ text, inlineBlocks, precisionTiming: headers, timing })
}

export function shotText(detail: { content: ShotDocument }) {
  function lineText(line: Line) {
    return typeof line !== 'string' && line.type === 'paragraph' ? line.content.map(partText).join('') : partText(line)
  }
  return detail.content.map(item => typeof item !== 'string' && (item.type === 'shot' || item.type === 'firstFrame')
    ? item.content.map(lineText).join('\n') : lineText(item as Line)).join('\n')
}

export function* dialogueNodes(doc: ShotDocument) {
  for (const item of doc) {
    const lines = typeof item === 'object' && (item.type === 'shot' || item.type === 'firstFrame') ? item.content : [item]
    for (const line of lines) {
      const parts = typeof line === 'object' && line.type === 'paragraph' ? line.content : [line]
      for (const part of parts) if (typeof part === 'object' && part.type === 'dialogue') yield part
    }
  }
}
