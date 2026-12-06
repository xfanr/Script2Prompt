import { FIRST_FRAME_SECONDS, firstFrameBodyStart, parseShotComments } from './firstFrame'
import { analyzeDialogueTiming, resolveTimingSegments, type DialogueVoiceCue, type ResolvedTimingSegment } from './timing'
import { DIALOGUE_SPEECH_RATE_LABELS, SHOT_CAMERA_GROUPS } from './types'
import type { Shot, ShotCameraSettings, ShotTimeBlock, ShotTimingSegment } from './types'

export const FIRST_FRAME_TIMING = { number: 1, tenths: FIRST_FRAME_SECONDS * 10 }

type TimingSource = Pick<Shot, 'text' | 'inlineBlocks' | 'firstFrameMode' | 'precisionTiming' | 'timingDisplay' | 'thirtySecondMode' | 'timingSegments'>

export interface ShotTimingRow {
  number: number
  lineStart: number
  end: number
  position: number
  hidden: boolean
  camera?: ShotCameraSettings
  segments: ResolvedTimingSegment[]
  extras: { lineStart: number; tenths: number }[]
  requestedTenths: number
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

function bodyLines(timingText: string, from = 0) {
  let offset = from
  return timingText.slice(from).split('\n').flatMap(line => {
    const start = offset
    const end = start + line.length
    offset = end + 1
    const position = line.search(/\S/u)
    return position < 0 ? [] : [{ start, end, position: start + position }]
  })
}

function timingRows(shot: TimingSource, lines: ReturnType<typeof bodyLines>, segments: ResolvedTimingSegment[]) {
  const overrides = new Map(shot.precisionTiming?.map(block => [block.lineStart, block]))
  const presets = shot.inlineBlocks?.filter(block => block.kind === 'preset-timing') ?? []
  let presetIndex = 0
  let previousPreset: typeof presets[number] | undefined
  let cursor = 0
  let number = Number(shot.firstFrameMode)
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
    const hidden = override?.hidden === true
    const previous = rows.at(-1)
    const extras = extraTenths ? [{ lineStart: start, tenths: extraTenths }] : []
    while (presets[presetIndex]?.to <= start) presetIndex += 1
    const preset = presets[presetIndex]?.from < end ? presets[presetIndex] : undefined
    if (hidden && previous && preset === previousPreset) {
      previous.end = end
      previous.segments.push(...pieces)
      previous.extras.push(...extras)
    } else {
      rows.push({
        number: hidden ? 0 : ++number, lineStart: start, end, position, hidden, camera: override?.camera,
        segments: pieces, extras, requestedTenths: 0, tenths: 0,
      })
    }
    previousPreset = preset
  }
  for (const row of rows) row.requestedTenths = rowDuration(row.segments, row.extras)
  return rows
}

function fitShotTiming(rows: ShotTimingRow[], firstFrameMode: boolean, thirtySecondMode: boolean) {
  const firstFrameTenths = firstFrameMode ? FIRST_FRAME_TIMING.tenths : 0
  const budget = (thirtySecondMode ? 300 : 150) - firstFrameTenths
  const requested = rows.map(row => row.requestedTenths)
  const total = requested.reduce((sum, duration) => sum + duration, 0)
  const fitted = total > budget ? allocateTenths(requested, budget) : requested
  return {
    rows: rows.map((row, index) => ({ ...row, tenths: fitted[index] })),
    requestedTenths: total + firstFrameTenths,
    totalTenths: Math.min(total, budget) + firstFrameTenths,
    firstFrame: FIRST_FRAME_TIMING,
  }
}

export function outputShotTiming(shot: TimingSource & Pick<Shot, 'characters'>, segments = resolveTimingSegments(shot.text, shot.characters.map(character => character.name), shot.timingSegments, shot.inlineBlocks)) {
  const { timingText } = parseShotComments(shot.text)
  const bodyStart = shot.firstFrameMode ? firstFrameBodyStart(timingText, shot.precisionTiming) : 0
  return { ...fitShotTiming(timingRows(shot, bodyLines(timingText, bodyStart), segments), shot.firstFrameMode, shot.thirtySecondMode), bodyStart }
}

export type ShotTiming = ReturnType<typeof outputShotTiming>

export function shotCameraParts(camera?: ShotCameraSettings) {
  return camera ? [...SHOT_CAMERA_GROUPS.map(group => camera[group.key]), camera.text].filter((part): part is string => Boolean(part)) : []
}

function shotCameraLabel(camera?: ShotCameraSettings) {
  const text = shotCameraParts(camera).join('，').replace(/[，、。,.]+$/u, '')
  return text ? `${text}。` : ''
}

export function precisionTimingLabel(row: Pick<ShotTimingRow, 'number' | 'tenths' | 'camera'>) {
  const seconds = (row.tenths / 10).toFixed(1)
  return `分镜${row.number}：（${seconds}秒。${shotCameraLabel(row.camera)}）`
}

