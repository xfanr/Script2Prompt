import { parseShotComments } from './firstFrame'
import { normalizeDialogueSpeechRate, shotReferenceRanges } from './shotBlocks'
import { DIALOGUE_SPEECH_RATES, DIALOGUE_TONE_GROUPS } from './types'
import type {
  ActionTimingSegment,
  DialogueSpeechRate,
  DialogueTonePreset,
  DialogueTimingSegment,
  ShotTimingSegment,
  ShotInlineBlock,
} from './types'

const dialogueTonePresets = new Set<string>(DIALOGUE_TONE_GROUPS.flatMap(group => [...group.options]))
const dialogueToneGroup = String.raw`(?:（(?:[^（）\r\n]|（[^（）\r\n]*）)*）|\((?:[^()\r\n]|\([^()\r\n]*\))*\))`
const leadingDialogueTone = new RegExp(`^\\s*${dialogueToneGroup}\\s*`, 'u')
const trailingDialogueDirections = new RegExp(`(?:${dialogueToneGroup}\\s*)+$`, 'u')
const voiceCueSuffix = new RegExp(`(?<marker>手机VO|OS|VO)(?<notes>(?:\\s*${dialogueToneGroup})*)\\s*[：:]\\s*$`, 'iu')

export interface DialogueVoiceCue {
  marker: 'OS' | 'VO' | '手机VO'
  speaker: string
  from: number
  to: number
}

export interface ResolvedTimingSegment extends Omit<ParsedTimingSegment, 'speechRate'> {
  id: string
  config: ShotTimingSegment
  legacyTone?: string
  dialogueNotes?: string
}

export interface TimingAnalysis {
  totalCharacters: number
  dialogueCharacters: number
  dialogueArticulationSeconds: number
  punctuationSeconds: number
  actionSeconds: number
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
  dialoguePrefix?: string
  dialogueCueEnd?: { from: number; to: number }
  sourceTone?: { text: string; from: number; end: number; to: number }
  voiceCue?: DialogueVoiceCue
  start: number
  end: number
  speechRate?: DialogueSpeechRate
}

function readSourceTone(source: string, start: number): ParsedTimingSegment['sourceTone'] {
  const match = leadingDialogueTone.exec(source)
  if (!match) return
  const group = match[0].trimStart()
  const enclosed = group.trimEnd()
  const from = start + match[0].length - group.length
  return {
    text: enclosed.slice(1, -1).trim(),
    from,
    end: from + enclosed.length,
    to: start + match[0].length,
  }
}

function dialoguePrefixStart(line: string, speakerStart: number) {
  const before = line.slice(0, speakerStart).trimEnd()
  return /[）)]$/u.test(before) ? trailingDialogueDirections.exec(before)?.index ?? speakerStart : speakerStart
}

function readDialogueCueEnd(prefix: RegExpMatchArray, start: number) {
  const { cue, notes, separator, tone } = prefix.groups!
  const to = start + (cue?.length ?? prefix[0].length - (tone?.length ?? 0)) - separator.length
  return { from: to - notes.length, to }
}

export function dialogueCueNotes(text: string, cueEnd?: ParsedTimingSegment['dialogueCueEnd']) {
  return cueEnd ? Array.from(text.slice(cueEnd.from, cueEnd.to).matchAll(new RegExp(dialogueToneGroup, 'gu')),
    ([group]) => group.slice(1, -1).trim()).filter(Boolean).join('，') : ''
}

function readVoiceCue(cue: string, start: number, names: string[]): DialogueVoiceCue | undefined {
  const match = voiceCueSuffix.exec(cue)
  if (!match) return
  const { marker, notes } = match.groups!
  if (match.index && names.includes(cue.slice(0, match.index + marker.length).trim())) return
  const from = start + match.index
  return {
    marker: marker.toUpperCase() as DialogueVoiceCue['marker'],
    speaker: cue.slice(0, match.index).trim(),
    from,
    to: from + marker.length + notes.length,
  }
}

