import { z } from 'zod'
import { createId } from './defaults'
import { migrateTimingBlocks, normalizeShotTiming } from './precisionTiming'
import { parseShotComments } from './firstFrame'
import { identifyLegacyShotBlocks, resolveTimingSegments } from './timing'
import { DEFAULT_SHOT_DURATION_LIMIT, DIALOGUE_SPEECH_RATES, DIALOGUE_TONE_GROUPS, SHOT_DURATION_LIMITS } from './types'
import type { CharacterAsset, DialogueSpeechRate, Episode, ShotDetail, ShotInlineBlock, ShotTimeBlock, ShotTimingSegment } from './types'

export type DocumentOptions = Pick<ShotDetail, 'durationLimitSeconds' | 'timingBlocks'>

export type EditorProjection = {
  text: string
  inlineBlocks: ShotInlineBlock[]
  precisionTiming: ShotTimeBlock[]
  timing: { from: number; to: number; config: ShotTimingSegment }[]
}

const lineText = z.string().regex(/^[^\r\n]*$/)
const speed = z.literal([4, 5, 6, 7, 8])
const duration = z.number().nonnegative()
const camera = z.strictObject({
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
  count: z.int().min(1).max(5).optional(), id: z.string().min(1).optional(),
})
const dialogue = z.strictObject({
  type: z.literal('dialogue'), content: z.array(inline).min(1), speaker: lineText.optional(),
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
  type: z.literal(['shot', 'firstFrame']), content: z.array(line), camera: camera.optional(),
  hidden: z.literal(true).optional(), keepOnEmpty: z.literal(true).optional(), tenths: z.int().nonnegative().optional(),
})
const content = z.array(z.union([lineText, z.discriminatedUnion('type', [...partNodes, paragraph, shot])]))
export const shotDocumentSchema = z.discriminatedUnion('format', [
  z.strictObject({ format: z.literal('script2prompt'), version: z.literal(4), content,
    durationLimit: z.literal(SHOT_DURATION_LIMITS).optional(), pending: z.literal(true).optional() }),
  z.strictObject({ format: z.literal('script2prompt-fragment'), version: z.literal(4), content, layout: z.literal('lines').optional() }),
])

export type ShotDocument = z.infer<typeof shotDocumentSchema>
type Inline = z.infer<typeof inline>
type Part = z.infer<typeof part>
type Line = z.infer<typeof line>
type ShotNode = z.infer<typeof shot>
const rates = Object.keys(DIALOGUE_SPEECH_RATES) as DialogueSpeechRate[]

// CodeMirror uses UTF-16 offsets. Only the editor projection needs these positions.
export function projectDocument(doc: ShotDocument): EditorProjection & { options?: DocumentOptions } {
  let text = ''
  const inlineBlocks: EditorProjection['inlineBlocks'] = []
  const precisionTiming: ShotTimeBlock[] = []
  const timing: EditorProjection['timing'] = []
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
    if (node.type === 'dialogue') {
      if (node.speaker !== undefined) text += node.speaker
      if (node.description) text += '（' + node.description + '）'
      if (node.speaker !== undefined) text += '：'
    }
    const from = text.length
    node.content.forEach(write)
    const to = text.length
    const sourceText = text.slice(from)
    if (!sourceText.trim()) throw Error('计时片段内容不能为空')
    const id = node.id ?? createId(node.type)
    if (node.type === 'action') {
      timing.push({ from, to, config: { kind: 'action', id, sourceText, shotCount: node.count ?? 1, secondsPerShot: node.duration ?? 2 } })
    } else {
      const speechRate = rates.find(key => DIALOGUE_SPEECH_RATES[key] === (node.speed ?? 6))!
      if (node.marked) inlineBlocks.push({ kind: 'dialogue', from, to, speechRate })
      timing.push({ from, to, config: { kind: 'dialogue', id, sourceText, speechRate,
        durationTenths: node.duration === undefined ? undefined : Math.round(node.duration * 10),
        voiceCharacterId: node.voiceCharacterId, toneText: node.toneText, tonePresets: node.tonePresets } })
    }
  }
  function writeLine(item: Line) {
    if (typeof item !== 'string' && item.type === 'paragraph') item.content.forEach(writePart)
    else writePart(item)
  }
  const rows = doc.format === 'script2prompt-fragment' && !doc.layout
    && doc.content.every(node => typeof node === 'string' || ['reference', 'comment', 'presetStart', 'presetEnd'].includes(node.type))
    ? [{ type: 'paragraph' as const, content: doc.content as Inline[] }] : doc.content
  rows.forEach((item, index) => {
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
    if (!block.firstFrame && !block.hidden && !text.slice(lineStart).split('\n', 1)[0].trim()) block.keepOnEmpty = true
  })
  if (preset !== undefined) throw Error('预设计时范围未闭合')
  inlineBlocks.sort((a, b) => a.from - b.from)
  const { timingText } = parseShotComments(text)
  for (const piece of timing) piece.config.sourceText = timingText.slice(piece.from, piece.to)
  const options = doc.format === 'script2prompt' ? {
    durationLimitSeconds: doc.durationLimit ?? DEFAULT_SHOT_DURATION_LIMIT,
    timingBlocks: doc.pending ? 'pending' as const : 'initialized' as const,
  } : undefined
  return { text, inlineBlocks, precisionTiming, timing, options }
}

