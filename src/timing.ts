import { parseFirstFrameText } from './firstFrame'
import { shotReferenceRanges } from './shotBlocks'
import type {
  ActionTimingSegment,
  DialogueSpeechRate,
  DialogueTimingSegment,
  ShotTimingSegment,
  ShotInlineBlock,
} from './types'

export const SPEECH_RATE_CHARACTERS_PER_SECOND: Record<DialogueSpeechRate, number> = {
  slow: 5,
  medium: 6,
  fast: 7,
}

export interface ResolvedTimingSegment {
  id: string
  kind: ShotTimingSegment['kind']
  sourceText: string
  start: number
  end: number
  config: ShotTimingSegment
}

export interface TimingAnalysis {
  totalCharacters: number
  dialogueCharacters: number
  dialogueArticulationSeconds: number
  punctuationSeconds: number
  asyncActionSeconds: number
  synchronousActionCount: number
  totalSeconds: number
}

function createTimingSegmentId(kind: ShotTimingSegment['kind']) {
  return `timing-${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function trimRange(text: string, start: number, end: number) {
  while (start < end && /\s/u.test(text[start])) start += 1
  while (end > start && /\s/u.test(text[end - 1])) end -= 1
  return { start, end }
}

function normalizeCharacterNames(characterNames: string[]) {
  return Array.from(new Set(characterNames
    .map((name) => name.replace(/[（(][^（）()]*[）)]/gu, '').trim())
    .filter(Boolean)))
    .sort((a, b) => b.length - a.length)
}

interface ParsedTimingSegment {
  kind: ShotTimingSegment['kind']
  sourceText: string
  start: number
  end: number
  speechRate?: DialogueSpeechRate
}

export function parseTimingSegments(text: string, characterNames: string[], firstFrameMode = false, blocks?: ShotInlineBlock[]): ParsedTimingSegment[] {
  const annotations = parseFirstFrameText(text, firstFrameMode, blocks)
  text = annotations.timingText
  const names = normalizeCharacterNames(characterNames)
  const voiceMarker = '(?:[oO][sS]|[vV][oO])'
  const speakerPattern = names.length
    ? `(${names.map(escapeRegExp).join('|')})\\s*(?:${voiceMarker}\\s*)?|${voiceMarker}\\s*`
    : `${voiceMarker}\\s*`
  const prefixPattern = new RegExp(`(?:${speakerPattern})(?:（[^）\\r\\n]*）|\\([^\\)\\r\\n]*\\))?\\s*[：:]`, 'gu')
  if (blocks) {
    const dialogues = blocks.filter(block => block.kind === 'dialogue')
    const result: ParsedTimingSegment[] = []
    const addAction = (start: number, end: number) => {
      const range = trimRange(text, start, end)
      if (range.start < range.end) result.push({ kind: 'action', sourceText: text.slice(range.start, range.end), ...range })
    }
    let lineStart = 0
    for (const line of text.split('\n')) {
      const lineEnd = lineStart + line.length
      let cursor = lineStart
      for (const { from, to, speechRate } of dialogues) {
        if (from < lineStart || to > lineEnd || !text.slice(from, to).trim()) continue
        const before = text.slice(cursor, from).trimEnd()
        const prefix = [...before.matchAll(prefixPattern)].at(-1)
        const actionEnd = prefix && prefix.index + prefix[0].length === before.length ? cursor + prefix.index : from
        addAction(cursor, actionEnd)
        result.push({ kind: 'dialogue', sourceText: text.slice(from, to), start: from, end: to, speechRate })
        cursor = to
      }
      addAction(cursor, lineEnd)
      lineStart = lineEnd + 1
    }
    return result
  }
  const voicePrefixPattern = new RegExp(`${voiceMarker}\\s*(?:（[^）\\r\\n]*）|\\([^\\)\\r\\n]*\\))?\\s*[：:]`, 'u')
  const result: ParsedTimingSegment[] = []

  let lineStart = 0
  for (const line of text.split('\n')) {
    const lineEnd = lineStart + line.length
    const prefixes = Array.from(line.matchAll(prefixPattern))

    if (!prefixes.length) {
      const range = trimRange(text, lineStart, lineEnd)
      if (range.start < range.end) {
        result.push({
          kind: 'action',
          sourceText: text.slice(range.start, range.end),
          ...range,
        })
      }
      lineStart = lineEnd + 1
      continue
    }

    const firstPrefixStart = lineStart + (prefixes[0].index ?? 0)
    const leadingAction = trimRange(text, lineStart, firstPrefixStart)
    if (leadingAction.start < leadingAction.end && !prefixes.some((prefix) => voicePrefixPattern.test(prefix[0]))) {
      result.push({
        kind: 'action',
        sourceText: text.slice(leadingAction.start, leadingAction.end),
        ...leadingAction,
      })
    }

    prefixes.forEach((prefix, index) => {
      const dialogueStart = lineStart + (prefix.index ?? 0) + prefix[0].length
      const nextPrefixStart = index + 1 < prefixes.length
        ? lineStart + (prefixes[index + 1].index ?? line.length)
        : lineEnd
      const range = trimRange(text, dialogueStart, nextPrefixStart)
      if (range.start < range.end) {
        result.push({
          kind: 'dialogue',
          sourceText: text.slice(range.start, range.end),
          ...range,
        })
      }
    })

    lineStart = lineEnd + 1
  }

  return annotations.ranges.reduce((segments, excluded) => segments.flatMap((segment) => {
    // Inline comments do not turn one action into two separately timed actions.
    if (segment.kind === 'action') return [segment]
    if (segment.end <= excluded.start || segment.start >= excluded.end) return [segment]
    return [
      trimRange(text, segment.start, Math.min(segment.end, excluded.start)),
      trimRange(text, Math.max(segment.start, excluded.end), segment.end),
    ].filter((range) => range.start < range.end)
      .map((range) => ({ ...segment, ...range, sourceText: text.slice(range.start, range.end) }))
  }), result)
}

function normalizeDialogueSegment(value: Partial<DialogueTimingSegment>, sourceText = ''): DialogueTimingSegment {
  const speechRate: DialogueSpeechRate = value.speechRate === 'slow' || value.speechRate === 'fast'
    ? value.speechRate
    : 'medium'
  return {
    id: typeof value.id === 'string' && value.id ? value.id : createTimingSegmentId('dialogue'),
    kind: 'dialogue',
    sourceText: typeof value.sourceText === 'string' ? value.sourceText : sourceText,
    speechRate,
  }
}

function normalizeActionSegment(value: Partial<ActionTimingSegment>, sourceText = ''): ActionTimingSegment {
  const shotCount = Number.isInteger(value.shotCount) ? Math.min(5, Math.max(1, Number(value.shotCount))) : 1
  const secondsPerShot = value.mode === 'sync' ? 0 : value.secondsPerShot ?? 2
  return {
    id: typeof value.id === 'string' && value.id ? value.id : createTimingSegmentId('action'),
    kind: 'action',
    sourceText: typeof value.sourceText === 'string' ? value.sourceText : sourceText,
    mode: secondsPerShot === 0 ? 'sync' : 'async',
    shotCount,
    secondsPerShot,
  }
}

export function normalizeTimingSegments(value: unknown): ShotTimingSegment[] {
  if (!Array.isArray(value)) return []
  const normalized: ShotTimingSegment[] = []
  value.forEach((segment) => {
    if (!segment || typeof segment !== 'object') return
    const candidate = segment as Partial<ShotTimingSegment>
    if (candidate.kind === 'dialogue') normalized.push(normalizeDialogueSegment(candidate as Partial<DialogueTimingSegment>))
    if (candidate.kind === 'action') {
      const action = candidate as Partial<ActionTimingSegment>
      const seconds = action.secondsPerShot
      normalized.push(normalizeActionSegment({ ...action, secondsPerShot: typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined }))
    }
  })
  return normalized
}

export function reconcileTimingSegments(
  text: string,
  characterNames: string[],
  existingValue: unknown,
  firstFrameMode = false,
  blocks?: ShotInlineBlock[],
): ShotTimingSegment[] {
  return reconcileParsedTimingSegments(parseTimingSegments(text, characterNames, firstFrameMode, blocks), existingValue)
}

function reconcileParsedTimingSegments(parsed: ParsedTimingSegment[], existingValue: unknown): ShotTimingSegment[] {
  const existing = normalizeTimingSegments(existingValue)
  const used = new Set<number>()
  const matches = new Map<number, ShotTimingSegment>()

  parsed.forEach((segment, parsedIndex) => {
    const exactIndex = existing.findIndex((candidate, index) => (
      !used.has(index)
      && candidate.kind === segment.kind
      && candidate.sourceText === segment.sourceText
    ))
    if (exactIndex >= 0) {
      used.add(exactIndex)
      matches.set(parsedIndex, existing[exactIndex])
    }
  })

  parsed.forEach((segment, parsedIndex) => {
    if (matches.has(parsedIndex)) return
    const candidate = existing[parsedIndex]
    if (candidate && !used.has(parsedIndex) && candidate.kind === segment.kind) {
      used.add(parsedIndex)
      matches.set(parsedIndex, candidate)
    }
  })

  return parsed.map((segment, index) => {
    const matched = matches.get(index)
    if (segment.kind === 'dialogue') {
      return normalizeDialogueSegment(
        { ...(matched?.kind === 'dialogue' ? matched : {}), speechRate: segment.speechRate ?? (matched?.kind === 'dialogue' ? matched.speechRate : undefined) },
        segment.sourceText,
      )
    }
    return normalizeActionSegment(
      matched?.kind === 'action' ? matched : {},
      segment.sourceText,
    )
  }).map((segment, index) => ({ ...segment, sourceText: parsed[index].sourceText }))
}

export function resolveTimingSegments(
  text: string,
  characterNames: string[],
  existingValue: unknown,
  firstFrameMode = false,
  blocks?: ShotInlineBlock[],
): ResolvedTimingSegment[] {
  const parsed = parseTimingSegments(text, characterNames, firstFrameMode, blocks)
  const configs = reconcileParsedTimingSegments(parsed, existingValue)
  return parsed.map((segment, index) => ({
    ...segment,
    id: configs[index].id,
    config: configs[index],
  }))
}

export function identifyShotDialogueBlocks(text: string, characterNames: string[], timing: unknown = [], firstFrameMode = false): ShotInlineBlock[] {
  return resolveTimingSegments(text, characterNames, timing, firstFrameMode).flatMap(({ start, end, config }) =>
    config.kind === 'dialogue' ? [{ kind: 'dialogue' as const, from: start, to: end, speechRate: config.speechRate }] : [])
}

export function identifyLegacyShotBlocks(text: string, characterNames: string[], timing: unknown, firstFrameMode: boolean): ShotInlineBlock[] {
  const dialogues = identifyShotDialogueBlocks(text, characterNames, timing, firstFrameMode)
  const references = shotReferenceRanges(text).map(({ from, to }) => ({ kind: 'reference' as const, from, to }))
  return [...dialogues, ...references].sort((a, b) => a.from - b.from)
}

export function countNonPunctuationCharacters(text: string) {
  return Array.from(text.replace(/[\p{P}\p{S}\s]/gu, '')).length
}

function spokenTextInRange(text: string, rangeStart: number, rangeEnd: number) {
  let parenthesisDepth = 0
  let result = ''
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '（' || character === '(') {
      parenthesisDepth += 1
      continue
    }
    if (character === '）' || character === ')') {
      parenthesisDepth = Math.max(0, parenthesisDepth - 1)
      continue
    }
    if (index >= rangeStart && index < rangeEnd && parenthesisDepth === 0) {
      result += character
    }
  }
  return result
}

function punctuationPauseSeconds(text: string) {
  const clusters = text.match(/[\p{P}\p{S}]+/gu) ?? []
  return clusters.reduce((total, cluster) => {
    let pause = 0
    if (/[、]/u.test(cluster)) pause = Math.max(pause, 0.15)
    if (/[，,；;：:]/u.test(cluster)) pause = Math.max(pause, 0.3)
    if (/[。.!！?？]/u.test(cluster)) pause = Math.max(pause, 0.6)
    if (/…|—|\.{3,}/u.test(cluster)) pause = Math.max(pause, 0.8)
    return total + pause
  }, 0)
}

export function analyzeDialogueTiming(text: string, speechRate: DialogueSpeechRate) {
  const spokenText = spokenTextInRange(text, 0, text.length)
  const articulationSeconds = countNonPunctuationCharacters(spokenText) / SPEECH_RATE_CHARACTERS_PER_SECOND[speechRate]
  const pauseSeconds = punctuationPauseSeconds(spokenText)
  return {
    articulationSeconds,
    pauseSeconds,
    totalSeconds: articulationSeconds + pauseSeconds,
  }
}

export function createEmptyTimingAnalysis(): TimingAnalysis {
  return {
    totalCharacters: 0,
    dialogueCharacters: 0,
    dialogueArticulationSeconds: 0,
    punctuationSeconds: 0,
    asyncActionSeconds: 0,
    synchronousActionCount: 0,
    totalSeconds: 0,
  }
}

export function analyzeTimingRange(
  text: string,
  characterNames: string[],
  timingSegments: unknown,
  rangeStart = 0,
  rangeEnd = text.length,
  firstFrameMode = false,
  blocks?: ShotInlineBlock[],
): TimingAnalysis {
  const timingText = parseFirstFrameText(text, firstFrameMode, blocks).timingText
  const start = Math.max(0, Math.min(text.length, rangeStart))
  const end = Math.max(start, Math.min(text.length, rangeEnd))
  const analysis = createEmptyTimingAnalysis()
  analysis.totalCharacters = countNonPunctuationCharacters(timingText.slice(start, end))

  resolveTimingSegments(text, characterNames, timingSegments, firstFrameMode, blocks).forEach((segment) => {
    const overlapStart = Math.max(start, segment.start)
    const overlapEnd = Math.min(end, segment.end)
    if (overlapStart >= overlapEnd) return

    const overlapText = timingText.slice(overlapStart, overlapEnd)
    if (segment.config.kind === 'dialogue') {
      const spokenText = spokenTextInRange(
        segment.sourceText,
        overlapStart - segment.start,
        overlapEnd - segment.start,
      )
      const characterCount = countNonPunctuationCharacters(spokenText)
      analysis.dialogueCharacters += characterCount
      analysis.dialogueArticulationSeconds += characterCount / SPEECH_RATE_CHARACTERS_PER_SECOND[segment.config.speechRate]
      analysis.punctuationSeconds += punctuationPauseSeconds(spokenText)
      return
    }

    if (segment.config.mode === 'sync') {
      analysis.synchronousActionCount += 1
      return
    }

    const fullCharacterCount = countNonPunctuationCharacters(segment.sourceText)
    const overlapCharacterCount = countNonPunctuationCharacters(overlapText)
    const fullDuration = segment.config.shotCount * segment.config.secondsPerShot
    analysis.asyncActionSeconds += fullCharacterCount > 0
      ? fullDuration * overlapCharacterCount / fullCharacterCount
      : fullDuration
  })

  analysis.totalSeconds = analysis.dialogueArticulationSeconds
    + analysis.punctuationSeconds
    + analysis.asyncActionSeconds
  return analysis
}

export function sumTimingAnalyses(analyses: TimingAnalysis[]): TimingAnalysis {
  const total = analyses.reduce((result, analysis) => ({
    totalCharacters: result.totalCharacters + analysis.totalCharacters,
    dialogueCharacters: result.dialogueCharacters + analysis.dialogueCharacters,
    dialogueArticulationSeconds: result.dialogueArticulationSeconds + analysis.dialogueArticulationSeconds,
    punctuationSeconds: result.punctuationSeconds + analysis.punctuationSeconds,
    asyncActionSeconds: result.asyncActionSeconds + analysis.asyncActionSeconds,
    synchronousActionCount: result.synchronousActionCount + analysis.synchronousActionCount,
    totalSeconds: result.totalSeconds + analysis.totalSeconds,
  }), createEmptyTimingAnalysis())
  return total
}
