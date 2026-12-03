import { FIRST_FRAME_SECONDS, parseFirstFrameText } from './firstFrame'
import { analyzeDialogueTiming } from './timing'
import type { Shot, ShotTimeBlock } from './types'

export const FIRST_FRAME_TIMING = { number: 1, tenths: FIRST_FRAME_SECONDS * 10 }
const MAX_OUTPUT_TENTHS = 300
type TimingSource = Pick<Shot, 'text' | 'inlineBlocks' | 'firstFrameMode'>

function timingRows(shot: TimingSource, settings?: Map<number | null, number | undefined>) {
  const dialogues = shot.inlineBlocks?.filter(block => block.kind === 'dialogue') ?? []
  let offset = 0
  let number = shot.firstFrameMode ? 1 : 0
  return parseFirstFrameText(shot.text, shot.firstFrameMode, shot.inlineBlocks).timingText.split('\n').flatMap(line => {
    const lineStart = offset
    const lineEnd = lineStart + line.length
    offset = lineEnd + 1
    const firstContent = line.search(/\S/u)
    if (settings && !settings.has(lineStart)) return []
    if (firstContent < 0 && (!settings || shot.text.slice(lineStart, lineEnd).trim())) return []
    const spoken = dialogues.flatMap(block => {
      if (block.from < lineStart || block.to > lineEnd) return []
      const text = line.slice(block.from - lineStart, block.to - lineStart).trim()
      return text ? [{ from: block.from, text, speechRate: block.speechRate }] : []
    })
    const extraTenths = settings?.get(lineStart) ?? (spoken.length ? 0 : 20)
    const speechSeconds = spoken.reduce((total, line) => total + analyzeDialogueTiming(line.text, line.speechRate).totalSeconds, 0)
    return [{ number: ++number, lineStart, position: firstContent < 0 ? lineEnd : lineStart + firstContent, spoken, extraTenths, tenths: extraTenths + Math.round(speechSeconds * 10) }]
  })
}

export function generateShotTimeBlocks(shot: TimingSource): ShotTimeBlock[] {
  return [
    ...(shot.firstFrameMode ? [{ lineStart: null, tenths: FIRST_FRAME_TIMING.tenths }] : []),
    ...timingRows(shot).map(({ lineStart, extraTenths }) => ({ lineStart, tenths: extraTenths })),
  ]
}

export function precisionTimingRows(shot: TimingSource & Pick<Shot, 'precisionTiming'>) {
  if (!shot.precisionTiming?.length) return []
  return timingRows(shot, new Map(shot.precisionTiming.map(({ lineStart, tenths }) => [lineStart, tenths])))
}

export type PrecisionTimingRow = ReturnType<typeof precisionTimingRows>[number]

export function draftShotTimeBlock(shot: TimingSource, lineStart: number) {
  return timingRows(shot, new Map([[lineStart, undefined]]))[0]
}

export function outputShotTiming(shot: TimingSource & Pick<Shot, 'precisionTiming'>) {
  const rows = precisionTimingRows(shot)
  const durations = [...(shot.firstFrameMode ? [FIRST_FRAME_TIMING.tenths] : []), ...rows.map(row => row.tenths)]
  const total = durations.reduce((sum, duration) => sum + duration, 0)
  if (total <= MAX_OUTPUT_TENTHS) return { rows, firstFrame: FIRST_FRAME_TIMING }

  const scaled = durations.map(duration => duration * MAX_OUTPUT_TENTHS / total)
  const tenths = scaled.map(Math.floor)
  const remainder = MAX_OUTPUT_TENTHS - tenths.reduce((sum, duration) => sum + duration, 0)
  // Distribute the remaining tenths by fractional size so the displayed durations add up exactly.
  const fractions = scaled.map((value, index) => ({ index, fraction: value - tenths[index] }))
    .sort((a, b) => b.fraction - a.fraction)
  for (const { index } of fractions.slice(0, remainder)) tenths[index] += 1

  return {
    firstFrame: { ...FIRST_FRAME_TIMING, tenths: shot.firstFrameMode ? tenths[0] : FIRST_FRAME_TIMING.tenths },
    rows: rows.map((row, index) => ({ ...row, tenths: tenths[index + Number(shot.firstFrameMode)] })),
  }
}

export function precisionTimingLabel(row: Pick<PrecisionTimingRow, 'number' | 'tenths'>, format: 'editor' | 'output' = 'output') {
  const seconds = row.tenths / 10
  return `分镜${row.number}：${format === 'editor' ? seconds.toFixed(1) : seconds}秒，`
}

export function addPrecisionTimingLabels(text: string, rows: PrecisionTimingRow[]) {
  let start = 0
  const parts = rows.map(row => {
    const part = text.slice(start, row.position) + precisionTimingLabel(row)
    start = row.position
    return part
  })
  return parts.join('') + text.slice(start)
}

export function normalizePrecisionTiming(value: unknown, shot: TimingSource): ShotTimeBlock[] | undefined {
  if (!value || typeof value !== 'object') return undefined
  const legacy = value as { enabled?: unknown; overrides?: unknown }
  const records = Array.isArray(value) ? value : legacy.overrides
  const byLine = new Map<number | null, number>()
  if (Array.isArray(records)) for (const entry of records) {
    if (!entry) continue
    if (entry.lineStart === null) {
      byLine.set(null, FIRST_FRAME_TIMING.tenths)
      continue
    }
    if (!Number.isInteger(entry.lineStart) || entry.lineStart < 0 || entry.lineStart > shot.text.length) continue
    if (entry.lineStart && shot.text[entry.lineStart - 1] !== '\n') continue
    if (Number.isSafeInteger(entry.tenths) && entry.tenths >= 0) byLine.set(entry.lineStart, entry.tenths)
  }
  const blocks = legacy.enabled === true && !Array.isArray(value)
    ? generateShotTimeBlocks(shot).map(block => ({ ...block, tenths: byLine.get(block.lineStart) ?? block.tenths }))
    : [...byLine].sort(([a], [b]) => (a ?? -1) - (b ?? -1)).map(([lineStart, tenths]) => ({ lineStart, tenths }))
  return blocks.length ? blocks : undefined
}
