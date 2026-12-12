import { FIRST_FRAME_SECONDS, firstFrameBodyStart, hasFirstFrame, parseShotComments } from './firstFrame'
import { analyzeDialogueTiming, dialogueCueNotes, resolveTimingSegments, type DialogueVoiceCue, type ResolvedTimingSegment } from './timing'
import { DEFAULT_SHOT_DURATION_LIMIT, SHOT_CAMERA_GROUPS, SHOT_DURATION_LIMITS } from './types'
import type { Shot, ShotCameraSettings, ShotDetail, ShotDurationLimit, ShotTimeBlock, ShotTimingSegment } from './types'

export const FIRST_FRAME_TIMING = { startTenths: 0, tenths: FIRST_FRAME_SECONDS * 10 }

type TimingSource = Pick<Shot, 'text' | 'inlineBlocks' | 'precisionTiming' | 'timingBlocks' | 'durationLimitSeconds' | 'timingSegments'>

export interface ShotTimingRow {
  lineStart: number
  end: number
  position: number
  hidden: boolean
  camera?: ShotCameraSettings
  segments: ResolvedTimingSegment[]
  extras: { lineStart: number; tenths: number }[]
  requestedTenths: number
  requestedStartTenths: number
  startTenths: number
  tenths: number
}

export function segmentTenths(segment: ShotTimingSegment) {
  return segment.kind === 'action'
    ? Math.round(segment.shotCount * segment.secondsPerShot * 10)
    : segment.durationTenths ?? Math.round(analyzeDialogueTiming(segment.sourceText, segment.speechRate).totalSeconds * 10)
}

function allocateTenths(weights: number[], target: number) {
  const sum = weights.reduce((total, value) => total + value, 0)
  const scaled = weights.map(weight => sum ? weight * target / sum : target / weights.length)
  const result = scaled.map(Math.floor)
  const remainder = target - result.reduce((total, value) => total + value, 0)
  const fractions = scaled.map((value, index) => ({ index, fraction: value - result[index] }))
    .sort((a, b) => b.fraction - a.fraction)
  for (const { index } of fractions.slice(0, remainder)) result[index] += 1
  return result
}

export function rowDuration(segments: ResolvedTimingSegment[], extras: ShotTimingRow['extras']) {
  return segments.reduce((sum, piece) => sum + segmentTenths(piece.config), extras.reduce((sum, extra) => sum + extra.tenths, 0))
}

function bodyLines(timingText: string, from = 0, keptEmpty?: ReadonlySet<number>) {
  let offset = from
  return timingText.slice(from).split('\n').flatMap(line => {
    const start = offset
    const end = start + line.length
    offset = end + 1
    const position = line.search(/\S/u)
    return position < 0 && !keptEmpty?.has(start) ? [] : [{ start, end, position: start + Math.max(0, position) }]
  })
}

function timingRows(shot: TimingSource, lines: ReturnType<typeof bodyLines>, segments: ResolvedTimingSegment[]) {
  const overrides = new Map(shot.precisionTiming?.map(block => [block.lineStart, block]))
  let cursor = 0
  const rows: ShotTimingRow[] = []
  for (const { start, end, position } of lines) {
    while (segments[cursor]?.start < start) cursor += 1
    const first = cursor
    while (segments[cursor]?.start < end) cursor += 1
    let pieces = segments.slice(first, cursor)
    const override = overrides.get(start)
    const actions = pieces.filter(piece => piece.config.kind === 'action')
    let extraTenths = override?.tenths ?? 0
    if (override?.tenths !== undefined && actions.length) {
      const durations = allocateTenths(actions.map(piece => segmentTenths(piece.config)), extraTenths)
      let index = 0
      pieces = pieces.map(piece => piece.config.kind === 'action' ? {
        ...piece,
        config: { ...piece.config, shotCount: 1, secondsPerShot: durations[index++] / 10 },
      } : piece)
      extraTenths = 0
    }
    const hidden = !override || override.hidden === true
    const previous = rows.at(-1)
    const extras = extraTenths ? [{ lineStart: start, tenths: extraTenths }] : []
    if (hidden && previous) {
      previous.end = end
      previous.segments.push(...pieces)
      previous.extras.push(...extras)
    } else {
      rows.push({
        lineStart: start, end, position, hidden, camera: override?.camera,
        segments: pieces, extras, requestedTenths: 0, requestedStartTenths: 0, startTenths: 0, tenths: 0,
      })
    }
  }
  for (const row of rows) row.requestedTenths = rowDuration(row.segments, row.extras)
  return rows
}