export function parseTimingSegments(text: string, characterNames: string[], blocks?: ShotInlineBlock[]): ParsedTimingSegment[] {
  const annotations = parseShotComments(text)
  text = annotations.timingText
  const names = normalizeCharacterNames(characterNames)
  const voiceMarker = '(?:[oO][sS]|(?:手机)?[vV][oO])'
  const cueEnding = `(?<notes>(?:\\s*${dialogueToneGroup})*)(?<separator>\\s*[：:])`
  const speakerPattern = names.length
    ? `(${names.map(escapeRegExp).join('|')})\\s*(?:${voiceMarker}\\s*)?|${voiceMarker}\\s*`
    : `${voiceMarker}\\s*`
  const prefixPattern = new RegExp(`(?<cue>(?:${speakerPattern})${cueEnding})(?:\\s*${dialogueToneGroup})?`, 'gu')
  if (blocks) {
    // An explicitly marked dialogue may have a speaker that is not in the asset list.
    const manualSpeaker = String.raw`(?<![\p{L}\p{N}_])[\p{L}\p{N}_·]+\s*(?:${voiceMarker})?`
    const inlinePrefixPattern = new RegExp(`(?:${speakerPattern}|${manualSpeaker})${cueEnding}(?<tone>\\s*${dialogueToneGroup})?$`, 'u')
    const references = blocks.filter(block => block.kind === 'reference')
    const dialogues = blocks.filter(block => block.kind === 'dialogue')
    const presets = blocks.filter(block => block.kind === 'preset-timing')
    const voiceOnlyPattern = presets.length && names.length
      ? new RegExp(`(?<cue>${voiceMarker}\\s*${cueEnding})(?:\\s*${dialogueToneGroup})?`, 'gu') : prefixPattern
    const presetPrefixPattern = presets.length && names.length
      ? new RegExp(`(?:${voiceMarker}\\s*|${manualSpeaker})${cueEnding}(?<tone>\\s*${dialogueToneGroup})?$`, 'u') : inlinePrefixPattern
    const result: ParsedTimingSegment[] = []
    const addAction = (start: number, end: number) => {
      const range = trimRange(text, start, end)
      if (range.start < range.end) result.push({ kind: 'action', sourceText: text.slice(range.start, range.end), ...range })
    }
    let lineStart = 0
    let dialogueIndex = 0
    let presetIndex = 0
    for (const line of text.split('\n')) {
      const lineEnd = lineStart + line.length
      while (presets[presetIndex]?.to <= lineStart) presetIndex += 1
      const inPreset = presets[presetIndex]?.from < lineEnd
      const pattern = inPreset ? voiceOnlyPattern : prefixPattern
      const cues = [...line.matchAll(pattern)].map(cue => ({
        speakerStart: lineStart + cue.index,
        prefixStart: lineStart + dialoguePrefixStart(line, cue.index),
        bodyStart: lineStart + cue.index + cue.groups!.cue.length,
      })).filter(cue => !references.some(ref => ref.from < cue.speakerStart && cue.speakerStart < ref.to))
      const lineDialogues: { from: number; to: number; speechRate?: DialogueSpeechRate }[] = []
      while (dialogues[dialogueIndex]?.from < lineEnd) {
        const dialogue = dialogues[dialogueIndex++]
        const nextPrefix = cues.find(cue => dialogue.from < cue.prefixStart && cue.prefixStart < dialogue.to && dialogue.to <= cue.speakerStart)
        const to = nextPrefix ? trimRange(text, dialogue.from, nextPrefix.prefixStart).end : dialogue.to
        if (dialogue.from >= lineStart && to <= lineEnd && text.slice(dialogue.from, to).trim()) lineDialogues.push({ ...dialogue, to })
      }

      for (const [index, cue] of cues.entries()) {
        const range = trimRange(text, cue.bodyStart, cues[index + 1]?.prefixStart ?? lineEnd)
        if (range.start < range.end && !lineDialogues.some(block => range.start < block.to && block.from < range.end)) {
          lineDialogues.push({ from: range.start, to: range.end })
        }
      }

      let cursor = lineStart
      for (const { from, to, speechRate } of lineDialogues.sort((a, b) => a.from - b.from)) {
        const before = text.slice(cursor, from).trimEnd()
        const prefix = (inPreset ? presetPrefixPattern : inlinePrefixPattern).exec(before)
        const actionEnd = prefix ? cursor + dialoguePrefixStart(before, prefix.index) : from
        const tone = prefix?.groups?.tone
        const toneStart = tone ? cursor + before.length - tone.length : from
        const unnamedNote = prefix ? undefined : readSourceTone(text.slice(from, to), from)
        addAction(cursor, actionEnd)
        result.push({
          kind: 'dialogue', sourceText: text.slice(from, to), start: from, end: to, speechRate,
          dialoguePrefix: prefix ? text.slice(actionEnd, toneStart) : undefined,
          dialogueCueEnd: prefix ? readDialogueCueEnd(prefix, cursor + prefix.index)
            : unnamedNote ? { from: unnamedNote.from, to: unnamedNote.end } : { from, to: from },
          voiceCue: prefix ? readVoiceCue(text.slice(cursor + prefix.index, toneStart), cursor + prefix.index, inPreset ? [] : names) : undefined,
          sourceTone: tone ? readSourceTone(text.slice(toneStart, from), toneStart) : undefined,
        })
        cursor = to
      }
      addAction(cursor, lineEnd)
      lineStart = lineEnd + 1
    }
    return result
  }
  const voicePrefixPattern = new RegExp(`${voiceMarker}${cueEnding}`, 'u')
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

    const prefixStarts = prefixes.map(prefix => lineStart + dialoguePrefixStart(line, prefix.index))
    const firstPrefixStart = prefixStarts[0]
    const leadingAction = trimRange(text, lineStart, firstPrefixStart)
    if (leadingAction.start < leadingAction.end && !prefixes.some((prefix) => voicePrefixPattern.test(prefix.groups!.cue))) {
      result.push({
        kind: 'action',
        sourceText: text.slice(leadingAction.start, leadingAction.end),
        ...leadingAction,
      })
    }

    prefixes.forEach((prefix, index) => {
      const cueStart = lineStart + prefix.index
      const dialogueStart = cueStart + prefix.groups!.cue.length
      const nextPrefixStart = prefixStarts[index + 1] ?? lineEnd
      const range = trimRange(text, dialogueStart, nextPrefixStart)
      if (range.start < range.end) {
        result.push({
          kind: 'dialogue',
          sourceText: text.slice(range.start, range.end),
          dialoguePrefix: text.slice(prefixStarts[index], range.start),
          dialogueCueEnd: readDialogueCueEnd(prefix, cueStart),
          voiceCue: readVoiceCue(prefix.groups!.cue, cueStart, names),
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
      .map((range, index) => ({
        ...segment, ...range, sourceText: text.slice(range.start, range.end),
        dialogueCueEnd: index ? undefined : segment.dialogueCueEnd, voiceCue: index ? undefined : segment.voiceCue,
      }))
  }), result)
}

function normalizeDialogueSegment(value: Partial<DialogueTimingSegment>, sourceText = ''): DialogueTimingSegment {
  return {
    id: typeof value.id === 'string' && value.id ? value.id : createTimingSegmentId('dialogue'),
    kind: 'dialogue',
    sourceText: typeof value.sourceText === 'string' ? value.sourceText : sourceText,
    speechRate: value.speechRate ?? 'medium',
    toneText: value.toneText,
    tonePresets: value.tonePresets,
    voiceCharacterId: value.voiceCharacterId,
    durationTenths: Number.isSafeInteger(value.durationTenths) && value.durationTenths! >= 0 ? value.durationTenths : undefined,
  }
}

function normalizeActionSegment(value: Partial<ActionTimingSegment>, sourceText = ''): ActionTimingSegment {
  const shotCount = Number.isInteger(value.shotCount) ? Math.min(5, Math.max(1, Number(value.shotCount))) : 1
  return {
    id: typeof value.id === 'string' && value.id ? value.id : createTimingSegmentId('action'),
    kind: 'action',
    sourceText: typeof value.sourceText === 'string' ? value.sourceText : sourceText,
    shotCount,
    secondsPerShot: value.secondsPerShot ?? 2,
  }
}

export function normalizeTimingSegments(value: unknown): ShotTimingSegment[] {
  if (!Array.isArray(value)) return []
  const normalized: ShotTimingSegment[] = []
  value.forEach((segment) => {
    if (!segment || typeof segment !== 'object') return
    const candidate = segment as Partial<ShotTimingSegment>
    if (candidate.kind === 'dialogue') {
      const tones = Array.isArray(candidate.tonePresets)
        ? [...new Set(candidate.tonePresets.filter((tone): tone is DialogueTonePreset => dialogueTonePresets.has(tone)))]
        : []
      normalized.push(normalizeDialogueSegment({
        ...candidate,
        speechRate: normalizeDialogueSpeechRate(candidate.speechRate),
        toneText: typeof candidate.toneText === 'string' ? candidate.toneText.trim() : undefined,
        tonePresets: tones.length ? tones : undefined,
        voiceCharacterId: typeof candidate.voiceCharacterId === 'string' ? candidate.voiceCharacterId.trim() || undefined : undefined,
      }))
    }
    if (candidate.kind === 'action') {
      const action = candidate as Partial<ActionTimingSegment> & { mode?: string }
      const seconds = action.mode === 'sync' ? 0 : action.secondsPerShot
      normalized.push(normalizeActionSegment({ ...action, secondsPerShot: typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined }))
    }
  })
  return normalized
}

export function reconcileTimingSegments(
  text: string,
  characterNames: string[],
  existingValue: unknown,
  blocks?: ShotInlineBlock[],
): ShotTimingSegment[] {
  return reconcileParsedTimingSegments(parseTimingSegments(text, characterNames, blocks), existingValue)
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
      const dialogue = matched?.kind === 'dialogue' ? matched : undefined
      return normalizeDialogueSegment(
        {
          ...dialogue,
          speechRate: segment.speechRate ?? dialogue?.speechRate,
          voiceCharacterId: segment.voiceCue && segment.voiceCue.marker !== 'OS' ? dialogue?.voiceCharacterId : undefined,
        },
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
  blocks?: ShotInlineBlock[],
): ResolvedTimingSegment[] {
  const parsed = parseTimingSegments(text, characterNames, blocks)
  const configs = reconcileParsedTimingSegments(parsed, existingValue)
  return parsed.map((segment, index) => {
    const config = configs[index]
    const sourceTone = segment.sourceTone ?? (segment.dialoguePrefix ? readSourceTone(segment.sourceText, segment.start) : undefined)
    const legacyTone = config.kind === 'dialogue'
      ? (config.toneText ?? sourceTone?.text ?? '') + (config.tonePresets?.join('、') ?? '')
      : undefined
    const dialogueNotes = config.kind === 'dialogue'
      ? [dialogueCueNotes(text, segment.dialogueCueEnd), legacyTone].filter(Boolean).join('，')
      : undefined
    return { ...segment, sourceTone, id: config.id, config, legacyTone, dialogueNotes }
  })
}

export function identifyShotDialogueBlocks(text: string, characterNames: string[], timing: unknown = []): ShotInlineBlock[] {
  return resolveTimingSegments(text, characterNames, timing).flatMap(({ start, end, config }) =>
    config.kind === 'dialogue' ? [{ kind: 'dialogue' as const, from: start, to: end, speechRate: config.speechRate }] : [])
}

export function identifyLegacyShotBlocks(text: string, characterNames: string[], timing: unknown): ShotInlineBlock[] {
  const dialogues = identifyShotDialogueBlocks(text, characterNames, timing)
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
  const articulationSeconds = countNonPunctuationCharacters(spokenText) / DIALOGUE_SPEECH_RATES[speechRate]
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
    actionSeconds: 0,
    totalSeconds: 0,
  }
}

export function analyzeTimingRange(
  text: string,
  characterNames: string[],
  timingSegments: unknown,
  rangeStart = 0,
  rangeEnd = text.length,
  blocks?: ShotInlineBlock[],
): TimingAnalysis {
  const timingText = parseShotComments(text).timingText
  const start = Math.max(0, Math.min(text.length, rangeStart))
  const end = Math.max(start, Math.min(text.length, rangeEnd))
  const analysis = createEmptyTimingAnalysis()
  analysis.totalCharacters = countNonPunctuationCharacters(timingText.slice(start, end))

  resolveTimingSegments(text, characterNames, timingSegments, blocks).forEach((segment) => {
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
      analysis.dialogueArticulationSeconds += characterCount / DIALOGUE_SPEECH_RATES[segment.config.speechRate]
      analysis.punctuationSeconds += punctuationPauseSeconds(spokenText)
      return
    }

    const fullCharacterCount = countNonPunctuationCharacters(segment.sourceText)
    const overlapCharacterCount = countNonPunctuationCharacters(overlapText)
    const fullDuration = segment.config.shotCount * segment.config.secondsPerShot
    analysis.actionSeconds += fullCharacterCount > 0
      ? fullDuration * overlapCharacterCount / fullCharacterCount
      : fullDuration
  })

  analysis.totalSeconds = analysis.dialogueArticulationSeconds
    + analysis.punctuationSeconds
    + analysis.actionSeconds
  return analysis
}
