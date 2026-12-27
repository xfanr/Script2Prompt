import { documentSegments, projectDocument } from './shotDocument'
import { FIRST_FRAME_SECONDS, firstFrameBodyStart, hasFirstFrame } from './firstFrame'
import { englishTiming } from './englishTiming'
import { analyzeDialogueTiming, dialogueCueNotes, type DialogueVoiceCue, type ResolvedTimingSegment } from './timing'
import { DIALOGUE_SPEECH_RATE_LABELS, type DialogueSpeechRate, SHOT_CAMERA_GROUPS, SHOT_DURATION_LIMITS } from './types'
import type { ShotCameraSettings, ShotDetail, ShotDurationLimit, ShotTimingSegment } from './types'

export const actionPresets = [0, 1, 1.5, 2, 2.5, 3, 4].map(value => ({ value, label: String(value) }))
export const speechRateOptions = (Object.keys(DIALOGUE_SPEECH_RATE_LABELS) as DialogueSpeechRate[])
  .map(value => ({ value, label: DIALOGUE_SPEECH_RATE_LABELS[value] }))

export const FIRST_FRAME_TIMING = { startTenths: 0, tenths: FIRST_FRAME_SECONDS * 10 }

type TimingSource = ReturnType<typeof projectDocument>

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
    : segment.durationTenths ?? (segment.englishText
      ? englishTiming(segment.englishText, segment.speechRate).tenths
      : Math.round(analyzeDialogueTiming(segment.sourceText, segment.speechRate).totalSeconds * 10))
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

export function outputShotTiming(detail: Pick<ShotDetail, 'content' | 'durationLimitSeconds'>, shot = projectDocument(detail.content), translations?: Record<string, string>) {
  const segments = documentSegments(shot)
  if (translations) for (const segment of segments) {
    const config = segment.config
    if (config.kind === 'dialogue' && config.translationId)
      segment.config = { ...config, englishText: translations[config.translationId]?.trim() }
  }
  const { timingText } = shot
  const firstFrame = hasFirstFrame(shot.precisionTiming)
  const bodyStart = firstFrame ? firstFrameBodyStart(timingText, shot.precisionTiming) : 0
  const keptEmpty = new Set(shot.precisionTiming?.flatMap(block => block.keepOnEmpty && !block.hidden && !block.firstFrame ? [block.lineStart] : []))
  const rows = timingRows(shot, bodyLines(timingText, bodyStart, keptEmpty), segments)
  const frameDialogues = translations && firstFrame ? segments.filter(s => s.start < bodyStart && s.config.kind === 'dialogue') : []
  return { ...fitShotTiming(rows, firstFrame, detail.durationLimitSeconds), bodyStart, frameDialogues }
}

export type ShotTiming = ReturnType<typeof outputShotTiming> & { outputSeconds?: number }

// Only prompt timestamps use whole seconds. Keep the editor and speech estimates in tenths.
export function integerOutputTiming(timing: ShotTiming) {
  const { firstFrame, rows, totalTenths } = timing
  const frameSeconds = firstFrame ? 1 : 0
  const weights = rows.map(row => row.requestedTenths)
  const sum = weights.reduce((a, b) => a + b, 0)
  const budget = sum ? (timing.outputSeconds ?? Math.max(4, Math.ceil(totalTenths / 10))) - frameSeconds : 0
  let remaining = weights.filter(Boolean).length
  const minimum = remaining <= budget ? 1 : 0
  let elapsed = 0
  let boundary = 0
  return {
    bodyStart: timing.bodyStart,
    firstFrame: firstFrame && { startTenths: 0, tenths: 10 },
    rows: rows.map((row, i) => {
      const start = boundary
      if (weights[i]) {
        elapsed += weights[i]
        remaining--
        const proportional = Math.round(elapsed * budget / sum)
        boundary = Math.min(budget - remaining * minimum, Math.max(start + minimum, proportional))
      }
      return { ...row, startTenths: (frameSeconds + start) * 10, tenths: (boundary - start) * 10 }
    }),
  }
}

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

export function renderSpeech(text: string, english: string, labels: string[]) {
  let inserted = false
  // Preserve inline directions, comments and material references in the Chinese prompt.
  return text.split(/(（[^）]*）|\([^)]*\)|[\[\uE002][^\]]+\]|\/\*.*?\*\/)/gs).map((piece, i) => {
    if (i % 2 || !piece.trim()) return piece
    if (inserted) return ''
    inserted = true
    return `\uE003${labels.push(english) - 1}\uE004`
  }).join('')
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
      const heading = shotTimingLabel(row, precise && row.tenths > 0)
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
        const instructions = voiceAnnotation(voiceCue, voiceCue.marker === 'OS' ? undefined : config.voiceCharacterId, dialogueNotes ?? '')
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
      if (config.englishText) {
        const from = Math.max(segment.start, start)
        parts.push(text.slice(start, from), renderSpeech(text.slice(from, segment.end), config.englishText, labels))
        start = segment.end
      }
    }
  }
  return { text: parts.join('') + text.slice(start), labels }
}

export function isShotDurationLimit(value: unknown): value is ShotDurationLimit {
  return SHOT_DURATION_LIMITS.some(limit => limit === value)
}