function fitShotTiming(rows: ShotTimingRow[], firstFrameMode: boolean, durationLimitSeconds: ShotDurationLimit) {
  const firstFrameTenths = firstFrameMode ? FIRST_FRAME_TIMING.tenths : 0
  const budget = durationLimitSeconds * 10 - firstFrameTenths
  const requested = rows.map(row => row.requestedTenths)
  const total = requested.reduce((sum, duration) => sum + duration, 0)
  const fitted = total > budget ? allocateTenths(requested, budget) : requested
  let startTenths = firstFrameTenths
  let requestedStartTenths = firstFrameTenths
  for (const [index, row] of rows.entries()) {
    row.startTenths = startTenths
    row.requestedStartTenths = requestedStartTenths
    row.tenths = fitted[index]
    startTenths += row.tenths
    requestedStartTenths += row.requestedTenths
  }
  return {
    rows,
    requestedTenths: requestedStartTenths,
    totalTenths: startTenths,
    firstFrame: firstFrameMode ? FIRST_FRAME_TIMING : undefined,
  }
}

export function outputShotTiming(shot: TimingSource & Pick<Shot, 'characters'>, segments = resolveTimingSegments(shot.text, shot.characters.map(character => character.name), shot.timingSegments, shot.inlineBlocks)) {
  const { timingText } = parseShotComments(shot.text)
  const firstFrame = hasFirstFrame(shot.precisionTiming)
  const bodyStart = firstFrame ? firstFrameBodyStart(timingText, shot.precisionTiming) : 0
  const keptEmpty = new Set(shot.precisionTiming?.flatMap(block => block.keepOnEmpty && !block.hidden && !block.firstFrame ? [block.lineStart] : []))
  return { ...fitShotTiming(timingRows(shot, bodyLines(timingText, bodyStart, keptEmpty), segments), firstFrame, shot.durationLimitSeconds), bodyStart }
}

export type ShotTiming = ReturnType<typeof outputShotTiming>

export function shotCameraParts(camera?: ShotCameraSettings) {
  return camera ? [...SHOT_CAMERA_GROUPS.map(group => camera[group.key]), camera.text].filter((part): part is string => Boolean(part)) : []
}

function shotCameraLabel(camera?: ShotCameraSettings) {
  const text = shotCameraParts(camera).join('｜').replace(/[，、。,.｜]+$/u, '')
  return text ? `${text}。` : ''
}

export function shotTimingLabel(
  { startTenths, tenths, camera }: Pick<ShotTimingRow, 'startTenths' | 'tenths' | 'camera'>,
  precise: boolean,
) {
  const settings = shotCameraLabel(camera)
  if (!precise) return settings
  const timestamp = `${startTenths / 10}-${(startTenths + tenths) / 10}秒`
  return settings ? `${timestamp}：${settings}` : timestamp
}

export function annotateShotTiming(
  text: string, rows: ShotTimingRow[], precise: boolean,
  voiceAnnotation: (cue: DialogueVoiceCue, selected: string | undefined, notes: string) => string,
  bodyStart = 0,
) {
  let start = bodyStart
  let hasPreviousShot = false
  const parts: string[] = []
  const labels: string[] = []
  for (const row of rows) {
    const hasBody = Boolean(row.segments.length || text.slice(row.lineStart, row.end).trim())
    if (!row.hidden) {
      const heading = shotTimingLabel(row, precise)
      if (heading || hasBody) {
        const lineStart = Math.max(start, row.lineStart)
        const position = text.slice(lineStart, row.position).trim() ? row.position : lineStart
        const bodyStartsHere = /^[^\S\n]*\S/u.test(text.slice(position, row.end))
        parts.push(text.slice(start, position), `\uE003${labels.length}\uE004`)
        labels.push(`${hasPreviousShot ? '\n' : ''}${heading}${heading && bodyStartsHere ? '\n' : ''}`)
        start = position
        hasPreviousShot = true
      }
    }
    if (hasBody) hasPreviousShot = true
    for (const segment of row.segments) {
      const { config, sourceTone, legacyTone, dialogueNotes, dialogueCueEnd, voiceCue } = segment
      if (config.kind !== 'dialogue') continue
      if (voiceCue) {
        // Protect the cue and its instructions from the standalone marker formatter.
        parts.push(text.slice(start, voiceCue.from), `\uE003${labels.length}\uE004`)
        const marker = voiceCue.marker === '手机VO' ? '手机传来的VO' : voiceCue.marker
        const instructions = voiceAnnotation(voiceCue, config.voiceCharacterId, dialogueNotes ?? '')
        labels.push(`${marker}（${instructions}）`)
        start = voiceCue.to
      } else {
        const from = dialogueCueEnd?.from ?? segment.start
        const to = dialogueCueEnd?.to ?? from
        if (legacyTone || from < to) {
          const notes = dialogueCueNotes(text, dialogueCueEnd)
          parts.push(text.slice(start, from))
          if (notes || legacyTone) {
            // Preserve the generated instructions while formatting references in the original notes.
            const legacy = legacyTone ? `\uE003${labels.length}\uE004` : ''
            if (legacyTone) labels.push(legacyTone)
            parts.push(`（${[notes, legacy].filter(Boolean).join('，')}）`)
          }
          start = to
        }
      }
      if (sourceTone) {
        parts.push(text.slice(start, sourceTone.from))
        start = sourceTone.to
      }
    }
  }
  return { text: parts.join('') + text.slice(start), labels }
}