export function annotateShotTiming(
  text: string, rows: ShotTimingRow[], precise: boolean,
  voiceAnnotation: (cue: DialogueVoiceCue, selected: string | undefined, speed: string, tone: string) => string,
  bodyStart = 0,
) {
  let start = bodyStart
  const parts: string[] = []
  const labels: string[] = []
  for (const row of rows) {
    const camera = !row.hidden && !precise ? shotCameraLabel(row.camera) : ''
    if (!row.hidden && (precise || camera)) {
      parts.push(text.slice(start, row.position), `\uE003${labels.length}\uE004`)
      labels.push(precise ? precisionTimingLabel(row) : `（${camera}）`)
      start = row.position
    }
    for (const segment of row.segments) {
      const { config, sourceTone, dialogueTone, voiceCue } = segment
      if (config.kind !== 'dialogue') continue
      const speed = config.showSpeechRate === false ? '' : `语速${DIALOGUE_SPEECH_RATE_LABELS[config.speechRate]}`
      if (voiceCue) {
        // Protect the cue and its instructions from the standalone marker formatter.
        parts.push(text.slice(start, voiceCue.from), `\uE003${labels.length}\uE004`)
        const marker = voiceCue.marker === '手机VO' ? '手机传来的VO' : voiceCue.marker
        const instructions = voiceAnnotation(voiceCue, config.voiceCharacterId, speed, dialogueTone ?? '')
        labels.push(`${marker}（${instructions}）`)
        start = voiceCue.to
      }
      const label = voiceCue ? '' : [speed, dialogueTone].filter(Boolean).join('，')
      if (!label && !sourceTone) continue
      parts.push(text.slice(start, sourceTone?.from ?? segment.start))
      if (label) {
        // Insert the label after formatting so user-entered text stays literal.
        parts.push(`\uE003${labels.length}\uE004`)
        labels.push(`（${label}）`)
      }
      start = sourceTone?.to ?? segment.start
    }
  }
  return { text: parts.join('') + text.slice(start), labels }
}

export function normalizeShotTimeSettings(shot: Pick<TimingSource, 'text' | 'inlineBlocks' | 'firstFrameMode' | 'timingDisplay'>, value: unknown) {
  const explicitMode = shot.timingDisplay === 'precise' || shot.timingDisplay === 'ordinary' ? shot.timingDisplay : undefined
  if (value == null) return { timingDisplay: explicitMode ?? 'ordinary', precisionTiming: undefined } as const
  const legacy = value as { enabled?: unknown; overrides?: unknown } | undefined
  const records = Array.isArray(value) ? value : legacy?.overrides
  const byLine = new Map<number, ShotTimeBlock>()
  const lines = bodyLines(parseShotComments(shot.text).timingText)
  const lineStarts = new Set(lines.map(line => line.start))
  if (Array.isArray(records)) for (const entry of records) {
    if (!entry || !lineStarts.has(entry.lineStart)) continue
    const { lineStart } = entry
    const block: ShotTimeBlock = { lineStart }
    if (entry.hidden === true) block.hidden = true
    if (Number.isSafeInteger(entry.tenths) && entry.tenths >= 0) block.tenths = entry.tenths
    const camera: ShotCameraSettings = {}
    if (entry.camera) for (const key of [...SHOT_CAMERA_GROUPS.map(group => group.key), 'text'] as const) {
      const part = entry.camera[key]
      if (typeof part === 'string' && part.trim()) camera[key] = part.trim()
    }
    if (camera.movement === '固定镜头') camera.movement = '镜头静止'
    else if (camera.movement === '跟拍拍摄') camera.movement = '跟随拍摄'
    if (Object.keys(camera).length) block.camera = camera
    if (block.hidden || block.tenths !== undefined || block.camera) byLine.set(lineStart, block)
  }
  const legacyGenerated = !Array.isArray(value) && legacy?.enabled === true && lines.length > 0
  const hasLegacyTimeBlocks = [...byLine.values()].some(block => block.hidden || block.tenths !== undefined)
  const timingDisplay = explicitMode ?? (hasLegacyTimeBlocks || legacyGenerated ? 'precise' : 'ordinary')
  if (!explicitMode && timingDisplay === 'precise') for (const line of lines) {
    if (byLine.has(line.start)) continue
    const hasDialogue = shot.inlineBlocks?.some(block => block.kind === 'dialogue' && block.from >= line.start && block.to <= line.end)
    byLine.set(line.start, legacyGenerated ? { lineStart: line.start, tenths: hasDialogue ? 0 : 20 } : { lineStart: line.start, hidden: true })
  }
  return { timingDisplay, precisionTiming: byLine.size ? [...byLine.values()].sort((a, b) => a.lineStart - b.lineStart) : undefined } as const
}