export function createShotDocument(source: EditorProjection, options?: DocumentOptions, keepIds = false): ShotDocument {
  const { text, inlineBlocks, precisionTiming, timing } = source
  const content: ShotDocument['content'] = []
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
        ? /^([^\s：:（）()[\]]+)(?:（([^（）]+)）)?：$/u.exec(prefix) : null
      if (!cue) parts.push(...slice(cursor, from))
      const body = slice(from, to)
      if (config.kind === 'action') {
        parts.push({ type: 'action', id: keepIds ? config.id : undefined, content: body, duration: config.secondsPerShot,
          count: config.shotCount === 1 ? undefined : config.shotCount })
      } else {
        parts.push({ type: 'dialogue', id: keepIds ? config.id : undefined, speaker: cue?.[1], description: cue?.[2], content: body,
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
  return options ? { format: 'script2prompt', version: 4, durationLimit: options.durationLimitSeconds,
    ...(options.timingBlocks === 'pending' && { pending: true as const }), content }
    : { format: 'script2prompt-fragment', version: 4, content, layout: 'lines' }
}

export function documentForDetail(detail: Pick<ShotDetail, 'text' | 'timingSegments' | 'precisionTiming' | 'inlineBlocks' | 'durationLimitSeconds' | 'timingBlocks'>, names: string[], keepIds = false) {
  const { text, inlineBlocks = [], precisionTiming = [], timingSegments } = detail
  const timing = resolveTimingSegments(text, names, timingSegments, inlineBlocks).map(({ start, end, config }) => ({ from: start, to: end, config }))
  return createShotDocument({ text, inlineBlocks, precisionTiming, timing }, detail, keepIds)
}

export function editorFields(document: ShotDocument) {
  const { text, inlineBlocks, precisionTiming, timing, options } = projectDocument(document)
  if (!options) throw Error('分镜存档需要完整文档')
  return { ...options, text, inlineBlocks, precisionTiming: precisionTiming.length ? precisionTiming : undefined,
    timingSegments: timing.map(entry => entry.config) }
}

// The same document represents both the active detail and every inactive version.
function storeDetail<T extends ShotDetail>(detail: T, names: string[]) {
  if (!detail.timingBlocks) {
    detail = { ...detail }
    normalizeShotTiming(detail)
    migrateTimingBlocks(detail)
  }
  const { text, inlineBlocks, precisionTiming, timingSegments, durationLimitSeconds, timingBlocks, ...metadata } = detail
  const speakers = names.concat((detail.characters ?? []).map(character => character.name))
  const document = documentForDetail({
    text, inlineBlocks: inlineBlocks ?? identifyLegacyShotBlocks(text, speakers, timingSegments),
    precisionTiming, timingSegments, durationLimitSeconds, timingBlocks,
  }, speakers)
  return { ...metadata, document }
}

export function storeEpisode(episode: Episode, assets: CharacterAsset[]) {
  const names = assets.map(asset => asset.name)
  return {
    ...episode,
    shots: episode.shots.map(shot => ({
      ...storeDetail(shot, names),
      detailVersions: shot.detailVersions.map(({ id, detail }) => ({ id, detail: detail && storeDetail(detail, names) })),
    })),
  }
}

export type StoredEpisode = ReturnType<typeof storeEpisode>

function restoreDetail<T extends { document: ShotDocument }>({ document, ...metadata }: T) {
  return { ...metadata, ...editorFields(shotDocumentSchema.parse(document)) }
}

export function restoreEpisode(episode: Episode | StoredEpisode): Episode {
  return {
    ...episode,
    shots: episode.shots.map(shot => {
      if (!('document' in shot)) return shot
      return {
        ...restoreDetail(shot),
        detailVersions: shot.detailVersions.map(({ id, detail }) => ({ id, detail: detail && restoreDetail(detail) })),
      }
    }),
  }
}