export function isShotDurationLimit(value: unknown): value is ShotDurationLimit {
  return SHOT_DURATION_LIMITS.some(limit => limit === value)
}

type LegacyShotTiming = ShotDetail & { thirtySecondMode?: unknown; timingDisplay?: unknown }

export function normalizeShotTiming(detail: LegacyShotTiming, source: LegacyShotTiming = detail) {
  const { durationLimitSeconds, thirtySecondMode, timingDisplay, showOutputSeconds } = source
  const legacyLimit = thirtySecondMode === false ? 15 : thirtySecondMode === true ? 30 : DEFAULT_SHOT_DURATION_LIMIT
  detail.durationLimitSeconds = isShotDurationLimit(durationLimitSeconds)
    ? durationLimitSeconds : legacyLimit
  detail.showOutputSeconds = typeof showOutputSeconds === 'boolean' ? showOutputSeconds : timingDisplay === 'hidden' ? false : undefined
  Object.assign(detail, normalizeShotTimeSettings(detail, detail.precisionTiming, timingDisplay))
  delete detail.thirtySecondMode
  delete detail.timingDisplay
}

export function normalizeShotTimeSettings(shot: Pick<TimingSource, 'text' | 'inlineBlocks' | 'timingBlocks'>, value: unknown, legacyDisplay?: unknown) {
  if (value == null) return { precisionTiming: undefined } as const
  const legacy = value as { enabled?: unknown; overrides?: unknown } | undefined
  const records = Array.isArray(value) ? value : legacy?.overrides
  const byLine = new Map<number, ShotTimeBlock>()
  const lines = bodyLines(parseShotComments(shot.text).timingText)
  const lineStarts = new Set(lines.map(line => line.start))
  if (Array.isArray(records)) for (const entry of records) {
    if (!entry) continue
    const { lineStart } = entry
    const keepOnEmpty = entry.keepOnEmpty === true && Number.isSafeInteger(lineStart) && lineStart <= shot.text.length
      && (lineStart === 0 || shot.text[lineStart - 1] === '\n')
    const firstFrame = entry.firstFrame === true && lineStart === 0
    if (!lineStarts.has(lineStart) && !keepOnEmpty && !firstFrame) continue
    const block: ShotTimeBlock = { lineStart }
    if (firstFrame) block.firstFrame = true
    else if (entry.hidden === true) block.hidden = true
    if (keepOnEmpty) block.keepOnEmpty = true
    if (Number.isSafeInteger(entry.tenths) && entry.tenths >= 0) block.tenths = entry.tenths
    const camera: ShotCameraSettings = {}
    if (entry.camera) for (const key of [...SHOT_CAMERA_GROUPS.map(group => group.key), 'text'] as const) {
      const part = entry.camera[key]
      if (typeof part === 'string' && part.trim()) camera[key] = part.trim()
    }
    if (camera.movement === '固定镜头') camera.movement = '镜头静止'
    else if (camera.movement === '跟拍拍摄') camera.movement = '跟随拍摄'
    if (Object.keys(camera).length) block.camera = camera
    if (shot.timingBlocks || block.firstFrame || block.hidden || block.keepOnEmpty || block.tenths !== undefined || block.camera) byLine.set(lineStart, block)
  }
  const legacyGenerated = !Array.isArray(value) && legacy?.enabled === true && lines.length > 0
  const hasLegacyTimeBlocks = [...byLine.values()].some(block => block.hidden || block.tenths !== undefined)
  const hasStoredMode = legacyDisplay === 'ordinary' || legacyDisplay === 'precise' || legacyDisplay === 'hidden'
  if (!hasStoredMode && !shot.timingBlocks && (hasLegacyTimeBlocks || legacyGenerated)) for (const line of lines) {
    if (byLine.has(line.start)) continue
    const hasDialogue = shot.inlineBlocks?.some(block => block.kind === 'dialogue' && block.from >= line.start && block.to <= line.end)
    byLine.set(line.start, legacyGenerated ? { lineStart: line.start, tenths: hasDialogue ? 0 : 20 } : { lineStart: line.start, hidden: true })
  }
  return { precisionTiming: byLine.size ? [...byLine.values()].sort((a, b) => a.lineStart - b.lineStart) : undefined } as const
}

export function migrateTimingBlocks(detail: Pick<ShotDetail, 'text' | 'precisionTiming' | 'timingBlocks'>) {
  if (detail.timingBlocks === 'pending' || detail.timingBlocks === 'initialized') return
  const byLine = new Map(detail.precisionTiming?.map(block => [block.lineStart, block]))
  const { timingText } = parseShotComments(detail.text)
  const firstEnd = timingText.indexOf('\n')
  const from = hasFirstFrame(detail.precisionTiming) ? (firstEnd < 0 ? timingText.length : firstEnd + 1) : 0
  for (const { start } of bodyLines(timingText, from)) {
    if (!byLine.has(start)) byLine.set(start, { lineStart: start })
  }
  detail.precisionTiming = byLine.size ? [...byLine.values()].sort((a, b) => a.lineStart - b.lineStart) : undefined
  detail.timingBlocks = detail.text.trim() || byLine.size ? 'initialized' : 'pending'
}

export function applyScriptTiming(detail: ShotDetail, previous: ShotDetail, text: string) {
  let blocks = previous.precisionTiming ?? []
  const firstFrame = hasFirstFrame(blocks)
  if (text !== previous.text && blocks.length) {
    const linesWithOffsets = (source: string) => {
      let offset = 0
      return source.split('\n').map(line => {
        const start = offset
        offset += line.length + 1
        return { line, start }
      })
    }
    const before = linesWithOffsets(previous.text)
    const after = linesWithOffsets(text)
    const targets = new Map<number, number>()
    let start = 0
    let oldEnd = before.length
    let newEnd = after.length
    // Keep unchanged lines in place, and match rewrites by position when the changed span stays the same length.
    while (start < oldEnd && start < newEnd && before[start].line === after[start].line) {
      targets.set(before[start].start, after[start].start)
      start++
    }
    while (oldEnd > start && newEnd > start && before[oldEnd - 1].line === after[newEnd - 1].line) {
      targets.set(before[--oldEnd].start, after[--newEnd].start)
    }
    let beforeIndex = start
    let afterIndex = start
    for (let index = start; index <= oldEnd; index++) {
      const target = index === oldEnd ? newEnd
        : after.findIndex(({ line }, position) => position >= afterIndex && position < newEnd && line === before[index].line)
      if (target < 0) continue
      if (index - beforeIndex === target - afterIndex) {
        while (beforeIndex < index) targets.set(before[beforeIndex++].start, after[afterIndex++].start)
      }
      if (index < oldEnd) targets.set(before[index].start, after[target].start)
      beforeIndex = index + 1
      afterIndex = target + 1
    }
    blocks = blocks.flatMap(block => {
      if (block.firstFrame) return [block]
      const lineStart = targets.get(block.lineStart)
      return lineStart === undefined || (firstFrame && lineStart === 0) ? [] : [{ ...block, lineStart }]
    })
  }
  if (previous.timingBlocks !== 'initialized') {
    const byLine = new Map(blocks.map(block => [block.lineStart, block]))
    const { timingText } = parseShotComments(text)
    const from = firstFrame ? firstFrameBodyStart(timingText, blocks) : 0
    for (const { start } of bodyLines(timingText, from)) {
      if (!byLine.has(start)) byLine.set(start, { lineStart: start })
    }
    blocks = [...byLine.values()].sort((a, b) => a.lineStart - b.lineStart)
  }
  detail.text = text
  detail.timingBlocks = 'initialized'
  detail.precisionTiming = blocks.length ? blocks : undefined
}
